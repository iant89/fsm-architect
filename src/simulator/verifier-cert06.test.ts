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
const vcmp = (name: string, op: CmpOp, value: Scalar): GuardExpr => ({
  kind: 'cmp',
  target: 'var',
  name,
  op,
  value,
});

/** Entry actions setting a batch of outputs at once. */
const sets = (...pairs: [string, boolean][]) => pairs.map(([o, v]) => setOut(o, v));
const incVar = (variable: string, by = 1): FSMAction => ({ kind: 'increment', variable, by });
const setVar = (variable: string, value: Scalar): FSMAction => ({ kind: 'setVar', variable, value });
const startT = (timer: string, duration: number): FSMAction => ({ kind: 'startTimer', timer, duration });
const cancelT = (timer: string): FSMAction => ({ kind: 'cancelTimer', timer });
const emitEv = (event: string): FSMAction => ({ kind: 'emit', event });

/* Reference solutions for Certification 06. */

function referenceSolution(levelId: number): EditorGraph {
  switch (levelId) {
    case 51:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['motorRunning', false], ['faultLamp', false]), cancelT('watchdog')]),
          N.state('running', 'Running', [...sets(['motorRunning', true], ['faultLamp', false]), startT('watchdog', 30)]),
          N.state('faulted', 'Faulted', [...sets(['motorRunning', false], ['faultLamp', true]), cancelT('watchdog'), incVar('faults', 1)]),
          N.action('clearFaults', setVar('faults', 0), 'Clear fault count'),
        ],
        [
          E('start', 'idle'),
          E('idle', 'running', { event: 'startMotor' }),
          E('running', 'idle', { event: 'stopMotor' }),
          E('running', 'running', { event: 'feedbackPulse' }),
          E('running', 'faulted', { event: 'failureSignal' }),
          E('running', 'faulted', { event: 'timerExpired' }),
          E('faulted', 'clearFaults', { event: 'resetPressed' }),
          E('clearFaults', 'idle'),
        ],
      );
    case 52:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['tryingLamp', false], ['waitingLamp', false], ['connectedLamp', false], ['failedLamp', false]), setVar('attempts', 0), cancelT('attempt'), cancelT('backoff')]),
          N.state('trying', 'Trying', [...sets(['tryingLamp', true], ['waitingLamp', false], ['connectedLamp', false], ['failedLamp', false]), incVar('attempts', 1), startT('attempt', 25)]),
          N.condition('chkB1', vcmp('attempts', '==', 1), 'First failure?'),
          N.state('backoff1', 'Backoff 10', [...sets(['tryingLamp', false], ['waitingLamp', true]), startT('backoff', 10)]),
          N.condition('chkB2', vcmp('attempts', '==', 2), 'Second failure?'),
          N.state('backoff2', 'Backoff 20', [...sets(['tryingLamp', false], ['waitingLamp', true]), startT('backoff', 20)]),
          N.condition('chkB3', vcmp('attempts', '==', 3), 'Third failure?'),
          N.state('backoff3', 'Backoff 40', [...sets(['tryingLamp', false], ['waitingLamp', true]), startT('backoff', 40)]),
          N.state('failedPerm', 'Permanent failure', [...sets(['failedLamp', true], ['tryingLamp', false], ['waitingLamp', false]), setVar('attempts', 0), cancelT('attempt'), cancelT('backoff')]),
          N.state('connected', 'Connected', [...sets(['connectedLamp', true], ['tryingLamp', false], ['waitingLamp', false]), setVar('attempts', 0), cancelT('attempt'), cancelT('backoff')]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'trying', { event: 'connectRequested' }),
          E('trying', 'connected', { event: 'linkAck' }),
          E('trying', 'chkB1', { event: 'connectionLost' }),
          E('trying', 'chkB1', { event: 'timerExpired' }),
          E('chkB1', 'backoff1', { branch: 'true' }),
          E('chkB1', 'chkB2', { branch: 'false' }),
          E('chkB2', 'backoff2', { branch: 'true' }),
          E('chkB2', 'chkB3', { branch: 'false' }),
          E('chkB3', 'backoff3', { branch: 'true' }),
          E('chkB3', 'failedPerm', { branch: 'false' }),
          E('backoff1', 'trying', { event: 'timerExpired' }),
          E('backoff2', 'trying', { event: 'timerExpired' }),
          E('backoff3', 'trying', { event: 'timerExpired' }),
          E('connected', 'trying', { event: 'connectionLost' }),
          E('failedPerm', 'trying', { event: 'connectRequested' }),
        ],
      );
    case 53:
      return G(
        [
          N.start(),
          N.state('off', 'Off', [...sets(['primaryLamp', false], ['backupLamp', false], ['faultLamp', false]), cancelT('spinup')]),
          N.state('primary', 'Primary', [...sets(['primaryLamp', true], ['backupLamp', false], ['faultLamp', false]), cancelT('spinup')]),
          N.state('spinup', 'Backup spin-up', [...sets(['faultLamp', true], ['primaryLamp', false], ['backupLamp', true]), startT('spinup', 15)]),
          N.state('backup', 'Backup', [...sets(['faultLamp', true], ['backupLamp', true], ['primaryLamp', false]), cancelT('spinup')]),
        ],
        [
          E('start', 'off'),
          E('off', 'primary', { event: 'startSystem' }),
          E('primary', 'primary', { event: 'temperatureHigh' }),
          E('primary', 'primary', { event: 'temperatureNormal' }),
          E('primary', 'spinup', { event: 'primaryFailed' }),
          E('spinup', 'backup', { event: 'timerExpired' }),
          E('spinup', 'primary', { event: 'primaryRepaired' }),
          E('backup', 'primary', { event: 'primaryRepaired' }),
          E('backup', 'backup', { event: 'temperatureHigh' }),
        ],
      );
    case 54:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['beltLamp', false], ['reverseLamp', false], ['faultLamp', false]), cancelT('pause'), cancelT('clear'), cancelT('probe')]),
          N.state('running', 'Running', [...sets(['beltLamp', true], ['reverseLamp', false], ['faultLamp', false]), setVar('attempts', 0), cancelT('pause'), cancelT('clear'), cancelT('probe')]),
          N.state('stopped', 'Dwell', [...sets(['beltLamp', false], ['reverseLamp', false]), cancelT('clear'), cancelT('probe'), startT('pause', 15)]),
          N.state('clearing', 'Clearing', [...sets(['reverseLamp', true], ['beltLamp', false]), cancelT('pause'), cancelT('probe'), startT('clear', 10)]),
          N.state('probing', 'Probing', [...sets(['beltLamp', true], ['reverseLamp', false]), cancelT('pause'), cancelT('clear'), startT('probe', 10)]),
          N.action('incAttempts', incVar('attempts', 1), 'Count failed clear'),
          N.action('emitCounted', emitEv('counted'), 'Recheck attempts'),
          N.condition('chkAttempts', vcmp('attempts', '>=', 2), 'Attempts ≥ 2?'),
          N.state('faulted', 'Faulted', [...sets(['faultLamp', true], ['beltLamp', false], ['reverseLamp', false]), cancelT('pause'), cancelT('clear'), cancelT('probe')]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'running', { event: 'startConveyor' }),
          E('running', 'stopped', { event: 'blockageDetected' }),
          E('stopped', 'clearing', { event: 'timerExpired' }),
          E('clearing', 'probing', { event: 'timerExpired' }),
          E('probing', 'running', { event: 'timerExpired' }),
          E('probing', 'incAttempts', { event: 'blockageDetected' }),
          E('incAttempts', 'emitCounted'),
          E('emitCounted', 'stopped'),
          E('stopped', 'chkAttempts', { event: 'counted' }),
          E('chkAttempts', 'faulted', { branch: 'true' }),
          E('chkAttempts', 'stopped', { branch: 'false' }),
          E('stopped', 'stopped', { event: 'blockageDetected' }),
          E('clearing', 'clearing', { event: 'blockageDetected' }),
          E('faulted', 'idle', { event: 'resetPressed' }),
        ],
      );
    case 55:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['chargeLamp', false], ['reducedLamp', false], ['faultLamp', false], ['doneLamp', false])),
          N.state('fast', 'Fast charge', sets(['chargeLamp', true], ['reducedLamp', false], ['faultLamp', false], ['doneLamp', false])),
          N.state('reduced', 'Reduced charge', sets(['chargeLamp', true], ['reducedLamp', true], ['faultLamp', false], ['doneLamp', false])),
          N.state('disconnected', 'Disconnected — hot', sets(['chargeLamp', false], ['reducedLamp', false], ['faultLamp', true], ['doneLamp', false])),
          N.state('cooled', 'Cooled — safe', sets(['chargeLamp', false], ['reducedLamp', false], ['faultLamp', false], ['doneLamp', false])),
          N.state('done', 'Complete', sets(['chargeLamp', false], ['reducedLamp', false], ['faultLamp', false], ['doneLamp', true])),
        ],
        [
          E('start', 'idle'),
          E('idle', 'fast', { event: 'batteryInserted' }),
          E('fast', 'reduced', { event: 'tempWarning' }),
          E('fast', 'disconnected', { event: 'tempCritical' }),
          E('fast', 'done', { event: 'chargeComplete' }),
          E('fast', 'idle', { event: 'batteryRemoved' }),
          E('reduced', 'fast', { event: 'tempNormal' }),
          E('reduced', 'disconnected', { event: 'tempCritical' }),
          E('reduced', 'reduced', { event: 'tempWarning' }),
          E('reduced', 'done', { event: 'chargeComplete' }),
          E('reduced', 'idle', { event: 'batteryRemoved' }),
          E('disconnected', 'cooled', { event: 'tempNormal' }),
          E('disconnected', 'idle', { event: 'batteryRemoved' }),
          E('disconnected', 'disconnected', { event: 'tempCritical' }),
          E('cooled', 'fast', { event: 'batteryInserted' }),
          E('cooled', 'idle', { event: 'batteryRemoved' }),
          E('done', 'idle', { event: 'batteryRemoved' }),
        ],
      );
    case 56:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['movingLamp', false], ['stoppedLamp', false], ['rescueLamp', false], ['inspectionLamp', false])),
          N.state('moving', 'Moving', sets(['movingLamp', true])),
          N.state('emergency', 'Emergency stopped', sets(['movingLamp', false], ['stoppedLamp', true], ['rescueLamp', false], ['inspectionLamp', false])),
          N.state('rescuing', 'Rescuing', [...sets(['movingLamp', false], ['stoppedLamp', true], ['rescueLamp', true], ['inspectionLamp', false]), startT('rescue', 20)]),
          N.state('outOfService', 'Awaiting inspection', [...sets(['movingLamp', false], ['stoppedLamp', false], ['rescueLamp', false], ['inspectionLamp', true]), cancelT('rescue')]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'moving', { event: 'rideRequested' }),
          E('moving', 'idle', { event: 'arrivedAtFloor' }),
          E('idle', 'emergency', { event: 'emergencyPressed' }),
          E('moving', 'emergency', { event: 'emergencyPressed' }),
          E('emergency', 'rescuing', { event: 'rescueStarted' }),
          E('rescuing', 'outOfService', { event: 'timerExpired' }),
          E('outOfService', 'idle', { event: 'inspectionPassed' }),
          E('outOfService', 'outOfService', { event: 'rideRequested' }),
          E('emergency', 'emergency', { event: 'rideRequested' }),
          E('rescuing', 'rescuing', { event: 'rideRequested' }),
        ],
      );
    case 57:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['pumpLamp', false], ['isolationLamp', false], ['alarmLamp', false]), cancelT('verify')]),
          N.state('running', 'Running', sets(['pumpLamp', true], ['isolationLamp', false], ['alarmLamp', false])),
          N.state('isolated', 'Isolated', [...sets(['pumpLamp', false], ['isolationLamp', true], ['alarmLamp', true]), cancelT('verify')]),
          N.state('verifying', 'Verifying', [...sets(['pumpLamp', false], ['isolationLamp', true], ['alarmLamp', true]), startT('verify', 20)]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'running', { event: 'startPump' }),
          E('running', 'idle', { event: 'stopPump' }),
          E('running', 'isolated', { event: 'pressureLost' }),
          E('isolated', 'verifying', { event: 'pressureRestored' }),
          E('verifying', 'running', { event: 'timerExpired' }),
          E('verifying', 'isolated', { event: 'pressureLost' }),
          E('isolated', 'isolated', { event: 'startPump' }),
        ],
      );
    case 58:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', sets(['runningLamp', false], ['suspendedLamp', false], ['faultLamp', false])),
          N.state('producing', 'Producing', sets(['runningLamp', true], ['suspendedLamp', false], ['faultLamp', false])),
          N.state('suspended', 'Suspended', [...sets(['runningLamp', false], ['suspendedLamp', true], ['faultLamp', false]), startT('diag', 20)]),
          N.state('testing', 'Testing', [...sets(['runningLamp', false], ['suspendedLamp', true], ['faultLamp', false]), cancelT('diag')]),
          N.state('shutdown', 'Shutdown', [...sets(['runningLamp', false], ['suspendedLamp', false], ['faultLamp', true]), cancelT('diag')]),
        ],
        [
          E('start', 'idle'),
          E('idle', 'producing', { event: 'startProduction' }),
          E('producing', 'idle', { event: 'stopProduction' }),
          E('producing', 'producing', { event: 'unitInspected' }),
          E('producing', 'suspended', { event: 'checkerFault' }),
          E('suspended', 'testing', { event: 'timerExpired' }),
          E('testing', 'producing', { event: 'diagnosticPassed' }),
          E('testing', 'shutdown', { event: 'diagnosticFailed' }),
          E('shutdown', 'idle', { event: 'resetPressed' }),
        ],
      );
    case 59: {
      const agreePair = (zone: string): GuardExpr => ({
        kind: 'and',
        exprs: [vcmp('zoneA', '==', zone), vcmp('zoneB', '==', zone)],
      });
      const disagree: GuardExpr = {
        kind: 'not',
        expr: { kind: 'or', exprs: [agreePair('low'), agreePair('mid'), agreePair('high')] },
      };
      return G(
        [
          N.start(),
          N.state('tracking', 'Tracking', sets(['controlLamp', true], ['fallbackLamp', false], ['faultLamp', false])),
          N.condition('chkA1', pcmp('zone', '==', 'low'), 'A zone low?'),
          N.action('setALow', setVar('zoneA', 'low'), 'A := low'),
          N.condition('chkA2', pcmp('zone', '==', 'high'), 'A zone high?'),
          N.action('setAHigh', setVar('zoneA', 'high'), 'A := high'),
          N.action('setAMid', setVar('zoneA', 'mid'), 'A := mid'),
          N.condition('chkB1', pcmp('zone', '==', 'low'), 'B zone low?'),
          N.action('setBLow', setVar('zoneB', 'low'), 'B := low'),
          N.condition('chkB2', pcmp('zone', '==', 'high'), 'B zone high?'),
          N.action('setBHigh', setVar('zoneB', 'high'), 'B := high'),
          N.action('setBMid', setVar('zoneB', 'mid'), 'B := mid'),
          N.action('emitStored', emitEv('readingStored'), 'Compare zones'),
          N.condition('chkDisagree', disagree, 'Disagree?'),
          N.state('fallback', 'Fallback', sets(['controlLamp', false], ['fallbackLamp', true], ['faultLamp', true])),
        ],
        [
          E('start', 'tracking'),
          E('tracking', 'chkA1', { event: 'sensorAChanged' }),
          E('fallback', 'chkA1', { event: 'sensorAChanged' }),
          E('chkA1', 'setALow', { branch: 'true' }),
          E('chkA1', 'chkA2', { branch: 'false' }),
          E('chkA2', 'setAHigh', { branch: 'true' }),
          E('chkA2', 'setAMid', { branch: 'false' }),
          E('setALow', 'emitStored'),
          E('setAHigh', 'emitStored'),
          E('setAMid', 'emitStored'),
          E('tracking', 'chkB1', { event: 'sensorBChanged' }),
          E('fallback', 'chkB1', { event: 'sensorBChanged' }),
          E('chkB1', 'setBLow', { branch: 'true' }),
          E('chkB1', 'chkB2', { branch: 'false' }),
          E('chkB2', 'setBHigh', { branch: 'true' }),
          E('chkB2', 'setBMid', { branch: 'false' }),
          E('setBLow', 'emitStored'),
          E('setBHigh', 'emitStored'),
          E('setBMid', 'emitStored'),
          E('emitStored', 'tracking'),
          E('tracking', 'chkDisagree', { event: 'readingStored' }),
          E('chkDisagree', 'fallback', { branch: 'true' }),
          E('chkDisagree', 'tracking', { branch: 'false' }),
        ],
      );
    }
    case 60:
      return G(
        [
          N.start(),
          N.state('idle', 'Idle', [...sets(['runningLamp', false], ['isolateLamp', false], ['faultLamp', false]), cancelT('recover')]),
          N.state('running', 'Running', sets(['runningLamp', true], ['isolateLamp', false], ['faultLamp', false])),
          N.condition('chkSev', pcmp('severity', '==', 'major'), 'Major fault?'),
          N.action('incMinor', incVar('minorFaults', 1), 'Count minor fault'),
          N.action('emitCounted', emitEv('faultCounted'), 'Recheck escalation'),
          N.state('isolated', 'Isolated', [...sets(['runningLamp', false], ['isolateLamp', true], ['faultLamp', false]), startT('recover', 15)]),
          N.condition('chkEscalate', vcmp('minorFaults', '>=', 3), 'Minors ≥ 3?'),
          N.state('stoppedMajor', 'Major stop', [...sets(['runningLamp', false], ['isolateLamp', false], ['faultLamp', true]), cancelT('recover')]),
          N.action('resetMinors', setVar('minorFaults', 0), 'Clear minor count'),
        ],
        [
          E('start', 'idle'),
          E('idle', 'running', { event: 'startProcess' }),
          E('running', 'chkSev', { event: 'faultDetected' }),
          E('isolated', 'chkSev', { event: 'faultDetected' }),
          E('chkSev', 'stoppedMajor', { branch: 'true' }),
          E('chkSev', 'incMinor', { branch: 'false' }),
          E('incMinor', 'emitCounted'),
          E('emitCounted', 'isolated'),
          E('isolated', 'chkEscalate', { event: 'faultCounted' }),
          E('chkEscalate', 'stoppedMajor', { branch: 'true' }),
          E('chkEscalate', 'isolated', { branch: 'false' }),
          E('isolated', 'running', { event: 'timerExpired' }),
          E('stoppedMajor', 'resetMinors', { event: 'resetPressed' }),
          E('resetMinors', 'idle'),
          E('stoppedMajor', 'stoppedMajor', { event: 'faultDetected' }),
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
