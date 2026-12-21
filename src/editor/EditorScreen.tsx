/**
 * Engineering workstation screen (spec §7): palette + canvas + inspector,
 * with pan/zoom/minimap, drag-and-drop node placement, keyboard editing
 * support, autosave, simulation dock and results modal.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEditorStore } from './store';
import { nodeTypes } from './nodes';
import { edgeTypes } from './wire';
import { Palette, SandboxInjectPanel } from './palette';
import { Inspector } from './inspector';
import { TopBar } from './topbar';
import { PlaybackDock } from './playback';
import { ResultsModal } from './results';
import { InspectionModal } from './inspection';
import { IconPanelLeft, IconPanelRight, NODE_META } from '../components/icons';
import { NodeSearch, QuickAdd } from './search';
import { GroupFrames, AlignmentGuides, snapWithGuides } from './groupFrames';
import { refreshRoutes } from './wireRouting';

interface EditorScreenProps {
  levelId: number | null; // null = sandbox
  onExit: () => void;
  onOpenLevel: (levelId: number) => void;
  onExitToCampaign: () => void;
  onProgressChanged: () => void;
}

export function EditorScreen(props: EditorScreenProps) {
  return (
    <ReactFlowProvider>
      <EditorInner key={props.levelId ?? 'sandbox'} {...props} />
    </ReactFlowProvider>
  );
}

function snap(v: number): number {
  return Math.round(v / 16) * 16;
}

/** Deterministic ambient particles for the canvas (spec §5.2). */
const PARTICLES = Array.from({ length: 14 }, (_, i) => ({
  x: ((i * 37) % 92) + 3,
  y: ((i * 53 + 11) % 88) + 4,
  dur: 9 + ((i * 7) % 9),
  delay: (i * 1.7) % 8,
}));

function EditorInner({ levelId, onExit, onOpenLevel, onExitToCampaign, onProgressChanged }: EditorScreenProps) {
  const nodes = useEditorStore((s) => s.nodes);
  const edges = useEditorStore((s) => s.edges);
  const onNodesChange = useEditorStore((s) => s.onNodesChange);
  const onEdgesChange = useEditorStore((s) => s.onEdgesChange);
  const connect = useEditorStore((s) => s.connect);
  const addNode = useEditorStore((s) => s.addNode);
  const onNodeDragStart = useEditorStore((s) => s.onNodeDragStart);
  const onNodeDragStop = useEditorStore((s) => s.onNodeDragStop);
  const removeSelection = useEditorStore((s) => s.removeSelection);
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const copySelection = useEditorStore((s) => s.copySelection);
  const selectOnly = useEditorStore((s) => s.selectOnly);
  const pasteClipboard = useEditorStore((s) => s.pasteClipboard);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const toggleLockSelected = useEditorStore((s) => s.toggleLockSelected);
  const autoLayout = useEditorStore((s) => s.autoLayout);
  const toggleGroupSelected = useEditorStore((s) => s.toggleGroupSelected);
  const addBookmark = useEditorStore((s) => s.addBookmark);
  const loadLevel = useEditorStore((s) => s.loadLevel);
  const notice = useEditorStore((s) => s.notice);
  const sandbox = useEditorStore((s) => s.sandbox);
  const setResultsOpen = useEditorStore((s) => s.setResultsOpen);

  const { screenToFlowPosition, fitView, getViewport } = useReactFlow();
  const [gridVariant, setGridVariant] = useState<'lines' | 'dots'>('lines');
  const [spacePan, setSpacePan] = useState(false);
  const readyRef = useRef(false);
  const [menu, setMenu] = useState<{ x: number; y: number; kind: 'canvas' | 'node' | 'edge' } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState<{ x: number; y: number; flowX: number; flowY: number } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  /* Mobile drawers: below 900px the palette/inspector become overlay panels. */
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const toggleLeft = useCallback(() => {
    setLeftOpen((v) => !v);
    setRightOpen(false);
  }, []);
  const toggleRight = useCallback(() => {
    setRightOpen((v) => !v);
    setLeftOpen(false);
  }, []);
  const closePanels = useCallback(() => {
    setLeftOpen(false);
    setRightOpen(false);
  }, []);

  /* On narrow screens, selecting something reveals its inspector. */
  const selectedId = useEditorStore((s) => {
    const n = s.nodes.find((x) => x.selected);
    const e = s.edges.find((x) => x.selected);
    return n?.id ?? e?.id ?? null;
  });
  useEffect(() => {
    if (selectedId && window.innerWidth <= 900) {
      setRightOpen(true);
      setLeftOpen(false);
    }
  }, [selectedId]);

  /* load level graph on mount */
  useEffect(() => {
    loadLevel(levelId);
    readyRef.current = true;
    const t = setTimeout(() => fitView({ padding: 0.15 }), 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelId]);

  /* orthogonal A* wire routing (§7.4) — recompute when node boxes or wires change */
  useEffect(() => {
    const id = window.requestAnimationFrame(() => refreshRoutes(nodes, edges));
    return () => window.cancelAnimationFrame(id);
  }, [nodes, edges]);

  /* autosave (debounced) — reads fresh state at fire time */
  useEffect(() => {
    if (!readyRef.current) return;
    const t = setTimeout(() => useEditorStore.getState().saveCurrent(), 600);
    return () => clearTimeout(t);
  }, [nodes, edges]);

  /* save on unmount */
  useEffect(() => {
    return () => {
      if (readyRef.current) useEditorStore.getState().saveCurrent();
    };
  }, []);

  /* notify parent when a submit records progress */
  const resultsOpen = useEditorStore((s) => s.resultsOpen);
  useEffect(() => {
    if (resultsOpen) onProgressChanged();
  }, [resultsOpen, onProgressChanged]);

  /* keyboard: Delete, undo/redo, duplicate, space-pan */
  useEffect(() => {
    const isEditable = (t: EventTarget | null) => {
      if (!(t instanceof HTMLElement)) return false;
      const tag = t.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isEditable(e.target)) {
        setSpacePan(true);
        e.preventDefault();
        return;
      }
      if (isEditable(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
      } else if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelection();
      } else if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (e.shiftKey) autoLayout();
        else toggleLockSelected();
      } else if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (!e.shiftKey) toggleGroupSelected();
      } else if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        const vp = getViewport();
        addBookmark(`View ${Math.round(vp.x)},${Math.round(vp.y)}`, vp);
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (!mod && e.key.toLowerCase() === 'c' && !e.shiftKey && !e.altKey) {
        // keyboard connect for a two-node selection (§5.6)
        const sel = useEditorStore.getState().nodes.filter((n) => n.selected);
        if (sel.length === 2) {
          e.preventDefault();
          useEditorStore.getState().connectSelected();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeSelection();
      } else if (e.key === 'Escape') {
        setMenu(null);
        setQuickAdd(null);
        setSearchOpen(false);
        closePanels();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePan(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [undo, redo, duplicateSelected, copySelection, pasteClipboard, toggleLockSelected, autoLayout, removeSelection, closePanels]);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const kind = e.dataTransfer.getData('application/fsm-node-kind');
      if (!kind) return;
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode(kind as never, { x: snap(pos.x) - 60, y: snap(pos.y) - 30 });
      setLeftOpen(false);
    },
    [addNode, screenToFlowPosition],
  );

  const onPaneClick = useCallback(
    (e: React.MouseEvent) => {
      setMenu(null);
      setQuickAdd(null);
      if (e.detail !== 2) return; // double-click: quick-add menu at the cursor (§7.7)
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      setQuickAdd({ x: e.clientX, y: e.clientY, flowX: pos.x, flowY: pos.y });
    },
    [screenToFlowPosition],
  );

  const handleConnect = useCallback((conn: Connection) => connect(conn), [connect]);

  /* §7.3 typed ports: block invalid drops and explain why (once per new reason) */
  const lastRejectRef = useRef<string | null>(null);
  const isValidConnection = useCallback((conn: Connection | Edge) => {
    const issue = useEditorStore.getState().connectionIssue(conn as Connection);
    if (issue) {
      if (lastRejectRef.current !== issue) {
        lastRejectRef.current = issue;
        useEditorStore.getState().notify(issue);
      }
      return false;
    }
    return true;
  }, []);

  return (
    <div className="editor-layout">
      <TopBar
        onExit={onExit}
        gridVariant={gridVariant}
        onToggleGrid={() => setGridVariant((g) => (g === 'lines' ? 'dots' : 'lines'))}
      />
      <div className="editor-main">
        <Palette className={leftOpen ? 'open' : ''} onPlaced={() => setLeftOpen(false)} />
        <div className="canvas-wrap">
          {(leftOpen || rightOpen) && (
            <button type="button" className="panel-backdrop" onClick={closePanels} aria-label="Close panel" />
          )}
          <button
            type="button"
            className="panel-toggle left"
            onClick={toggleLeft}
            aria-label="Toggle node palette"
            title="Node palette"
          >
            <IconPanelLeft size={19} />
          </button>
          <button
            type="button"
            className="panel-toggle right"
            onClick={toggleRight}
            aria-label="Toggle inspector panel"
            title="Inspector"
          >
            <IconPanelRight size={19} />
          </button>
          <div className="canvas-particles" aria-hidden="true">
            {PARTICLES.map((p, i) => (
              <span
                key={i}
                style={{
                  left: `${p.x}%`,
                  top: `${p.y}%`,
                  animationDuration: `${p.dur}s`,
                  animationDelay: `${p.delay}s`,
                }}
              />
            ))}
          </div>
          <div className="canvas-vignette" aria-hidden="true" />
          <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
            <defs>
              {(
                [
                  ['fsm-arrow', '#7b8894'],
                  ['fsm-arrow-false', '#b0574a'],
                  ['fsm-arrow-active', '#0d9488'],
                  ['fsm-arrow-selected', '#334155'],
                ] as const
              ).map(([id, fill]) => (
                <marker
                  key={id}
                  id={id}
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill={fill} />
                </marker>
              ))}
            </defs>
          </svg>
          <ReactFlow
            nodes={nodes.map((n) => (n.data.locked ? { ...n, draggable: false } : n))}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={handleConnect}
            isValidConnection={isValidConnection}
            onDrop={onDrop}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }}
            onPaneClick={onPaneClick}
            onPaneContextMenu={(e) => {
              e.preventDefault();
              setMenu({ x: e.clientX, y: e.clientY, kind: 'canvas' });
            }}
            onNodeContextMenu={(e, node) => {
              e.preventDefault();
              selectOnly(node.id);
              setMenu({ x: e.clientX, y: e.clientY, kind: 'node' });
            }}
            onEdgeContextMenu={(e, edge) => {
              e.preventDefault();
              selectOnly(undefined, edge.id);
              setMenu({ x: e.clientX, y: e.clientY, kind: 'edge' });
            }}
            onNodeDragStart={(_e, node) => {
              onNodeDragStart();
              setDraggingId(node.id);
            }}
            onNodeDragStop={(e, node) => {
              const st = useEditorStore.getState();
              // Snap to alignment guides when close (Alt disables) (§7.1)
              if (!e.altKey) {
                const snapped = snapWithGuides(st.nodes, node.id, node.position);
                if (snapped.x !== node.position.x || snapped.y !== node.position.y) {
                  useEditorStore.setState({
                    nodes: st.nodes.map((n) => (n.id === node.id ? { ...n, position: snapped } : n)),
                  });
                }
              }
              setDraggingId(null);
              onNodeDragStop();
            }}
            onNodeDoubleClick={(_e, node) => {
              /* §7.6 double-click node → open properties */
              selectOnly(node.id);
              setRightOpen(true);
              setLeftOpen(false);
              window.requestAnimationFrame(() => {
                const input = document.querySelector<HTMLInputElement>('.inspector input, .inspector textarea, .inspector select');
                input?.focus();
              });
            }}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            snapToGrid
            snapGrid={[16, 16]}
            onlyRenderVisibleElements
            panOnDrag={spacePan ? [0, 1, 2] : [2]}
            selectionOnDrag={!spacePan}
            deleteKeyCode={null}
            connectionRadius={36}
            connectionLineStyle={{ stroke: '#0d9488', strokeWidth: 2, strokeDasharray: '6 4' }}
            minZoom={0.2}
            maxZoom={2.5}
            zoomOnDoubleClick={false}
            colorMode="light"
          >
            <GroupFrames />
            <AlignmentGuides nodeId={draggingId} />
            <Background
              variant={gridVariant === 'lines' ? BackgroundVariant.Lines : BackgroundVariant.Dots}
              gap={24}
              size={gridVariant === 'dots' ? 1.6 : 1}
              color={gridVariant === 'dots' ? '#d5d1c5' : '#e2ded2'}
            />
            <MiniMap
              pannable
              zoomable
              nodeColor={(n) => NODE_META[(n.type ?? 'state') as keyof typeof NODE_META]?.color ?? '#2dd4bf'}
              nodeStrokeWidth={2}
              className="fsm-minimap"
              maskColor="rgba(244,243,239,0.72)"
              bgColor="#252B32"
            />
          </ReactFlow>

          <SandboxInjectPanel />
          <PlaybackDock />
          {quickAdd && (
            <QuickAdd
              x={quickAdd.x}
              y={quickAdd.y}
              flow={{ x: quickAdd.flowX, y: quickAdd.flowY }}
              onClose={() => setQuickAdd(null)}
            />
          )}
          {searchOpen && <NodeSearch onClose={() => setSearchOpen(false)} />}
          <BookmarkBar />
          {notice && <div className="editor-notice">{notice}</div>}
          {menu && (
            <ContextMenu
              x={menu.x}
              y={menu.y}
              kind={menu.kind}
              onClose={() => setMenu(null)}
            />
          )}
        </div>
        <Inspector className={rightOpen ? 'open' : ''} />
      </div>
      <StatusBar sandbox={sandbox} />
      <ResultsModal
        onNextLevel={(id) => {
          setResultsOpen(false);
          onOpenLevel(id);
        }}
        onExitToCampaign={() => {
          setResultsOpen(false);
          onExitToCampaign();
        }}
      />
      <InspectionModalGate />
    </div>
  );
}

function InspectionModalGate() {
  const open = useEditorStore((s) => s.inspectionOpen);
  const setInspectionOpen = useEditorStore((s) => s.setInspectionOpen);
  if (!open) return null;
  return <InspectionModal onClose={() => setInspectionOpen(false)} />;
}

function BookmarkBar() {
  const bookmarks = useEditorStore((s) => s.bookmarks);
  const removeBookmark = useEditorStore((s) => s.removeBookmark);
  const { setViewport } = useReactFlow();
  if (bookmarks.length === 0) return null;
  return (
    <div className="bookmark-bar" role="navigation" aria-label="Viewport bookmarks">
      {bookmarks.map((b) => (
        <span key={b.id} className="bookmark-chip">
          <button
            type="button"
            className="bookmark-go"
            onClick={() => setViewport({ x: b.x, y: b.y, zoom: b.zoom }, { duration: 260 })}
            title={`Jump to "${b.name}"`}
          >
            {b.name}
          </button>
          <button
            type="button"
            className="bookmark-remove"
            onClick={() => removeBookmark(b.id)}
            aria-label={`Remove bookmark ${b.name}`}
            title="Remove bookmark"
          >
            ×
          </button>
        </span>
      ))}
    </div>
  );
}

function StatusBar({ sandbox }: { sandbox: boolean }) {
  const issues = useEditorStore((s) => s.issues);
  const playback = useEditorStore((s) => s.playback);
  const viewport = useViewport();
  const selectedName = useEditorStore((s) => {
    const n = s.nodes.find((x) => x.selected);
    const e = s.edges.find((x) => x.selected);
    return n ? `${n.data.name} (${n.type})` : e ? 'Wire' : null;
  });

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;

  let status: React.ReactNode;
  if (playback.active) {
    status = (
      <>
        <span className="status-dot running" />
        {playback.playing ? 'Simulating…' : 'Simulation paused'}
        {playback.mode === 'scenario' && playback.scenarioName ? ` — ${playback.scenarioName}` : ''}
      </>
    );
  } else if (errors > 0) {
    status = (
      <>
        <span className="status-dot error" />
        {errors} blocking issue{errors > 1 ? 's' : ''} — see Diagnostics
      </>
    );
  } else if (warnings > 0) {
    status = (
      <>
        <span className="status-dot warning" />
        {warnings} warning{warnings > 1 ? 's' : ''} — design still runs
      </>
    );
  } else {
    status = (
      <>
        <span className="status-dot ready" />
        {sandbox ? 'Sandbox ready' : 'Simulation ready'}
      </>
    );
  }

  return (
    <footer className="statusbar">
      <span className="statusbar-item">{status}</span>
      {selectedName && <span className="statusbar-item muted">Selected: {selectedName}</span>}
      <span className="statusbar-spacer" />
      <span className="statusbar-item muted">Grid 16 × 16</span>
      <span className="statusbar-item muted">Zoom {Math.round(viewport.zoom * 100)}%</span>
    </footer>
  );
}


function ContextMenu({ x, y, kind, onClose }: { x: number; y: number; kind: 'canvas' | 'node' | 'edge'; onClose: () => void }) {
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const copySelection = useEditorStore((s) => s.copySelection);
  const pasteClipboard = useEditorStore((s) => s.pasteClipboard);
  const removeSelection = useEditorStore((s) => s.removeSelection);
  const toggleLockSelected = useEditorStore((s) => s.toggleLockSelected);
  const alignSelected = useEditorStore((s) => s.alignSelected);
  const autoLayout = useEditorStore((s) => s.autoLayout);
  const connectSelected = useEditorStore((s) => s.connectSelected);
  const toggleGroupSelected = useEditorStore((s) => s.toggleGroupSelected);
  const addBookmark = useEditorStore((s) => s.addBookmark);
  const viewport = useViewport();
  const zoomIn = useReactFlow().zoomIn;
  const zoomOut = useReactFlow().zoomOut;
  const fitView = useReactFlow().fitView;
  const selectedCount = useEditorStore((s) => s.nodes.filter((n) => n.selected).length);
  const locked = useEditorStore((s) => {
    const sel = s.nodes.filter((n) => n.selected);
    return sel.length > 0 && sel.every((n) => n.data.locked);
  });

  const run = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
    onClose();
  };

  const items: { label: string; hint?: string; onSelect: (e: React.MouseEvent) => void; disabled?: boolean }[] = [];
  if (kind === 'node') {
    items.push(
      { label: 'Copy', hint: 'Ctrl+C', onSelect: run(copySelection) },
      { label: 'Duplicate', hint: 'Ctrl+D', onSelect: run(duplicateSelected) },
      { label: 'Paste', hint: 'Ctrl+V', onSelect: run(pasteClipboard) },
      { label: locked ? 'Unlock position' : 'Lock position', hint: 'Ctrl+L', onSelect: run(toggleLockSelected) },
    );
    if (selectedCount === 2) {
      items.push({ label: 'Connect selected', hint: 'C', onSelect: run(connectSelected) });
    }
    if (selectedCount > 1) {
      items.push(
        { label: 'Group / ungroup', hint: 'Ctrl+G', onSelect: run(toggleGroupSelected) },
        { label: 'Align left', onSelect: run(() => alignSelected('left')) },
        { label: 'Align right', onSelect: run(() => alignSelected('right')) },
        { label: 'Align top', onSelect: run(() => alignSelected('top')) },
        { label: 'Align bottom', onSelect: run(() => alignSelected('bottom')) },
        { label: 'Distribute horizontally', onSelect: run(() => alignSelected('distribute-h')) },
        { label: 'Distribute vertically', onSelect: run(() => alignSelected('distribute-v')) },
      );
    }
    items.push({ label: 'Delete', hint: 'Del', onSelect: run(removeSelection) });
  } else if (kind === 'edge') {
    items.push({ label: 'Delete wire', hint: 'Del', onSelect: run(removeSelection) });
  } else {
    items.push(
      { label: 'Paste', hint: 'Ctrl+V', onSelect: run(pasteClipboard) },
      { label: 'Auto-layout', hint: 'Ctrl+Shift+L', onSelect: run(autoLayout) },
      { label: 'Bookmark this view', hint: 'Ctrl+B', onSelect: run(() => addBookmark(`View ${Date.now().toString(36).slice(-3)}`, viewport)) },
      { label: 'Zoom in', onSelect: run(() => { void zoomIn(); }) },
      { label: 'Zoom out', onSelect: run(() => { void zoomOut(); }) },
      { label: 'Fit view', onSelect: run(() => { void fitView({ padding: 0.15 }); }) },
    );
  }

  return (
    <div
      className="context-menu"
      style={{ left: x, top: y }}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className="context-menu-item"
          disabled={item.disabled}
          onClick={item.onSelect}
        >
          <span>{item.label}</span>
          {item.hint && <kbd>{item.hint}</kbd>}
        </button>
      ))}
    </div>
  );
}
