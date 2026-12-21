/**
 * Editor top bar (mockups): brand + level title, undo/redo, zoom controls,
 * compile status, hints, Simulate / Submit, sound toggle.
 */

import { useState } from 'react';
import { useReactFlow, useViewport } from '@xyflow/react';
import { useEditorStore } from './store';
import { useSettings } from '../app/settings';
import {
  IconBack,
  IconBulb,
  IconCheck,
  IconFit,
  IconGridDots,
  IconGridLines,
  IconMinus,
  IconPlay,
  IconPlus,
  IconRedo,
  IconSend,
  IconUndo,
  IconVolume,
  IconVolumeOff,
  IconX,
  IconAlert,
  IconTarget,
} from '../components/icons';
import { LogoMark } from '../components/icons';
import { IconCopy, IconRestart, IconSend as IconImport } from '../components/icons';
import { toEditorGraph } from './store';
import { downloadGraphFile, parseGraphFile, pickGraphFile } from '../persistence/graphFile';

interface TopBarProps {
  onExit: () => void;
  gridVariant: 'lines' | 'dots';
  onToggleGrid: () => void;
}

export function TopBar({ onExit, gridVariant, onToggleGrid }: TopBarProps) {
  const level = useEditorStore((s) => s.level);
  const sandbox = useEditorStore((s) => s.sandbox);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const issues = useEditorStore((s) => s.issues);
  const hintLevel = useEditorStore((s) => s.hintLevel);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const simulateScenario = useEditorStore((s) => s.simulateScenario);
  const submitLevel = useEditorStore((s) => s.submitLevel);
  const showHint = useEditorStore((s) => s.showHint);
  const setInspectionOpen = useEditorStore((s) => s.setInspectionOpen);
  const playbackScenario = useEditorStore((s) => s.playback.scenarioName);
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const viewport = useViewport();
  const { sound, toggleSound } = useSettings();
  const [hintOpen, setHintOpen] = useState(false);
  const hasStoredFailure = useEditorStore((s) => s.hasStoredFailure);
  const replayLastFailure = useEditorStore((s) => s.replayLastFailure);
  const submitting = useEditorStore((s) => s.submitting);
  const resetDesign = useEditorStore((s) => s.resetDesign);

  const exportDesign = () => {
    const st = useEditorStore.getState();
    const graph = toEditorGraph(st.nodes, st.edges);
    const name = st.level ? `fsm-level-${String(st.level.id).padStart(3, '0')}` : 'fsm-sandbox';
    downloadGraphFile(graph, name);
    st.notify('Design exported as JSON.');
  };

  const confirmReset = () => {
    if (window.confirm('Reset this design back to the starter graph?')) {
      resetDesign();
    }
  };

  const importDesign = async () => {
    const text = await pickGraphFile();
    if (text === null) return;
    const st = useEditorStore.getState();
    const { graph, error } = parseGraphFile(text);
    if (error || !graph) {
      st.notify(error ?? 'Could not read that file.');
      return;
    }
    st.importGraph(graph);
  };

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;

  const title = sandbox
    ? 'Sandbox Laboratory'
    : level
      ? `Level ${String(level.id).padStart(2, '0')} — ${level.title}`
      : 'FSM Architect';

  return (
    <header className="topbar">
      <button type="button" className="topbar-back icon-btn" onClick={onExit} title="Back">
        <IconBack size={17} />
      </button>
      <div className="topbar-brand">
        <LogoMark size={28} />
        <span className="topbar-brand-name">FSM Architect</span>
      </div>
      <span className="topbar-divider" />
      <div className="topbar-level" title={title}>{title}</div>

      <div className="topbar-center">
        <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          <IconUndo size={16} />
        </button>
        <button type="button" className="icon-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">
          <IconRedo size={16} />
        </button>
        <span className="topbar-divider" />
        <button type="button" className="icon-btn" onClick={() => zoomOut()} title="Zoom out">
          <IconMinus size={16} />
        </button>
        <span className="topbar-zoom mono">{Math.round(viewport.zoom * 100)}%</span>
        <button type="button" className="icon-btn" onClick={() => zoomIn()} title="Zoom in">
          <IconPlus size={16} />
        </button>
        <button type="button" className="icon-btn" onClick={() => fitView({ padding: 0.15 })} title="Fit view">
          <IconFit size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleGrid}
          title={gridVariant === 'lines' ? 'Dot grid' : 'Line grid'}
        >
          {gridVariant === 'lines' ? <IconGridLines size={16} /> : <IconGridDots size={16} />}
        </button>
      </div>

      <div className="topbar-right">
        <span
          className={`compile-pill ${errors ? 'errors' : warnings ? 'warnings' : 'ready'}`}
          title={
            errors
              ? `${errors} blocking issue${errors > 1 ? 's' : ''}`
              : warnings
                ? `${warnings} warning${warnings > 1 ? 's' : ''}`
                : 'Design compiles cleanly'
          }
        >
          {errors ? <IconAlert size={12} /> : <IconCheck size={12} />}
          {errors ? `${errors} error${errors > 1 ? 's' : ''}` : warnings ? `${warnings} warning${warnings > 1 ? 's' : ''}` : 'Ready'}
        </span>

        {level && (
          <div className="hint-wrap">
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setHintOpen((o) => !o)} title="Hints (using hints caps your medal)">
              <IconBulb size={15} />
              Hint{hintLevel > 0 ? ` ${hintLevel}/3` : ''}
            </button>
            {hintOpen && (
              <div className="hint-popover">
                <div className="hint-pop-head">
                  <span>Hint {hintLevel}/3</span>
                  <button type="button" className="icon-btn small" onClick={() => setHintOpen(false)}><IconX size={13} /></button>
                </div>
                {hintLevel === 0 ? (
                  <p>Stuck? A hint describes the behavior to build — never the wiring.</p>
                ) : (
                  <p>{level.hints[hintLevel - 1]}</p>
                )}
                {hintLevel < 3 ? (
                  <button type="button" className="btn btn-ghost btn-small" onClick={showHint}>
                    Reveal hint {hintLevel + 1}
                  </button>
                ) : (
                  <p className="field-hint">That's all three — trust the diagnostics panel.</p>
                )}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => setInspectionOpen(true)}
          title="Inspection mode — coverage, never-fired transitions, variable history, traces"
        >
          <IconTarget size={15} /> Inspect
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={exportDesign}
          title="Export this design as a JSON graph file"
        >
          <IconCopy size={14} /> Export
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => { void importDesign(); }}
          title="Import a JSON graph file"
        >
          <IconImport size={14} /> Import
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={confirmReset}
          title="Reset this design to the starter graph"
        >
          <IconRestart size={14} /> Reset
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={toggleSound}
          title={sound ? 'Mute sounds' : 'Unmute sounds'}
        >
          {sound ? <IconVolume size={16} /> : <IconVolumeOff size={16} />}
        </button>

        {!sandbox && hasStoredFailure && (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={replayLastFailure}
            title="Replay the last failed scenario on the current graph"
          >
            <IconPlay size={13} /> Replay failure
          </button>
        )}
        <button
          type="button"
          className="btn btn-simulate"
          onClick={() => simulateScenario(playbackScenario)}
          title={sandbox ? 'Run the sandbox machine' : 'Simulate a scenario'}
        >
          <IconPlay size={15} /> Simulate
        </button>
        {!sandbox && level && (
          <button type="button" className="btn btn-submit" onClick={submitLevel} disabled={submitting} title="Submit for scored evaluation">
            <IconSend size={15} /> {submitting ? 'Verifying…' : 'Submit'}
          </button>
        )}
      </div>
    </header>
  );
}
