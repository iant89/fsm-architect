/**
 * Certification 08 — Advanced Control (Levels 71–80).
 *
 * Focus (spec §13): priority, preemption, interlocks, arbitration, and
 * complex guards. The coordination patterns from Certification 07 carry
 * over — counter/flag updates land in a resting hub before conditions
 * branch on them, per-resource timers are chosen by payload, and lamps
 * are kept consistent with the variables that back them at every state
 * boundary — now layered with priority queues, override interlocks,
 * demand-band allocation, and latched safety states. Where a system is
 * too large for one honest EFSM, the level text states the simplification
 * plainly (as Certification 07 Level 63 did for its elevator bank).
 *
 * Contracts remain purely behavioral (§10.2): any topology that arbitrates
 * the same way passes.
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

export const CERT08_LEVELS: LevelDef[] = [
  {
    id: 71,
    title: 'Priority elevator dispatch',
    certification: 8,
    endResult: 'Emergency calls jump the queue and are served before waiting normal calls.',
    steps: ['Call button carries a priority (normal / emergency)', 'A primary, B covers while A is busy', 'Emergency pending is served before normal pending', 'Travel 15 ticks, doors 5 ticks'],
    description:
      'The two-car bank from Certification 07 gains call priorities: every call button press is either normal or emergency. As before, one car is committed at a time — A primary, B covering while A is busy (moving or doors open) — but unassigned calls now wait in two depth-1 slots, one per class (the latest call of each class wins its slot). Whenever a car is assigned, the emergency slot is served before the normal slot, so an emergency raised during a busy bank jumps ahead of a waiting normal call. Travel takes 15 ticks, doors 5; positions register when a trip is dispatched.',
    catalogs: {
      events: [
        {
          name: 'callButton',
          label: 'Call button pressed',
          payloadFields: [
            { name: 'floor', label: 'Floor', type: 'number' },
            { name: 'priority', label: 'Priority', type: 'enum', values: ['normal', 'emergency'] },
          ],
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
        { name: 'callFloor', label: 'Assigned call floor (0–2)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'emergFloor', label: 'Pending emergency floor (0–2)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'normFloor', label: 'Pending normal floor (0–2)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'hasEmerg', label: 'Emergency call waiting', type: 'boolean', initial: false },
        { name: 'hasNorm', label: 'Normal call waiting', type: 'boolean', initial: false },
        { name: 'busyCar', label: 'Committed car', type: 'enum', initial: 'none', values: ['none', 'A', 'B'] },
        { name: 'phase', label: 'Active trip phase', type: 'enum', initial: 'idle', values: ['idle', 'moving', 'doors'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'One committed car at a time: A primary, B covers while A is busy; a new call is assigned to B only while A is committed.',
      'Waiting calls keep one slot per class; the emergency slot is always served first. Travel 15, doors 5.',
    ],
    acceptance: [
      'A lone normal call is served by car A end to end',
      'A second call is covered by car B while A travels',
      'An emergency call jumps ahead of a waiting normal call',
      'The two car lamps are never lit together',
    ],
    passScore: 720,
    parNodes: 36,
    hints: [
      "Calls carry a priority class; the controller must remember the newest pending call of each class until a car serves it.",
      "Decide which floor to send from the remembered calls, then whether a free car is dispatched or the call stays waiting.",
      "A call updates the waiting set by class; an emergency pending call is served before a normal one; a busy car takes the other car or keeps the call queued.",
    ],
    scenarios: [
      {
        name: 'Car A serves a lone normal call',
        category: 'standard',
        events: [ev(10, 'callButton', { floor: 2, priority: 'normal' })],
        requirements: [
          { id: 'l71-carA', text: 'Car A travelled then stopped', expectation: { kind: 'outputSequence', output: 'carALamp', values: [true, false] } },
          { id: 'l71-doorsA', text: 'Car A doors opened and closed', expectation: { kind: 'outputSequence', output: 'doorsLampA', values: [true, false] } },
          { id: 'l71-posA', text: 'Car A registered at floor 2', expectation: { kind: 'finalVar', variable: 'posA', op: '==', value: 1 } },
          { id: 'l71-posB', text: 'Car B untouched', expectation: { kind: 'finalVar', variable: 'posB', op: '==', value: 0 } },
          { id: 'l71-idle', text: 'Bank idle at the end', expectation: { kind: 'outputAtEnd', output: 'idleLamp', value: true } },
          { id: 'l71-handles', text: 'Every call handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'B covers, emergency queued then taken',
        category: 'edge',
        events: [
          ev(10, 'callButton', { floor: 3, priority: 'normal' }),
          ev(12, 'callButton', { floor: 2, priority: 'normal' }),
          ev(28, 'callButton', { floor: 1, priority: 'emergency' }),
        ],
        requirements: [
          { id: 'l71-edge-carA', text: 'Car A ran the first trip, then the emergency', expectation: { kind: 'outputSequence', output: 'carALamp', values: [true, false, true, false] } },
          { id: 'l71-edge-carB', text: 'Car B covered the second call', expectation: { kind: 'outputSequence', output: 'carBLamp', values: [true] } },
          { id: 'l71-edge-doorsB', text: 'Car B doors ran', expectation: { kind: 'outputSequence', output: 'doorsLampB', values: [true, false] } },
          { id: 'l71-edge-posA', text: 'Car A ended at the emergency floor', expectation: { kind: 'finalVar', variable: 'posA', op: '==', value: 0 } },
          { id: 'l71-edge-posB', text: 'Car B ended at floor 2', expectation: { kind: 'finalVar', variable: 'posB', op: '==', value: 1 } },
          { id: 'l71-edge-handles', text: 'Every call handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Emergency jumps the normal queue',
        category: 'recovery',
        events: [
          ev(10, 'callButton', { floor: 3, priority: 'normal' }),
          ev(12, 'callButton', { floor: 2, priority: 'normal' }),
          ev(14, 'callButton', { floor: 1, priority: 'normal' }),
          ev(16, 'callButton', { floor: 3, priority: 'emergency' }),
        ],
        requirements: [
          { id: 'l71-rec-posA', text: 'Emergency matched A at floor 3, then A took the normal floor 1', expectation: { kind: 'finalVar', variable: 'posA', op: '==', value: 0 } },
          { id: 'l71-rec-posB', text: 'Car B served floor 2', expectation: { kind: 'finalVar', variable: 'posB', op: '==', value: 1 } },
          { id: 'l71-rec-emerg', text: 'No emergency left waiting', expectation: { kind: 'finalVar', variable: 'hasEmerg', op: '==', value: false } },
          { id: 'l71-rec-norm', text: 'No normal call left waiting', expectation: { kind: 'finalVar', variable: 'hasNorm', op: '==', value: false } },
          { id: 'l71-rec-handles', text: 'Every call handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Cars never travel together',
        category: 'safety',
        events: [
          ev(10, 'callButton', { floor: 3, priority: 'normal' }),
          ev(12, 'callButton', { floor: 2, priority: 'normal' }),
          ev(14, 'callButton', { floor: 1, priority: 'emergency' }),
        ],
        requirements: [
          { id: 'l71-safe', text: 'Car lamps never lit together', expectation: { kind: 'invariant', guard: notBoth('carALamp', 'carBLamp') } },
          { id: 'l71-safe-doors', text: 'Door lamps never lit together', expectation: { kind: 'invariant', guard: notBoth('doorsLampA', 'doorsLampB') } },
          { id: 'l71-safe-posA', text: 'Car A ended at the emergency floor', expectation: { kind: 'finalVar', variable: 'posA', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 72,
    title: 'Operator override machine',
    certification: 8,
    endResult: 'Authorized operators can take manual control; faults interlock the override.',
    steps: ['Automatic mode runs the machine', 'Authorized override → manual; fault blocks it', 'Release (or reset) restores automatic control'],
    description:
      'A machine runs automatically until an operator takes over. An override request carries an authorized flag: authorized requests switch the machine from automatic to manual (where manual start/stop drive the running lamp); unauthorized requests — and any request while a fault is active — are refused, lighting the denied lamp and counting the refusal. A fault signal from any mode cuts running power and latches the fault state; only resetPressed returns to automatic, after which overrides are accepted again. Releasing the override hands control back to automatic.',
    catalogs: {
      events: [
        {
          name: 'overrideRequested',
          label: 'Override requested',
          payloadFields: [{ name: 'authorized', label: 'Authorized', type: 'boolean' }],
        },
        { name: 'overrideRelease', label: 'Override released' },
        { name: 'manualStart', label: 'Manual start' },
        { name: 'manualStop', label: 'Manual stop' },
        { name: 'faultSignal', label: 'Fault signal' },
        { name: 'resetPressed', label: 'Reset pressed' },
      ],
      outputs: [
        { name: 'autoLamp', label: 'Automatic mode', initial: false },
        { name: 'manualLamp', label: 'Manual mode', initial: false },
        { name: 'runningLamp', label: 'Machine running', initial: false },
        { name: 'deniedLamp', label: 'Override denied', initial: false },
        { name: 'faultLamp', label: 'Fault active', initial: false },
      ],
      variables: [
        { name: 'mode', label: 'Control mode', type: 'enum', initial: 'auto', values: ['auto', 'manual', 'fault'] },
        { name: 'overrides', label: 'Accepted overrides', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'denials', label: 'Denied overrides', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'manualRunning', label: 'Manual run requested', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Overrides are accepted only when authorized and no fault is active.',
      'A fault cuts running power in every mode until reset.',
    ],
    acceptance: [
      'Authorized override switches auto → manual → auto',
      'Unauthorized override is denied and counted',
      'A fault blocks override until reset',
      'Running never coincides with fault',
    ],
    passScore: 720,
    parNodes: 26,
    hints: [
      "The system is always in exactly one operating mode, and mode changes are driven by events including denials.",
      "Authorization must be checked before switching modes; faults take priority from any state, and reset always returns to automatic.",
      "An override request switches mode only when authorized; a denied request is counted and reported without changing mode; a fault moves to faulted from anywhere.",
    ],
    scenarios: [
      {
        name: 'Authorized override round-trip',
        category: 'standard',
        events: [ev(10, 'overrideRequested', { authorized: true }), ev(30, 'overrideRelease')],
        requirements: [
          { id: 'l72-auto', text: 'Automatic, manual, automatic again', expectation: { kind: 'outputSequence', output: 'autoLamp', values: [false, true] } },
          { id: 'l72-manual', text: 'Manual shown then released', expectation: { kind: 'outputSequence', output: 'manualLamp', values: [true, false] } },
          { id: 'l72-overrides', text: 'One accepted override', expectation: { kind: 'finalVar', variable: 'overrides', op: '==', value: 1 } },
          { id: 'l72-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Unauthorized denied, then authorized',
        category: 'edge',
        events: [
          ev(10, 'overrideRequested', { authorized: false }),
          ev(20, 'overrideRequested', { authorized: true }),
          ev(40, 'overrideRelease'),
        ],
        requirements: [
          { id: 'l72-edge-denied', text: 'Denial shown then cleared', expectation: { kind: 'outputSequence', output: 'deniedLamp', values: [true, false] } },
          { id: 'l72-edge-denials', text: 'One denial counted', expectation: { kind: 'finalVar', variable: 'denials', op: '==', value: 1 } },
          { id: 'l72-edge-overrides', text: 'One accepted override', expectation: { kind: 'finalVar', variable: 'overrides', op: '==', value: 1 } },
          { id: 'l72-edge-auto', text: 'Automatic at the end', expectation: { kind: 'outputAtEnd', output: 'autoLamp', value: true } },
          { id: 'l72-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fault blocks override until reset',
        category: 'recovery',
        events: [
          ev(15, 'faultSignal'),
          ev(25, 'overrideRequested', { authorized: true }),
          ev(35, 'resetPressed'),
          ev(45, 'overrideRequested', { authorized: true }),
        ],
        requirements: [
          { id: 'l72-rec-fault', text: 'Fault shown, then cleared by reset', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l72-rec-denials', text: 'The faulted override was refused', expectation: { kind: 'finalVar', variable: 'denials', op: '==', value: 1 } },
          { id: 'l72-rec-overrides', text: 'The post-reset override was accepted', expectation: { kind: 'finalVar', variable: 'overrides', op: '==', value: 1 } },
          { id: 'l72-rec-manual', text: 'Manual control at the end', expectation: { kind: 'outputAtEnd', output: 'manualLamp', value: true } },
          { id: 'l72-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fault during manual run cuts power',
        category: 'safety',
        events: [
          ev(10, 'overrideRequested', { authorized: true }),
          ev(15, 'manualStart'),
          ev(25, 'faultSignal'),
        ],
        requirements: [
          { id: 'l72-safe-run', text: 'Running never coincides with fault', expectation: { kind: 'invariant', guard: notBoth('runningLamp', 'faultLamp') } },
          { id: 'l72-safe-mode', text: 'Automatic and manual never coincide', expectation: { kind: 'invariant', guard: notBoth('autoLamp', 'manualLamp') } },
          { id: 'l72-safe-fault', text: 'Fault latched at the end', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l72-safe-notrun', text: 'Machine stopped at the end', expectation: { kind: 'outputAtEnd', output: 'runningLamp', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 73,
    title: 'Multi-pack battery manager',
    certification: 8,
    endResult: 'The weakest healthy pack charges next; defective packs are isolated.',
    steps: ['Charge ticks fill the selected pack (level 3 = full)', 'Selection: lowest level, healthy only, ties by pack order', 'Failures isolate a pack until repaired'],
    description:
      'Three battery packs (starting at levels 2, 0, and 1 of 3) share one charger. Each chargeTick raises the selected pack by one level; the manager always selects the weakest healthy pack, breaking ties toward the lower-numbered pack, and a pack at level 3 is full and skipped. A pack failure isolates that pack immediately — it is skipped until repaired — and the fault lamp shows while any pack is isolated. The manager re-selects after every tick, failure, and repair, so packs balance upward instead of one pack hogging the charger.',
    catalogs: {
      events: [
        { name: 'chargeTick', label: 'Charge tick' },
        {
          name: 'packFailed',
          label: 'Pack failed',
          payloadFields: [{ name: 'pack', label: 'Pack', type: 'enum', values: ['p1', 'p2', 'p3'] }],
        },
        {
          name: 'packRepaired',
          label: 'Pack repaired',
          payloadFields: [{ name: 'pack', label: 'Pack', type: 'enum', values: ['p1', 'p2', 'p3'] }],
        },
      ],
      outputs: [
        { name: 'charge1Lamp', label: 'Pack 1 charging', initial: false },
        { name: 'charge2Lamp', label: 'Pack 2 charging', initial: false },
        { name: 'charge3Lamp', label: 'Pack 3 charging', initial: false },
        { name: 'faultLamp', label: 'A pack is isolated', initial: false },
      ],
      variables: [
        { name: 'lvl1', label: 'Pack 1 level', type: 'number', initial: 2, min: 0, max: 3 },
        { name: 'lvl2', label: 'Pack 2 level', type: 'number', initial: 0, min: 0, max: 3 },
        { name: 'lvl3', label: 'Pack 3 level', type: 'number', initial: 1, min: 0, max: 3 },
        { name: 'failed1', label: 'Pack 1 failed', type: 'boolean', initial: false },
        { name: 'failed2', label: 'Pack 2 failed', type: 'boolean', initial: false },
        { name: 'failed3', label: 'Pack 3 failed', type: 'boolean', initial: false },
        { name: 'charging', label: 'Pack charging', type: 'enum', initial: 'p2', values: ['none', 'p1', 'p2', 'p3'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'One pack charges at a time; a full pack (level 3) is never selected.',
      'Failed packs are isolated and skipped until repaired.',
    ],
    acceptance: [
      'Packs balance upward, weakest first',
      'A failed pack is isolated and skipped',
      'Repair returns a pack to the rotation',
      'Only one pack ever charges at once',
    ],
    passScore: 720,
    parNodes: 24,
    hints: [
      "Charging is directed at exactly one healthy pack at a time, chosen from the current charge levels.",
      "Each charge tick advances the chosen pack and then re-evaluates which pack should receive the next tick.",
      "The next tick goes to the lowest healthy pack that is not yet full; when none qualifies, no pack is charging.",
    ],
    scenarios: [
      {
        name: 'Packs balance upward',
        category: 'standard',
        events: [ev(10, 'chargeTick'), ev(20, 'chargeTick'), ev(30, 'chargeTick')],
        requirements: [
          { id: 'l73-lvl2', text: 'Pack 2 caught up to level 2', expectation: { kind: 'finalVar', variable: 'lvl2', op: '==', value: 2 } },
          { id: 'l73-lvl3', text: 'Pack 3 caught up to level 2', expectation: { kind: 'finalVar', variable: 'lvl3', op: '==', value: 2 } },
          { id: 'l73-lvl1', text: 'Pack 1 not yet needed', expectation: { kind: 'finalVar', variable: 'lvl1', op: '==', value: 2 } },
          { id: 'l73-chg1', text: 'Pack 1 charging at the end', expectation: { kind: 'outputAtEnd', output: 'charge1Lamp', value: true } },
          { id: 'l73-chg2', text: 'Pack 2 charged, then handed over', expectation: { kind: 'outputSequence', output: 'charge2Lamp', values: [true, false] } },
          { id: 'l73-handles', text: 'Every tick handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Failed pack skipped',
        category: 'edge',
        events: [
          ev(5, 'packFailed', { pack: 'p2' }),
          ev(10, 'chargeTick'), ev(20, 'chargeTick'), ev(30, 'chargeTick'),
        ],
        requirements: [
          { id: 'l73-edge-lvl1', text: 'Pack 1 filled', expectation: { kind: 'finalVar', variable: 'lvl1', op: '==', value: 3 } },
          { id: 'l73-edge-lvl3', text: 'Pack 3 filled', expectation: { kind: 'finalVar', variable: 'lvl3', op: '==', value: 3 } },
          { id: 'l73-edge-chg2', text: 'Pack 2 never got to charge', expectation: { kind: 'neverOutput', output: 'charge2Lamp', value: true } },
          { id: 'l73-edge-chg3', text: 'Pack 3 charged around Pack 1', expectation: { kind: 'outputSequence', output: 'charge3Lamp', values: [true, false, true, false] } },
          { id: 'l73-edge-fault', text: 'Fault shown while isolated', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true] } },
          { id: 'l73-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Repair returns pack to rotation',
        category: 'recovery',
        events: [
          ev(5, 'packFailed', { pack: 'p3' }),
          ev(10, 'chargeTick'), ev(15, 'chargeTick'), ev(20, 'chargeTick'),
          ev(25, 'packRepaired', { pack: 'p3' }),
          ev(30, 'chargeTick'),
        ],
        requirements: [
          { id: 'l73-rec-lvl1', text: 'Pack 1 filled while Pack 3 was out', expectation: { kind: 'finalVar', variable: 'lvl1', op: '==', value: 3 } },
          { id: 'l73-rec-lvl3', text: 'Repaired Pack 3 resumed charging', expectation: { kind: 'finalVar', variable: 'lvl3', op: '==', value: 2 } },
          { id: 'l73-rec-fault', text: 'Fault shown, then cleared by the repair', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l73-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'One charger, survivors carry on',
        category: 'safety',
        events: [
          ev(5, 'packFailed', { pack: 'p1' }),
          ev(8, 'packFailed', { pack: 'p2' }),
          ev(10, 'chargeTick'), ev(15, 'chargeTick'),
        ],
        requirements: [
          { id: 'l73-safe-c12', text: 'Packs 1 and 2 never charge together', expectation: { kind: 'invariant', guard: notBoth('charge1Lamp', 'charge2Lamp') } },
          { id: 'l73-safe-c23', text: 'Packs 2 and 3 never charge together', expectation: { kind: 'invariant', guard: notBoth('charge2Lamp', 'charge3Lamp') } },
          { id: 'l73-safe-c13', text: 'Packs 1 and 3 never charge together', expectation: { kind: 'invariant', guard: notBoth('charge1Lamp', 'charge3Lamp') } },
          { id: 'l73-safe-lvl3', text: 'Pack 3 filled alone', expectation: { kind: 'finalVar', variable: 'lvl3', op: '==', value: 3 } },
          { id: 'l73-safe-chg3', text: 'Pack 3 charged and finished', expectation: { kind: 'outputSequence', output: 'charge3Lamp', values: [true, false] } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 74,
    title: 'Railway crossing controller',
    certification: 8,
    endResult: 'Road traffic yields to trains; the barrier verifies down before the train passes.',
    steps: ['Train detected → road lights red, securing 8 ticks', 'Barrier down → train passes → barrier up (6 ticks)', 'A train passing during securing clears without the barrier'],
    description:
      'A level crossing coordinates road and rail: road traffic has green until a train is detected, when the road lights turn red and an 8-tick securing phase runs. Only then does the barrier lower (barrier lamp on); the train passes, the barrier rises over 6 ticks, and road green is restored. A second train detected during raising sends the crossing straight back to securing. If a train somehow passes while the crossing is still securing, the sequence clears directly to raising without ever deploying the barrier. Completed crossings are counted.',
    catalogs: {
      events: [
        { name: 'trainDetected', label: 'Train detected' },
        { name: 'trainPassed', label: 'Train passed' },
        timerEvent(['secure', 'raise']),
      ],
      outputs: [
        { name: 'roadGreenLamp', label: 'Road green', initial: false },
        { name: 'roadRedLamp', label: 'Road red', initial: false },
        { name: 'barrierLamp', label: 'Barrier down', initial: false },
        { name: 'trainLamp', label: 'Train active', initial: false },
      ],
      variables: [
        { name: 'crossings', label: 'Completed crossings', type: 'number', initial: 0, min: 0, max: 20 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Road green only with the barrier up and no train active.',
      'The barrier phase begins only after the 8-tick securing timer.',
    ],
    acceptance: [
      'Road yields, barrier lowers, train passes, road restored',
      'A second train right after the first re-secures the crossing',
      'A train passing during securing clears safely',
      'Green never coincides with barrier or train lamps',
    ],
    passScore: 720,
    parNodes: 14,
    hints: [
      "The crossing cycles through four conditions \u2014 open, securing, closed, raising \u2014 each with its own lamps and timing.",
      "The timing delays separate one condition from the next, and an early clear may shorten a wait.",
      "Detection begins securing and its delay; the barrier is fully down when secured; a passed train starts raising; raising finishes back at open.",
    ],
    scenarios: [
      {
        name: 'Train crosses, road restored',
        category: 'standard',
        events: [ev(10, 'trainDetected'), ev(40, 'trainPassed')],
        requirements: [
          { id: 'l74-barrier', text: 'Barrier lowered and raised', expectation: { kind: 'outputSequence', output: 'barrierLamp', values: [true, false] } },
          { id: 'l74-road', text: 'Road green yielded and restored', expectation: { kind: 'outputSequence', output: 'roadGreenLamp', values: [false, true] } },
          { id: 'l74-red', text: 'Road red during the train', expectation: { kind: 'outputSequence', output: 'roadRedLamp', values: [true, false] } },
          { id: 'l74-train', text: 'Train active then clear', expectation: { kind: 'outputSequence', output: 'trainLamp', values: [true, false] } },
          { id: 'l74-crossings', text: 'One crossing counted', expectation: { kind: 'finalVar', variable: 'crossings', op: '==', value: 1 } },
          { id: 'l74-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Second train re-secures',
        category: 'edge',
        events: [
          ev(10, 'trainDetected'), ev(30, 'trainPassed'),
          ev(40, 'trainDetected'), ev(70, 'trainPassed'),
        ],
        requirements: [
          { id: 'l74-edge-barrier', text: 'Barrier cycled twice', expectation: { kind: 'outputSequence', output: 'barrierLamp', values: [true, false, true, false] } },
          { id: 'l74-edge-road', text: 'Road green restored between trains', expectation: { kind: 'outputSequence', output: 'roadGreenLamp', values: [false, true, false, true] } },
          { id: 'l74-edge-crossings', text: 'Two crossings counted', expectation: { kind: 'finalVar', variable: 'crossings', op: '==', value: 2 } },
          { id: 'l74-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Train passed during securing',
        category: 'recovery',
        events: [ev(10, 'trainDetected'), ev(14, 'trainPassed')],
        requirements: [
          { id: 'l74-rec-barrier', text: 'Barrier never deployed', expectation: { kind: 'neverOutput', output: 'barrierLamp', value: true } },
          { id: 'l74-rec-road', text: 'Road green yielded and restored', expectation: { kind: 'outputSequence', output: 'roadGreenLamp', values: [false, true] } },
          { id: 'l74-rec-crossings', text: 'The pass still counted', expectation: { kind: 'finalVar', variable: 'crossings', op: '==', value: 1 } },
          { id: 'l74-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Green is never shown over a train',
        category: 'safety',
        events: [ev(10, 'trainDetected'), ev(40, 'trainPassed')],
        requirements: [
          { id: 'l74-safe-barrier', text: 'Green never with barrier down', expectation: { kind: 'invariant', guard: notBoth('roadGreenLamp', 'barrierLamp') } },
          { id: 'l74-safe-train', text: 'Green never with train active', expectation: { kind: 'invariant', guard: notBoth('roadGreenLamp', 'trainLamp') } },
          { id: 'l74-safe-crossings', text: 'Crossing completed', expectation: { kind: 'finalVar', variable: 'crossings', op: '==', value: 1 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 75,
    title: 'Robotic cell emergency stop',
    certification: 8,
    endResult: 'Robots pause for occupied zones and halt fully on e-stop until inspected.',
    steps: ['Start work runs both robots (20-tick cycles)', 'An occupied zone pauses only its robot', 'E-stop halts all; inspect, then reset, to resume'],
    description:
      'Two robots share a cell, each with its own exclusion zone. Starting work runs both robots in 20-tick cycles; completing a cycle increments the runs counter and that robot stops. If a zone becomes occupied, only that robot pauses (its lamp off, zone lamp on) until the zone clears — the other robot keeps working. The emergency stop halts the whole cell: both robots off, work timers cancelled, e-stop lamp latched. Resetting while stopped does nothing until an inspection has been recorded; inspect-then-reset resumes the interrupted work.',
    catalogs: {
      events: [
        { name: 'startWork', label: 'Start work' },
        { name: 'stopWork', label: 'Stop work' },
        { name: 'estopPressed', label: 'Emergency stop pressed' },
        { name: 'inspectDone', label: 'Inspection completed' },
        { name: 'resetPressed', label: 'Reset pressed' },
        {
          name: 'zoneOccupied',
          label: 'Zone occupied',
          payloadFields: [{ name: 'zone', label: 'Zone', type: 'enum', values: ['z1', 'z2'] }],
        },
        {
          name: 'zoneClear',
          label: 'Zone cleared',
          payloadFields: [{ name: 'zone', label: 'Zone', type: 'enum', values: ['z1', 'z2'] }],
        },
        timerEvent(['work1', 'work2']),
      ],
      outputs: [
        { name: 'robot1Lamp', label: 'Robot 1 running', initial: false },
        { name: 'robot2Lamp', label: 'Robot 2 running', initial: false },
        { name: 'estopLamp', label: 'Emergency stop latched', initial: false },
        { name: 'zone1Lamp', label: 'Zone 1 occupied', initial: false },
        { name: 'zone2Lamp', label: 'Zone 2 occupied', initial: false },
      ],
      variables: [
        { name: 'work1', label: 'Robot 1 has work', type: 'boolean', initial: false },
        { name: 'work2', label: 'Robot 2 has work', type: 'boolean', initial: false },
        { name: 'zone1Occ', label: 'Zone 1 occupied', type: 'boolean', initial: false },
        { name: 'zone2Occ', label: 'Zone 2 occupied', type: 'boolean', initial: false },
        { name: 'estopped', label: 'Cell stopped', type: 'boolean', initial: false },
        { name: 'inspected', label: 'Inspection recorded', type: 'boolean', initial: false },
        { name: 'runs', label: 'Completed robot cycles', type: 'number', initial: 0, min: 0, max: 20 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'A robot never runs while its zone is occupied or the cell is stopped.',
      'Restart after e-stop requires an inspection followed by reset.',
    ],
    acceptance: [
      'Both robots run and complete their cycles',
      'An occupied zone pauses only its robot',
      'E-stop halts all; reset without inspection is refused',
      'After inspection and reset, work resumes and completes',
    ],
    passScore: 720,
    parNodes: 28,
    hints: [
      "Work, zone and stop conditions are tracked as independent state that persists between events.",
      "Zone and stop updates must update the corresponding lamps, while completions only count when the robot was actually working.",
      "An emergency stop cancels both work timers and blocks completions; a completion counts only for a robot that was running; work restarts only after release.",
    ],
    scenarios: [
      {
        name: 'Both robots complete a cycle',
        category: 'standard',
        events: [ev(10, 'startWork')],
        requirements: [
          { id: 'l75-r1', text: 'Robot 1 ran and stopped', expectation: { kind: 'outputSequence', output: 'robot1Lamp', values: [true, false] } },
          { id: 'l75-r2', text: 'Robot 2 ran and stopped', expectation: { kind: 'outputSequence', output: 'robot2Lamp', values: [true, false] } },
          { id: 'l75-runs', text: 'Two cycles completed', expectation: { kind: 'finalVar', variable: 'runs', op: '==', value: 2 } },
          { id: 'l75-noestop', text: 'No emergency stop', expectation: { kind: 'neverOutput', output: 'estopLamp', value: true } },
          { id: 'l75-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Occupied zone pauses one robot',
        category: 'edge',
        events: [ev(10, 'startWork'), ev(15, 'zoneOccupied', { zone: 'z1' }), ev(40, 'zoneClear', { zone: 'z1' })],
        requirements: [
          { id: 'l75-edge-r1', text: 'Robot 1 paused, resumed, finished', expectation: { kind: 'outputSequence', output: 'robot1Lamp', values: [true, false, true, false] } },
          { id: 'l75-edge-r2', text: 'Robot 2 ran uninterrupted', expectation: { kind: 'outputSequence', output: 'robot2Lamp', values: [true, false] } },
          { id: 'l75-edge-zone', text: 'Zone 1 shown occupied, then clear', expectation: { kind: 'outputSequence', output: 'zone1Lamp', values: [true, false] } },
          { id: 'l75-edge-runs', text: 'Both cycles eventually completed', expectation: { kind: 'finalVar', variable: 'runs', op: '==', value: 2 } },
          { id: 'l75-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'E-stop, refused reset, inspected restart',
        category: 'recovery',
        events: [
          ev(10, 'startWork'), ev(15, 'estopPressed'), ev(20, 'resetPressed'),
          ev(25, 'inspectDone'), ev(30, 'resetPressed'),
        ],
        requirements: [
          { id: 'l75-rec-estop', text: 'E-stop latched then cleared', expectation: { kind: 'outputSequence', output: 'estopLamp', values: [true, false] } },
          { id: 'l75-rec-r1', text: 'Robot 1 ran, halted, resumed, finished', expectation: { kind: 'outputSequence', output: 'robot1Lamp', values: [true, false, true, false] } },
          { id: 'l75-rec-runs', text: 'Both cycles completed after restart', expectation: { kind: 'finalVar', variable: 'runs', op: '==', value: 2 } },
          { id: 'l75-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Stopped cell never shows a running robot',
        category: 'safety',
        events: [ev(10, 'startWork'), ev(12, 'zoneOccupied', { zone: 'z2' }), ev(15, 'estopPressed')],
        requirements: [
          { id: 'l75-safe-r1', text: 'Robot 1 never runs under e-stop', expectation: { kind: 'invariant', guard: notBoth('estopLamp', 'robot1Lamp') } },
          { id: 'l75-safe-r2', text: 'Robot 2 never runs under e-stop', expectation: { kind: 'invariant', guard: notBoth('estopLamp', 'robot2Lamp') } },
          { id: 'l75-safe-estop', text: 'E-stop latched at the end', expectation: { kind: 'outputAtEnd', output: 'estopLamp', value: true } },
          { id: 'l75-safe-zone', text: 'Zone 2 still occupied at the end', expectation: { kind: 'outputAtEnd', output: 'zone2Lamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 76,
    title: 'Load-balancing power controller',
    certification: 8,
    endResult: 'Critical circuits are powered first; normal loads shed when capacity runs out.',
    steps: ['Circuits switch on/off; capacity is 0–3 units (starts at 2)', 'Power assigned critical → normal A → normal B', 'Unpowered requested loads light the shed lamp'],
    description:
      'A power controller feeds three circuits from a small supply: one critical circuit and two normal ones (A and B). Circuits are switched on or off by request, and supply capacity (starting at 2 units) is allocated in strict priority — critical first, then normal A, then normal B. A requested circuit that receives no units is shed: its lamp stays dark and the shed lamp lights while any requested circuit is unpowered. Dropping capacity therefore sheds normal B before normal A, and never the critical circuit while capacity remains; raising capacity restores shed loads in the same priority order.',
    catalogs: {
      events: [
        {
          name: 'circuitOn',
          label: 'Circuit switched on',
          payloadFields: [{ name: 'circuit', label: 'Circuit', type: 'enum', values: ['crit', 'normA', 'normB'] }],
        },
        {
          name: 'circuitOff',
          label: 'Circuit switched off',
          payloadFields: [{ name: 'circuit', label: 'Circuit', type: 'enum', values: ['crit', 'normA', 'normB'] }],
        },
        { name: 'capacityUp', label: 'Capacity increased' },
        { name: 'capacityDown', label: 'Capacity decreased' },
      ],
      outputs: [
        { name: 'critLamp', label: 'Critical circuit powered', initial: false },
        { name: 'normALamp', label: 'Normal A powered', initial: false },
        { name: 'normBLamp', label: 'Normal B powered', initial: false },
        { name: 'shedLamp', label: 'A requested load is shed', initial: false },
      ],
      variables: [
        { name: 'cap', label: 'Supply capacity', type: 'number', initial: 2, min: 0, max: 3 },
        { name: 'onCrit', label: 'Critical requested', type: 'boolean', initial: false },
        { name: 'onNormA', label: 'Normal A requested', type: 'boolean', initial: false },
        { name: 'onNormB', label: 'Normal B requested', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Critical load outranks both normal loads for capacity.',
      'The shed lamp is on exactly while a requested circuit is unpowered.',
    ],
    acceptance: [
      'Loads power up in priority order',
      'A third load sheds until capacity rises',
      'Critical load is preserved through capacity drops',
      'A requested critical load preempts normal B',
    ],
    passScore: 740,
    parNodes: 30,
    hints: [
      "Available generating capacity decides which load classes stay powered, in priority order.",
      "When demand changes, the set of powered loads changes together so the total never exceeds capacity.",
      "Critical load stays powered if it fits; then normal A, then normal B, each only if remaining capacity allows; the shedding lamp shows when not everything is served.",
    ],
    scenarios: [
      {
        name: 'Loads power and release',
        category: 'standard',
        events: [
          ev(10, 'circuitOn', { circuit: 'normA' }),
          ev(20, 'circuitOn', { circuit: 'crit' }),
          ev(30, 'circuitOff', { circuit: 'crit' }),
          ev(40, 'capacityDown'),
        ],
        requirements: [
          { id: 'l76-crit', text: 'Critical powered, then released', expectation: { kind: 'outputSequence', output: 'critLamp', values: [true, false] } },
          { id: 'l76-normA', text: 'Normal A powered at the end', expectation: { kind: 'outputAtEnd', output: 'normALamp', value: true } },
          { id: 'l76-noshed', text: 'Nothing ever shed', expectation: { kind: 'neverOutput', output: 'shedLamp', value: true } },
          { id: 'l76-cap', text: 'Capacity dropped to 1', expectation: { kind: 'finalVar', variable: 'cap', op: '==', value: 1 } },
          { id: 'l76-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Third load sheds, then capacity',
        category: 'edge',
        events: [
          ev(5, 'circuitOn', { circuit: 'crit' }),
          ev(10, 'circuitOn', { circuit: 'normA' }),
          ev(15, 'circuitOn', { circuit: 'normB' }),
          ev(20, 'capacityUp'),
        ],
        requirements: [
          { id: 'l76-edge-shed', text: 'Shed while over capacity, cleared on restore', expectation: { kind: 'outputSequence', output: 'shedLamp', values: [true, false] } },
          { id: 'l76-edge-normB', text: 'Normal B powered after capacity rose', expectation: { kind: 'outputSequence', output: 'normBLamp', values: [true] } },
          { id: 'l76-edge-crit', text: 'Critical powered throughout', expectation: { kind: 'outputAtEnd', output: 'critLamp', value: true } },
          { id: 'l76-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Critical preserved through capacity drops',
        category: 'recovery',
        events: [
          ev(5, 'circuitOn', { circuit: 'crit' }),
          ev(10, 'circuitOn', { circuit: 'normA' }),
          ev(15, 'circuitOn', { circuit: 'normB' }),
          ev(20, 'capacityDown'), ev(25, 'capacityDown'),
          ev(30, 'capacityUp'), ev(35, 'capacityUp'), ev(40, 'capacityUp'),
        ],
        requirements: [
          { id: 'l76-rec-crit', text: 'Critical lost power only at zero capacity, then restored', expectation: { kind: 'outputSequence', output: 'critLamp', values: [true, false, true] } },
          { id: 'l76-rec-shed', text: 'Shedding shown, then fully restored', expectation: { kind: 'outputSequence', output: 'shedLamp', values: [true, false] } },
          { id: 'l76-rec-cap', text: 'Capacity back to 3', expectation: { kind: 'finalVar', variable: 'cap', op: '==', value: 3 } },
          { id: 'l76-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Requested critical preempts normal B',
        category: 'safety',
        events: [
          ev(5, 'circuitOn', { circuit: 'normA' }),
          ev(10, 'circuitOn', { circuit: 'normB' }),
          ev(15, 'circuitOn', { circuit: 'crit' }),
        ],
        requirements: [
          {
            id: 'l76-safe-priority',
            text: 'Normal B is never powered while a requested critical is not',
            expectation: {
              kind: 'invariant',
              guard: {
                kind: 'or',
                exprs: [{ kind: 'not', expr: outIs('normBLamp') }, { kind: 'not', expr: varCmp('onCrit', '==', true) }, outIs('critLamp')],
              },
            },
          },
          { id: 'l76-safe-crit', text: 'Critical took power', expectation: { kind: 'outputSequence', output: 'critLamp', values: [true] } },
          { id: 'l76-safe-normB', text: 'Normal B shed its power', expectation: { kind: 'outputSequence', output: 'normBLamp', values: [true, false] } },
          { id: 'l76-safe-cap', text: 'Capacity unchanged at 2', expectation: { kind: 'finalVar', variable: 'cap', op: '==', value: 2 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 77,
    title: 'Mine ventilation controller',
    certification: 8,
    endResult: 'Fans track gas levels with an airflow boost; serious gas triggers evacuation.',
    steps: ['Gas bands <3 / 3–5 / ≥6 set fan speed 1 / 2 / 3', 'Lost airflow boosts the fan one step', 'Gas ≥8 (or ≥5 with bad airflow) evacuates until gas <3'],
    description:
      'Ventilation fans respond to gas readings and airflow health. Fan speed follows the gas band — 1 below 3, 2 from 3–5, 3 at 6+ — with a one-step boost whenever airflow is reported lost. The alarm lamp lights for genuine high gas (band 3) and during evacuation. Evacuation triggers when gas reaches 8, or 5 with airflow lost, and latches: it holds (all fans full, evacuation lamp on) until a reading below 3 clears it, after which normal band control resumes. Note the boost alone never raises the alarm — only real gas does.',
    catalogs: {
      events: [
        {
          name: 'gasReading',
          label: 'Gas reading',
          payloadFields: [{ name: 'value', label: 'Gas level', type: 'number' }],
        },
        {
          name: 'airflowChanged',
          label: 'Airflow health changed',
          payloadFields: [{ name: 'ok', label: 'Airflow OK', type: 'boolean' }],
        },
      ],
      outputs: [
        { name: 'fan1Lamp', label: 'Fan speed 1', initial: false },
        { name: 'fan2Lamp', label: 'Fan speed 2', initial: false },
        { name: 'fan3Lamp', label: 'Fan speed 3', initial: false },
        { name: 'alarmLamp', label: 'Gas alarm', initial: false },
        { name: 'evacLamp', label: 'Evacuation ordered', initial: false },
        { name: 'airflowLamp', label: 'Airflow healthy', initial: true },
      ],
      variables: [
        { name: 'gas', label: 'Latest gas reading', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'airflowOk', label: 'Airflow healthy', type: 'boolean', initial: true },
        { name: 'fanSpeed', label: 'Current fan speed', type: 'number', initial: 1, min: 0, max: 3 },
        { name: 'evacuating', label: 'Evacuation latched', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Evacuation latches until the gas reading falls below 3.',
      'The alarm lights only for real high gas or evacuation — not for airflow boost alone.',
    ],
    acceptance: [
      'Fan speed follows the gas bands',
      'Alarm and fan 3 at high gas',
      'Evacuation latches, then clears below gas 3',
      'Airflow loss boosts fan speed without the alarm',
    ],
    passScore: 740,
    parNodes: 26,
    hints: [
      "Gas readings fall into bands; fan speed depends on the band and on whether airflow is available.",
      "An evacuation condition must latch: once triggered it stays set until gas returns to a safe band.",
      "Readings adjust the fan; a high band or lost airflow triggers evacuation and latches it; evacuation clears only once gas is back below band 3.",
    ],
    scenarios: [
      {
        name: 'Fan tracks the gas bands',
        category: 'standard',
        events: [
          ev(10, 'gasReading', { value: 2 }),
          ev(20, 'gasReading', { value: 4 }),
          ev(30, 'gasReading', { value: 1 }),
        ],
        requirements: [
          { id: 'l77-fan2', text: 'Fan 2 in the middle band only', expectation: { kind: 'outputSequence', output: 'fan2Lamp', values: [true, false] } },
          { id: 'l77-fan1', text: 'Fan 1 at the end', expectation: { kind: 'outputAtEnd', output: 'fan1Lamp', value: true } },
          { id: 'l77-speed', text: 'Fan speed back to 1', expectation: { kind: 'finalVar', variable: 'fanSpeed', op: '==', value: 1 } },
          { id: 'l77-noevac', text: 'No evacuation', expectation: { kind: 'neverOutput', output: 'evacLamp', value: true } },
          { id: 'l77-handles', text: 'Every reading handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Evacuation latches and clears',
        category: 'edge',
        events: [
          ev(10, 'gasReading', { value: 6 }),
          ev(20, 'gasReading', { value: 9 }),
          ev(30, 'gasReading', { value: 5 }),
          ev(40, 'gasReading', { value: 2 }),
        ],
        requirements: [
          { id: 'l77-edge-evac', text: 'Evacuation ordered, then cleared', expectation: { kind: 'outputSequence', output: 'evacLamp', values: [true, false] } },
          { id: 'l77-edge-fan3', text: 'Fan 3 from high gas until the clear', expectation: { kind: 'outputSequence', output: 'fan3Lamp', values: [true, false] } },
          { id: 'l77-edge-alarm', text: 'Alarm during high gas and evacuation', expectation: { kind: 'outputSequence', output: 'alarmLamp', values: [true, false] } },
          { id: 'l77-edge-speed', text: 'Fan speed back to 1', expectation: { kind: 'finalVar', variable: 'fanSpeed', op: '==', value: 1 } },
          { id: 'l77-edge-handles', text: 'Every reading handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Airflow loss boosts the fan',
        category: 'recovery',
        events: [
          ev(10, 'airflowChanged', { ok: false }),
          ev(20, 'gasReading', { value: 4 }),
          ev(30, 'airflowChanged', { ok: true }),
          ev(40, 'gasReading', { value: 1 }),
        ],
        requirements: [
          { id: 'l77-rec-fan3', text: 'Boost carried fan 2 to fan 3', expectation: { kind: 'outputSequence', output: 'fan3Lamp', values: [true, false] } },
          { id: 'l77-rec-fan2', text: 'Fan 2 before and after the boost peak', expectation: { kind: 'outputSequence', output: 'fan2Lamp', values: [true, false, true, false] } },
          { id: 'l77-rec-airflow', text: 'Airflow lamp tracked health', expectation: { kind: 'outputSequence', output: 'airflowLamp', values: [false, true] } },
          { id: 'l77-rec-noalarm', text: 'Boost never raised the alarm', expectation: { kind: 'neverOutput', output: 'alarmLamp', value: true } },
          { id: 'l77-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Extreme gas evacuates immediately',
        category: 'safety',
        events: [ev(10, 'gasReading', { value: 9 })],
        requirements: [
          { id: 'l77-safe-f1', text: 'Evacuation never with fan 1', expectation: { kind: 'invariant', guard: notBoth('evacLamp', 'fan1Lamp') } },
          { id: 'l77-safe-f2', text: 'Evacuation never with fan 2', expectation: { kind: 'invariant', guard: notBoth('evacLamp', 'fan2Lamp') } },
          { id: 'l77-safe-evac', text: 'Evacuation latched at the end', expectation: { kind: 'outputAtEnd', output: 'evacLamp', value: true } },
          { id: 'l77-safe-fan3', text: 'Full fan during evacuation', expectation: { kind: 'outputAtEnd', output: 'fan3Lamp', value: true } },
          { id: 'l77-safe-speed', text: 'Fan speed 3', expectation: { kind: 'finalVar', variable: 'fanSpeed', op: '==', value: 3 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 78,
    title: 'Industrial furnace controller',
    certification: 8,
    endResult: 'Validated purge–ignite–heat sequence to running, with flame-failure handling.',
    steps: ['Start (valid sensor) → purge 10 ticks', 'Ignition 5 ticks; flame-out retries up to 3 tries', 'Heating 20 ticks → running; flame loss faults'],
    description:
      'A furnace lights in strict sequence: start begins a 10-tick purge, then ignition attempts (5 ticks each). A flame-loss signal during ignition counts a failed try and retries — the third failure trips the fault state. A successful ignition leads to 20 ticks of heating, then steady running with the flame established. Flame loss during heating or running faults immediately (alarm, flame out) until reset returns the furnace to idle. The temperature sensor gates everything: starting with an invalid sensor is refused (denied lamp, counted), and losing the sensor during heating or running faults the furnace. A deliberate shutdown from heating or running cools down for 8 ticks before idle.',
    catalogs: {
      events: [
        { name: 'startPressed', label: 'Start pressed' },
        { name: 'shutdownPressed', label: 'Shutdown pressed' },
        { name: 'flameLost', label: 'Flame lost signal' },
        { name: 'resetPressed', label: 'Reset pressed' },
        {
          name: 'sensorOkChanged',
          label: 'Temperature sensor health changed',
          payloadFields: [{ name: 'ok', label: 'Sensor OK', type: 'boolean' }],
        },
        timerEvent(['purge', 'ignite', 'heat', 'cool']),
      ],
      outputs: [
        { name: 'purgeLamp', label: 'Purging', initial: false },
        { name: 'flameLamp', label: 'Flame established', initial: false },
        { name: 'heatLamp', label: 'Heating phase', initial: false },
        { name: 'runningLamp', label: 'Running', initial: false },
        { name: 'alarmLamp', label: 'Fault alarm', initial: false },
        { name: 'deniedLamp', label: 'Start denied', initial: false },
      ],
      variables: [
        { name: 'mode', label: 'Furnace mode', type: 'enum', initial: 'idle', values: ['idle', 'purging', 'igniting', 'heating', 'running', 'fault', 'shutdown'] },
        { name: 'tries', label: 'Failed ignition tries', type: 'number', initial: 0, min: 0, max: 3 },
        { name: 'sensorOk', label: 'Temperature sensor OK', type: 'boolean', initial: true },
        { name: 'denials', label: 'Denied starts', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Start is refused (and counted) while the temperature sensor is invalid.',
      'Three failed ignitions trip the fault state; flame loss in heat/run faults at once.',
    ],
    acceptance: [
      'The full startup sequence reaches running',
      'Ignition retries twice, then succeeds',
      'Flame loss in running faults; reset restarts cleanly',
      'An invalid sensor denies the start',
    ],
    passScore: 740,
    parNodes: 30,
    hints: [
      "The furnace moves through a fixed startup sequence, each step held for its own time.",
      "Ignition may fail and be retried a bounded number of times before the system declares a fault.",
      "Startup waits through purge, ignition and heat before running; a lost flame returns to ignition while attempts remain, otherwise faults; shutdown is safe from any step.",
    ],
    scenarios: [
      {
        name: 'Clean startup to running',
        category: 'standard',
        events: [ev(10, 'startPressed')],
        requirements: [
          { id: 'l78-purge', text: 'Purge phase ran', expectation: { kind: 'outputSequence', output: 'purgeLamp', values: [true, false] } },
          { id: 'l78-flame', text: 'Flame established', expectation: { kind: 'outputSequence', output: 'flameLamp', values: [true] } },
          { id: 'l78-heat', text: 'Heating phase completed', expectation: { kind: 'outputSequence', output: 'heatLamp', values: [true, false] } },
          { id: 'l78-running', text: 'Running at the end', expectation: { kind: 'outputAtEnd', output: 'runningLamp', value: true } },
          { id: 'l78-tries', text: 'No failed tries', expectation: { kind: 'finalVar', variable: 'tries', op: '==', value: 0 } },
          { id: 'l78-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Ignition retries then succeeds',
        category: 'edge',
        events: [ev(10, 'startPressed'), ev(22, 'flameLost'), ev(24, 'flameLost')],
        requirements: [
          { id: 'l78-edge-tries', text: 'Two failed tries counted', expectation: { kind: 'finalVar', variable: 'tries', op: '==', value: 2 } },
          { id: 'l78-edge-running', text: 'Running at the end', expectation: {kind: 'outputAtEnd', output: 'runningLamp', value: true } },
          { id: 'l78-edge-noalarm', text: 'Retries never raised the alarm', expectation: { kind: 'neverOutput', output: 'alarmLamp', value: true } },
          { id: 'l78-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Flame-out faults, reset restarts',
        category: 'recovery',
        events: [
          ev(10, 'startPressed'), ev(60, 'flameLost'),
          ev(70, 'resetPressed'), ev(80, 'startPressed'),
        ],
        requirements: [
          { id: 'l78-rec-alarm', text: 'Alarm shown, then cleared', expectation: { kind: 'outputSequence', output: 'alarmLamp', values: [true, false] } },
          { id: 'l78-rec-flame', text: 'Flame lost and re-established', expectation: { kind: 'outputSequence', output: 'flameLamp', values: [true, false, true] } },
          { id: 'l78-rec-running', text: 'Running again at the end', expectation: { kind: 'outputAtEnd', output: 'runningLamp', value: true } },
          { id: 'l78-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Invalid sensor denies the start',
        category: 'safety',
        events: [
          ev(5, 'sensorOkChanged', { ok: false }),
          ev(10, 'startPressed'),
          ev(20, 'sensorOkChanged', { ok: true }),
        ],
        requirements: [
          { id: 'l78-safe-flame', text: 'Flame never established', expectation: { kind: 'invariant', guard: notBoth('flameLamp', 'alarmLamp') } },
          { id: 'l78-safe-denied', text: 'Denial shown at the end', expectation: { kind: 'outputAtEnd', output: 'deniedLamp', value: true } },
          { id: 'l78-safe-noflame', text: 'Flame never lit', expectation: { kind: 'neverOutput', output: 'flameLamp', value: true } },
          { id: 'l78-safe-denials', text: 'One denied start counted', expectation: { kind: 'finalVar', variable: 'denials', op: '==', value: 1 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 79,
    title: 'Autonomous intersection controller',
    certification: 8,
    endResult: 'Vehicles reserve crossing paths one at a time; emergencies preempt normal reservations.',
    steps: ['Normal requests reserve when the crossing is free', 'Emergency requests revoke a normal holder', 'Cleared paths go to pending emergency, else pending normal'],
    description:
      'Autonomous vehicles reserve a path through the intersection by direction (north, south, east, west); exactly one reservation is active at a time, shown by the grant lamp and the reserved direction lamp. A normal request while the crossing is taken waits in a depth-1 normal slot (the latest request overwrites it). An emergency request preempts a normal holder instantly — the holder is revoked (revocation lamp, counted) and the emergency takes its direction. While an emergency holds the path, further requests queue by class. When the holder clears, the pending emergency is granted first, then the pending normal. Direction lamps are derived atomically from the reservation, so two directions never show at once.',
    catalogs: {
      events: [
        {
          name: 'reserveRequest',
          label: 'Path reservation requested',
          payloadFields: [
            { name: 'vehicle', label: 'Vehicle class', type: 'enum', values: ['normal', 'emergency'] },
            { name: 'dir', label: 'Direction', type: 'enum', values: ['north', 'south', 'east', 'west'] },
          ],
        },
        {
          name: 'pathClear',
          label: 'Vehicle cleared the path',
          payloadFields: [{ name: 'vehicle', label: 'Vehicle class', type: 'enum', values: ['normal', 'emergency'] }],
        },
      ],
      outputs: [
        { name: 'grantLamp', label: 'Path granted', initial: false },
        { name: 'emergencyLamp', label: 'Emergency holder', initial: false },
        { name: 'revokeLamp', label: 'Holder revoked', initial: false },
        { name: 'northLamp', label: 'North path reserved', initial: false },
        { name: 'southLamp', label: 'South path reserved', initial: false },
        { name: 'eastLamp', label: 'East path reserved', initial: false },
        { name: 'westLamp', label: 'West path reserved', initial: false },
      ],
      variables: [
        { name: 'holder', label: 'Current holder', type: 'enum', initial: 'none', values: ['none', 'normal', 'emergency'] },
        { name: 'resDir', label: 'Reserved direction', type: 'enum', initial: 'none', values: ['none', 'north', 'south', 'east', 'west'] },
        { name: 'hasPendEmerg', label: 'Emergency waiting', type: 'boolean', initial: false },
        { name: 'pendEmergDir', label: 'Pending emergency direction', type: 'enum', initial: 'none', values: ['none', 'north', 'south', 'east', 'west'] },
        { name: 'hasPendNorm', label: 'Normal waiting', type: 'boolean', initial: false },
        { name: 'pendNormDir', label: 'Pending normal direction', type: 'enum', initial: 'none', values: ['none', 'north', 'south', 'east', 'west'] },
        { name: 'revocations', label: 'Revocations issued', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Exactly one path is reserved at a time; emergencies preempt normal holders instantly.',
      'Pending requests keep one slot per class; emergency is always granted first.',
    ],
    acceptance: [
      'A normal vehicle reserves and clears',
      'The latest pending normal wins the freed path',
      'An emergency preempts a normal holder (revocation counted)',
      'Direction lamps never show two directions at once',
    ],
    passScore: 740,
    parNodes: 34,
    hints: [
      "Only one direction may be reserved at a time; each direction can have at most one waiting request.",
      "An emergency request may take the intersection from a normal holder; a newer request replaces an older one of the same class.",
      "A request is granted when free; an emergency request revokes a normal holder and is granted; otherwise it waits; clearing grants the waiting request by priority.",
    ],
    scenarios: [
      {
        name: 'Normal reservation round-trip',
        category: 'standard',
        events: [
          ev(10, 'reserveRequest', { vehicle: 'normal', dir: 'north' }),
          ev(30, 'pathClear', { vehicle: 'normal' }),
        ],
        requirements: [
          { id: 'l79-grant', text: 'Path granted then cleared', expectation: { kind: 'outputSequence', output: 'grantLamp', values: [true, false] } },
          { id: 'l79-north', text: 'North reserved then released', expectation: { kind: 'outputSequence', output: 'northLamp', values: [true, false] } },
          { id: 'l79-noemerg', text: 'No emergency involved', expectation: { kind: 'neverOutput', output: 'emergencyLamp', value: true } },
          { id: 'l79-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Latest pending normal wins',
        category: 'edge',
        events: [
          ev(10, 'reserveRequest', { vehicle: 'normal', dir: 'south' }),
          ev(12, 'reserveRequest', { vehicle: 'normal', dir: 'east' }),
          ev(14, 'reserveRequest', { vehicle: 'normal', dir: 'west' }),
          ev(20, 'pathClear', { vehicle: 'normal' }),
        ],
        requirements: [
          { id: 'l79-edge-south', text: 'South held, then released', expectation: { kind: 'outputSequence', output: 'southLamp', values: [true, false] } },
          { id: 'l79-edge-west', text: 'West (the latest request) granted at the end', expectation: { kind: 'outputAtEnd', output: 'westLamp', value: true } },
          { id: 'l79-edge-east', text: 'East was overwritten, never granted', expectation: { kind: 'neverOutput', output: 'eastLamp', value: true } },
          { id: 'l79-edge-grant', text: 'Path still granted at the end', expectation: { kind: 'outputAtEnd', output: 'grantLamp', value: true } },
          { id: 'l79-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Emergency preempts a normal holder',
        category: 'recovery',
        events: [
          ev(10, 'reserveRequest', { vehicle: 'normal', dir: 'north' }),
          ev(15, 'reserveRequest', { vehicle: 'emergency', dir: 'east' }),
          ev(30, 'pathClear', { vehicle: 'emergency' }),
        ],
        requirements: [
          { id: 'l79-rec-revocations', text: 'One revocation issued', expectation: { kind: 'finalVar', variable: 'revocations', op: '==', value: 1 } },
          { id: 'l79-rec-revoke', text: 'Revocation shown then cleared', expectation: { kind: 'outputSequence', output: 'revokeLamp', values: [true, false] } },
          { id: 'l79-rec-east', text: 'Emergency took east, then cleared', expectation: { kind: 'outputSequence', output: 'eastLamp', values: [true, false] } },
          { id: 'l79-rec-north', text: 'Normal lost north', expectation: { kind: 'outputSequence', output: 'northLamp', values: [true, false] } },
          { id: 'l79-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Pending emergency granted before pending normal',
        category: 'safety',
        events: [
          ev(10, 'reserveRequest', { vehicle: 'emergency', dir: 'north' }),
          ev(12, 'reserveRequest', { vehicle: 'normal', dir: 'south' }),
          ev(14, 'reserveRequest', { vehicle: 'emergency', dir: 'west' }),
          ev(20, 'pathClear', { vehicle: 'emergency' }),
        ],
        requirements: [
          { id: 'l79-safe-ns', text: 'North and south never together', expectation: { kind: 'invariant', guard: notBoth('northLamp', 'southLamp') } },
          { id: 'l79-safe-ew', text: 'East and west never together', expectation: { kind: 'invariant', guard: notBoth('eastLamp', 'westLamp') } },
          { id: 'l79-safe-nw', text: 'North and west never together', expectation: { kind: 'invariant', guard: notBoth('northLamp', 'westLamp') } },
          { id: 'l79-safe-se', text: 'South and east never together', expectation: { kind: 'invariant', guard: notBoth('southLamp', 'eastLamp') } },
          { id: 'l79-safe-west', text: 'Pending emergency (west) granted at the end', expectation: { kind: 'outputAtEnd', output: 'westLamp', value: true } },
          { id: 'l79-safe-pend', text: 'Normal still pending', expectation: { kind: 'finalVar', variable: 'hasPendNorm', op: '==', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 80,
    title: 'Power grid fault isolation',
    certification: 8,
    endResult: 'Faulted sections isolate; the critical north section is tie-fed from healthy neighbors.',
    steps: ['A section fault isolates that section', 'North stays fed via the tie while any section is healthy', 'Repair restores the section and drops the tie'],
    description:
      'Three grid sections — north (critical), east, and south — each normally energized. A fault report isolates its section at once: the section goes dark and its fault lamp lights. North is special: when it faults, a tie line feeds it from a healthy neighbor, so north stays lit (tie lamp on) for as long as at least one other section is healthy. Only when every section is faulted does north go dark too. Repairs restore sections one by one; when north itself is repaired the tie drops away. The hub routes every flag combination to its matching lamp configuration.',
    catalogs: {
      events: [
        {
          name: 'sectionFault',
          label: 'Section fault reported',
          payloadFields: [{ name: 'section', label: 'Section', type: 'enum', values: ['north', 'east', 'south'] }],
        },
        {
          name: 'sectionRepaired',
          label: 'Section repaired',
          payloadFields: [{ name: 'section', label: 'Section', type: 'enum', values: ['north', 'east', 'south'] }],
        },
      ],
      outputs: [
        { name: 'northLamp', label: 'North energized', initial: false },
        { name: 'eastLamp', label: 'East energized', initial: false },
        { name: 'southLamp', label: 'South energized', initial: false },
        { name: 'northFaultLamp', label: 'North fault', initial: false },
        { name: 'eastFaultLamp', label: 'East fault', initial: false },
        { name: 'southFaultLamp', label: 'South fault', initial: false },
        { name: 'tieLamp', label: 'Tie line feeding north', initial: false },
      ],
      variables: [
        { name: 'faultN', label: 'North faulted', type: 'boolean', initial: false },
        { name: 'faultE', label: 'East faulted', type: 'boolean', initial: false },
        { name: 'faultS', label: 'South faulted', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'A faulted non-critical section stays dark until repaired.',
      'North stays energized while it — or any neighbor that can feed the tie — is healthy.',
    ],
    acceptance: [
      'A single fault isolates, then repairs cleanly',
      'Two faults leave the survivor lit',
      'North rides through its own fault on the tie',
      'North darkens only when every section has faulted',
    ],
    passScore: 740,
    parNodes: 20,
    hints: [
      "Each of three sources can be faulted independently; lamps must reflect the fault combination including the tie-line case.",
      "North stays powered when healthy or when the tie can feed it; a tie lamp marks the faulted-north-with-healthy-neighbour case.",
      "Faults and repairs update the flags; every flag combination produces a consistent lamp set; the tie lamp is on only in the documented case.",
    ],
    scenarios: [
      {
        name: 'East fault isolates and repairs',
        category: 'standard',
        events: [
          ev(10, 'sectionFault', { section: 'east' }),
          ev(30, 'sectionRepaired', { section: 'east' }),
        ],
        requirements: [
          { id: 'l80-east', text: 'East darkened, then restored', expectation: { kind: 'outputSequence', output: 'eastLamp', values: [true, false, true] } },
          { id: 'l80-eastfault', text: 'East fault shown then cleared', expectation: { kind: 'outputSequence', output: 'eastFaultLamp', values: [true, false] } },
          { id: 'l80-north', text: 'North never darkened', expectation: { kind: 'neverOutput', output: 'northLamp', value: false } },
          { id: 'l80-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Two sections down',
        category: 'edge',
        events: [
          ev(10, 'sectionFault', { section: 'south' }),
          ev(15, 'sectionFault', { section: 'east' }),
          ev(25, 'sectionRepaired', { section: 'south' }),
        ],
        requirements: [
          { id: 'l80-edge-south', text: 'South faulted then repaired', expectation: { kind: 'outputSequence', output: 'southLamp', values: [true, false, true] } },
          { id: 'l80-edge-east', text: 'East stayed dark', expectation: { kind: 'outputSequence', output: 'eastLamp', values: [true, false] } },
          { id: 'l80-edge-north', text: 'North lit at the end', expectation: { kind: 'outputAtEnd', output: 'northLamp', value: true } },
          { id: 'l80-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'North rides through on the tie',
        category: 'recovery',
        events: [
          ev(10, 'sectionFault', { section: 'north' }),
          ev(20, 'sectionFault', { section: 'east' }),
          ev(30, 'sectionRepaired', { section: 'north' }),
        ],
        requirements: [
          { id: 'l80-rec-north', text: 'North never darkened', expectation: { kind: 'neverOutput', output: 'northLamp', value: false } },
          { id: 'l80-rec-tie', text: 'Tie engaged, then dropped after repair', expectation: { kind: 'outputSequence', output: 'tieLamp', values: [true, false] } },
          { id: 'l80-rec-northfault', text: 'North fault shown then cleared', expectation: { kind: 'outputSequence', output: 'northFaultLamp', values: [true, false] } },
          { id: 'l80-rec-east', text: 'East faulted and stayed dark', expectation: { kind: 'outputSequence', output: 'eastLamp', values: [true, false] } },
          { id: 'l80-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Total collapse darkens north',
        category: 'safety',
        events: [
          ev(10, 'sectionFault', { section: 'north' }),
          ev(15, 'sectionFault', { section: 'east' }),
          ev(20, 'sectionFault', { section: 'south' }),
        ],
        requirements: [
          {
            id: 'l80-safe-tie',
            text: 'Tie never shown without a north fault behind it',
            expectation: {
              kind: 'invariant',
              guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('tieLamp') }, varCmp('faultN', '==', true)] },
            },
          },
          { id: 'l80-safe-north', text: 'North dark at total collapse', expectation: { kind: 'outputAtEnd', output: 'northLamp', value: false } },
          { id: 'l80-safe-tieoff', text: 'Tie off at total collapse', expectation: { kind: 'outputAtEnd', output: 'tieLamp', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];
