/**
 * FSM Architect — deterministic EFSM runtime (spec §9).
 *
 * Execution semantics:
 *  - Virtual clock owned by the runtime; browser timers never drive logic (§9.4).
 *  - Events processed from a priority queue ordered by (time, insertion seq).
 *  - Given the same initial configuration + event sequence, every run produces
 *    the identical trace (§9.3). No randomness anywhere in the core.
 *  - Labeled transitions beat "any event" wildcards; among equals, compiled
 *    order wins (with a trace note if more than one guard matches).
 *  - Budgets bound steps/time/memory (§9.5); hitting one ends the run with a
 *    fault instead of hanging.
 *
 * The renderer only *visualizes* recorded traces; it never controls execution.
 */

import type { CompiledMachine, CompiledAction } from '../compiler/compile';
import { actionSummary, resolversFromCatalogs } from '../model/actions';
import { evalGuard, guardSummary } from '../model/guards';
import type { EndOutcome, FSMAction, Scalar } from '../model/types';

export interface TimedEvent {
  /** Virtual time (ticks). */
  at: number;
  event: string;
  payload?: Record<string, Scalar>;
}

export interface Snapshot {
  stateId: string;
  vars: Record<string, Scalar>;
  outputs: Record<string, boolean>;
  outcome?: EndOutcome;
  /** Resources currently held by this machine (spec §8.5). */
  resources: Record<string, boolean>;
  /** Results recorded via `recordResult`, in order. */
  results: string[];
  /** Pending timers at this point in the run (spec §11.2 timer queue). */
  timers: { name: string; expiry: number }[];
}

export type TraceEntryType =
  | 'event'
  | 'guard'
  | 'exit'
  | 'action'
  | 'enter'
  | 'unhandled'
  | 'outcome'
  | 'timer'
  | 'note'
  | 'fault';

export interface TraceEntry {
  seq: number;
  t: number;
  type: TraceEntryType;
  message: string;
  stateId?: string;
  nodeId?: string;
  edgeIds?: string[];
  event?: string;
  actionKind?: FSMAction['kind'];
  /** Full machine snapshot *after* this entry — enables scrubbing/step-back (§11.4). */
  snapshot: Snapshot;
  /** True on state-entry boundaries (invariant checks evaluate here). */
  boundary?: boolean;
  /** Set on notes that report a resource conflict (spec §10.6). */
  resourceConflict?: boolean;
  /** Stable compiled-transition id when this entry belongs to a transition (§16). */
  transitionId?: string;
}

export interface RunStats {
  steps: number;
  firedTransitions: number;
  unhandled: { t: number; event: string }[];
  visitedStateIds: Set<string>;
  fault?: string;
  resourceConflicts: { t: number; resource: string; reason: string }[];
  /** Timer names that were started and never fired/cancelled before the run ended. */
  activeTimers: string[];
}

export interface MachineSession {
  /** Recorded trace so far (initial entries included). */
  readonly trace: TraceEntry[];
  readonly stats: RunStats;
  readonly done: boolean;
  readonly outcome?: EndOutcome;
  snapshot(): Snapshot;
  /** Enqueue an external event at time `at` (default: current time) and process up to it. */
  dispatch(event: string, payload?: Record<string, Scalar>, at?: number): TraceEntry[];
  /** Process queued entries with t <= upTo (Infinity drains the queue). */
  advanceTo(upTo: number): TraceEntry[];
  /** Virtual time of the next queued internal event, or null when the queue is empty. */
  nextTime(): number | null;
}

interface QueueEntry {
  t: number;
  order: number;
  event: string;
  payload: Record<string, Scalar>;
  timerName?: string;
  timerGen?: number;
}

const WILDCARD = '*';
export const TIMER_EXPIRED_EVENT = 'timerExpired';

/** Shared resource table for cooperating instances (spec §9.7). */
export interface SharedResources {
  owner: string;
  /** resource name -> owning instance name, or null when free. */
  held: Record<string, string | null>;
  /** Resource conflicts observed across all sharing instances. */
  conflicts: { t: number; instance: string; resource: string; reason: string }[];
}

export interface SessionOptions {
  maxSteps?: number;
  maxTime?: number;
  /** When provided, reserve/release act on this shared table instead of local state. */
  shared?: SharedResources;
}

export function createSession(
  machine: CompiledMachine,
  opts: SessionOptions = {},
): MachineSession {
  const maxSteps = opts.maxSteps ?? 5000;
  const maxTime = opts.maxTime ?? 100_000;
  const labels = resolversFromCatalogs(machine.catalogs);

  const vars: Record<string, Scalar> = {};
  for (const v of machine.catalogs.variables) vars[v.name] = clampVar(v.name, v.initial);
  const outputs: Record<string, boolean> = {};
  for (const o of machine.catalogs.outputs) outputs[o.name] = o.initial;

  let currentStateId = machine.initialStateId;
  let outcome: EndOutcome | undefined;
  let done = false;
  let now = 0;
  let seq = 0;
  let order = 0;
  let halted = false;

  const trace: TraceEntry[] = [];
  const queue: QueueEntry[] = [];
  const timers = new Map<string, { expiry: number; gen: number }>();
  const resources: Record<string, boolean> = {};
  const shared = opts.shared;
  const results: string[] = [];
  const stats: RunStats = {
    steps: 0,
    firedTransitions: 0,
    unhandled: [],
    visitedStateIds: new Set(),
    resourceConflicts: [],
    activeTimers: [],
  };

  function clampVar(name: string, value: Scalar): Scalar {
    const def = machine.catalogs.variables.find((v) => v.name === name);
    if (!def || typeof value !== 'number') return value;
    let v = value;
    if (def.min !== undefined) v = Math.max(def.min, v);
    if (def.max !== undefined) v = Math.min(def.max, v);
    return v;
  }

  function snapshot(): Snapshot {
    const resView: Record<string, boolean> = { ...resources };
    if (shared) {
      for (const [name, holder] of Object.entries(shared.held)) {
        resView[name] = holder === shared.owner;
      }
    }
    return {
      stateId: currentStateId,
      vars: { ...vars },
      outputs: { ...outputs },
      outcome,
      resources: resView,
      results: [...results],
      timers: [...timers.entries()].map(([name, t]) => ({ name, expiry: t.expiry })).sort((a, b) => a.expiry - b.expiry),
    };
  }

  function push(
    type: TraceEntryType,
    message: string,
    extra: Partial<TraceEntry> = {},
  ): TraceEntry {
    const entry: TraceEntry = {
      seq: seq++,
      t: now,
      type,
      message,
      snapshot: snapshot(),
      ...extra,
    };
    trace.push(entry);
    return entry;
  }

  function enqueue(entry: Omit<QueueEntry, 'order'>): void {
    queue.push({ ...entry, order: order++ });
    queue.sort((a, b) => a.t - b.t || a.order - b.order);
  }

  function stateName(id: string): string {
    return machine.states.get(id)?.name ?? id;
  }

  function applyAction(ca: CompiledAction): void {
    const a = ca.action;
    const summary = actionSummary(a, labels);
    switch (a.kind) {
      case 'setOutput':
        outputs[a.output] = a.value;
        break;
      case 'setVar':
        vars[a.variable] = clampVar(a.variable, a.value);
        break;
      case 'increment':
        vars[a.variable] = clampVar(
          a.variable,
          (typeof vars[a.variable] === 'number' ? (vars[a.variable] as number) : 0) + (a.by ?? 1),
        );
        break;
      case 'decrement':
        vars[a.variable] = clampVar(
          a.variable,
          (typeof vars[a.variable] === 'number' ? (vars[a.variable] as number) : 0) - (a.by ?? 1),
        );
        break;
      case 'emit':
        enqueue({ t: now, event: a.event, payload: {} });
        break;
      case 'startTimer': {
        const gen = (timers.get(a.timer)?.gen ?? 0) + 1;
        const expiry = now + a.duration;
        timers.set(a.timer, { expiry, gen });
        enqueue({ t: expiry, event: TIMER_EXPIRED_EVENT, payload: { timer: a.timer }, timerName: a.timer, timerGen: gen });
        break;
      }
      case 'cancelTimer':
        timers.delete(a.timer);
        break;
      case 'reserveResource':
        if (shared) {
          const holder = shared.held[a.resource] ?? null;
          let reason: string | null = null;
          if (holder === shared.owner) reason = 'already-held';
          else if (holder) reason = `held-by:${holder}`;
          if (reason) {
            stats.resourceConflicts.push({ t: now, resource: a.resource, reason });
            shared.conflicts.push({ t: now, instance: shared.owner, resource: a.resource, reason });
            push(
              'note',
              holder && holder !== shared.owner
                ? `Resource "${a.resource}" is reserved by ${holder} — reserve request ignored.`
                : `Resource "${a.resource}" is already reserved — reserve request ignored.`,
              { nodeId: ca.nodeId, stateId: currentStateId, resourceConflict: true },
            );
          } else {
            shared.held[a.resource] = shared.owner;
          }
          break;
        }
        if (resources[a.resource]) {
          stats.resourceConflicts.push({ t: now, resource: a.resource, reason: 'already-held' });
          push('note', `Resource "${a.resource}" is already reserved — reserve request ignored.`, {
            nodeId: ca.nodeId,
            stateId: currentStateId,
            resourceConflict: true,
          });
        } else {
          resources[a.resource] = true;
        }
        break;
      case 'releaseResource':
        if (shared) {
          const holder = shared.held[a.resource] ?? null;
          if (holder !== shared.owner) {
            const reason = holder ? `owned-by:${holder}` : 'not-held';
            stats.resourceConflicts.push({ t: now, resource: a.resource, reason });
            shared.conflicts.push({ t: now, instance: shared.owner, resource: a.resource, reason });
            push('note', `Resource "${a.resource}" is not held by this machine — release request ignored.`, {
              nodeId: ca.nodeId,
              stateId: currentStateId,
              resourceConflict: true,
            });
          } else {
            shared.held[a.resource] = null;
          }
          break;
        }
        if (!resources[a.resource]) {
          stats.resourceConflicts.push({ t: now, resource: a.resource, reason: 'not-held' });
          push('note', `Resource "${a.resource}" is not reserved — release request ignored.`, {
            nodeId: ca.nodeId,
            stateId: currentStateId,
            resourceConflict: true,
          });
        } else {
          resources[a.resource] = false;
        }
        break;
      case 'recordResult':
        results.push(a.result);
        push('note', `Recorded result "${a.result}"`, {
          nodeId: ca.nodeId,
          stateId: currentStateId,
        });
        break;
      case 'log':
        break;
    }
    push('action', summary, { nodeId: ca.nodeId, actionKind: a.kind, stateId: currentStateId });
  }

  function enterState(stateId: string, verb: 'Entered' | 'Initial state'): TraceEntry {
    currentStateId = stateId;
    stats.visitedStateIds.add(stateId);
    const info = machine.states.get(stateId);
    const entry = push('enter', `${verb} "${stateName(stateId)}"`, {
      stateId,
      boundary: true,
      nodeId: stateId,
    });
    if (info?.kind === 'end') {
      outcome = info.outcome ?? 'success';
      done = true;
      push('outcome', `Reached "${stateName(stateId)}" — outcome: ${outcome}`, {
        stateId,
        nodeId: stateId,
        boundary: true,
      });
    }
    return entry;
  }

  function deliver(event: string, payload: Record<string, Scalar>, t: number): void {
    now = t;
    if (done) {
      push('note', `Event "${event}" ignored — machine already finished (${outcome}).`, { event });
      return;
    }
    push('event', `Received "${event}"`, { event, stateId: currentStateId });

    const labeled = machine.transitions.filter(
      (tr) => tr.from === currentStateId && tr.event === event,
    );
    const wild = machine.transitions.filter(
      (tr) => tr.from === currentStateId && tr.event === WILDCARD,
    );
    const candidates = [...labeled, ...wild];
    const ctx = { vars: { ...vars }, outputs: { ...outputs }, payload };

    let chosen: (typeof candidates)[number] | undefined;
    let matchCount = 0;
    for (const tr of candidates) {
      if (!tr.guard) {
        if (!chosen) chosen = tr;
        matchCount += 1;
        continue;
      }
      const ok = evalGuard(tr.guard, ctx);
      push('guard', `${ok ? '✓' : '✗'} ${guardSummary(tr.guard)}`, {
        event,
        stateId: currentStateId,
        edgeIds: tr.edgeIds,
      });
      if (ok) {
        if (!chosen) chosen = tr;
        matchCount += 1;
      }
    }

    if (!chosen) {
      stats.unhandled.push({ t, event });
      push('unhandled', `No transition from "${stateName(currentStateId)}" handles "${event}" — event ignored.`, {
        event,
        stateId: currentStateId,
      });
      return;
    }
    if (matchCount > 1) {
      push('note', `Multiple transitions enabled for "${event}" — first wired path wins.`, {
        event,
        stateId: currentStateId,
        edgeIds: chosen.edgeIds,
      });
    }

    stats.firedTransitions += 1;
    push('exit', `Left "${stateName(currentStateId)}"`, {
      stateId: currentStateId,
      nodeId: currentStateId,
      edgeIds: chosen.edgeIds,
      transitionId: chosen.id,
    });
    for (const ca of chosen.actions) applyAction(ca);
    const entered = enterState(chosen.to, 'Entered');
    entered.transitionId = chosen.id;
  }

  function processOne(entry: QueueEntry): void {
    stats.steps += 1;
    if (stats.steps > maxSteps) {
      halted = true;
      stats.fault = `step-budget-exceeded`;
      push('fault', `Simulation stopped: exceeded the step budget (${maxSteps}). Possible infinite loop.`, {
        stateId: currentStateId,
      });
      return;
    }
    if (entry.t > maxTime) {
      halted = true;
      stats.fault = `time-budget-exceeded`;
      push('fault', `Simulation stopped: exceeded the time budget (${maxTime} ticks).`, {
        stateId: currentStateId,
      });
      return;
    }
    now = entry.t;
    if (entry.timerName !== undefined) {
      const active = timers.get(entry.timerName);
      if (!active || active.gen !== entry.timerGen || active.expiry !== entry.t) {
        push('note', `Timer "${entry.timerName}" firing ignored (cancelled or restarted).`, {
          event: entry.event,
          stateId: currentStateId,
        });
        return;
      }
      timers.delete(entry.timerName);
      push('timer', `Timer "${entry.timerName}" expired`, {
        event: TIMER_EXPIRED_EVENT,
        stateId: currentStateId,
      });
    }
    deliver(entry.event, entry.payload, entry.t);
  }

  // --- boot: initial actions + first state entry at t=0 ---
  for (const ca of machine.initialActions) applyAction(ca);
  enterState(machine.initialStateId, 'Initial state');

  const session: MachineSession = {
    trace,
    stats,
    get done() {
      return done;
    },
    get outcome() {
      return outcome;
    },
    snapshot,
    dispatch(event, payload = {}, at) {
      const t = at ?? now;
      const before = trace.length;
      enqueue({ t: Math.max(t, now), event, payload });
      session.advanceTo(t);
      return trace.slice(before);
    },
    advanceTo(upTo) {
      const before = trace.length;
      while (!halted && queue.length > 0 && queue[0].t <= upTo) {
        const entry = queue.shift() as QueueEntry;
        processOne(entry);
        if (done) {
          // Machine finished; remaining queue entries are moot for a batch run.
          // (Interactive sessions still record late events as notes via dispatch.)
          queue.length = 0;
          break;
        }
      }
      stats.activeTimers = [...timers.keys()];
      return trace.slice(before);
    },
    nextTime() {
      if (halted || done || queue.length === 0) return null;
      return queue[0].t;
    },
  };
  return session;
}

export interface RunResult {
  trace: TraceEntry[];
  outcome?: EndOutcome;
  finalSnapshot: Snapshot;
  stats: RunStats;
}

/** Run a whole scenario to quiescence (or outcome/budget) and return the trace. */
export function runScenario(
  machine: CompiledMachine,
  events: TimedEvent[],
  opts: { maxSteps?: number; maxTime?: number } = {},
): RunResult {
  const session = createSession(machine, opts);
  for (const ev of events) {
    session.dispatch(ev.event, ev.payload ?? {}, ev.at);
    if (session.done) break;
  }
  session.advanceTo(Number.POSITIVE_INFINITY);
  return {
    trace: session.trace,
    outcome: session.outcome,
    finalSnapshot: session.snapshot(),
    stats: session.stats,
  };
}
