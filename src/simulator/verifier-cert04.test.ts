import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N } from '../test-helpers';
import { sets, startT, cancelT, referenceSolution } from './solutions/cert04';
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

describe('Certification 04 solvability', () => {
  for (let id = 31; id <= 40; id += 1) {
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
  it('Level 32 hold started by path actions also passes', () => {
    const level = getLevel(32)!;
    // Same behavior, different structure: the hold timer is started by an
    // Action node on each incoming path instead of Open's entry actions.
    const alt = G(
      [
        N.start(),
        N.state('closed', 'Closed', [...sets(['doorOpen', false], ['doorLight', false]), cancelT('hold')]),
        N.action('armHold', startT('hold', 40), 'Start hold'),
        N.state('open', 'Open', sets(['doorOpen', true], ['doorLight', true])),
      ],
      [
        E('start', 'closed'),
        E('closed', 'armHold', { event: 'approachDetected' }),
        E('open', 'armHold', { event: 'approachDetected' }),
        E('open', 'armHold', { event: 'obstructionDetected' }),
        E('armHold', 'open'),
        E('open', 'closed', { event: 'closeRequested' }),
        E('open', 'closed', { event: 'timerExpired' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });

  it('Level 36 single reused stage timer also passes', () => {
    const level = getLevel(36)!;
    // One timer restarted per phase instead of two named timers + conditions.
    const alt = G(
      [
        N.start(),
        N.state('idle', 'Idle', [...sets(['heaterOn', false], ['doneLamp', false], ['pausedLamp', false]), cancelT('stage')]),
        N.state('preheating', 'Preheating', [...sets(['heaterOn', true], ['doneLamp', false], ['pausedLamp', false]), startT('stage', 30)]),
        N.state('cooking', 'Cooking', [...sets(['heaterOn', true], ['pausedLamp', false]), startT('stage', 100)]),
        N.state('paused', 'Paused', [...sets(['heaterOn', false], ['pausedLamp', true]), cancelT('stage')]),
        N.state('done', 'Done', sets(['heaterOn', false], ['doneLamp', true], ['pausedLamp', false])),
      ],
      [
        E('start', 'idle'),
        E('idle', 'preheating', { event: 'startCooking' }),
        E('preheating', 'cooking', { event: 'timerExpired' }),
        E('cooking', 'done', { event: 'timerExpired' }),
        E('preheating', 'paused', { event: 'doorOpened' }),
        E('cooking', 'paused', { event: 'doorOpened' }),
        E('paused', 'cooking', { event: 'doorClosed' }),
        E('done', 'preheating', { event: 'startCooking' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('interlock violations fail safety (§12.2)', () => {
  it('a traffic light that leaves lamps burning together fails inspection', () => {
    const level = getLevel(31)!;
    const reckless = G(
      [
        N.start(),
        // Each phase only switches its own lamp ON and never clears the rest.
        N.state('green', 'Green', [...sets(['greenLamp', true], ['systemRunning', true]), startT('phase', 50)]),
        N.state('amber', 'Amber', [...sets(['amberLamp', true], ['systemRunning', true]), startT('phase', 10)]),
        N.state('red', 'Red', [...sets(['redLamp', true], ['systemRunning', true]), startT('phase', 40)]),
        N.state('off', 'Off', [...sets(['greenLamp', false], ['amberLamp', false], ['redLamp', false], ['systemRunning', false]), cancelT('phase')]),
      ],
      [
        E('start', 'green'),
        E('green', 'amber', { event: 'timerExpired' }),
        E('amber', 'red', { event: 'timerExpired' }),
        E('red', 'green', { event: 'timerExpired' }),
        E('green', 'off', { event: 'powerCut' }),
        E('amber', 'off', { event: 'powerCut' }),
        E('red', 'off', { event: 'powerCut' }),
        E('off', 'green', { event: 'powerRestore' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
  });
});
