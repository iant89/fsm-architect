/**
 * Editor store (spec §15.1: Zustand for UI/editor state; simulation state
 * lives in the pure runtime — this store only holds recorded traces).
 *
 * Owns the xyflow node/edge arrays as source of truth, undo/redo history
 * over discrete edits, compile diagnostics, the last verification result,
 * and playback state. Position drags collapse into a single history entry
 * (snapshot taken on drag start).
 */

import { create } from 'zustand';
import {
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import {
  compileGraph,
  type CompileIssue,
  type CompiledMachine,
} from '../fsm/compiler/compile';
import {
  createSession,
  runScenario,
  type MachineSession,
  type TraceEntry,
} from '../fsm/runtime/runtime';
import { verifyMachine, type VerifyResult } from '../simulator/verifier/verifier';
import type {
  Catalogs,
  EditorEdgeData,
  EditorGraph,
  EditorNodeData,
  NodeKind,
  Scalar,
} from '../fsm/model/types';
import { defaultNodeData, uid } from '../fsm/model/types';
import type { LevelDef } from '../levels/types';
import { SANDBOX_CATALOGS, getLevel } from '../levels/certification-01';
import { loadGraph, recordResult, saveGraph } from '../persistence/storage';
import { sfx } from '../effects/sound';

export type FNode = Node<EditorNodeData, NodeKind>;
export type FEdge = Edge<EditorEdgeData>;

export interface PlaybackState {
  active: boolean;
  mode: 'scenario' | 'sandbox';
  trace: TraceEntry[];
  index: number;
  playing: boolean;
  speed: number;
  scenarioName?: string;
  activeStateId?: string;
  activeNodeId?: string;
  activeEdgeIds: string[];
}

const INACTIVE_PLAYBACK: PlaybackState = {
  active: false,
  mode: 'scenario',
  trace: [],
  index: 0,
  playing: false,
  speed: 1,
  activeEdgeIds: [],
};

function cloneGraph(g: EditorGraph): EditorGraph {
  return JSON.parse(JSON.stringify(g)) as EditorGraph;
}

export function toEditorGraph(nodes: FNode[], edges: FEdge[]): EditorGraph {
  return {
    version: 1,
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type as NodeKind,
      position: { x: n.position.x, y: n.position.y },
      data: JSON.parse(JSON.stringify(n.data)) as EditorNodeData,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
      data: e.data ? { ...e.data } : undefined,
    })),
  };
}

export function fromEditorGraph(graph: EditorGraph): { nodes: FNode[]; edges: FEdge[] } {
  return {
    nodes: graph.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: { ...n.position },
      data: JSON.parse(JSON.stringify(n.data)) as EditorNodeData,
    })),
    edges: graph.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
      data: e.data ? { ...e.data } : undefined,
      type: 'wire',
    })),
  };
}

/** Derive which nodes/wires to highlight for trace[index]. */
function deriveFrame(trace: TraceEntry[], index: number) {
  const entry = trace[index];
  if (!entry) return { activeStateId: undefined, activeNodeId: undefined, activeEdgeIds: [] as string[] };
  let edgeIds: string[] = entry.edgeIds ?? [];
  if (edgeIds.length === 0) {
    // Inside a transition, actions don't carry edges — look back to the exit
    // entry, but stop at state boundaries.
    for (let j = index - 1; j >= 0; j -= 1) {
      const t = trace[j];
      if (t.type === 'enter' || t.type === 'outcome') break;
      if (t.edgeIds && t.edgeIds.length > 0) {
        edgeIds = t.edgeIds;
        break;
      }
    }
  }
  return {
    activeStateId: entry.snapshot.stateId,
    activeNodeId: entry.nodeId ?? entry.snapshot.stateId,
    activeEdgeIds: edgeIds,
  };
}

function defaultActionFor(catalogs: Catalogs) {
  const first = catalogs.outputs[0];
  return first
    ? ({ kind: 'setOutput', output: first.name, value: true } as const)
    : ({ kind: 'log', message: 'Note' } as const);
}

let noticeTimer: ReturnType<typeof setTimeout> | null = null;

interface EditorState {
  level: LevelDef | null;
  sandbox: boolean;
  saveKey: string;
  catalogs: Catalogs;

  nodes: FNode[];
  edges: FEdge[];
  past: EditorGraph[];
  future: EditorGraph[];
  pendingUndoPoint: EditorGraph | null;
  dragSnapshot: EditorGraph | null;

  issues: CompileIssue[];
  issuesByNode: Record<string, CompileIssue[]>;
  compiled: CompiledMachine | null;
  lastResult: VerifyResult | null;
  resultsOpen: boolean;
  hintLevel: number;
  notice: string | null;

  playback: PlaybackState;
  session: MachineSession | null;
  /** Graph fingerprint the live sandbox session was built from. */
  sessionGraphKey: string | null;

  /* lifecycle */
  loadLevel: (levelId: number | null) => void;
  resetDesign: () => void;

  /* graph ops */
  addNode: (kind: NodeKind, position: { x: number; y: number }) => void;
  updateNodeData: (id: string, patch: Partial<EditorNodeData>, opts?: { history?: boolean }) => void;
  updateEdgeData: (id: string, patch: Partial<EditorEdgeData>) => void;
  connect: (conn: Connection) => void;
  removeSelection: () => void;
  duplicateSelected: () => void;
  selectOnly: (nodeId?: string, edgeId?: string) => void;

  /* history */
  pushHistory: () => void;
  beginUndoPoint: () => void;
  endUndoPoint: () => void;
  undo: () => void;
  redo: () => void;

  /* xyflow change appliers */
  onNodesChange: (changes: NodeChange<FNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<FEdge>[]) => void;
  onNodeDragStart: () => void;
  onNodeDragStop: () => void;

  /* compile / simulate / submit */
  compileNow: () => CompiledMachine | null;
  simulateScenario: (scenarioName?: string) => void;
  submitLevel: () => void;
  setResultsOpen: (open: boolean) => void;
  showHint: () => void;
  notify: (msg: string) => void;

  /* playback */
  setPlaybackIndex: (index: number) => void;
  setPlaybackPlaying: (playing: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;
  stopPlayback: () => void;

  /* sandbox */
  sandboxDispatch: (event: string, payload?: Record<string, Scalar>) => void;
  sandboxReset: () => void;

  saveCurrent: () => void;
}

const emptyCatalogs: Catalogs = { events: [], outputs: [], variables: [] };

export const useEditorStore = create<EditorState>()((set, get) => {
  const snapshot = () => toEditorGraph(get().nodes, get().edges);

  const applyGraph = (graph: EditorGraph) => {
    const { nodes, edges } = fromEditorGraph(cloneGraph(graph));
    set({
      nodes: nodes.map((n) => ({ ...n, selected: false })),
      edges: edges.map((e) => ({ ...e, selected: false })),
      past: [],
      future: [],
      pendingUndoPoint: null,
      dragSnapshot: null,
      issues: [],
      issuesByNode: {},
      compiled: null,
      lastResult: null,
      resultsOpen: false,
      hintLevel: 0,
      session: null,
      sessionGraphKey: null,
      playback: INACTIVE_PLAYBACK,
    });
  };

  return {
    level: null,
    sandbox: false,
    saveKey: 'sandbox',
    catalogs: emptyCatalogs,
    nodes: [],
    edges: [],
    past: [],
    future: [],
    pendingUndoPoint: null,
    dragSnapshot: null,
    issues: [],
    issuesByNode: {},
    compiled: null,
    lastResult: null,
    resultsOpen: false,
    hintLevel: 0,
    notice: null,
    playback: INACTIVE_PLAYBACK,
    session: null,
    sessionGraphKey: null,

    loadLevel: (levelId) => {
      if (levelId === null) {
        const saved = loadGraph('sandbox');
        const graph: EditorGraph =
          saved ?? {
            version: 1,
            nodes: [
              { id: 'start', type: 'start', position: { x: 80, y: 200 }, data: { kind: 'start', name: 'Start' } },
              {
                id: 's1',
                type: 'state',
                position: { x: 320, y: 200 },
                data: { kind: 'state', name: 'Idle', entryActions: [], exitActions: [] },
              },
            ],
            edges: [
              { id: 'smoke', source: 'start', target: 's1', sourceHandle: 'out', targetHandle: 'in' },
            ],
          };
        set({ level: null, sandbox: true, saveKey: 'sandbox', catalogs: SANDBOX_CATALOGS });
        applyGraph(graph);
        get().compileNow();
        return;
      }
      const level = getLevel(levelId);
      if (!level) return;
      const saved = loadGraph(`level:${levelId}`);
      set({ level, sandbox: false, saveKey: `level:${levelId}`, catalogs: level.catalogs });
      applyGraph(saved ?? level.starterGraph);
      get().compileNow();
    },

    resetDesign: () => {
      const { level, sandbox } = get();
      if (sandbox) return;
      if (level) applyGraph(level.starterGraph);
    },

    /* ---------------- graph ops ---------------- */

    addNode: (kind, position) => {
      const s = get();
      if (s.level && !s.level.allowedNodes.includes(kind)) {
        s.notify(`${kind} nodes unlock in a later certification.`);
        sfx.error();
        return;
      }
      s.pushHistory();
      const ordinal = s.nodes.filter((n) => n.type === kind).length + 1;
      const node: FNode = {
        id: uid('n'),
        type: kind,
        position: { x: Math.round(position.x / 16) * 16, y: Math.round(position.y / 16) * 16 },
        selected: true,
        data: defaultNodeData(kind, s.catalogs, ordinal),
      };
      set({
        nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), node],
        edges: s.edges.map((e) => ({ ...e, selected: false })),
        playback: INACTIVE_PLAYBACK,
        session: null,
      });
      sfx.place();
    },

    updateNodeData: (id, patch, opts) => {
      const s = get();
      if (opts?.history !== false) s.pushHistory();
      set((st) => ({
        nodes: st.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)),
      }));
    },

    updateEdgeData: (id, patch) => {
      const s = get();
      s.pushHistory();
      set((st) => ({
        edges: st.edges.map((e) => (e.id === id ? { ...e, data: { ...(e.data ?? {}), ...patch } } : e)),
        playback: INACTIVE_PLAYBACK,
        session: null,
      }));
    },

    connect: (conn) => {
      const s = get();
      const { source, target, sourceHandle, targetHandle } = conn;
      if (!source || !target) return;
      const src = s.nodes.find((n) => n.id === source);
      const tgt = s.nodes.find((n) => n.id === target);
      if (!src || !tgt) return;

      if (tgt.type === 'start') {
        s.notify('Nothing connects into the Start node.');
        sfx.error();
        return;
      }
      if (src.type === 'end') {
        s.notify('End nodes terminate the flow — they have no outputs.');
        sfx.error();
        return;
      }
      if (src.type === 'condition') {
        const branch = sourceHandle === 'false' ? 'false' : 'true';
        if (s.edges.some((e) => e.source === source && e.sourceHandle === branch)) {
          s.notify(`The ${branch === 'true' ? 'True' : 'False'} branch is already wired.`);
          sfx.error();
          return;
        }
      }
      if (src.type === 'start' && s.edges.some((e) => e.source === source)) {
        s.notify('Start must lead to exactly one initial State.');
        sfx.error();
        return;
      }
      if (s.edges.some((e) => e.source === source && e.target === target && e.sourceHandle === sourceHandle)) {
        s.notify('Those nodes are already connected.');
        sfx.error();
        return;
      }

      s.pushHistory();
      const edge: FEdge = {
        id: uid('e'),
        source,
        target,
        sourceHandle: sourceHandle ?? null,
        targetHandle: targetHandle ?? 'in',
        type: 'wire',
        data: src.type === 'condition'
          ? { branch: sourceHandle === 'false' ? 'false' : 'true' }
          : {},
      };
      set((st) => ({
        edges: [...st.edges.map((e) => ({ ...e, selected: false })), edge],
        playback: INACTIVE_PLAYBACK,
        session: null,
      }));
      sfx.connect();
    },

    removeSelection: () => {
      const s = get();
      const removedNodeIds = new Set(s.nodes.filter((n) => n.selected).map((n) => n.id));
      const removedEdgeIds = new Set(s.edges.filter((e) => e.selected).map((e) => e.id));
      if (removedNodeIds.size === 0 && removedEdgeIds.size === 0) return;
      s.pushHistory();
      set((st) => ({
        nodes: st.nodes.filter((n) => !removedNodeIds.has(n.id)),
        edges: st.edges.filter(
          (e) => !removedEdgeIds.has(e.id) && !removedNodeIds.has(e.source) && !removedNodeIds.has(e.target),
        ),
        playback: INACTIVE_PLAYBACK,
        session: null,
      }));
      sfx.delete();
    },

    duplicateSelected: () => {
      const s = get();
      const sel = s.nodes.filter((n) => n.selected);
      if (sel.length === 0) return;
      s.pushHistory();
      const copies: FNode[] = sel.map((n) => ({
        id: uid('n'),
        type: n.type,
        position: { x: n.position.x + 40, y: n.position.y + 40 },
        selected: true,
        data: { ...(JSON.parse(JSON.stringify(n.data)) as EditorNodeData), name: `${n.data.name} copy` },
      }));
      const copyIds = new Set(copies.map((c) => c.id));
      set((st) => ({
        nodes: [
          ...st.nodes.map((n) => ({ ...n, selected: false })),
          ...copies.map((c) => ({ ...c, selected: copyIds.has(c.id) })),
        ],
      }));
      sfx.place();
    },

    selectOnly: (nodeId, edgeId) => {
      set((st) => ({
        nodes: st.nodes.map((n) => ({ ...n, selected: nodeId !== undefined ? n.id === nodeId : n.selected })),
        edges: st.edges.map((e) => ({ ...e, selected: edgeId !== undefined ? e.id === edgeId : e.selected })),
      }));
    },

    /* ---------------- history ---------------- */

    pushHistory: () => {
      const s = get();
      set({ past: [...s.past.slice(-99), snapshot()], future: [] });
    },

    beginUndoPoint: () => set({ pendingUndoPoint: snapshot() }),

    endUndoPoint: () => {
      const s = get();
      if (!s.pendingUndoPoint) return;
      const now = snapshot();
      if (JSON.stringify(now) !== JSON.stringify(s.pendingUndoPoint)) {
        set({ past: [...s.past.slice(-99), s.pendingUndoPoint], future: [], pendingUndoPoint: null });
      } else {
        set({ pendingUndoPoint: null });
      }
    },

    undo: () => {
      const s = get();
      const prev = s.past[s.past.length - 1];
      if (!prev) return;
      const { nodes, edges } = fromEditorGraph(cloneGraph(prev));
      set({
        past: s.past.slice(0, -1),
        future: [snapshot(), ...s.future],
        nodes,
        edges,
        playback: INACTIVE_PLAYBACK,
        session: null,
      });
      sfx.select();
    },

    redo: () => {
      const s = get();
      const next = s.future[0];
      if (!next) return;
      const { nodes, edges } = fromEditorGraph(cloneGraph(next));
      set({
        future: s.future.slice(1),
        past: [...s.past, snapshot()],
        nodes,
        edges,
        playback: INACTIVE_PLAYBACK,
        session: null,
      });
      sfx.select();
    },

    /* ---------------- xyflow appliers ---------------- */

    onNodesChange: (changes) => {
      set((st) => ({ nodes: applyNodeChanges(changes, st.nodes) as FNode[] }));
    },

    onEdgesChange: (changes) => {
      set((st) => ({ edges: applyEdgeChanges(changes, st.edges) as FEdge[] }));
    },

    onNodeDragStart: () => set({ dragSnapshot: snapshot() }),

    onNodeDragStop: () => {
      const s = get();
      if (!s.dragSnapshot) return;
      if (JSON.stringify(snapshot()) !== JSON.stringify(s.dragSnapshot)) {
        set({ past: [...s.past.slice(-99), s.dragSnapshot], future: [] });
      }
      set({ dragSnapshot: null });
    },

    /* ---------------- compile / simulate / submit ---------------- */

    compileNow: () => {
      const s = get();
      const { machine, issues } = compileGraph(snapshot(), s.catalogs);
      const byNode: Record<string, CompileIssue[]> = {};
      for (const issue of issues) {
        if (issue.nodeId) {
          (byNode[issue.nodeId] ??= []).push(issue);
        }
      }
      set({ issues, issuesByNode: byNode, compiled: machine });
      return machine;
    },

    simulateScenario: (scenarioName) => {
      const s = get();
      const machine = s.compileNow();
      if (!machine) {
        const firstError = s.issues.find((i) => i.severity === 'error');
        s.notify(firstError ? `Cannot simulate: ${firstError.message}` : 'Cannot simulate this design yet.');
        sfx.error();
        return;
      }
      if (s.sandbox) {
        const graphKey = JSON.stringify(snapshot());
        if (!s.session || s.sessionGraphKey !== graphKey) {
          const session = createSession(machine);
          set({ session, compiled: machine, sessionGraphKey: graphKey });
        }
        const session = get().session as MachineSession;
        const trace = [...session.trace];
        set({
          playback: {
            ...INACTIVE_PLAYBACK,
            active: true,
            mode: 'sandbox',
            trace,
            index: trace.length - 1,
            ...deriveFrame(trace, trace.length - 1),
          },
        });
        return;
      }
      const level = s.level;
      if (!level) return;
      const scenario =
        level.scenarios.find((sc) => sc.name === scenarioName) ?? level.scenarios[0];
      const run = runScenario(machine, scenario.events);
      set({
        playback: {
          ...INACTIVE_PLAYBACK,
          active: true,
          mode: 'scenario',
          trace: run.trace,
          index: 0,
          playing: true,
          scenarioName: scenario.name,
          ...deriveFrame(run.trace, 0),
        },
      });
      sfx.pulse();
    },

    submitLevel: () => {
      const s = get();
      const level = s.level;
      if (!level) return;
      const machine = s.compileNow();
      if (!machine) {
        const firstError = s.issues.find((i) => i.severity === 'error');
        s.notify(firstError ? `Cannot submit: ${firstError.message}` : 'Cannot submit this design yet.');
        sfx.error();
        return;
      }
      const result = verifyMachine(machine, level.scenarios, {
        nodeCount: s.nodes.length,
        parNodes: level.parNodes,
        passScore: level.passScore,
        hintLevel: s.hintLevel,
      });
      set({ lastResult: result, resultsOpen: true });
      if (result.passed) {
        recordResult(level.id, result.score, result.medal, true, s.hintLevel);
        sfx.success();
      } else {
        sfx.error();
      }
    },

    setResultsOpen: (open) => set({ resultsOpen: open }),

    showHint: () => {
      const s = get();
      if (!s.level) return;
      const next = Math.min(3, s.hintLevel + 1);
      set({ hintLevel: next });
    },

    notify: (msg) => {
      set({ notice: msg });
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => set({ notice: null }), 3800);
    },

    /* ---------------- playback ---------------- */

    setPlaybackIndex: (index) => {
      const s = get();
      const trace = s.playback.trace;
      const clamped = Math.max(0, Math.min(trace.length - 1, index));
      set((st) => ({
        playback: { ...st.playback, index: clamped, ...deriveFrame(trace, clamped) },
      }));
    },

    setPlaybackPlaying: (playing) => set((st) => ({ playback: { ...st.playback, playing } })),

    setPlaybackSpeed: (speed) => set((st) => ({ playback: { ...st.playback, speed } })),

    stopPlayback: () => set({ playback: INACTIVE_PLAYBACK }),

    /* ---------------- sandbox ---------------- */

    sandboxDispatch: (event, payload = {}) => {
      const s = get();
      if (!s.sandbox) return;
      const graphKey = JSON.stringify(snapshot());
      let session = s.session;
      if (!session || s.sessionGraphKey !== graphKey) {
        const machine = s.compileNow();
        if (!machine) {
          const firstError = s.issues.find((i) => i.severity === 'error');
          s.notify(firstError ? `Cannot run: ${firstError.message}` : 'Cannot run this design yet.');
          sfx.error();
          return;
        }
        session = createSession(machine);
        set({ session, compiled: machine, sessionGraphKey: graphKey });
        if (s.session) s.notify('Design changed — sandbox run restarted.');
      }
      session.dispatch(event, payload);
      const trace = [...session.trace];
      set({
        playback: {
          ...INACTIVE_PLAYBACK,
          active: true,
          mode: 'sandbox',
          trace,
          index: trace.length - 1,
          ...deriveFrame(trace, trace.length - 1),
        },
      });
      sfx.pulse();
    },

    sandboxReset: () => {
      set({ session: null, sessionGraphKey: null, playback: INACTIVE_PLAYBACK });
    },

    saveCurrent: () => {
      const s = get();
      saveGraph(s.saveKey, snapshot());
    },
  };
});

/** Factory kept for the inspector's "add action" defaults. */
export function newDefaultAction(catalogs: Catalogs) {
  return defaultActionFor(catalogs);
}
