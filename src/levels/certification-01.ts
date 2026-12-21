/**
 * Certification 01 — Basic Operations (Levels 1–10).
 *
 * Every requirement below maps to an observable behavior in the job brief
 * (spec §14.3). Contracts check outputs/event-handling over traces only —
 * never the player's graph shape (§10.2) — so any topology that behaves
 * correctly passes.
 */

import type { LevelDef } from './types';
import { ev, starter } from './shared';

const CORE_NODES: LevelDef['allowedNodes'] = ['start', 'state', 'action', 'end'];

export const CERT01_LEVELS: LevelDef[] = [
  {
    id: 1,
    title: 'Light switch controller',
    certification: 1,
    endResult: 'A light turns on while a switch is pressed and turns off when released.',
    steps: ['Detect press', 'Activate light', 'Detect release', 'Deactivate light'],
    description:
      'The momentary switch is only held down for a moment at a time. The light must mirror the physical switch: ON while pressed, OFF once released — and pressing again must light it again.',
    catalogs: {
      events: [
        { name: 'switchPressed', label: 'Switch pressed', description: 'The switch makes contact.' },
        { name: 'switchReleased', label: 'Switch released', description: 'The switch lets go.' },
      ],
      outputs: [{ name: 'light', label: 'Light', initial: false }],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['No Condition nodes yet — one behavior per signal.'],
    acceptance: [
      'Light is ON while the switch is pressed',
      'Light turns OFF when the switch is released',
      'Releasing an unpressed switch changes nothing',
      'Pressing again after release lights the lamp again',
    ],
    passScore: 700,
    parNodes: 4,
    hints: [
      'Think about what the light should do at rest, before anything happens.',
      'You will need a resting state for “switch held” that reacts to both press and release.',
      'While pressed, Light must be ON. On release it must go OFF — even if press arrived twice.',
    ],
    scenarios: [
      {
        name: 'Press the switch',
        category: 'standard',
        events: [ev(1, 'switchPressed')],
        requirements: [
          { id: 'l1-on', text: 'Light turns on when the switch is pressed', expectation: { kind: 'outputAtEnd', output: 'light', value: true } },
        ],
      },
      {
        name: 'Press and release',
        category: 'standard',
        events: [ev(1, 'switchPressed'), ev(3, 'switchReleased')],
        requirements: [
          { id: 'l1-off', text: 'Light turns off when the switch is released', expectation: { kind: 'outputAtEnd', output: 'light', value: false } },
          { id: 'l1-seq', text: 'Light follows the switch: ON, then OFF', expectation: { kind: 'outputSequence', output: 'light', values: [true, false] } },
        ],
      },
      {
        name: 'Release without a press',
        category: 'edge',
        events: [ev(1, 'switchReleased')],
        requirements: [
          { id: 'l1-rel-first', text: 'Releasing first never lights the lamp', expectation: { kind: 'neverOutput', output: 'light', value: true } },
          { id: 'l1-even', text: 'Lamp stays off', expectation: { kind: 'outputAtEnd', output: 'light', value: false } },
        ],
      },
      {
        name: 'Double press',
        category: 'edge',
        events: [ev(1, 'switchPressed'), ev(2, 'switchPressed'), ev(4, 'switchReleased')],
        requirements: [
          { id: 'l1-dbl', text: 'A second press while held does not break release handling', expectation: { kind: 'outputAtEnd', output: 'light', value: false } },
        ],
      },
      {
        name: 'Press again after release',
        category: 'recovery',
        events: [ev(1, 'switchPressed'), ev(2, 'switchReleased'), ev(4, 'switchPressed')],
        requirements: [
          { id: 'l1-again', text: 'Pressing again after release lights the lamp again', expectation: { kind: 'outputAtEnd', output: 'light', value: true } },
          { id: 'l1-cycle', text: 'Full cycle repeats cleanly', expectation: { kind: 'outputSequence', output: 'light', values: [true, false, true] } },
        ],
      },
      {
        name: 'Idle switch',
        category: 'safety',
        events: [],
        requirements: [
          { id: 'l1-idle', text: 'With no input the lamp stays off', expectation: { kind: 'neverOutput', output: 'light', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 2,
    title: 'Automatic door',
    certification: 1,
    endResult: 'A door responds to open and close commands.',
    steps: ['Receive open command', 'Open door', 'Receive close command', 'Close door'],
    description:
      'Building automation sends open/close commands. The door must obey the most recent command and stay where it was put.',
    catalogs: {
      events: [
        { name: 'doorOpenCmd', label: 'Open command' },
        { name: 'doorCloseCmd', label: 'Close command' },
      ],
      outputs: [{ name: 'doorOpen', label: 'Door open', initial: false }],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['The door obeys the most recent command — it never closes on its own.'],
    acceptance: [
      'Open command opens the door',
      'Close command closes it again',
      'The door stays open until commanded otherwise',
      'Closing an already closed door is harmless',
    ],
    passScore: 700,
    parNodes: 4,
    hints: [
      'The door is a latch: it remembers the last command it received.',
      'Two resting positions, one for each command.',
      'From either position, an open command leaves the door showing open and a close command leaves it showing closed.',
    ],
    scenarios: [
      {
        name: 'Open the door',
        category: 'standard',
        events: [ev(1, 'doorOpenCmd')],
        requirements: [
          { id: 'l2-open', text: 'Door opens on the open command', expectation: { kind: 'outputAtEnd', output: 'doorOpen', value: true } },
        ],
      },
      {
        name: 'Open then close',
        category: 'standard',
        events: [ev(1, 'doorOpenCmd'), ev(3, 'doorCloseCmd')],
        requirements: [
          { id: 'l2-close', text: 'Door closes on the close command', expectation: { kind: 'outputAtEnd', output: 'doorOpen', value: false } },
          { id: 'l2-seq', text: 'Door opens, then closes', expectation: { kind: 'outputSequence', output: 'doorOpen', values: [true, false] } },
        ],
      },
      {
        name: 'Close first',
        category: 'edge',
        events: [ev(1, 'doorCloseCmd')],
        requirements: [
          { id: 'l2-first', text: 'Closing a closed door never opens it', expectation: { kind: 'neverOutput', output: 'doorOpen', value: true } },
        ],
      },
      {
        name: 'Repeated open',
        category: 'edge',
        events: [ev(1, 'doorOpenCmd'), ev(2, 'doorOpenCmd')],
        requirements: [
          { id: 'l2-dbl', text: 'A second open command leaves the door open', expectation: { kind: 'outputAtEnd', output: 'doorOpen', value: true } },
        ],
      },
      {
        name: 'Reopen after close',
        category: 'recovery',
        events: [ev(1, 'doorOpenCmd'), ev(2, 'doorCloseCmd'), ev(4, 'doorOpenCmd')],
        requirements: [
          { id: 'l2-reopen', text: 'Door reopens after being closed', expectation: { kind: 'outputAtEnd', output: 'doorOpen', value: true } },
        ],
      },
      {
        name: 'Close without open',
        category: 'safety',
        events: [ev(1, 'doorCloseCmd'), ev(2, 'doorCloseCmd')],
        requirements: [
          { id: 'l2-safe', text: 'Repeated closes never open the door', expectation: { kind: 'neverOutput', output: 'doorOpen', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 3,
    title: 'Basic access latch',
    certification: 1,
    endResult: 'A door unlocks when an access button is activated and remains unlocked until reset.',
    steps: ['Wait for activation', 'Unlock', 'Hold unlocked condition', 'Reset to locked'],
    description:
      'A wall button unlocks a service door. Once unlocked it must stay unlocked — supplies may be carried through for a while — until someone presses reset to lock it again.',
    catalogs: {
      events: [
        { name: 'accessActivated', label: 'Access button' },
        { name: 'resetPressed', label: 'Reset' },
      ],
      outputs: [{ name: 'unlocked', label: 'Unlocked', initial: false }],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['Unlocking latches — only a reset returns the door to locked.'],
    acceptance: [
      'Access button unlocks the door',
      'It stays unlocked until reset (a latch, not momentary)',
      'Reset locks it again',
      'Reset while already locked changes nothing',
    ],
    passScore: 700,
    parNodes: 4,
    hints: [
      'Unlike the light switch, this one *holds* its state.',
      'Releasing anything shouldn’t matter — only activation and reset do.',
      'Activation unlocks the door and holds it unlocked no matter what else arrives; only a reset returns it to locked.',
    ],
    scenarios: [
      {
        name: 'Activate access',
        category: 'standard',
        events: [ev(1, 'accessActivated')],
        requirements: [
          { id: 'l3-unlock', text: 'Door unlocks on activation', expectation: { kind: 'outputAtEnd', output: 'unlocked', value: true } },
        ],
      },
      {
        name: 'Activate then reset',
        category: 'standard',
        events: [ev(1, 'accessActivated'), ev(4, 'resetPressed')],
        requirements: [
          { id: 'l3-reset', text: 'Reset locks the door again', expectation: { kind: 'outputAtEnd', output: 'unlocked', value: false } },
          { id: 'l3-seq', text: 'Unlocks, then re-locks on reset', expectation: { kind: 'outputSequence', output: 'unlocked', values: [true, false] } },
        ],
      },
      {
        name: 'Reset first',
        category: 'edge',
        events: [ev(1, 'resetPressed')],
        requirements: [
          { id: 'l3-first', text: 'Reset alone never unlocks', expectation: { kind: 'neverOutput', output: 'unlocked', value: true } },
        ],
      },
      {
        name: 'Latched open',
        category: 'edge',
        events: [ev(1, 'accessActivated'), ev(9, 'resetPressed'), ev(10, 'resetPressed')],
        requirements: [
          { id: 'l3-latch', text: 'Repeated resets keep it locked', expectation: { kind: 'outputAtEnd', output: 'unlocked', value: false } },
        ],
      },
      {
        name: 'Unlock again after reset',
        category: 'recovery',
        events: [ev(1, 'accessActivated'), ev(2, 'resetPressed'), ev(4, 'accessActivated')],
        requirements: [
          { id: 'l3-again', text: 'Access works again after a reset', expectation: { kind: 'outputAtEnd', output: 'unlocked', value: true } },
        ],
      },
      {
        name: 'No activation, no entry',
        category: 'safety',
        events: [ev(1, 'resetPressed'), ev(3, 'resetPressed')],
        requirements: [
          { id: 'l3-safe', text: 'Without activation the door never unlocks', expectation: { kind: 'neverOutput', output: 'unlocked', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 4,
    title: 'Three-colour traffic signal',
    certification: 1,
    endResult: 'A signal cycles red, green, yellow, then repeats.',
    steps: ['Display red', 'Change to green', 'Change to yellow', 'Return to red'],
    description:
      'The junction controller advances the signal one step each time the cycle timer ticks. Exactly one lamp may be lit at any moment.',
    catalogs: {
      events: [{ name: 'cycleTick', label: 'Cycle tick', description: 'One timing step of the junction clock.' }],
      outputs: [
        { name: 'signalRed', label: 'Red', initial: true },
        { name: 'signalGreen', label: 'Green', initial: false },
        { name: 'signalYellow', label: 'Yellow', initial: false },
      ],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['Exactly one signal must be lit at all times.'],
    acceptance: [
      'Starts on red',
      'Each tick advances red → green → yellow → red',
      'The cycle repeats indefinitely',
      'Never two lamps lit (or none) at once',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'This machine has no beginning or end — it is a ring.',
      'Each tick should move you to the “next colour” state and swap which output is on.',
      'Red state: only Red on. Tick: leave to Green state, turn Red off and Green on. Same pattern all the way around.',
    ],
    scenarios: [
      {
        name: 'Startup',
        category: 'standard',
        events: [],
        requirements: [
          { id: 'l4-start', text: 'Signal starts on red', expectation: { kind: 'outputAtEnd', output: 'signalRed', value: true } },
          { id: 'l4-start2', text: 'Green is off at startup', expectation: { kind: 'neverOutput', output: 'signalGreen', value: true } },
        ],
      },
      {
        name: 'One tick',
        category: 'standard',
        events: [ev(1, 'cycleTick')],
        requirements: [
          { id: 'l4-green', text: 'After one tick the signal is green', expectation: { kind: 'outputAtEnd', output: 'signalGreen', value: true } },
          { id: 'l4-redoff', text: 'Red turns off', expectation: { kind: 'outputAtEnd', output: 'signalRed', value: false } },
        ],
      },
      {
        name: 'Two ticks',
        category: 'edge',
        events: [ev(1, 'cycleTick'), ev(2, 'cycleTick')],
        requirements: [
          { id: 'l4-yellow', text: 'After two ticks the signal is yellow', expectation: { kind: 'outputAtEnd', output: 'signalYellow', value: true } },
        ],
      },
      {
        name: 'Full cycle and beyond',
        category: 'recovery',
        events: [ev(1, 'cycleTick'), ev(2, 'cycleTick'), ev(3, 'cycleTick'), ev(4, 'cycleTick')],
        requirements: [
          { id: 'l4-loop', text: 'After three ticks it is red again, then green', expectation: { kind: 'outputAtEnd', output: 'signalGreen', value: true } },
          { id: 'l4-handles', text: 'Every tick is handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Exactly one lamp',
        category: 'safety',
        events: [ev(1, 'cycleTick'), ev(2, 'cycleTick'), ev(3, 'cycleTick'), ev(4, 'cycleTick'), ev(5, 'cycleTick'), ev(6, 'cycleTick')],
        requirements: [
          { id: 'l4-one', text: 'Exactly one lamp is lit at every moment', expectation: { kind: 'exactlyOneOf', outputs: ['signalRed', 'signalGreen', 'signalYellow'] } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 5,
    title: 'Two-floor elevator',
    certification: 1,
    endResult: 'An elevator travels between two floors and serves a request.',
    steps: ['Receive floor request', 'Travel', 'Open doors', 'Wait for next request'],
    description:
      'A two-floor lift. Requesting the other floor sends the car there and opens the doors on arrival. Requesting the current floor does nothing.',
    catalogs: {
      events: [
        { name: 'requestFloor1', label: 'Request floor 1' },
        { name: 'requestFloor2', label: 'Request floor 2' },
      ],
      outputs: [
        { name: 'atFloor1', label: 'At floor 1', initial: true },
        { name: 'atFloor2', label: 'At floor 2', initial: false },
        { name: 'doorsOpen', label: 'Doors open', initial: true },
      ],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['The car can only be at one floor at a time.'],
    acceptance: [
      'Requesting floor 2 moves the car there and opens the doors',
      'Requesting floor 1 brings it back',
      'Requesting the current floor changes nothing',
      'The car is never reported at both floors',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'Where the car *is* is the state. Arrival is what changes the outputs.',
      'On arrival at a floor: that floor’s “at” lamp on, the other off, doors open.',
      'A request for the other floor travels there and arrives with the door-open output on; requesting the current floor changes nothing.',
    ],
    scenarios: [
      {
        name: 'Go to floor 2',
        category: 'standard',
        events: [ev(1, 'requestFloor2')],
        requirements: [
          { id: 'l5-up', text: 'Car arrives at floor 2', expectation: { kind: 'outputAtEnd', output: 'atFloor2', value: true } },
          { id: 'l5-up2', text: 'Car is no longer at floor 1', expectation: { kind: 'outputAtEnd', output: 'atFloor1', value: false } },
          { id: 'l5-doors', text: 'Doors open on arrival', expectation: { kind: 'outputAtEnd', output: 'doorsOpen', value: true } },
        ],
      },
      {
        name: 'Round trip',
        category: 'standard',
        events: [ev(1, 'requestFloor2'), ev(5, 'requestFloor1')],
        requirements: [
          { id: 'l5-back', text: 'Car returns to floor 1', expectation: { kind: 'outputAtEnd', output: 'atFloor1', value: true } },
          { id: 'l5-seq', text: 'Car goes up, then comes back', expectation: { kind: 'outputSequence', output: 'atFloor2', values: [true, false] } },
        ],
      },
      {
        name: 'Request current floor',
        category: 'edge',
        events: [ev(1, 'requestFloor1')],
        requirements: [
          { id: 'l5-stay', text: 'Requesting floor 1 while there changes nothing', expectation: { kind: 'neverOutput', output: 'atFloor2', value: true } },
        ],
      },
      {
        name: 'Double request',
        category: 'edge',
        events: [ev(1, 'requestFloor2'), ev(2, 'requestFloor2')],
        requirements: [
          { id: 'l5-dbl', text: 'Requesting floor 2 twice still ends at floor 2', expectation: { kind: 'outputAtEnd', output: 'atFloor2', value: true } },
        ],
      },
      {
        name: 'Serve, travel, serve',
        category: 'recovery',
        events: [ev(1, 'requestFloor2'), ev(3, 'requestFloor1'), ev(6, 'requestFloor2')],
        requirements: [
          { id: 'l5-cycle', text: 'Repeated trips keep working', expectation: { kind: 'outputAtEnd', output: 'atFloor2', value: true } },
        ],
      },
      {
        name: 'Never in two places',
        category: 'safety',
        events: [ev(1, 'requestFloor2'), ev(4, 'requestFloor1'), ev(7, 'requestFloor2')],
        requirements: [
          { id: 'l5-one', text: 'Exactly one “at floor” output is on at all times', expectation: { kind: 'exactlyOneOf', outputs: ['atFloor1', 'atFloor2'] } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 6,
    title: 'Washing machine cycle',
    certification: 1,
    endResult: 'A washer moves from idle through washing to completion.',
    steps: ['Start cycle', 'Wash', 'Finish', 'Signal completion', 'Await reset'],
    description:
      'Press start and the drum begins washing. The cycle needs three ticks of wash time before it is done; then it signals completion and waits for reset.',
    catalogs: {
      events: [
        { name: 'startCycle', label: 'Start cycle' },
        { name: 'washTick', label: 'Wash tick', description: 'One unit of wash progress.' },
        { name: 'resetPressed', label: 'Reset' },
      ],
      outputs: [
        { name: 'washing', label: 'Washing', initial: false },
        { name: 'cycleDone', label: 'Cycle done', initial: false },
      ],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['“Cycle done” must not rise before the third wash tick.'],
    acceptance: [
      'Start begins washing',
      'Completion only after three wash ticks',
      'Done signal replaces the washing output',
      'Reset returns everything to idle',
    ],
    passScore: 700,
    parNodes: 7,
    hints: [
      'Ticks are how the machine counts — each tick should move washing to a later stage.',
      'Chain three wash stages: after the third tick you are finished, not washing.',
      'The cycle counts three wash ticks after start; completion is announced on the third tick, and both the done signal and reset clear the outputs.',
    ],
    scenarios: [
      {
        name: 'Start the wash',
        category: 'standard',
        events: [ev(1, 'startCycle')],
        requirements: [
          { id: 'l6-wash', text: 'Washing output rises on start', expectation: { kind: 'outputAtEnd', output: 'washing', value: true } },
          { id: 'l6-notdone', text: 'Not done yet', expectation: { kind: 'outputAtEnd', output: 'cycleDone', value: false } },
        ],
      },
      {
        name: 'Finish the cycle',
        category: 'standard',
        events: [ev(1, 'startCycle'), ev(2, 'washTick'), ev(3, 'washTick'), ev(4, 'washTick')],
        requirements: [
          { id: 'l6-done', text: 'Cycle done after three ticks', expectation: { kind: 'outputAtEnd', output: 'cycleDone', value: true } },
          { id: 'l6-stopwash', text: 'Washing stops when done', expectation: { kind: 'outputAtEnd', output: 'washing', value: false } },
        ],
      },
      {
        name: 'Too early',
        category: 'edge',
        events: [ev(1, 'startCycle'), ev(2, 'washTick'), ev(3, 'washTick')],
        requirements: [
          { id: 'l6-early', text: 'Two ticks are not enough to finish', expectation: { kind: 'neverOutput', output: 'cycleDone', value: true } },
        ],
      },
      {
        name: 'Ticks without start',
        category: 'edge',
        events: [ev(1, 'washTick'), ev(2, 'washTick'), ev(3, 'washTick')],
        requirements: [
          { id: 'l6-idle', text: 'Ticks do nothing while idle', expectation: { kind: 'neverOutput', output: 'cycleDone', value: true } },
          { id: 'l6-idle2', text: 'Washing never starts on its own', expectation: { kind: 'neverOutput', output: 'washing', value: true } },
        ],
      },
      {
        name: 'Reset and run again',
        category: 'recovery',
        events: [ev(1, 'startCycle'), ev(2, 'washTick'), ev(3, 'washTick'), ev(4, 'washTick'), ev(6, 'resetPressed'), ev(8, 'startCycle')],
        requirements: [
          { id: 'l6-rerun', text: 'After reset a new cycle can start', expectation: { kind: 'outputAtEnd', output: 'washing', value: true } },
          { id: 'l6-rerun2', text: 'Done signal cleared by the new cycle', expectation: { kind: 'outputAtEnd', output: 'cycleDone', value: false } },
        ],
      },
      {
        name: 'No phantom completion',
        category: 'safety',
        events: [ev(1, 'washTick'), ev(2, 'startCycle'), ev(3, 'washTick')],
        requirements: [
          { id: 'l6-safe', text: 'Done never rises without three ticks in this cycle', expectation: { kind: 'neverOutput', output: 'cycleDone', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 7,
    title: 'Pedestrian crossing',
    certification: 1,
    endResult: 'A crossing request safely interrupts vehicle flow.',
    steps: ['Wait for request', 'Stop traffic', 'Enable crossing', 'Restore traffic'],
    description:
      'Cars flow freely until a pedestrian presses the button. Then traffic stops, the crossing enables, and normal flow resumes when the pedestrian finishes.',
    catalogs: {
      events: [
        { name: 'crossingRequested', label: 'Pedestrian button' },
        { name: 'crossingComplete', label: 'Crossing finished' },
      ],
      outputs: [
        { name: 'trafficFlow', label: 'Traffic flowing', initial: true },
        { name: 'crossingEnabled', label: 'Crossing enabled', initial: false },
      ],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['Traffic and crossing must never be enabled at the same time.'],
    acceptance: [
      'Traffic flows by default',
      'A request stops traffic and enables the crossing',
      'Finishing the crossing restores traffic',
      'Repeated requests are harmless',
    ],
    passScore: 700,
    parNodes: 4,
    hints: [
      'Two phases of the road: cars go, or people go. Never both.',
      'The request swaps which output is on; completion swaps back.',
      'A crossing request turns vehicle flow off and enables the crossing; completion restores traffic and leaves the crossing off.',
    ],
    scenarios: [
      {
        name: 'Request a crossing',
        category: 'standard',
        events: [ev(1, 'crossingRequested')],
        requirements: [
          { id: 'l7-stop', text: 'Traffic stops on request', expectation: { kind: 'outputAtEnd', output: 'trafficFlow', value: false } },
          { id: 'l7-enable', text: 'Crossing enables on request', expectation: { kind: 'outputAtEnd', output: 'crossingEnabled', value: true } },
        ],
      },
      {
        name: 'Complete the crossing',
        category: 'standard',
        events: [ev(1, 'crossingRequested'), ev(4, 'crossingComplete')],
        requirements: [
          { id: 'l7-restore', text: 'Traffic resumes after crossing', expectation: { kind: 'outputAtEnd', output: 'trafficFlow', value: true } },
          { id: 'l7-disable', text: 'Crossing disables after completion', expectation: { kind: 'outputAtEnd', output: 'crossingEnabled', value: false } },
        ],
      },
      {
        name: 'Complete with no request',
        category: 'edge',
        events: [ev(1, 'crossingComplete')],
        requirements: [
          { id: 'l7-phantom', text: 'A stray completion never enables the crossing', expectation: { kind: 'neverOutput', output: 'crossingEnabled', value: true } },
        ],
      },
      {
        name: 'Impatient pedestrians',
        category: 'edge',
        events: [ev(1, 'crossingRequested'), ev(2, 'crossingRequested')],
        requirements: [
          { id: 'l7-dbl', text: 'Requesting twice keeps the crossing active', expectation: { kind: 'outputAtEnd', output: 'crossingEnabled', value: true } },
        ],
      },
      {
        name: 'Next pedestrian',
        category: 'recovery',
        events: [ev(1, 'crossingRequested'), ev(3, 'crossingComplete'), ev(5, 'crossingRequested')],
        requirements: [
          { id: 'l7-again', text: 'A later request works again', expectation: { kind: 'outputAtEnd', output: 'crossingEnabled', value: true } },
        ],
      },
      {
        name: 'Never both at once',
        category: 'safety',
        events: [ev(1, 'crossingRequested'), ev(3, 'crossingComplete'), ev(5, 'crossingRequested'), ev(7, 'crossingComplete')],
        requirements: [
          {
            id: 'l7-safe',
            text: 'Traffic and crossing are never both ON',
            expectation: {
              kind: 'invariant',
              guard: { kind: 'not', expr: { kind: 'and', exprs: [
                { kind: 'cmp', target: 'output', name: 'trafficFlow', op: '==', value: true },
                { kind: 'cmp', target: 'output', name: 'crossingEnabled', op: '==', value: true },
              ] } },
            },
          },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 8,
    title: 'Payment vending machine',
    certification: 1,
    endResult: 'A vending machine dispenses an item after payment.',
    steps: ['Wait for payment', 'Accept payment', 'Dispense item', 'Return to idle'],
    description:
      'Insert payment and the mechanism dispenses. Only after the dispense mechanism reports finished does the machine return to idle, ready for the next customer.',
    catalogs: {
      events: [
        { name: 'paymentReceived', label: 'Payment received' },
        { name: 'dispenseComplete', label: 'Dispense finished' },
      ],
      outputs: [
        { name: 'dispensing', label: 'Dispensing', initial: false },
        { name: 'itemDispensed', label: 'Item dispensed', initial: false },
      ],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['The machine only returns to idle after the dispense mechanism reports completion.'],
    acceptance: [
      'Payment starts dispensing',
      'Dispense completion stops the mechanism and signals the item',
      'No payment, no dispensing — ever',
      'The machine can sell again after a sale',
    ],
    passScore: 700,
    parNodes: 4,
    hints: [
      'Two events drive this machine: payment in, dispense finished.',
      'After payment the machine dispenses; when dispensing finishes, the item signal lights and the mechanism returns to rest.',
      'Item dispensed should only rise when the mechanism completes, never on payment alone.',
    ],
    scenarios: [
      {
        name: 'Pay for an item',
        category: 'standard',
        events: [ev(1, 'paymentReceived')],
        requirements: [
          { id: 'l8-pay', text: 'Dispensing starts on payment', expectation: { kind: 'outputAtEnd', output: 'dispensing', value: true } },
        ],
      },
      {
        name: 'Complete a sale',
        category: 'standard',
        events: [ev(1, 'paymentReceived'), ev(3, 'dispenseComplete')],
        requirements: [
          { id: 'l8-item', text: 'Item is signalled dispensed', expectation: { kind: 'outputAtEnd', output: 'itemDispensed', value: true } },
          { id: 'l8-stop', text: 'Mechanism stops after dispensing', expectation: { kind: 'outputAtEnd', output: 'dispensing', value: false } },
        ],
      },
      {
        name: 'Free item attempt',
        category: 'edge',
        events: [ev(1, 'dispenseComplete')],
        requirements: [
          { id: 'l8-free', text: 'Completion without payment dispenses nothing', expectation: { kind: 'neverOutput', output: 'itemDispensed', value: true } },
          { id: 'l8-free2', text: 'Mechanism never runs', expectation: { kind: 'neverOutput', output: 'dispensing', value: true } },
        ],
      },
      {
        name: 'Double payment',
        category: 'edge',
        events: [ev(1, 'paymentReceived'), ev(2, 'paymentReceived'), ev(4, 'dispenseComplete')],
        requirements: [
          { id: 'l8-dbl', text: 'Extra payment mid-dispense still completes the sale', expectation: { kind: 'outputAtEnd', output: 'itemDispensed', value: true } },
        ],
      },
      {
        name: 'Second customer',
        category: 'recovery',
        events: [ev(1, 'paymentReceived'), ev(2, 'dispenseComplete'), ev(4, 'paymentReceived'), ev(5, 'dispenseComplete')],
        requirements: [
          { id: 'l8-again', text: 'Machine sells again after the first sale', expectation: { kind: 'outputAtEnd', output: 'itemDispensed', value: true } },
          { id: 'l8-again2', text: 'Mechanism idle at the end', expectation: { kind: 'outputAtEnd', output: 'dispensing', value: false } },
        ],
      },
      {
        name: 'No pay, no dispense',
        category: 'safety',
        events: [ev(1, 'dispenseComplete'), ev(2, 'dispenseComplete')],
        requirements: [
          { id: 'l8-safe', text: 'Without payment nothing is ever dispensed', expectation: { kind: 'neverOutput', output: 'itemDispensed', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 9,
    title: 'Parking entry gate',
    certification: 1,
    endResult: 'A gate opens for a valid entry and closes after the vehicle passes.',
    steps: ['Detect vehicle', 'Validate ticket', 'Open gate', 'Detect departure', 'Close gate'],
    description:
      'A barrier at a car park entrance. The sequence matters: vehicle first, then ticket validation, only then does the gate rise. Once the vehicle passes, the gate closes again.',
    catalogs: {
      events: [
        { name: 'vehicleArrived', label: 'Vehicle arrived' },
        { name: 'ticketValidated', label: 'Ticket validated' },
        { name: 'vehiclePassed', label: 'Vehicle passed' },
      ],
      outputs: [{ name: 'gateOpen', label: 'Gate open', initial: false }],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['The gate may only open after arrival followed by validation, in that order.'],
    acceptance: [
      'Arrival + validation opens the gate',
      'Vehicle passing closes it again',
      'Validation out of sequence never opens the gate',
      'The gate works for the next vehicle',
    ],
    passScore: 700,
    parNodes: 5,
    hints: [
      'This is a sequence: each event earns the right to the next stage.',
      'Arrival alone must not open the gate — validation is what opens it, and only from the arrived stage.',
      'An arriving vehicle is validated to raise the gate; once it has passed, the gate falls and the machine is ready again.',
    ],
    scenarios: [
      {
        name: 'Valid entry',
        category: 'standard',
        events: [ev(1, 'vehicleArrived'), ev(2, 'ticketValidated')],
        requirements: [
          { id: 'l9-open', text: 'Gate opens after arrival and validation', expectation: { kind: 'outputAtEnd', output: 'gateOpen', value: true } },
        ],
      },
      {
        name: 'Vehicle passes',
        category: 'standard',
        events: [ev(1, 'vehicleArrived'), ev(2, 'ticketValidated'), ev(4, 'vehiclePassed')],
        requirements: [
          { id: 'l9-close', text: 'Gate closes after the vehicle passes', expectation: { kind: 'outputAtEnd', output: 'gateOpen', value: false } },
          { id: 'l9-seq', text: 'Gate opens, then closes', expectation: { kind: 'outputSequence', output: 'gateOpen', values: [true, false] } },
        ],
      },
      {
        name: 'Skipping validation',
        category: 'edge',
        events: [ev(1, 'vehicleArrived'), ev(2, 'vehiclePassed')],
        requirements: [
          { id: 'l9-skip', text: 'Departure without validation never opens the gate', expectation: { kind: 'neverOutput', output: 'gateOpen', value: true } },
        ],
      },
      {
        name: 'Validation without a vehicle',
        category: 'edge',
        events: [ev(1, 'ticketValidated')],
        requirements: [
          { id: 'l9-phantom', text: 'Validation alone (out of sequence) does not open the gate', expectation: { kind: 'neverOutput', output: 'gateOpen', value: true } },
        ],
      },
      {
        name: 'Next vehicle',
        category: 'recovery',
        events: [
          ev(1, 'vehicleArrived'), ev(2, 'ticketValidated'), ev(3, 'vehiclePassed'),
          ev(5, 'vehicleArrived'), ev(6, 'ticketValidated'),
        ],
        requirements: [
          { id: 'l9-next', text: 'Gate serves the next vehicle correctly', expectation: { kind: 'outputAtEnd', output: 'gateOpen', value: true } },
        ],
      },
      {
        name: 'No free passage',
        category: 'safety',
        events: [ev(1, 'vehiclePassed'), ev(2, 'ticketValidated'), ev(3, 'vehiclePassed')],
        requirements: [
          { id: 'l9-safe', text: 'Out-of-order signals never open the gate', expectation: { kind: 'neverOutput', output: 'gateOpen', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 10,
    title: 'Conveyor start/stop',
    certification: 1,
    endResult: 'A conveyor runs on command and stops on request.',
    steps: ['Wait for start', 'Activate conveyor', 'Stop on request', 'Return to idle'],
    description:
      'The line operator presses start to run the belt and stop to halt it. The belt keeps running between commands and ignores stops while already stopped.',
    catalogs: {
      events: [
        { name: 'startPressed', label: 'Start pressed' },
        { name: 'stopPressed', label: 'Stop pressed' },
      ],
      outputs: [{ name: 'conveyorRunning', label: 'Conveyor running', initial: false }],
      variables: [],
    },
    allowedNodes: CORE_NODES,
    constraints: ['The belt keeps its last commanded state until the opposite command arrives.'],
    acceptance: [
      'Start runs the conveyor',
      'Stop halts it',
      'Stop while stopped is harmless',
      'It can be started again after stopping',
    ],
    passScore: 700,
    parNodes: 4,
    hints: [
      'Like the door latch: the belt remembers the last command.',
      'Running and Stopped are the two resting positions.',
      'Start turns the conveyor on and stop turns it off, and each command must work whether the belt is currently running or stopped.',
    ],
    scenarios: [
      {
        name: 'Start the belt',
        category: 'standard',
        events: [ev(1, 'startPressed')],
        requirements: [
          { id: 'l10-run', text: 'Conveyor runs on start', expectation: { kind: 'outputAtEnd', output: 'conveyorRunning', value: true } },
        ],
      },
      {
        name: 'Start then stop',
        category: 'standard',
        events: [ev(1, 'startPressed'), ev(4, 'stopPressed')],
        requirements: [
          { id: 'l10-stop', text: 'Conveyor stops on stop', expectation: { kind: 'outputAtEnd', output: 'conveyorRunning', value: false } },
        ],
      },
      {
        name: 'Stop first',
        category: 'edge',
        events: [ev(1, 'stopPressed')],
        requirements: [
          { id: 'l10-first', text: 'Stopping a stopped conveyor never starts it', expectation: { kind: 'neverOutput', output: 'conveyorRunning', value: true } },
        ],
      },
      {
        name: 'Double start',
        category: 'edge',
        events: [ev(1, 'startPressed'), ev(2, 'startPressed')],
        requirements: [
          { id: 'l10-dbl', text: 'A second start keeps it running', expectation: { kind: 'outputAtEnd', output: 'conveyorRunning', value: true } },
        ],
      },
      {
        name: 'Restart after stop',
        category: 'recovery',
        events: [ev(1, 'startPressed'), ev(3, 'stopPressed'), ev(5, 'startPressed')],
        requirements: [
          { id: 'l10-again', text: 'Conveyor restarts after a stop', expectation: { kind: 'outputAtEnd', output: 'conveyorRunning', value: true } },
        ],
      },
      {
        name: 'Never runs uncommanded',
        category: 'safety',
        events: [ev(1, 'stopPressed'), ev(2, 'stopPressed')],
        requirements: [
          { id: 'l10-safe', text: 'Without a start command the belt never runs', expectation: { kind: 'neverOutput', output: 'conveyorRunning', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];

export const SANDBOX_CATALOGS = {
  events: [
    { name: 'buttonPressed', label: 'Button pressed' },
    { name: 'buttonReleased', label: 'Button released' },
    { name: 'sensorTriggered', label: 'Sensor triggered' },
    { name: 'messageReceived', label: 'Message received', payloadFields: [{ name: 'code', label: 'Code', type: 'number' as const }] },
    { name: 'timerExpired', label: 'Timer expired', payloadFields: [{ name: 'timer', label: 'Timer', type: 'enum' as const, values: ['t1', 't2'] }] },
    { name: 'resetPressed', label: 'Reset' },
  ],
  outputs: [
    { name: 'outputA', label: 'Output A', initial: false },
    { name: 'outputB', label: 'Output B', initial: false },
    { name: 'outputC', label: 'Output C', initial: false },
  ],
  variables: [
    { name: 'counter', label: 'Counter', type: 'number' as const, initial: 0, min: 0, max: 99 },
    { name: 'enabled', label: 'Enabled', type: 'boolean' as const, initial: false },
  ],
};
