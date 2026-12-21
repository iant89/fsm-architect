import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';
import { pcmp, referenceSolution } from './solutions/cert02';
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

describe('Certification 02 solvability', () => {
  for (let id = 11; id <= 20; id += 1) {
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
  it('Level 17 as two chained Conditions also passes (vs one AND condition)', () => {
    const level = getLevel(17)!;
    const alt = G(
      [
        N.start(),
        N.state('idle', 'Idle', [setOut('watering', false)]),
        N.condition('dry?', pcmp('soilMoisture', '<', 30), 'Dry?'),
        N.condition('rain?', pcmp('raining', '==', false), 'Not raining?'),
        N.state('watering', 'Watering', [setOut('watering', true)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'dry?', { event: 'sensorUpdate' }),
        E('watering', 'dry?', { event: 'sensorUpdate' }),
        E('dry?', 'rain?', { branch: 'true' }),
        E('dry?', 'idle', { branch: 'false' }),
        E('rain?', 'watering', { branch: 'true' }),
        E('rain?', 'idle', { branch: 'false' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('unsafe machines fail the inspection (§12.2)', () => {
  it('a clearance gate that grants everything fails safety and caps the score', () => {
    const level = getLevel(20)!;
    const reckless = G(
      [
        N.start(),
        N.state('idle', 'Idle', [setOut('clearanceGranted', false), setOut('clearanceDenied', false)]),
        N.condition('chk', { kind: 'always' }, 'Wave through'),
        N.state('granted', 'Granted', [setOut('clearanceGranted', true), setOut('clearanceDenied', false)]),
        N.state('denied', 'Denied', [setOut('clearanceDenied', true), setOut('clearanceGranted', false)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'chk', { event: 'clearanceCheck' }),
        E('chk', 'granted', { branch: 'true' }),
        E('chk', 'denied', { branch: 'false' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
    const safety = result.requirementResults.find((r) => r.requirement.id === 'l20-safe');
    expect(safety?.passed).toBe(false);
  });
});
