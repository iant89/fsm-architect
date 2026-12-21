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
import { IconPanelLeft, IconPanelRight, NODE_META } from '../components/icons';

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
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const loadLevel = useEditorStore((s) => s.loadLevel);
  const notice = useEditorStore((s) => s.notice);
  const sandbox = useEditorStore((s) => s.sandbox);
  const setResultsOpen = useEditorStore((s) => s.setResultsOpen);

  const { screenToFlowPosition, fitView } = useReactFlow();
  const [gridVariant, setGridVariant] = useState<'lines' | 'dots'>('lines');
  const [spacePan, setSpacePan] = useState(false);
  const readyRef = useRef(false);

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
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeSelection();
      } else if (e.key === 'Escape') {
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
  }, [undo, redo, duplicateSelected, removeSelection, closePanels]);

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
      if (e.detail !== 2) return; // double-click: place a State at the cursor
      const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode('state', { x: snap(pos.x) - 60, y: snap(pos.y) - 30 });
    },
    [addNode, screenToFlowPosition],
  );

  const handleConnect = useCallback((conn: Connection) => connect(conn), [connect]);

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
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={handleConnect}
            onDrop={onDrop}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }}
            onPaneClick={onPaneClick}
            onNodeDragStart={onNodeDragStart}
            onNodeDragStop={onNodeDragStop}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            snapToGrid
            snapGrid={[16, 16]}
            panOnDrag={spacePan ? [0, 1, 2] : [2]}
            selectionOnDrag={!spacePan}
            deleteKeyCode={null}
            connectionRadius={36}
            connectionLineStyle={{ stroke: '#0d9488', strokeWidth: 2, strokeDasharray: '6 4' }}
            minZoom={0.2}
            maxZoom={2.5}
            colorMode="light"
          >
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
          {notice && <div className="editor-notice">{notice}</div>}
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
