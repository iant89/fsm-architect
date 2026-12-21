/**
 * Certification 04 — Time & Scheduling (Levels 31–40).
 *
 * Focus (spec §13): timers, delays, deadlines, and timeouts. Every machine
 * here runs on the runtime's virtual clock: `startTimer` actions schedule a
 * `timerExpired` event (payload `{ timer: <name> }`) after a fixed number of
 * ticks, restarting a timer replaces its pending expiry, and `cancelTimer`
 * withdraws it. The briefing states the required durations in ticks; the
 * hidden contracts judge the observable behavior around them (outputs over
 * traces, unhandled expiries, invariants) — never graph shape (§10.2), so a
 * hold-open door built with entry actions and one built with path actions
 * are equally acceptable.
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

export const CERT04_LEVELS: LevelDef[] = [
  {
    id: 31,
    title: 'Timed traffic light',
    certification: 4,
    endResult: 'The junction cycles green → amber → red on its own timers.',
    steps: ['Green 50 ticks', 'Amber 10 ticks', 'Red 40 ticks', 'Repeat'],
    description:
      'A self-running junction: green for 50 ticks, amber for 10, red for 40, then back to green — no external tick signal, the controller times its own phases. A power cut darkens every lamp and halts the cycle; restoring power restarts it at green. Exactly one lamp is lit whenever the junction is powered.',
    catalogs: {
      events: [
        timerEvent(['phase']),
        { name: 'powerCut', label: 'Power cut' },
        { name: 'powerRestore', label: 'Power restored' },
      ],
      outputs: [
        { name: 'greenLamp', label: 'Green lamp', initial: false },
        { name: 'amberLamp', label: 'Amber lamp', initial: false },
        { name: 'redLamp', label: 'Red lamp', initial: false },
        { name: 'systemRunning', label: 'System running', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Phase durations: green 50 ticks, amber 10 ticks, red 40 ticks (one timer, restarted per phase).',
      'Exactly one lamp lit while powered; all lamps dark and the cycle halted after a power cut.',
    ],
    acceptance: [
      'Lamps cycle green → amber → red repeatedly on internal timers',
      'Exactly one lamp is lit at any moment while powered',
      'Power cut turns every lamp off and stops the cycle',
      'Restored power resumes the cycle at green',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'One timer named "phase" is enough: each lamp state starts it with that phase\'s duration and advances on timerExpired.',
      'A powered-off state needs its lamps dark and the phase timer cancelled, or a stale expiry will fire into it.',
      'Each phase lasts its own duration before advancing to the next colour in the cycle; a power cut from any phase goes dark, and power restore begins again at green.',
    ],
    scenarios: [
      {
        name: 'Free-running cycle',
        category: 'standard',
        events: [],
        requirements: [
          { id: 'l31-one', text: 'Exactly one lamp lit at all times', expectation: { kind: 'exactlyOneOf', outputs: ['greenLamp', 'amberLamp', 'redLamp'] } },
          { id: 'l31-amber', text: 'Amber phase occurs and ends', expectation: { kind: 'outputSequence', output: 'amberLamp', values: [true, false, true] } },
          { id: 'l31-red', text: 'Red phase occurs and ends', expectation: { kind: 'outputSequence', output: 'redLamp', values: [true, false] } },
          { id: 'l31-green', text: 'Green returns after red', expectation: { kind: 'outputSequence', output: 'greenLamp', values: [true, false, true] } },
          { id: 'l31-handles', text: 'Every timer expiry handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Power cut',
        category: 'edge',
        events: [ev(120, 'powerCut')],
        requirements: [
          { id: 'l31-cut-green', text: 'Green dark after the cut', expectation: { kind: 'outputAtEnd', output: 'greenLamp', value: false } },
          { id: 'l31-cut-amber', text: 'Amber dark after the cut', expectation: { kind: 'outputAtEnd', output: 'amberLamp', value: false } },
          { id: 'l31-cut-red', text: 'Red dark after the cut', expectation: { kind: 'outputAtEnd', output: 'redLamp', value: false } },
          { id: 'l31-cut-run', text: 'System reports stopped after the cut', expectation: { kind: 'outputAtEnd', output: 'systemRunning', value: false } },
          { id: 'l31-cut-handles', text: 'No stale timer expiry fires after the cut', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Power restored',
        category: 'recovery',
        events: [ev(120, 'powerCut'), ev(300, 'powerRestore')],
        requirements: [
          { id: 'l31-back', text: 'System running again after restore', expectation: { kind: 'outputAtEnd', output: 'systemRunning', value: true } },
          { id: 'l31-back-seq', text: 'Running stopped, then ran again', expectation: { kind: 'outputSequence', output: 'systemRunning', values: [true, false, true] } },
          { id: 'l31-back-green', text: 'Green lit, dark during cut, lit again', expectation: { kind: 'outputSequence', output: 'greenLamp', values: [true, false, true] } },
          { id: 'l31-back-handles', text: 'Every event handled across the outage', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never two lamps together',
        category: 'safety',
        events: [],
        requirements: [
          { id: 'l31-safe-one', text: 'Exactly one lamp lit throughout', expectation: { kind: 'exactlyOneOf', outputs: ['greenLamp', 'amberLamp', 'redLamp'] } },
          { id: 'l31-safe-gr', text: 'Green and red never lit together', expectation: { kind: 'invariant', guard: notBoth('greenLamp', 'redLamp') } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 32,
    title: 'Timed automatic door',
    certification: 4,
    endResult: 'The door opens for visitors and closes itself after a hold-open delay.',
    steps: ['Detect visitor', 'Open and hold 40 ticks', 'Close at timeout'],
    description:
      'A shopfront door: a visitor approaching opens it and switches on the courtesy light. The door holds open for 40 ticks after the last approach — another approach, or an obstruction detected in the doorway, restarts the hold. A manual close button shuts it immediately. The courtesy light is on exactly while the door is open.',
    catalogs: {
      events: [
        { name: 'approachDetected', label: 'Visitor approaching' },
        { name: 'obstructionDetected', label: 'Obstruction in doorway' },
        { name: 'closeRequested', label: 'Manual close' },
        timerEvent(['hold']),
      ],
      outputs: [
        { name: 'doorOpen', label: 'Door open', initial: false },
        { name: 'doorLight', label: 'Courtesy light', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Hold-open time is 40 ticks from the last approach or obstruction.',
      'The courtesy light must be on whenever the door is open.',
    ],
    acceptance: [
      'Door opens on approach and closes itself after the hold expires',
      'A further approach extends the hold instead of closing on time',
      'An obstruction in the doorway holds the door open',
      'Manual close shuts the door at once; the next visitor reopens it',
    ],
    passScore: 700,
    parNodes: 4,
    hints: [
      'Restarting a timer replaces its pending expiry — that is the whole hold-open mechanism.',
      'An approach while already open should re-enter the open state (or restart its timer) so the 40 ticks start over.',
      'An approach opens the door and starts a 40-tick hold; any approach or obstruction while open restarts that hold, and expiry or a close request closes the door.',
    ],
    scenarios: [
      {
        name: 'Open, hold, close',
        category: 'standard',
        events: [ev(10, 'approachDetected')],
        requirements: [
          { id: 'l32-open', text: 'Door opened, then closed at timeout', expectation: { kind: 'outputSequence', output: 'doorOpen', values: [true, false] } },
          { id: 'l32-end', text: 'Door closed at the end', expectation: { kind: 'outputAtEnd', output: 'doorOpen', value: false } },
          { id: 'l32-light-end', text: 'Courtesy light off once closed', expectation: { kind: 'outputAtEnd', output: 'doorLight', value: false } },
          { id: 'l32-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Repeated approach extends hold',
        category: 'edge',
        events: [ev(10, 'approachDetected'), ev(35, 'approachDetected'), ev(60, 'approachDetected')],
        requirements: [
          { id: 'l32-extend', text: 'Door opened (hold extended), then finally closed', expectation: { kind: 'outputSequence', output: 'doorOpen', values: [true, false] } },
          { id: 'l32-extend-end', text: 'Door closed after the last hold expired', expectation: { kind: 'outputAtEnd', output: 'doorOpen', value: false } },
          { id: 'l32-extend-handles', text: 'Every approach handled while open', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Manual close, then next visitor',
        category: 'recovery',
        events: [ev(10, 'approachDetected'), ev(20, 'closeRequested'), ev(100, 'approachDetected')],
        requirements: [
          { id: 'l32-rec', text: 'Door closed manually, reopened, closed again', expectation: { kind: 'outputSequence', output: 'doorOpen', values: [true, false, true, false] } },
          { id: 'l32-rec-end', text: 'Door closed at the end', expectation: { kind: 'outputAtEnd', output: 'doorOpen', value: false } },
          { id: 'l32-rec-handles', text: 'No stale hold expiry after manual close', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Obstruction holds the door',
        category: 'safety',
        events: [ev(10, 'approachDetected'), ev(45, 'obstructionDetected'), ev(80, 'obstructionDetected')],
        requirements: [
          { id: 'l32-safe-light', text: 'Courtesy light on whenever the door is open', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('doorOpen') }, outIs('doorLight')] } } },
          { id: 'l32-safe-seq', text: 'Door stayed open through obstructions, then closed', expectation: { kind: 'outputSequence', output: 'doorOpen', values: [true, false] } },
          { id: 'l32-safe-handles', text: 'Every obstruction handled while open', expectation: { kind: 'handlesAll' } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 33,
    title: 'Security arming countdown',
    certification: 4,
    endResult: 'The alarm arms after an exit delay that can still be cancelled.',
    steps: ['Arm requested', 'Exit delay 50 ticks', 'Armed monitoring'],
    description:
      'A burglar alarm panel: pressing arm starts a 50-tick exit delay (beeping lamp on) so the occupant can leave. Entering the disarm code during the countdown cancels it. Once the delay expires the system is armed; movement while armed raises the siren. Movement during the exit delay is acknowledged but must not raise the alarm — the occupant is still inside.',
    catalogs: {
      events: [
        { name: 'armRequested', label: 'Arm requested' },
        { name: 'disarmEntered', label: 'Disarm code entered' },
        { name: 'intruderDetected', label: 'Intruder detected' },
        timerEvent(['exitDelay']),
      ],
      outputs: [
        { name: 'armedLamp', label: 'Armed', initial: false },
        { name: 'exitLamp', label: 'Exit delay', initial: false },
        { name: 'sirenOn', label: 'Siren', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Exit delay is 50 ticks; the exit lamp is on only during the countdown.',
      'The siren may sound only while armed; disarming silences it.',
    ],
    acceptance: [
      'Arming shows the exit countdown, then the armed lamp',
      'Disarming during the countdown cancels arming entirely',
      'Movement during the countdown does not raise the alarm',
      'An intruder while armed raises the siren; disarming silences it',
    ],
    passScore: 700,
    parNodes: 7,
    hints: [
      'The countdown state starts the exitDelay timer on entry; timerExpired moves to Armed.',
      'Cancelling must withdraw the pending expiry, or it will arm the system after a disarm. And acknowledging movement must not restart the countdown: park it in a quiet state with no timer actions while the same timer keeps running.',
      'Arming counts down 50 ticks before it is armed, and an intruder then raises the alarm. Disarm from any stage returns to idle, and movement during the countdown waits for the same timer.',
    ],
    scenarios: [
      {
        name: 'Arm and leave',
        category: 'standard',
        events: [ev(10, 'armRequested')],
        requirements: [
          { id: 'l33-armed', text: 'System armed after the delay', expectation: { kind: 'outputSequence', output: 'armedLamp', values: [true] } },
          { id: 'l33-exit', text: 'Exit lamp during countdown, off once armed', expectation: { kind: 'outputSequence', output: 'exitLamp', values: [true, false] } },
          { id: 'l33-end', text: 'Armed at the end', expectation: { kind: 'outputAtEnd', output: 'armedLamp', value: true } },
          { id: 'l33-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Cancel during countdown',
        category: 'edge',
        events: [ev(10, 'armRequested'), ev(30, 'disarmEntered')],
        requirements: [
          { id: 'l33-never', text: 'System never armed after cancel', expectation: { kind: 'neverOutput', output: 'armedLamp', value: true } },
          { id: 'l33-exit-off', text: 'Exit lamp off after cancel', expectation: { kind: 'outputAtEnd', output: 'exitLamp', value: false } },
          { id: 'l33-cancel-handles', text: 'No stale expiry fires after cancel', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Movement during exit delay',
        category: 'edge',
        events: [ev(10, 'armRequested'), ev(30, 'intruderDetected'), ev(70, 'disarmEntered')],
        requirements: [
          { id: 'l33-nosiren', text: 'Siren never raised during the countdown', expectation: { kind: 'neverOutput', output: 'sirenOn', value: true } },
          { id: 'l33-seq', text: 'Armed after delay, disarmed at the end', expectation: { kind: 'outputSequence', output: 'armedLamp', values: [true, false] } },
          { id: 'l33-move-handles', text: 'Movement acknowledged during countdown', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Re-arm after cancel',
        category: 'recovery',
        events: [ev(10, 'armRequested'), ev(25, 'disarmEntered'), ev(100, 'armRequested')],
        requirements: [
          { id: 'l33-rearmed', text: 'Second arming completes', expectation: { kind: 'outputSequence', output: 'armedLamp', values: [true] } },
          { id: 'l33-re-exit', text: 'Two countdowns ran and finished', expectation: { kind: 'outputSequence', output: 'exitLamp', values: [true, false, true, false] } },
          { id: 'l33-re-end', text: 'Armed at the end', expectation: { kind: 'outputAtEnd', output: 'armedLamp', value: true } },
          { id: 'l33-re-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Intruder while armed',
        category: 'safety',
        events: [ev(10, 'armRequested'), ev(100, 'intruderDetected')],
        requirements: [
          { id: 'l33-siren', text: 'Siren on once armed intrusion detected', expectation: { kind: 'outputAtEnd', output: 'sirenOn', value: true } },
          { id: 'l33-siren-armed', text: 'Panel still shows armed during alarm', expectation: { kind: 'outputSequence', output: 'armedLamp', values: [true] } },
          { id: 'l33-safety-inv', text: 'Siren never on while disarmed', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('sirenOn') }, outIs('armedLamp')] } } },
          { id: 'l33-safe-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 34,
    title: 'Operator inactivity shutdown',
    certification: 4,
    endResult: 'An unattended machine warns, then shuts itself down.',
    steps: ['Machine runs', 'Watchdog 60 ticks', 'Warning + grace 30', 'Shutdown'],
    description:
      'A workshop machine idles safely: while the operator is active it runs. A 60-tick inactivity watchdog restarts on every operator activity signal. If the watchdog expires the machine stops and a warning lamp lights for a 30-tick grace period; activity during grace restarts the machine, otherwise it enters its latched shutdown state. Activity after shutdown restarts the machine.',
    catalogs: {
      events: [
        { name: 'operatorActive', label: 'Operator activity' },
        timerEvent(['watch', 'grace']),
      ],
      outputs: [
        { name: 'machineRunning', label: 'Machine running', initial: false },
        { name: 'warningLamp', label: 'Warning', initial: false },
        { name: 'shutdownLamp', label: 'Shutdown', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Watchdog is 60 ticks, restarted by operator activity; grace period is 30 ticks.',
      'The machine must not run during the warning or shutdown states.',
    ],
    acceptance: [
      'Regular operator activity keeps the machine running',
      'Inactivity stops the machine and lights the warning lamp',
      'Activity during the grace period restarts the machine',
      'Continued inactivity latches the shutdown state',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'Two timers, two jobs: "watch" supervises running, "grace" supervises the warning state.',
      'Activity while running re-enters the running state so the watch timer restarts.',
      'A watchdog timeout moves operation into a 30-tick warning; activity returns to running, expiry shuts down, and activity during shutdown restarts.',
    ],
    scenarios: [
      {
        name: 'Operator stays active',
        category: 'standard',
        events: [ev(10, 'operatorActive'), ev(60, 'operatorActive'), ev(110, 'operatorActive')],
        requirements: [
          { id: 'l34-kept', text: 'Warning only after activity finally stops', expectation: { kind: 'outputSequence', output: 'warningLamp', values: [true, false] } },
          { id: 'l34-kept-shut', text: 'Shutdown follows the final timeout', expectation: { kind: 'outputSequence', output: 'shutdownLamp', values: [true] } },
          { id: 'l34-kept-handles', text: 'Every activity signal handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Inactivity from boot',
        category: 'edge',
        events: [],
        requirements: [
          { id: 'l34-warn', text: 'Warning lit, then cleared at shutdown', expectation: { kind: 'outputSequence', output: 'warningLamp', values: [true, false] } },
          { id: 'l34-shut', text: 'Shutdown latched', expectation: { kind: 'outputAtEnd', output: 'shutdownLamp', value: true } },
          { id: 'l34-stopped', text: 'Machine stopped', expectation: { kind: 'outputAtEnd', output: 'machineRunning', value: false } },
          { id: 'l34-edge-handles', text: 'Every expiry handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Operator returns during warning',
        category: 'recovery',
        events: [ev(75, 'operatorActive')],
        requirements: [
          { id: 'l34-rec-run', text: 'Machine stopped, restarted, stopped again', expectation: { kind: 'outputSequence', output: 'machineRunning', values: [false, true, false] } },
          { id: 'l34-rec-warn', text: 'Warning shown in both idle periods', expectation: { kind: 'outputSequence', output: 'warningLamp', values: [true, false, true, false] } },
          { id: 'l34-rec-shut', text: 'Eventual shutdown', expectation: { kind: 'outputSequence', output: 'shutdownLamp', values: [true] } },
          { id: 'l34-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Machine off while shut down',
        category: 'safety',
        events: [],
        requirements: [
          { id: 'l34-safe-run', text: 'Machine never runs while shutdown is latched', expectation: { kind: 'invariant', guard: notBoth('machineRunning', 'shutdownLamp') } },
          { id: 'l34-safe-warn', text: 'Warning never lit alongside shutdown', expectation: { kind: 'invariant', guard: notBoth('warningLamp', 'shutdownLamp') } },
          { id: 'l34-safe-end', text: 'Shutdown latched at the end', expectation: { kind: 'outputAtEnd', output: 'shutdownLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 35,
    title: 'Timed irrigation',
    certification: 4,
    endResult: 'The pump waters for a set duration, then reports completion.',
    steps: ['Start watering', 'Pump runs 80 ticks', 'Pump stops, done lamp'],
    description:
      'A garden irrigation timer: start switches the pump on for 80 ticks, then off with a completion lamp. The cycle can be paused (pump off, timer withdrawn) and resumed (pump on, a fresh 80-tick run), or stopped outright at any time — a stopped cycle must never report completion.',
    catalogs: {
      events: [
        { name: 'startWatering', label: 'Start watering' },
        { name: 'pauseWatering', label: 'Pause watering' },
        { name: 'resumeWatering', label: 'Resume watering' },
        { name: 'stopWatering', label: 'Stop watering' },
        timerEvent(['water']),
      ],
      outputs: [
        { name: 'pumpOn', label: 'Pump', initial: false },
        { name: 'doneLamp', label: 'Cycle complete', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Watering runs last 80 ticks; resuming starts a fresh 80-tick run.',
      'Completion is reported only when a full run elapses without stop or pause.',
    ],
    acceptance: [
      'Pump runs for the full duration, then stops with the done lamp',
      'Manual stop halts the pump and suppresses completion',
      'Pause suspends watering; resume completes a fresh full run',
      'A new start after completion begins a new cycle',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'The watering state starts the "water" timer; its expiry is the only path to Done.',
      'Pause and stop both withdraw the timer — pausing withdraws it without ending the cycle.',
      'Starting the cycle waters for 80 ticks and then finishes; pausing cancels the timer, resuming restarts watering, and stop from either active state returns to idle.',
    ],
    scenarios: [
      {
        name: 'Full watering cycle',
        category: 'standard',
        events: [ev(10, 'startWatering')],
        requirements: [
          { id: 'l35-pump', text: 'Pump ran, then stopped at timeout', expectation: { kind: 'outputSequence', output: 'pumpOn', values: [true, false] } },
          { id: 'l35-done', text: 'Completion lamp lit', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l35-off', text: 'Pump off at the end', expectation: { kind: 'outputAtEnd', output: 'pumpOn', value: false } },
          { id: 'l35-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Manual stop',
        category: 'edge',
        events: [ev(10, 'startWatering'), ev(40, 'stopWatering')],
        requirements: [
          { id: 'l35-nodone', text: 'Completion never reported after stop', expectation: { kind: 'neverOutput', output: 'doneLamp', value: true } },
          { id: 'l35-stop-pump', text: 'Pump ran briefly, then stopped', expectation: { kind: 'outputSequence', output: 'pumpOn', values: [true, false] } },
          { id: 'l35-stop-handles', text: 'No stale expiry after stop', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Pause and resume',
        category: 'recovery',
        events: [ev(10, 'startWatering'), ev(30, 'pauseWatering'), ev(100, 'resumeWatering')],
        requirements: [
          { id: 'l35-rec', text: 'Pump stopped for pause, resumed, completed', expectation: { kind: 'outputSequence', output: 'pumpOn', values: [true, false, true, false] } },
          { id: 'l35-rec-done', text: 'Completion after the resumed run', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l35-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Pump off once complete',
        category: 'safety',
        events: [ev(10, 'startWatering')],
        requirements: [
          { id: 'l35-safe', text: 'Pump never runs alongside the completion lamp', expectation: { kind: 'invariant', guard: notBoth('pumpOn', 'doneLamp') } },
          { id: 'l35-safe-off', text: 'Pump off at the end', expectation: { kind: 'outputAtEnd', output: 'pumpOn', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 36,
    title: 'Timed cooking appliance',
    certification: 4,
    endResult: 'The oven preheats, cooks to its deadline, and pauses if opened.',
    steps: ['Preheat 30 ticks', 'Cook 100 ticks', 'Completion at deadline'],
    description:
      'A programmable oven: starting a program preheats for 30 ticks, then cooks for 100 ticks with the heater on, finishing exactly at the deadline. Two timers — "preheat" and "cook" — share the timerExpired event, so the controller distinguishes them by the timer name in the payload. Opening the door pauses the program (heater off, deadline withdrawn); closing it resumes straight into cooking with a fresh cook timer.',
    catalogs: {
      events: [
        { name: 'startCooking', label: 'Start program' },
        { name: 'doorOpened', label: 'Door opened' },
        { name: 'doorClosed', label: 'Door closed' },
        timerEvent(['preheat', 'cook']),
      ],
      outputs: [
        { name: 'heaterOn', label: 'Heater', initial: false },
        { name: 'doneLamp', label: 'Cooking complete', initial: false },
        { name: 'pausedLamp', label: 'Paused', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Preheat lasts 30 ticks, cooking 100 ticks; the heater is on through both.',
      'Opening the door pauses: heater off, both timers withdrawn. Closing resumes into Cooking.',
    ],
    acceptance: [
      'Program preheats, then cooks, then signals completion',
      'Opening the door pauses with the heater off',
      'Closing the door resumes cooking to completion',
      'Heater is never on while the appliance is paused',
    ],
    passScore: 700,
    parNodes: 9,
    hints: [
      'timerExpired carries { timer: "preheat" | "cook" } — route it with a payload condition.',
      'Paused must cancel both timers, or a stray expiry fires into the paused state with no listener.',
      'Preheating warms for its duration and then cooks; cooking finishes after its own timer. Opening the door during either heating stage pauses, and closing it resumes cooking.',
    ],
    scenarios: [
      {
        name: 'Full program',
        category: 'standard',
        events: [ev(10, 'startCooking')],
        requirements: [
          { id: 'l36-heat', text: 'Heater on through preheat and cook, off at deadline', expectation: { kind: 'outputSequence', output: 'heaterOn', values: [true, false] } },
          { id: 'l36-done', text: 'Completion at the end', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l36-nopause', text: 'Never paused during a full run', expectation: { kind: 'neverOutput', output: 'pausedLamp', value: true } },
          { id: 'l36-handles', text: 'Every timer expiry handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Door opened mid-cook',
        category: 'edge',
        events: [ev(10, 'startCooking'), ev(60, 'doorOpened')],
        requirements: [
          { id: 'l36-edge-done', text: 'No completion while paused', expectation: { kind: 'neverOutput', output: 'doneLamp', value: true } },
          { id: 'l36-edge-heat', text: 'Heater cut when the door opens', expectation: { kind: 'outputSequence', output: 'heaterOn', values: [true, false] } },
          { id: 'l36-edge-paused', text: 'Paused lamp lit at the end', expectation: { kind: 'outputAtEnd', output: 'pausedLamp', value: true } },
          { id: 'l36-edge-handles', text: 'No stale expiry fires while paused', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Close door, finish cooking',
        category: 'recovery',
        events: [ev(10, 'startCooking'), ev(60, 'doorOpened'), ev(200, 'doorClosed')],
        requirements: [
          { id: 'l36-rec-done', text: 'Program completes after resume', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l36-rec-heat', text: 'Heater off for pause, on for resume, off at end', expectation: { kind: 'outputSequence', output: 'heaterOn', values: [true, false, true, false] } },
          { id: 'l36-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Heater off while paused',
        category: 'safety',
        events: [ev(10, 'startCooking'), ev(60, 'doorOpened')],
        requirements: [
          { id: 'l36-safe', text: 'Heater never on while paused', expectation: { kind: 'invariant', guard: notBoth('heaterOn', 'pausedLamp') } },
          { id: 'l36-safe-off', text: 'Heater off at the end', expectation: { kind: 'outputAtEnd', output: 'heaterOn', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 37,
    title: 'Elevator door timeout',
    certification: 4,
    endResult: 'Lift doors hold for passengers, then close — unless obstructed.',
    steps: ['Call button opens doors', 'Hold 40 ticks', 'Close over 10 ticks'],
    description:
      'An elevator landing: pressing the call button opens the doors for a 40-tick hold. A further call, or an obstruction signal, restarts the hold. At the end of the hold the doors begin closing over 10 ticks; an obstruction (or a fresh call) during closing reopens them fully. The “doors closed” lamp lights only when the doors are fully shut.',
    catalogs: {
      events: [
        { name: 'callButton', label: 'Call button pressed' },
        { name: 'obstructionDetected', label: 'Obstruction detected' },
        timerEvent(['hold', 'close']),
      ],
      outputs: [
        { name: 'doorsOpen', label: 'Doors open', initial: false },
        { name: 'doorClosedLamp', label: 'Doors fully closed', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Hold is 40 ticks; closing takes a further 10 ticks before the closed lamp lights.',
      'Obstruction during hold restarts it; obstruction during closing reopens the doors.',
    ],
    acceptance: [
      'Call opens the doors; they close after hold plus closing time',
      'Obstruction or a repeat call extends the open hold',
      'Obstruction while closing reopens the doors',
      'Closed lamp lights only once fully closed',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'Two timers again: "hold" guards the open state, "close" guards the closing state.',
      'Re-entering Open on obstruction restarts the hold; leaving Open for Closing starts the close timer.',
      'A call opens the door for a 40-tick hold, then closing takes 10 ticks; an obstruction while closing reopens the door.',
    ],
    scenarios: [
      {
        name: 'Call, hold, close',
        category: 'standard',
        events: [ev(10, 'callButton')],
        requirements: [
          { id: 'l37-open', text: 'Doors opened, then closed', expectation: { kind: 'outputSequence', output: 'doorsOpen', values: [true, false] } },
          { id: 'l37-closed', text: 'Fully-closed lamp lit at the end', expectation: { kind: 'outputAtEnd', output: 'doorClosedLamp', value: true } },
          { id: 'l37-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Obstruction extends the hold',
        category: 'edge',
        events: [ev(10, 'callButton'), ev(45, 'obstructionDetected'), ev(80, 'obstructionDetected')],
        requirements: [
          { id: 'l37-edge', text: 'Doors held open through obstructions, then closed', expectation: { kind: 'outputSequence', output: 'doorsOpen', values: [true, false] } },
          { id: 'l37-edge-closed', text: 'Fully closed at the end', expectation: { kind: 'outputAtEnd', output: 'doorClosedLamp', value: true } },
          { id: 'l37-edge-handles', text: 'Every obstruction handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Obstruction during closing',
        category: 'recovery',
        events: [ev(10, 'callButton'), ev(55, 'obstructionDetected')],
        requirements: [
          { id: 'l37-rec', text: 'Doors reopened mid-close, then closed', expectation: { kind: 'outputSequence', output: 'doorsOpen', values: [true, false, true, false] } },
          { id: 'l37-rec-closed', text: 'Fully closed at the end', expectation: { kind: 'outputAtEnd', output: 'doorClosedLamp', value: true } },
          { id: 'l37-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Closed lamp only when shut',
        category: 'safety',
        events: [ev(10, 'callButton'), ev(45, 'obstructionDetected')],
        requirements: [
          { id: 'l37-safe', text: 'Doors never open while the closed lamp is lit', expectation: { kind: 'invariant', guard: notBoth('doorsOpen', 'doorClosedLamp') } },
          { id: 'l37-safe-seq', text: 'Doors opened then closed', expectation: { kind: 'outputSequence', output: 'doorsOpen', values: [true, false] } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 38,
    title: 'Delayed retry controller',
    certification: 4,
    endResult: 'A failed connection is retried after a delay — three times, then it gives up.',
    steps: ['Attempt connection', 'Timeout 30 ticks', 'Wait 50 ticks, retry', 'Give up after 3 attempts'],
    description:
      'A network connector: requesting a connection starts an attempt with a 30-tick acknowledgement timeout. A failure signal or a timeout parks the controller in a 50-tick backoff, then it retries — up to three attempts in total. An acknowledgement connects at any point. After the third failed attempt the controller faults and stops retrying; a fresh connect request starts over.',
    catalogs: {
      events: [
        { name: 'connectRequested', label: 'Connect requested' },
        { name: 'connectionAck', label: 'Connection acknowledged' },
        { name: 'connectionFailed', label: 'Connection failed' },
        timerEvent(['attempt', 'backoff']),
      ],
      outputs: [
        { name: 'attemptLamp', label: 'Attempting', initial: false },
        { name: 'retryLamp', label: 'Waiting to retry', initial: false },
        { name: 'connectedLamp', label: 'Connected', initial: false },
        { name: 'faultLamp', label: 'Fault — gave up', initial: false },
      ],
      variables: [
        { name: 'attempts', label: 'Attempts made', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Attempt timeout 30 ticks, backoff 50 ticks, at most 3 attempts before faulting.',
      'A fresh connect request after a fault starts a new attempt cycle.',
    ],
    acceptance: [
      'Acknowledgement on the first attempt connects immediately',
      'A failure backs off 50 ticks, then retries',
      'Three failed attempts raise the fault lamp and stop',
      'A new request after faulting starts the cycle over',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'Count exhausted attempts as the backoff ends: increment the counter on the way out of Backoff, then branch on it.',
      'The condition after Backoff decides: attempts ≥ 3 goes to Fault, otherwise back to Trying.',
      'Each try runs a 30-tick timer; a failure or timeout backs off for 50 ticks and increments attempts, giving up once three attempts have failed. An acknowledgement while trying connects.',
    ],
    scenarios: [
      {
        name: 'Connects first try',
        category: 'standard',
        events: [ev(10, 'connectRequested'), ev(25, 'connectionAck')],
        requirements: [
          { id: 'l38-connected', text: 'Connected', expectation: { kind: 'outputAtEnd', output: 'connectedLamp', value: true } },
          { id: 'l38-attempt', text: 'Attempt lamp on, then off', expectation: { kind: 'outputSequence', output: 'attemptLamp', values: [true, false] } },
          { id: 'l38-nofault', text: 'No fault raised', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l38-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Failure, backoff, retry succeeds',
        category: 'edge',
        events: [ev(10, 'connectRequested'), ev(20, 'connectionFailed'), ev(95, 'connectionAck')],
        requirements: [
          { id: 'l38-edge-att', text: 'Two attempts ran', expectation: { kind: 'outputSequence', output: 'attemptLamp', values: [true, false, true, false] } },
          { id: 'l38-edge-conn', text: 'Connected after the retry', expectation: { kind: 'outputAtEnd', output: 'connectedLamp', value: true } },
          { id: 'l38-edge-nofault', text: 'No fault raised', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l38-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Gives up after three attempts',
        category: 'recovery',
        events: [ev(10, 'connectRequested')],
        requirements: [
          { id: 'l38-fault', text: 'Fault latched after the third failure', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l38-neverconn', text: 'Never connected', expectation: { kind: 'neverOutput', output: 'connectedLamp', value: true } },
          { id: 'l38-att3', text: 'Attempts kept retrying before faulting', expectation: { kind: 'outputSequence', output: 'attemptLamp', values: [true, false, true, false] } },
          { id: 'l38-retry-waited', text: 'Backoff waits happened between attempts', expectation: { kind: 'outputSequence', output: 'retryLamp', values: [true, false] } },
          { id: 'l38-giveup-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Connected and faulted never together',
        category: 'safety',
        events: [ev(10, 'connectRequested')],
        requirements: [
          { id: 'l38-safe', text: 'Connected and fault lamps never lit together', expectation: { kind: 'invariant', guard: notBoth('connectedLamp', 'faultLamp') } },
          { id: 'l38-safe-fault', text: 'Fault latched at the end', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 39,
    title: 'Battery charging station',
    certification: 4,
    endResult: 'Batteries charge to completion — fast or slow — and stop safely on faults.',
    steps: ['Insert battery', 'Charge (40 or 120 ticks)', 'Complete or fault'],
    description:
      'A charging dock: inserting a battery reports its charge level. A low battery charges on the fast timer (40 ticks), a high battery on the slow timer (120 ticks); a full-charge sensor can also end the cycle early. Removing the battery mid-charge stops safely with no completion signal. An overheat signal faults the dock until the battery is removed.',
    catalogs: {
      events: [
        {
          name: 'batteryInserted',
          label: 'Battery inserted',
          payloadFields: [{ name: 'level', label: 'Charge level', type: 'enum', values: ['low', 'high'] }],
        },
        { name: 'batteryRemoved', label: 'Battery removed' },
        { name: 'chargeComplete', label: 'Charge full sensor' },
        { name: 'overheatDetected', label: 'Overheat detected' },
        timerEvent(['charge']),
      ],
      outputs: [
        { name: 'chargingLamp', label: 'Charging', initial: false },
        { name: 'completeLamp', label: 'Charge complete', initial: false },
        { name: 'faultLamp', label: 'Fault', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Low batteries use the 40-tick timer, high batteries the 120-tick timer.',
      'Removal or overheat must withdraw the charge timer; no completion may follow them.',
    ],
    acceptance: [
      'Inserted battery charges and completes on its timer',
      'Removing the battery mid-charge stops without completing',
      'Overheat faults the dock; removing the battery clears it',
      'A replacement battery charges to completion after a fault',
    ],
    passScore: 700,
    parNodes: 7,
    hints: [
      'Branch on the insertion payload first: level == low charges fast, anything else charges slow.',
      'Both charging states share the same exits — completion, removal, overheat.',
      'Inserting a battery starts fast or slow charging by level; the timer or a full sensor completes it, overheating faults it, and removal returns to idle.',
    ],
    scenarios: [
      {
        name: 'Low battery completes on time',
        category: 'standard',
        events: [ev(10, 'batteryInserted', { level: 'low' })],
        requirements: [
          { id: 'l39-done', text: 'Charge completed', expectation: { kind: 'outputAtEnd', output: 'completeLamp', value: true } },
          { id: 'l39-chg', text: 'Charging ran, then stopped', expectation: { kind: 'outputSequence', output: 'chargingLamp', values: [true, false] } },
          { id: 'l39-nofault', text: 'No fault raised', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l39-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Removed mid-charge',
        category: 'edge',
        events: [ev(10, 'batteryInserted', { level: 'low' }), ev(30, 'batteryRemoved')],
        requirements: [
          { id: 'l39-nocomplete', text: 'Completion never reported after removal', expectation: { kind: 'neverOutput', output: 'completeLamp', value: true } },
          { id: 'l39-edge-chg', text: 'Charging ran briefly, then stopped', expectation: { kind: 'outputSequence', output: 'chargingLamp', values: [true, false] } },
          { id: 'l39-edge-handles', text: 'No stale charge expiry after removal', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Overheat, swap battery, complete',
        category: 'recovery',
        events: [
          ev(10, 'batteryInserted', { level: 'high' }),
          ev(40, 'overheatDetected'),
          ev(100, 'batteryRemoved'),
          ev(150, 'batteryInserted', { level: 'low' }),
        ],
        requirements: [
          { id: 'l39-rec-fault', text: 'Fault raised, then cleared on removal', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l39-rec-done', text: 'Replacement battery completes', expectation: { kind: 'outputAtEnd', output: 'completeLamp', value: true } },
          { id: 'l39-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Charging stops on overheat',
        category: 'safety',
        events: [ev(10, 'batteryInserted', { level: 'low' }), ev(25, 'overheatDetected')],
        requirements: [
          { id: 'l39-safe', text: 'Never charging while faulted', expectation: { kind: 'invariant', guard: notBoth('chargingLamp', 'faultLamp') } },
          { id: 'l39-safe-off', text: 'Charging off at the end', expectation: { kind: 'outputAtEnd', output: 'chargingLamp', value: false } },
          { id: 'l39-safe-fault', text: 'Fault latched at the end', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 40,
    title: 'Industrial shutdown sequence',
    certification: 4,
    endResult: 'The line shuts down in a safe, verified order.',
    steps: ['Stop the line', 'Stage 1 · 30 ticks', 'Stage 2 · 30 ticks', 'Stage 3 · 30 ticks', 'Verified off'],
    description:
      'A production line powers down in order: the shutdown request first stops the line (stage 1, 30 ticks), then drains the active work (stage 2, 30 ticks), then disables machinery (stage 3, 30 ticks), and finally verifies the shutdown with a completion lamp. An emergency stop at any moment jumps straight to the safe state — skipping verification — and a reset restarts the line from either stopped state.',
    catalogs: {
      events: [
        { name: 'shutdownRequested', label: 'Shutdown requested' },
        { name: 'estopPressed', label: 'Emergency stop' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['stage']),
      ],
      outputs: [
        { name: 'lineRunning', label: 'Line running', initial: true },
        { name: 'stage1Lamp', label: 'Stage 1 — intake stopped', initial: false },
        { name: 'stage2Lamp', label: 'Stage 2 — work finishing', initial: false },
        { name: 'stage3Lamp', label: 'Stage 3 — machinery off', initial: false },
        { name: 'shutdownCompleteLamp', label: 'Shutdown verified', initial: false },
        { name: 'estopLamp', label: 'Emergency stop', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Each stage lasts 30 ticks, timed by one "stage" timer restarted per stage.',
      'Stages run strictly in order and never overlap; the line stops in stage 1.',
    ],
    acceptance: [
      'Shutdown runs stages 1 → 2 → 3 in order, then verifies',
      'Emergency stop mid-sequence halts immediately without verification',
      'Reset after emergency stop restarts the line',
      'Exactly one stage lamp is lit at a time during shutdown',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'The same "stage" timer paces every stage: start it on entry, advance on expiry.',
      'Emergency stop must withdraw the stage timer, or an expiry will fire into the stopped state.',
      'A shutdown runs three 30-tick stages before reporting off-and-verified. An emergency stop from any active stage holds the machine until reset returns it to running.',
    ],
    scenarios: [
      {
        name: 'Ordered shutdown',
        category: 'standard',
        events: [ev(10, 'shutdownRequested')],
        requirements: [
          { id: 'l40-s1', text: 'Stage 1 ran and ended', expectation: { kind: 'outputSequence', output: 'stage1Lamp', values: [true, false] } },
          { id: 'l40-s2', text: 'Stage 2 ran and ended', expectation: { kind: 'outputSequence', output: 'stage2Lamp', values: [true, false] } },
          { id: 'l40-s3', text: 'Stage 3 ran and ended', expectation: { kind: 'outputSequence', output: 'stage3Lamp', values: [true, false] } },
          { id: 'l40-verified', text: 'Shutdown verified at the end', expectation: { kind: 'outputAtEnd', output: 'shutdownCompleteLamp', value: true } },
          { id: 'l40-line', text: 'Line stopped', expectation: { kind: 'outputAtEnd', output: 'lineRunning', value: false } },
          { id: 'l40-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Emergency stop mid-sequence',
        category: 'edge',
        events: [ev(10, 'shutdownRequested'), ev(55, 'estopPressed')],
        requirements: [
          { id: 'l40-estop', text: 'Emergency stop latched', expectation: { kind: 'outputAtEnd', output: 'estopLamp', value: true } },
          { id: 'l40-noverify', text: 'Shutdown never verified after estop', expectation: { kind: 'neverOutput', output: 'shutdownCompleteLamp', value: true } },
          { id: 'l40-s2stop', text: 'Stage 2 cut short by the estop', expectation: { kind: 'outputSequence', output: 'stage2Lamp', values: [true, false] } },
          { id: 'l40-edge-handles', text: 'No stale stage expiry after estop', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Reset after emergency stop',
        category: 'recovery',
        events: [ev(10, 'shutdownRequested'), ev(55, 'estopPressed'), ev(200, 'resetPressed')],
        requirements: [
          { id: 'l40-rec-line', text: 'Line stopped, then restarted by reset', expectation: { kind: 'outputSequence', output: 'lineRunning', values: [false, true] } },
          { id: 'l40-rec-estop', text: 'Emergency stop cleared', expectation: { kind: 'outputAtEnd', output: 'estopLamp', value: false } },
          { id: 'l40-rec-noverify', text: 'Verification never reported', expectation: { kind: 'neverOutput', output: 'shutdownCompleteLamp', value: true } },
          { id: 'l40-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Stages never overlap',
        category: 'safety',
        events: [ev(10, 'shutdownRequested')],
        requirements: [
          { id: 'l40-safe', text: 'No two stage lamps lit together', expectation: { kind: 'invariant', guard: { kind: 'and', exprs: [notBoth('stage1Lamp', 'stage2Lamp'), notBoth('stage2Lamp', 'stage3Lamp'), notBoth('stage1Lamp', 'stage3Lamp')] } } },
          { id: 'l40-safe-line', text: 'Line stopped by the end', expectation: { kind: 'outputAtEnd', output: 'lineRunning', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];
