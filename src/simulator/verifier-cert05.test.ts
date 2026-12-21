import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph, FSMAction } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';
import { pcmp, vcmp, sets, incVar, decVar, setVar, emitEv, referenceSolution } from './solutions/cert05';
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

describe('Certification 05 solvability', () => {
  for (let id = 41; id <= 50; id += 1) {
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
  it('Level 43 capacity checked before counting also passes', () => {
    const level = getLevel(43)!;
    // Capacity is tested on arrival (before incrementing) as well as after.
    const alt = G(
      [
        N.start(),
        N.state('counting', 'Counting', sets(['vacantLamp', true], ['fullLamp', false])),
        N.condition('chkPre', vcmp('occupied', '>=', 3), 'Already full?'),
        N.action('inc', incVar('occupied', 1), 'Car enters'),
        N.action('dec', decVar('occupied', 1), 'Car leaves'),
        N.action('emitCounted', emitEv('counted'), 'Recheck capacity'),
        N.condition('chkPost', vcmp('occupied', '>=', 3), 'Full now?'),
        N.state('full', 'Full', sets(['fullLamp', true], ['vacantLamp', false])),
      ],
      [
        E('start', 'counting'),
        E('counting', 'chkPre', { event: 'vehicleArrived' }),
        E('chkPre', 'full', { branch: 'true' }),
        E('chkPre', 'inc', { branch: 'false' }),
        E('inc', 'emitCounted'),
        E('emitCounted', 'counting'),
        E('counting', 'chkPost', { event: 'counted' }),
        E('chkPost', 'full', { branch: 'true' }),
        E('chkPost', 'counting', { branch: 'false' }),
        E('full', 'full', { event: 'vehicleArrived' }),
        E('counting', 'dec', { event: 'vehicleDeparted' }),
        E('full', 'dec', { event: 'vehicleDeparted' }),
        E('dec', 'emitCounted'),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });

  it('Level 46 failure count encoded in prompt states also passes', () => {
    const level = getLevel(46)!;
    // Counting lives in the states (Prompt0/1/2), mirrored into the
    // failures variable by entry actions so totals still land correctly.
    const prompt = (id: string, name: string, entry: FSMAction) =>
      N.state(id, name, [setOut('welcomeLamp', false), setOut('lockedLamp', false), entry]);
    const alt = G(
      [
        N.start(),
        prompt('prompt0', 'Prompt · 0 fails', setVar('failures', 0)),
        prompt('prompt1', 'Prompt · 1 fail', incVar('failures', 1)),
        prompt('prompt2', 'Prompt · 2 fails', incVar('failures', 1)),
        N.condition('chkOk0', pcmp('success', '==', true), 'Valid?'),
        N.condition('chkOk1', pcmp('success', '==', true), 'Valid?'),
        N.condition('chkOk2', pcmp('success', '==', true), 'Valid?'),
        N.state('welcome', 'Welcome', [...sets(['welcomeLamp', true], ['lockedLamp', false]), setVar('failures', 0)]),
        N.state('locked', 'Locked', [...sets(['lockedLamp', true], ['welcomeLamp', false]), incVar('failures', 1)]),
        N.state('lockedAck', 'Locked'),
      ],
      [
        E('start', 'prompt0'),
        E('prompt0', 'chkOk0', { event: 'loginAttempt' }),
        E('chkOk0', 'welcome', { branch: 'true' }),
        E('chkOk0', 'prompt1', { branch: 'false' }),
        E('prompt1', 'chkOk1', { event: 'loginAttempt' }),
        E('chkOk1', 'welcome', { branch: 'true' }),
        E('chkOk1', 'prompt2', { branch: 'false' }),
        E('prompt2', 'chkOk2', { event: 'loginAttempt' }),
        E('chkOk2', 'welcome', { branch: 'true' }),
        E('chkOk2', 'locked', { branch: 'false' }),
        E('welcome', 'prompt0', { event: 'logout' }),
        E('locked', 'lockedAck', { event: 'loginAttempt' }),
        E('lockedAck', 'lockedAck', { event: 'loginAttempt' }),
        E('locked', 'prompt0', { event: 'unlockPressed' }),
        E('lockedAck', 'prompt0', { event: 'unlockPressed' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('threshold violations fail safety (§12.2)', () => {
  it('a filler that never checks its target fails inspection', () => {
    const level = getLevel(44)!;
    const reckless = G(
      [
        N.start(),
        N.state('idle', 'Idle', [...sets(['fillingLamp', false], ['targetLamp', false]), setVar('dispensed', 0)]),
        // Counts on entry, self-loops forever — the target check is missing.
        N.state('filling', 'Filling', [setOut('fillingLamp', true), incVar('dispensed', 1)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'filling', { event: 'startFill' }),
        E('idle', 'idle', { event: 'dispensePulse' }),
        E('filling', 'filling', { event: 'dispensePulse' }),
        E('filling', 'idle', { event: 'stopPressed' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
  });
});
