import type { Catalogs, EditorGraph, NodeKind } from '../fsm/model/types';
import type { ScenarioDef } from '../simulator/verifier/verifier';

/** A playable job (spec §14.1). Hidden contract lives in `scenarios`. */
export type Difficulty = 1 | 2 | 3 | 4 | 5;

export interface LevelDef {
  id: number;
  title: string;
  certification: number;
  /** Difficulty band (spec §14.1): 1 easiest … 5 hardest. Derived from the certification band if omitted. */
  difficulty?: Difficulty;
  /** Plain-language desired end result + observable required steps (§14.2). */
  endResult: string;
  steps: string[];
  description?: string;
  catalogs: Catalogs;
  allowedNodes: NodeKind[];
  constraints?: string[];
  /** Short acceptance bullets shown in the briefing / requirements panel. */
  acceptance: string[];
  passScore: number;
  /** Expected node count for the efficiency score (§12). */
  parNodes: number;
  /** Optional per-level scoring weights (§14.1); omitted fields use the 1,000-pt model. */
  weights?: import('../simulator/verifier/verifier').ScoreWeights;
  /** Three hint levels (§12.4) — never prescribe wiring. */
  hints: [string, string, string];
  scenarios: ScenarioDef[];
  starterGraph: EditorGraph;
}

export interface CertificationMeta {
  index: number;
  title: string;
  focus: string;
  /** Level titles in order (id = index*10 - 9 + offset). */
  levelTitles: string[];
  /** True when every level has a full playable definition in this build. */
  playable: boolean;
}

export const CERTIFICATIONS: CertificationMeta[] = [
  {
    index: 1,
    title: 'Basic Operations',
    focus: 'States, simple transitions, inputs, outputs, and terminal states.',
    levelTitles: [
      'Light switch controller',
      'Automatic door',
      'Basic access latch',
      'Three-colour traffic signal',
      'Two-floor elevator',
      'Washing machine cycle',
      'Pedestrian crossing',
      'Payment vending machine',
      'Parking entry gate',
      'Conveyor start/stop',
    ],
    playable: true,
  },
  {
    index: 2,
    title: 'Conditional Logic',
    focus: 'Boolean guards, branching, validation, and rejection.',
    levelTitles: [
      'Password door',
      'Temperature fan',
      'Product acceptance gate',
      'Armed door alarm',
      'Ambient lighting',
      'Sufficient-payment dispenser',
      'Smart irrigation',
      'Role-based access',
      'Weight sorter',
      'Tunnel vehicle clearance',
    ],
    playable: true,
  },
  {
    index: 3,
    title: 'Industrial Automation',
    focus: 'Sensors, actuators, sequencing, and interlocks.',
    levelTitles: [
      'Bottle filling line',
      'Pick-and-place arm',
      'Automatic car wash',
      'Packaging machine',
      'Defective product sorter',
      'Water treatment sequence',
      'Warehouse loading conveyor',
      'Multi-stage production line',
      'Hydraulic press controller',
      'Mine conveyor and crusher',
    ],
    playable: true,
  },
  {
    index: 4,
    title: 'Time & Scheduling',
    focus: 'Timers, delays, deadlines, and timeouts.',
    levelTitles: [
      'Timed traffic light',
      'Timed automatic door',
      'Security arming countdown',
      'Operator inactivity shutdown',
      'Timed irrigation',
      'Timed cooking appliance',
      'Elevator door timeout',
      'Delayed retry controller',
      'Battery charging station',
      'Industrial shutdown sequence',
    ],
    playable: true,
  },
  {
    index: 5,
    title: 'Data & Memory',
    focus: 'Variables, counters, thresholds, accumulated values, and inventory.',
    levelTitles: [
      'Vending balance tracker',
      'Combination lock',
      'Parking capacity counter',
      'Quantity filler',
      'Inventory dispenser',
      'Login lockout',
      'Production target counter',
      'Fuel dispenser',
      'Sensor running average',
      'Warehouse inventory distribution',
    ],
    playable: true,
  },
  {
    index: 6,
    title: 'Fault Tolerance',
    focus: 'Fault detection, retry policies, recovery, fallback, and safety.',
    levelTitles: [
      'Motor failure monitor',
      'Network reconnect controller',
      'Redundant cooling system',
      'Conveyor blockage recovery',
      'Battery overheating protection',
      'Elevator emergency response',
      'Pump pressure-loss protection',
      'Inspection equipment failure',
      'Redundant sensor disagreement',
      'Self-recovering process controller',
    ],
    playable: true,
  },
  {
    index: 7,
    title: 'Complex Systems',
    focus: 'Shared resources, interacting processes, queues, and coordination.',
    levelTitles: [
      'Two-lane intersection',
      'Warehouse robot fleet',
      'Multi-floor elevator dispatch',
      'Factory station routing',
      'Emergency triage allocator',
      'Multi-pump water network',
      'Airport baggage routing',
      'Multi-conveyor mine',
      'Multi-zone climate control',
      'Distributed production facility',
    ],
    playable: true,
  },
  {
    index: 8,
    title: 'Advanced Control',
    focus: 'Priority, preemption, interlocks, arbitration, and complex guards.',
    levelTitles: [
      'Priority elevator dispatch',
      'Operator override machine',
      'Multi-pack battery manager',
      'Railway crossing controller',
      'Robotic cell emergency stop',
      'Load-balancing power controller',
      'Mine ventilation controller',
      'Industrial furnace controller',
      'Autonomous intersection controller',
      'Power grid fault isolation',
    ],
    playable: true,
  },
  {
    index: 9,
    title: 'Systems Engineering',
    focus: 'Concurrent FSMs, synchronization, distributed messages, and system invariants.',
    levelTitles: [
      'Synchronized production pair',
      'Distributed warehouse controllers',
      'Chemical processing plant',
      'Autonomous mining fleet',
      'Life-support monitoring network',
      'Automated shipping terminal',
      'Redundant power management',
      'Autonomous factory cells',
      'Emergency response network',
      'Partition-tolerant control network',
    ],
    playable: true,
  },
  {
    index: 10,
    title: 'Master Engineer',
    focus: 'Integrated systems, adversarial events, cascading failures, and long-term stability.',
    levelTitles: [
      'Autonomous underground mine',
      'Automated shipping port',
      'Smart city infrastructure',
      'Autonomous mineral processing operation',
      'Hospital infrastructure network',
      'Resilient regional electrical grid',
      'Multi-failure industrial complex',
      'Underground transportation network',
      'Self-managing industrial megafacility',
      'Master systems integration challenge',
    ],
    playable: true,
  },
];

/** Difficulty band for a certification (1–5 ascending). */
export function defaultDifficultyForCertification(certification: number): Difficulty {
  const band = Math.ceil(Math.min(10, Math.max(1, certification)) / 2);
  return Math.min(5, Math.max(1, band)) as Difficulty;
}

/** Resolved difficulty for a level (explicit value wins). */
export function difficultyOf(level: Pick<LevelDef, 'certification' | 'difficulty'>): Difficulty {
  return level.difficulty ?? defaultDifficultyForCertification(level.certification);
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  1: 'Introductory',
  2: 'Developing',
  3: 'Intermediate',
  4: 'Advanced',
  5: 'Expert',
};
