/**
 * Certification 03 — Industrial Automation (Levels 21–30).
 *
 * Focus (spec §13): sensors, actuators, sequencing, interlocks.
 * Each job is a production cycle: the machine steps actuators through a
 * sequence as the plant acknowledges each stage, with mid-sequence quality
 * gates (pass → continue, fail → reject / recirculate / rework loops) and
 * precondition interlocks that must hold before an actuator may engage.
 *
 * Contracts remain purely behavioral (§10.2): outputs over traces, never
 * graph shape — e.g. a recirculation that re-enters at Filtering or at
 * Treating is equally acceptable if the observable cycle completes.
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

export const CERT03_LEVELS: LevelDef[] = [
  {
    id: 21,
    title: 'Bottle filling line',
    certification: 3,
    endResult: 'Bottles are positioned, filled, checked, and released.',
    steps: ['Detect bottle', 'Position', 'Fill', 'Verify level', 'Release bottle'],
    description:
      'A rotary filler: a bottle arrives, is positioned under the nozzle, filled, and its level is checked. Good bottles are released to the packer; defective fills are diverted to the reject chute. Either way the bottle then leaves and the line resets.',
    catalogs: {
      events: [
        { name: 'bottleDetected', label: 'Bottle detected' },
        { name: 'bottlePositioned', label: 'Bottle positioned' },
        { name: 'fillComplete', label: 'Fill complete' },
        { name: 'levelPassed', label: 'Level passed' },
        { name: 'levelFailed', label: 'Level failed' },
        { name: 'bottleReleased', label: 'Bottle released' },
      ],
      outputs: [
        { name: 'positionerActive', label: 'Positioner', initial: false },
        { name: 'fillerActive', label: 'Filler', initial: false },
        { name: 'releaseActive', label: 'Release', initial: false },
        { name: 'rejectActive', label: 'Reject chute', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Only one actuator stage runs at a time.',
      'A bottle may only be released after passing level verification; failed fills go to the reject chute instead.',
    ],
    acceptance: [
      'Detected bottle is positioned, then filled',
      'Good fill is released to the packer',
      'Bad fill is diverted to the reject chute, never released',
      'Line returns to idle after each bottle',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'This is a relay race: each stage hands over on its own acknowledgement event.',
      'Make each resting state switch exactly one actuator on and the previous one off.',
      'Bottles are positioned, filled, then verified; a pass releases them and a fail rejects them, and either outcome returns to idle once the bottle is gone.',
    ],
    scenarios: [
      {
        name: 'Good bottle',
        category: 'standard',
        events: [
          ev(1, 'bottleDetected'), ev(2, 'bottlePositioned'), ev(4, 'fillComplete'),
          ev(5, 'levelPassed'), ev(6, 'bottleReleased'),
        ],
        requirements: [
          { id: 'l21-fill', text: 'Filler ran during the cycle', expectation: { kind: 'outputSequence', output: 'fillerActive', values: [true, false] } },
          { id: 'l21-release', text: 'Good bottle was released', expectation: { kind: 'outputSequence', output: 'releaseActive', values: [true, false] } },
          { id: 'l21-idle', text: 'Line back to idle at the end', expectation: { kind: 'outputAtEnd', output: 'fillerActive', value: false } },
        ],
      },
      {
        name: 'Mid-fill',
        category: 'standard',
        events: [ev(1, 'bottleDetected'), ev(2, 'bottlePositioned')],
        requirements: [
          { id: 'l21-mid', text: 'Filler is active after positioning', expectation: { kind: 'outputAtEnd', output: 'fillerActive', value: true } },
          { id: 'l21-mid2', text: 'Positioner handed over to the filler', expectation: { kind: 'outputAtEnd', output: 'positionerActive', value: false } },
        ],
      },
      {
        name: 'Bad fill level',
        category: 'edge',
        events: [
          ev(1, 'bottleDetected'), ev(2, 'bottlePositioned'), ev(4, 'fillComplete'),
          ev(5, 'levelFailed'), ev(6, 'bottleReleased'),
        ],
        requirements: [
          { id: 'l21-reject', text: 'Bad fill diverted to the reject chute', expectation: { kind: 'outputSequence', output: 'rejectActive', values: [true, false] } },
          { id: 'l21-norelease', text: 'Bad bottle is never released to the packer', expectation: { kind: 'neverOutput', output: 'releaseActive', value: true } },
        ],
      },
      {
        name: 'Fill signal out of order',
        category: 'edge',
        events: [ev(1, 'fillComplete'), ev(2, 'bottlePositioned')],
        requirements: [
          { id: 'l21-order', text: 'Filler never runs without a positioned bottle', expectation: { kind: 'neverOutput', output: 'fillerActive', value: true } },
        ],
      },
      {
        name: 'Next bottle',
        category: 'recovery',
        events: [
          ev(1, 'bottleDetected'), ev(2, 'bottlePositioned'), ev(3, 'fillComplete'),
          ev(4, 'levelPassed'), ev(5, 'bottleReleased'),
          ev(7, 'bottleDetected'), ev(8, 'bottlePositioned'), ev(10, 'fillComplete'),
          ev(11, 'levelPassed'), ev(12, 'bottleReleased'),
        ],
        requirements: [
          { id: 'l21-twice', text: 'Line fills a second bottle cleanly', expectation: { kind: 'outputSequence', output: 'fillerActive', values: [true, false, true, false] } },
        ],
      },
      {
        name: 'No release without verification',
        category: 'safety',
        events: [ev(1, 'bottleDetected'), ev(2, 'bottlePositioned'), ev(3, 'levelFailed')],
        requirements: [
          { id: 'l21-safe', text: 'Release never activates without a passed check', expectation: { kind: 'neverOutput', output: 'releaseActive', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 22,
    title: 'Pick-and-place arm',
    certification: 3,
    endResult: 'A robot grips an object and moves it to a destination.',
    steps: ['Detect object', 'Grip', 'Verify grip', 'Move', 'Release'],
    description:
      'A robot arm picks parts from a conveyor. It closes its gripper, verifies the grip actually took hold, then carries the part to the destination and releases it. A failed grip verification must abort the move — the arm stays put.',
    catalogs: {
      events: [
        { name: 'objectDetected', label: 'Object detected' },
        { name: 'gripped', label: 'Grip closed' },
        { name: 'gripOk', label: 'Grip verified' },
        { name: 'gripFailed', label: 'Grip failed' },
        { name: 'placed', label: 'Object placed' },
      ],
      outputs: [
        { name: 'gripperClosed', label: 'Gripper closed', initial: false },
        { name: 'armMoving', label: 'Arm moving', initial: false },
        { name: 'objectPlaced', label: 'Object placed', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'The arm may only move after a verified grip.',
      'A failed grip verification opens the gripper and aborts — no move, no placement.',
    ],
    acceptance: [
      'Detected object is gripped and verified',
      'Verified grip → arm moves and places the object',
      'Failed grip → gripper opens, arm never moves',
      'Ready for the next object after placing',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'The verification step is a fork: OK moves, failed aborts.',
      'Home resting state must clear all three outputs after a placement completes.',
      'After detection the part is gripped and checked; a good grip moves it to its destination and reports placed, while a failed grip backs out with the gripper open.',
    ],
    scenarios: [
      {
        name: 'Successful pick and place',
        category: 'standard',
        events: [ev(1, 'objectDetected'), ev(2, 'gripped'), ev(3, 'gripOk'), ev(5, 'placed')],
        requirements: [
          { id: 'l22-place', text: 'Object is placed', expectation: { kind: 'outputAtEnd', output: 'objectPlaced', value: true } },
          { id: 'l22-move', text: 'Arm moved exactly once', expectation: { kind: 'outputSequence', output: 'armMoving', values: [true, false] } },
          { id: 'l22-open', text: 'Gripper opened after placing', expectation: { kind: 'outputAtEnd', output: 'gripperClosed', value: false } },
        ],
      },
      {
        name: 'Grip in progress',
        category: 'standard',
        events: [ev(1, 'objectDetected')],
        requirements: [
          { id: 'l22-grip', text: 'Gripper closes on detection', expectation: { kind: 'outputAtEnd', output: 'gripperClosed', value: true } },
          { id: 'l22-still', text: 'Arm does not move yet', expectation: { kind: 'outputAtEnd', output: 'armMoving', value: false } },
        ],
      },
      {
        name: 'Grip slips',
        category: 'edge',
        events: [ev(1, 'objectDetected'), ev(2, 'gripped'), ev(3, 'gripFailed')],
        requirements: [
          { id: 'l22-slip', text: 'Failed grip opens the gripper', expectation: { kind: 'outputSequence', output: 'gripperClosed', values: [true, false] } },
          { id: 'l22-nomove', text: 'Arm never moves after a failed grip', expectation: { kind: 'neverOutput', output: 'armMoving', value: true } },
          { id: 'l22-noplace', text: 'Nothing is placed', expectation: { kind: 'neverOutput', output: 'objectPlaced', value: true } },
        ],
      },
      {
        name: 'Impossible signals',
        category: 'edge',
        events: [ev(1, 'gripped'), ev(2, 'placed')],
        requirements: [
          { id: 'l22-order', text: 'Placement acks without a pick do nothing', expectation: { kind: 'neverOutput', output: 'objectPlaced', value: true } },
        ],
      },
      {
        name: 'Second object',
        category: 'recovery',
        events: [
          ev(1, 'objectDetected'), ev(2, 'gripped'), ev(3, 'gripOk'), ev(4, 'placed'),
          ev(6, 'objectDetected'), ev(7, 'gripped'), ev(8, 'gripOk'), ev(9, 'placed'),
        ],
        requirements: [
          { id: 'l22-twice', text: 'Arm places a second object', expectation: { kind: 'outputAtEnd', output: 'objectPlaced', value: true } },
          { id: 'l22-twice2', text: 'Arm moved for both objects', expectation: { kind: 'outputSequence', output: 'armMoving', values: [true, false, true, false] } },
        ],
      },
      {
        name: 'Never moves unverified',
        category: 'safety',
        events: [ev(1, 'objectDetected'), ev(2, 'gripFailed')],
        requirements: [
          { id: 'l22-safe', text: 'Arm never moves without a verified grip', expectation: { kind: 'neverOutput', output: 'armMoving', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 23,
    title: 'Automatic car wash',
    certification: 3,
    endResult: 'A vehicle passes through a controlled wash sequence.',
    steps: ['Detect vehicle', 'Position', 'Wash', 'Rinse', 'Dry', 'Release'],
    description:
      'Cars roll in one at a time. The conveyor positions the car, then washers, rinsers and dryers run strictly in that order before the exit gate opens.',
    catalogs: {
      events: [
        { name: 'vehicleDetected', label: 'Vehicle detected' },
        { name: 'vehiclePositioned', label: 'Vehicle positioned' },
        { name: 'washComplete', label: 'Wash complete' },
        { name: 'rinseComplete', label: 'Rinse complete' },
        { name: 'dryComplete', label: 'Dry complete' },
        { name: 'vehicleReleased', label: 'Vehicle released' },
      ],
      outputs: [
        { name: 'conveyorActive', label: 'Conveyor', initial: false },
        { name: 'washerRunning', label: 'Washer', initial: false },
        { name: 'rinserRunning', label: 'Rinser', initial: false },
        { name: 'dryerRunning', label: 'Dryer', initial: false },
        { name: 'exitOpen', label: 'Exit open', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['Stages run strictly wash → rinse → dry, one at a time. The exit opens only after drying.'],
    acceptance: [
      'Car is positioned, then washed, rinsed, dried in order',
      'Only one stage active at a time',
      'Exit opens after drying and closes on release',
      'Next car can enter after release',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'A straight chain of acknowledgements — each stage waits for its own “complete” event.',
      'Switch each stage off as the next one switches on.',
      'Six resting states including Idle and Released; vehicleReleased closes the exit and returns to Idle.',
    ],
    scenarios: [
      {
        name: 'Full wash',
        category: 'standard',
        events: [
          ev(1, 'vehicleDetected'), ev(2, 'vehiclePositioned'), ev(4, 'washComplete'),
          ev(6, 'rinseComplete'), ev(8, 'dryComplete'), ev(9, 'vehicleReleased'),
        ],
        requirements: [
          { id: 'l23-wash', text: 'Washer ran and stopped', expectation: { kind: 'outputSequence', output: 'washerRunning', values: [true, false] } },
          { id: 'l23-exit', text: 'Exit opened then closed', expectation: { kind: 'outputSequence', output: 'exitOpen', values: [true, false] } },
          { id: 'l23-dry', text: 'Dryer ran', expectation: { kind: 'outputSequence', output: 'dryerRunning', values: [true, false] } },
        ],
      },
      {
        name: 'During the wash',
        category: 'standard',
        events: [ev(1, 'vehicleDetected'), ev(2, 'vehiclePositioned')],
        requirements: [
          { id: 'l23-mid', text: 'Washer runs after positioning', expectation: { kind: 'outputAtEnd', output: 'washerRunning', value: true } },
          { id: 'l23-mid2', text: 'Dryer not yet', expectation: { kind: 'outputAtEnd', output: 'dryerRunning', value: false } },
        ],
      },
      {
        name: 'Premature rinse signal',
        category: 'edge',
        events: [ev(1, 'vehicleDetected'), ev(2, 'vehiclePositioned'), ev(3, 'rinseComplete')],
        requirements: [
          { id: 'l23-skip', text: 'Dryer never starts out of sequence', expectation: { kind: 'neverOutput', output: 'dryerRunning', value: true } },
          { id: 'l23-skip2', text: 'Still washing', expectation: { kind: 'outputAtEnd', output: 'washerRunning', value: true } },
        ],
      },
      {
        name: 'Second car',
        category: 'recovery',
        events: [
          ev(1, 'vehicleDetected'), ev(2, 'vehiclePositioned'), ev(3, 'washComplete'),
          ev(4, 'rinseComplete'), ev(5, 'dryComplete'), ev(6, 'vehicleReleased'),
          ev(8, 'vehicleDetected'), ev(9, 'vehiclePositioned'), ev(10, 'washComplete'),
          ev(11, 'rinseComplete'), ev(12, 'dryComplete'), ev(13, 'vehicleReleased'),
        ],
        requirements: [
          { id: 'l23-twice', text: 'Second car gets a full wash', expectation: { kind: 'outputSequence', output: 'washerRunning', values: [true, false, true, false] } },
        ],
      },
      {
        name: 'No phantom wash',
        category: 'safety',
        events: [ev(1, 'washComplete')],
        requirements: [
          { id: 'l23-safe', text: 'Washer never runs without a car', expectation: { kind: 'neverOutput', output: 'washerRunning', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 24,
    title: 'Packaging machine',
    certification: 3,
    endResult: 'Products are packaged, sealed, inspected, and ejected.',
    steps: ['Receive product', 'Load packaging', 'Seal', 'Inspect', 'Eject'],
    description:
      'Each product is loaded into its packaging, sealed, then inspected. Passed packages are ejected to the good chute; failed ones to the reject chute. The machine then waits for the next product.',
    catalogs: {
      events: [
        { name: 'productReceived', label: 'Product received' },
        { name: 'packagingLoaded', label: 'Packaging loaded' },
        { name: 'sealComplete', label: 'Seal complete' },
        { name: 'inspectionPassed', label: 'Inspection passed' },
        { name: 'inspectionFailed', label: 'Inspection failed' },
        { name: 'ejected', label: 'Ejected' },
      ],
      outputs: [
        { name: 'packerActive', label: 'Packer', initial: false },
        { name: 'sealerActive', label: 'Sealer', initial: false },
        { name: 'ejectActive', label: 'Ejector', initial: false },
        { name: 'goodPackage', label: 'Good package', initial: false },
        { name: 'rejectedPackage', label: 'Rejected package', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Sealing may only start after packaging is loaded.',
      'Good and rejected signals are mutually exclusive; ejector runs for either outcome, then clears.',
    ],
    acceptance: [
      'Product is loaded, sealed, inspected, then ejected',
      'Passed inspection ejects to the good chute',
      'Failed inspection ejects to the reject chute',
      'Machine resets for the next product',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'Three processing stages in a row, then a fork at inspection.',
      'Both eject branches converge on the same reset event.',
      'Inspection separates good items from rejects; once ejected, the machine returns to idle with all outputs cleared.',
    ],
    scenarios: [
      {
        name: 'Good package',
        category: 'standard',
        events: [
          ev(1, 'productReceived'), ev(2, 'packagingLoaded'), ev(4, 'sealComplete'),
          ev(5, 'inspectionPassed'), ev(6, 'ejected'),
        ],
        requirements: [
          { id: 'l24-good', text: 'Passed package signalled good', expectation: { kind: 'outputSequence', output: 'goodPackage', values: [true, false] } },
          { id: 'l24-seal', text: 'Sealer ran', expectation: { kind: 'outputSequence', output: 'sealerActive', values: [true, false] } },
          { id: 'l24-idle', text: 'Machine idle at the end', expectation: { kind: 'outputAtEnd', output: 'ejectActive', value: false } },
        ],
      },
      {
        name: 'During sealing',
        category: 'standard',
        events: [ev(1, 'productReceived'), ev(2, 'packagingLoaded')],
        requirements: [
          { id: 'l24-mid', text: 'Sealer active after loading', expectation: { kind: 'outputAtEnd', output: 'sealerActive', value: true } },
          { id: 'l24-mid2', text: 'Packer handed over', expectation: { kind: 'outputAtEnd', output: 'packerActive', value: false } },
        ],
      },
      {
        name: 'Failed inspection',
        category: 'edge',
        events: [
          ev(1, 'productReceived'), ev(2, 'packagingLoaded'), ev(3, 'sealComplete'),
          ev(4, 'inspectionFailed'), ev(5, 'ejected'),
        ],
        requirements: [
          { id: 'l24-bad', text: 'Failed package signalled rejected', expectation: { kind: 'outputSequence', output: 'rejectedPackage', values: [true, false] } },
          { id: 'l24-nogood', text: 'Failed package never signalled good', expectation: { kind: 'neverOutput', output: 'goodPackage', value: true } },
        ],
      },
      {
        name: 'Seal signal first',
        category: 'edge',
        events: [ev(1, 'sealComplete'), ev(2, 'productReceived')],
        requirements: [
          { id: 'l24-order', text: 'Sealer never runs before loading', expectation: { kind: 'neverOutput', output: 'sealerActive', value: true } },
        ],
      },
      {
        name: 'Reject, then good',
        category: 'recovery',
        events: [
          ev(1, 'productReceived'), ev(2, 'packagingLoaded'), ev(3, 'sealComplete'),
          ev(4, 'inspectionFailed'), ev(5, 'ejected'),
          ev(7, 'productReceived'), ev(8, 'packagingLoaded'), ev(9, 'sealComplete'),
          ev(10, 'inspectionPassed'), ev(11, 'ejected'),
        ],
        requirements: [
          { id: 'l24-rec', text: 'Good package after a rejection', expectation: { kind: 'outputSequence', output: 'goodPackage', values: [true, false] } },
          { id: 'l24-rec2', text: 'Rejected signalled earlier in the run', expectation: { kind: 'outputSequence', output: 'rejectedPackage', values: [true, false] } },
        ],
      },
      {
        name: 'No ghost products',
        category: 'safety',
        events: [ev(1, 'inspectionPassed')],
        requirements: [
          { id: 'l24-safe', text: 'Ejector never runs without a product', expectation: { kind: 'neverOutput', output: 'ejectActive', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 25,
    title: 'Defective product sorter',
    certification: 3,
    endResult: 'Inspection results determine the product route.',
    steps: ['Inspect product', 'Classify', 'Route defective items', 'Route approved items'],
    description:
      'Items ride the conveyor past an inspection camera. The result flag decides the diverter: defective items go to the reject chute, approved items continue on the good chute.',
    catalogs: {
      events: [
        { name: 'itemArrived', label: 'Item arrived' },
        {
          name: 'inspectionResult',
          label: 'Inspection result',
          payloadFields: [{ name: 'defective', label: 'Defective', type: 'boolean' }],
        },
      ],
      outputs: [
        { name: 'conveyorRunning', label: 'Conveyor', initial: false },
        { name: 'approvedChute', label: 'Approved chute', initial: false },
        { name: 'defectiveChute', label: 'Defective chute', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: ['The chutes are mutually exclusive. Conveyor stops while an item is being diverted.'],
    acceptance: [
      'Approved items take the approved chute',
      'Defective items take the defective chute',
      'Routing follows each item in the stream',
      'Never both chutes at once',
    ],
    passScore: 700,
    parNodes: 6,
    hints: [
      'Each item is conveyed and then sent down one of two divert paths; every item returns to the same starting point for the next one.',
      'The decision reads the defective flag in the inspection payload.',
      'Defective items go to the defective chute and good ones to the approved chute; whichever chute is used, the other chute and the conveyor are off.',
    ],
    scenarios: [
      {
        name: 'Approved item',
        category: 'standard',
        events: [ev(1, 'itemArrived'), ev(2, 'inspectionResult', { defective: false })],
        requirements: [
          { id: 'l25-good', text: 'Approved item takes the good chute', expectation: { kind: 'outputAtEnd', output: 'approvedChute', value: true } },
          { id: 'l25-good2', text: 'Conveyor stopped for diversion', expectation: { kind: 'outputAtEnd', output: 'conveyorRunning', value: false } },
        ],
      },
      {
        name: 'Defective item',
        category: 'standard',
        events: [ev(1, 'itemArrived'), ev(2, 'inspectionResult', { defective: true })],
        requirements: [
          { id: 'l25-bad', text: 'Defective item takes the reject chute', expectation: { kind: 'outputAtEnd', output: 'defectiveChute', value: true } },
          { id: 'l25-bad2', text: 'Defective item never approved', expectation: { kind: 'neverOutput', output: 'approvedChute', value: true } },
        ],
      },
      {
        name: 'Mixed stream',
        category: 'recovery',
        events: [
          ev(1, 'itemArrived'), ev(2, 'inspectionResult', { defective: false }),
          ev(4, 'itemArrived'), ev(5, 'inspectionResult', { defective: true }),
          ev(7, 'itemArrived'), ev(8, 'inspectionResult', { defective: false }),
        ],
        requirements: [
          { id: 'l25-stream', text: 'Last item routed approved', expectation: { kind: 'outputAtEnd', output: 'approvedChute', value: true } },
          { id: 'l25-stream2', text: 'Defective chute cleared by the last item', expectation: { kind: 'outputAtEnd', output: 'defectiveChute', value: false } },
        ],
      },
      {
        name: 'Result without item',
        category: 'edge',
        events: [ev(1, 'inspectionResult', { defective: true })],
        requirements: [
          { id: 'l25-order', text: 'Inspection result alone diverts nothing', expectation: { kind: 'neverOutput', output: 'defectiveChute', value: true } },
        ],
      },
      {
        name: 'Chutes never clash',
        category: 'safety',
        events: [
          ev(1, 'itemArrived'), ev(2, 'inspectionResult', { defective: true }),
          ev(4, 'itemArrived'), ev(5, 'inspectionResult', { defective: false }),
        ],
        requirements: [
          { id: 'l25-safe', text: 'Approved and defective chutes never both active', expectation: { kind: 'invariant', guard: notBoth('approvedChute', 'defectiveChute') } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 26,
    title: 'Water treatment sequence',
    certification: 3,
    endResult: 'Water is filtered and treated before release.',
    steps: ['Check supply', 'Filter', 'Treat', 'Verify quality', 'Release or recirculate'],
    description:
      'Raw water is only processed when supply is available. It is filtered, then treated, then quality-checked: pass releases it, fail sends it round again through filtration and treatment.',
    catalogs: {
      events: [
        {
          name: 'supplyChecked',
          label: 'Supply checked',
          payloadFields: [{ name: 'supplyOk', label: 'Supply available', type: 'boolean' }],
        },
        { name: 'filterComplete', label: 'Filter complete' },
        { name: 'treatComplete', label: 'Treat complete' },
        { name: 'qualityPassed', label: 'Quality passed' },
        { name: 'qualityFailed', label: 'Quality failed' },
        { name: 'released', label: 'Released' },
        { name: 'recirculated', label: 'Recirculated' },
      ],
      outputs: [
        { name: 'filterRunning', label: 'Filter', initial: false },
        { name: 'treaterRunning', label: 'Treater', initial: false },
        { name: 'releaseValve', label: 'Release valve', initial: false },
        { name: 'recirculatePump', label: 'Recirculate pump', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Nothing runs when supply is unavailable.',
      'Failed quality must recirculate rather than release.',
    ],
    acceptance: [
      'Supply available → filter, then treat, then verify',
      'Passed quality opens the release valve',
      'Failed quality recirculates and retries the cycle',
      'No supply, no processing',
    ],
    passScore: 700,
    parNodes: 9,
    hints: [
      'Gate the whole sequence on the supply check first.',
      'The quality fork either releases or loops back for another pass.',
      'When supply is OK the water is filtered, treated and verified; a pass releases it and a fail recirculates it back through filtering.',
    ],
    scenarios: [
      {
        name: 'Clean pass',
        category: 'standard',
        events: [
          ev(1, 'supplyChecked', { supplyOk: true }), ev(2, 'filterComplete'),
          ev(3, 'treatComplete'), ev(4, 'qualityPassed'), ev(5, 'released'),
        ],
        requirements: [
          { id: 'l26-release', text: 'Release valve opened after passing', expectation: { kind: 'outputSequence', output: 'releaseValve', values: [true, false] } },
          { id: 'l26-filter', text: 'Filter ran', expectation: { kind: 'outputSequence', output: 'filterRunning', values: [true, false] } },
          { id: 'l26-idle', text: 'Plant idle at the end', expectation: { kind: 'outputAtEnd', output: 'releaseValve', value: false } },
        ],
      },
      {
        name: 'No supply',
        category: 'edge',
        events: [ev(1, 'supplyChecked', { supplyOk: false })],
        requirements: [
          { id: 'l26-nosupply', text: 'Filter never runs without supply', expectation: { kind: 'neverOutput', output: 'filterRunning', value: true } },
          { id: 'l26-nosupply2', text: 'Treater never runs either', expectation: { kind: 'neverOutput', output: 'treaterRunning', value: true } },
        ],
      },
      {
        name: 'Fail, recirculate, pass',
        category: 'recovery',
        events: [
          ev(1, 'supplyChecked', { supplyOk: true }), ev(2, 'filterComplete'),
          ev(3, 'treatComplete'), ev(4, 'qualityFailed'), ev(5, 'recirculated'),
          ev(6, 'filterComplete'), ev(7, 'treatComplete'), ev(8, 'qualityPassed'), ev(9, 'released'),
        ],
        requirements: [
          { id: 'l26-recirc', text: 'Failed quality recirculates', expectation: { kind: 'outputSequence', output: 'recirculatePump', values: [true, false] } },
          { id: 'l26-retry', text: 'Second pass releases', expectation: { kind: 'outputSequence', output: 'releaseValve', values: [true, false] } },
        ],
      },
      {
        name: 'Step skipped',
        category: 'edge',
        events: [ev(1, 'supplyChecked', { supplyOk: true }), ev(2, 'treatComplete')],
        requirements: [
          { id: 'l26-skip', text: 'Treater never runs before filtering', expectation: { kind: 'neverOutput', output: 'treaterRunning', value: true } },
          { id: 'l26-skip2', text: 'Still filtering', expectation: { kind: 'outputAtEnd', output: 'filterRunning', value: true } },
        ],
      },
      {
        name: 'No release without quality',
        category: 'safety',
        events: [
          ev(1, 'supplyChecked', { supplyOk: true }), ev(2, 'filterComplete'),
          ev(3, 'treatComplete'), ev(4, 'qualityFailed'),
        ],
        requirements: [
          { id: 'l26-safe', text: 'Release valve stays shut on failed quality', expectation: { kind: 'neverOutput', output: 'releaseValve', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 27,
    title: 'Warehouse loading conveyor',
    certification: 3,
    endResult: 'Packages are routed to the correct destination.',
    steps: ['Detect package', 'Identify destination', 'Route package', 'Verify delivery'],
    description:
      'Each package carries a destination (dock A, B or C). The conveyor carries it to the diverter arm for its dock, then a sensor verifies delivery before the next package is accepted.',
    catalogs: {
      events: [
        {
          name: 'packageDetected',
          label: 'Package detected',
          payloadFields: [
            { name: 'destination', label: 'Destination', type: 'enum', values: ['dockA', 'dockB', 'dockC'] },
          ],
        },
        { name: 'packageRouted', label: 'Package routed' },
        { name: 'deliveryVerified', label: 'Delivery verified' },
      ],
      outputs: [
        { name: 'conveyorRunning', label: 'Conveyor', initial: false },
        { name: 'diverterA', label: 'Diverter A', initial: false },
        { name: 'diverterB', label: 'Diverter B', initial: false },
        { name: 'diverterC', label: 'Diverter C', initial: false },
        { name: 'deliveryConfirmed', label: 'Delivery confirmed', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Exactly one diverter per package, matching its destination.',
      'Delivery must be verified before the conveyor accepts the next package.',
    ],
    acceptance: [
      'Packages route to diverter A, B or C by destination',
      'Routed package is confirmed delivered',
      'Next package only after verification',
      'Never two diverters at once',
    ],
    passScore: 700,
    parNodes: 10,
    hints: [
      'Convey first, then branch on destination with chained Conditions.',
      'Two checks cover three docks: A, else B, else C.',
      'Packages are diverted by destination: dockA, dockB, or C for anything else; after routing, the delivery is confirmed and the machine idles.',
    ],
    scenarios: [
      {
        name: 'Dock A delivery',
        category: 'standard',
        events: [
          ev(1, 'packageDetected', { destination: 'dockA' }),
          ev(2, 'packageRouted'), ev(3, 'deliveryVerified'),
        ],
        requirements: [
          { id: 'l27-a', text: 'Diverter A engaged for dock A', expectation: { kind: 'outputSequence', output: 'diverterA', values: [true, false] } },
          { id: 'l27-confirm', text: 'Delivery was confirmed', expectation: { kind: 'outputSequence', output: 'deliveryConfirmed', values: [true, false] } },
        ],
      },
      {
        name: 'Dock B, awaiting verification',
        category: 'standard',
        events: [ev(1, 'packageDetected', { destination: 'dockB' }), ev(2, 'packageRouted')],
        requirements: [
          { id: 'l27-b', text: 'Dock B package confirmed after routing', expectation: { kind: 'outputAtEnd', output: 'deliveryConfirmed', value: true } },
          { id: 'l27-b2', text: 'Diverter B has handed over', expectation: { kind: 'outputAtEnd', output: 'diverterB', value: false } },
        ],
      },
      {
        name: 'Dock C delivery',
        category: 'edge',
        events: [
          ev(1, 'packageDetected', { destination: 'dockC' }),
          ev(2, 'packageRouted'), ev(3, 'deliveryVerified'),
        ],
        requirements: [
          { id: 'l27-c', text: 'Diverter C engaged for dock C', expectation: { kind: 'outputSequence', output: 'diverterC', values: [true, false] } },
          { id: 'l27-c2', text: 'Wrong diverters stayed off', expectation: { kind: 'neverOutput', output: 'diverterA', value: true } },
        ],
      },
      {
        name: 'Routed without package',
        category: 'edge',
        events: [ev(1, 'packageRouted')],
        requirements: [
          { id: 'l27-order', text: 'No diverter engages without a package', expectation: { kind: 'neverOutput', output: 'diverterA', value: true } },
          { id: 'l27-order2', text: 'Nothing confirmed', expectation: { kind: 'neverOutput', output: 'deliveryConfirmed', value: true } },
        ],
      },
      {
        name: 'Backlog clears',
        category: 'recovery',
        events: [
          ev(1, 'packageDetected', { destination: 'dockA' }), ev(2, 'packageRouted'), ev(3, 'deliveryVerified'),
          ev(5, 'packageDetected', { destination: 'dockC' }), ev(6, 'packageRouted'), ev(7, 'deliveryVerified'),
        ],
        requirements: [
          { id: 'l27-repeat', text: 'Second package routes after the first verifies', expectation: { kind: 'outputSequence', output: 'diverterC', values: [true, false] } },
        ],
      },
      {
        name: 'Diverters are exclusive',
        category: 'safety',
        events: [
          ev(1, 'packageDetected', { destination: 'dockB' }), ev(2, 'packageRouted'),
          ev(4, 'deliveryVerified'), ev(5, 'packageDetected', { destination: 'dockA' }),
          ev(6, 'packageRouted'),
        ],
        requirements: [
          {
            id: 'l27-safe',
            text: 'Never two diverters active at once',
            expectation: {
              kind: 'invariant',
              guard: {
                kind: 'and',
                exprs: [
                  notBoth('diverterA', 'diverterB'),
                  notBoth('diverterA', 'diverterC'),
                  notBoth('diverterB', 'diverterC'),
                ],
              },
            },
          },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 28,
    title: 'Multi-stage production line',
    certification: 3,
    endResult: 'Material passes through two processing stages and inspection.',
    steps: ['Load material', 'Process stage one', 'Process stage two', 'Inspect', 'Unload'],
    description:
      'Raw material is loaded, machined in stage one, machined again in stage two, then inspected. Passed parts are unloaded; failed parts loop back through rework and re-enter stage one.',
    catalogs: {
      events: [
        { name: 'materialLoaded', label: 'Material loaded' },
        { name: 'stage1Complete', label: 'Stage 1 complete' },
        { name: 'stage2Complete', label: 'Stage 2 complete' },
        { name: 'inspectionPassed', label: 'Inspection passed' },
        { name: 'inspectionFailed', label: 'Inspection failed' },
        { name: 'reworkComplete', label: 'Rework complete' },
        { name: 'unloaded', label: 'Unloaded' },
      ],
      outputs: [
        { name: 'stage1Running', label: 'Stage 1', initial: false },
        { name: 'stage2Running', label: 'Stage 2', initial: false },
        { name: 'reworkActive', label: 'Rework', initial: false },
        { name: 'unloadActive', label: 'Unload', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Stages run one at a time, in order 1 → 2 → inspect.',
      'Failed inspection goes to rework and re-enters at stage 1 — never directly to unload.',
    ],
    acceptance: [
      'Material flows stage 1 → stage 2 → inspection',
      'Passed parts are unloaded',
      'Failed parts rework and re-enter at stage 1',
      'Line resets after unloading',
    ],
    passScore: 700,
    parNodes: 8,
    hints: [
      'A chain with one loop-back: the inspection fork.',
      'Rework is a detour that rejoins the chain at its start.',
      'Failed parts are reworked and then re-enter stage 1; passed parts are unloaded and the machine returns to idle.',
    ],
    scenarios: [
      {
        name: 'Clean run',
        category: 'standard',
        events: [
          ev(1, 'materialLoaded'), ev(2, 'stage1Complete'), ev(3, 'stage2Complete'),
          ev(4, 'inspectionPassed'), ev(5, 'unloaded'),
        ],
        requirements: [
          { id: 'l28-unload', text: 'Passed part unloaded', expectation: { kind: 'outputSequence', output: 'unloadActive', values: [true, false] } },
          { id: 'l28-s2', text: 'Stage 2 ran', expectation: { kind: 'outputSequence', output: 'stage2Running', values: [true, false] } },
          { id: 'l28-idle', text: 'Line idle at the end', expectation: { kind: 'outputAtEnd', output: 'stage1Running', value: false } },
        ],
      },
      {
        name: 'Fail, rework, pass',
        category: 'recovery',
        events: [
          ev(1, 'materialLoaded'), ev(2, 'stage1Complete'), ev(3, 'stage2Complete'),
          ev(4, 'inspectionFailed'), ev(5, 'reworkComplete'), ev(6, 'stage1Complete'),
          ev(7, 'stage2Complete'), ev(8, 'inspectionPassed'), ev(9, 'unloaded'),
        ],
        requirements: [
          { id: 'l28-rework', text: 'Failed part went through rework', expectation: { kind: 'outputSequence', output: 'reworkActive', values: [true, false] } },
          { id: 'l28-retry', text: 'Reworked part unloads after passing', expectation: { kind: 'outputSequence', output: 'unloadActive', values: [true, false] } },
          { id: 'l28-twostage', text: 'Stage 1 ran for both attempts', expectation: { kind: 'outputSequence', output: 'stage1Running', values: [true, false, true, false] } },
        ],
      },
      {
        name: 'Stage skipped',
        category: 'edge',
        events: [ev(1, 'materialLoaded'), ev(2, 'stage2Complete')],
        requirements: [
          { id: 'l28-skip', text: 'Stage 2 never runs before stage 1', expectation: { kind: 'neverOutput', output: 'stage2Running', value: true } },
          { id: 'l28-skip2', text: 'Still in stage 1', expectation: { kind: 'outputAtEnd', output: 'stage1Running', value: true } },
        ],
      },
      {
        name: 'Next batch',
        category: 'recovery',
        events: [
          ev(1, 'materialLoaded'), ev(2, 'stage1Complete'), ev(3, 'stage2Complete'),
          ev(4, 'inspectionPassed'), ev(5, 'unloaded'), ev(7, 'materialLoaded'),
        ],
        requirements: [
          { id: 'l28-next', text: 'Next material starts stage 1 after unloading', expectation: { kind: 'outputAtEnd', output: 'stage1Running', value: true } },
        ],
      },
      {
        name: 'No unload without inspection',
        category: 'safety',
        events: [ev(1, 'inspectionPassed')],
        requirements: [
          { id: 'l28-safe', text: 'Unload never activates without a passed inspection', expectation: { kind: 'neverOutput', output: 'unloadActive', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 29,
    title: 'Hydraulic press controller',
    certification: 3,
    endResult: 'A press operates only after safety and clamping checks.',
    steps: ['Verify safety', 'Clamp material', 'Press', 'Release pressure', 'Unclamp'],
    description:
      'Pressing is dangerous, so the cycle is interlocked: on cycle start the safety sensor reports whether the guard zone is safe. Only then may the material be clamped, and only once clamped may the press engage. After pressing, pressure releases and the clamp opens.',
    catalogs: {
      events: [
        { name: 'cycleStart', label: 'Cycle start' },
        {
          name: 'safetyVerified',
          label: 'Safety verified',
          payloadFields: [{ name: 'safe', label: 'Zone safe', type: 'boolean' }],
        },
        { name: 'clamped', label: 'Clamped' },
        { name: 'pressComplete', label: 'Press complete' },
        { name: 'pressureReleased', label: 'Pressure released' },
      ],
      outputs: [
        { name: 'clampEngaged', label: 'Clamp engaged', initial: false },
        { name: 'pressActive', label: 'Press active', initial: false },
        { name: 'pressureReleasing', label: 'Releasing pressure', initial: false },
        { name: 'pressCycleDone', label: 'Cycle done', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'The press may only engage after safety reports safe=true AND the clamp is confirmed.',
      'An unsafe zone aborts the cycle with clamp and press untouched.',
    ],
    acceptance: [
      'Safe zone → clamp → press → release → unclamp',
      'Unsafe zone → cycle aborted, nothing moves',
      'Press never engages before clamping is confirmed',
      'Cycle-done signalled after a full press',
    ],
    passScore: 700,
    parNodes: 9,
    hints: [
      'Two interlocks in series: safety first, clamping second. Both must pass before pressing.',
      'The safety report is a payload flag — branch on it before any actuator moves.',
      'A cycle starts with a safety check, then clamps, presses, and releases; when pressure is released the machine is done with the done output on and all other outputs off.',
    ],
    scenarios: [
      {
        name: 'Full press cycle',
        category: 'standard',
        events: [
          ev(1, 'cycleStart'), ev(2, 'safetyVerified', { safe: true }), ev(3, 'clamped'),
          ev(5, 'pressComplete'), ev(6, 'pressureReleased'),
        ],
        requirements: [
          { id: 'l29-done', text: 'Cycle completes', expectation: { kind: 'outputAtEnd', output: 'pressCycleDone', value: true } },
          { id: 'l29-press', text: 'Press engaged once', expectation: { kind: 'outputSequence', output: 'pressActive', values: [true, false] } },
          { id: 'l29-clamp', text: 'Clamp held then released', expectation: { kind: 'outputSequence', output: 'clampEngaged', values: [true, false] } },
        ],
      },
      {
        name: 'Unsafe zone',
        category: 'standard',
        events: [ev(1, 'cycleStart'), ev(2, 'safetyVerified', { safe: false })],
        requirements: [
          { id: 'l29-unsafe', text: 'Unsafe zone: clamp never engages', expectation: { kind: 'neverOutput', output: 'clampEngaged', value: true } },
          { id: 'l29-unsafe2', text: 'Unsafe zone: press never engages', expectation: { kind: 'neverOutput', output: 'pressActive', value: true } },
        ],
      },
      {
        name: 'Unsafe, then forced signals',
        category: 'safety',
        events: [
          ev(1, 'cycleStart'), ev(2, 'safetyVerified', { safe: false }),
          ev(3, 'clamped'), ev(4, 'pressComplete'),
        ],
        requirements: [
          { id: 'l29-safe', text: 'Press never engages on an unsafe cycle', expectation: { kind: 'neverOutput', output: 'pressActive', value: true } },
        ],
      },
      {
        name: 'Clamp signal without safety',
        category: 'edge',
        events: [ev(1, 'cycleStart'), ev(2, 'clamped')],
        requirements: [
          { id: 'l29-order', text: 'Press never engages before safety verification', expectation: { kind: 'neverOutput', output: 'pressActive', value: true } },
          { id: 'l29-order2', text: 'Clamp never engages either', expectation: { kind: 'neverOutput', output: 'clampEngaged', value: true } },
        ],
      },
      {
        name: 'Press signal early',
        category: 'edge',
        events: [ev(1, 'cycleStart'), ev(2, 'safetyVerified', { safe: true }), ev(3, 'pressComplete')],
        requirements: [
          { id: 'l29-early', text: 'Press never engages before clamping completes', expectation: { kind: 'neverOutput', output: 'pressActive', value: true } },
        ],
      },
      {
        name: 'Second cycle',
        category: 'recovery',
        events: [
          ev(1, 'cycleStart'), ev(2, 'safetyVerified', { safe: true }), ev(3, 'clamped'),
          ev(4, 'pressComplete'), ev(5, 'pressureReleased'), ev(7, 'cycleStart'),
        ],
        requirements: [
          { id: 'l29-again', text: 'Done signal clears when a new cycle starts', expectation: { kind: 'outputAtEnd', output: 'pressCycleDone', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 30,
    title: 'Mine conveyor and crusher',
    certification: 3,
    endResult: 'Material moves through a monitored conveyor/crusher process.',
    steps: ['Check hopper', 'Verify conveyor', 'Activate crusher', 'Monitor output', 'Handle blockage'],
    description:
      'Ore is crushed in cycles: first confirm the hopper actually holds material, start the conveyor, engage the crusher, then check output flow. If the flow stops, the crusher halts on a blockage alarm until cleared.',
    catalogs: {
      events: [
        {
          name: 'hopperCheck',
          label: 'Hopper checked',
          payloadFields: [{ name: 'loaded', label: 'Hopper loaded', type: 'boolean' }],
        },
        { name: 'conveyorReady', label: 'Conveyor ready' },
        {
          name: 'outputChecked',
          label: 'Output checked',
          payloadFields: [{ name: 'flowing', label: 'Material flowing', type: 'boolean' }],
        },
        { name: 'blockageCleared', label: 'Blockage cleared' },
      ],
      outputs: [
        { name: 'conveyorRunning', label: 'Conveyor', initial: false },
        { name: 'crusherRunning', label: 'Crusher', initial: false },
        { name: 'blockageLamp', label: 'Blockage alarm', initial: false },
        { name: 'materialProcessed', label: 'Material processed', initial: false },
      ],
      variables: [],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Crusher may only run with a loaded hopper and a ready conveyor.',
      'Stopped output flow must halt the crusher under a blockage alarm — never keep crushing blind.',
    ],
    acceptance: [
      'Loaded hopper → conveyor → crusher → processed',
      'Empty hopper starts nothing',
      'Blocked flow halts crusher and raises the alarm',
      'Clearing the blockage resumes crushing',
    ],
    passScore: 700,
    parNodes: 9,
    hints: [
      'Two gates: hopper loaded now, output flowing later. Each needs its own Condition.',
      'Blockage is a resting alarm state — crushing resumes only on the cleared signal.',
      'A loaded line starts its conveyor and then crushes; lost flow blocks the line with the alarm on and the crusher off, and clearing the blockage resumes crushing.',
    ],
    scenarios: [
      {
        name: 'Clean crush',
        category: 'standard',
        events: [
          ev(1, 'hopperCheck', { loaded: true }), ev(2, 'conveyorReady'),
          ev(4, 'outputChecked', { flowing: true }),
        ],
        requirements: [
          { id: 'l30-processed', text: 'Material processed', expectation: { kind: 'outputAtEnd', output: 'materialProcessed', value: true } },
          { id: 'l30-crush', text: 'Crusher ran and stopped', expectation: { kind: 'outputSequence', output: 'crusherRunning', values: [true, false] } },
        ],
      },
      {
        name: 'Crushing in progress',
        category: 'standard',
        events: [ev(1, 'hopperCheck', { loaded: true }), ev(2, 'conveyorReady')],
        requirements: [
          { id: 'l30-mid', text: 'Crusher running after conveyor ready', expectation: { kind: 'outputAtEnd', output: 'crusherRunning', value: true } },
          { id: 'l30-mid2', text: 'Conveyor still running', expectation: { kind: 'outputAtEnd', output: 'conveyorRunning', value: true } },
        ],
      },
      {
        name: 'Empty hopper',
        category: 'edge',
        events: [ev(1, 'hopperCheck', { loaded: false }), ev(2, 'conveyorReady')],
        requirements: [
          { id: 'l30-empty', text: 'Crusher never runs on an empty hopper', expectation: { kind: 'neverOutput', output: 'crusherRunning', value: true } },
          { id: 'l30-empty2', text: 'Conveyor never starts either', expectation: { kind: 'neverOutput', output: 'conveyorRunning', value: true } },
        ],
      },
      {
        name: 'Blockage halts crushing',
        category: 'standard',
        events: [
          ev(1, 'hopperCheck', { loaded: true }), ev(2, 'conveyorReady'),
          ev(4, 'outputChecked', { flowing: false }),
        ],
        requirements: [
          { id: 'l30-alarm', text: 'Blockage alarm raised', expectation: { kind: 'outputAtEnd', output: 'blockageLamp', value: true } },
          { id: 'l30-halt', text: 'Crusher halted', expectation: { kind: 'outputAtEnd', output: 'crusherRunning', value: false } },
        ],
      },
      {
        name: 'Clear and resume',
        category: 'recovery',
        events: [
          ev(1, 'hopperCheck', { loaded: true }), ev(2, 'conveyorReady'),
          ev(3, 'outputChecked', { flowing: false }), ev(5, 'blockageCleared'),
          ev(7, 'outputChecked', { flowing: true }),
        ],
        requirements: [
          { id: 'l30-resume', text: 'Material processed after clearing', expectation: { kind: 'outputAtEnd', output: 'materialProcessed', value: true } },
          { id: 'l30-alarmseq', text: 'Alarm raised then cleared', expectation: { kind: 'outputSequence', output: 'blockageLamp', values: [true, false] } },
        ],
      },
      {
        name: 'Output check too early',
        category: 'edge',
        events: [ev(1, 'hopperCheck', { loaded: true }), ev(2, 'outputChecked', { flowing: true })],
        requirements: [
          { id: 'l30-early', text: 'Crusher never runs before conveyor is ready', expectation: { kind: 'neverOutput', output: 'crusherRunning', value: true } },
        ],
      },
      {
        name: 'Blind crushing forbidden',
        category: 'safety',
        events: [
          ev(1, 'hopperCheck', { loaded: false }),
          ev(2, 'hopperCheck', { loaded: false }),
        ],
        requirements: [
          { id: 'l30-safe', text: 'Crusher never runs without a loaded hopper', expectation: { kind: 'neverOutput', output: 'crusherRunning', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];
