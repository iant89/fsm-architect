/**
 * Certification 10 — Master Engineer (Levels 91–100).
 *
 * Focus (spec §13): integrated systems, adversarial events, cascading
 * failures, and long-term stability. Every level composes patterns from
 * earlier certifications into one controller: ventilation bands with
 * access interlocks and a belt line (91), vessel scheduling over the
 * terminal allocator (92), traffic over a power budget (93), a buffered
 * processing pipeline (94), hospital power + HVAC (95), a priority-shedding
 * grid allocator (96), three independently-recovering subsystems (97),
 * single-bore tunnel reservations with evacuation (98), a three-load
 * resource arbitrator (99), and a full facility integration with power
 * phases, a material pipeline, quality rework, and a global e-stop (100).
 *
 * Where a system is too large for one honest EFSM, the level text states
 * the simplification plainly (as Certification 07 Level 63 did). Contracts
 * remain purely behavioral (§10.2).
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

export const CERT10_LEVELS: LevelDef[] = [
  {
    id: 91,
    title: 'Autonomous underground mine',
    certification: 10,
    endResult: 'Ventilation, personnel access, and the belt line run as one safe system.',
    steps: [
      'Coordinate ventilation with gas bands and airflow boost',
      'Control personnel access against the evacuation latch',
      'Route material on the belt (10 ticks per ton, three tons)',
      'Execute emergency procedures: e-stop halts the belt until inspected',
    ],
    description:
      'Gas bands drive the fans (under 3 → speed 1; 3–5 → 2; 6+ → 3 with alarm; lost airflow adds one speed silently). At gas 8+ the mine evacuates: the latch holds fan 3 until gas falls below 3, and the gate refuses new entrants meanwhile (denied counter). Miners underground light the gate lamp. The belt moves one ton per 10 ticks and parks after three; the emergency stop cancels the belt timer and latches until an inspection is recorded and reset pressed.',
    catalogs: {
      events: [
        { name: 'gasReading', label: 'Gas reading', payloadFields: [{ name: 'value', label: 'Gas level', type: 'number' }] },
        { name: 'airflowChanged', label: 'Airflow changed', payloadFields: [{ name: 'ok', label: 'Airflow OK', type: 'boolean' }] },
        { name: 'personIn', label: 'Miner enters' },
        { name: 'personOut', label: 'Miner exits' },
        { name: 'startConveyor', label: 'Start conveyor' },
        { name: 'stopConveyor', label: 'Stop conveyor' },
        { name: 'estopPressed', label: 'Emergency stop' },
        { name: 'inspectDone', label: 'Inspection completed' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['belt']),
      ],
      outputs: [
        { name: 'fan1Lamp', label: 'Fan speed 1', initial: false },
        { name: 'fan2Lamp', label: 'Fan speed 2', initial: false },
        { name: 'fan3Lamp', label: 'Fan speed 3', initial: false },
        { name: 'alarmLamp', label: 'High gas alarm', initial: false },
        { name: 'evacLamp', label: 'Evacuation ordered', initial: false },
        { name: 'gateLamp', label: 'Miners underground', initial: false },
        { name: 'deniedLamp', label: 'Entry denied', initial: false },
        { name: 'beltLamp', label: 'Belt running', initial: false },
        { name: 'estopLamp', label: 'Emergency stop latched', initial: false },
      ],
      variables: [
        { name: 'gas', label: 'Latest gas reading', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'airflowOk', label: 'Airflow healthy', type: 'boolean', initial: true },
        { name: 'fanSpeed', label: 'Current fan speed', type: 'number', initial: 1, min: 0, max: 3 },
        { name: 'evacuating', label: 'Evacuation latched', type: 'boolean', initial: false },
        { name: 'miners', label: 'Miners underground', type: 'number', initial: 0, min: 0, max: 6 },
        { name: 'beltOn', label: 'Belt requested', type: 'boolean', initial: false },
        { name: 'tons', label: 'Tons delivered', type: 'number', initial: 0, min: 0, max: 5 },
        { name: 'estopped', label: 'Cell stopped', type: 'boolean', initial: false },
        { name: 'inspected', label: 'Inspection recorded', type: 'boolean', initial: false },
        { name: 'denied', label: 'Denied entries', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Evacuation (gas ≥ 8) latches fan 3 and denies entry until gas falls below 3.',
      'Lost airflow boosts the fan one speed without raising the gas alarm.',
      'The e-stop cancels the belt timer; restart needs inspection, then reset.',
    ],
    acceptance: [
      'Fans track gas bands; three tons reach the stockpile',
      'Miners below ground keep the gate lamp lit through a gas rise',
      'E-stop halts the belt; refused reset, inspection, reset resumes it',
      'Entry during evacuation is denied and counted',
    ],
    passScore: 780,
    parNodes: 36,
    hints: [
      "Ventilation, belt, gate and emergency-stop behaviours are separate concerns that share one control view of the mine.",
      "Every entry into a dangerous condition must be safe immediately, so evacuation state is derived from the last gas evaluation.",
      "The belt restarts only while fewer than two tons have been moved; the third ton parks it; an emergency stop overrides all activity.",
    ],
    scenarios: [
      {
        name: 'Ventilation tracks gas, belt makes three tons',
        category: 'standard',
        events: [ev(10, 'startConveyor'), ev(12, 'gasReading', { value: 4 }), ev(30, 'gasReading', { value: 1 })],
        requirements: [
          { id: 'l91-tons', text: 'Three tons delivered', expectation: { kind: 'finalVar', variable: 'tons', op: '==', value: 3 } },
          { id: 'l91-fan2', text: 'Fan 2 in the middle band only', expectation: { kind: 'outputSequence', output: 'fan2Lamp', values: [true, false] } },
          { id: 'l91-alarm', text: 'No high-gas alarm', expectation: { kind: 'neverOutput', output: 'alarmLamp', value: true } },
          { id: 'l91-evac', text: 'No evacuation', expectation: { kind: 'neverOutput', output: 'evacLamp', value: true } },
          { id: 'l91-gate', text: 'Nobody went underground', expectation: { kind: 'neverOutput', output: 'gateLamp', value: true } },
          { id: 'l91-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Miners underground through a gas rise',
        category: 'edge',
        events: [
          ev(5, 'personIn'), ev(8, 'personIn'), ev(15, 'gasReading', { value: 6 }),
          ev(35, 'gasReading', { value: 2 }), ev(40, 'personOut'),
        ],
        requirements: [
          { id: 'l91-edge-fan3', text: 'Fan 3 during high gas only', expectation: { kind: 'outputSequence', output: 'fan3Lamp', values: [true, false] } },
          { id: 'l91-edge-alarm', text: 'Alarm during high gas only', expectation: { kind: 'outputSequence', output: 'alarmLamp', values: [true, false] } },
          { id: 'l91-edge-gate', text: 'Gate still lit with one miner down', expectation: { kind: 'outputAtEnd', output: 'gateLamp', value: true } },
          { id: 'l91-edge-miners', text: 'One miner remains', expectation: { kind: 'finalVar', variable: 'miners', op: '==', value: 1 } },
          { id: 'l91-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'E-stop halts the belt until inspected',
        category: 'recovery',
        events: [
          ev(10, 'startConveyor'), ev(16, 'estopPressed'), ev(20, 'resetPressed'),
          ev(25, 'inspectDone'), ev(30, 'resetPressed'),
        ],
        requirements: [
          { id: 'l91-rec-estop', text: 'E-stop latched, then cleared', expectation: { kind: 'outputSequence', output: 'estopLamp', values: [true, false] } },
          { id: 'l91-rec-belt', text: 'Belt stopped, resumed, parked after three tons', expectation: { kind: 'outputSequence', output: 'beltLamp', values: [true, false, true, false] } },
          { id: 'l91-rec-tons', text: 'Three tons after restart', expectation: { kind: 'finalVar', variable: 'tons', op: '==', value: 3 } },
          { id: 'l91-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Evacuation denies entry',
        category: 'safety',
        events: [
          ev(5, 'personIn'), ev(10, 'gasReading', { value: 9 }), ev(15, 'personIn'),
          ev(20, 'personOut'), ev(22, 'personOut'),
        ],
        requirements: [
          { id: 'l91-safe-evacinv', text: 'Evacuation only at full fan', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('evacLamp') }, outIs('fan3Lamp')] } } },
          { id: 'l91-safe-denied', text: 'One entry denied', expectation: { kind: 'finalVar', variable: 'denied', op: '==', value: 1 } },
          { id: 'l91-safe-evac', text: 'Evacuation latched at the end', expectation: { kind: 'outputAtEnd', output: 'evacLamp', value: true } },
          { id: 'l91-safe-gate', text: 'Gate open (nobody down) at the end', expectation: { kind: 'outputAtEnd', output: 'gateLamp', value: false } },
          { id: 'l91-safe-miners', text: 'Nobody underground', expectation: { kind: 'finalVar', variable: 'miners', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 92,
    title: 'Automated shipping port',
    certification: 10,
    endResult: 'Vessels schedule, cranes allocate, and the yard never overflows.',
    steps: [
      'Schedule vessel arrivals at the single berth (one queues)',
      'Allocate two cranes to the berthed vessel',
      'Route containers to the 3-slot yard; full yard idles cranes',
      'Coordinate departures and turnaround (4 ticks) between vessels',
    ],
    description:
      'One berth serves vessels in arrival order; a second arrival queues (carrying 2 containers). Two cranes discharge the berthed vessel into the yard (3 slots, 12 ticks per container); a full yard stops dispatch until a ship collects. When a vessel\'s cargo is empty and both cranes are clear it departs, the berth turns around for 4 ticks, and the queued vessel berths.',
    catalogs: {
      events: [
        { name: 'vesselArrives', label: 'Vessel arrives', payloadFields: [{ name: 'load', label: 'Containers aboard', type: 'number' }] },
        { name: 'shipCollected', label: 'Ship collects from yard' },
        { name: 'craneFault', label: 'Crane fault', payloadFields: [{ name: 'crane', label: 'Crane', type: 'enum', values: ['crane1', 'crane2'] }] },
        { name: 'craneFixed', label: 'Crane repaired', payloadFields: [{ name: 'crane', label: 'Crane', type: 'enum', values: ['crane1', 'crane2'] }] },
        timerEvent(['move1', 'move2', 'turn']),
      ],
      outputs: [
        { name: 'berthLamp', label: 'Vessel berthed', initial: false },
        { name: 'crane1Lamp', label: 'Crane 1 moving', initial: false },
        { name: 'crane2Lamp', label: 'Crane 2 moving', initial: false },
        { name: 'yardFullLamp', label: 'Yard full', initial: false },
        { name: 'faultLamp', label: 'A crane is faulted', initial: false },
      ],
      variables: [
        { name: 'vesselHere', label: 'Vessel at berth', type: 'boolean', initial: false },
        { name: 'waitingVessel', label: 'Vessel queued', type: 'boolean', initial: false },
        { name: 'cargo', label: 'Containers aboard', type: 'number', initial: 0, min: 0, max: 4 },
        { name: 'yard', label: 'Containers in yard', type: 'number', initial: 0, min: 0, max: 3 },
        { name: 'busy1', label: 'Crane 1 busy', type: 'boolean', initial: false },
        { name: 'busy2', label: 'Crane 2 busy', type: 'boolean', initial: false },
        { name: 'fault1', label: 'Crane 1 faulted', type: 'boolean', initial: false },
        { name: 'fault2', label: 'Crane 2 faulted', type: 'boolean', initial: false },
        { name: 'craneSrc1', label: 'Crane 1 source (0 none, 1 vessel)', type: 'number', initial: 0, min: 0, max: 1 },
        { name: 'craneSrc2', label: 'Crane 2 source (0 none, 1 vessel)', type: 'number', initial: 0, min: 0, max: 1 },
        { name: 'moved', label: 'Containers staged', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'departed', label: 'Vessels departed', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Cranes dispatch only with cargo aboard and a free yard slot.',
      'A vessel departs only when its cargo is empty and both cranes are clear.',
      'A faulted crane returns its container to the vessel.',
    ],
    acceptance: [
      'Two vessels turn around in order through the berth',
      'A full yard pauses cranes until the ship collects',
      'A mid-move crane fault returns its container and the partner continues',
      'Never both cranes moving into a full yard',
    ],
    passScore: 780,
    parNodes: 38,
    hints: [
      "Berth state depends on whether a vessel is present, crane activity, capacity and faults; turnaround is its own timed sequence.",
      "A vessel departs only when cargo is empty and both crane sources are clear; turnaround expiry boards the queued vessel and dispatches it.",
      "Dispatch decrements cargo; a crane fault restores one unit of cargo.",
    ],
    scenarios: [
      {
        name: 'Two vessels turn around',
        category: 'standard',
        events: [
          ev(5, 'vesselArrives', { load: 2 }), ev(12, 'vesselArrives', { load: 2 }),
          ev(60, 'shipCollected'), ev(75, 'shipCollected'),
        ],
        requirements: [
          { id: 'l92-departed', text: 'Both vessels departed', expectation: { kind: 'finalVar', variable: 'departed', op: '==', value: 2 } },
          { id: 'l92-moved', text: 'Four containers staged', expectation: { kind: 'finalVar', variable: 'moved', op: '==', value: 4 } },
          { id: 'l92-yard', text: 'Two left in the yard after collections', expectation: { kind: 'finalVar', variable: 'yard', op: '==', value: 2 } },
          { id: 'l92-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Yard fills, collection frees the cranes',
        category: 'edge',
        events: [ev(5, 'vesselArrives', { load: 3 }), ev(20, 'vesselArrives', { load: 2 }), ev(70, 'shipCollected')],
        requirements: [
          { id: 'l92-edge-full', text: 'Yard filled, freed, filled again', expectation: { kind: 'outputSequence', output: 'yardFullLamp', values: [true, false, true] } },
          { id: 'l92-edge-moved', text: 'Four containers staged', expectation: { kind: 'finalVar', variable: 'moved', op: '==', value: 4 } },
          { id: 'l92-edge-yard', text: 'Yard full at the end', expectation: { kind: 'finalVar', variable: 'yard', op: '==', value: 3 } },
          { id: 'l92-edge-departed', text: 'First vessel departed', expectation: { kind: 'finalVar', variable: 'departed', op: '==', value: 1 } },
          { id: 'l92-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Crane fault returns its container',
        category: 'recovery',
        events: [
          ev(5, 'vesselArrives', { load: 2 }), ev(8, 'craneFault', { crane: 'crane1' }),
          ev(30, 'craneFixed', { crane: 'crane1' }),
        ],
        requirements: [
          { id: 'l92-rec-fault', text: 'Fault shown, then cleared', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l92-rec-departed', text: 'Vessel departs after both containers staged', expectation: { kind: 'finalVar', variable: 'departed', op: '==', value: 1 } },
          { id: 'l92-rec-moved', text: 'Two containers staged', expectation: { kind: 'finalVar', variable: 'moved', op: '==', value: 2 } },
          { id: 'l92-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Full yard with a faulted crane',
        category: 'safety',
        events: [
          ev(5, 'vesselArrives', { load: 3 }), ev(8, 'vesselArrives', { load: 2 }),
          ev(50, 'craneFault', { crane: 'crane2' }),
        ],
        requirements: [
          { id: 'l92-safe-never3', text: 'Never both cranes moving into a full yard', expectation: { kind: 'invariant', guard: { kind: 'not', expr: { kind: 'and', exprs: [outIs('crane1Lamp'), outIs('crane2Lamp'), outIs('yardFullLamp')] } } } },
          { id: 'l92-safe-full', text: 'Yard full at the end', expectation: { kind: 'outputAtEnd', output: 'yardFullLamp', value: true } },
          { id: 'l92-safe-fault', text: 'Fault latched at the end', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l92-safe-departed', text: 'First vessel departed', expectation: { kind: 'finalVar', variable: 'departed', op: '==', value: 1 } },
          { id: 'l92-safe-moved', text: 'Three staged', expectation: { kind: 'finalVar', variable: 'moved', op: '==', value: 3 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 93,
    title: 'Smart city infrastructure',
    certification: 10,
    endResult: 'Traffic priority survives power shedding; emergencies preempt.',
    steps: [
      'Coordinate NS/EW traffic with 5-tick clearances',
      'Balance the power budget: streetlights shed before signals',
      'Prioritize emergency vehicles over queued traffic',
      'Keep both greens mutually exclusive under every load',
    ],
    description:
      'The intersection runs NS/EW greens (20 ticks) with 5-tick clearances; cars queue per direction and depart on green expiry. Two extra power units feed the streetlights: each demand spike takes one, and at zero the streetlights shed (brownout lamp) while signals — the priority load — never notice. An emergency vehicle forces its direction green through a clearance, ahead of any queue.',
    catalogs: {
      events: [
        { name: 'carArrived', label: 'Car arrives', payloadFields: [{ name: 'dir', label: 'Direction', type: 'enum', values: ['ns', 'ew'] }] },
        { name: 'emergencyVehicle', label: 'Emergency vehicle', payloadFields: [{ name: 'dir', label: 'Direction', type: 'enum', values: ['ns', 'ew'] }] },
        { name: 'demandSpike', label: 'Power demand spike' },
        { name: 'demandEase', label: 'Power demand eases' },
        timerEvent(['green', 'clear']),
      ],
      outputs: [
        { name: 'nsLamp', label: 'NS green', initial: false },
        { name: 'ewLamp', label: 'EW green', initial: false },
        { name: 'emergLamp', label: 'Emergency green', initial: false },
        { name: 'streetLamp', label: 'Streetlights on', initial: false },
        { name: 'alertLamp', label: 'Brownout', initial: false },
      ],
      variables: [
        { name: 'nsQ', label: 'NS queue', type: 'number', initial: 0, min: 0, max: 5 },
        { name: 'ewQ', label: 'EW queue', type: 'number', initial: 0, min: 0, max: 5 },
        { name: 'budget', label: 'Power budget (0–2)', type: 'number', initial: 2, min: 0, max: 2 },
        { name: 'phase', label: 'Signal phase', type: 'enum', initial: 'ns', values: ['ns', 'ew', 'clr'] },
        { name: 'clrTarget', label: 'Clearance target', type: 'enum', initial: 'ns', values: ['ns', 'ew'] },
        { name: 'emergDir', label: 'Emergency direction', type: 'enum', initial: 'none', values: ['none', 'ns', 'ew'] },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'NS and EW greens are mutually exclusive, always separated by a clearance.',
      'Streetlights shed at budget zero; signals never shed.',
      'An emergency direction preempts queued traffic via clearance.',
    ],
    acceptance: [
      'Cars alternate through the intersection',
      'An emergency vehicle jumps the queue on its direction',
      'Brownout sheds streetlights only; signals keep running',
      'Never both greens together',
    ],
    passScore: 780,
    parNodes: 34,
    hints: [
      "The operating phase, the emergency direction and the clear target decide what may be served; queue depths and budget are guard values.",
      "Power changes take effect before signal routing re-evaluates, so lamp updates land first.",
      "A green expiry clears the serving queue for that direction and any emergency claim; emergency requests take precedence over normal queued ones.",
    ],
    scenarios: [
      {
        name: 'Traffic flows under load',
        category: 'standard',
        events: [
          ev(5, 'carArrived', { dir: 'ns' }), ev(8, 'carArrived', { dir: 'ew' }),
          ev(30, 'demandSpike'), ev(45, 'demandEase'),
        ],
        requirements: [
          { id: 'l93-ns', text: 'NS green yielded to the clearance', expectation: { kind: 'outputSequence', output: 'nsLamp', values: [false] } },
          { id: 'l93-ew', text: 'EW served after the NS car', expectation: { kind: 'outputSequence', output: 'ewLamp', values: [true] } },
          { id: 'l93-street', text: 'Streetlights on throughout', expectation: { kind: 'outputAtEnd', output: 'streetLamp', value: true } },
          { id: 'l93-noalert', text: 'No brownout', expectation: { kind: 'neverOutput', output: 'alertLamp', value: true } },
          { id: 'l93-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Emergency vehicle jumps the queue',
        category: 'edge',
        events: [
          ev(5, 'carArrived', { dir: 'ns' }), ev(8, 'carArrived', { dir: 'ns' }),
          ev(12, 'emergencyVehicle', { dir: 'ew' }),
        ],
        requirements: [
          { id: 'l93-edge-emerg', text: 'Emergency green shown, then cleared', expectation: { kind: 'outputSequence', output: 'emergLamp', values: [true, false] } },
          { id: 'l93-edge-ns', text: 'NS yielded, then resumed', expectation: { kind: 'outputSequence', output: 'nsLamp', values: [false, true] } },
          { id: 'l93-edge-ew', text: 'EW emergency served, then released', expectation: { kind: 'outputSequence', output: 'ewLamp', values: [true, false] } },
          { id: 'l93-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Brownout sheds streetlights only',
        category: 'recovery',
        events: [ev(10, 'demandSpike'), ev(15, 'demandSpike'), ev(30, 'demandEase'), ev(40, 'demandEase')],
        requirements: [
          { id: 'l93-rec-street', text: 'Streetlights shed, then restored', expectation: { kind: 'outputSequence', output: 'streetLamp', values: [false, true] } },
          { id: 'l93-rec-alert', text: 'Brownout shown, then cleared', expectation: { kind: 'outputSequence', output: 'alertLamp', values: [true, false] } },
          { id: 'l93-rec-ns', text: 'NS green kept running throughout', expectation: { kind: 'outputAtEnd', output: 'nsLamp', value: true } },
          { id: 'l93-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never both greens',
        category: 'safety',
        events: [
          ev(5, 'carArrived', { dir: 'ns' }), ev(6, 'carArrived', { dir: 'ew' }),
          ev(10, 'emergencyVehicle', { dir: 'ns' }), ev(12, 'demandSpike'), ev(14, 'demandSpike'),
        ],
        requirements: [
          { id: 'l93-safe-pair', text: 'NS and EW never green together', expectation: { kind: 'invariant', guard: notBoth('nsLamp', 'ewLamp') } },
          { id: 'l93-safe-emerg', text: 'Emergency NS took its green, then released', expectation: { kind: 'outputSequence', output: 'emergLamp', values: [true, false] } },
          { id: 'l93-safe-alert', text: 'Brownout at the end', expectation: { kind: 'outputAtEnd', output: 'alertLamp', value: true } },
          { id: 'l93-safe-street', text: 'Streetlights shed at the end', expectation: { kind: 'outputAtEnd', output: 'streetLamp', value: false } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 94,
    title: 'Autonomous mineral processing operation',
    certification: 10,
    endResult: 'Excavation, hauling, crushing, and separation run as one buffered pipeline.',
    steps: [
      'Coordinate excavation into a capped surge pile (2)',
      'Haul material to the crusher, crush, then separate',
      'Stockpile separated mineral; three tons parks the line',
      'Isolate crusher faults without stopping the rest of the line',
    ],
    description:
      'The excavator digs a ton every 12 ticks into a surge pile that holds at most 2 — at capacity it waits. The truck hauls pile → crusher (8 ticks), the crusher processes one ton at a time (10), separation finishes it (8), and the stockpile counts it: three tons parks the whole line. A crusher breakdown wedges the crusher mid-ton (its lamp stays lit, fault lamp on) while excavation and hauling continue into the buffer; repair resumes the wedged ton.',
    catalogs: {
      events: [
        { name: 'startLine', label: 'Start line' },
        { name: 'crusherBreakdown', label: 'Crusher breakdown' },
        { name: 'crusherRepaired', label: 'Crusher repaired' },
        timerEvent(['digT', 'haulT', 'crushT', 'sepT']),
      ],
      outputs: [
        { name: 'digLamp', label: 'Excavator working', initial: false },
        { name: 'haulLamp', label: 'Truck hauling', initial: false },
        { name: 'crushLamp', label: 'Crusher running', initial: false },
        { name: 'sepLamp', label: 'Separator running', initial: false },
        { name: 'stockLamp', label: 'Mineral stockpiled', initial: false },
        { name: 'faultLamp', label: 'Crusher faulted', initial: false },
      ],
      variables: [
        { name: 'pile', label: 'Surge pile tons (max 2)', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'crusherIn', label: 'Tons awaiting crushing', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'sepIn', label: 'Tons awaiting separation', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'stock', label: 'Stockpiled tons', type: 'number', initial: 0, min: 0, max: 5 },
        { name: 'hauling', label: 'Truck busy', type: 'boolean', initial: false },
        { name: 'crushing', label: 'Crusher busy', type: 'boolean', initial: false },
        { name: 'separating', label: 'Separator busy', type: 'boolean', initial: false },
        { name: 'crushFault', label: 'Crusher faulted', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'The surge pile never exceeds 2; excavation waits at capacity.',
      'A crusher fault wedges its current ton but never blocks excavation or hauling.',
      'The line parks itself at three stockpiled tons.',
    ],
    acceptance: [
      'Three tons flow excavation → haul → crush → separate → stockpile',
      'A crusher fault before crushing blocks only the crusher',
      'Repair resumes the wedged ton and the line finishes',
      'An unrepaired fault leaves stock at zero beyond the in-flight ton',
    ],
    passScore: 780,
    parNodes: 34,
    hints: [
      "Stage busy flags and a fault bit determine the resting condition; stage lamps are derived from them.",
      "Dispatch starts any idle stage whose input buffer is non-empty and restarts the excavator when a truck is dispatched.",
      "Repair restarts the crush timer only when a ton is actually wedged (crushing busy); otherwise the line resumes without a crush cycle.",
    ],
    scenarios: [
      {
        name: 'Three tons stockpiled',
        category: 'standard',
        events: [ev(10, 'startLine')],
        requirements: [
          { id: 'l94-stock', text: 'Three tons stockpiled', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 3 } },
          { id: 'l94-dig', text: 'Excavator ran, then parked', expectation: { kind: 'outputSequence', output: 'digLamp', values: [true, false] } },
          { id: 'l94-stocklamp', text: 'Stockpile lamp lit once stocked', expectation: { kind: 'outputSequence', output: 'stockLamp', values: [true] } },
          { id: 'l94-nofault', text: 'No crusher fault', expectation: { kind: 'neverOutput', output: 'faultLamp', value: true } },
          { id: 'l94-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Crusher fault before crushing',
        category: 'edge',
        events: [ev(10, 'startLine'), ev(28, 'crusherBreakdown'), ev(50, 'crusherRepaired')],
        requirements: [
          { id: 'l94-edge-fault', text: 'Fault shown, then cleared', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l94-edge-stock', text: 'Three tons stockpiled after repair', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 3 } },
          { id: 'l94-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fault mid-crush wedges the ton',
        category: 'recovery',
        events: [ev(10, 'startLine'), ev(32, 'crusherBreakdown'), ev(55, 'crusherRepaired')],
        requirements: [
          { id: 'l94-rec-fault', text: 'Fault shown, then cleared', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l94-rec-crush', text: 'Crusher held its ton, then finished the run', expectation: { kind: 'outputSequence', output: 'crushLamp', values: [true, false] } },
          { id: 'l94-rec-stock', text: 'Three tons stockpiled after repair', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 3 } },
          { id: 'l94-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Unrepaired fault starves the stockpile',
        category: 'safety',
        events: [ev(10, 'startLine'), ev(32, 'crusherBreakdown')],
        requirements: [
          { id: 'l94-safe-stockinv', text: 'No stockpiling behind a faulted crusher', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('faultLamp') }, varCmp('stock', '<=', 1)] } } },
          { id: 'l94-safe-fault', text: 'Fault latched at the end', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
          { id: 'l94-safe-crush', text: 'Crusher wedged on its ton', expectation: { kind: 'outputAtEnd', output: 'crushLamp', value: true } },
          { id: 'l94-safe-stock', text: 'Nothing stockpiled', expectation: { kind: 'finalVar', variable: 'stock', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 95,
    title: 'Hospital infrastructure network',
    certification: 10,
    endResult: 'Life support rides every power transfer; HVAC tracks thermal bands.',
    steps: [
      'Coordinate mains → UPS ride-through → generator transfer',
      'Return to mains through a bridged transfer after dwell',
      'Manage heating/cooling bands with out-of-range alarms',
      'Keep life support powered through every switching event',
    ],
    description:
      'Mains carry the hospital. On failure the UPS bridges a 5-tick transfer to the generator; on repair the generator dwells, then transfers back over the UPS bridge. Life support is powered in every phase except total darkness (mains and generator both down). Temperature bands drive heating (≤19), an off band, cooling (≥26), and an alarm outside 16–35-equivalent extremes.',
    catalogs: {
      events: [
        { name: 'mainsFailed', label: 'Mains failed' },
        { name: 'mainsRepaired', label: 'Mains repaired' },
        { name: 'genFailed', label: 'Generator failed' },
        { name: 'genRepaired', label: 'Generator repaired' },
        { name: 'tempReading', label: 'Temperature reading', payloadFields: [{ name: 'value', label: 'Temperature', type: 'number' }] },
        timerEvent(['switch']),
      ],
      outputs: [
        { name: 'mainsLamp', label: 'On mains', initial: false },
        { name: 'genLamp', label: 'On generator', initial: false },
        { name: 'upsLamp', label: 'On UPS bridge', initial: false },
        { name: 'lifeSupportLamp', label: 'Life support powered', initial: false },
        { name: 'heatLamp', label: 'Heating', initial: false },
        { name: 'coolLamp', label: 'Cooling', initial: false },
        { name: 'alarmLamp', label: 'Thermal alarm', initial: false },
      ],
      variables: [
        { name: 'aOk', label: 'Mains healthy', type: 'boolean', initial: true },
        { name: 'genOk', label: 'Generator healthy', type: 'boolean', initial: true },
        { name: 'phase', label: 'Power phase', type: 'enum', initial: 'mains', values: ['mains', 'ups', 'gen', 'back', 'dark'] },
        { name: 'temp', label: 'Temperature band (16/19/23/28/32)', type: 'number', initial: 23, min: 0, max: 40 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Life support is powered in every phase except total darkness.',
      'Transfers bridge over the UPS in both directions.',
      'Thermal alarm shows only in the extreme bands.',
    ],
    acceptance: [
      'Cooling engages in the warm band and releases in the comfort band',
      'Mains failure rides the UPS to the generator and back',
      'Heat wave plus generator failure goes dark until the generator returns',
      'Life support is only ever dark with no source behind it',
    ],
    passScore: 780,
    parNodes: 32,
    hints: [
      "Power phase is tracked across source health changes; switchover runs through its own timed UPS phase.",
      "Temperature bands set heat, cool and alarm lamps and are re-evaluated whenever a reading lands.",
      "When no healthy source can carry the load the system enters a dark phase; the UPS phase holds for its timer before returning to normal.",
    ],
    scenarios: [
      {
        name: 'Cooling engages, then releases',
        category: 'standard',
        events: [ev(10, 'tempReading', { value: 28 }), ev(30, 'tempReading', { value: 23 })],
        requirements: [
          { id: 'l95-cool', text: 'Cooling shown, then released', expectation: { kind: 'outputSequence', output: 'coolLamp', values: [true, false] } },
          { id: 'l95-heat', text: 'Heating never engaged', expectation: { kind: 'neverOutput', output: 'heatLamp', value: true } },
          { id: 'l95-alarm', text: 'No thermal alarm', expectation: { kind: 'neverOutput', output: 'alarmLamp', value: true } },
          { id: 'l95-life', text: 'Life support powered at the end', expectation: { kind: 'outputAtEnd', output: 'lifeSupportLamp', value: true } },
          { id: 'l95-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Generator takes the load and returns it',
        category: 'edge',
        events: [ev(10, 'mainsFailed'), ev(40, 'mainsRepaired')],
        requirements: [
          { id: 'l95-edge-gen', text: 'Generator fed, then mains resumed', expectation: { kind: 'outputSequence', output: 'genLamp', values: [true, false] } },
          { id: 'l95-edge-ups', text: 'UPS bridged both transfers', expectation: { kind: 'outputSequence', output: 'upsLamp', values: [true, false, true, false] } },
          { id: 'l95-edge-mains', text: 'Mains lost, then regained', expectation: { kind: 'outputSequence', output: 'mainsLamp', values: [false, true] } },
          { id: 'l95-edge-life', text: 'Life support never dark', expectation: { kind: 'neverOutput', output: 'lifeSupportLamp', value: false } },
          { id: 'l95-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Heat wave, generator fault, recovery',
        category: 'recovery',
        events: [
          ev(10, 'tempReading', { value: 31 }), ev(15, 'mainsFailed'),
          ev(30, 'genFailed'), ev(45, 'genRepaired'), ev(55, 'tempReading', { value: 24 }),
        ],
        requirements: [
          { id: 'l95-rec-alarm', text: 'Thermal alarm shown, then cleared', expectation: { kind: 'outputSequence', output: 'alarmLamp', values: [true, false] } },
          { id: 'l95-rec-life', text: 'Life support dark, then restored', expectation: { kind: 'outputSequence', output: 'lifeSupportLamp', values: [false, true] } },
          { id: 'l95-rec-gen', text: 'Generator fed, lost, and restored', expectation: { kind: 'outputSequence', output: 'genLamp', values: [true, false, true] } },
          { id: 'l95-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Life support only dark with no source',
        category: 'safety',
        events: [ev(10, 'mainsFailed'), ev(12, 'genFailed')],
        requirements: [
          { id: 'l95-safe-inv', text: 'Life support only with a source behind it', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('lifeSupportLamp') }, outIs('mainsLamp'), outIs('genLamp'), outIs('upsLamp')] } } },
          { id: 'l95-safe-life', text: 'Life support dark at the end', expectation: { kind: 'outputAtEnd', output: 'lifeSupportLamp', value: false } },
          { id: 'l95-safe-ups', text: 'UPS exhausted at the end', expectation: { kind: 'outputAtEnd', output: 'upsLamp', value: false } },
          { id: 'l95-safe-phase', text: 'Hospital dark', expectation: { kind: 'finalVar', variable: 'phase', op: '==', value: 'dark' } },
        ],
      },
    ],
    starterGraph: starter(),
  },
  {
    id: 96,
    title: 'Resilient regional electrical grid',
    certification: 10,
    endResult: 'The grid sheds load by priority and restores it in order.',
    steps: [
      'Generate power to cover served load (2 units per tick)',
      'Shed the lowest-priority feed when generation falls short',
      'Isolate transmission faults mid-shed',
      'Restore feeds in priority order as generation recovers',
    ],
    description:
      'Three feeds draw power — hospital (priority 1), industry (2), residential (3). Each generation unit covers one feed by priority; shortfall sheds the lowest priority first (residential, then industry), its lamp off. A transmission fault isolates the weakest feed instantly; repair re-enters that feed at the back of the priority queue, so it is the first shed again if generation is short.',
    catalogs: {
      events: [
        { name: 'genSet', label: 'Set generation', payloadFields: [{ name: 'units', label: 'Units', type: 'number' }] },
        { name: 'faultHit', label: 'Transmission fault', payloadFields: [{ name: 'feed', label: 'Feed', type: 'enum', values: ['hospital', 'industry', 'residential'] }] },
        { name: 'faultCleared', label: 'Fault cleared', payloadFields: [{ name: 'feed', label: 'Feed', type: 'enum', values: ['hospital', 'industry', 'residential'] }] },
        timerEvent(['gen']),
      ],
      outputs: [
        { name: 'hospitalLamp', label: 'Hospital fed', initial: false },
        { name: 'industryLamp', label: 'Industry fed', initial: false },
        { name: 'resLamp', label: 'Residential fed', initial: false },
        { name: 'shedLamp', label: 'Load shed active', initial: false },
        { name: 'faultLamp', label: 'Fault isolated', initial: false },
      ],
      variables: [
        { name: 'gen', label: 'Generation units (0–3)', type: 'number', initial: 3, min: 0, max: 3 },
        { name: 'genWanted', label: 'Ordered generation', type: 'number', initial: 3, min: 0, max: 3 },
        { name: 'faulted', label: 'Faulted feed (none allowed)', type: 'enum', initial: 'none', values: ['none', 'hospital', 'industry', 'residential'] },
        { name: 'demoted', label: 'Feed requeued last', type: 'enum', initial: 'none', values: ['none', 'hospital', 'industry', 'residential'] },
        { name: 'shed', label: 'Shed events', type: 'number', initial: 0, min: 0, max: 20 },
        { name: 'served', label: 'Feeds currently served', type: 'number', initial: 0, min: 0, max: 3 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Serving never exceeds generation.',
      'Shed order is lowest priority first: residential, then industry; the hospital sheds only at zero generation.',
      'Fault-isolated feeds re-enter at the back of the priority queue.',
    ],
    acceptance: [
      'Cutting generation sheds residential, then industry, then the hospital',
      'Restoring generation brings feeds back in priority order',
      'A fault before recovery isolates and requeues its feed',
      'Served feeds never exceed generation',
    ],
    passScore: 780,
    parNodes: 28,
    hints: [
      "The allocator re-runs on every change: generation level steps in order, then feeds are assigned by priority scan.",
      "Faulted feeds are skipped by the scan; the remaining feeds are assigned in priority order up to available generation.",
      "A faulted feed loses its place in the scan so a later clear re-enters it last in the same scan; generation changes re-run the scan.",
    ],
    scenarios: [
      {
        name: 'Generation steps down, load sheds in order',
        category: 'standard',
        events: [ev(10, 'genSet', { units: 1 }), ev(30, 'genSet', { units: 0 }), ev(50, 'genSet', { units: 3 })],
        requirements: [
          { id: 'l96-res', text: 'Residential fed, shed at 1, restored at 3', expectation: { kind: 'outputSequence', output: 'resLamp', values: [false, true] } },
          { id: 'l96-ind', text: 'Industry fed, shed at 0, restored at 3', expectation: { kind: 'outputSequence', output: 'industryLamp', values: [false, true] } },
          { id: 'l96-hosp', text: 'Hospital fed, shed at 0, restored at 3', expectation: { kind: 'outputSequence', output: 'hospitalLamp', values: [false, true] } },
          { id: 'l96-shedend', text: 'No shedding at the end', expectation: { kind: 'outputAtEnd', output: 'shedLamp', value: false } },
          { id: 'l96-served', text: 'All three fed at the end', expectation: { kind: 'finalVar', variable: 'served', op: '==', value: 3 } },
          { id: 'l96-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fault isolates, then requeues last',
        category: 'edge',
        events: [
          ev(10, 'faultHit', { feed: 'hospital' }), ev(20, 'genSet', { units: 1 }),
          ev(40, 'faultCleared', { feed: 'hospital' }),
        ],
        requirements: [
          { id: 'l96-edge-fault', text: 'Fault isolated, then cleared', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l96-edge-res', text: 'Residential shed at gen 1 and stays shed (hospital requeued ahead of nobody at 1 unit)', expectation: { kind: 'outputSequence', output: 'resLamp', values: [false] } },
          { id: 'l96-edge-ind', text: 'Industry fed throughout the fault', expectation: { kind: 'neverOutput', output: 'industryLamp', value: false } },
          { id: 'l96-edge-served', text: 'One fed at gen 1 (industry first, hospital demoted)', expectation: { kind: 'finalVar', variable: 'served', op: '==', value: 1 } },
          { id: 'l96-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Fault mid-restore',
        category: 'recovery',
        events: [
          ev(10, 'genSet', { units: 0 }), ev(30, 'genSet', { units: 3 }),
          ev(36, 'faultHit', { feed: 'residential' }), ev(50, 'faultCleared', { feed: 'residential' }),
        ],
        requirements: [
          { id: 'l96-rec-hosp', text: 'Hospital shed at 0, restored first', expectation: { kind: 'outputSequence', output: 'hospitalLamp', values: [false, true] } },
          { id: 'l96-rec-ind', text: 'Industry shed at 0, restored second', expectation: { kind: 'outputSequence', output: 'industryLamp', values: [false, true] } },
          { id: 'l96-rec-fault', text: 'Fault shown, then cleared', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l96-rec-res', text: 'Residential shed, restored, faulted, restored last', expectation: { kind: 'outputSequence', output: 'resLamp', values: [false, true, false, true] } },
          { id: 'l96-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never serve more than generated',
        category: 'safety',
        events: [
          ev(10, 'genSet', { units: 1 }), ev(20, 'faultHit', { feed: 'industry' }),
          ev(35, 'genSet', { units: 0 }),
        ],
        requirements: [
          { id: 'l96-safe-cap', text: 'Served never exceeds generation', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [varCmp('served', '<=', 0), varCmp('gen', '>=', 1), varCmp('gen', '==', 2)] } } },
          { id: 'l96-safe-gen', text: 'Generation at zero', expectation: { kind: 'finalVar', variable: 'gen', op: '==', value: 0 } },
          { id: 'l96-safe-served', text: 'Nothing served', expectation: { kind: 'finalVar', variable: 'served', op: '==', value: 0 } },
          { id: 'l96-safe-fault', text: 'Fault isolated at the end', expectation: { kind: 'outputAtEnd', output: 'faultLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 97,
    title: 'Multi-failure industrial complex',
    certification: 10,
    endResult: 'Three subsystems fail together; each recovers on its own.',
    steps: [
      'Coordinate a belt line (3 tons) beside a reactor',
      'Ride through simultaneous belt, reactor, and ventilation failures',
      'Recover each subsystem independently, in any order',
      'Keep surviving subsystems running while one is down',
    ],
    description:
      'Three subsystems run side by side: a belt (3 tons), a reactor that consumes reactant as it heats, and ventilation bands. A surge stops the belt demanding an inspection; a reactor runaway demands a quench before it can restart; a gas spike latches evacuation until the air clears. Recovering one never disturbs the others.',
    catalogs: {
      events: [
        { name: 'startBelt', label: 'Start belt' },
        { name: 'startReactor', label: 'Start reactor' },
        { name: 'gasReading', label: 'Gas reading', payloadFields: [{ name: 'value', label: 'Gas level', type: 'number' }] },
        { name: 'beltSurge', label: 'Belt surge' },
        { name: 'runaway', label: 'Reactor runaway' },
        { name: 'inspectDone', label: 'Inspection completed' },
        { name: 'quenchDone', label: 'Quench completed' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['belt', 'heat']),
      ],
      outputs: [
        { name: 'beltLamp', label: 'Belt running', initial: false },
        { name: 'surgeLamp', label: 'Belt surge fault', initial: false },
        { name: 'reactorLamp', label: 'Reactor running', initial: false },
        { name: 'quenchLamp', label: 'Quench required', initial: false },
        { name: 'fanLamp', label: 'Ventilation boost', initial: false },
        { name: 'evacLamp', label: 'Evacuation', initial: false },
      ],
      variables: [
        { name: 'beltOn', label: 'Belt requested', type: 'boolean', initial: false },
        { name: 'surge', label: 'Surge fault', type: 'boolean', initial: false },
        { name: 'beltInspected', label: 'Belt inspected', type: 'boolean', initial: false },
        { name: 'tons', label: 'Tons moved', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'reactorOn', label: 'Reactor requested', type: 'boolean', initial: false },
        { name: 'temp', label: 'Temperature (16/19/23/28/32 band)', type: 'number', initial: 23, min: 0, max: 40 },
        { name: 'quenchNeeded', label: 'Quench required', type: 'boolean', initial: false },
        { name: 'quenched', label: 'Quench recorded', type: 'boolean', initial: false },
        { name: 'consumed', label: 'Reactant consumed', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'evacuating', label: 'Evacuation latched', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'Each subsystem recovers independently: a quench never restarts the belt.',
      'The reactor needs a quench before any restart; the belt needs inspection + reset.',
      'Evacuation latches until gas falls below 3.',
    ],
    acceptance: [
      'Triple fault: all three recovery lamps show',
      'Reactor recovers on quench alone, belt stays stopped',
      'Belt completes its tons after inspection and reset',
      'Ventilation recovers with the gas, independent of the others',
    ],
    passScore: 800,
    parNodes: 36,
    hints: [
      "Belt, surge, reactor, quench and evacuation are independent flags whose combinations define the resting condition.",
      "Each recovery event sets its own flag and then re-evaluates through the same control view.",
      "The heat cycle counts only reactant consumed; quench demand comes only from runaway; recovery never moves two subsystems at once.",
    ],
    scenarios: [
      {
        name: 'Triple fault, independent recoveries',
        category: 'standard',
        events: [
          ev(5, 'startBelt'), ev(6, 'startReactor'), ev(12, 'beltSurge'),
          ev(15, 'runaway'), ev(18, 'gasReading', { value: 9 }),
          ev(45, 'quenchDone'), ev(50, 'inspectDone'), ev(55, 'resetPressed'),
        ],
        requirements: [
          { id: 'l97-surge', text: 'Surge shown, then cleared', expectation: { kind: 'outputSequence', output: 'surgeLamp', values: [true, false] } },
          { id: 'l97-quenchlamp', text: 'Quench demanded, then cleared', expectation: { kind: 'outputSequence', output: 'quenchLamp', values: [true, false] } },
          { id: 'l97-evac', text: 'Evacuation latched at the end', expectation: { kind: 'outputAtEnd', output: 'evacLamp', value: true } },
          { id: 'l97-belt', text: 'Belt ran, stopped for the surge, resumed, parked', expectation: { kind: 'outputSequence', output: 'beltLamp', values: [true, false, true, false] } },
          { id: 'l97-tons', text: 'Three tons delivered', expectation: { kind: 'finalVar', variable: 'tons', op: '==', value: 3 } },
          { id: 'l97-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Reactor recovers alone first',
        category: 'edge',
        events: [
          ev(5, 'startReactor'), ev(10, 'gasReading', { value: 9 }),
          ev(15, 'runaway'), ev(20, 'quenchDone'),
        ],
        requirements: [
          { id: 'l97-edge-reactor', text: 'Reactor running again after the quench', expectation: { kind: 'outputAtEnd', output: 'reactorLamp', value: true } },
          { id: 'l97-edge-quenchlamp', text: 'Quench demanded, then satisfied', expectation: { kind: 'outputSequence', output: 'quenchLamp', values: [true, false] } },
          { id: 'l97-edge-evac', text: 'Evacuation undisturbed by the quench', expectation: { kind: 'outputAtEnd', output: 'evacLamp', value: true } },
          { id: 'l97-edge-belt', text: 'Belt never started', expectation: { kind: 'neverOutput', output: 'beltLamp', value: true } },
          { id: 'l97-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Belt recovers, reactor waits',
        category: 'recovery',
        events: [
          ev(5, 'startBelt'), ev(6, 'startReactor'), ev(12, 'beltSurge'),
          ev(15, 'runaway'), ev(30, 'inspectDone'), ev(35, 'resetPressed'),
        ],
        requirements: [
          { id: 'l97-rec-belt', text: 'Belt resumed, finished its tons, parked', expectation: { kind: 'outputAtEnd', output: 'beltLamp', value: false } },
          { id: 'l97-rec-tons', text: 'Three tons delivered', expectation: { kind: 'finalVar', variable: 'tons', op: '==', value: 3 } },
          { id: 'l97-rec-reactor', text: 'Reactor still waiting for its quench', expectation: { kind: 'outputAtEnd', output: 'reactorLamp', value: false } },
          { id: 'l97-rec-quenchlamp', text: 'Quench still demanded at the end', expectation: { kind: 'outputAtEnd', output: 'quenchLamp', value: true } },
          { id: 'l97-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Gas clears, faults remain',
        category: 'safety',
        events: [
          ev(5, 'startBelt'), ev(6, 'startReactor'), ev(10, 'beltSurge'),
          ev(12, 'runaway'), ev(15, 'gasReading', { value: 9 }), ev(25, 'gasReading', { value: 2 }),
        ],
        requirements: [
          { id: 'l97-safe-evacinv', text: 'Evacuation only at full boost', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('evacLamp') }, outIs('fanLamp')] } } },
          { id: 'l97-safe-surge', text: 'Surge still latched', expectation: { kind: 'outputAtEnd', output: 'surgeLamp', value: true } },
          { id: 'l97-safe-quenchlamp', text: 'Quench still demanded', expectation: { kind: 'outputAtEnd', output: 'quenchLamp', value: true } },
          { id: 'l97-safe-evacoff', text: 'Evacuation aired out', expectation: { kind: 'outputAtEnd', output: 'evacLamp', value: false } },
          { id: 'l97-safe-tons', text: 'No tons moved', expectation: { kind: 'finalVar', variable: 'tons', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 98,
    title: 'Underground transportation network',
    certification: 10,
    endResult: 'Single-bore tunnels never carry opposing trains.',
    steps: [
      'Reserve a single-bore tunnel segment for one direction',
      'Run trains between stations (10 ticks per leg)',
      'Release the reservation on arrival; queue the opposite train',
      'Evacuate passengers safely on a tunnel fault',
    ],
    description:
      'Two stations share one single-bore tunnel. A train departing (12-tick leg) reserves the bore; an opposing departure queues until release. A clearTunnel command frees the bore early (stranding the train mid-leg, which rebooks on the next departure). A tunnel fault stops the en-route train and evacuates its passengers — cleared only when inspected and reset.',
    catalogs: {
      events: [
        { name: 'trainDepart', label: 'Train departs', payloadFields: [{ name: 'dir', label: 'Direction', type: 'enum', values: ['ab', 'ba'] }] },
        { name: 'clearTunnel', label: 'Clear tunnel command' },
        { name: 'tunnelFault', label: 'Tunnel fault' },
        { name: 'inspectDone', label: 'Inspection completed' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['leg']),
      ],
      outputs: [
        { name: 'abLamp', label: 'A→B running', initial: false },
        { name: 'baLamp', label: 'B→A running', initial: false },
        { name: 'waitLamp', label: 'Train waiting for bore', initial: false },
        { name: 'faultLamp', label: 'Tunnel fault', initial: false },
        { name: 'evacLamp', label: 'Evacuation', initial: false },
      ],
      variables: [
        { name: 'boreDir', label: 'Reserved direction', type: 'enum', initial: 'none', values: ['none', 'ab', 'ba'] },
        { name: 'waiting', label: 'Queued direction', type: 'enum', initial: 'none', values: ['none', 'ab', 'ba'] },
        { name: 'faulted', label: 'Tunnel faulted', type: 'boolean', initial: false },
        { name: 'inspected', label: 'Inspection recorded', type: 'boolean', initial: false },
        { name: 'tripsAB', label: 'Completed A→B trips', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'tripsBA', label: 'Completed B→A trips', type: 'number', initial: 0, min: 0, max: 10 },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'AB and BA lamps are never lit together.',
      'A queued train departs only when the bore releases.',
      'Evacuation holds until inspection, then reset; the stranded train rebooks.',
    ],
    acceptance: [
      'Trains alternate through the bore in order',
      'A clear command strands the train; it rebooks and completes',
      'A tunnel fault evacuates and holds until inspected and reset',
      'Never both directions running',
    ],
    passScore: 800,
    parNodes: 30,
    hints: [
      "Bore direction, waiting trains and fault state determine the resting condition; the leg timer restarts whenever a train is en route.",
      "Clearing the tunnel while a train is stranded cancels the leg timer; the next departure re-enters the reservation path rather than relaunching automatically.",
      "Fault conditions start no timers and the evacuation lamp is owned by the fault event.",
    ],
    scenarios: [
      {
        name: 'Trains alternate through the bore',
        category: 'standard',
        events: [
          ev(5, 'trainDepart', { dir: 'ab' }), ev(8, 'trainDepart', { dir: 'ba' }),
          ev(30, 'trainDepart', { dir: 'ab' }),
        ],
        requirements: [
          { id: 'l98-ab', text: 'Both AB legs completed', expectation: { kind: 'finalVar', variable: 'tripsAB', op: '==', value: 2 } },
          { id: 'l98-ba', text: 'BA leg completed after waiting', expectation: { kind: 'finalVar', variable: 'tripsBA', op: '==', value: 1 } },
          { id: 'l98-wait', text: 'Waiting shown, then cleared', expectation: { kind: 'outputSequence', output: 'waitLamp', values: [true, false] } },
          { id: 'l98-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Clear strands the train',
        category: 'edge',
        events: [
          ev(5, 'trainDepart', { dir: 'ab' }), ev(9, 'clearTunnel'),
          ev(15, 'trainDepart', { dir: 'ab' }),
        ],
        requirements: [
          { id: 'l98-edge-trips', text: 'Stranded train rebooked and completed', expectation: { kind: 'finalVar', variable: 'tripsAB', op: '==', value: 1 } },
          { id: 'l98-edge-ab', text: 'AB shown, released, then shown again', expectation: { kind: 'outputSequence', output: 'abLamp', values: [true, false, true] } },
          { id: 'l98-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Tunnel fault evacuates',
        category: 'recovery',
        events: [
          ev(5, 'trainDepart', { dir: 'ab' }), ev(9, 'tunnelFault'),
          ev(15, 'resetPressed'), ev(20, 'inspectDone'), ev(25, 'resetPressed'),
        ],
        requirements: [
          { id: 'l98-rec-fault', text: 'Fault shown, then cleared', expectation: { kind: 'outputSequence', output: 'faultLamp', values: [true, false] } },
          { id: 'l98-rec-evac', text: 'Evacuation shown, then cleared', expectation: { kind: 'outputSequence', output: 'evacLamp', values: [true, false] } },
          { id: 'l98-rec-ab', text: 'AB shown, then stopped by the fault', expectation: { kind: 'outputSequence', output: 'abLamp', values: [true, false] } },
          { id: 'l98-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Never opposing trains',
        category: 'safety',
        events: [
          ev(5, 'trainDepart', { dir: 'ab' }), ev(6, 'trainDepart', { dir: 'ba' }),
          ev(8, 'trainDepart', { dir: 'ab' }), ev(10, 'tunnelFault'),
        ],
        requirements: [
          { id: 'l98-safe-pair', text: 'AB and BA never running together', expectation: { kind: 'invariant', guard: notBoth('abLamp', 'baLamp') } },
          { id: 'l98-safe-wait', text: 'BA waiting at the end', expectation: { kind: 'outputAtEnd', output: 'waitLamp', value: true } },
          { id: 'l98-safe-trips', text: 'No completed legs yet', expectation: { kind: 'finalVar', variable: 'tripsAB', op: '==', value: 0 } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 99,
    title: 'Self-managing industrial megafacility',
    certification: 10,
    endResult: 'Competing demands share two resources without starving.',
    steps: [
      'Arbitrate two of three competing demands for shared resources',
      'Age-wait the starved demand; escalate only on real waits',
      'Survive a surge that changes demand mid-flight',
      'Prove stability with the safety invariant green',
    ],
    description:
      'Three stations (A, B, C) compete for two shared resources. A request takes a free resource or queues; queued stations age, and at age 3 they escalate to win the next freed resource ahead of fresher requests. A demand surge raises pressure: stations consuming under pressure escalate their throughput accounting. The facility is stable when no station waits forever — the simulator proves it under your arbitration.',
    catalogs: {
      events: [
        { name: 'request', label: 'Resource request', payloadFields: [{ name: 'station', label: 'Station', type: 'enum', values: ['a', 'b', 'c'] }] },
        { name: 'release', label: 'Release request', payloadFields: [{ name: 'station', label: 'Station', type: 'enum', values: ['a', 'b', 'c'] }] },
        { name: 'surge', label: 'Demand surge' },
        { name: 'surgeOver', label: 'Surge over' },
        timerEvent(['tick']),
      ],
      outputs: [
        { name: 'aLamp', label: 'Station A serving', initial: false },
        { name: 'bLamp', label: 'Station B serving', initial: false },
        { name: 'cLamp', label: 'Station C serving', initial: false },
        { name: 'waitLamp', label: 'Someone waiting', initial: false },
        { name: 'escLamp', label: 'Escalated waiter', initial: false },
      ],
      variables: [
        { name: 'holdA', label: 'A holds a resource', type: 'boolean', initial: false },
        { name: 'holdB', label: 'B holds a resource', type: 'boolean', initial: false },
        { name: 'holdC', label: 'C holds a resource', type: 'boolean', initial: false },
        { name: 'waitA', label: 'A waiting', type: 'boolean', initial: false },
        { name: 'waitB', label: 'B waiting', type: 'boolean', initial: false },
        { name: 'waitC', label: 'C waiting', type: 'boolean', initial: false },
        { name: 'ageA', label: 'A wait age', type: 'number', initial: 0, min: 0, max: 5 },
        { name: 'ageB', label: 'B wait age', type: 'number', initial: 0, min: 0, max: 5 },
        { name: 'ageC', label: 'C wait age', type: 'number', initial: 0, min: 0, max: 5 },
        { name: 'holders', label: 'Resources held', type: 'number', initial: 0, min: 0, max: 2 },
        { name: 'surgeOn', label: 'Demand surge active', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'At most two stations hold resources at once.',
      'An escalated waiter wins the next freed resource.',
      'Aged waiting (age 3) escalates; fresh requests never barge past it.',
    ],
    acceptance: [
      'Two requests serve immediately; the third waits, ages, and escalates',
      'A release hands the resource to the escalated waiter',
      'A surge does not disturb serving stations, only the queue ages',
      'Holders never exceed two; lamps match the holdings',
    ],
    passScore: 800,
    parNodes: 34,
    hints: [
      "Allocation is ordered: escalated requests first (sender order A, B, C within a tier), then fresh requests in sender order.",
      "Ages advance only while a request is waiting, and escalation is evaluated in the same scan that grants.",
      "Surge flips only the surge flag \u2014 serving stations keep their resources \u2014 and waiting requests continue to age.",
    ],
    scenarios: [
      {
        name: 'Third station waits, ages, escalates',
        category: 'standard',
        events: [
          ev(5, 'request', { station: 'a' }), ev(6, 'request', { station: 'b' }),
          ev(7, 'request', { station: 'c' }), ev(40, 'release', { station: 'a' }),
        ],
        requirements: [
          { id: 'l99-c', text: 'C granted after A released', expectation: { kind: 'outputAtEnd', output: 'cLamp', value: true } },
          { id: 'l99-esc', text: 'Escalation shown while waiting, cleared on grant', expectation: { kind: 'outputSequence', output: 'escLamp', values: [true, false] } },
          { id: 'l99-holders', text: 'Two resources held', expectation: { kind: 'finalVar', variable: 'holders', op: '==', value: 2 } },
          { id: 'l99-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Surge during contention',
        category: 'edge',
        events: [
          ev(5, 'request', { station: 'a' }), ev(6, 'request', { station: 'b' }),
          ev(8, 'request', { station: 'c' }), ev(12, 'surge'), ev(15, 'release', { station: 'b' }),
        ],
        requirements: [
          { id: 'l99-edge-c', text: 'C granted the freed resource', expectation: { kind: 'outputAtEnd', output: 'cLamp', value: true } },
          { id: 'l99-edge-a', text: 'A kept serving through the surge', expectation: { kind: 'outputAtEnd', output: 'aLamp', value: true } },
          { id: 'l99-edge-holders', text: 'Two resources held', expectation: { kind: 'finalVar', variable: 'holders', op: '==', value: 2 } },
          { id: 'l99-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Release the escalated waiter chain',
        category: 'recovery',
        events: [
          ev(5, 'request', { station: 'a' }), ev(6, 'request', { station: 'b' }),
          ev(7, 'request', { station: 'c' }), ev(40, 'release', { station: 'a' }),
          ev(50, 'release', { station: 'b' }), ev(55, 'request', { station: 'a' }),
        ],
        requirements: [
          { id: 'l99-rec-a', text: 'A holds again at the end', expectation: { kind: 'outputAtEnd', output: 'aLamp', value: true } },
          { id: 'l99-rec-c', text: 'C holds through the chain', expectation: { kind: 'outputAtEnd', output: 'cLamp', value: true } },
          { id: 'l99-rec-b', text: 'B released for good', expectation: { kind: 'outputAtEnd', output: 'bLamp', value: false } },
          { id: 'l99-rec-holders', text: 'Two resources held', expectation: { kind: 'finalVar', variable: 'holders', op: '==', value: 2 } },
          { id: 'l99-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'At most two holders, lamps match',
        category: 'safety',
        events: [
          ev(5, 'request', { station: 'a' }), ev(6, 'request', { station: 'b' }),
          ev(7, 'request', { station: 'c' }), ev(9, 'surge'),
        ],
        requirements: [
          { id: 'l99-safe-atmost2', text: 'At most two station lamps lit', expectation: { kind: 'invariant', guard: { kind: 'not', expr: { kind: 'and', exprs: [outIs('aLamp'), outIs('bLamp'), outIs('cLamp')] } } } },
          { id: 'l99-safe-hold2', text: 'Two holders', expectation: { kind: 'finalVar', variable: 'holders', op: '==', value: 2 } },
          { id: 'l99-safe-wait', text: 'C still waiting', expectation: { kind: 'outputAtEnd', output: 'waitLamp', value: true } },
          { id: 'l99-safe-esc', text: 'Escalation active', expectation: { kind: 'outputAtEnd', output: 'escLamp', value: true } },
        ],
      },
    ],
    starterGraph: starter(),
  },

  {
    id: 100,
    title: 'Master systems integration challenge',
    certification: 10,
    endResult: 'Every subsystem under one controller: run it, break it, recover it.',
    steps: [
      'Bring up the facility: power phases, belt, quality gate',
      'Process material through classify, rework, and pack',
      'Survive a brownout mid-run and a global e-stop',
      'Complete two packed units with the safety invariant green',
    ],
    description:
      'The graduation facility integrates everything. Power phases (mains → UPS bridge → generator → back) gate all production. The belt moves material through classify (8), pack (6), inspection (5): a suspect classification sends the unit to rework (4) and re-classify; good units pack and count. A brownout sheds the belt until power recovers; a quality fail counts a defect and reworks. The global e-stop halts everything until inspected and reset — then the full line restarts.',
    catalogs: {
      events: [
        { name: 'mainsFailed', label: 'Mains failed' },
        { name: 'mainsRepaired', label: 'Mains repaired' },
        { name: 'genFailed', label: 'Generator failed' },
        { name: 'genRepaired', label: 'Generator repaired' },
        { name: 'startLine', label: 'Start line' },
        { name: 'suspect', label: 'Suspect unit flagged' },
        { name: 'brownout', label: 'Brownout' },
        { name: 'powerBack', label: 'Power restored' },
        { name: 'estopPressed', label: 'Emergency stop' },
        { name: 'inspectDone', label: 'Inspection completed' },
        { name: 'resetPressed', label: 'Reset pressed' },
        timerEvent(['cls', 'packT', 'inspT', 'rewT', 'pwr']),
      ],
      outputs: [
        { name: 'mainsLamp', label: 'On mains', initial: false },
        { name: 'genLamp', label: 'On generator', initial: false },
        { name: 'upsLamp', label: 'On UPS bridge', initial: false },
        { name: 'beltLamp', label: 'Belt running', initial: false },
        { name: 'packLamp', label: 'Packing', initial: false },
        { name: 'defectLamp', label: 'Defect counted', initial: false },
        { name: 'darkLamp', label: 'No power', initial: false },
        { name: 'estopLamp', label: 'Emergency stop latched', initial: false },
      ],
      variables: [
        { name: 'aOk', label: 'Mains healthy', type: 'boolean', initial: true },
        { name: 'genOk', label: 'Generator healthy', type: 'boolean', initial: true },
        { name: 'phase', label: 'Power phase', type: 'enum', initial: 'mains', values: ['mains', 'ups', 'gen', 'back', 'dark', 'brown'] },
        { name: 'stage', label: 'Pipeline stage', type: 'enum', initial: 'idle', values: ['idle', 'cls', 'pack', 'insp', 'rew'] },
        { name: 'lineOn', label: 'Line requested', type: 'boolean', initial: false },
        { name: 'brownoutOn', label: 'Brownout sandwich', type: 'boolean', initial: false },
        { name: 'suspectFlag', label: 'Suspect unit flagged', type: 'boolean', initial: false },
        { name: 'packed', label: 'Units packed', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'defects', label: 'Defects caught', type: 'number', initial: 0, min: 0, max: 10 },
        { name: 'estopped', label: 'Global e-stop latched', type: 'boolean', initial: false },
        { name: 'inspected', label: 'Inspection recorded', type: 'boolean', initial: false },
      ],
    },
    allowedNodes: ALL_NODES,
    constraints: [
      'No production without power; brownout pauses the belt only.',
      'Suspect units rework and re-classify; never pack suspect.',
      'The e-stop clears everything; recovery restarts from mains via reset.',
    ],
    acceptance: [
      'Two good units pack through the full line',
      'A suspect unit reworks, re-classifies, then packs',
      'Brownout pauses the belt until power returns',
      'E-stop during a run: full stop, then orderly restart to two packed',
    ],
    passScore: 800,
    parNodes: 40,
    hints: [
      "One control view routes power phase, e-stop, brownout and line state together.",
      "The suspect flag is consumed when classification completes: a suspect part increments defects and goes to rework; a good part continues to inspection.",
      "Brownout from generator power returns through the UPS phase; from mains it returns directly; e-stop remains the overriding condition from any state.",
    ],
    scenarios: [
      {
        name: 'Two good units pack',
        category: 'standard',
        events: [ev(5, 'startLine')],
        requirements: [
          { id: 'l100-packed', text: 'Two units packed', expectation: { kind: 'finalVar', variable: 'packed', op: '==', value: 2 } },
          { id: 'l100-belt', text: 'Belt ran, then parked', expectation: { kind: 'outputSequence', output: 'beltLamp', values: [true, false] } },
          { id: 'l100-defect', text: 'No defects', expectation: { kind: 'neverOutput', output: 'defectLamp', value: true } },
          { id: 'l100-shedlamp-dark', text: 'Never dark', expectation: { kind: 'neverOutput', output: 'darkLamp', value: true } },
          { id: 'l100-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Suspect unit reworks',
        category: 'edge',
        events: [ev(5, 'startLine'), ev(7, 'suspect')],
        requirements: [
          { id: 'l100-edge-packed', text: 'Two units packed', expectation: { kind: 'finalVar', variable: 'packed', op: '==', value: 2 } },
          { id: 'l100-edge-defects', text: 'One defect caught', expectation: { kind: 'finalVar', variable: 'defects', op: '==', value: 1 } },
          { id: 'l100-edge-defectlamp', text: 'Defect shown, then cleared', expectation: { kind: 'outputSequence', output: 'defectLamp', values: [true, false] } },
          { id: 'l100-edge-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'Brownout pauses the belt',
        category: 'recovery',
        events: [
          ev(5, 'startLine'), ev(10, 'brownout'), ev(20, 'powerBack'),
        ],
        requirements: [
          { id: 'l100-rec-belt', text: 'Belt paused, resumed, parked', expectation: { kind: 'outputSequence', output: 'beltLamp', values: [true, false, true, false] } },
          { id: 'l100-rec-packed', text: 'Two units packed', expectation: { kind: 'finalVar', variable: 'packed', op: '==', value: 2 } },
          { id: 'l100-rec-handles', text: 'Every event handled', expectation: { kind: 'handlesAll' } },
        ],
      },
      {
        name: 'E-stop mid-run, then restart',
        category: 'safety',
        events: [
          ev(5, 'startLine'), ev(10, 'estopPressed'),
          ev(20, 'inspectDone'), ev(25, 'resetPressed'),
        ],
        requirements: [
          { id: 'l100-safe-estopinv', text: 'No belt while e-stopped', expectation: { kind: 'invariant', guard: { kind: 'or', exprs: [{ kind: 'not', expr: outIs('estopLamp') }, { kind: 'not', expr: outIs('beltLamp') }] } } },
          { id: 'l100-safe-estop', text: 'E-stop shown, then cleared', expectation: { kind: 'outputSequence', output: 'estopLamp', values: [true, false] } },
          { id: 'l100-safe-packed', text: 'Two units packed after restart', expectation: { kind: 'finalVar', variable: 'packed', op: '==', value: 2 } },
          { id: 'l100-safe-finalphase', text: 'Back on mains at the end', expectation: { kind: 'finalVar', variable: 'phase', op: '==', value: 'mains' } },
        ],
      },
    ],
    starterGraph: starter(),
  },
];

