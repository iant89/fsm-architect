/**
 * FSM Architect — core graph / machine data model.
 *
 * Implements spec §8 (Node Types & Logic Model) and §16 (Data Model &
 * Runtime Contracts). Four separate data products:
 *   1. EditorGraph      — what the player draws (positions included)
 *   2. CompiledMachine  — executable form produced by the compiler
 *   3. Level contract   — hidden behavioral expectations (simulator/verifier)
 *   4. Trace            — recorded execution (runtime)
 *
 * Guards and actions are plain JSON data interpreted by the runtime —
 * never `eval`, never arbitrary JavaScript (spec §9.5, §17).
 */

export type Scalar = boolean | number | string;
export type CmpOp = '==' | '!=' | '<' | '<=' | '>' | '>=';

export type NodeKind = 'start' | 'state' | 'condition' | 'action' | 'end';
export type EndOutcome = 'success' | 'failure' | 'cancelled';

/** Boolean guard expression evaluated against variables / outputs / event payload. */
export type GuardExpr =
  | { kind: 'always' }
  | { kind: 'var'; name: string }
  | {
      kind: 'cmp';
      target: 'var' | 'output' | 'payload';
      name: string;
      op: CmpOp;
      value: Scalar;
    }
  | { kind: 'not'; expr: GuardExpr }
  | { kind: 'and' | 'or'; exprs: GuardExpr[] };

/** Whitelisted, declarative actions (spec §8.5). Unknown kinds fail compilation. */
export type FSMAction =
  | { kind: 'setOutput'; output: string; value: boolean }
  | { kind: 'setVar'; variable: string; value: Scalar }
  | { kind: 'increment'; variable: string; by?: number }
  | { kind: 'decrement'; variable: string; by?: number }
  | { kind: 'emit'; event: string }
  | { kind: 'startTimer'; timer: string; duration: number }
  | { kind: 'cancelTimer'; timer: string }
  | { kind: 'reserveResource'; resource: string }
  | { kind: 'releaseResource'; resource: string }
  | { kind: 'recordResult'; result: string }
  | { kind: 'log'; message: string };

/**
 * Per-node payload stored on the canvas. A `type` alias (not `interface`)
 * so it satisfies xyflow's `Record<string, unknown>` data constraint.
 */
export type EditorNodeData = {
  kind: NodeKind;
  name: string;
  description?: string;
  /** Position lock (spec §7.7) — locked nodes can't be dragged. */
  locked?: boolean;
  /** State nodes: actions run when the state is entered / exited (spec §8.2). */
  entryActions?: FSMAction[];
  exitActions?: FSMAction[];
  /** Condition nodes: branch predicate (spec §8.4). */
  guard?: GuardExpr;
  /** Action nodes: the single whitelisted operation (spec §8.5). */
  action?: FSMAction;
  /** End nodes: which terminal outcome this represents (spec §8.6). */
  outcome?: EndOutcome;
};

export type EditorEdgeData = {
  /**
   * Trigger event for wires leaving a resting node (state). Undefined means
   * "any event" (wildcard, lowest priority). Ignored on wires leaving
   * intermediate nodes (condition/action), where flow is unconditional.
   */
  event?: string;
  /** Set automatically for wires leaving a Condition node's True/False ports. */
  branch?: 'true' | 'false';
  /** Manual routing waypoints, in flow coordinates (spec §7.4). */
  waypoints?: { x: number; y: number }[];
};

/** Serializable editor graph — the persistence format (spec §15.2/§16). */
export interface EditorNode {
  id: string;
  type: NodeKind;
  position: { x: number; y: number };
  data: EditorNodeData;
}

export interface EditorEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  data?: EditorEdgeData;
}

export interface EditorGraph {
  version: 1;
  nodes: EditorNode[];
  edges: EditorEdge[];
}

/** Soft group frame over the canvas (spec §7.1 grouping — presentation only). */
export interface NodeGroup {
  id: string;
  name: string;
  nodeIds: string[];
  color?: string;
}

/** Saved viewport bookmark (spec §7.1 bookmarks). */
export interface ViewportBookmark {
  id: string;
  name: string;
  x: number;
  y: number;
  zoom: number;
}

/* ---------------- Level catalogs (spec §14.1) ---------------- */

export interface PayloadFieldDef {
  name: string;
  label: string;
  type: 'boolean' | 'number' | 'string' | 'enum';
  values?: string[];
}

export interface EventDef {
  name: string;
  label: string;
  description?: string;
  payloadFields?: PayloadFieldDef[];
}

export interface OutputDef {
  name: string;
  label: string;
  initial: boolean;
}

export interface VariableDef {
  name: string;
  label: string;
  type: 'boolean' | 'number' | 'enum';
  initial: Scalar;
  /** Bounded domains enable meaningful verification (spec §9.6). */
  min?: number;
  max?: number;
  values?: string[];
}

export interface Catalogs {
  events: EventDef[];
  outputs: OutputDef[];
  variables: VariableDef[];
}

/** Nodes that rest between events ("states" in EFSM terms). */
export function isRestingKind(kind: NodeKind): boolean {
  return kind === 'state' || kind === 'end';
}

/** Display defaults for a freshly placed node. */
export function defaultNodeData(
  kind: NodeKind,
  catalogs: Catalogs,
  ordinal: number,
): EditorNodeData {
  switch (kind) {
    case 'start':
      return { kind, name: 'Start' };
    case 'state':
      return {
        kind,
        name: ordinal > 1 ? `State ${ordinal}` : 'State',
        entryActions: [],
        exitActions: [],
      };
    case 'condition':
      return { kind, name: 'Condition?', guard: { kind: 'always' } };
    case 'action': {
      const first = catalogs.outputs[0];
      return {
        kind,
        name: 'Action',
        action: first
          ? { kind: 'setOutput', output: first.name, value: true }
          : { kind: 'log', message: 'Did something' },
      };
    }
    case 'end':
      return { kind, name: 'End', outcome: 'success' };
  }
}

let uidCounter = 0;
export function uid(prefix = 'id'): string {
  uidCounter += 1;
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.floor(Math.random() * 0xffffffff).toString(16);
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}-${rand}`;
}
