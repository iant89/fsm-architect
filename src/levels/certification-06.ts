/**
 * Certification 06 — Fault Tolerance (Levels 51–60).
 *
 * Focus (spec §13): fault detection, retry policies, recovery, fallback,
 * and safety. Machines here expect things to go wrong: watchdogs trip when
 * feedback stops, reconnects back off before giving up for good, backups
 * spin up when primaries fail, blocked conveyors attempt controlled
 * recoveries, overheating chargers disconnect, and disagreeing sensors
 * force a safe fallback. Faults latch; recovery paths (reset, repair,
 * re-verification) are explicit.
 *
 * Contracts remain purely behavioral (§10.2). Timing details stated in the
 * briefs (watchdog periods, backoff waits) are judged by observable
 * sequences and end states, so e.g. a cooling backup that engages
 * immediately and one that spins up over 15 ticks are equally acceptable
 * if the observable behavior matches. Counter updates are landed in a
 * resting state before conditions branch on them (guards see pre-action
 * values — see Certification 05).
 */

import type { GuardExpr } from '../fsm/model/types';
import type { LevelDef } from './types';
import { ev, starter } from './shared';

const ALL_NODES: LevelDef['allowedNodes'] = ['start', 'state', 'condition', 'action', 'end'];

const outIs = (name: string): GuardExpr => ({
  kind: 'cmp',
  target: 'output',
  name,
  op: '==',
  value: true,
});
const notBoth = (a: string, b: string): GuardExpr => ({
  kind: 'not',
  expr: { kind: 'and', exprs: [outIs(a), outIs(b)] },
});

/** The shared timer-expiry event; `values` lists this level's timer names. */
const timerEvent = (timers: string[]) => ({
  name: 'timerExpired',
  label: 'Timer expired',
  payloadFields: [{ name: 'timer', label: 'Timer', type: 'enum' as const, values: timers }],
});

export const CERT06_LEVELS: LevelDef[] = [
  {
    id: 51,
    title: 'Motor failure monitor',
    certification: 6,
    endResult: 'A motor that stops reporting feedback is stopped safely and flagged.',
    steps: ['Run motor', 'Feedback pulses reset a 30-tick watchdog', 'Timeout or failure signal → faulted stop'],
    description:
      'A drive motor must prove it is alive: while running, it emits feedback pulses, and a 30-tick watchdog timer restarts on every pulse. If the watchdog expires — or a failure signal arrives — the controller cuts the motor, latches the fault lamp, and counts the fault. Only a manual reset clears the fault count and returns to idle; the motor can then be started again.',
    catalogs: {
      events: [
        { name: 'startMotor', label: 'Start motor' },
        { name: 'stopMotor', label: 'Stop motor' },
        { name: 'feedbackPulse', label: 'Feedback pulse' },
        { name: 'failureSignal', label: 'Failure signal' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['watchdog']),
      ],
      outputs: [
        { name: 'motorRunning', label: 'Motor running', initial: false },
        { name: 'faultLamp', label: 'Fault latched', initial: false },
      ],
      variables: [
        { name: 'faults', label: 'Fault count', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Watchdog is 30 ticks, restarted by each feedback pulse; expiry trips the fault.',
      'A fault cuts the motor immediately and latches until reset; reset zeroes the fault count.',
    ],
    acceptance: [
      'Healthy feedback keeps the motor running fault-free',
      'Silence past the watchdog stops the motor and latches the fault',
      'A failure signal stops the motor at once',
      'Reset clears the fault and allows a fresh start',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'Running re-enters itself on every feedback pulse — that re-entry is what restarts the watchdog.',
      'The faulted state only has to cut outputs, cancel the watchdog, and count the fault on entry.',
      'Starting runs the motor with a 30-tick watchdog; a watchdog expiry or failure signal faults the machine, and reset clears the fault count and returns to idle.',
    ],
    scenarios: [
      {
        name: 'Healthy run, clean stop',
        category: 'standard',
        events: [ev(10, 'startMotor'), ev(30, 'feedbackPulse'), ev(50, 'feedbackPulse'), ev(60, 'stopMotor')],
        requirements: [
          { id: 'l51-run', text: 'Motor ran, then stopped cleanly', expectation: { kind: 'outputSequence', output: 'motorRunning', values: [true, false] } },
          { id: 'l51-nofault', text: 'No fault latched', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l51-faults0', text: 'Fault count zero', expectation: { kind: 'finalVar', variable: 'faults', op: '==', value: 0 } },
          { id: 'l51-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Feedback keeps watchdog alive',
        category: 'edge',
        events: [ev(10, 'startMotor'), ev(35, 'feedbackPulse'), ev(60, 'feedbackPulse'), ev(80, 'stopMotor')],
        requirements: [
          { id: 'l51-edge-nofault', text: 'Watchdog never tripped while pulses arrived', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l51-edge-faults', text: 'Fault count zero', expectation: { kind: 'finalVar', variable: 'faults', op: '==', value: 0 } },
          { id: 'l51-edge-handles', text: 'Every pulse handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Watchdog silence trips fault',
        category: 'edge',
        events: [ev(10, 'startMotor')],
        requirements: [
          { id: 'l51-timeout', text: 'Fault latched after silence', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l51-timeout-off', text: 'Motor stopped', expectation: { kind: 'outputAtEnd', output: 'motorRunning', value: false } },
          { id: 'l51-timeout-count', text: 'One fault counted', expectation: { kind: 'finalVar', variable: 'faults', op: '==', value: 1 } },
          { id: 'l51-timeout-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Failure signal, reset, restart',
        category: 'recovery',
        events: [
          ev(10, 'startMotor'),
          ev(20, 'failureSignal'),
          ev(50, 'resetPressed'),
          ev(60, 'startMotor'),
          ev(80, 'feedbackPulse'),
          ev(90, 'stopMotor'),
        ],
        requirements: [
          { id: 'l51-rec-fault', text: 'Fault latched, then cleared by reset', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l51-rec-run', text: 'Motor ran, faulted, ran again, stopped', expectation: { kind: 'outputSequence', output: 'motorRunning', values: [true, false, true, false] } },
          { id: 'l51-rec-count', text: 'Fault count cleared', expectation: { kind: 'finalVar', variable: 'faults', op: '==', value: 0 } },
          { id: 'l51-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Motor off while faulted',
        category: 'safety',
        events: [ev(10, 'startMotor'), ev(30, 'feedbackPulse')],
        requirements: [
          { id: 'l51-safe', text: 'Motor never runs with the fault lamp lit', expectation: { kind: 'invariant', guard: notBoth('motorRunning', 'faultLamp') } },
          { id: 'l51-safe-count', text: 'The silence fault was counted', expectation: { kind: 'finalVar', variable: 'faults', op: '==', value: 1 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 52,
    title: 'Network reconnect controller',
    certification: 6,
    endResult: 'Lost connections retry with escalating backoff, then fail permanently.',
    steps: ['Attempt connection (25-tick timeout)', 'Back off 10 → 20 → 40 ticks', 'Give up after 4th failure'],
    description:
      'A field device keeps its link up: each attempt waits 25 ticks for an acknowledgement. On failure or timeout it backs off — 10 ticks after the first failure, 20 after the second, 40 after the third — and tries again. A fourth failure latches the permanent-failure lamp. Pressing reconnect after permanent failure starts a fresh attempt cycle; a successful acknowledgement at any point connects and resets the attempt count.',
    catalogs: {
      events: [
        { name: 'connectRequested', label: 'Connect requested' },
        { name: 'linkAck', label: 'Link acknowledged' },
        { name: 'connectionLost', label: 'Connection lost' },
        timerEvent(['attempt', 'backoff']),
      ],
      outputs: [
        { name: 'tryingLamp', label: 'Attempting', initial: false },
        { name: 'waitingLamp', label: 'Backing off', initial: false },
        { name: 'connectedLamp', label: 'Connected', initial: false },
        { name: 'failedLamp', label: 'Permanent failure', initial: false },
      ],
      variables: [
        { name: 'attempts', label: 'Attempts made', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Attempt timeout 25 ticks; backoffs of 10, 20, then 40 ticks between attempts.',
      'The fourth failure latches permanent failure; success resets the attempt count.',
    ],
    acceptance: [
      'Acknowledgement connects on the first attempt',
      'Failures retry after escalating waits',
      'Four failures latch the permanent-failure lamp',
      'A manual reconnect restarts the cycle; a later ack connects',
    ],
    passScore: 700,
    parNodes: 12,
    hints: [
      'Count attempts on entering Trying — the count is then settled before any failure branch reads it.',
      'Handle the attempt count by case: the first failure waits 10 ticks, the second 20, the third 40, and anything beyond that gives up permanently.',
      'Each attempt increments the count and starts a 25-tick timer; an acknowledgement connects, while failure or timeout waits for a backoff chosen by the attempt count and then retries, or fails permanently after the fourth.',
    ],
    scenarios: [
      {
        name: 'Connects first try',
        category: 'standard',
        events: [ev(10, 'connectRequested'), ev(20, 'linkAck')],
        requirements: [
          { id: 'l52-connected', text: 'Connected', expectation: { kind: 'outputAtEnd', output: 'connectedLamp', value: true } },
          { id: 'l52-trying', text: 'Trying ran, then cleared', expectation: { kind: 'outputSequence', output: 'tryingLamp', values: [true, false] } },
          { id: 'l52-count', text: 'Attempt count reset by success', expectation: { kind: 'finalVar', variable: 'attempts', op: '==', value: 0 } },
          { id: 'l52-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Two failures, third attempt connects',
        category: 'edge',
        events: [ev(10, 'connectRequested'), ev(18, 'connectionLost'), ev(80, 'linkAck')],
        requirements: [
          { id: 'l52-edge-trying', text: 'Three attempts ran', expectation: { kind: 'outputSequence', output: 'tryingLamp', values: [true, false, true, false, true, false] } },
          { id: 'l52-edge-waiting', text: 'Backoff waits happened between attempts', expectation: { kind: 'outputSequence', output: 'waitingLamp', values: [true, false] } },
          { id: 'l52-edge-connected', text: 'Connected on the third attempt', expectation: { kind: 'outputAtEnd', output: 'connectedLamp', value: true } },
          { id: 'l52-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Permanent failure latches',
        category: 'edge',
        events: [ev(10, 'connectRequested')],
        requirements: [
          { id: 'l52-failed', text: 'Permanent failure latched', expectation: { kind: 'outputAtEnd', output: 'failedLamp', value: true } },
          { id: 'l52-neverconn', text: 'Never connected', expectation: { kind: 'neverOutput', output: 'connectedLamp', value: true } },
          { id: 'l52-edge-trying4', text: 'Attempts kept cycling before giving up', expectation: { kind: 'outputSequence', output: 'tryingLamp', values: [true, false, true, false] } },
          { id: 'l52-latch-handles', text: 'Every expiry handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Manual reconnect after failure',
        category: 'recovery',
        events: [ev(10, 'connectRequested'), ev(250, 'connectRequested'), ev(260, 'linkAck')],
        requirements: [
          { id: 'l52-rec-failed', text: 'Permanent failure, then cleared', expectation: { kind: 'outputSequence', output: 'failedLamp', values: [true, false] } },
          { id: 'l52-rec-connected', text: 'Reconnected after manual retry', expectation: { kind: 'outputAtEnd', output: 'connectedLamp', value: true } },
          { id: 'l52-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Lamps never conflict',
        category: 'safety',
        events: [ev(10, 'connectRequested')],
        requirements: [
          { id: 'l52-safe-conn', text: 'Connected and failed never lit together', expectation: { kind: 'invariant', guard: notBoth('connectedLamp', 'failedLamp') } },
          { id: 'l52-safe-wait', text: 'Trying and waiting never lit together', expectation: { kind: 'invariant', guard: notBoth('tryingLamp', 'waitingLamp') } },
          { id: 'l52-safe-failed', text: 'Permanent failure latched at the end', expectation: { kind: 'outputAtEnd', output: 'failedLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 53,
    title: 'Redundant cooling system',
    certification: 6,
    endResult: 'When the primary cooler fails, the backup spins up and takes over.',
    steps: ['Primary cooling runs', 'Primary failure detected', 'Backup spins up (15 ticks)', 'Repair returns to primary'],
    description:
      'A server room is kept cool by a primary unit. If the primary reports failure, the backup unit spins up over 15 ticks and takes over cooling, with the fault lamp showing the primary is down. A temperature-high signal while the primary runs is normal (it just works harder). When the primary is repaired, the system hands cooling back to it and clears the fault.',
    catalogs: {
      events: [
        { name: 'startSystem', label: 'Start system' },
        { name: 'temperatureHigh', label: 'Temperature high' },
        { name: 'temperatureNormal', label: 'Temperature normal' },
        { name: 'primaryFailed', label: 'Primary failure' },
        { name: 'primaryRepaired', label: 'Primary repaired' },
        timerEvent(['spinup']),
      ],
      outputs: [
        { name: 'primaryLamp', label: 'Primary cooling', initial: false },
        { name: 'backupLamp', label: 'Backup cooling', initial: false },
        { name: 'faultLamp', label: 'Primary fault', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Backup engages only after a primary failure, spinning up over 15 ticks.',
      'The fault lamp is lit whenever the backup is covering for a failed primary.',
    ],
    acceptance: [
      'Primary cooling runs normally under high temperature',
      'Primary failure spins up the backup and lights the fault lamp',
      'Repair hands cooling back to the primary and clears the fault',
      'Backup never runs without the fault lamp lit',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'Spin-up is a state with its own timer: enter it on primaryFailed, leave it on timerExpired to Backup.',
      'Repair during spin-up or backup both return to Primary — and Primary\'s entry cancels any spin-up timer.',
      'On start the primary cooling runs, and a normal temperature high changes nothing. A primary failure spins the backup up over 15 ticks, and repair returns cooling to the primary.',
    ],
    scenarios: [
      {
        name: 'Normal primary operation',
        category: 'standard',
        events: [ev(10, 'startSystem'), ev(30, 'temperatureHigh'), ev(60, 'temperatureNormal')],
        requirements: [
          { id: 'l53-primary', text: 'Primary cooling at the end', expectation: { kind: 'outputAtEnd', output: 'primaryLamp', value: true } },
          { id: 'l53-nobackup', text: 'Backup never engaged', expectation: { kind: 'neverOutput', output: 'backupLamp', value: true } },
          { id: 'l53-nofault', text: 'No fault reported', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l53-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Primary fails, backup engages',
        category: 'edge',
        events: [ev(10, 'startSystem'), ev(30, 'primaryFailed')],
        requirements: [
          { id: 'l53-backup', text: 'Backup engaged', expectation: { kind: 'outputSequence', output: 'backupLamp', values: [true] } },
          { id: 'l53-fault', text: 'Fault lamp lit for the failed primary', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true] } },
          { id: 'l53-primary-off', text: 'Primary handed over', expectation: { kind: 'outputSequence', output: 'primaryLamp', values: [true, false] } },
          { id: 'l53-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Repair returns to primary',
        category: 'recovery',
        events: [ev(10, 'startSystem'), ev(30, 'primaryFailed'), ev(100, 'primaryRepaired')],
        requirements: [
          { id: 'l53-rec-backup', text: 'Backup covered, then handed back', expectation: { kind: 'outputSequence', output: 'backupLamp', values: [true, false] } },
          { id: 'l53-rec-fault', text: 'Fault cleared on repair', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l53-rec-primary', text: 'Primary resumed', expectation: { kind: 'outputSequence', output: 'primaryLamp', values: [true, false, true] } },
          { id: 'l53-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Backup only under fault',
        category: 'safety',
        events: [ev(10, 'startSystem'), ev(30, 'primaryFailed')],
        requirements: [
          { id: 'l53-safe', text: 'Backup lamp only lit with the fault lamp', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('backupLamp') }, outIs('faultLamp')] } } },
          { id: 'l53-safe-primary', text: 'Primary off at the end', expectation: { kind: 'outputAtEnd', output: 'primaryLamp', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 54,
    title: 'Conveyor blockage recovery',
    certification: 6,
    endResult: 'A blocked belt stops, tries to clear itself twice, then faults.',
    steps: ['Belt runs', 'Blockage → stop and dwell 15', 'Reverse clear 10, probe forward 10', 'Two failed clears → fault'],
    description:
      'A conveyor that jams: the blockage sensor stops the belt for a 15-tick dwell, then the drive reverses for 10 ticks to shake the load loose and probes forward for 10 ticks. If the sensor trips again during the probe, the attempt counts; after two failed clearing attempts the controller faults and latches out until reset. A probe that survives its 10 ticks means the belt is clear and running resumes with the attempt counter reset.',
    catalogs: {
      events: [
        { name: 'startConveyor', label: 'Start conveyor' },
        { name: 'blockageDetected', label: 'Blockage detected' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['pause', 'clear', 'probe']),
      ],
      outputs: [
        { name: 'beltLamp', label: 'Belt running', initial: false },
        { name: 'reverseLamp', label: 'Reversing to clear', initial: false },
        { name: 'faultLamp', label: 'Fault latched', initial: false },
      ],
      variables: [
        { name: 'attempts', label: 'Failed clear attempts', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Recovery cycle: dwell 15 ticks, reverse 10, probe 10 — a blockage during probing counts as a failed attempt.',
      'Second failed attempt latches the fault; reset is required before restarting.',
    ],
    acceptance: [
      'A single blockage clears itself and the belt resumes',
      'Repeated blockages during probing escalate to a latched fault',
      'The attempt counter resets after a successful recovery',
      'Reset returns the conveyor to idle for a fresh start',
    ],
    passScore: 700,
    parNodes: 11,
    hints: [
      'Three timers, three states: pause (dwell), clear (reverse), probe (forward) — each state advances on its own expiry. Cancel the other stages\' timers on entry, or a stale expiry from an abandoned stage fires timerExpired into the wrong state.',
      'Count failed probes after the increment has landed: bump in a path action, emit an internal event back into the dwell state, then branch on the count.',
      'A blockage starts a 15-tick dwell, then 10 ticks of clearing and 10 ticks of probing; surviving returns to running, while another blockage during the sequence counts toward a second one that faults the machine.',
    ],
    scenarios: [
      {
        name: 'Blockage clears first try',
        category: 'standard',
        events: [ev(10, 'startConveyor'), ev(30, 'blockageDetected')],
        requirements: [
          { id: 'l54-belt', text: 'Belt stopped for the blockage, then resumed', expectation: { kind: 'outputSequence', output: 'beltLamp', values: [true, false, true] } },
          { id: 'l54-nofault', text: 'No fault latched', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l54-attempts', text: 'Attempt counter reset by recovery', expectation: { kind: 'finalVar', variable: 'attempts', op: '==', value: 0 } },
          { id: 'l54-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Blockage persists twice',
        category: 'edge',
        events: [
          ev(10, 'startConveyor'),
          ev(20, 'blockageDetected'),
          ev(50, 'blockageDetected'),
          ev(80, 'blockageDetected'),
        ],
        requirements: [
          { id: 'l54-fault', text: 'Fault latched after two failed clears', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l54-belt-off', text: 'Belt stopped', expectation: { kind: 'outputAtEnd', output: 'beltLamp', value: false } },
          { id: 'l54-attempts2', text: 'Two failed attempts counted', expectation: { kind: 'finalVar', variable: 'attempts', op: '==', value: 2 } },
          { id: 'l54-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fault, reset, run and clear',
        category: 'recovery',
        events: [
          ev(10, 'startConveyor'),
          ev(20, 'blockageDetected'),
          ev(50, 'blockageDetected'),
          ev(80, 'blockageDetected'),
          ev(120, 'resetPressed'),
          ev(130, 'startConveyor'),
          ev(140, 'blockageDetected'),
        ],
        requirements: [
          { id: 'l54-rec-fault', text: 'Fault latched, then cleared by reset', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l54-rec-attempts', text: 'Counter reset', expectation: { kind: 'finalVar', variable: 'attempts', op: '==', value: 0 } },
          { id: 'l54-rec-belt', text: 'Belt running again at the end', expectation: { kind: 'outputAtEnd', output: 'beltLamp', value: true } },
          { id: 'l54-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Belt still while faulted',
        category: 'safety',
        events: [
          ev(10, 'startConveyor'),
          ev(20, 'blockageDetected'),
          ev(50, 'blockageDetected'),
          ev(80, 'blockageDetected'),
        ],
        requirements: [
          { id: 'l54-safe', text: 'Belt never runs with the fault lamp lit', expectation: { kind: 'invariant', guard: notBoth('beltLamp', 'faultLamp') } },
          { id: 'l54-safe-attempts', text: 'Two failed attempts booked', expectation: { kind: 'finalVar', variable: 'attempts', op: '==', value: 2 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 55,
    title: 'Battery overheating protection',
    certification: 6,
    endResult: 'Charging throttles when warm and disconnects when hot.',
    steps: ['Charge fast', 'Warm → charge reduced', 'Hot → disconnect', 'Cool → safe to recharge'],
    description:
      'A battery charger protects the pack: inserted batteries charge at full rate. A temperature-warning signal throttles charging to the reduced rate; temperature returning to normal restores full rate. A critical-temperature signal disconnects charging entirely and latches the fault lamp — charging cannot resume until the pack has cooled back to normal and is reinserted. Removing the battery at any point returns the dock to idle.',
    catalogs: {
      events: [
        { name: 'batteryInserted', label: 'Battery inserted' },
        { name: 'batteryRemoved', label: 'Battery removed' },
        { name: 'tempWarning', label: 'Temperature warning (70°)' },
        { name: 'tempCritical', label: 'Temperature critical (90°)' },
        { name: 'tempNormal', label: 'Temperature normal' },
        { name: 'chargeComplete', label: 'Charge full sensor' },
      ],
      outputs: [
        { name: 'chargeLamp', label: 'Charging', initial: false },
        { name: 'reducedLamp', label: 'Reduced rate', initial: false },
        { name: 'faultLamp', label: 'Disconnected — overheated', initial: false },
        { name: 'doneLamp', label: 'Charge complete', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Warning throttles to reduced rate; critical disconnects and latches the fault lamp.',
      'After a critical disconnect, the battery must cool to normal and be reinserted before charging resumes.',
    ],
    acceptance: [
      'Inserted battery charges to completion',
      'Warning throttles charging; normal temperature restores full rate',
      'Critical temperature disconnects and latches the fault',
      'Cooling plus reinsertion restarts charging safely',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'Three thermal states for charging (fast/reduced/disconnected) plus a cooled-waiting state after disconnect.',
      'Disconnected is sticky: only tempNormal moves it on (to the waiting state), never straight back to charging.',
      'A warning reduces cooling and recovery restores it; either critical condition disconnects, normal restores cooling, and reinsertion returns to fast charging while a complete sensor finishes the job.',
    ],
    scenarios: [
      {
        name: 'Charges to completion',
        category: 'standard',
        events: [ev(10, 'batteryInserted'), ev(50, 'chargeComplete')],
        requirements: [
          { id: 'l55-done', text: 'Charge complete', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l55-charge', text: 'Charging ran, then stopped', expectation: { kind: 'outputSequence', output: 'chargeLamp', values: [true, false] } },
          { id: 'l55-nofault', text: 'No fault latched', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l55-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Throttle, cool, full rate again',
        category: 'edge',
        events: [ev(10, 'batteryInserted'), ev(30, 'tempWarning'), ev(60, 'tempNormal'), ev(90, 'chargeComplete')],
        requirements: [
          { id: 'l55-edge-reduced', text: 'Reduced rate engaged, then released', expectation: { kind: 'outputSequence', output: 'reducedLamp', values: [true, false] } },
          { id: 'l55-edge-done', text: 'Charge completed', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l55-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Critical disconnect and safe recovery',
        category: 'recovery',
        events: [
          ev(10, 'batteryInserted'),
          ev(20, 'tempWarning'),
          ev(40, 'tempCritical'),
          ev(80, 'tempNormal'),
          ev(100, 'batteryInserted'),
          ev(150, 'chargeComplete'),
        ],
        requirements: [
          { id: 'l55-rec-fault', text: 'Fault latched on critical, cleared after cooling', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l55-rec-reduced', text: 'Was throttled before the disconnect', expectation: { kind: 'outputSequence', output: 'reducedLamp', values: [true, false] } },
          { id: 'l55-rec-done', text: 'Recharged to completion', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l55-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'No charging while overheated',
        category: 'safety',
        events: [ev(10, 'batteryInserted'), ev(30, 'tempCritical')],
        requirements: [
          { id: 'l55-safe', text: 'Charging lamp never lit with the fault lamp', expectation: { kind: 'invariant', guard: notBoth('chargeLamp', 'faultLamp') } },
          { id: 'l55-safe-fault', text: 'Fault latched at the end', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l55-safe-off', text: 'Charging off', expectation: { kind: 'outputAtEnd', output: 'chargeLamp', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 56,
    title: 'Elevator emergency response',
    certification: 6,
    endResult: 'An alarm stops the car; rescue and inspection are required before service.',
    steps: ['Ride normally', 'Emergency alarm stops the car', 'Rescue procedure (20 ticks)', 'Inspection before returning to service'],
    description:
      'A lift controller with an emergency procedure: pressing the alarm (mid-ride or at a standstill) stops the car and lights the stopped lamp. A rescue start begins a 20-tick rescue procedure; when it elapses the car is out of service pending inspection. Only a passed inspection returns the lift to its idle state — ride requests during the emergency procedure are acknowledged but refused.',
    catalogs: {
      events: [
        { name: 'rideRequested', label: 'Ride requested' },
        { name: 'arrivedAtFloor', label: 'Arrived at floor' },
        { name: 'emergencyPressed', label: 'Emergency alarm' },
        { name: 'rescueStarted', label: 'Rescue started' },
        { name: 'inspectionPassed', label: 'Inspection passed' },
        timerEvent(['rescue']),
      ],
      outputs: [
        { name: 'movingLamp', label: 'Car moving', initial: false },
        { name: 'stoppedLamp', label: 'Emergency stopped', initial: false },
        { name: 'rescueLamp', label: 'Rescue in progress', initial: false },
        { name: 'inspectionLamp', label: 'Awaiting inspection', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'The car must not move while stopped, rescuing, or awaiting inspection.',
      'Inspection is mandatory after every rescue before the car returns to service.',
    ],
    acceptance: [
      'Normal rides complete without incident',
      'Alarm stops the car; rescue runs its timed procedure',
      'Ride requests are refused until inspection passes',
      'Passed inspection returns the car to service',
    ],
    passScore: 700,
    parNodes: 7,
    hints: [
      'The emergency sequence is one way only: stopped, then rescuing with a timer, then awaiting inspection, then back to idle.',
      'Refused ride requests still need a listener: self-loops in the emergency states that change nothing.',
      'An emergency from ready or moving stops the robot; rescue start begins a 20-tick rescue, whose expiry moves to inspection, and a passed inspection returns to idle.',
    ],
    scenarios: [
      {
        name: 'Ordinary ride',
        category: 'standard',
        events: [ev(10, 'rideRequested'), ev(30, 'arrivedAtFloor')],
        requirements: [
          { id: 'l56-moving', text: 'Car moved, then arrived', expectation: { kind: 'outputSequence', output: 'movingLamp', values: [true, false] } },
          { id: 'l56-neverstop', text: 'Emergency never triggered', expectation: { kind: 'neverOutput', output: 'stoppedLamp', value: true } },
          { id: 'l56-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Alarm mid-ride, rescue, inspection',
        category: 'edge',
        events: [
          ev(10, 'rideRequested'),
          ev(25, 'emergencyPressed'),
          ev(40, 'rescueStarted'),
          ev(80, 'inspectionPassed'),
        ],
        requirements: [
          { id: 'l56-edge-stopped', text: 'Emergency stop shown, then cleared', expectation: { kind: 'outputSequence', output: 'stoppedLamp', values: [true, false] } },
          { id: 'l56-edge-rescue', text: 'Rescue procedure ran', expectation: { kind: 'outputSequence', output: 'rescueLamp', values: [true, false] } },
          { id: 'l56-edge-inspect', text: 'Inspection awaited, then passed', expectation: { kind: 'outputSequence', output: 'inspectionLamp', values: [true, false] } },
          { id: 'l56-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Refused rides until inspected',
        category: 'recovery',
        events: [
          ev(10, 'rideRequested'),
          ev(20, 'emergencyPressed'),
          ev(30, 'rescueStarted'),
          ev(60, 'rideRequested'),
          ev(80, 'inspectionPassed'),
          ev(90, 'rideRequested'),
        ],
        requirements: [
          { id: 'l56-rec-moving', text: 'Moved, stopped for emergency, moved again after inspection', expectation: { kind: 'outputSequence', output: 'movingLamp', values: [true, false, true] } },
          { id: 'l56-rec-inspect', text: 'Inspection required and completed', expectation: { kind: 'outputSequence', output: 'inspectionLamp', values: [true, false] } },
          { id: 'l56-rec-handles', text: 'Refused ride acknowledged', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Car still during emergency',
        category: 'safety',
        events: [ev(10, 'rideRequested'), ev(20, 'emergencyPressed'), ev(30, 'rescueStarted')],
        requirements: [
          { id: 'l56-safe-stopped', text: 'Never moving while emergency-stopped', expectation: { kind: 'invariant', guard: notBoth('movingLamp', 'stoppedLamp') } },
          { id: 'l56-safe-rescue', text: 'Never moving while rescuing', expectation: { kind: 'invariant', guard: notBoth('movingLamp', 'rescueLamp') } },
          { id: 'l56-safe-inspect', text: 'Awaiting inspection once the rescue elapses', expectation: { kind: 'outputAtEnd', output: 'inspectionLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 57,
    title: 'Pump pressure-loss protection',
    certification: 6,
    endResult: 'Pressure loss isolates the pump; restart requires proven-stable pressure.',
    steps: ['Pump pressurizes', 'Pressure loss → isolate + alarm', 'Restored → verify 20 ticks', 'Stable → pump restarts'],
    description:
      'A hydraulic pump: losing pressure at any moment slams the isolation valves shut, cuts the pump, and raises the alarm. The pump cannot be restarted against an alarm — attempted starts are refused. When pressure is restored, the controller waits through a 20-tick prove-stable window (still isolated, still alarmed); only a full quiet window returns the pump to running. A fresh pressure loss during the window startles it back to isolation.',
    catalogs: {
      events: [
        { name: 'startPump', label: 'Start pump' },
        { name: 'stopPump', label: 'Stop pump' },
        { name: 'pressureLost', label: 'Pressure lost' },
        { name: 'pressureRestored', label: 'Pressure restored' },
        timerEvent(['verify']),
      ],
      outputs: [
        { name: 'pumpLamp', label: 'Pump running', initial: false },
        { name: 'isolationLamp', label: 'Valves isolated', initial: false },
        { name: 'alarmLamp', label: 'Alarm', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Pressure loss isolates and alarms immediately; the pump must stay off while isolated.',
      'Restart requires a full 20-tick stable window after restoration.',
    ],
    acceptance: [
      'Pump runs and stops cleanly under normal pressure',
      'Pressure loss isolates the system and raises the alarm',
      'Restored pressure must prove stable before the pump restarts',
      'Start attempts while isolated are refused',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'The verify state is just a timed resting state: restored pressure enters it, expiry leaves it to Running.',
      'A pressure loss during verification goes back to Isolated, whose entry cancels the verify timer.',
      'A lost pump is isolated; restoring starts a 20-tick verification that returns to running. While isolated, another loss changes nothing and a start attempt is refused.',
    ],
    scenarios: [
      {
        name: 'Clean run and stop',
        category: 'standard',
        events: [ev(10, 'startPump'), ev(40, 'stopPump')],
        requirements: [
          { id: 'l57-pump', text: 'Pump ran, then stopped', expectation: { kind: 'outputSequence', output: 'pumpLamp', values: [true, false] } },
          { id: 'l57-noalarm', text: 'Alarm never raised', expectation: { kind: 'neverOutput', output: 'alarmLamp', value: true } },
          { id: 'l57-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Pressure lost, isolated',
        category: 'edge',
        events: [ev(10, 'startPump'), ev(30, 'pressureLost')],
        requirements: [
          { id: 'l57-alarm', text: 'Alarm raised and latched', expectation: { kind: 'outputAtEnd', output: 'alarmLamp', value: true } },
          { id: 'l57-isolated', text: 'Valves isolated', expectation: { kind: 'outputAtEnd', output: 'isolationLamp', value: true } },
          { id: 'l57-pump-off', text: 'Pump cut', expectation: { kind: 'outputSequence', output: 'pumpLamp', values: [true, false] } },
          { id: 'l57-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Restore, prove stable, restart',
        category: 'recovery',
        events: [
          ev(10, 'startPump'),
          ev(30, 'pressureLost'),
          ev(70, 'pressureRestored'),
          ev(120, 'stopPump'),
        ],
        requirements: [
          { id: 'l57-rec-alarm', text: 'Alarm cleared once stable', expectation: { kind: 'outputSequence', output: 'alarmLamp', values: [true, false] } },
          { id: 'l57-rec-pump', text: 'Pump ran, isolated, restarted, stopped', expectation: { kind: 'outputSequence', output: 'pumpLamp', values: [true, false, true, false] } },
          { id: 'l57-rec-isolation', text: 'Isolation released after verification', expectation: { kind: 'outputSequence', output: 'isolationLamp', values: [true, false] } },
          { id: 'l57-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'No restart while isolated',
        category: 'safety',
        events: [ev(10, 'startPump'), ev(30, 'pressureLost'), ev(50, 'startPump')],
        requirements: [
          { id: 'l57-safe', text: 'Pump never runs while isolated', expectation: { kind: 'invariant', guard: notBoth('pumpLamp', 'isolationLamp') } },
          { id: 'l57-safe-iso', text: 'Still isolated at the end', expectation: { kind: 'outputAtEnd', output: 'isolationLamp', value: true } },
          { id: 'l57-safe-handles', text: 'Refused start acknowledged', expectation: { kind: 'handlesAll' } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 58,
    title: 'Inspection equipment failure',
    certification: 6,
    endResult: 'When the inspector fails, production suspends until diagnostics pass.',
    steps: ['Produce with inspection', 'Checker fault → suspend', 'Diagnostics (20 ticks) → test', 'Pass resumes, fail shuts down'],
    description:
      'A production cell whose quality inspector reports each unit. If the inspection equipment itself faults, production suspends immediately (suspended lamp) while a 20-tick diagnostic runs. The equipment then reports its test verdict: pass resumes production; fail shuts the cell down with the fault lamp latched until reset. Uninspected units must never flow while the checker is down.',
    catalogs: {
      events: [
        { name: 'startProduction', label: 'Start production' },
        { name: 'stopProduction', label: 'Stop production' },
        { name: 'unitInspected', label: 'Unit inspected' },
        { name: 'checkerFault', label: 'Checker fault' },
        { name: 'diagnosticPassed', label: 'Diagnostics passed' },
        { name: 'diagnosticFailed', label: 'Diagnostics failed' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['diag']),
      ],
      outputs: [
        { name: 'runningLamp', label: 'Producing', initial: false },
        { name: 'suspendedLamp', label: 'Suspended — checker down', initial: false },
        { name: 'faultLamp', label: 'Shutdown fault', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Production halts the moment the checker faults and stays halted through diagnostics.',
      'Only a passed diagnostic resumes production; a failed one latches shutdown until reset.',
    ],
    acceptance: [
      'Production with a healthy inspector runs normally',
      'A checker fault suspends production for diagnostics',
      'Passed diagnostics resume production',
      'Failed diagnostics shut the cell down until reset',
    ],
    passScore: 700,
    parNodes: 7,
    hints: [
      'Suspended and Testing are separate resting states (the diagnostic timer ends the first, the verdict event ends the second).',
      'The suspended lamp stays lit through Testing — the cell is still not producing.',
      'A checker fault suspends production for 20 ticks before testing; a pass resumes production, a fail shuts down, and reset returns to idle.',
    ],
    scenarios: [
      {
        name: 'Normal inspected production',
        category: 'standard',
        events: [
          ev(10, 'startProduction'),
          ev(20, 'unitInspected'),
          ev(30, 'unitInspected'),
          ev(40, 'stopProduction'),
        ],
        requirements: [
          { id: 'l58-running', text: 'Producing ran, then stopped', expectation: { kind: 'outputSequence', output: 'runningLamp', values: [true, false] } },
          { id: 'l58-neversusp', text: 'Never suspended', expectation: { kind: 'neverOutput', output: 'suspendedLamp', value: true } },
          { id: 'l58-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Checker fault, diagnostics pass',
        category: 'edge',
        events: [
          ev(10, 'startProduction'),
          ev(30, 'checkerFault'),
          ev(70, 'diagnosticPassed'),
          ev(90, 'stopProduction'),
        ],
        requirements: [
          { id: 'l58-suspended', text: 'Suspended during the outage, then cleared', expectation: { kind: 'outputSequence', output: 'suspendedLamp', values: [true, false] } },
          { id: 'l58-running2', text: 'Production stopped and resumed', expectation: { kind: 'outputSequence', output: 'runningLamp', values: [true, false, true, false] } },
          { id: 'l58-nofault', text: 'No shutdown fault', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l58-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Diagnostics fail, shutdown, reset',
        category: 'recovery',
        events: [
          ev(10, 'startProduction'),
          ev(30, 'checkerFault'),
          ev(60, 'diagnosticFailed'),
          ev(90, 'resetPressed'),
          ev(100, 'startProduction'),
        ],
        requirements: [
          { id: 'l58-rec-fault', text: 'Shutdown fault latched, then reset', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l58-rec-running', text: 'Producing again after reset', expectation: { kind: 'outputSequence', output: 'runningLamp', values: [true, false, true] } },
          { id: 'l58-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'No production while checker down',
        category: 'safety',
        events: [ev(10, 'startProduction'), ev(30, 'checkerFault')],
        requirements: [
          { id: 'l58-safe-susp', text: 'Never producing while suspended', expectation: { kind: 'invariant', guard: notBoth('runningLamp', 'suspendedLamp') } },
          { id: 'l58-safe-fault', text: 'Never producing while faulted', expectation: { kind: 'invariant', guard: notBoth('runningLamp', 'faultLamp') } },
          { id: 'l58-safe-susp2', text: 'Suspended at the end', expectation: { kind: 'outputAtEnd', output: 'suspendedLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 59,
    title: 'Redundant sensor disagreement',
    certification: 6,
    endResult: 'When the two sensors disagree, the controller falls back to a safe mode.',
    steps: ['Track both sensor zones', 'Compare zones', 'Mismatch → fallback + fault', 'Re-agreement → normal control'],
    description:
      'A dual-sensor controller: each sensor reports a zone (low, mid, or high) and the controller stores the latest zone from each in variables. While the zones agree, normal control runs. The moment they disagree, the controller drops to fallback mode — control output off, fallback and fault lamps on — where it stays until the sensors report matching zones again. (Storing a reading means routing its payload to a set-variable action for that exact value — there is no direct payload-to-variable assignment.)',
    catalogs: {
      events: [
        {
          name: 'sensorAChanged',
          label: 'Sensor A zone changed',
          payloadFields: [{ name: 'zone', label: 'Zone', type: 'enum', values: ['low', 'mid', 'high'] }],
        },
        {
          name: 'sensorBChanged',
          label: 'Sensor B zone changed',
          payloadFields: [{ name: 'zone', label: 'Zone', type: 'enum', values: ['low', 'mid', 'high'] }],
        },
      ],
      outputs: [
        { name: 'controlLamp', label: 'Normal control', initial: false },
        { name: 'fallbackLamp', label: 'Fallback mode', initial: false },
        { name: 'faultLamp', label: 'Sensor fault', initial: false },
      ],
      variables: [
        { name: 'zoneA', label: 'Sensor A zone', type: 'enum', initial: 'mid', values: ['low', 'mid', 'high'] },
        { name: 'zoneB', label: 'Sensor B zone', type: 'enum', initial: 'mid', values: ['low', 'mid', 'high'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Agreement means identical zones; any mismatch forces fallback mode.',
      'Latest zone from each sensor must be stored in its variable.',
    ],
    acceptance: [
      'Matching zones keep normal control running',
      'A zone mismatch on either sensor triggers fallback',
      'Re-agreement returns the controller to normal control',
      'Stored zones always reflect the latest reports',
    ],
    passScore: 700,
    parNodes: 16,
    hints: [
      'Store by routing: condition on the payload zone, then a set-variable action for that exact value, for each sensor.',
      'After storing, emit an internal “stored” event back into a resting state and branch on agreement there.',
      'Agreement is (A=B=low) ∨ (A=B=mid) ∨ (A=B=high); its negation is one NOT/OR guard into Fallback.',
    ],
    scenarios: [
      {
        name: 'Sensors agree',
        category: 'standard',
        events: [ev(10, 'sensorAChanged', { zone: 'low' }), ev(20, 'sensorBChanged', { zone: 'low' })],
        requirements: [
          { id: 'l59-zoneA', text: 'Sensor A zone stored', expectation: { kind: 'finalVar', variable: 'zoneA', op: '==', value: 'low' } },
          { id: 'l59-zoneB', text: 'Sensor B zone stored', expectation: { kind: 'finalVar', variable: 'zoneB', op: '==', value: 'low' } },
          { id: 'l59-control', text: 'Normal control running', expectation: { kind: 'outputAtEnd', output: 'controlLamp', value: true } },
          { id: 'l59-converged', text: 'Brief mismatch while converging, then agreement', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l59-handles', text: 'Every reading handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Disagreement forces fallback',
        category: 'edge',
        events: [ev(10, 'sensorAChanged', { zone: 'high' })],
        requirements: [
          { id: 'l59-edge-fault', text: 'Fallback fault latched', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l59-edge-control', text: 'Normal control off in fallback', expectation: { kind: 'outputAtEnd', output: 'controlLamp', value: false } },
          { id: 'l59-edge-zoneA', text: 'Sensor A zone stored as high', expectation: { kind: 'finalVar', variable: 'zoneA', op: '==', value: 'high' } },
          { id: 'l59-edge-zoneB', text: 'Sensor B zone still mid', expectation: { kind: 'finalVar', variable: 'zoneB', op: '==', value: 'mid' } },
          { id: 'l59-edge-handles', text: 'Every reading handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Re-agreement restores control',
        category: 'recovery',
        events: [ev(10, 'sensorAChanged', { zone: 'high' }), ev(20, 'sensorBChanged', { zone: 'high' })],
        requirements: [
          { id: 'l59-rec-fault', text: 'Fault raised, then cleared on re-agreement', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l59-rec-control', text: 'Control restored', expectation: { kind: 'outputAtEnd', output: 'controlLamp', value: true } },
          { id: 'l59-rec-zoneB', text: 'Sensor B caught up to high', expectation: { kind: 'finalVar', variable: 'zoneB', op: '==', value: 'high' } },
          { id: 'l59-rec-handles', text: 'Every reading handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Control only when agreeing',
        category: 'safety',
        events: [ev(10, 'sensorAChanged', { zone: 'low' }), ev(20, 'sensorBChanged', { zone: 'low' })],
        requirements: [
          { id: 'l59-safe', text: 'Control and fault lamps never together', expectation: { kind: 'invariant', guard: notBoth('controlLamp', 'faultLamp') } },
          { id: 'l59-safe-fallback', text: 'Fallback and control never together', expectation: { kind: 'invariant', guard: notBoth('controlLamp', 'fallbackLamp') } },
          { id: 'l59-safe-zones', text: 'Both zones stored as low', expectation: { kind: 'finalVar', variable: 'zoneA', op: '==', value: 'low' } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 60,
    title: 'Self-recovering process controller',
    certification: 6,
    endResult: 'Minor faults self-recover; repeated or major faults escalate to a full stop.',
    steps: ['Run process', 'Minor fault → isolate, recover in 15', 'Third minor or any major → full stop', 'Reset restarts clean'],
    description:
      'A process controller classifies faults by severity. A minor fault isolates the subsystem (isolation lamp) and auto-recovers after 15 ticks — but the minor-fault counter remembers: the third minor fault escalates to a major stop. A major fault stops everything immediately. In the major-stopped state all lamps are dark except the fault lamp, and only a reset clears the counter and returns the controller to idle for a fresh start.',
    catalogs: {
      events: [
        { name: 'startProcess', label: 'Start process' },
        {
          name: 'faultDetected',
          label: 'Fault detected',
          payloadFields: [{ name: 'severity', label: 'Severity', type: 'enum', values: ['minor', 'major'] }],
        },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['recover']),
      ],
      outputs: [
        { name: 'runningLamp', label: 'Process running', initial: false },
        { name: 'isolateLamp', label: 'Subsystem isolated', initial: false },
        { name: 'faultLamp', label: 'Major stop', initial: false },
      ],
      variables: [
        { name: 'minorFaults', label: 'Minor faults counted', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Minor faults isolate for 15 ticks then auto-recover; the third minor fault escalates to a major stop.',
      'Major faults stop everything at once; only reset clears the stop and the counter.',
    ],
    acceptance: [
      'A minor fault isolates briefly, then the process resumes',
      'Three minor faults escalate to a latched major stop',
      'A major fault stops the process immediately',
      'Reset clears the counter and the process can start again',
    ],
    passScore: 700,
    parNodes: 12,
    hints: [
      'Classify first (payload severity), count minors on the path, land the count, then branch on the escalation threshold.',
      'A fault during isolation counts too — it follows the same classify-and-count route.',
      'Minor faults increment a count and isolate the machine for 15 ticks before it resumes; reaching three faults or a major fault stops the machine, and reset clears the count and returns to idle.',
    ],
    scenarios: [
      {
        name: 'Minor fault self-recovers',
        category: 'standard',
        events: [ev(10, 'startProcess'), ev(20, 'faultDetected', { severity: 'minor' })],
        requirements: [
          { id: 'l60-running', text: 'Resumed after isolation', expectation: { kind: 'outputSequence', output: 'runningLamp', values: [true, false, true] } },
          { id: 'l60-isolate', text: 'Isolation engaged briefly', expectation: { kind: 'outputSequence', output: 'isolateLamp', values: [true, false] } },
          { id: 'l60-count', text: 'One minor fault counted', expectation: { kind: 'finalVar', variable: 'minorFaults', op: '==', value: 1 } },
          { id: 'l60-nofault', text: 'No major stop', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l60-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Third minor escalates',
        category: 'edge',
        events: [
          ev(10, 'startProcess'),
          ev(20, 'faultDetected', { severity: 'minor' }),
          ev(50, 'faultDetected', { severity: 'minor' }),
          ev(80, 'faultDetected', { severity: 'minor' }),
        ],
        requirements: [
          { id: 'l60-escalated', text: 'Major stop latched on the third minor', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l60-count3', text: 'Three minors counted', expectation: { kind: 'finalVar', variable: 'minorFaults', op: '==', value: 3 } },
          { id: 'l60-edge-running', text: 'Process stopped at the end', expectation: { kind: 'outputSequence', output: 'runningLamp', values: [true, false] } },
          { id: 'l60-edge-handles', text: 'Every fault handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Major fault, reset, recover',
        category: 'recovery',
        events: [
          ev(10, 'startProcess'),
          ev(20, 'faultDetected', { severity: 'major' }),
          ev(50, 'resetPressed'),
          ev(60, 'startProcess'),
          ev(70, 'faultDetected', { severity: 'minor' }),
        ],
        requirements: [
          { id: 'l60-rec-fault', text: 'Major stop, then cleared by reset', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l60-rec-count', text: 'Counter restarted (one new minor)', expectation: { kind: 'finalVar', variable: 'minorFaults', op: '==', value: 1 } },
          { id: 'l60-rec-running', text: 'Running again at the end', expectation: { kind: 'outputAtEnd', output: 'runningLamp', value: true } },
          { id: 'l60-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Escalated stop de-energizes',
        category: 'safety',
        events: [
          ev(10, 'startProcess'),
          ev(20, 'faultDetected', { severity: 'minor' }),
          ev(50, 'faultDetected', { severity: 'minor' }),
          ev(80, 'faultDetected', { severity: 'minor' }),
        ],
        requirements: [
          { id: 'l60-safe-run', text: 'Never running with the major-stop lamp lit', expectation: { kind: 'invariant', guard: notBoth('runningLamp', 'faultLamp') } },
          { id: 'l60-safe-iso', text: 'Never isolated with the major-stop lamp lit', expectation: { kind: 'invariant', guard: notBoth('isolateLamp', 'faultLamp') } },
          { id: 'l60-safe-count', text: 'Three minors booked', expectation: { kind: 'finalVar', variable: 'minorFaults', op: '==', value: 3 } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];
