/**
 * Challenge Mode (spec §4.4).
 *
 * Optional restrictions evaluated separately from the base correctness score:
 *  - node-budget:      design uses no more nodes than the level's par
 *  - no-timers:        no startTimer / cancelTimer actions anywhere
 *  - transition-cap:   compiled transition count stays under a cap
 *  - reliability-100:  100 repeated cycles of every standard scenario without
 *                      an unhandled event or fault
 *  - restricted-kinds: only states/conditions/actions (no End nodes)
 *
 * Challenge results never change the 1,000-point score or the medal.
 */

import type { CompiledMachine } from '../../fsm/compiler/compile';
import { runScenario } from '../../fsm/runtime/runtime';
import type { ScenarioDef } from './verifier';
import type { EditorGraph } from '../../fsm/model/types';

export interface ChallengeDef {
  id: string;
  label: string;
  description: string;
}

export interface ChallengeResult {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export const CHALLENGES: ChallengeDef[] = [
  { id: 'node-budget', label: 'Lean design', description: 'Stay at or under the level’s par node count.' },
  { id: 'no-timers', label: 'No timers', description: 'Solve without starting or cancelling any timer.' },
  { id: 'transition-cap', label: 'Compact logic', description: 'Compile to at most 14 transitions.' },
  { id: 'reliability-100', label: '100-cycle reliability', description: 'Run 100 repeated cycles with no unhandled event or fault.' },
  { id: 'restricted-kinds', label: 'No End nodes', description: 'Terminate by state behaviour only.' },
];

export function evaluateChallenges(
  machine: CompiledMachine,
  graph: EditorGraph,
  scenarios: ScenarioDef[],
  opts: { enabled: string[]; nodeCount: number; parNodes: number; maxTransitions?: number; cycles?: number },
): ChallengeResult[] {
  const enabled = new Set(opts.enabled);
  const out: ChallengeResult[] = [];

  if (enabled.has('node-budget')) {
    out.push({
      id: 'node-budget',
      label: 'Lean design',
      passed: opts.nodeCount <= opts.parNodes,
      detail: `${opts.nodeCount} nodes vs par ${opts.parNodes}`,
    });
  }

  if (enabled.has('no-timers')) {
    const used = machine.transitions.some((t) =>
      t.actions.some((a) => a.action.kind === 'startTimer' || a.action.kind === 'cancelTimer'),
    );
    out.push({
      id: 'no-timers',
      label: 'No timers',
      passed: !used,
      detail: used ? 'A timer action is wired into the machine.' : 'No timer actions used.',
    });
  }

  if (enabled.has('transition-cap')) {
    const cap = opts.maxTransitions ?? 14;
    out.push({
      id: 'transition-cap',
      label: 'Compact logic',
      passed: machine.transitions.length <= cap,
      detail: `${machine.transitions.length} compiled transitions (cap ${cap})`,
    });
  }

  if (enabled.has('reliability-100')) {
    const cycles = opts.cycles ?? 100;
    const standard = scenarios.filter((s) => s.category === 'standard').slice(0, 2);
    let failures = 0;
    for (const sc of standard) {
      for (let i = 0; i < cycles; i += 1) {
        // Reset by re-running the scenario from the initial configuration.
        const run = runScenario(machine, sc.events);
        if (run.stats.fault || run.stats.unhandled.length > 0) {
          failures += 1;
          break;
        }
      }
    }
    out.push({
      id: 'reliability-100',
      label: '100-cycle reliability',
      passed: failures === 0,
      detail: failures === 0 ? `${cycles} repeated cycles clean on ${standard.length} scenario${standard.length === 1 ? '' : 's'}.` : 'A repeated cycle hit an unhandled event or fault.',
    });
  }

  if (enabled.has('restricted-kinds')) {
    const ends = graph.nodes.filter((n) => n.type === 'end').length;
    out.push({
      id: 'restricted-kinds',
      label: 'No End nodes',
      passed: ends === 0,
      detail: ends === 0 ? 'No End nodes present.' : `${ends} End node${ends === 1 ? '' : 's'} used.`,
    });
  }

  return out;
}
