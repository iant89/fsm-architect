import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import type { LevelDef } from '../levels/types';
import type { EditorGraph, FSMAction, GuardExpr, Scalar, CmpOp } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';

const pcmp = (name: string, op: CmpOp, value: Scalar): GuardExpr => ({
  kind: 'cmp',
  target: 'payload',
  name,
  op,
  value,
});

/** Entry actions setting a batch of outputs at once. */
const sets = (...pairs: [string, boolean][]) => pairs.map(([o, v]) => setOut(o, v));
const startT = (timer: string, duration: number): FSMAction => ({ kind: 'startTimer', timer, duration });
const cancelT = (timer: string): FSMAction => ({ kind: 'cancelTimer', timer });
const incVar = (variable: string): FSMAction => ({ kind: 'increment', variable });
const setVar = (variable: string, value: Scalar): FSMAction => ({ kind: 'setVar', variable, value });

/* Reference solutions for Certification 04. */

function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 31:
      return G(
        [
          N.start(),
          N.state('green', 'Green', [...sets(['greenLamp', true], ['amberLamp', false], ['redLamp', false], ['systemRunning', true]), startT('phase', 50)]),
          N.state('amber', 'Amber', [...sets(['greenLamp', false], ['amberLamp', true], ['redLamp', false], ['systemRunning', true]), startT('phase', 10)]),
          N.state('red', 'Red', [...sets(['greenLamp', false], ['amberLamp', false], ['redLamp', true], ['systemRunning', true]), startT('phase', 40)]),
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
    case 32:
      return G(
        [
          N.start(),
          N.state('closed', 'Closed', [...sets(['doorOpen', false], ['doorLight', false]), cancelT('hold')]),
          N.state('open', 'Open', [...sets(['doorOpen', true], ['doorLight', true]), startT('hold', 40)]),
        ],
        [
          E('start', 'closed'),
          E('closed', 'open', { event: 'approachDetected' }),
          E('closed', 'closed', { event: 'obstructionDetected' }),
          E('open', 'open', { event: 'approachDetected' }),
          E('open', 'open', { event: 'obstructionDetected' }),
          E('open', 'closed', { event: 'closeRequested' }),
          E('open', 'closed', { event: 'timerExpired' }),
        ],
      );
    case 33:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['armedLamp', false], ['exitLamp', false], ['sirenOn', false]), cancelT('exitDelay')]),
          N.state('arming', 'Arming', [...sets(['armedLamp', false], ['exitLamp', true], ['sirenOn', false]), startT('exitDelay', 50)]),
          // Quiet resting state: acknowledging movement must not restart the
          // countdown, so no entry actions — the same timer keeps running.
          N.state('ack', 'Acknowledged'),
          N.state('armed', 'Armed', [...sets(['armedLamp', true], ['exitLamp', false]), cancelT('exitDelay')]),
          N.state('alarm', 'Alarm', sets(['armedLamp', true], ['exitLamp', false], ['sirenOn', true])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'arming', { event: 'armRequested' }),
          E('idle', 'idle', { event: 'intruderDetected' }),
          E('arming', 'idle', { event: 'disarmEntered' }),
          E('arming', 'armed', { event: 'timerExpired' }),
          E('arming', 'ack', { event: 'intruderDetected' }),
          E('ack', 'ack', { event: 'intruderDetected' }),
          E('ack', 'armed', { event: 'timerExpired' }),
          E('ack', 'idle', { event: 'disarmEntered' }),
          E('armed', 'idle', { event: 'disarmEntered' }),
          E('armed', 'alarm', { event: 'intruderDetected' }),
          E('alarm', 'idle', { event: 'disarmEntered' }),
        ],
      );
    case 34:
      return G(
        [
          N.start(),
          N.state('running', 'Running', [...sets(['machineRunning', true], ['warningLamp', false], ['shutdownLamp', false]), startT('watch', 60)]),
          N.state('idleWarn', 'Warning', [...sets(['machineRunning', false], ['warningLamp', true], ['shutdownLamp', false]), startT('grace', 30)]),
          N.state('shutdown', 'Shutdown', [...sets(['machineRunning', false], ['warningLamp', false], ['shutdownLamp', true]), cancelT('watch'), cancelT('grace')]),
        ],
        [
          E('start', 'running'),
          E('running', 'running', { event: 'operatorActive' }),
          E('running', 'idleWarn', { event: 'timerExpired' }),
          E('idleWarn', 'running', { event: 'operatorActive' }),
          E('idleWarn', 'shutdown', { event: 'timerExpired' }),
          E('shutdown', 'running', { event: 'operatorActive' }),
        ],
      );
    case 35:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['pumpOn', false], ['doneLamp', false]), cancelT('water')]),
          N.state('watering', 'Watering', [...sets(['pumpOn', true], ['doneLamp', false]), startT('water', 80)]),
          N.state('paused', 'Paused', [setOut('pumpOn', false), cancelT('water')]),
          N.state('done', 'Done', sets(['pumpOn', false], ['doneLamp', true])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'watering', { event: 'startWatering' }),
          E('watering', 'done', { event: 'timerExpired' }),
          E('watering', 'idle', { event: 'stopWatering' }),
          E('watering', 'paused', { event: 'pauseWatering' }),
          E('paused', 'watering', { event: 'resumeWatering' }),
          E('paused', 'idle', { event: 'stopWatering' }),
          E('done', 'watering', { event: 'startWatering' }),
        ],
      );
    case 36:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['heaterOn', false], ['doneLamp', false], ['pausedLamp', false]), cancelT('preheat'), cancelT('cook')]),
          N.state('preheating', 'Preheating', [...sets(['heaterOn', true], ['doneLamp', false], ['pausedLamp', false]), startT('preheat', 30)]),
          N.state('cooking', 'Cooking', [...sets(['heaterOn', true], ['pausedLamp', false]), startT('cook', 100)]),
          N.condition('chkPre', pcmp('timer', '==', 'preheat'), 'Preheat done?'),
          N.condition('chkCook', pcmp('timer', '==', 'cook'), 'Cook done?'),
          N.state('paused', 'Paused', [...sets(['heaterOn', false], ['pausedLamp', true]), cancelT('preheat'), cancelT('cook')]),
          N.state('done', 'Done', sets(['heaterOn', false], ['doneLamp', true], ['pausedLamp', false])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'preheating', { event: 'startCooking' }),
          E('preheating', 'chkPre', { event: 'timerExpired' }),
          E('chkPre', 'cooking', { branch: 'true' }),
          E('chkPre', 'preheating', { branch: 'false' }),
          E('cooking', 'chkCook', { event: 'timerExpired' }),
          E('chkCook', 'done', { branch: 'true' }),
          E('chkCook', 'cooking', { branch: 'false' }),
          E('preheating', 'paused', { event: 'doorOpened' }),
          E('cooking', 'paused', { event: 'doorOpened' }),
          E('paused', 'cooking', { event: 'doorClosed' }),
          E('done', 'preheating', { event: 'startCooking' }),
        ],
      );
    case 37:
      return G(
        [
          N.start(),
          N.state('closed', 'Closed', [...sets(['doorsOpen', false], ['doorClosedLamp', true]), cancelT('hold'), cancelT('close')]),
          N.state('open', 'Open', [...sets(['doorsOpen', true], ['doorClosedLamp', false]), startT('hold', 40)]),
          N.state('closing', 'Closing', [...sets(['doorsOpen', false], ['doorClosedLamp', false]), startT('close', 10)]),
        ],
        [
          E('start', 'closed'),
          E('closed', 'open', { event: 'callButton' }),
          E('open', 'closing', { event: 'timerExpired' }),
          E('open', 'open', { event: 'obstructionDetected' }),
          E('open', 'open', { event: 'callButton' }),
          E('closing', 'closed', { event: 'timerExpired' }),
          E('closing', 'open', { event: 'obstructionDetected' }),
          E('closing', 'open', { event: 'callButton' }),
        ],
      );
    case 38:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['attemptLamp', false], ['retryLamp', false], ['connectedLamp', false], ['faultLamp', false]), setVar('attempts', 0), cancelT('attempt'), cancelT('backoff')]),
          N.state('trying', 'Trying', [...sets(['attemptLamp', true], ['retryLamp', false], ['faultLamp', false]), startT('attempt', 30)]),
          N.state('backoff', 'Backoff', [...sets(['attemptLamp', false], ['retryLamp', true]), startT('backoff', 50)]),
          N.action('inc', incVar('attempts'), 'Count attempt'),
          N.condition('chkLimit', { kind: 'cmp', target: 'var', name: 'attempts', op: '>=', value: 3 }, 'Attempts exhausted?'),
          N.state('connected', 'Connected', [...sets(['connectedLamp', true], ['attemptLamp', false], ['retryLamp', false]), setVar('attempts', 0), cancelT('attempt'), cancelT('backoff')]),
          N.state('failed', 'Failed', [...sets(['faultLamp', true], ['attemptLamp', false], ['retryLamp', false]), setVar('attempts', 0)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'trying', { event: 'connectRequested' }),
          E('trying', 'connected', { event: 'connectionAck' }),
          E('trying', 'backoff', { event: 'connectionFailed' }),
          E('trying', 'backoff', { event: 'timerExpired' }),
          E('backoff', 'inc', { event: 'timerExpired' }),
          E('inc', 'chkLimit'),
          E('chkLimit', 'failed', { branch: 'true' }),
          E('chkLimit', 'trying', { branch: 'false' }),
          E('failed', 'trying', { event: 'connectRequested' }),
          E('connected', 'trying', { event: 'connectRequested' }),
        ],
      );
    case 39:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['chargingLamp', false], ['completeLamp', false], ['faultLamp', false]), cancelT('charge')]),
          N.condition('chkLevel', pcmp('level', '==', 'low'), 'Low battery?'),
          N.state('fast', 'Fast charge', [...sets(['chargingLamp', true], ['completeLamp', false], ['faultLamp', false]), startT('charge', 40)]),
          N.state('slow', 'Slow charge', [...sets(['chargingLamp', true], ['completeLamp', false], ['faultLamp', false]), startT('charge', 120)]),
          N.state('complete', 'Complete', [...sets(['chargingLamp', false], ['completeLamp', true], ['faultLamp', false]), cancelT('charge')]),
          N.state('fault', 'Fault', [...sets(['chargingLamp', false], ['completeLamp', false], ['faultLamp', true]), cancelT('charge')]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'chkLevel', { event: 'batteryInserted' }),
          E('chkLevel', 'fast', { branch: 'true' }),
          E('chkLevel', 'slow', { branch: 'false' }),
          E('fast', 'complete', { event: 'chargeComplete' }),
          E('fast', 'complete', { event: 'timerExpired' }),
          E('fast', 'idle', { event: 'batteryRemoved' }),
          E('fast', 'fault', { event: 'overheatDetected' }),
          E('slow', 'complete', { event: 'chargeComplete' }),
          E('slow', 'complete', { event: 'timerExpired' }),
          E('slow', 'idle', { event: 'batteryRemoved' }),
          E('slow', 'fault', { event: 'overheatDetected' }),
          E('complete', 'idle', { event: 'batteryRemoved' }),
          E('fault', 'idle', { event: 'batteryRemoved' }),
        ],
      );
    case 40:
      return G(
        [
          N.start(),
          N.state('running', 'Running', [...sets(['lineRunning', true], ['stage1Lamp', false], ['stage2Lamp', false], ['stage3Lamp', false], ['shutdownCompleteLamp', false], ['estopLamp', false]), cancelT('stage')]),
          N.state('stage1', 'Stage 1', [...sets(['lineRunning', false], ['stage1Lamp', true], ['stage2Lamp', false], ['stage3Lamp', false]), startT('stage', 30)]),
          N.state('stage2', 'Stage 2', [...sets(['lineRunning', false], ['stage1Lamp', false], ['stage2Lamp', true], ['stage3Lamp', false]), startT('stage', 30)]),
          N.state('stage3', 'Stage 3', [...sets(['lineRunning', false], ['stage2Lamp', false], ['stage3Lamp', true]), startT('stage', 30)]),
          N.state('off', 'Off', [...sets(['stage3Lamp', false], ['shutdownCompleteLamp', true]), cancelT('stage')]),
          N.state('estopped', 'E-stopped', [...sets(['lineRunning', false], ['stage1Lamp', false], ['stage2Lamp', false], ['stage3Lamp', false], ['shutdownCompleteLamp', false], ['estopLamp', true]), cancelT('stage')]),
        ],
        [
          E('start', 'running'),
          E('running', 'stage1', { event: 'shutdownRequested' }),
          E('stage1', 'stage2', { event: 'timerExpired' }),
          E('stage2', 'stage3', { event: 'timerExpired' }),
          E('stage3', 'off', { event: 'timerExpired' }),
          E('running', 'estopped', { event: 'estopPressed' }),
          E('stage1', 'estopped', { event: 'estopPressed' }),
          E('stage2', 'estopped', { event: 'estopPressed' }),
          E('stage3', 'estopped', { event: 'estopPressed' }),
          E('off', 'running', { event: 'resetPressed' }),
          E('estopped', 'running', { event: 'resetPressed' }),
        ],
      );
    default:
      throw new Error(`no reference for level ${levelId}`);
  }
}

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
