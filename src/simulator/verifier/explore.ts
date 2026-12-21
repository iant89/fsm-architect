/**
 * Bounded state-space exploration (spec §4.3, §9.6, §10.4).
 *
 * Walks the compiled machine's resting-state graph up to a bounded depth and
 * reports structural facts that feed Inspection Mode:
 *   - states reachable from the initial configuration
 *   - transitions whose source state is reachable
 *   - catalog/emitted events that no transition handles in a given state
 *   - non-terminal states with no outgoing transitions (stalls)
 *
 * Pure and deterministic — it uses the static transition table only, never
 * the runtime clock, so it cannot diverge from the recorded traces.
 */

import type { CompiledMachine, CompiledTransition } from '../../fsm/compiler/compile';

export interface ExplorationReport {
  reachableStateIds: string[];
  unreachableStateIds: string[];
  transitionsTotal: number;
  /** Transitions that can ever be taken from a reachable state. */
  reachableTransitions: CompiledTransition[];
  /** Events (catalog + emitted) with no handler from at least one reachable state. */
  unhandledByState: { stateId: string; stateName: string; events: string[] }[];
  /** Reachable non-terminal states that cannot move on any event. */
  stalledStates: { stateId: string; stateName: string }[];
  /** Maximum BFS depth explored. */
  depth: number;
}

export function transitionKey(t: CompiledTransition): string {
  return t.id || `${t.from}|${t.event}|${t.to}|${t.edgeIds.join(',')}`;
}

export function exploreMachine(machine: CompiledMachine, opts: { maxDepth?: number } = {}): ExplorationReport {
  const maxDepth = opts.maxDepth ?? 32;
  const outgoing = new Map<string, CompiledTransition[]>();
  for (const t of machine.transitions) {
    const list = outgoing.get(t.from) ?? [];
    list.push(t);
    outgoing.set(t.from, list);
  }

  // Events the machine is expected to respond to: the level catalog plus any
  // internal event names emitted by actions.
  const events = new Set<string>(machine.catalogs.events.map((e) => e.name));
  for (const t of machine.transitions) {
    for (const a of t.actions) {
      if (a.action.kind === 'emit') events.add(a.action.event);
    }
  }

  const depthOf = new Map<string, number>([[machine.initialStateId, 0]]);
  const queue = [machine.initialStateId];
  const reachableTransitions: CompiledTransition[] = [];
  const seenTransitions = new Set<string>();

  while (queue.length > 0) {
    const cur = queue.shift() as string;
    const d = depthOf.get(cur) ?? 0;
    for (const t of outgoing.get(cur) ?? []) {
      const key = transitionKey(t);
      if (!seenTransitions.has(key)) {
        seenTransitions.add(key);
        reachableTransitions.push(t);
      }
      if (d + 1 <= maxDepth && !depthOf.has(t.to)) {
        depthOf.set(t.to, d + 1);
        queue.push(t.to);
      }
    }
  }

  const reachableStateIds = [...depthOf.keys()];
  const unreachableStateIds: string[] = [];
  for (const [id] of machine.states) {
    if (!depthOf.has(id)) unreachableStateIds.push(id);
  }

  const unhandledByState: ExplorationReport['unhandledByState'] = [];
  const stalledStates: ExplorationReport['stalledStates'] = [];
  for (const id of reachableStateIds) {
    const info = machine.states.get(id);
    if (!info || info.kind === 'end') continue;
    const outs = outgoing.get(id) ?? [];
    if (outs.length === 0) {
      stalledStates.push({ stateId: id, stateName: info.name });
      continue;
    }
    const hasWildcard = outs.some((t) => t.event === '*');
    if (hasWildcard) continue;
    const handled = new Set(outs.map((t) => t.event));
    const missing = [...events].filter((e) => !handled.has(e));
    if (missing.length > 0) {
      unhandledByState.push({ stateId: id, stateName: info.name, events: missing });
    }
  }

  return {
    reachableStateIds,
    unreachableStateIds,
    transitionsTotal: machine.transitions.length,
    reachableTransitions,
    unhandledByState,
    stalledStates,
    depth: maxDepth,
  };
}
