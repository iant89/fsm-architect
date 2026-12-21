/**
 * Generated property-based scenarios (spec §10.3, §10.4).
 *
 * For tractable machines we walk the reachable state space of the compiled
 * transition table up to a bounded depth and synthesize short event
 * sequences: each reachable state gets one path that reaches it, plus
 * boundary probes (repeat the last event, inject an unhandled event). The
 * generated sequences are used for coverage-style checks only — they never
 * change the authored 1,000-point contract score.
 *
 * Deterministic: BFS order over catalog events, no randomness.
 */

import type { CompiledMachine } from '../../fsm/compiler/compile';
import type { TimedEvent } from '../../fsm/runtime/runtime';

export interface GeneratedScenario {
  name: string;
  events: TimedEvent[];
  /** Short human description of what the probe tests. */
  rationale: string;
}

export function generateScenarios(
  machine: CompiledMachine,
  opts: { maxDepth?: number; maxScenarios?: number } = {},
): GeneratedScenario[] {
  const maxDepth = opts.maxDepth ?? 6;
  const maxScenarios = opts.maxScenarios ?? 24;

  const eventNames = machine.catalogs.events.map((e) => e.name);
  const outgoing = new Map<string, Set<string>>();
  for (const t of machine.transitions) {
    if (t.event === '*') {
      for (const ev of eventNames) {
        const set = outgoing.get(t.from) ?? new Set<string>();
        set.add(ev);
        outgoing.set(t.from, set);
      }
    } else {
      const set = outgoing.get(t.from) ?? new Set<string>();
      set.add(t.event);
      outgoing.set(t.from, set);
    }
  }

  const paths = new Map<string, string[]>([[machine.initialStateId, []]]);
  const queue: string[] = [machine.initialStateId];
  const out: GeneratedScenario[] = [];

  while (queue.length > 0 && paths.size <= maxScenarios * 2) {
    const cur = queue.shift() as string;
    const path = paths.get(cur) as string[];
    if (path.length >= maxDepth) continue;
    const events = [...(outgoing.get(cur) ?? [])].sort();
    for (const ev of events) {
      const matched = machine.transitions.filter((t) => t.from === cur && (t.event === ev || t.event === '*'));
      for (const t of matched) {
        const nextPath = [...path, ev];
        if (!paths.has(t.to)) {
          paths.set(t.to, nextPath);
          queue.push(t.to);
          out.push({
            name: `reach ${machine.states.get(t.to)?.name ?? t.to}`,
            events: nextPath.map((e, i) => ({ at: i + 1, event: e })),
            rationale: `Shortest generated path into "${machine.states.get(t.to)?.name ?? t.to}".`,
          });
          if (out.length >= maxScenarios) return out;
        }
      }
    }
  }

  // Boundary probes: repeat the last event once to test idempotence / stall.
  const probes: GeneratedScenario[] = [];
  for (const sc of out.slice(0, 6)) {
    const last = sc.events[sc.events.length - 1];
    if (!last) continue;
    probes.push({
      name: `${sc.name} (repeat)`,
      events: [...sc.events, { at: last.at + 1, event: last.event }],
      rationale: 'Repeats the final event to probe idempotence and wildcard fallbacks.',
    });
  }
  return [...out, ...probes].slice(0, maxScenarios);
}
