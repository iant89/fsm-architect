import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N } from '../test-helpers';
import { sets, referenceSolution } from './solutions/cert03';
function verify(level: LevelDef, graph: EditorGraph) {
  const { machine, issues } = compileGraph(graph, level.catalogs);
  expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
  expect(machine).not.toBeNull();
  return verifyMachine(machine!, level.scenarios, {
    nodeCount: graph.nodes.length,
    parNodes: level.parNodes,
    passScore: level.passScore,
    hintLevel: 0,
  });
}

describe('Certification 03 solvability', () => {
  for (let id = 21; id <= 30; id += 1) {
    it(`Level ${id} reference machine passes its contract`, () => {
      const level = getLevel(id)!;
      expect(level).toBeDefined();
      const result = verify(level, referenceSolution(id));
      const failures = result.requirementResults.filter((r) => !r.passed);
      expect(failures.map((f) => `${f.scenario} :: ${f.requirement.id} :: ${f.detail}`)).toEqual([]);
      expect(result.passed).toBe(true);
      expect(result.score).toBeGreaterThanOrEqual(700);
    });
  }
});

describe('alternate topologies (§2.2)', () => {
  it('Level 26 recirculating straight to Treating also passes', () => {
    const level = getLevel(26)!;
    const base = referenceSolution(26);
    // Rewire the recirculate return: Recirculating -> Treating (skip re-filter).
    const alt: EditorGraph = {
      ...base,
      edges: base.edges.map((e) =>
        e.id && e.source === 'recirculating' && e.target === 'filtering'
          ? { ...e, target: 'treating' }
          : e,
      ),
    };
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('interlock violations fail safety (§12.2)', () => {
  it('a press without the safety interlock fails inspection', () => {
    const level = getLevel(29)!;
    const reckless = G(
      [
        N.start(),
        N.state('idle', 'Idle', sets(['clampEngaged', false], ['pressActive', false], ['pressureReleasing', false], ['pressCycleDone', false])),
        N.state('clamping', 'Clamping', sets(['clampEngaged', true])),
        N.state('pressing', 'Pressing', sets(['pressActive', true])),
        N.state('releasing', 'Releasing', sets(['pressureReleasing', true], ['pressActive', false])),
        N.state('done', 'Done', sets(['pressCycleDone', true], ['clampEngaged', false], ['pressureReleasing', false])),
      ],
      [
        E('start', 'idle'),
        E('idle', 'clamping', { event: 'cycleStart' }), // no safety check at all
        E('clamping', 'pressing', { event: 'clamped' }),
        E('pressing', 'releasing', { event: 'pressComplete' }),
        E('releasing', 'done', { event: 'pressureReleased' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
  });
});
