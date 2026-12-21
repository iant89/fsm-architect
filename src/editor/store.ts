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
import type { VerifyResult } from '../simulator/verifier/verifier';
import { verifyGraphAsync } from '../simulator/worker/verifyClient';
import { saveCheckpoint, clearCheckpoint } from '../persistence/checkpoints';
import type {
  Catalogs,
  EditorEdge,
  EditorEdgeData,
  EditorGraph,
  EditorNode,
  EditorNodeData,
  NodeGroup,
  NodeKind,
  Scalar,
  ViewportBookmark,
} from '../fsm/model/types';
import { defaultNodeData, uid } from '../fsm/model/types';
import type { LevelDef } from '../levels/types';
import { SANDBOX_CATALOGS, getLevel } from '../levels';
import { loadSandboxCatalogs, saveSandboxCatalogs, clearSandboxCatalogs, loadHintUsage, saveHintUsage, saveFailureRecord, loadFailureRecord, clearFailureRecord, type SandboxCatalogs } from '../persistence/storage';
import { clearGraph, loadGraph, loadProgress, recordResult, resetProgress, saveGraph, loadGroups, saveGroups, loadBookmarks, saveBookmarks } from '../persistence/storage';
import { sfx } from '../effects/sound';
import { loadReferenceSolution } from '../simulator/solutions';
import { consumeCheat, getCheatFlags } from '../app/cheatState';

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
  /** Guard evaluation(s) at the current trace position (spec §11.2). */
  guardChecks: { ok: boolean; text: string }[];
}

const INACTIVE_PLAYBACK: PlaybackState = {
  active: false,
  mode: 'scenario',
  trace: [],
  index: 0,
  playing: false,
  speed: 1,
  activeEdgeIds: [],
  guardChecks: [],
};

function cloneGraph(g: EditorGraph): EditorGraph {
  return JSON.parse(JSON.stringify(g)) as EditorGraph;
}

/**
 * Structural fingerprint of a graph: node identity/types/data and edge
 * topology, excluding node positions (which never affect compilation).
 * Lets the store skip redundant recompiles while dragging nodes.
 */
export function graphFingerprint(graph: EditorGraph): string {
  return JSON.stringify([
    graph.nodes.map((n) => [n.id, n.type, n.data]),
    graph.edges.map((e) => [
      e.id,
      e.source,
      e.target,
      e.sourceHandle ?? null,
      e.targetHandle ?? null,
      e.data ?? null,
    ]),
  ]);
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
  if (!entry) {
    return { activeStateId: undefined, activeNodeId: undefined, activeEdgeIds: [] as string[], guardChecks: [] as { ok: boolean; text: string }[] };
  }
  // Guard checks belonging to the event currently being processed: walk back to
  // the nearest "event" entry, collecting guard evaluations along the way.
  const guardChecks: { ok: boolean; text: string }[] = [];
  for (let j = index; j >= 0; j -= 1) {
    const t = trace[j];
    if (t.type === 'event') break;
    if (t.type === 'guard') {
      guardChecks.unshift({ ok: t.message.startsWith('✓'), text: t.message.replace(/^[✓✗]\s*/, '') });
    }
    if (t.type === 'enter' || t.type === 'outcome') break;
  }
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
    guardChecks,
  };
}

function defaultActionFor(catalogs: Catalogs) {
  const first = catalogs.outputs[0];
  return first
    ? ({ kind: 'setOutput', output: first.name, value: true } as const)
    : ({ kind: 'log', message: 'Note' } as const);
}

let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let clipboard: { nodes: EditorNode[]; edges: EditorEdge[] } | null = null;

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
  /** Fingerprint of the graph the issues/compiled fields were derived from. */
  compiledFingerprint: string | null;
  lastResult: VerifyResult | null;
  resultsOpen: boolean;
  inspectionOpen: boolean;
  hintLevel: number;
  notice: string | null;

  playback: PlaybackState;
  session: MachineSession | null;
  /** Graph fingerprint the live sandbox session was built from. */
  sessionGraphKey: string | null;

  /* lifecycle */
  loadLevel: (levelId: number | null) => void;

  /* graph ops */
  addNode: (kind: NodeKind, position: { x: number; y: number }) => void;
  updateNodeData: (id: string, patch: Partial<EditorNodeData>, opts?: { history?: boolean }) => void;
  updateEdgeData: (id: string, patch: Partial<EditorEdgeData>) => void;
  /** Set manual routing waypoints for a wire (§7.4 waypoint mode). */
  setEdgeWaypoints: (id: string, waypoints: { x: number; y: number }[]) => void;
  connect: (conn: Connection) => void;
  /** Returns the user-facing reason a connection is rejected, or null if it's fine (§7.3). */
  connectionIssue: (conn: { source?: string | null; target?: string | null; sourceHandle?: string | null }) => string | null;
  removeSelection: () => void;
  duplicateSelected: () => void;
  selectOnly: (nodeId?: string, edgeId?: string) => void;
  /** Copy selected nodes (and wires between them) to an internal clipboard. */
  copySelection: () => void;
  /** Paste the clipboard at an offset, selecting the new nodes. */
  pasteClipboard: () => void;
  /** Toggle the position lock on every selected node (§7.7). */
  toggleLockSelected: () => void;
  /** Wire exactly two selected nodes (keyboard-accessible connect, §5.6). */
  connectSelected: () => void;
  /** Align / distribute selected nodes (§7.7). */
  alignSelected: (mode: 'left' | 'right' | 'top' | 'bottom' | 'hcenter' | 'vcenter' | 'distribute-h' | 'distribute-v') => void;
  /** Layered left-to-right automatic layout (§7.1). */
  autoLayout: () => void;
  /** Import an editor graph (validated, undoable) (§4.2 / §17). */
  importGraph: (graph: EditorGraph) => boolean;
  /** Clear saved design for the current level and reload its starter graph. */
  resetDesign: () => void;

  /* groups & bookmarks (§7.1) */
  groups: NodeGroup[];
  /** Create a group from the current node selection (or dissolve it). */
  toggleGroupSelected: () => void;
  /** Rename or recolour a group. */
  renameGroup: (id: string, name: string) => void;
  /** Remove a group frame without deleting its nodes. */
  removeGroup: (id: string) => void;
  bookmarks: ViewportBookmark[];
  addBookmark: (name: string, viewport: { x: number; y: number; zoom: number }) => void;
  removeBookmark: (id: string) => void;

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
  /** Recompile only when the graph's structure changed (live diagnostics). */
  revalidate: () => void;
  simulateScenario: (scenarioName?: string) => void;
  submitLevel: () => void;
  /** True while an off-thread verification is in flight (§15.5). */
  submitting: boolean;
  setResultsOpen: (open: boolean) => void;
  setInspectionOpen: (open: boolean) => void;
  /** Re-run the last recorded failed scenario against the current graph (§11.5). */
  replayLastFailure: () => void;
  /** True when a stored failure exists for the current level. */
  hasStoredFailure: boolean;
  setSandboxCatalogs: (catalogs: SandboxCatalogs) => void;
  resetSandboxCatalogs: () => void;
  /** Challenge Mode enabled ids (§4.4). Empty = base scoring only. */
  challenges: string[];
  toggleChallenge: (id: string) => void;
  showHint: () => void;
  notify: (msg: string) => void;
  /** Cheat: replace the current design with the level's reference solution. */
  revealSolution: () => Promise<boolean>;
  /** Cheat: mark the level passed with a perfect score. */
  cheatPassLevel: () => void;
  /** Cheat: unlock every level in the campaign (persisted). */
  cheatUnlockAll: () => void;
  /** Cheat: reveal all three hint levels for the current level. */
  cheatRevealHints: () => void;
  /** Cheat: wipe all campaign progress. */
  cheatResetProgress: () => void;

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
      compiledFingerprint: null,
      lastResult: null,
      resultsOpen: false,
      inspectionOpen: false,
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
    compiledFingerprint: null,
    lastResult: null,
    resultsOpen: false,
    inspectionOpen: false,
    hintLevel: 0,
    hasStoredFailure: false,
    submitting: false,
    challenges: [],
    groups: [],
    bookmarks: [],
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
        const custom = loadSandboxCatalogs();
        set({
          level: null,
          sandbox: true,
          saveKey: 'sandbox',
          catalogs: custom ? (custom as unknown as Catalogs) : SANDBOX_CATALOGS,
          hintLevel: 0,
          hasStoredFailure: false,
          groups: loadGroups('sandbox'),
          bookmarks: loadBookmarks('sandbox'),
        });
        applyGraph(graph);
        get().compileNow();
        return;
      }
      const level = getLevel(levelId);
      if (!level) return;
      const saved = loadGraph(`level:${levelId}`);
      const hintUsage = loadHintUsage();
      const key = `level:${levelId}`;
      set({
        groups: loadGroups(key),
        bookmarks: loadBookmarks(key),
        level,
        sandbox: false,
        saveKey: `level:${levelId}`,
        catalogs: level.catalogs,
        hintLevel: Math.min(3, hintUsage[String(levelId)] ?? 0),
        hasStoredFailure: loadFailureRecord(levelId) !== null,
        challenges: [],
      });
      applyGraph(saved ?? level.starterGraph);
      get().compileNow();
    },

    resetDesign: () => {
      const { level, sandbox, saveKey } = get();
      clearGraph(saveKey);
      if (level) void clearCheckpoint(level.id);
      if (sandbox) {
        applyGraph({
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
          edges: [{ id: 'smoke', source: 'start', target: 's1', sourceHandle: 'out', targetHandle: 'in' }],
        });
        get().compileNow();
        return;
      }
      if (level) {
        applyGraph(level.starterGraph);
        get().compileNow();
      }
    },

    toggleGroupSelected: () => {
      const s = get();
      const sel = s.nodes.filter((n) => n.selected);
      if (sel.length === 0) {
        s.notify('Select nodes first to group them.');
        return;
      }
      const selIds = new Set(sel.map((n) => n.id));
      const existing = s.groups.find((g) => g.nodeIds.length === selIds.size && g.nodeIds.every((id) => selIds.has(id)));
      if (existing) {
        const next = s.groups.filter((g) => g.id !== existing.id);
        set({ groups: next });
        saveGroups(s.saveKey, next);
        s.notify('Group dissolved.');
        return;
      }
      const group: NodeGroup = {
        id: uid('g'),
        name: `Group ${s.groups.length + 1}`,
        nodeIds: [...selIds],
      };
      const next = [...s.groups, group];
      set({ groups: next });
      saveGroups(s.saveKey, next);
      s.notify(`Grouped ${sel.length} nodes.`);
    },

    renameGroup: (id, name) => {
      const s = get();
      const next = s.groups.map((g) => (g.id === id ? { ...g, name } : g));
      set({ groups: next });
      saveGroups(s.saveKey, next);
    },

    removeGroup: (id) => {
      const s = get();
      const next = s.groups.filter((g) => g.id !== id);
      set({ groups: next });
      saveGroups(s.saveKey, next);
    },

    addBookmark: (name, viewport) => {
      const s = get();
      const bookmark: ViewportBookmark = {
        id: uid('bm'),
        name: name.trim() || `View ${s.bookmarks.length + 1}`,
        ...viewport,
      };
      const next = [...s.bookmarks, bookmark].slice(-12);
      set({ bookmarks: next });
      saveBookmarks(s.saveKey, next);
      s.notify(`Bookmarked "${bookmark.name}".`);
    },

    removeBookmark: (id) => {
      const s = get();
      const next = s.bookmarks.filter((b) => b.id !== id);
      set({ bookmarks: next });
      saveBookmarks(s.saveKey, next);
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
      get().revalidate();
      sfx.place();
    },

    updateNodeData: (id, patch, opts) => {
      const s = get();
      if (opts?.history !== false) s.pushHistory();
      set((st) => ({
        nodes: st.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)),
      }));
      get().revalidate();
    },

    updateEdgeData: (id, patch) => {
      const s = get();
      s.pushHistory();
      set((st) => ({
        edges: st.edges.map((e) => (e.id === id ? { ...e, data: { ...(e.data ?? {}), ...patch } } : e)),
        playback: INACTIVE_PLAYBACK,
        session: null,
      }));
      get().revalidate();
    },

    setEdgeWaypoints: (id, waypoints) => {
      const s = get();
      s.pushHistory();
      set((st) => ({
        edges: st.edges.map((e) =>
          e.id === id
            ? {
                ...e,
                data: {
                  ...(e.data ?? {}),
                  waypoints: waypoints.length > 0 ? waypoints : undefined,
                },
              }
            : e,
        ),
      }));
    },

    connectionIssue: (conn) => {
      const s = get();
      const { source, target, sourceHandle } = conn;
      if (!source || !target) return null;
      const src = s.nodes.find((n) => n.id === source);
      const tgt = s.nodes.find((n) => n.id === target);
      if (!src || !tgt) return null;
      if (tgt.type === 'start') return 'Nothing connects into the Start node.';
      if (src.type === 'end') return 'End nodes terminate the flow — they have no outputs.';
      if (src.type === 'condition') {
        const branch = sourceHandle === 'false' ? 'false' : 'true';
        if (s.edges.some((e) => e.source === source && e.sourceHandle === branch)) {
          return `The ${branch === 'true' ? 'True' : 'False'} branch is already wired.`;
        }
      }
      if (src.type === 'start' && s.edges.some((e) => e.source === source)) {
        return 'Start must lead to exactly one initial State.';
      }
      if (s.edges.some((e) => e.source === source && e.target === target && e.sourceHandle === sourceHandle)) {
        return 'Those nodes are already connected.';
      }
      return null;
    },

    connect: (conn) => {
      const s = get();
      const { source, target, sourceHandle, targetHandle } = conn;
      if (!source || !target) return;
      const src = s.nodes.find((n) => n.id === source);
      const tgt = s.nodes.find((n) => n.id === target);
      if (!src || !tgt) return;

      const issue = s.connectionIssue(conn);
      if (issue) {
        s.notify(issue);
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
      get().revalidate();
      sfx.connect();
    },

    removeSelection: () => {
      const s = get();
      const removedNodeIds = new Set(s.nodes.filter((n) => n.selected).map((n) => n.id));
      if (removedNodeIds.size > 0 && s.groups.some((g) => g.nodeIds.some((id) => removedNodeIds.has(id)))) {
        const nextGroups = s.groups
          .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !removedNodeIds.has(id)) }))
          .filter((g) => g.nodeIds.length > 0);
        set({ groups: nextGroups });
        saveGroups(s.saveKey, nextGroups);
      }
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
      get().revalidate();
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
      get().revalidate();
      sfx.place();
    },

    selectOnly: (nodeId, edgeId) => {
      set((st) => ({
        nodes: st.nodes.map((n) => ({ ...n, selected: nodeId !== undefined ? n.id === nodeId : n.selected })),
        edges: st.edges.map((e) => ({ ...e, selected: edgeId !== undefined ? e.id === edgeId : e.selected })),
      }));
    },

    copySelection: () => {
      const s = get();
      const sel = s.nodes.filter((n) => n.selected);
      if (sel.length === 0) return;
      const ids = new Set(sel.map((n) => n.id));
      const graph = toEditorGraph(sel, s.edges.filter((e) => ids.has(e.source) && ids.has(e.target)));
      clipboard = { nodes: graph.nodes, edges: graph.edges };
      s.notify(`Copied ${sel.length} node${sel.length > 1 ? 's' : ''}.`);
    },

    pasteClipboard: () => {
      if (!clipboard || clipboard.nodes.length === 0) return;
      const s = get();
      const blocked = clipboard.nodes.filter((n) => s.level && !s.level.allowedNodes.includes(n.type));
      if (blocked.length > 0) {
        s.notify(`${blocked[0].type} nodes are not available in this certification.`);
        sfx.error();
        return;
      }
      const blockedTypes = new Set<NodeKind>(['condition']);
      if (s.level && s.level.allowedNodes.length > 0) {
        for (const kind of blockedTypes) if (!s.level.allowedNodes.includes(kind)) blockedTypes.delete(kind);
      }
      const idMap = new Map<string, string>();
      const copies: FNode[] = clipboard.nodes.map((n) => {
        const id = uid('n');
        idMap.set(n.id, id);
        return {
          id,
          type: n.type,
          position: { x: Math.round((n.position.x + 40) / 16) * 16, y: Math.round((n.position.y + 40) / 16) * 16 },
          selected: true,
          data: { ...(JSON.parse(JSON.stringify(n.data)) as EditorNodeData) },
        };
      });
      const edges: FEdge[] = clipboard.edges.map((e) => ({
        id: uid('e'),
        source: idMap.get(e.source) as string,
        target: idMap.get(e.target) as string,
        sourceHandle: e.sourceHandle ?? null,
        targetHandle: e.targetHandle ?? 'in',
        type: 'wire',
        data: e.data ? { ...e.data } : undefined,
      }));
      s.pushHistory();
      set((st) => ({
        nodes: [...st.nodes.map((n) => ({ ...n, selected: false })), ...copies],
        edges: [...st.edges.map((e) => ({ ...e, selected: false })), ...edges],
        playback: INACTIVE_PLAYBACK,
        session: null,
      }));
      get().revalidate();
      sfx.place();
    },

    toggleLockSelected: () => {
      const s = get();
      const sel = s.nodes.filter((n) => n.selected);
      if (sel.length === 0) return;
      s.pushHistory();
      const allLocked = sel.every((n) => n.data.locked);
      set((st) => ({
        nodes: st.nodes.map((n) =>
          n.selected ? { ...n, data: { ...n.data, locked: !allLocked }, draggable: allLocked } : n,
        ),
      }));
      s.notify(allLocked ? 'Position unlocked.' : 'Position locked.');
    },

    connectSelected: () => {
      const s = get();
      const sel = s.nodes.filter((n) => n.selected);
      if (sel.length !== 2) {
        s.notify('Select exactly two nodes to connect them.');
        return;
      }
      // Deterministic order: Start/State → downstream; otherwise by x position.
      const [a, b] = sel;
      let source = a;
      let target = b;
      if (a.type === 'end' || b.type === 'start') {
        source = b;
        target = a;
      } else if (a.type !== 'start' && b.type !== 'end' && b.position.x < a.position.x) {
        source = b;
        target = a;
      }
      const handle = source.type === 'condition' ? 'true' : 'out';
      s.connect({ source: source.id, target: target.id, sourceHandle: handle, targetHandle: 'in' });
    },

    alignSelected: (mode) => {
      const s = get();
      const sel = s.nodes.filter((n) => n.selected);
      if (sel.length < 2) return;
      s.pushHistory();
      const xs = sel.map((n) => n.position.x);
      const ys = sel.map((n) => n.position.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const avgX = xs.reduce((a, b) => a + b, 0) / xs.length;
      const avgY = ys.reduce((a, b) => a + b, 0) / ys.length;
      const next = new Map<string, { x: number; y: number }>();
      if (mode === 'left') sel.forEach((n) => next.set(n.id, { x: minX, y: n.position.y }));
      if (mode === 'right') sel.forEach((n) => next.set(n.id, { x: maxX, y: n.position.y }));
      if (mode === 'top') sel.forEach((n) => next.set(n.id, { x: n.position.x, y: minY }));
      if (mode === 'bottom') sel.forEach((n) => next.set(n.id, { x: n.position.x, y: maxY }));
      if (mode === 'hcenter') sel.forEach((n) => next.set(n.id, { x: avgX, y: n.position.y }));
      if (mode === 'vcenter') sel.forEach((n) => next.set(n.id, { x: n.position.x, y: avgY }));
      if (mode === 'distribute-h' || mode === 'distribute-v') {
        const horizontal = mode === 'distribute-h';
        const sorted = [...sel].sort((a, b) =>
          horizontal ? a.position.x - b.position.x : a.position.y - b.position.y,
        );
        const first = sorted[0].position[horizontal ? 'x' : 'y'];
        const last = sorted[sorted.length - 1].position[horizontal ? 'x' : 'y'];
        const step = (last - first) / (sorted.length - 1);
        sorted.forEach((n, i) => {
          const v = Math.round((first + step * i) / 16) * 16;
          next.set(n.id, horizontal ? { x: v, y: n.position.y } : { x: n.position.x, y: v });
        });
      }
      set((st) => ({
        nodes: st.nodes.map((n) => {
          const p = next.get(n.id);
          return p ? { ...n, position: { x: Math.round(p.x / 16) * 16, y: Math.round(p.y / 16) * 16 } } : n;
        }),
      }));
    },

    autoLayout: () => {
      const s = get();
      if (s.nodes.length === 0) return;
      s.pushHistory();
      // Layered layout: BFS from Start (or first node), unvisited nodes in a final column.
      const out = new Map<string, string[]>();
      for (const e of s.edges) {
        const list = out.get(e.source) ?? [];
        list.push(e.target);
        out.set(e.source, list);
      }
      const root = s.nodes.find((n) => n.type === 'start') ?? s.nodes[0];
      const layer = new Map<string, number>();
      const queue: string[] = [root.id];
      layer.set(root.id, 0);
      while (queue.length > 0) {
        const cur = queue.shift() as string;
        const d = layer.get(cur) as number;
        for (const nextId of out.get(cur) ?? []) {
          if (!layer.has(nextId)) {
            layer.set(nextId, d + 1);
            queue.push(nextId);
          }
        }
      }
      const maxLayer = Math.max(-1, ...[...layer.values()]);
      for (const n of s.nodes) {
        if (!layer.has(n.id)) layer.set(n.id, maxLayer + 1);
      }
      const byLayer = new Map<number, string[]>();
      for (const n of s.nodes) {
        const l = layer.get(n.id) as number;
        const list = byLayer.get(l) ?? [];
        list.push(n.id);
        byLayer.set(l, list);
      }
      const pos = new Map<string, { x: number; y: number }>();
      for (const [l, ids] of byLayer) {
        ids.forEach((id, i) => {
          pos.set(id, { x: 80 + l * 260, y: 160 + i * 140 });
        });
      }
      set((st) => ({
        nodes: st.nodes.map((n) => {
          const p = pos.get(n.id) as { x: number; y: number };
          return { ...n, position: p };
        }),
      }));
      s.notify('Graph laid out automatically.');
    },

    importGraph: (graph) => {
      const s = get();
      if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
        s.notify('That file is not a valid FSM graph.');
        sfx.error();
        return false;
      }
      if (s.level) {
        const bad = graph.nodes.find((n) => !s.level!.allowedNodes.includes(n.type));
        if (bad) {
          s.notify(`${bad.type} nodes are not available in this certification.`);
          sfx.error();
          return false;
        }
        const unknownOut = graph.nodes.flatMap((n) => [
          ...(n.data.entryActions ?? []),
          ...(n.data.exitActions ?? []),
          ...(n.data.action ? [n.data.action] : []),
        ]).filter((a) => a.kind === 'setOutput' && !s.catalogs.outputs.some((o) => o.name === a.output));
        if (unknownOut.length > 0) {
          s.notify('Imported graph references outputs this level does not provide.');
          sfx.error();
          return false;
        }
      }
      s.pushHistory();
      const { nodes, edges } = fromEditorGraph(cloneGraph(graph));
      set({
        nodes,
        edges,
        playback: INACTIVE_PLAYBACK,
        session: null,
        sessionGraphKey: null,
      });
      get().compileNow();
      s.notify(`Imported ${nodes.length} node${nodes.length === 1 ? '' : 's'}.`);
      return true;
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
      get().revalidate();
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
      get().revalidate();
      sfx.select();
    },

    /* ---------------- xyflow appliers ---------------- */

    onNodesChange: (changes) => {
      set((st) => ({ nodes: applyNodeChanges(changes, st.nodes) as FNode[] }));
      if (changes.some((c) => c.type === 'remove' || c.type === 'add' || c.type === 'replace')) {
        get().revalidate();
      }
    },

    onEdgesChange: (changes) => {
      set((st) => ({ edges: applyEdgeChanges(changes, st.edges) as FEdge[] }));
      if (changes.some((c) => c.type === 'remove' || c.type === 'add' || c.type === 'replace')) {
        get().revalidate();
      }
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
      const graph = snapshot();
      const { machine, issues } = compileGraph(graph, s.catalogs);
      const byNode: Record<string, CompileIssue[]> = {};
      for (const issue of issues) {
        if (issue.nodeId) {
          (byNode[issue.nodeId] ??= []).push(issue);
        }
      }
      set({
        issues,
        issuesByNode: byNode,
        compiled: machine,
        compiledFingerprint: graphFingerprint(graph),
      });
      return machine;
    },

    revalidate: () => {
      const s = get();
      const graph = snapshot();
      if (graphFingerprint(graph) === s.compiledFingerprint) return;
      s.compileNow();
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
      const request = {
        graph: snapshot(),
        catalogs: s.catalogs,
        scenarios: level.scenarios,
        nodeCount: s.nodes.length,
        parNodes: level.parNodes,
        passScore: level.passScore,
        hintLevel: getCheatFlags().unlimited ? 0 : s.hintLevel,
        weights: level.weights,
        challenges: s.challenges,
      };
      set({ submitting: true });
      verifyGraphAsync(request, (outcome) => {
        if (outcome.kind !== 'result') {
          set({ submitting: false });
          const firstError = outcome.issues.find((i) => i.severity === 'error');
          get().notify(firstError ? `Cannot submit: ${firstError.message}` : 'Cannot submit this design yet.');
          sfx.error();
          return;
        }
        const result = outcome.result;
        set({ lastResult: result, resultsOpen: true, submitting: false });
        void saveCheckpoint({
          levelId: level.id,
          score: result.score,
          medal: result.medal,
          passed: result.passed,
          at: Date.now(),
          scenarioCount: level.scenarios.length,
        });
        if (result.passed) {
          recordResult(level.id, result.score, result.medal, true, s.hintLevel);
          clearFailureRecord(level.id);
          set({ hasStoredFailure: false });
          sfx.success();
        } else {
          const failed = result.scenarioResults.find((sc) => !sc.passed);
          const sc = failed ? level.scenarios.find((x) => x.name === failed.name) : undefined;
          if (sc) {
            saveFailureRecord({
              levelId: level.id,
              scenarioName: sc.name,
              events: sc.events.map((e) => ({ at: e.at, event: e.event, payload: e.payload as Record<string, unknown> | undefined })),
              failedAt: Date.now(),
            });
            set({ hasStoredFailure: true });
          }
          sfx.error();
        }
      });
    },

    replayLastFailure: () => {
      const s = get();
      if (!s.level) return;
      const rec = loadFailureRecord(s.level.id);
      if (!rec) {
        s.notify('No stored failure to replay.');
        return;
      }
      const machine = s.compileNow();
      if (!machine) {
        const firstError = s.issues.find((i) => i.severity === 'error');
        s.notify(firstError ? `Cannot replay: ${firstError.message}` : 'Cannot replay this design yet.');
        sfx.error();
        return;
      }
      const run = runScenario(machine, rec.events as { at: number; event: string; payload?: Record<string, Scalar> }[]);
      const trace = run.trace;
      set({
        playback: {
          ...INACTIVE_PLAYBACK,
          active: true,
          mode: 'scenario',
          scenarioName: `${rec.scenarioName} (replay)`,
          trace,
          index: Math.max(0, trace.length - 1),
          ...deriveFrame(trace, Math.max(0, trace.length - 1)),
        },
        resultsOpen: false,
      });
    },

    setResultsOpen: (open) => set({ resultsOpen: open }),

    setInspectionOpen: (open) => set({ inspectionOpen: open }),

    setSandboxCatalogs: (c) => {
      if (!get().sandbox) return;
      saveSandboxCatalogs(c);
      set({ catalogs: c as unknown as Catalogs });
      get().compileNow();
    },

    resetSandboxCatalogs: () => {
      if (!get().sandbox) return;
      clearSandboxCatalogs();
      set({ catalogs: SANDBOX_CATALOGS });
      get().compileNow();
    },

    toggleChallenge: (id) => {
      const cur = get().challenges;
      set({ challenges: cur.includes(id) ? cur.filter((c) => c !== id) : [...cur, id] });
    },

    showHint: () => {
      const s = get();
      if (!s.level) return;
      const next = Math.min(3, s.hintLevel + 1);
      set({ hintLevel: next });
      const usage = loadHintUsage();
      usage[String(s.level.id)] = next;
      saveHintUsage(usage);
    },

    revealSolution: async () => {
      const s = get();
      if (!s.level) {
        s.notify('Solutions only exist for campaign levels.');
        return false;
      }
      if (!consumeCheat('buildSolution')) {
        s.notify('Cheat limit reached — enable unlimited cheats in the cheat menu.');
        sfx.error();
        return false;
      }
      const graph = await loadReferenceSolution(s.level.id);
      if (!graph) {
        s.notify(`No reference solution is bundled for level ${s.level.id}.`);
        sfx.error();
        return false;
      }
      // Imported through the normal path so validation, undo history and compile
      // all behave exactly like a manual import.
      const ok = s.importGraph(graph);
      if (ok) {
        get().autoLayout();
        s.notify(`Cheat: built the reference solution for level ${s.level.id}.`);
      }
      return ok;
    },

    cheatPassLevel: () => {
      const s = get();
      const level = s.level;
      if (!level) {
        s.notify('Open a campaign level first.');
        return;
      }
      if (!consumeCheat('passLevel')) {
        s.notify('Cheat limit reached — enable unlimited cheats in the cheat menu.');
        sfx.error();
        return;
      }
      recordResult(level.id, 1000, 'Master Engineer', true, 0);
      clearFailureRecord(level.id);
      set({ hasStoredFailure: false });
      s.notify(`Cheat: level ${level.id} marked passed with 1000 points.`);
      sfx.success();
    },

    cheatUnlockAll: () => {
      const s = get();
      if (!consumeCheat('unlockAll')) {
        s.notify('Cheat limit reached — enable unlimited cheats in the cheat menu.');
        sfx.error();
        return;
      }
      const progress = loadProgress();
      for (let id = 1; id <= 100; id += 1) {
        const prev = progress.levels[id];
        if (prev?.passed) continue;
        recordResult(id, Math.max(prev?.bestScore ?? 0, 700), prev?.medal ?? 'Competent', true, prev?.hintsUsed ?? 0);
      }
      s.notify('Cheat: all 100 levels unlocked.');
      sfx.success();
    },

    cheatRevealHints: () => {
      const s = get();
      if (!s.level) {
        s.notify('Open a campaign level first.');
        return;
      }
      if (!consumeCheat('revealHints')) {
        s.notify('Cheat limit reached — enable unlimited cheats in the cheat menu.');
        sfx.error();
        return;
      }
      set({ hintLevel: 3 });
      const usage = loadHintUsage();
      usage[String(s.level.id)] = 3;
      saveHintUsage(usage);
      s.notify('Cheat: all three hints revealed.');
    },

    cheatResetProgress: () => {
      const s = get();
      if (!consumeCheat('resetProgress')) {
        s.notify('Cheat limit reached — enable unlimited cheats in the cheat menu.');
        sfx.error();
        return;
      }
      resetProgress();
      s.notify('Cheat: campaign progress cleared.');
      sfx.error();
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
