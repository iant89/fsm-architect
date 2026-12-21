/**
 * Certification 07 — Complex Systems (Levels 61–70).
 *
 * Focus (spec §13): shared resources, interacting processes, queues, and
 * coordination. Several subsystems (lanes, robots, cars, stations, pumps,
 * cells, zones) contend for shared resources inside one EFSM: demand is
 * queued as counters, a coordinator routes work to free resources by
 * priority, and completion events flow back through a hub state. The
 * patterns are the ones built up through Certifications 04–06: counter
 * updates land in a resting state before conditions branch on them,
 * per-resource timers are distinguished by their payload names, and stale
 * sibling timers are cancelled on state entry.
 *
 * Contracts remain purely behavioral (§10.2): lamps, queues, and counts
 * over whole traces — any topology that arbitrates the same way passes,
 * whether it uses hub-and-spoke routing or composite resource states.
 */

import type { CmpOp, GuardExpr, Scalar } from '../fsm/model/types';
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
const varCmp = (name: string, op: CmpOp, value: Scalar): GuardExpr => ({
  kind: 'cmp',
  target: 'var',
  name,
  op,
  value,
});
const timerEvent = (timers: string[]) => ({
  name: 'timerExpired',
  label: 'Timer expired',
  payloadFields: [{ name: 'timer', label: 'Timer', type: 'enum' as const, values: timers }],
});

export const CERT07_LEVELS: LevelDef[] = [
  {
    id: 61,
    title: 'Two-lane intersection',
    certification: 7,
    endResult: 'Two directions take turns through one intersection, never together.',
    steps: ['NS green while it has demand', 'Switch only when empty or after 40-tick extension', '5-tick all-red clearance between greens'],
    description:
      'A two-way intersection: north-south and east-west each keep a waiting-vehicle count (arrivals increment it, vehicles passing on green decrement it). The green lane serves its queue; the switch happens after a 5-tick all-red clearance. A green ends when its queue empties while the other side waits, or when the 40-tick extension timer expires with opposing demand waiting — whichever comes first. If both sides are waiting, the lane that just served yields. The intersection rests on NS green.',
    catalogs: {
      events: [
        { name: 'nsArrived', label: 'NS vehicle arrived' },
        { name: 'ewArrived', label: 'EW vehicle arrived' },
        { name: 'vehiclePassed', label: 'Vehicle passed through' },
        timerEvent(['green', 'clearance']),
      ],
      outputs: [
        { name: 'nsGreenLamp', label: 'NS green', initial: false },
        { name: 'ewGreenLamp', label: 'EW green', initial: false },
        { name: 'allRedLamp', label: 'All red (clearance)', initial: false },
      ],
      variables: [
        { name: 'nsQueue', label: 'NS vehicles waiting', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'ewQueue', label: 'EW vehicles waiting', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'lastDir', label: 'Last direction served', type: 'enum', initial: 'ns', values: ['ns', 'ew'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Never both greens; every switch passes through the 5-tick all-red clearance.',
      'Green extension is 40 ticks from the last arrival/pass on that lane.',
    ],
    acceptance: [
      'NS traffic flows while EW waits, then EW is served',
      'Contested demand alternates fairly between directions',
      'A 40-tick green with lingering opposing demand hands over anyway',
      'The two green lamps are never lit together',
    ],
    passScore: 700,
    parNodes: 17,
    hints: [
      'Queue counts move on path actions, then an internal counted event back into the green state branches on them.',
      'Two different switch triggers: queue-empty (counted event) and extension timeout (green timer) — both lead to the same clearance state.',
      'Green yields to waiting cross traffic after a five-tick clearance, and the next direction is decided from the queues and the last direction served; arrivals and passes only update the counters.',
    ],
    scenarios: [
      {
        name: 'NS flows, EW then served',
        category: 'standard',
        events: [
          ev(5, 'nsArrived'),
          ev(10, 'vehiclePassed'),
          ev(15, 'ewArrived'),
          ev(20, 'vehiclePassed'),
        ],
        requirements: [
          { id: 'l61-ns-off', text: 'NS green handed over', expectation: { kind: 'outputAtEnd', output: 'nsGreenLamp', value: false } },
          { id: 'l61-ew-on', text: 'EW green served', expectation: { kind: 'outputSequence', output: 'ewGreenLamp', values: [true] } },
          { id: 'l61-clear', text: 'All-red clearance happened between greens', expectation: { kind: 'outputSequence', output: 'allRedLamp', values: [true, false] } },
          { id: 'l61-nsq', text: 'NS queue cleared', expectation: { kind: 'finalVar', variable: 'nsQueue', op: '==', value: 0 } },
          { id: 'l61-ewq', text: 'EW queue cleared', expectation: { kind: 'finalVar', variable: 'ewQueue', op: '==', value: 0 } },
          { id: 'l61-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Contested demand alternates',
        category: 'edge',
        events: [
          ev(5, 'nsArrived'),
          ev(6, 'ewArrived'),
          ev(10, 'vehiclePassed'),
          ev(16, 'ewArrived'),
          ev(20, 'vehiclePassed'),
          ev(25, 'vehiclePassed'),
          ev(26, 'nsArrived'),
          ev(35, 'vehiclePassed'),
        ],
        requirements: [
          { id: 'l61-edge-ew', text: 'EW served, then yielded', expectation: { kind: 'outputSequence', output: 'ewGreenLamp', values: [true, false] } },
          { id: 'l61-edge-ns', text: 'NS resumed after EW', expectation: { kind: 'outputSequence', output: 'nsGreenLamp', values: [false, true] } },
          { id: 'l61-edge-nsq', text: 'NS queue drained', expectation: { kind: 'finalVar', variable: 'nsQueue', op: '==', value: 0 } },
          { id: 'l61-edge-ewq', text: 'EW queue drained', expectation: { kind: 'finalVar', variable: 'ewQueue', op: '==', value: 0 } },
          { id: 'l61-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Extension timer forces handover',
        category: 'recovery',
        events: [
          ev(5, 'nsArrived'),
          ev(10, 'nsArrived'),
          ev(20, 'ewArrived'),
          ev(70, 'vehiclePassed'),
          ev(74, 'vehiclePassed'),
        ],
        requirements: [
          { id: 'l61-rec-ew', text: 'EW took over after the extension expired', expectation: { kind: 'outputSequence', output: 'ewGreenLamp', values: [true] } },
          { id: 'l61-rec-clear', text: 'Clearance preceded the handover', expectation: { kind: 'outputSequence', output: 'allRedLamp', values: [true, false] } },
          { id: 'l61-rec-nsq', text: 'NS vehicles still waiting (forced switch)', expectation: { kind: 'finalVar', variable: 'nsQueue', op: '==', value: 2 } },
          { id: 'l61-rec-ewq', text: 'EW queue drained', expectation: { kind: 'finalVar', variable: 'ewQueue', op: '==', value: 0 } },
          { id: 'l61-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never conflicting greens',
        category: 'safety',
        events: [ev(5, 'nsArrived'), ev(6, 'ewArrived'), ev(10, 'vehiclePassed'), ev(20, 'vehiclePassed')],
        requirements: [
          { id: 'l61-safe-greens', text: 'NS and EW greens never lit together', expectation: { kind: 'invariant', guard: notBoth('nsGreenLamp', 'ewGreenLamp') } },
          { id: 'l61-safe-clear', text: 'NS green never lit during all-red', expectation: { kind: 'invariant', guard: notBoth('nsGreenLamp', 'allRedLamp') } },
          { id: 'l61-safe-ewclear', text: 'EW green never lit during all-red', expectation: { kind: 'invariant', guard: notBoth('ewGreenLamp', 'allRedLamp') } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 62,
    title: 'Warehouse robot fleet',
    certification: 7,
    endResult: 'Jobs are dispatched to two robots; excess jobs queue until a robot frees.',
    steps: ['Jobs arrive into a queue', 'Free robots take jobs immediately', 'Completions trigger reassignment'],
    description:
      'A fleet dispatcher for two warehouse robots: incoming jobs queue up, and whenever a robot is free and jobs are waiting, a job is dispatched at once (the coordinator lamp shows work in progress). When both robots are busy, further jobs wait in the queue; each job-completion sensor event frees a robot and immediately pulls the next queued job. The saturated lamp lights while both robots are busy.',
    catalogs: {
      events: [
        { name: 'jobReceived', label: 'Job received' },
        { name: 'jobCompleted', label: 'Job completed (sensor)' },
      ],
      outputs: [
        { name: 'dispatchLamp', label: 'Coordinator active', initial: false },
        { name: 'saturatedLamp', label: 'Both robots busy', initial: false },
      ],
      variables: [
        { name: 'queued', label: 'Jobs waiting', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'busyRobots', label: 'Robots busy', type: 'number', initial: 0, min: 0, max: 2 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'At most 2 robots work at once; queued jobs dispatch only to free robots.',
      'The saturated lamp is on exactly while both robots are busy.',
    ],
    acceptance: [
      'A lone job is dispatched and completes cleanly',
      'A third job queues while both robots are busy, then runs',
      'Bursts drain completely through the fleet',
      'Busy robots never exceed the fleet size of 2',
    ],
    passScore: 700,
    parNodes: 16,
    hints: [
      'Every count change lands back in a resting coordinator state, which then branches: idle / saturated / assign-again.',
      'Assignment is a loop: after dispatching one job, re-evaluate — a second free robot takes the next job in the same tick.',
      'Incoming jobs join a queue; a job is dispatched whenever the queue is non-empty and fewer than two robots are busy, which decrements the queue and occupies one robot. Completion frees a robot and re-evaluates.',
    ],
    scenarios: [
      {
        name: 'Single job flows through',
        category: 'standard',
        events: [ev(10, 'jobReceived'), ev(30, 'jobCompleted')],
        requirements: [
          { id: 'l62-dispatch', text: 'Coordinator active during the job', expectation: { kind: 'outputSequence', output: 'dispatchLamp', values: [true, false] } },
          { id: 'l62-queue', text: 'Queue empty at the end', expectation: { kind: 'finalVar', variable: 'queued', op: '==', value: 0 } },
          { id: 'l62-busy', text: 'No robots busy at the end', expectation: { kind: 'finalVar', variable: 'busyRobots', op: '==', value: 0 } },
          { id: 'l62-neversat', text: 'Fleet never saturated', expectation: { kind: 'neverOutput', output: 'saturatedLamp', value: true } },
          { id: 'l62-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Third job waits for a robot',
        category: 'edge',
        events: [
          ev(10, 'jobReceived'), ev(20, 'jobReceived'), ev(30, 'jobReceived'),
          ev(50, 'jobCompleted'), ev(70, 'jobCompleted'), ev(90, 'jobCompleted'),
        ],
        requirements: [
          { id: 'l62-edge-sat', text: 'Fleet saturated, then drained', expectation: { kind: 'outputSequence', output: 'saturatedLamp', values: [true, false] } },
          { id: 'l62-edge-queue', text: 'Queue drained', expectation: { kind: 'finalVar', variable: 'queued', op: '==', value: 0 } },
          { id: 'l62-edge-busy', text: 'All robots free', expectation: { kind: 'finalVar', variable: 'busyRobots', op: '==', value: 0 } },
          { id: 'l62-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Burst of five drains',
        category: 'recovery',
        events: [
          ev(10, 'jobReceived'), ev(20, 'jobReceived'), ev(30, 'jobReceived'),
          ev(40, 'jobReceived'), ev(50, 'jobReceived'),
          ev(60, 'jobCompleted'), ev(80, 'jobCompleted'), ev(100, 'jobCompleted'),
          ev(120, 'jobCompleted'), ev(140, 'jobCompleted'),
        ],
        requirements: [
          { id: 'l62-rec-queue', text: 'Burst fully drained', expectation: { kind: 'finalVar', variable: 'queued', op: '==', value: 0 } },
          { id: 'l62-rec-busy', text: 'Fleet idle at the end', expectation: { kind: 'finalVar', variable: 'busyRobots', op: '==', value: 0 } },
          { id: 'l62-rec-sat', text: 'Saturation cleared', expectation: { kind: 'outputAtEnd', output: 'saturatedLamp', value: false } },
          { id: 'l62-rec-dispatch', text: 'Coordinator idle at the end', expectation: { kind: 'outputAtEnd', output: 'dispatchLamp', value: false } },
          { id: 'l62-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fleet size respected',
        category: 'safety',
        events: [ev(10, 'jobReceived'), ev(20, 'jobReceived'), ev(30, 'jobReceived'), ev(40, 'jobReceived')],
        requirements: [
          { id: 'l62-safe-inv', text: 'Never more than 2 robots busy', expectation: { kind: 'invariant', guard: varCmp('busyRobots', '<=', 2) } },
          { id: 'l62-safe-busy', text: 'Both robots busy while jobs wait', expectation: { kind: 'finalVar', variable: 'busyRobots', op: '==', value: 2 } },
          { id: 'l62-safe-queue', text: 'Two jobs still queued', expectation: { kind: 'finalVar', variable: 'queued', op: '==', value: 2 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 63,
    title: 'Multi-floor elevator dispatch',
    certification: 7,
    endResult: 'Calls are assigned to car A (primary) or car B (cover), queued depth-1.',
    steps: ['Call button (floor 1–3)', 'Assign A if free at/away, else B', 'Travel 15 ticks, doors 5 ticks', 'Queued call goes to next free car'],
    description:
      'A two-car elevator bank for floors 1–3 with an honest simplification: the dispatcher commits to one active car at a time. Car A is primary — an idle-system call goes to A (opening its doors at once if it is already at that floor). While A is travelling or loading, the next call goes to car B. A call arriving while both are committed waits as a depth-1 queue (only the latest such call is kept) and is assigned to the car that frees first; positions register when a trip is dispatched. Travel takes 15 ticks, doors 5.',
    catalogs: {
      events: [
        {
          name: 'callButton',
          label: 'Call button pressed',
          payloadFields: [{ name: 'floor', label: 'Floor', type: 'number' }],
        },
        timerEvent(['travel', 'doors']),
      ],
      outputs: [
        { name: 'idleLamp', label: 'Bank idle', initial: false },
        { name: 'carALamp', label: 'Car A travelling', initial: false },
        { name: 'carBLamp', label: 'Car B travelling', initial: false },
        { name: 'doorsLampA', label: 'Car A doors open', initial: false },
        { name: 'doorsLampB', label: 'Car B doors open', initial: false },
      ],
      variables: [
        { name: 'posA', label: 'Car A floor (0–2)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'posB', label: 'Car B floor (0–2)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'callFloor', label: 'Latest call floor (0–2)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'hasCall', label: 'Unassigned call waiting', type: 'boolean', initial: false },
        { name: 'busyCar', label: 'Committed car', type: 'enum', initial: 'none', values: ['none', 'A', 'B'] },
        { name: 'phase', label: 'Active trip phase', type: 'enum', initial: 'idle', values: ['idle', 'moving', 'doors'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'One active car at a time: A primary, B covers while A is busy; at most one call queues.',
      'Travel is 15 ticks and doors 5 ticks, timed per phase; a car already at the floor opens doors at once.',
    ],
    acceptance: [
      'A lone call is served by car A end to end',
      'A call during A\'s trip is covered by car B',
      'A call during a busy bank is queued and then served',
      'The two car lamps are never lit together',
    ],
    passScore: 700,
    parNodes: 31,
    hints: [
      'A quiet hub state collects call stores; busyCar/phase variables remember what the hub cannot see in its lamps.',
      'Position equality is checked with OR-of-AND conditions over the three floors (posX == callFloor).',
      'A call records its floor and marks a call pending; a free elevator is assigned — opening doors if it is already on that floor, otherwise moving it there — and when doors finish, any waiting call is served or the elevator idles.',
    ],
    scenarios: [
      {
        name: 'Car A serves a lone call',
        category: 'standard',
        events: [ev(10, 'callButton', { floor: 2 })],
        requirements: [
          { id: 'l63-carA', text: 'Car A travelled then stopped', expectation: { kind: 'outputSequence', output: 'carALamp', values: [true, false] } },
          { id: 'l63-doorsA', text: 'Car A doors opened and closed', expectation: { kind: 'outputSequence', output: 'doorsLampA', values: [true, false] } },
          { id: 'l63-posA', text: 'Car A registered at floor 2', expectation: { kind: 'finalVar', variable: 'posA', op: '==', value: 1 } },
          { id: 'l63-posB', text: 'Car B untouched', expectation: { kind: 'finalVar', variable: 'posB', op: '==', value: 0 } },
          { id: 'l63-idle', text: 'Bank idle at the end', expectation: { kind: 'outputAtEnd', output: 'idleLamp', value: true } },
          { id: 'l63-handles', text: 'Every call handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Car B covers during A doors',
        category: 'edge',
        events: [ev(10, 'callButton', { floor: 2 }), ev(27, 'callButton', { floor: 3 })],
        requirements: [
          { id: 'l63-edge-carA', text: 'Car A travelled and loaded', expectation: { kind: 'outputSequence', output: 'carALamp', values: [true, false] } },
          { id: 'l63-edge-doorsA', text: 'Car A doors ran', expectation: { kind: 'outputSequence', output: 'doorsLampA', values: [true, false] } },
          { id: 'l63-edge-carB', text: 'Car B covered the second call', expectation: { kind: 'outputSequence', output: 'carBLamp', values: [true] } },
          { id: 'l63-edge-doorsB', text: 'Car B doors opened', expectation: { kind: 'outputSequence', output: 'doorsLampB', values: [true, false] } },
          { id: 'l63-edge-posB', text: 'Car B registered at floor 3', expectation: { kind: 'finalVar', variable: 'posB', op: '==', value: 2 } },
          { id: 'l63-edge-handles', text: 'Every call handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Queued call handed to next free car',
        category: 'recovery',
        events: [
          ev(10, 'callButton', { floor: 2 }),
          ev(15, 'callButton', { floor: 1 }),
          ev(50, 'callButton', { floor: 3 }),
        ],
        requirements: [
          { id: 'l63-rec-posA', text: 'Car A last dispatched to floor 3', expectation: { kind: 'finalVar', variable: 'posA', op: '==', value: 2 } },
          { id: 'l63-rec-posB', text: 'Car B took the queued floor-1 call at its own floor', expectation: { kind: 'finalVar', variable: 'posB', op: '==', value: 0 } },
          { id: 'l63-rec-pending', text: 'No call left waiting', expectation: { kind: 'finalVar', variable: 'hasCall', op: '==', value: false } },
          { id: 'l63-rec-doorsB', text: 'Car B doors ran for the queued call', expectation: { kind: 'outputSequence', output: 'doorsLampB', values: [true, false] } },
          { id: 'l63-rec-handles', text: 'Every call handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Cars never travel together',
        category: 'safety',
        events: [ev(10, 'callButton', { floor: 2 }), ev(27, 'callButton', { floor: 3 })],
        requirements: [
          { id: 'l63-safe', text: 'Car lamps never lit together', expectation: { kind: 'invariant', guard: notBoth('carALamp', 'carBLamp') } },
          { id: 'l63-safe-doors', text: 'Door lamps never lit together', expectation: { kind: 'invariant', guard: notBoth('doorsLampA', 'doorsLampB') } },
          { id: 'l63-safe-posA', text: 'Car A dispatched to floor 2', expectation: { kind: 'finalVar', variable: 'posA', op: '==', value: 1 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 64,
    title: 'Factory station routing',
    certification: 7,
    endResult: 'Items are routed to two shared stations; the third item queues.',
    steps: ['Item arrives → free station', 'Station cycle 12 ticks', 'Completion pulls next queued item'],
    description:
      'A routing cell with two workstations: arriving items enter a queue, and the coordinator starts an item on any free station immediately (station 1 preferred), running a 12-tick cycle. When a station finishes, it pulls the next queued item at once. Both stations can run concurrently; lamps show each station\'s busy state.',
    catalogs: {
      events: [
        { name: 'itemArrived', label: 'Item arrived' },
        timerEvent(['proc1', 'proc2']),
      ],
      outputs: [
        { name: 'st1Lamp', label: 'Station 1 busy', initial: false },
        { name: 'st2Lamp', label: 'Station 2 busy', initial: false },
      ],
      variables: [
        { name: 'queued', label: 'Items waiting', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 's1Busy', label: 'Station 1 busy', type: 'boolean', initial: false },
        { name: 's2Busy', label: 'Station 2 busy', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Each station runs one 12-tick cycle at a time; both may run concurrently.',
      'Queued items start on the first station to free up (station 1 preferred).',
    ],
    acceptance: [
      'A lone item processes on station 1',
      'Two items process in parallel on both stations',
      'A third item waits, then starts on the first freed station',
      'Queues drain completely after a burst',
    ],
    passScore: 700,
    parNodes: 30,
    hints: [
      'Composite resting states (station1 only / station2 only / both) with per-station timers distinguished by payload name.',
      'Start station timers in assignment path actions, not state entries — re-entering a busy state must not restart the other station\'s cycle.',
      'An arrival queues a product, which is assigned to a free station that decrements the queue, becomes busy, and starts its timer; expiry frees the station and re-evaluates.',
    ],
    scenarios: [
      {
        name: 'Single item on station 1',
        category: 'standard',
        events: [ev(10, 'itemArrived')],
        requirements: [
          { id: 'l64-st1', text: 'Station 1 ran one cycle', expectation: { kind: 'outputSequence', output: 'st1Lamp', values: [true, false] } },
          { id: 'l64-queue', text: 'Queue empty', expectation: { kind: 'finalVar', variable: 'queued', op: '==', value: 0 } },
          { id: 'l64-s1free', text: 'Station 1 free', expectation: { kind: 'finalVar', variable: 's1Busy', op: '==', value: false } },
          { id: 'l64-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Parallel stations, third queues',
        category: 'edge',
        events: [ev(10, 'itemArrived'), ev(12, 'itemArrived'), ev(14, 'itemArrived')],
        requirements: [
          { id: 'l64-edge-st1', text: 'Station 1 ran two cycles', expectation: { kind: 'outputSequence', output: 'st1Lamp', values: [true, false, true, false] } },
          { id: 'l64-edge-st2', text: 'Station 2 ran one cycle', expectation: { kind: 'outputSequence', output: 'st2Lamp', values: [true, false] } },
          { id: 'l64-edge-queue', text: 'Queue drained', expectation: { kind: 'finalVar', variable: 'queued', op: '==', value: 0 } },
          { id: 'l64-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Burst of four drains',
        category: 'recovery',
        events: [ev(10, 'itemArrived'), ev(12, 'itemArrived'), ev(14, 'itemArrived'), ev(16, 'itemArrived')],
        requirements: [
          { id: 'l64-rec-st2', text: 'Station 2 ran two cycles', expectation: { kind: 'outputSequence', output: 'st2Lamp', values: [true, false, true, false] } },
          { id: 'l64-rec-queue', text: 'Queue drained', expectation: { kind: 'finalVar', variable: 'queued', op: '==', value: 0 } },
          { id: 'l64-rec-free', text: 'Both stations free at the end', expectation: { kind: 'finalVar', variable: 's1Busy', op: '==', value: false } },
          { id: 'l64-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Lamps match bookings',
        category: 'safety',
        events: [ev(10, 'itemArrived'), ev(12, 'itemArrived'), ev(14, 'itemArrived')],
        requirements: [
          { id: 'l64-safe-st1', text: 'Station 1 lamp only lit while booked', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('st1Lamp') }, varCmp('s1Busy', '==', true)] } } },
          { id: 'l64-safe-st2', text: 'Station 2 lamp only lit while booked', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('st2Lamp') }, varCmp('s2Busy', '==', true)] } } },
          { id: 'l64-safe-queue', text: 'Queue drained at the end', expectation: { kind: 'finalVar', variable: 'queued', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 65,
    title: 'Emergency triage allocator',
    certification: 7,
    endResult: 'Bays are allocated by urgency; critical patients preempt routine ones.',
    steps: ['Classify by severity payload', 'Allocate bay1 then bay2 by priority', 'Critical preempts a routine patient', 'Treatments run 20 ticks'],
    description:
      'An emergency department with two treatment bays: arriving patients carry a severity (critical, urgent, routine) and queue by class — critical first, then urgent, then routine; bay 1 is filled before bay 2. Treatments take 20 ticks. The one hard rule: a critical arrival while a routine patient occupies a bay preempts that routine patient back into the routine queue (bay 1 first) and takes the bay immediately. Displaced patients are reallocated when a bay frees.',
    catalogs: {
      events: [
        {
          name: 'patientArrived',
          label: 'Patient arrived',
          payloadFields: [{ name: 'severity', label: 'Severity', type: 'enum', values: ['critical', 'urgent', 'routine'] }],
        },
        timerEvent(['bay1', 'bay2']),
      ],
      outputs: [
        { name: 'bay1Lamp', label: 'Bay 1 in use', initial: false },
        { name: 'bay2Lamp', label: 'Bay 2 in use', initial: false },
      ],
      variables: [
        { name: 'critQ', label: 'Critical waiting', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'urgQ', label: 'Urgent waiting', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'routQ', label: 'Routine waiting', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'bay1Class', label: 'Bay 1 occupant class', type: 'enum', initial: 'none', values: ['none', 'critical', 'urgent', 'routine'] },
        { name: 'bay2Class', label: 'Bay 2 occupant class', type: 'enum', initial: 'none', values: ['none', 'critical', 'urgent', 'routine'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Allocation order: critical, then urgent, then routine; bay 1 before bay 2.',
      'A critical arrival preempts a routine occupant (bay 1 first) back to the routine queue.',
    ],
    acceptance: [
      'Routine patients are treated in bay order',
      'Urgent patients jump the queue when a bay frees',
      'A critical arrival preempts a routine patient immediately',
      'All queues drain after the rush',
    ],
    passScore: 700,
    parNodes: 58,
    hints: [
      'Bay occupancy class lives in variables — free means class == none; the class is what preemption reads.',
      'Route through a hub: arrivals and completions both re-evaluate preemption first, then priority allocation.',
      'Arrivals queue by class; a critical waiting patient preempts a routine bay, otherwise patients are assigned by class priority to free bays, and a bay timer frees that bay.',
    ],
    scenarios: [
      {
        name: 'Routine patient treated',
        category: 'standard',
        events: [ev(10, 'patientArrived', { severity: 'routine' })],
        requirements: [
          { id: 'l65-bay1', text: 'Bay 1 treated one patient', expectation: { kind: 'outputSequence', output: 'bay1Lamp', values: [true, false] } },
          { id: 'l65-queue', text: 'Routine queue empty', expectation: { kind: 'finalVar', variable: 'routQ', op: '==', value: 0 } },
          { id: 'l65-bayfree', text: 'Bay 1 free at the end', expectation: { kind: 'finalVar', variable: 'bay1Class', op: '==', value: 'none' } },
          { id: 'l65-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Urgent patients overtake',
        category: 'edge',
        events: [
          ev(10, 'patientArrived', { severity: 'routine' }),
          ev(12, 'patientArrived', { severity: 'routine' }),
          ev(14, 'patientArrived', { severity: 'urgent' }),
          ev(16, 'patientArrived', { severity: 'urgent' }),
        ],
        requirements: [
          { id: 'l65-edge-bay1', text: 'Bay 1 reused for an urgent patient', expectation: { kind: 'outputSequence', output: 'bay1Lamp', values: [true, false, true, false] } },
          { id: 'l65-edge-queues', text: 'All queues drained', expectation: { kind: 'finalVar', variable: 'urgQ', op: '==', value: 0 } },
          { id: 'l65-edge-rout', text: 'Routine queue drained', expectation: { kind: 'finalVar', variable: 'routQ', op: '==', value: 0 } },
          { id: 'l65-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Critical preempts routine',
        category: 'recovery',
        events: [
          ev(10, 'patientArrived', { severity: 'routine' }),
          ev(12, 'patientArrived', { severity: 'urgent' }),
          ev(14, 'patientArrived', { severity: 'routine' }),
          ev(16, 'patientArrived', { severity: 'critical' }),
        ],
        requirements: [
          { id: 'l65-rec-crit', text: 'No critical patient left waiting', expectation: { kind: 'finalVar', variable: 'critQ', op: '==', value: 0 } },
          { id: 'l65-rec-rout', text: 'Displaced routine eventually treated', expectation: { kind: 'finalVar', variable: 'routQ', op: '==', value: 0 } },
          { id: 'l65-rec-bay1', text: 'Bay 1 freed at the end', expectation: { kind: 'finalVar', variable: 'bay1Class', op: '==', value: 'none' } },
          { id: 'l65-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Critical never left waiting',
        category: 'safety',
        events: [
          ev(10, 'patientArrived', { severity: 'routine' }),
          ev(12, 'patientArrived', { severity: 'routine' }),
          ev(14, 'patientArrived', { severity: 'critical' }),
        ],
        requirements: [
          { id: 'l65-safe-crit', text: 'Critical queue drained by preemption', expectation: { kind: 'finalVar', variable: 'critQ', op: '==', value: 0 } },
          { id: 'l65-safe-rout', text: 'Routine queue drained after reallocation', expectation: { kind: 'finalVar', variable: 'routQ', op: '==', value: 0 } },
          { id: 'l65-safe-bay1', text: 'Bay 1 treated and freed', expectation: { kind: 'outputSequence', output: 'bay1Lamp', values: [true, false] } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 66,
    title: 'Multi-pump water network',
    certification: 7,
    endResult: 'Pumps engage by demand band, skipping failed pumps automatically.',
    steps: ['Demand bands 0 / 1–2 / 3–4 / 5+', 'Assign healthiest pumps in order', 'Failures re-route to standbys'],
    description:
      'A water network balances three pumps against demand: at zero demand every pump rests; demand 1–2 runs the first healthy pump; 3–4 runs the first two healthy pumps; 5 or more runs all healthy pumps. When a pump fails, it is flagged out of service and the allocation immediately re-routes to the next healthy pumps; a repair returns it to the rotation. Demand and failure reports land in variables; a coordinator recomputes the running set after every change.',
    catalogs: {
      events: [
        { name: 'demandUp', label: 'Demand increased' },
        { name: 'demandDown', label: 'Demand decreased' },
        {
          name: 'pumpFailed',
          label: 'Pump failed',
          payloadFields: [{ name: 'pump', label: 'Pump', type: 'enum', values: ['p1', 'p2', 'p3'] }],
        },
        {
          name: 'pumpRepaired',
          label: 'Pump repaired',
          payloadFields: [{ name: 'pump', label: 'Pump', type: 'enum', values: ['p1', 'p2', 'p3'] }],
        },
      ],
      outputs: [
        { name: 'pump1Lamp', label: 'Pump 1 running', initial: false },
        { name: 'pump2Lamp', label: 'Pump 2 running', initial: false },
        { name: 'pump3Lamp', label: 'Pump 3 running', initial: false },
      ],
      variables: [
        { name: 'demand', label: 'Demand level', type: 'number', initial: 0, min: 0, max: 6 },
        { name: 'failed1', label: 'Pump 1 failed', type: 'boolean', initial: false },
        { name: 'failed2', label: 'Pump 2 failed', type: 'boolean', initial: false },
        { name: 'failed3', label: 'Pump 3 failed', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Bands: 0 → none; 1–2 → first healthy; 3–4 → first two healthy; 5+ → all healthy.',
      'Failed pumps are skipped automatically until repaired.',
    ],
    acceptance: [
      'Pumps engage and drop by demand band',
      'A duty pump failure hands over to the next healthy pump',
      'Repairs return pumps to the rotation in order',
      'Multiple failures still serve demand with the survivors',
    ],
    passScore: 700,
    parNodes: 33,
    hints: [
      'Resting states per running-set (8 combinations) with entry lamps; a hub recomputes the set after every demand/failure change.',
      'Failure flags are booleans set by payload-routed chains, then the hub branches demand band × flags.',
      'Demand decides how many healthy pumps run: none at zero, the first healthy one up to two, the first two up to four, and every healthy pump above that, always skipping failed pumps.',
    ],
    scenarios: [
      {
        name: 'Demand rises and falls',
        category: 'standard',
        events: [
          ev(10, 'demandUp'), ev(20, 'demandUp'), ev(30, 'demandUp'),
          ev(40, 'demandDown'), ev(50, 'demandDown'), ev(60, 'demandDown'),
        ],
        requirements: [
          { id: 'l66-pump2', text: 'Pump 2 assisted at demand 3 only', expectation: { kind: 'outputSequence', output: 'pump2Lamp', values: [true, false] } },
          { id: 'l66-pump1', text: 'Pump 1 ran while demand lasted', expectation: { kind: 'outputSequence', output: 'pump1Lamp', values: [true, false] } },
          { id: 'l66-demand', text: 'Demand back to zero', expectation: { kind: 'finalVar', variable: 'demand', op: '==', value: 0 } },
          { id: 'l66-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Duty fails, standby takes over',
        category: 'edge',
        events: [
          ev(10, 'demandUp'),
          ev(20, 'pumpFailed', { pump: 'p1' }),
          ev(40, 'pumpRepaired', { pump: 'p1' }),
        ],
        requirements: [
          { id: 'l66-edge-p1', text: 'Pump 1 ran, failed out, returned after repair', expectation: { kind: 'outputSequence', output: 'pump1Lamp', values: [true, false, true] } },
          { id: 'l66-edge-p2', text: 'Pump 2 covered during the repair', expectation: { kind: 'outputSequence', output: 'pump2Lamp', values: [true, false] } },
          { id: 'l66-edge-demand', text: 'Demand held at 1', expectation: { kind: 'finalVar', variable: 'demand', op: '==', value: 1 } },
          { id: 'l66-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Mid-demand failure brings in pump 3',
        category: 'recovery',
        events: [
          ev(10, 'demandUp'), ev(20, 'demandUp'), ev(30, 'demandUp'),
          ev(40, 'pumpFailed', { pump: 'p1' }),
          ev(50, 'demandDown'),
          ev(60, 'pumpRepaired', { pump: 'p1' }),
        ],
        requirements: [
          { id: 'l66-rec-p3', text: 'Pump 3 joined, then dropped off', expectation: { kind: 'outputSequence', output: 'pump3Lamp', values: [true, false] } },
          { id: 'l66-rec-p1', text: 'Pump 1 returned after repair', expectation: { kind: 'outputSequence', output: 'pump1Lamp', values: [true, false, true] } },
          { id: 'l66-rec-demand', text: 'Demand at 2', expectation: { kind: 'finalVar', variable: 'demand', op: '==', value: 2 } },
          { id: 'l66-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Survivors carry peak demand',
        category: 'safety',
        events: [
          ev(10, 'demandUp'), ev(20, 'demandUp'), ev(30, 'demandUp'),
          ev(40, 'pumpFailed', { pump: 'p1' }),
          ev(50, 'pumpFailed', { pump: 'p2' }),
          ev(60, 'demandUp'), ev(70, 'demandUp'),
          ev(80, 'pumpRepaired', { pump: 'p2' }),
        ],
        requirements: [
          { id: 'l66-safe-demand', text: 'Demand still tracked at 5', expectation: { kind: 'finalVar', variable: 'demand', op: '==', value: 5 } },
          { id: 'l66-safe-p3', text: 'Pump 3 running at the end', expectation: { kind: 'outputAtEnd', output: 'pump3Lamp', value: true } },
          { id: 'l66-safe-p2', text: 'Pump 2 returned after repair', expectation: { kind: 'outputSequence', output: 'pump2Lamp', values: [true, false, true] } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 67,
    title: 'Airport baggage routing',
    certification: 7,
    endResult: 'Bags queue per chute, sort by priority, and misroutes go to recheck.',
    steps: ['Bags queue by destination A/B/C', 'Sorter serves A, then B, then C', 'Misroute → recheck (8 ticks) → re-sort'],
    description:
      'A baggage sorter with three chutes: arriving bags join their destination queue (A, B, or C). Whenever the sorter is free it takes the highest-priority queued chute (A first) and sorts for 10 ticks with that chute\'s lamp lit. A misroute sensor diverts the bag to recheck — alarm lamp on for 8 ticks, bag returned to its queue — after which sorting resumes by the same priority.',
    catalogs: {
      events: [
        {
          name: 'bagArrived',
          label: 'Bag arrived',
          payloadFields: [{ name: 'dest', label: 'Destination', type: 'enum', values: ['A', 'B', 'C'] }],
        },
        { name: 'misrouteDetected', label: 'Misroute detected' },
        timerEvent(['sort', 'recheck']),
      ],
      outputs: [
        { name: 'chuteALamp', label: 'Sorting to A', initial: false },
        { name: 'chuteBLamp', label: 'Sorting to B', initial: false },
        { name: 'chuteCLamp', label: 'Sorting to C', initial: false },
        { name: 'alarmLamp', label: 'Misroute recheck', initial: false },
      ],
      variables: [
        { name: 'qA', label: 'Bags for A', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'qB', label: 'Bags for B', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'qC', label: 'Bags for C', type: 'number', initial: 0, min: 0, max: 20 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'One bag sorts at a time (10 ticks); priority A > B > C applies when the sorter becomes free.',
      'A misrouted bag returns to its destination queue after an 8-tick recheck.',
    ],
    acceptance: [
      'Bags route to their correct chutes in turn',
      'Same-chute bags sort back to back',
      'A misroute alarms, rechecks, and re-sorts the bag',
      'Chute lamps never conflict',
    ],
    passScore: 700,
    parNodes: 20,
    hints: [
      'Per-destination queue counters; the free sorter picks by priority conditions on the counters.',
      'Sorting states decrement their queue on entry; recheck states increment it back on entry.',
      'Arrivals queue by destination; free sorters take the highest-priority non-empty destination, otherwise the current sort holds; a misroute schedules an eight-tick recheck.',
    ],
    scenarios: [
      {
        name: 'Bags to A and B in turn',
        category: 'standard',
        events: [ev(10, 'bagArrived', { dest: 'A' }), ev(30, 'bagArrived', { dest: 'B' })],
        requirements: [
          { id: 'l67-chuteA', text: 'Chute A sorted', expectation: { kind: 'outputSequence', output: 'chuteALamp', values: [true, false] } },
          { id: 'l67-chuteB', text: 'Chute B sorted', expectation: { kind: 'outputSequence', output: 'chuteBLamp', values: [true, false] } },
          { id: 'l67-neverC', text: 'Chute C never used', expectation: { kind: 'neverOutput', output: 'chuteCLamp', value: true } },
          { id: 'l67-queues', text: 'Queues drained', expectation: { kind: 'finalVar', variable: 'qA', op: '==', value: 0 } },
          { id: 'l67-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Two bags, same chute',
        category: 'edge',
        events: [ev(10, 'bagArrived', { dest: 'B' }), ev(12, 'bagArrived', { dest: 'B' })],
        requirements: [
          { id: 'l67-edge-chuteB', text: 'Chute B sorted back to back', expectation: { kind: 'outputSequence', output: 'chuteBLamp', values: [true, false] } },
          { id: 'l67-edge-qB', text: 'B queue drained', expectation: { kind: 'finalVar', variable: 'qB', op: '==', value: 0 } },
          { id: 'l67-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Misroute rechecked and re-sorted',
        category: 'recovery',
        events: [ev(10, 'bagArrived', { dest: 'A' }), ev(15, 'misrouteDetected')],
        requirements: [
          { id: 'l67-rec-alarm', text: 'Alarm shown during recheck, then cleared', expectation: { kind: 'outputSequence', output: 'alarmLamp', values: [true, false] } },
          { id: 'l67-rec-chuteA', text: 'Chute A sorted, interrupted, resumed', expectation: { kind: 'outputSequence', output: 'chuteALamp', values: [true, false, true, false] } },
          { id: 'l67-rec-qA', text: 'Bag eventually sorted', expectation: { kind: 'finalVar', variable: 'qA', op: '==', value: 0 } },
          { id: 'l67-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Alarm only in recheck',
        category: 'safety',
        events: [ev(10, 'bagArrived', { dest: 'A' }), ev(15, 'misrouteDetected')],
        requirements: [
          { id: 'l67-safe-alarm', text: 'Alarm never lit with a chute lamp', expectation: { kind: 'invariant', guard: notBoth('alarmLamp', 'chuteALamp') } },
          { id: 'l67-safe-chutes', text: 'Chute lamps never conflict', expectation: { kind: 'invariant', guard: notBoth('chuteALamp', 'chuteBLamp') } },
          { id: 'l67-safe-qA', text: 'Bag sorted after recheck', expectation: { kind: 'finalVar', variable: 'qA', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 68,
    title: 'Multi-conveyor mine',
    certification: 7,
    endResult: 'Material flows stage to stage; a blocked crusher halts the line safely.',
    steps: ['Deposit at stage 1', 'Stage cycles 10 ticks each, downstream first', 'Crusher blockage halts everything'],
    description:
      'A mine with three conveyor stages feeding a crusher: deposited material enters buffer 1; each stage runs 10 ticks to move one unit downstream (buffer 2, buffer 3, then crushed). The coordinator always drains the furthest-downstream stage first, and stages 1–2 pause while their downstream buffer holds 3 units. A crusher-blockage signal halts the whole line (halt lamp, timers cancelled) until the blockage is cleared; deposits during the halt still accumulate in buffer 1.',
    catalogs: {
      events: [
        { name: 'materialDeposited', label: 'Material deposited' },
        { name: 'crusherBlocked', label: 'Crusher blocked' },
        { name: 'clearBlockage', label: 'Blockage cleared' },
        timerEvent(['stage']),
      ],
      outputs: [
        { name: 'stage1Lamp', label: 'Stage 1 running', initial: false },
        { name: 'stage2Lamp', label: 'Stage 2 running', initial: false },
        { name: 'stage3Lamp', label: 'Stage 3 running', initial: false },
        { name: 'haltLamp', label: 'Line halted', initial: false },
      ],
      variables: [
        { name: 'buf1', label: 'Buffer 1 units', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'buf2', label: 'Buffer 2 units', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'buf3', label: 'Buffer 3 units', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'processed', label: 'Units crushed', type: 'number', initial: 0, min: 0, max: 50 },
        { name: 'halted', label: 'Line halted', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Downstream drains first; upstream stages pause while the next buffer holds 3 units.',
      'A crusher blockage halts all stages until cleared; deposits still accumulate.',
    ],
    acceptance: [
      'Deposited material flows through all stages to the crusher',
      'A burst of deposits drains completely in order',
      'A crusher blockage halts the line and resumes on clearing',
      'Buffer 3 never exceeds its 3-unit limit',
    ],
    passScore: 700,
    parNodes: 24,
    hints: [
      'One shared stage timer restarted per stage entry; the hub routes by buffer levels after every transfer/deposit.',
      'The halted flag is checked first in routing — deposits during a halt land back in the halted state.',
      'Deposits fill the first buffer; a halt stops the line, otherwise the line runs the furthest stage that has material and room; each stage expiry moves one unit onward.',
    ],
    scenarios: [
      {
        name: 'Three units flow through',
        category: 'standard',
        events: [ev(10, 'materialDeposited'), ev(50, 'materialDeposited'), ev(90, 'materialDeposited')],
        requirements: [
          { id: 'l68-processed', text: 'All three units crushed', expectation: { kind: 'finalVar', variable: 'processed', op: '==', value: 3 } },
          { id: 'l68-buf1', text: 'Buffer 1 drained', expectation: { kind: 'finalVar', variable: 'buf1', op: '==', value: 0 } },
          { id: 'l68-stage1', text: 'Stage 1 ran', expectation: { kind: 'outputSequence', output: 'stage1Lamp', values: [true, false] } },
          { id: 'l68-nohalt', text: 'Line never halted', expectation: { kind: 'neverOutput', output: 'haltLamp', value: true } },
          { id: 'l68-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Burst of five drains',
        category: 'edge',
        events: [
          ev(10, 'materialDeposited'), ev(12, 'materialDeposited'), ev(14, 'materialDeposited'),
          ev(16, 'materialDeposited'), ev(18, 'materialDeposited'),
        ],
        requirements: [
          { id: 'l68-edge-processed', text: 'All five units crushed', expectation: { kind: 'finalVar', variable: 'processed', op: '==', value: 5 } },
          { id: 'l68-edge-buf3', text: 'Buffer 3 drained', expectation: { kind: 'finalVar', variable: 'buf3', op: '==', value: 0 } },
          { id: 'l68-edge-handles', text: 'Every deposit handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Crusher blockage halts and clears',
        category: 'recovery',
        events: [
          ev(10, 'materialDeposited'),
          ev(25, 'crusherBlocked'),
          ev(35, 'materialDeposited'),
          ev(50, 'clearBlockage'),
        ],
        requirements: [
          { id: 'l68-rec-halt', text: 'Halt lamp shown, then cleared', expectation: { kind: 'outputSequence', output: 'haltLamp', values: [true, false] } },
          { id: 'l68-rec-processed', text: 'Both units eventually crushed', expectation: { kind: 'finalVar', variable: 'processed', op: '==', value: 2 } },
          { id: 'l68-rec-buf1', text: 'Buffers drained', expectation: { kind: 'finalVar', variable: 'buf1', op: '==', value: 0 } },
          { id: 'l68-rec-handles', text: 'Deposit during halt handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Buffers stay within limits',
        category: 'safety',
        events: [
          ev(10, 'materialDeposited'), ev(20, 'materialDeposited'), ev(30, 'materialDeposited'),
          ev(40, 'materialDeposited'), ev(50, 'materialDeposited'), ev(60, 'materialDeposited'),
        ],
        requirements: [
          { id: 'l68-safe-buf3', text: 'Buffer 3 never exceeds 3 units', expectation: { kind: 'invariant', guard: varCmp('buf3', '<=', 3) } },
          { id: 'l68-safe-processed', text: 'All six units crushed', expectation: { kind: 'finalVar', variable: 'processed', op: '==', value: 6 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 69,
    title: 'Multi-zone climate control',
    certification: 7,
    endResult: 'Two zones get heat at a time by priority; failed sensors are excluded.',
    steps: ['Zone demand on/off per zone', 'Allocate 2 heat slots A > B > C', 'Sensor failure excludes the zone'],
    description:
      'A building climate controller shares two heating units across three zones (A, B, C). Each zone signals demand on or off; the allocator grants heat to demanding, sensor-healthy zones in priority order A, then B, then C, holding at most two zones at once — a third demanding zone waits (wait lamp). A reported sensor failure excludes that zone from allocation (its fault lamp lights) until the sensor is repaired and reported healthy.',
    catalogs: {
      events: [
        {
          name: 'zoneCall',
          label: 'Zone demand changed',
          payloadFields: [
            { name: 'zone', label: 'Zone', type: 'enum', values: ['A', 'B', 'C'] },
            { name: 'active', label: 'Calling for heat', type: 'boolean' },
          ],
        },
        {
          name: 'sensorFailed',
          label: 'Sensor failed',
          payloadFields: [{ name: 'zone', label: 'Zone', type: 'enum', values: ['A', 'B', 'C'] }],
        },
        {
          name: 'sensorRepaired',
          label: 'Sensor repaired',
          payloadFields: [{ name: 'zone', label: 'Zone', type: 'enum', values: ['A', 'B', 'C'] }],
        },
      ],
      outputs: [
        { name: 'heatALamp', label: 'Zone A heated', initial: false },
        { name: 'heatBLamp', label: 'Zone B heated', initial: false },
        { name: 'heatCLamp', label: 'Zone C heated', initial: false },
        { name: 'waitLamp', label: 'A zone is waiting', initial: false },
        { name: 'faultALamp', label: 'Sensor A fault', initial: false },
        { name: 'faultBLamp', label: 'Sensor B fault', initial: false },
        { name: 'faultCLamp', label: 'Sensor C fault', initial: false },
      ],
      variables: [
        { name: 'demandA', label: 'Zone A demand', type: 'boolean', initial: false },
        { name: 'demandB', label: 'Zone B demand', type: 'boolean', initial: false },
        { name: 'demandC', label: 'Zone C demand', type: 'boolean', initial: false },
        { name: 'faultA', label: 'Sensor A failed', type: 'boolean', initial: false },
        { name: 'faultB', label: 'Sensor B failed', type: 'boolean', initial: false },
        { name: 'faultC', label: 'Sensor C failed', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'At most two zones heated; priority A > B > C among demanding, healthy zones.',
      'A failed sensor excludes its zone until repaired; heated zones never include a faulted one.',
    ],
    acceptance: [
      'Two demanding zones are heated together',
      'A third demanding zone waits until a slot frees',
      'A sensor failure excludes its zone and reallocates capacity',
      'Repair restores the zone to the priority order',
    ],
    passScore: 700,
    parNodes: 48,
    hints: [
      'Eligibility is demand ∧ ¬fault per zone — encode it in chained AND conditions from the hub.',
      'Resting states per heated-set (including waiting variants) set all lamps on entry; fault lamps are set by the fault/repair paths themselves.',
      'Each event updates the zone flags; the machine rests in the combination of active zones that matches the eligible pairs, adding a wait state when the third zone is also requested.',
    ],
    scenarios: [
      {
        name: 'Two zones share heat',
        category: 'standard',
        events: [
          ev(10, 'zoneCall', { zone: 'A', active: true }),
          ev(20, 'zoneCall', { zone: 'B', active: true }),
          ev(40, 'zoneCall', { zone: 'A', active: false }),
          ev(60, 'zoneCall', { zone: 'B', active: false }),
        ],
        requirements: [
          { id: 'l69-heatA', text: 'Zone A heated, then released', expectation: { kind: 'outputSequence', output: 'heatALamp', values: [true, false] } },
          { id: 'l69-heatB', text: 'Zone B heated, then released', expectation: { kind: 'outputSequence', output: 'heatBLamp', values: [true, false] } },
          { id: 'l69-nowait', text: 'Nobody waited', expectation: { kind: 'neverOutput', output: 'waitLamp', value: true } },
          { id: 'l69-demands', text: 'All demands off', expectation: { kind: 'finalVar', variable: 'demandA', op: '==', value: false } },
          { id: 'l69-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Third zone waits for capacity',
        category: 'edge',
        events: [
          ev(10, 'zoneCall', { zone: 'A', active: true }),
          ev(20, 'zoneCall', { zone: 'B', active: true }),
          ev(30, 'zoneCall', { zone: 'C', active: true }),
          ev(50, 'zoneCall', { zone: 'A', active: false }),
          ev(70, 'zoneCall', { zone: 'C', active: false }),
          ev(80, 'zoneCall', { zone: 'B', active: false }),
        ],
        requirements: [
          { id: 'l69-edge-wait', text: 'Wait lamp while C was locked out', expectation: { kind: 'outputSequence', output: 'waitLamp', values: [true, false] } },
          { id: 'l69-edge-heatC', text: 'Zone C heated after A released', expectation: { kind: 'outputSequence', output: 'heatCLamp', values: [true, false] } },
          { id: 'l69-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Sensor fault excludes zone A',
        category: 'recovery',
        events: [
          ev(10, 'zoneCall', { zone: 'A', active: true }),
          ev(20, 'zoneCall', { zone: 'B', active: true }),
          ev(30, 'sensorFailed', { zone: 'A' }),
          ev(40, 'zoneCall', { zone: 'C', active: true }),
          ev(60, 'sensorRepaired', { zone: 'A' }),
          ev(80, 'zoneCall', { zone: 'B', active: false }),
        ],
        requirements: [
          { id: 'l69-rec-fault', text: 'Sensor fault shown, then cleared', expectation: { kind: 'outputSequence', output: 'faultALamp', values: [true, false] } },
          { id: 'l69-rec-heatC', text: 'Zone C heated, displaced by A\'s return, heated again', expectation: { kind: 'outputSequence', output: 'heatCLamp', values: [true, false, true] } },
          { id: 'l69-rec-faultA', text: 'Sensor A healthy at the end', expectation: { kind: 'finalVar', variable: 'faultA', op: '==', value: false } },
          { id: 'l69-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Faulted zone excluded',
        category: 'safety',
        events: [
          ev(10, 'zoneCall', { zone: 'A', active: true }),
          ev(20, 'sensorFailed', { zone: 'A' }),
          ev(30, 'zoneCall', { zone: 'B', active: true }),
        ],
        requirements: [
          { id: 'l69-safe-fault', text: 'Sensor A stays faulted', expectation: { kind: 'finalVar', variable: 'faultA', op: '==', value: true } },
          { id: 'l69-safe-heatA', text: 'Zone A not heated while faulted', expectation: { kind: 'outputAtEnd', output: 'heatALamp', value: false } },
          { id: 'l69-safe-heatB', text: 'Zone B heated instead', expectation: { kind: 'outputAtEnd', output: 'heatBLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 70,
    title: 'Distributed production facility',
    certification: 7,
    endResult: 'Two cells share a parts pool and one shipping dock, and recover from breakdowns.',
    steps: ['Parts delivered (+3) enter the pool', 'Idle cells draw parts and process (15 ticks)', 'Finished cells ship through the single dock (8 ticks)'],
    description:
      'A small distributed facility: two production cells draw parts from a shared pool (a delivery adds 3), process for 15 ticks, then ship through the single loading dock (8 ticks per shipment, one cell at a time — a finished cell waits holding its unit while the dock is busy). A cell breakdown takes it offline (cancelling its timers and freeing the dock if it was shipping) until repaired. A hub coordinator re-evaluates shipping before new work after every event.',
    catalogs: {
      events: [
        { name: 'partsDelivered', label: 'Parts delivered (+3)' },
        {
          name: 'cellDown',
          label: 'Cell breakdown',
          payloadFields: [{ name: 'cell', label: 'Cell', type: 'enum', values: ['cell1', 'cell2'] }],
        },
        {
          name: 'cellUp',
          label: 'Cell repaired',
          payloadFields: [{ name: 'cell', label: 'Cell', type: 'enum', values: ['cell1', 'cell2'] }],
        },
        timerEvent(['proc1', 'proc2', 'ship1', 'ship2']),
      ],
      outputs: [
        { name: 'cell1Lamp', label: 'Cell 1 active', initial: false },
        { name: 'cell2Lamp', label: 'Cell 2 active', initial: false },
        { name: 'dockLamp', label: 'Dock in use', initial: false },
      ],
      variables: [
        { name: 'parts', label: 'Parts in pool', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'produced', label: 'Units shipped', type: 'number', initial: 0, min: 0, max: 50 },
        { name: 'dockBusy', label: 'Dock occupied', type: 'boolean', initial: false },
        { name: 'phase1', label: 'Cell 1 phase', type: 'enum', initial: 'idle', values: ['idle', 'processing', 'holding', 'shipping', 'offline'] },
        { name: 'phase2', label: 'Cell 2 phase', type: 'enum', initial: 'idle', values: ['idle', 'processing', 'holding', 'shipping', 'offline'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'One dock shipment at a time; finished cells wait holding until the dock frees.',
      'Processing consumes 1 part at start; shipping increments the produced count on completion.',
    ],
    acceptance: [
      'Delivered parts keep both cells producing and shipping',
      'The dock serializes shipments from both cells',
      'A flooded pool drains completely through the facility',
      'A broken cell is skipped and returns after repair',
    ],
    passScore: 700,
    parNodes: 38,
    hints: [
      'One hub state; per-cell phase variables carry what the hub lamps cannot; timers are named per cell and phase.',
      'Evaluate shipping before starting new work — a holding cell claims a free dock ahead of idle cells taking parts.',
      'Each event updates the phases and part counts; a held finished product ships when the dock is free, and idle time processes new parts, while timer expiry is routed by the timer name.',
    ],
    scenarios: [
      {
        name: 'Parts flow through both cells',
        category: 'standard',
        events: [ev(10, 'partsDelivered')],
        requirements: [
          { id: 'l70-produced', text: 'Three units shipped (one per part, cells recycle)', expectation: { kind: 'finalVar', variable: 'produced', op: '==', value: 3 } },
          { id: 'l70-parts', text: 'Pool drained', expectation: { kind: 'finalVar', variable: 'parts', op: '==', value: 0 } },
          { id: 'l70-dock', text: 'Dock used in turns', expectation: { kind: 'outputSequence', output: 'dockLamp', values: [true, false] } },
          { id: 'l70-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Pool floods and drains',
        category: 'edge',
        events: [ev(10, 'partsDelivered'), ev(20, 'partsDelivered')],
        requirements: [
          { id: 'l70-edge-produced', text: 'All six parts became shipments', expectation: { kind: 'finalVar', variable: 'produced', op: '==', value: 6 } },
          { id: 'l70-edge-parts', text: 'Pool drained', expectation: { kind: 'finalVar', variable: 'parts', op: '==', value: 0 } },
          { id: 'l70-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Cell 1 breaks down and returns',
        category: 'recovery',
        events: [
          ev(10, 'partsDelivered'),
          ev(15, 'cellDown', { cell: 'cell1' }),
          ev(30, 'cellUp', { cell: 'cell1' }),
          ev(50, 'cellDown', { cell: 'cell2' }),
          ev(70, 'cellUp', { cell: 'cell2' }),
        ],
        requirements: [
          { id: 'l70-rec-produced', text: 'Two units shipped despite the breakdowns', expectation: { kind: 'finalVar', variable: 'produced', op: '==', value: 2 } },
          { id: 'l70-rec-parts', text: 'Pool drained (the broken cell\'s part was lost)', expectation: { kind: 'finalVar', variable: 'parts', op: '==', value: 0 } },
          { id: 'l70-rec-cell1', text: 'Cell 1 ran, broke, ran again', expectation: { kind: 'outputSequence', output: 'cell1Lamp', values: [true, false, true, false] } },
          { id: 'l70-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Dock lamp matches dock booking',
        category: 'safety',
        events: [ev(10, 'partsDelivered')],
        requirements: [
          { id: 'l70-safe-dock', text: 'Dock lamp only lit while dock booked', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('dockLamp') }, varCmp('dockBusy', '==', true)] } } },
          { id: 'l70-safe-produced', text: 'Three units shipped', expectation: { kind: 'finalVar', variable: 'produced', op: '==', value: 3 } },
          { id: 'l70-safe-parts', text: 'Pool drained', expectation: { kind: 'finalVar', variable: 'parts', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];