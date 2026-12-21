/**
 * FSM Architect — deterministic multi-instance scheduler (spec §9.7).
 *
 * Several compiled machines run side by side on one virtual clock. Scheduling
 * rules (all deterministic, no randomness):
 *
 *  - The next timestamp is the smallest of: the next scripted external event
 *    and every instance's next internal event (timers, emitted events).
 *  - At a timestamp, scripted events are delivered first (in script order),
 *    then internal events drain in *instance declaration order* (fixed
 *    priority). This makes event ordering at equal timestamps explicit.
 *  - Instances may share a resource table: `reserveResource` succeeds only if
 *    no *other* instance holds the resource, and `releaseResource` only
 *    releases what the calling instance holds. Violations are recorded as
 *    shared conflicts and in the offending instance's trace.
 *
 * Running the same machines with the same event script always produces the
 * identical combined trace, so interleavings that break correctness are
 * reproducible.
 */

import type { CompiledMachine } from '../compiler/compile';
import {
  createSession,
  type MachineSession,
  type RunResult,
  type SharedResources,
  type TimedEvent,
} from './runtime';

export interface ClusterInstance {
  name: string;
  machine: CompiledMachine;
}

export interface ClusterEvent extends TimedEvent {
  /** Instance name, or '*' to broadcast to every instance in declaration order. */
  target: string;
  order?: number;
}

export interface ClusterResult {
  /** Final run result per instance, keyed by instance name. */
  instances: Record<string, RunResult>;
  /** Shared resource final ownership (null = free). */
  held: Record<string, string | null>;
  /** Every shared-resource conflict observed across the whole schedule. */
  conflicts: SharedResources['conflicts'];
  /** Combined trace: per-instance traces tagged with the instance name. */
  timeline: { instance: string; t: number; seq: number; type: string; message: string }[];
}

export interface ClusterOptions {
  maxSteps?: number;
  maxTime?: number;
}

export function runCluster(
  instances: ClusterInstance[],
  events: ClusterEvent[],
  opts: ClusterOptions = {},
): ClusterResult {
  const shared: SharedResources = {
    owner: instances[0]?.name ?? '',
    held: {},
    conflicts: [],
  };
  const sessions = new Map<string, { session: MachineSession; shared: SharedResources }>();
  for (const inst of instances) {
    const view: SharedResources = {
      owner: inst.name,
      held: shared.held,
      conflicts: shared.conflicts,
    };
    sessions.set(inst.name, {
      session: createSession(inst.machine, { shared: view, maxSteps: opts.maxSteps, maxTime: opts.maxTime }),
      shared: view,
    });
  }

  const scripted = events
    .map((e, i) => ({ ...e, order: e.order ?? i }))
    .sort((a, b) => a.at - b.at || (a.order ?? 0) - (b.order ?? 0));
  let cursor = 0;

  // Guard against pathological schedules with a hard event-delivery budget.
  let delivered = 0;
  const maxDeliveries = (opts.maxSteps ?? 5000) * Math.max(1, instances.length);

  for (;;) {
    const nextExternal = cursor < scripted.length ? scripted[cursor].at : Number.POSITIVE_INFINITY;
    let nextInternal = Number.POSITIVE_INFINITY;
    for (const inst of instances) {
      const t = sessions.get(inst.name)!.session.nextTime();
      if (t !== null && t < nextInternal) nextInternal = t;
    }
    const t = Math.min(nextExternal, nextInternal);
    if (!Number.isFinite(t)) break;

    // 1. Scripted events at this timestamp, in script order.
    while (cursor < scripted.length && scripted[cursor].at === t) {
      const ev = scripted[cursor];
      cursor += 1;
      delivered += 1;
      if (delivered > maxDeliveries) break;
      const targets = ev.target === '*' ? instances.map((i) => i.name) : [ev.target];
      for (const name of targets) {
        const entry = sessions.get(name);
        if (!entry) continue;
        entry.session.dispatch(ev.event, ev.payload ?? {}, t);
      }
    }
    if (delivered > maxDeliveries) break;

    // 2. Internal events (timers / emits) drain in declaration order.
    for (const inst of instances) {
      const { session } = sessions.get(inst.name)!;
      const nt = session.nextTime();
      if (nt !== null && nt <= t) session.advanceTo(t);
    }
  }

  const out: ClusterResult = { instances: {}, held: { ...shared.held }, conflicts: shared.conflicts, timeline: [] };
  for (const inst of instances) {
    const session = sessions.get(inst.name)!.session;
    session.advanceTo(Number.POSITIVE_INFINITY);
    out.instances[inst.name] = {
      trace: session.trace,
      outcome: session.outcome,
      finalSnapshot: session.snapshot(),
      stats: session.stats,
    };
  }
  // Merge traces deterministically into one timeline sorted by (t, instance order, seq).
  const orderOf = new Map<string, number>(instances.map((inst, idx) => [inst.name, idx]));
  const all: ClusterResult['timeline'] = [];
  for (const inst of instances) {
    for (const e of out.instances[inst.name].trace) {
      all.push({ instance: inst.name, t: e.t, seq: e.seq, type: e.type, message: e.message });
    }
  }
  all.sort((a, b) => a.t - b.t || (orderOf.get(a.instance) ?? 0) - (orderOf.get(b.instance) ?? 0) || a.seq - b.seq);
  out.timeline = all;
  return out;
}
