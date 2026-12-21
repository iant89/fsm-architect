/**
 * Certification 09 — Systems Engineering (Levels 81–90).
 *
 * Focus (spec §13): concurrent FSMs, synchronization, distributed messages,
 * and system invariants. Each level still asks for one EFSM, but the
 * contract is a small protocol: both-ready handshakes, request/ack
 * exchanges with lost-message recovery, priority arbitration across
 * controllers, watchdog-based silence detection, and partition tolerance
 * with epoch-checked commands. The Cert 08 toolkit carries over — land
 * variable updates in a hub before branching, cancel sibling timers when
 * a stage is abandoned, and keep lamps consistent with their backing
 * variables at every state boundary (hub entries pre-clear any lamp an
 * invariant depends on).
 *
 * Contracts remain purely behavioral (§10.2): any topology implementing
 * the same protocol passes.
 */

import type { GuardExpr, Scalar } from '../fsm/model/types';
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
const varCmp = (name: string, op: '==' | '>=' | '<' | '<=', value: Scalar): GuardExpr => ({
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

export const CERT09_LEVELS: LevelDef[] = [
  {
    id: 81,
    title: 'Synchronized production pair',
    certification: 9,
    endResult: 'Two machines transfer only when both are ready.',
    steps: [
      'Coordinate startup of both machines',
      'Synchronize processing (machine A 15 ticks, machine B 25)',
      'Prevent premature transfer — both must signal ready',
      'Recover from delays and mid-handoff resets',
    ],
    description:
      'Two machines work in parallel: A finishes a cycle in 15 ticks, B in 25. A transfer to the next stage may begin only when BOTH have signalled ready, and the transfer itself takes 5 ticks. The pair completes exactly two synchronized transfers and then parks. Resetting at any point clears both ready flags, cancels every pending cycle and transfer timer, and idles the pair until the next start.',
    catalogs: {
      events: [
        { name: 'startLine', label: 'Start line' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['cycleA', 'cycleB', 'transfer']),
      ],
      outputs: [
        { name: 'machineALamp', label: 'Machine A cycling', initial: false },
        { name: 'machineBLamp', label: 'Machine B cycling', initial: false },
        { name: 'syncLamp', label: 'Synchronized transfer', initial: false },
      ],
      variables: [
        { name: 'running', label: 'Line running', type: 'boolean', initial: false },
        { name: 'readyA', label: 'Machine A ready', type: 'boolean', initial: false },
        { name: 'readyB', label: 'Machine B ready', type: 'boolean', initial: false },
        { name: 'transfers', label: 'Completed transfers', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'The sync lamp may show only while both ready flags are set.',
      'A transfer counts only after it runs its full 5 ticks.',
      'After two transfers the pair parks itself.',
    ],
    acceptance: [
      'Both machines cycle from the same start signal',
      'Transfer begins only when the slower machine is ready',
      'Two transfers complete, then the line parks',
      'Reset during the wait or the handoff cancels everything cleanly',
    ],
    passScore: 760,
    parNodes: 26,
    hints: [
      "Two machines cycle independently and a shared handoff condition is checked from their ready flags.",
      "The handoff condition must always be safe when it is evaluated, so the sync lamp is clear whenever both-ready is checked.",
      "A completion marks its machine ready; when both are ready the handoff occurs; once the transfer count reaches two the system parks.",
    ],
    scenarios: [
      {
        name: 'Two synchronized transfers',
        category: 'standard',
        events: [ev(10, 'startLine')],
        requirements: [
          { id: 'l81-xfers', text: 'Two transfers completed', expectation: { kind: 'finalVar', variable: 'transfers', op: '==', value: 2 } },
          { id: 'l81-sync', text: 'Sync shown for each handoff', expectation: { kind: 'outputSequence', output: 'syncLamp', values: [true, false, true, false] } },
          { id: 'l81-machA', text: 'Machine A cycled, waited, cycled, parked', expectation: { kind: 'outputSequence', output: 'machineALamp', values: [true, false, true, false] } },
          { id: 'l81-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Reset during the wait',
        category: 'edge',
        events: [ev(10, 'startLine'), ev(30, 'resetPressed'), ev(50, 'startLine')],
        requirements: [
          { id: 'l81-edge-xfers', text: 'Restart still completes two transfers', expectation: { kind: 'finalVar', variable: 'transfers', op: '==', value: 2 } },
          { id: 'l81-edge-syncinv', text: 'Sync only with both ready', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('syncLamp') }, { kind: 'and', exprs: [varCmp('readyA', '==', true), varCmp('readyB', '==', true)] }] } } },
          { id: 'l81-edge-sync', text: 'Sync shown twice after restart', expectation: { kind: 'outputSequence', output: 'syncLamp', values: [true, false, true, false] } },
          { id: 'l81-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Reset during handoff, then restart',
        category: 'recovery',
        events: [ev(10, 'startLine'), ev(38, 'resetPressed'), ev(60, 'startLine')],
        requirements: [
          { id: 'l81-rec-xfers', text: 'Interrupted transfer does not count; two good ones complete', expectation: { kind: 'finalVar', variable: 'transfers', op: '==', value: 2 } },
          { id: 'l81-rec-sync', text: 'Aborted handoff clears the sync lamp', expectation: { kind: 'outputSequence', output: 'syncLamp', values: [true, false, true, false, true, false] } },
          { id: 'l81-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Stopped pair never shows sync',
        category: 'safety',
        events: [ev(10, 'startLine'), ev(38, 'resetPressed')],
        requirements: [
          { id: 'l81-safe-syncinv', text: 'Sync only with both ready', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('syncLamp') }, { kind: 'and', exprs: [varCmp('readyA', '==', true), varCmp('readyB', '==', true)] }] } } },
          { id: 'l81-safe-sync', text: 'Sync off at the end', expectation: { kind: 'outputAtEnd', output: 'syncLamp', value: false } },
          { id: 'l81-safe-xfers', text: 'No transfer counted', expectation: { kind: 'finalVar', variable: 'transfers', op: '==', value: 0 } },
          { id: 'l81-safe-a', text: 'Machine A idle at the end', expectation: { kind: 'outputAtEnd', output: 'machineALamp', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 82,
    title: 'Distributed warehouse controllers',
    certification: 9,
    endResult: 'Two controllers arbitrate one aisle by priority and survive lost acknowledgements.',
    steps: [
      'Exchange requests between controllers',
      'Synchronize on a single aisle reservation',
      'Resolve conflicts — urgent preempts standard, ties go to A',
      'Recover from lost messages by resending',
    ],
    description:
      'Controllers A and B share one picking aisle. A request (standard or urgent) reserves the aisle; the ack lamp shows while the holder waits for its acknowledgement (8-tick watchdog: on expiry the holder resends and the retry counter grows). An urgent request revokes a standard holder — the revoked controller queues its request again and retakes the aisle when it clears. Equal priorities never preempt; pending ties go to A. A lost-message signal counts as a failed acknowledgement and forces an immediate resend.',
    catalogs: {
      events: [
        { name: 'requestA', label: 'Controller A requests', payloadFields: [{ name: 'prio', label: 'Priority', type: 'enum', values: ['std', 'urgent'] }] },
        { name: 'requestB', label: 'Controller B requests', payloadFields: [{ name: 'prio', label: 'Priority', type: 'enum', values: ['std', 'urgent'] }] },
        { name: 'aisleClear', label: 'Aisle work finished' },
        { name: 'ackReceived', label: 'Acknowledgement received' },
        { name: 'msgLost', label: 'Message lost' },
        timerEvent(['ack']),
      ],
      outputs: [
        { name: 'aLamp', label: 'A holds the aisle', initial: false },
        { name: 'bLamp', label: 'B holds the aisle', initial: false },
        { name: 'revokeLamp', label: 'Holder revoked', initial: false },
        { name: 'ackLamp', label: 'Awaiting acknowledgement', initial: false },
      ],
      variables: [
        { name: 'holder', label: 'Aisle holder', type: 'enum', initial: 'none', values: ['none', 'A', 'B'] },
        { name: 'pendA', label: 'A wants the aisle', type: 'boolean', initial: false },
        { name: 'pendB', label: 'B wants the aisle', type: 'boolean', initial: false },
        { name: 'prioA', label: 'A priority (0 none, 1 std, 2 urgent)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'prioB', label: 'B priority (0 none, 1 std, 2 urgent)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'ackOk', label: 'Acknowledgement received', type: 'boolean', initial: false },
        { name: 'conflicts', label: 'Revocations issued', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'retries', label: 'Resends', type: 'number', initial: 0, min: 0, max: 20 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Only one controller holds the aisle at any boundary.',
      'An urgent request revokes a standard holder; equal priorities queue.',
      'The revoked holder keeps its request pending and retakes the aisle next.',
    ],
    acceptance: [
      'Standard requests are granted in turn',
      'Urgent B revokes standard A, which retakes the aisle after B clears',
      'A lost ack forces a resend; retries are counted',
      'A downgraded holder can be legitimately preempted',
    ],
    passScore: 760,
    parNodes: 30,
    hints: [
      "Priority is numeric so requesters and holders can be compared directly; the newest request per class is kept.",
      "Preemption is visible behaviour: the revoked victim is reported before the next grant clears it.",
      "A watchdog restarts whenever a holding condition is re-entered and, on expiry, resends only while acknowledgement is outstanding.",
    ],
    scenarios: [
      {
        name: 'A takes the aisle, then B',
        category: 'standard',
        events: [
          ev(10, 'requestA', { prio: 'std' }), ev(12, 'ackReceived'), ev(20, 'aisleClear'),
          ev(25, 'requestB', { prio: 'std' }), ev(35, 'aisleClear'),
        ],
        requirements: [
          { id: 'l82-a', text: 'A held, then released', expectation: { kind: 'outputSequence', output: 'aLamp', values: [true, false] } },
          { id: 'l82-b', text: 'B held, then released', expectation: { kind: 'outputSequence', output: 'bLamp', values: [true, false] } },
          { id: 'l82-conf', text: 'No conflicts', expectation: { kind: 'finalVar', variable: 'conflicts', op: '==', value: 0 } },
          { id: 'l82-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Urgent B revokes standard A',
        category: 'edge',
        events: [
          ev(10, 'requestA', { prio: 'std' }), ev(15, 'requestB', { prio: 'urgent' }),
          ev(25, 'aisleClear'), ev(35, 'aisleClear'),
        ],
        requirements: [
          { id: 'l82-edge-conf', text: 'One revocation issued', expectation: { kind: 'finalVar', variable: 'conflicts', op: '==', value: 1 } },
          { id: 'l82-edge-a', text: 'A held, revoked, retaken, released', expectation: { kind: 'outputSequence', output: 'aLamp', values: [true, false, true, false] } },
          { id: 'l82-edge-b', text: 'B preempted in, then cleared', expectation: { kind: 'outputSequence', output: 'bLamp', values: [true, false] } },
          { id: 'l82-edge-revoke', text: 'Revocation shown, then cleared', expectation: { kind: 'outputSequence', output: 'revokeLamp', values: [true, false] } },
          { id: 'l82-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Lost ack resends, then completes',
        category: 'recovery',
        events: [
          ev(10, 'requestA', { prio: 'std' }), ev(14, 'msgLost'),
          ev(22, 'ackReceived'), ev(30, 'aisleClear'),
        ],
        requirements: [
          { id: 'l82-rec-retries', text: 'One resend after the lost message', expectation: { kind: 'finalVar', variable: 'retries', op: '==', value: 1 } },
          { id: 'l82-rec-a', text: 'A held throughout, then released', expectation: { kind: 'outputSequence', output: 'aLamp', values: [true, false] } },
          { id: 'l82-rec-ack', text: 'Ack awaited, then received', expectation: { kind: 'outputSequence', output: 'ackLamp', values: [true, false] } },
          { id: 'l82-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never two holders in the aisle',
        category: 'safety',
        events: [
          ev(10, 'requestA', { prio: 'urgent' }), ev(15, 'requestB', { prio: 'urgent' }),
          ev(20, 'requestA', { prio: 'std' }),
        ],
        requirements: [
          { id: 'l82-safe-pair', text: 'A and B never hold together', expectation: { kind: 'invariant', guard: notBoth('aLamp', 'bLamp') } },
          { id: 'l82-safe-b', text: 'B legitimately preempted the downgraded A', expectation: { kind: 'outputAtEnd', output: 'bLamp', value: true } },
          { id: 'l82-safe-conf', text: 'One revocation issued', expectation: { kind: 'finalVar', variable: 'conflicts', op: '==', value: 1 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 83,
    title: 'Chemical processing plant',
    certification: 9,
    endResult: 'Staged processing with constraint trips and a latched safe shutdown.',
    steps: [
      'Coordinate the mixing, reaction, and separation stages',
      'Enforce temperature and pressure conditions at every boundary',
      'Trip to safe shutdown on any constraint violation',
      'Reset and restart cleanly after a trip',
    ],
    description:
      'A batch flows mixing (10 ticks) → reaction (15) → separation (10) → done. Temperature and pressure readings land continuously; at every hub evaluation a temperature of 80 or more, or pressure of 10 or more, trips the plant into its latched shutdown state — stages halt, timers cancel, the alarm shows. The trip latches even if readings later normalize; only reset returns the plant to idle, and the next start begins a fresh batch.',
    catalogs: {
      events: [
        { name: 'startBatch', label: 'Start batch' },
        { name: 'resetPressed', label: 'Reset pressed' },
        { name: 'tempReading', label: 'Temperature reading', payloadFields: [{ name: 'value', label: 'Temperature', type: 'number' }] },
        { name: 'pressureReading', label: 'Pressure reading', payloadFields: [{ name: 'value', label: 'Pressure', type: 'number' }] },
        timerEvent(['stage']),
      ],
      outputs: [
        { name: 'mixLamp', label: 'Mixing', initial: false },
        { name: 'reactLamp', label: 'Reacting', initial: false },
        { name: 'sepLamp', label: 'Separating', initial: false },
        { name: 'alarmLamp', label: 'Trip alarm', initial: false },
        { name: 'doneLamp', label: 'Batch complete', initial: false },
      ],
      variables: [
        { name: 'phase', label: 'Plant phase', type: 'enum', initial: 'idle', values: ['idle', 'mixing', 'reacting', 'separating', 'done', 'trip'] },
        { name: 'temp', label: 'Temperature band (40/70/90)', type: 'number', initial: 40, min: 0, max: 120 },
        { name: 'pressure', label: 'Pressure band (5/8/12)', type: 'number', initial: 5, min: 0, max: 20 },
        { name: 'batches', label: 'Completed batches', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'A constraint violation during any active stage trips the plant immediately.',
      'The trip latches until reset, whatever the readings do meanwhile.',
      'Batches count only when separation completes.',
    ],
    acceptance: [
      'A clean batch flows through all three stages',
      'A hot reaction trips the plant; reset restarts cleanly',
      'A pressure spike during mixing trips before reaction starts',
      'Normalized readings do not clear a latched trip',
    ],
    passScore: 760,
    parNodes: 28,
    hints: [
      "Sensor readings are continuous; only the threshold bands matter for the trip decisions.",
      "Trip checks take precedence over normal phase progression and are gated by the active phases.",
      "Each phase runs for its own time; a trip during an active phase cancels the stage timer and enters the trip condition.",
    ],
    scenarios: [
      {
        name: 'Clean batch',
        category: 'standard',
        events: [ev(10, 'startBatch')],
        requirements: [
          { id: 'l83-batches', text: 'One batch completed', expectation: { kind: 'finalVar', variable: 'batches', op: '==', value: 1 } },
          { id: 'l83-mix', text: 'Mixing ran', expectation: { kind: 'outputSequence', output: 'mixLamp', values: [true, false] } },
          { id: 'l83-react', text: 'Reaction ran', expectation: { kind: 'outputSequence', output: 'reactLamp', values: [true, false] } },
          { id: 'l83-sep', text: 'Separation ran', expectation: { kind: 'outputSequence', output: 'sepLamp', values: [true, false] } },
          { id: 'l83-done', text: 'Done at the end', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l83-noalarm', text: 'No trip', expectation: { kind: 'neverOutput', output: 'alarmLamp', value: true } },
          { id: 'l83-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Hot reaction trips, reset restarts',
        category: 'edge',
        events: [ev(10, 'startBatch'), ev(25, 'tempReading', { value: 85 }), ev(50, 'resetPressed'), ev(60, 'startBatch')],
        requirements: [
          { id: 'l83-edge-alarm', text: 'Alarm shown, then cleared by reset', expectation: { kind: 'outputSequence', output: 'alarmLamp', values: [true, false] } },
          { id: 'l83-edge-react', text: 'Reaction interrupted, then completed', expectation: { kind: 'outputSequence', output: 'reactLamp', values: [true, false, true, false] } },
          { id: 'l83-edge-batches', text: 'The restarted batch completes', expectation: { kind: 'finalVar', variable: 'batches', op: '==', value: 1 } },
          { id: 'l83-edge-done', text: 'Done at the end', expectation: { kind: 'outputAtEnd', output: 'doneLamp', value: true } },
          { id: 'l83-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Pressure trip during mixing',
        category: 'recovery',
        events: [ev(10, 'startBatch'), ev(15, 'pressureReading', { value: 12 }), ev(30, 'resetPressed'), ev(40, 'startBatch')],
        requirements: [
          { id: 'l83-rec-alarm', text: 'Alarm shown, then cleared', expectation: { kind: 'outputSequence', output: 'alarmLamp', values: [true, false] } },
          { id: 'l83-rec-mix', text: 'Mixing interrupted, then completed', expectation: { kind: 'outputSequence', output: 'mixLamp', values: [true, false, true, false] } },
          { id: 'l83-rec-sep', text: 'Separation ran on the second batch', expectation: { kind: 'outputSequence', output: 'sepLamp', values: [true, false] } },
          { id: 'l83-rec-batches', text: 'One batch completed after restart', expectation: { kind: 'finalVar', variable: 'batches', op: '==', value: 1 } },
          { id: 'l83-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Trip latches until reset',
        category: 'safety',
        events: [ev(10, 'startBatch'), ev(12, 'tempReading', { value: 95 }), ev(20, 'tempReading', { value: 40 })],
        requirements: [
          { id: 'l83-safe-react', text: 'Alarm never with reaction', expectation: { kind: 'invariant', guard: notBoth('alarmLamp', 'reactLamp') } },
          { id: 'l83-safe-sep', text: 'Alarm never with separation', expectation: { kind: 'invariant', guard: notBoth('alarmLamp', 'sepLamp') } },
          { id: 'l83-safe-alarm', text: 'Alarm latched at the end', expectation: { kind: 'outputAtEnd', output: 'alarmLamp', value: true } },
          { id: 'l83-safe-noreact', text: 'Reaction never started', expectation: { kind: 'neverOutput', output: 'reactLamp', value: true } },
          { id: 'l83-safe-phase', text: 'Plant still tripped', expectation: { kind: 'finalVar', variable: 'phase', op: '==', value: 'trip' } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 84,
    title: 'Autonomous mining fleet',
    certification: 9,
    endResult: 'Two trucks share one loader, deliver loads, and survive breakdowns.',
    steps: [
      'Assign vehicles to the single loader in turn',
      'Manage routes: load 10, haul 15, dump 5',
      'Coordinate loading so only one truck uses the loader',
      'Handle breakdowns — the other truck keeps delivering',
    ],
    description:
      'Truck 1 and truck 2 loop load (10 ticks, needs the loader) → haul (15) → dump (5). Only one truck may load at a time; the other waits by the loader. After three dumps the fleet parks. A breakdown halts that truck wherever it is — its pending stage timer is ignored while broken, the loader passes to its partner, and repair sends it back to the loader queue.',
    catalogs: {
      events: [
        { name: 'startFleet', label: 'Start fleet' },
        { name: 'breakdown', label: 'Truck breakdown', payloadFields: [{ name: 'truck', label: 'Truck', type: 'enum', values: ['t1', 't2'] }] },
        { name: 'repair', label: 'Truck repaired', payloadFields: [{ name: 'truck', label: 'Truck', type: 'enum', values: ['t1', 't2'] }] },
        timerEvent(['load1', 'haul1', 'dump1', 'load2', 'haul2', 'dump2']),
      ],
      outputs: [
        { name: 'truck1Lamp', label: 'Truck 1 working', initial: false },
        { name: 'truck2Lamp', label: 'Truck 2 working', initial: false },
        { name: 'loaderLamp', label: 'Loader in use', initial: false },
        { name: 'dumpLamp', label: 'A truck is dumping', initial: false },
        { name: 'alertLamp', label: 'A truck is broken down', initial: false },
      ],
      variables: [
        { name: 'pos1', label: 'Truck 1 position', type: 'enum', initial: 'idle', values: ['idle', 'wait', 'load', 'haul', 'dump', 'broken'] },
        { name: 'pos2', label: 'Truck 2 position', type: 'enum', initial: 'idle', values: ['idle', 'wait', 'load', 'haul', 'dump', 'broken'] },
        { name: 'dumps', label: 'Delivered loads', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Only one truck loads at a time; the loader lamp shows occupancy.',
      'A broken truck ignores its pending stage timer and stays dark.',
      'The fleet parks itself after three dumps.',
    ],
    acceptance: [
      'Both trucks deliver, alternating through the loader',
      'A breakdown mid-route keeps the partner delivering',
      'Repair returns the truck to the loader queue',
      'A truck broken while loading frees the loader immediately',
    ],
    passScore: 760,
    parNodes: 34,
    hints: [
      "Each truck's position is one of a small set of named places; the loader serves one truck at a time.",
      "Timer-driven advances must check whether the truck broke down before moving it on.",
      "A breakdown during loading hands the loader to the waiting partner in the same evaluation; the broken truck is not advanced.",
    ],
    scenarios: [
      {
        name: 'Fleet delivers three loads',
        category: 'standard',
        events: [ev(10, 'startFleet')],
        requirements: [
          { id: 'l84-dumps', text: 'Three loads delivered', expectation: { kind: 'finalVar', variable: 'dumps', op: '==', value: 3 } },
          { id: 'l84-loader', text: 'Loader free at the end', expectation: { kind: 'outputAtEnd', output: 'loaderLamp', value: false } },
          { id: 'l84-noalert', text: 'No breakdowns', expectation: { kind: 'neverOutput', output: 'alertLamp', value: true } },
          { id: 'l84-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Truck 2 breaks down, partner carries on',
        category: 'edge',
        events: [ev(10, 'startFleet'), ev(28, 'breakdown', { truck: 't2' }), ev(70, 'repair', { truck: 't2' })],
        requirements: [
          { id: 'l84-edge-alert', text: 'Alert shown, then cleared by repair', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false] } },
          { id: 'l84-edge-dumps', text: 'Three loads still delivered', expectation: { kind: 'finalVar', variable: 'dumps', op: '==', value: 3 } },
          { id: 'l84-edge-loader', text: 'Loader free at the end', expectation: { kind: 'outputAtEnd', output: 'loaderLamp', value: false } },
          { id: 'l84-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Breakdown while loading',
        category: 'recovery',
        events: [ev(10, 'startFleet'), ev(15, 'breakdown', { truck: 't1' }), ev(40, 'repair', { truck: 't1' })],
        requirements: [
          { id: 'l84-rec-alert', text: 'Alert shown, then cleared by repair', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false] } },
          { id: 'l84-rec-dumps', text: 'Three loads delivered after recovery', expectation: { kind: 'finalVar', variable: 'dumps', op: '==', value: 3 } },
          { id: 'l84-rec-loader', text: 'Loader free at the end', expectation: { kind: 'outputAtEnd', output: 'loaderLamp', value: false } },
          { id: 'l84-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Broken truck stays parked and dark',
        category: 'safety',
        events: [ev(10, 'startFleet'), ev(12, 'breakdown', { truck: 't1' })],
        requirements: [
          { id: 'l84-safe-t1', text: 'Truck 1 dark at the end', expectation: { kind: 'outputAtEnd', output: 'truck1Lamp', value: false } },
          { id: 'l84-safe-alert', text: 'Alert latched at the end', expectation: { kind: 'outputAtEnd', output: 'alertLamp', value: true } },
          { id: 'l84-safe-dumps', text: 'Truck 2 delivered all three alone', expectation: { kind: 'finalVar', variable: 'dumps', op: '==', value: 3 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 85,
    title: 'Life-support monitoring network',
    certification: 9,
    endResult: 'Device alarms are prioritized; silence itself escalates.',
    steps: [
      'Monitor oxygen, CO2, and power reports',
      'Prioritize alarms — critical masks warning',
      'Detect communication failure with a 12-tick watchdog',
      'Escalate when alarms coincide with silence',
    ],
    description:
      'Three devices report health continuously; every report restarts a 12-tick watchdog. Oxygen bad is critical; CO2 or power bad is a warning, shown only while nothing critical is active. If the watchdog expires the network declares a communications fault; a fault coinciding with any device alarm escalates. Any fresh report clears the communications fault and restarts the watchdog.',
    catalogs: {
      events: [
        {
          name: 'report',
          label: 'Device report',
          payloadFields: [
            { name: 'device', label: 'Device', type: 'enum', values: ['o2', 'co2', 'pwr'] },
            { name: 'ok', label: 'Healthy', type: 'boolean' },
          ],
        },
        timerEvent(['wd']),
      ],
      outputs: [
        { name: 'okLamp', label: 'All healthy', initial: false },
        { name: 'warnLamp', label: 'Warning', initial: false },
        { name: 'critLamp', label: 'Critical', initial: false },
        { name: 'commLamp', label: 'Communications fault', initial: false },
        { name: 'escalateLamp', label: 'Escalated', initial: false },
      ],
      variables: [
        { name: 'o2Bad', label: 'Oxygen fault', type: 'boolean', initial: false },
        { name: 'co2Bad', label: 'CO2 fault', type: 'boolean', initial: false },
        { name: 'pwrBad', label: 'Power fault', type: 'boolean', initial: false },
        { name: 'commFault', label: 'Communications fault', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Critical masks warning: the warn lamp shows only with no critical active.',
      'Silence alone faults comms; silence plus any device alarm escalates.',
      'Any report clears the comms fault and restarts the watchdog.',
    ],
    acceptance: [
      'A CO2 fault warns, then clears back to healthy',
      'Oxygen critical masks an active warning, which returns when O2 recovers',
      'Silence during a critical fault escalates until a report lands',
      'Unreported oxygen failure escalates on watchdog expiry',
    ],
    passScore: 760,
    parNodes: 30,
    hints: [
      "Five alarm lamps are derived from six independent flags; consistency at every boundary is the requirement.",
      "Communication faults are cleared before status is re-evaluated so the watchdog restarts in a comms-healthy condition.",
      "Escalation is on exactly when comms are faulty and any alarm flag is set; the watchdog is active only while comms are healthy.",
    ],
    scenarios: [
      {
        name: 'Warning, then healthy',
        category: 'standard',
        events: [
          ev(10, 'report', { device: 'co2', ok: false }),
          ev(20, 'report', { device: 'co2', ok: true }),
          ev(30, 'report', { device: 'o2', ok: true }),
        ],
        requirements: [
          { id: 'l85-warn', text: 'Warning shown, then cleared', expectation: { kind: 'outputSequence', output: 'warnLamp', values: [true, false] } },
          { id: 'l85-ok', text: 'Healthy lamp lost, then restored', expectation: { kind: 'outputSequence', output: 'okLamp', values: [false, true] } },
          { id: 'l85-nocrit', text: 'Never critical', expectation: { kind: 'neverOutput', output: 'critLamp', value: true } },
          { id: 'l85-nocomm', text: 'Endless silence eventually faults comms', expectation: { kind: 'outputSequence', output: 'commLamp', values: [true] } },
          { id: 'l85-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Critical masks warning',
        category: 'edge',
        events: [
          ev(10, 'report', { device: 'co2', ok: false }),
          ev(20, 'report', { device: 'o2', ok: false }),
          ev(30, 'report', { device: 'o2', ok: true }),
          ev(40, 'report', { device: 'co2', ok: true }),
        ],
        requirements: [
          { id: 'l85-edge-warn', text: 'Warning masked by critical, then visible again', expectation: { kind: 'outputSequence', output: 'warnLamp', values: [true, false, true, false] } },
          { id: 'l85-edge-crit', text: 'Critical shown, then cleared', expectation: { kind: 'outputSequence', output: 'critLamp', values: [true, false] } },
          { id: 'l85-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Silence escalates, report restores',
        category: 'recovery',
        events: [ev(10, 'report', { device: 'o2', ok: false }), ev(35, 'report', { device: 'pwr', ok: true })],
        requirements: [
          { id: 'l85-rec-comm', text: 'Comms fault on silence, cleared by report, then silence again', expectation: { kind: 'outputSequence', output: 'commLamp', values: [true, false, true] } },
          { id: 'l85-rec-esc', text: 'Escalation follows the comms fault while O2 is bad', expectation: { kind: 'outputSequence', output: 'escalateLamp', values: [true, false, true] } },
          { id: 'l85-rec-crit', text: 'Critical latched at the end', expectation: { kind: 'outputAtEnd', output: 'critLamp', value: true } },
          { id: 'l85-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Oxygen failure escalates in silence',
        category: 'safety',
        events: [ev(10, 'report', { device: 'o2', ok: false })],
        requirements: [
          { id: 'l85-safe-escinv', text: 'Escalation only with critical behind it', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('escalateLamp') }, outIs('critLamp')] } } },
          { id: 'l85-safe-crit', text: 'Critical at the end', expectation: { kind: 'outputAtEnd', output: 'critLamp', value: true } },
          { id: 'l85-safe-esc', text: 'Escalated at the end', expectation: { kind: 'outputAtEnd', output: 'escalateLamp', value: true } },
          { id: 'l85-safe-comm', text: 'Comms fault at the end', expectation: { kind: 'outputAtEnd', output: 'commLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 86,
    title: 'Automated shipping terminal',
    certification: 9,
    endResult: 'Cranes stage containers into a finite yard without ever overfilling it.',
    steps: [
      'Coordinate two cranes and the container queue',
      'Assign arriving containers to idle cranes',
      'Manage yard capacity — full yard idles the cranes',
      'Prevent collisions and track shipments',
    ],
    description:
      'Containers arrive into a queue. An idle, healthy crane takes one (12-tick move) and stages it in the yard, which holds at most 3. When the yard is full both cranes wait — queue included — until a ship collects a container and frees a slot. A crane fault stops that crane mid-move and returns its container to the queue; repair puts it back into rotation.',
    catalogs: {
      events: [
        { name: 'containerArrives', label: 'Container arrives' },
        { name: 'shipCollected', label: 'Ship collects a container' },
        { name: 'craneFault', label: 'Crane fault', payloadFields: [{ name: 'crane', label: 'Crane', type: 'enum', values: ['crane1', 'crane2'] }] },
        { name: 'craneFixed', label: 'Crane repaired', payloadFields: [{ name: 'crane', label: 'Crane', type: 'enum', values: ['crane1', 'crane2'] }] },
        timerEvent(['move1', 'move2']),
      ],
      outputs: [
        { name: 'crane1Lamp', label: 'Crane 1 moving', initial: false },
        { name: 'crane2Lamp', label: 'Crane 2 moving', initial: false },
        { name: 'yardFullLamp', label: 'Yard full', initial: false },
        { name: 'faultLamp', label: 'A crane is faulted', initial: false },
      ],
      variables: [
        { name: 'queue', label: 'Containers waiting', type: 'number', initial: 0, min: 0, max: 4 },
        { name: 'yard', label: 'Containers in yard', type: 'number', initial: 0, min: 0, max: 3 },
        { name: 'busy1', label: 'Crane 1 busy', type: 'boolean', initial: false },
        { name: 'busy2', label: 'Crane 2 busy', type: 'boolean', initial: false },
        { name: 'fault1', label: 'Crane 1 faulted', type: 'boolean', initial: false },
        { name: 'fault2', label: 'Crane 2 faulted', type: 'boolean', initial: false },
        { name: 'moved', label: 'Containers staged', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'A crane only starts a move when the yard has a free slot.',
      'The yard-full lamp shows exactly when yard == 3; cranes idle then, queue or not.',
      'A faulted crane drops its container back to the queue.',
    ],
    acceptance: [
      'Arriving containers are staged by the two cranes in turn',
      'A full yard idles cranes until a ship frees a slot, then staging resumes',
      'A mid-move fault returns the container and lights the fault lamp',
      'Repair returns the crane to rotation',
    ],
    passScore: 760,
    parNodes: 30,
    hints: [
      "Cranes dispatch only from a healthy idle condition when work is queued and the yard has capacity.",
      "Completions update moved, yard and busy counts and then re-evaluate dispatch; a faulted crane branches on whether it was carrying.",
      "A fault on a busy crane returns the container to the queue; a fault on an idle crane does not; dispatch chooses an idle healthy crane when a job exists.",
    ],
    scenarios: [
      {
        name: 'Two containers staged',
        category: 'standard',
        events: [ev(5, 'containerArrives'), ev(10, 'containerArrives')],
        requirements: [
          { id: 'l86-moved', text: 'Two containers staged', expectation: { kind: 'finalVar', variable: 'moved', op: '==', value: 2 } },
          { id: 'l86-yard', text: 'Both in the yard', expectation: { kind: 'finalVar', variable: 'yard', op: '==', value: 2 } },
          { id: 'l86-nofull', text: 'Yard never filled', expectation: { kind: 'neverOutput', output: 'yardFullLamp', value: true } },
          { id: 'l86-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Yard fills, ship frees a slot',
        category: 'edge',
        events: [
          ev(5, 'containerArrives'), ev(6, 'containerArrives'), ev(7, 'containerArrives'),
          ev(8, 'containerArrives'), ev(9, 'containerArrives'), ev(50, 'shipCollected'),
        ],
        requirements: [
          { id: 'l86-edge-full', text: 'Yard filled, freed by the ship, filled again', expectation: { kind: 'outputSequence', output: 'yardFullLamp', values: [true, false, true] } },
          { id: 'l86-edge-crane1', text: 'Crane 1 worked, waited full, resumed', expectation: { kind: 'outputSequence', output: 'crane1Lamp', values: [true, false, true, false] } },
          { id: 'l86-edge-moved', text: 'Five containers staged', expectation: { kind: 'finalVar', variable: 'moved', op: '==', value: 5 } },
          { id: 'l86-edge-yard', text: 'Yard full again at the end', expectation: { kind: 'finalVar', variable: 'yard', op: '==', value: 3 } },
          { id: 'l86-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Crane 2 faults mid-move',
        category: 'recovery',
        events: [
          ev(5, 'containerArrives'), ev(6, 'containerArrives'),
          ev(10, 'craneFault', { crane: 'crane2' }), ev(40, 'craneFixed', { crane: 'crane2' }),
        ],
        requirements: [
          { id: 'l86-rec-fault', text: 'Fault shown, then cleared by repair', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l86-rec-moved', text: 'Both containers eventually staged', expectation: { kind: 'finalVar', variable: 'moved', op: '==', value: 2 } },
          { id: 'l86-rec-yard', text: 'Both in the yard', expectation: { kind: 'finalVar', variable: 'yard', op: '==', value: 2 } },
          { id: 'l86-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Full yard with a faulted crane',
        category: 'safety',
        events: [
          ev(5, 'containerArrives'), ev(6, 'containerArrives'), ev(8, 'containerArrives'),
          ev(35, 'craneFault', { crane: 'crane1' }),
        ],
        requirements: [
          { id: 'l86-safe-never3', text: 'Never both cranes moving into a full yard', expectation: { kind: 'invariant', guard: { kind: 'not', expr: { kind: 'and', exprs: [outIs('crane1Lamp'), outIs('crane2Lamp'), outIs('yardFullLamp')] } } } },
          { id: 'l86-safe-full', text: 'Yard full at the end', expectation: { kind: 'outputAtEnd', output: 'yardFullLamp', value: true } },
          { id: 'l86-safe-fault', text: 'Fault latched at the end', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l86-safe-yard', text: 'Three in the yard', expectation: { kind: 'finalVar', variable: 'yard', op: '==', value: 3 } },
          { id: 'l86-safe-moved', text: 'Three staged', expectation: { kind: 'finalVar', variable: 'moved', op: '==', value: 3 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 87,
    title: 'Redundant power management',
    certification: 9,
    endResult: 'Load transfers between sources safely, without flapping or blackout.',
    steps: [
      'Synchronize the primary and backup sources',
      'Detect source failure through a 5-tick debounce',
      'Transfer the load (6 ticks) and dwell 20 ticks before any return',
      'Prevent unstable switching when a source flaps',
    ],
    description:
      'Source A carries the load. If A fails, a 5-tick debounce rides through glitches; a confirmed failure transfers the load to B over 6 ticks. B then dwells for 20 ticks before A may take the load back — a flapping A cannot thrash the transfer. If B also fails, the load goes dark until either source is repaired and resynchronized (2 ticks).',
    catalogs: {
      events: [
        { name: 'srcAFailed', label: 'Source A failed' },
        { name: 'srcARepaired', label: 'Source A repaired' },
        { name: 'srcBFailed', label: 'Source B failed' },
        { name: 'srcBRepaired', label: 'Source B repaired' },
        timerEvent(['detect', 'xfer', 'dwell', 'sync']),
      ],
      outputs: [
        { name: 'srcALamp', label: 'Source A feeding', initial: false },
        { name: 'srcBLamp', label: 'Source B feeding', initial: false },
        { name: 'faultLamp', label: 'Source A fault', initial: false },
        { name: 'transferLamp', label: 'Transfer in progress', initial: false },
        { name: 'blackoutLamp', label: 'Load unserved', initial: false },
      ],
      variables: [
        { name: 'aOk', label: 'Source A healthy', type: 'boolean', initial: true },
        { name: 'bOk', label: 'Source B healthy', type: 'boolean', initial: true },
        { name: 'phase', label: 'Power phase', type: 'enum', initial: 'onA', values: ['onA', 'detect', 'xferAB', 'onB', 'dwell', 'xferBA', 'syncBack', 'blackout'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Exactly one source feeds the load outside transfer and blackout phases.',
      'Return to A waits out the dwell even if A recovers early.',
      'Blackout only when no healthy source can carry the load.',
    ],
    acceptance: [
      'A failure transfers the load to B and back after repair + dwell',
      'A flapping A visits B exactly once',
      'Losing B while on B blackouts until A is repaired and synced',
      'Both sources never feed at once',
    ],
    passScore: 760,
    parNodes: 30,
    hints: [
      "Source health (A and B) changes independently of the power phase, and phases follow a timed sequence.",
      "The fault lamp is owned by source-health events, not by phase transitions, so the two never disagree.",
      "Phases move detect \u2192 transfer \u2192 dwell \u2192 return on their timers; entering transfer cancels the dwell timer so a stale expiry cannot fire.",
    ],
    scenarios: [
      {
        name: 'A fails, B carries, A returns',
        category: 'standard',
        events: [ev(10, 'srcAFailed'), ev(60, 'srcARepaired')],
        requirements: [
          { id: 'l87-b', text: 'B fed, then A resumed', expectation: { kind: 'outputSequence', output: 'srcBLamp', values: [true, false] } },
          { id: 'l87-a', text: 'A lost the load, then regained it', expectation: { kind: 'outputSequence', output: 'srcALamp', values: [false, true] } },
          { id: 'l87-xfer', text: 'Two transfers shown', expectation: { kind: 'outputSequence', output: 'transferLamp', values: [true, false, true, false] } },
          { id: 'l87-noblack', text: 'No blackout', expectation: { kind: 'neverOutput', output: 'blackoutLamp', value: true } },
          { id: 'l87-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Flapping A does not thrash',
        category: 'edge',
        events: [ev(10, 'srcAFailed'), ev(18, 'srcARepaired'), ev(24, 'srcAFailed'), ev(30, 'srcARepaired')],
        requirements: [
          { id: 'l87-edge-b', text: 'B visited exactly once', expectation: { kind: 'outputSequence', output: 'srcBLamp', values: [true, false] } },
          { id: 'l87-edge-a', text: 'A lost, then finally regained the load', expectation: { kind: 'outputSequence', output: 'srcALamp', values: [false, true] } },
          { id: 'l87-edge-noblack', text: 'No blackout during flapping', expectation: { kind: 'neverOutput', output: 'blackoutLamp', value: true } },
          { id: 'l87-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Both down, A restores the load',
        category: 'recovery',
        events: [ev(10, 'srcAFailed'), ev(30, 'srcBFailed'), ev(50, 'srcARepaired')],
        requirements: [
          { id: 'l87-rec-black', text: 'Blackout shown, then cleared', expectation: { kind: 'outputSequence', output: 'blackoutLamp', values: [true, false] } },
          { id: 'l87-rec-b', text: 'B fed briefly, then lost', expectation: { kind: 'outputSequence', output: 'srcBLamp', values: [true, false] } },
          { id: 'l87-rec-a', text: 'A restored after sync', expectation: { kind: 'outputSequence', output: 'srcALamp', values: [false, true] } },
          { id: 'l87-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Single feed at all times',
        category: 'safety',
        events: [ev(10, 'srcAFailed'), ev(12, 'srcBFailed')],
        requirements: [
          { id: 'l87-safe-pair', text: 'Sources never feed together', expectation: { kind: 'invariant', guard: notBoth('srcALamp', 'srcBLamp') } },
          { id: 'l87-safe-black', text: 'Blackout at the end', expectation: { kind: 'outputAtEnd', output: 'blackoutLamp', value: true } },
          { id: 'l87-safe-a', text: 'A dark at the end', expectation: { kind: 'outputAtEnd', output: 'srcALamp', value: false } },
          { id: 'l87-safe-b', text: 'B dark at the end', expectation: { kind: 'outputAtEnd', output: 'srcBLamp', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 88,
    title: 'Autonomous factory cells',
    certification: 9,
    endResult: 'Independent cells produce in parallel; the line ships complete sets.',
    steps: [
      'Schedule three independent cells (12/18/24 ticks)',
      'Synchronize output — a set ships only when all cells are done',
      'Let a faulted cell stall locally without stopping its peers',
      'Recover the cell and complete the set',
    ],
    description:
      'Three cells machine in parallel on 12/18/24-tick cycles. When all three have finished a part and none is faulted, the set ships (3-tick sync) and a fresh set begins; after two sets the line parks. A cell fault halts only that cell — its timer is cancelled and its done flag withheld — while its peers finish and wait. Repair restarts just that cell.',
    catalogs: {
      events: [
        { name: 'startLine', label: 'Start line' },
        { name: 'cellFault', label: 'Cell fault', payloadFields: [{ name: 'cell', label: 'Cell', type: 'enum', values: ['c1', 'c2', 'c3'] }] },
        { name: 'cellRepair', label: 'Cell repaired', payloadFields: [{ name: 'cell', label: 'Cell', type: 'enum', values: ['c1', 'c2', 'c3'] }] },
        timerEvent(['c1', 'c2', 'c3', 'ship']),
      ],
      outputs: [
        { name: 'cell1Lamp', label: 'Cell 1 running', initial: false },
        { name: 'cell2Lamp', label: 'Cell 2 running', initial: false },
        { name: 'cell3Lamp', label: 'Cell 3 running', initial: false },
        { name: 'readyLamp', label: 'Complete set ready', initial: false },
        { name: 'alertLamp', label: 'A cell is faulted', initial: false },
      ],
      variables: [
        { name: 'done1', label: 'Cell 1 finished its part', type: 'boolean', initial: false },
        { name: 'done2', label: 'Cell 2 finished its part', type: 'boolean', initial: false },
        { name: 'done3', label: 'Cell 3 finished its part', type: 'boolean', initial: false },
        { name: 'fault1', label: 'Cell 1 faulted', type: 'boolean', initial: false },
        { name: 'fault2', label: 'Cell 2 faulted', type: 'boolean', initial: false },
        { name: 'fault3', label: 'Cell 3 faulted', type: 'boolean', initial: false },
        { name: 'shipped', label: 'Sets shipped', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'A set ships only when every cell is done and none is faulted.',
      'A faulted cell\'s timer is cancelled and cannot complete its part.',
      'The line parks after two shipped sets.',
    ],
    acceptance: [
      'Two complete sets ship and the line parks',
      'A cell-2 fault stalls shipment until repair, peers unaffected',
      'Repairing cell 3 restarts only cell 3',
      'A permanently faulted cell blocks shipping forever',
    ],
    passScore: 760,
    parNodes: 32,
    hints: [
      "Cell states combine done and fault flags; a cell's lamp shows exactly when it is neither done nor faulted.",
      "Cell timers start once per production set \u2014 at line start and after a ship synchronization \u2014 not on ordinary re-entries.",
      "Completions are ignored for faulted cells; the ship boundary restarts every cell's timer; line start begins the first set.",
    ],
    scenarios: [
      {
        name: 'Line ships two full sets',
        category: 'standard',
        events: [ev(10, 'startLine')],
        requirements: [
          { id: 'l88-shipped', text: 'Two sets shipped', expectation: { kind: 'finalVar', variable: 'shipped', op: '==', value: 2 } },
          { id: 'l88-ready', text: 'Ready shown for each set', expectation: { kind: 'outputSequence', output: 'readyLamp', values: [true, false, true, false] } },
          { id: 'l88-cell1', text: 'Cell 1 ran, finished, ran, parked', expectation: { kind: 'outputSequence', output: 'cell1Lamp', values: [false, true, false] } },
          { id: 'l88-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Cell 2 fault stalls the set',
        category: 'edge',
        events: [ev(10, 'startLine'), ev(20, 'cellFault', { cell: 'c2' }), ev(45, 'cellRepair', { cell: 'c2' })],
        requirements: [
          { id: 'l88-edge-alert', text: 'Alert shown, then cleared by repair', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false] } },
          { id: 'l88-edge-shipped', text: 'Two sets eventually ship', expectation: { kind: 'finalVar', variable: 'shipped', op: '==', value: 2 } },
          { id: 'l88-edge-ready', text: 'Ready shown only for completed sets', expectation: { kind: 'outputSequence', output: 'readyLamp', values: [true, false, true, false] } },
          { id: 'l88-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Cell 3 fault, peers wait',
        category: 'recovery',
        events: [ev(10, 'startLine'), ev(15, 'cellFault', { cell: 'c3' }), ev(50, 'cellRepair', { cell: 'c3' })],
        requirements: [
          { id: 'l88-rec-alert', text: 'Alert shown, then cleared', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false] } },
          { id: 'l88-rec-shipped', text: 'Two sets ship after recovery', expectation: { kind: 'finalVar', variable: 'shipped', op: '==', value: 2 } },
          { id: 'l88-rec-cell3', text: 'Cell 3 stalled, resumed, then ran the second set', expectation: { kind: 'outputSequence', output: 'cell3Lamp', values: [true, false, true, false] } },
          { id: 'l88-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Faulty cell never ships',
        category: 'safety',
        events: [ev(10, 'startLine'), ev(12, 'cellFault', { cell: 'c1' })],
        requirements: [
          { id: 'l88-safe-pair', text: 'Alert never with a ready set', expectation: { kind: 'invariant', guard: notBoth('alertLamp', 'readyLamp') } },
          { id: 'l88-safe-shipped', text: 'Nothing shipped', expectation: { kind: 'finalVar', variable: 'shipped', op: '==', value: 0 } },
          { id: 'l88-safe-alert', text: 'Alert latched at the end', expectation: { kind: 'outputAtEnd', output: 'alertLamp', value: true } },
          { id: 'l88-safe-noready', text: 'Ready never shown', expectation: { kind: 'neverOutput', output: 'readyLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 89,
    title: 'Emergency response network',
    certification: 9,
    endResult: 'Incidents are classified, crews dispatched, critical preempts, stalls escalate.',
    steps: [
      'Detect incidents and classify severity (sev1–sev3)',
      'Allocate two crews to the highest-severity work',
      'Let a sev3 incident preempt a crew from weaker work',
      'Escalate anything unresolved for 30 ticks',
    ],
    description:
      'Two crews (slots 1 and 2) take incidents by severity. A fresh incident goes to a free crew; with both busy it pends — keeping only the most severe pending incident. A pending sev3 preempts the weaker crew\'s incident, which drops back to pending. An escalation timer (30 ticks) starts whenever an incident is dispatched; expiry escalates until that crew resolves its incident. Resolving dispatches the pending incident to the freed crew.',
    catalogs: {
      events: [
        { name: 'incident', label: 'Incident reported', payloadFields: [{ name: 'sev', label: 'Severity', type: 'enum', values: ['sev1', 'sev2', 'sev3'] }] },
        { name: 'resolved', label: 'Crew finished', payloadFields: [{ name: 'crew', label: 'Crew', type: 'enum', values: ['c1', 'c2'] }] },
        timerEvent(['esc']),
      ],
      outputs: [
        { name: 'crew1Lamp', label: 'Crew 1 busy', initial: false },
        { name: 'crew2Lamp', label: 'Crew 2 busy', initial: false },
        { name: 'critLamp', label: 'Critical incident active', initial: false },
        { name: 'alertLamp', label: 'Any incident active or pending', initial: false },
        { name: 'escalateLamp', label: 'Escalated', initial: false },
      ],
      variables: [
        { name: 'slot1', label: 'Crew 1 severity (0 free)', type: 'number', initial: 0, min: 0, max: 3 },
        { name: 'slot2', label: 'Crew 2 severity (0 free)', type: 'number', initial: 0, min: 0, max: 3 },
        { name: 'pendSev', label: 'Pending severity', type: 'number', initial: 0, min: 0, max: 3 },
        { name: 'escalated', label: 'Escalation latched', type: 'boolean', initial: false },
        { name: 'preemptions', label: 'Preemptions issued', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'At most two incidents are active; the rest pend (most severe wins the slot).',
      'A pending sev3 preempts the weaker active incident immediately.',
      'Escalation shows only while an incident remains unresolved past 30 ticks.',
    ],
    acceptance: [
      'A sev2 is dispatched and resolved normally',
      'A sev3 preempts a sev1; the sev1 is redispatched after',
      'An unresolved incident escalates at 30 ticks',
      'Critical always holds a crew',
    ],
    passScore: 760,
    parNodes: 34,
    hints: [
      "Two severity slots hold current incidents; one waiting slot keeps the most severe pending incident.",
      "Dispatch and preemption are decided from the slot contents at the moment an event lands.",
      "A more severe incident preempts a less severe active one; the escalation timer restarts on each dispatch and resolving clears the latch.",
    ],
    scenarios: [
      {
        name: 'Dispatch and resolve',
        category: 'standard',
        events: [ev(10, 'incident', { sev: 'sev2' }), ev(25, 'resolved', { crew: 'c1' })],
        requirements: [
          { id: 'l89-alert', text: 'Incident shown, then cleared', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false] } },
          { id: 'l89-crew1', text: 'Crew 1 dispatched, then free', expectation: { kind: 'outputSequence', output: 'crew1Lamp', values: [true, false] } },
          { id: 'l89-nocrit', text: 'Never critical', expectation: { kind: 'neverOutput', output: 'critLamp', value: true } },
          { id: 'l89-pre', text: 'No preemptions', expectation: { kind: 'finalVar', variable: 'preemptions', op: '==', value: 0 } },
          { id: 'l89-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Critical preempts standard',
        category: 'edge',
        events: [
          ev(10, 'incident', { sev: 'sev1' }), ev(15, 'incident', { sev: 'sev1' }),
          ev(20, 'incident', { sev: 'sev3' }), ev(35, 'resolved', { crew: 'c1' }),
          ev(45, 'resolved', { crew: 'c2' }), ev(55, 'resolved', { crew: 'c1' }),
        ],
        requirements: [
          { id: 'l89-edge-pre', text: 'One preemption issued', expectation: { kind: 'finalVar', variable: 'preemptions', op: '==', value: 1 } },
          { id: 'l89-edge-crit', text: 'Critical shown, then cleared', expectation: { kind: 'outputSequence', output: 'critLamp', values: [true, false] } },
          { id: 'l89-edge-alert', text: 'Alert held until the last resolve', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false] } },
          { id: 'l89-edge-crew2', text: 'Crew 2 busy until its resolve', expectation: { kind: 'outputSequence', output: 'crew2Lamp', values: [true, false] } },
          { id: 'l89-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Unresolved incident escalates',
        category: 'recovery',
        events: [ev(10, 'incident', { sev: 'sev2' }), ev(50, 'resolved', { crew: 'c1' })],
        requirements: [
          { id: 'l89-rec-esc', text: 'Escalation shown, then cleared on resolve', expectation: { kind: 'outputSequence', output: 'escalateLamp', values: [true, false] } },
          { id: 'l89-rec-alert', text: 'Alert shown throughout', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false] } },
          { id: 'l89-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Critical always holds a crew',
        category: 'safety',
        events: [ev(10, 'incident', { sev: 'sev1' }), ev(15, 'incident', { sev: 'sev2' }), ev(20, 'incident', { sev: 'sev3' })],
        requirements: [
          { id: 'l89-safe-crew', text: 'Critical only with a crew behind it', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('critLamp') }, outIs('crew1Lamp'), outIs('crew2Lamp')] } } },
          { id: 'l89-safe-crit', text: 'Critical active at the end', expectation: { kind: 'outputAtEnd', output: 'critLamp', value: true } },
          { id: 'l89-safe-alert', text: 'Alert at the end', expectation: { kind: 'outputAtEnd', output: 'alertLamp', value: true } },
          { id: 'l89-safe-pre', text: 'One preemption issued', expectation: { kind: 'finalVar', variable: 'preemptions', op: '==', value: 1 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 90,
    title: 'Partition-tolerant control network',
    certification: 9,
    endResult: 'Local control survives a partition; stale leader commands are rejected.',
    steps: [
      'Detect the partition and enter local operation',
      'Accept local commands while the leader is unreachable',
      'Reject leader commands with stale epochs after resync',
      'Resynchronize safely and resume leader control',
    ],
    description:
      'A controller alternates between run and hold under leader commands tagged with an epoch. While partitioned it ignores the leader and takes local commands; the local lamp shows. Healing starts a 5-tick resync; the cleared epoch then increments, so any in-flight leader command from before the partition arrives stale and is rejected (stale lamp, counter). Fresh-epoch commands resume control immediately.',
    catalogs: {
      events: [
        {
          name: 'leaderCmd',
          label: 'Leader command',
          payloadFields: [
            { name: 'epoch', label: 'Epoch', type: 'number' },
            { name: 'mode', label: 'Mode', type: 'enum', values: ['run', 'hold'] },
          ],
        },
        { name: 'localCmd', label: 'Local command', payloadFields: [{ name: 'mode', label: 'Mode', type: 'enum', values: ['run', 'hold'] }] },
        { name: 'partitionLost', label: 'Partition lost' },
        { name: 'partitionHealed', label: 'Partition healed' },
        timerEvent(['sync']),
      ],
      outputs: [
        { name: 'runLamp', label: 'Running', initial: false },
        { name: 'holdLamp', label: 'Holding', initial: false },
        { name: 'localLamp', label: 'Local (partitioned) operation', initial: false },
        { name: 'staleLamp', label: 'Stale command rejected', initial: false },
        { name: 'syncLamp', label: 'Synchronized with leader', initial: false },
      ],
      variables: [
        { name: 'mode', label: 'Controller mode', type: 'enum', initial: 'hold', values: ['hold', 'run'] },
        { name: 'partitioned', label: 'Partitioned', type: 'boolean', initial: false },
        { name: 'synced', label: 'Resync completed', type: 'boolean', initial: true },
        { name: 'phase', label: 'Link phase', type: 'enum', initial: 'normal', values: ['normal', 'syncing'] },
        { name: 'epoch', label: 'Accepted epoch', type: 'number', initial: 1, min: 0, max: 10 },
        { name: 'cmdEpoch', label: 'Last command epoch', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'cmdMode', label: 'Last command mode', type: 'enum', initial: 'hold', values: ['hold', 'run'] },
        { name: 'staleFlag', label: 'Last command rejected', type: 'boolean', initial: false },
        { name: 'rejected', label: 'Rejected commands', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Leader commands are accepted only when connected, synced, and epoch-fresh.',
      'Local commands are accepted any time; local mode survives healing unchanged.',
      'Epoch increments exactly once per completed resync.',
    ],
    acceptance: [
      'Leader commands drive run/hold while connected',
      'During a partition, local commands rule and leader commands bounce',
      'After healing, pre-partition epochs are stale; the fresh epoch works',
      'Stale bursts never move the controller',
    ],
    passScore: 760,
    parNodes: 34,
    hints: [
      "Command payloads are validated against the current partition state, phase and command epoch before being accepted.",
      "Healing runs through a timed resynchronisation phase that advances the epoch before normal operation resumes.",
      "A command is accepted only when its epoch matches the current epoch and its mode is valid for the phase; resync runs five ticks then bumps the epoch.",
    ],
    scenarios: [
      {
        name: 'Leader commands drive the plant',
        category: 'standard',
        events: [ev(10, 'leaderCmd', { epoch: 1, mode: 'run' }), ev(20, 'leaderCmd', { epoch: 1, mode: 'hold' })],
        requirements: [
          { id: 'l90-run', text: 'Run shown, then hold', expectation: { kind: 'outputSequence', output: 'runLamp', values: [true, false] } },
          { id: 'l90-hold', text: 'Hold lost, then restored', expectation: { kind: 'outputSequence', output: 'holdLamp', values: [false, true] } },
          { id: 'l90-sync', text: 'Synchronized at the end', expectation: { kind: 'outputAtEnd', output: 'syncLamp', value: true } },
          { id: 'l90-rej', text: 'Nothing rejected', expectation: { kind: 'finalVar', variable: 'rejected', op: '==', value: 0 } },
          { id: 'l90-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Partition: local runs, stale leader rejected',
        category: 'edge',
        events: [
          ev(10, 'leaderCmd', { epoch: 1, mode: 'run' }), ev(20, 'partitionLost'),
          ev(25, 'localCmd', { mode: 'hold' }), ev(30, 'leaderCmd', { epoch: 1, mode: 'run' }),
          ev(40, 'partitionHealed'), ev(50, 'leaderCmd', { epoch: 1, mode: 'run' }),
          ev(60, 'leaderCmd', { epoch: 2, mode: 'run' }),
        ],
        requirements: [
          { id: 'l90-edge-rej', text: 'Two stale commands rejected', expectation: { kind: 'finalVar', variable: 'rejected', op: '==', value: 2 } },
          { id: 'l90-edge-run', text: 'Run, local hold, fresh run', expectation: { kind: 'outputSequence', output: 'runLamp', values: [true, false, true] } },
          { id: 'l90-edge-stale', text: 'Stale shown, cleared by the fresh command', expectation: { kind: 'outputSequence', output: 'staleLamp', values: [true, false] } },
          { id: 'l90-edge-local', text: 'Local shown, then cleared', expectation: { kind: 'outputSequence', output: 'localLamp', values: [true, false] } },
          { id: 'l90-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Local mode survives resync',
        category: 'recovery',
        events: [
          ev(10, 'leaderCmd', { epoch: 1, mode: 'run' }), ev(20, 'partitionLost'),
          ev(25, 'localCmd', { mode: 'hold' }), ev(40, 'partitionHealed'),
          ev(55, 'leaderCmd', { epoch: 2, mode: 'run' }),
        ],
        requirements: [
          { id: 'l90-rec-hold', text: 'Hold lost, locally set, then released', expectation: { kind: 'outputSequence', output: 'holdLamp', values: [false, true, false] } },
          { id: 'l90-rec-run', text: 'Run, local hold, run again', expectation: { kind: 'outputSequence', output: 'runLamp', values: [true, false, true] } },
          { id: 'l90-rec-epoch', text: 'Epoch advanced by the resync', expectation: { kind: 'finalVar', variable: 'epoch', op: '==', value: 2 } },
          { id: 'l90-rec-rej', text: 'Nothing rejected', expectation: { kind: 'finalVar', variable: 'rejected', op: '==', value: 0 } },
          { id: 'l90-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Stale commands never move the plant',
        category: 'safety',
        events: [
          ev(10, 'leaderCmd', { epoch: 1, mode: 'run' }), ev(20, 'partitionLost'),
          ev(30, 'partitionHealed'), ev(40, 'leaderCmd', { epoch: 1, mode: 'hold' }),
          ev(50, 'leaderCmd', { epoch: 1, mode: 'hold' }),
        ],
        requirements: [
          { id: 'l90-safe-inv', text: 'Stale lamp only with a rejection behind it', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('staleLamp') }, varCmp('rejected', '>=', 1)] } } },
          { id: 'l90-safe-syncinv', text: 'Never local and synced together', expectation: { kind: 'invariant', guard: notBoth('syncLamp', 'localLamp') } },
          { id: 'l90-safe-run', text: 'Still running at the end', expectation: { kind: 'outputAtEnd', output: 'runLamp', value: true } },
          { id: 'l90-safe-hold', text: 'Stale hold never landed', expectation: { kind: 'outputAtEnd', output: 'holdLamp', value: false } },
          { id: 'l90-safe-rej', text: 'Two rejections counted', expectation: { kind: 'finalVar', variable: 'rejected', op: '==', value: 2 } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];
