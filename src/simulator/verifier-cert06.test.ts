import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';
import { sets, incVar, startT, cancelT, referenceSolution } from './solutions/cert06';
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

describe('Certification 06 solvability', () => {
  for (let id = 51; id <= 60; id += 1) {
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
  it('Level 53 backup engaging immediately also passes', () => {
    const level = getLevel(53)!;
    // No spin-up state/timer: the backup takes over the moment the primary fails.
    const alt = G(
      [
        N.start(),
        N.state('off', 'Off', sets(['primaryLamp', false], ['backupLamp', false], ['faultLamp', false])),
        N.state('primary', 'Primary', sets(['primaryLamp', true], ['backupLamp', false], ['faultLamp', false])),
        N.state('backup', 'Backup', sets(['faultLamp', true], ['backupLamp', true], ['primaryLamp', false])),
      ],
      [
        E('start', 'off'),
        E('off', 'primary', { event: 'startSystem' }),
        E('primary', 'primary', { event: 'temperatureHigh' }),
        E('primary', 'primary', { event: 'temperatureNormal' }),
        E('primary', 'backup', { event: 'primaryFailed' }),
        E('backup', 'primary', { event: 'primaryRepaired' }),
        E('backup', 'backup', { event: 'temperatureHigh' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });

  it('Level 57 restarting without a verify window also passes', () => {
    const level = getLevel(57)!;
    // Restored pressure restarts the pump directly — no prove-stable state.
    const alt = G(
      [
        N.start(),
        N.state('idle', 'Idle', sets(['pumpLamp', false], ['isolationLamp', false], ['alarmLamp', false])),
        N.state('running', 'Running', sets(['pumpLamp', true], ['isolationLamp', false], ['alarmLamp', false])),
        N.state('isolated', 'Isolated', sets(['pumpLamp', false], ['isolationLamp', true], ['alarmLamp', true])),
      ],
      [
        E('start', 'idle'),
        E('idle', 'running', { event: 'startPump' }),
        E('running', 'idle', { event: 'stopPump' }),
        E('running', 'isolated', { event: 'pressureLost' }),
        E('isolated', 'running', { event: 'pressureRestored' }),
        E('isolated', 'isolated', { event: 'startPump' }),
      ],
    );
    const result = verify(level, alt);
    expect(result.passed).toBe(true);
    expect(result.requirementResults.filter((r) => !r.passed)).toEqual([]);
  });
});

describe('interlock violations fail safety (§12.2)', () => {
  it('a motor monitor that leaves the motor running on fault fails inspection', () => {
    const level = getLevel(51)!;
    const reckless = G(
      [
        N.start(),
        N.state('idle', 'Idle', [...sets(['motorRunning', false], ['faultLamp', false]), cancelT('watchdog')]),
        N.state('running', 'Running', [...sets(['motorRunning', true], ['faultLamp', false]), startT('watchdog', 30)]),
        // Faults are reported but the motor is never actually cut.
        N.state('faulted', 'Faulted', [setOut('faultLamp', true), incVar('faults', 1)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'running', { event: 'startMotor' }),
        E('running', 'idle', { event: 'stopMotor' }),
        E('running', 'running', { event: 'feedbackPulse' }),
        E('running', 'faulted', { event: 'failureSignal' }),
        E('running', 'faulted', { event: 'timerExpired' }),
        E('faulted', 'idle', { event: 'resetPressed' }),
      ],
    );
    const result = verify(level, reckless);
    expect(result.safetyViolation).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.score).toBeLessThan(500);
  });
});
