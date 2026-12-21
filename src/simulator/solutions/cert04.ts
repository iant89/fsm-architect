/**
 * Reference solution(s) for certification 04 — behaviourally verified against
 * the level contracts. Loaded lazily by the cheat menu (spec §10.8).
 */
import type { EditorGraph, FSMAction, GuardExpr, Scalar, CmpOp } from '../../fsm/model/types';
import { E, G, N, setOut } from './builders';

export const pcmp = (name: string, op: CmpOp, value: Scalar): GuardExpr => ({
  kind: 'cmp',
  target: 'payload',
  name,
  op,
  value,
});

/** Entry actions setting a batch of outputs at once. */
export const sets = (...pairs: [string, boolean][]) => pairs.map(([o, v]) => setOut(o, v));
export const startT = (timer: string, duration: number): FSMAction => ({ kind: 'startTimer', timer, duration });
export const cancelT = (timer: string): FSMAction => ({ kind: 'cancelTimer', timer });
export const incVar = (variable: string): FSMAction => ({ kind: 'increment', variable });
export const setVar = (variable: string, value: Scalar): FSMAction => ({ kind: 'setVar', variable, value });

/* Reference solutions for Certification 04. */

export function referenceSolution(levelId: number): EditorGraph {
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
