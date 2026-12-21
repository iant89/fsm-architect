/**
 * Simulation transport + trace inspector (spec §11).
 * Play/pause, single-step both ways through recorded history, scrubber,
 * speed control, scenario selection, and a clickable trace timeline with
 * live variable/output snapshots.
 */

import { useEffect, useRef } from 'react';
import { useEditorStore } from './store';
import type { TraceEntry } from '../fsm/runtime/runtime';
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconLayers,
  IconPause,
  IconPlay,
  IconRestart,
  IconStepBack,
  IconStepFwd,
  IconTrophy,
  IconX,
  IconZap,
} from '../components/icons';

function EntryIcon({ entry }: { entry: TraceEntry }) {
  switch (entry.type) {
    case 'event':
      return <span className="trace-icon event"><IconZap size={11} /></span>;
    case 'guard':
      return (
        <span className={`trace-icon guard ${entry.message.startsWith('✓') ? 'ok' : 'no'}`}>
          {entry.message.startsWith('✓') ? <IconCheck size={11} /> : <IconX size={11} />}
        </span>
      );
    case 'action':
      return <span className="trace-icon action"><IconZap size={11} /></span>;
    case 'enter':
      return <span className="trace-icon enter"><IconLayers size={11} /></span>;
    case 'exit':
      return <span className="trace-icon exit">→</span>;
    case 'timer':
      return <span className="trace-icon timer"><IconClock size={11} /></span>;
    case 'unhandled':
    case 'fault':
      return <span className="trace-icon fault"><IconAlert size={11} /></span>;
    case 'outcome':
      return <span className="trace-icon outcome"><IconTrophy size={11} /></span>;
    default:
      return <span className="trace-icon note">•</span>;
  }
}

export function TracePanel() {
  const playback = useEditorStore((s) => s.playback);
  const compiled = useEditorStore((s) => s.compiled);
  const catalogs = useEditorStore((s) => s.catalogs);
  const setPlaybackIndex = useEditorStore((s) => s.setPlaybackIndex);
  const listRef = useRef<HTMLDivElement>(null);

  const entry = playback.trace[playback.index];
  const snapshot = entry?.snapshot;

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-seq="${entry?.seq}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [entry?.seq]);

  if (!playback.active || !snapshot) return null;

  const stateName = compiled?.states.get(snapshot.stateId)?.name ?? snapshot.stateId;

  return (
    <div className="trace-panel">
      <div className="inspector-section-head">
        <span>Simulation{playback.scenarioName ? ` — ${playback.scenarioName}` : playback.mode === 'sandbox' ? ' — Sandbox run' : ''}</span>
        <span className="trace-time mono">t={entry.t}</span>
      </div>

      <div className="live-state">
        <span className="live-dot" />
        <span className="live-state-name">{stateName}</span>
        {snapshot.outcome && <span className="live-outcome">{snapshot.outcome}</span>}
      </div>

      {catalogs.outputs.length > 0 && (
        <div className="live-values">
          {catalogs.outputs.map((o) => (
            <div key={o.name} className="live-row">
              <span>{o.label}</span>
              <span className={`out-pill ${snapshot.outputs[o.name] ? 'on' : 'off'}`}>
                {snapshot.outputs[o.name] ? 'ON' : 'OFF'}
              </span>
            </div>
          ))}
        </div>
      )}
      {catalogs.variables.length > 0 && (
        <div className="live-values">
          {catalogs.variables.map((v) => (
            <div key={v.name} className="live-row">
              <span>{v.label}</span>
              <span className="mono live-var">{String(snapshot.vars[v.name] ?? '—')}</span>
            </div>
          ))}
        </div>
      )}

      {playback.guardChecks.length > 0 && (
        <>
          <div className="inspector-section-head"><span>Evaluated guards</span></div>
          <div className="guard-checks">
            {playback.guardChecks.map((g, i) => (
              <div key={i} className={`guard-check ${g.ok ? 'ok' : 'no'}`}>
                <span className="guard-check-icon">{g.ok ? '✓' : '✗'}</span>
                <span className="mono">{g.text}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {snapshot.timers && snapshot.timers.length > 0 && (
        <>
          <div className="inspector-section-head"><span>Timer queue</span></div>
          <div className="live-values">
            {snapshot.timers.map((t) => (
              <div key={t.name} className="live-row">
                <span>{t.name}</span>
                <span className="mono live-var">expires t={t.expiry}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {snapshot.results && snapshot.results.length > 0 && (
        <>
          <div className="inspector-section-head"><span>Recorded results</span></div>
          <div className="live-values">
            {snapshot.results.map((r, i) => (
              <div key={`${r}-${i}`} className="live-row">
                <span className="mono">{r}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="inspector-section-head"><span>Trace</span></div>
      <div className="trace-list" ref={listRef}>
        {playback.trace.map((e) => (
          <button
            key={e.seq}
            type="button"
            data-seq={e.seq}
            className={`trace-row ${e.seq === entry.seq ? 'current' : ''}`}
            onClick={() => setPlaybackIndex(playback.trace.indexOf(e))}
          >
            <span className="trace-t mono">{e.t}</span>
            <EntryIcon entry={e} />
            <span className="trace-msg">{e.message}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function PlaybackDock() {
  const playback = useEditorStore((s) => s.playback);
  const level = useEditorStore((s) => s.level);
  const setPlaybackIndex = useEditorStore((s) => s.setPlaybackIndex);
  const setPlaybackPlaying = useEditorStore((s) => s.setPlaybackPlaying);
  const setPlaybackSpeed = useEditorStore((s) => s.setPlaybackSpeed);
  const stopPlayback = useEditorStore((s) => s.stopPlayback);
  const simulateScenario = useEditorStore((s) => s.simulateScenario);

  const { trace, index, playing, speed } = playback;
  const atEnd = index >= trace.length - 1;
  const entry = trace[index];

  useEffect(() => {
    if (!playing || !playback.active) return;
    if (atEnd) {
      setPlaybackPlaying(false);
      return;
    }
    const timer = setTimeout(() => setPlaybackIndex(index + 1), 620 / speed);
    return () => clearTimeout(timer);
  }, [playing, playback.active, index, speed, atEnd, setPlaybackIndex, setPlaybackPlaying]);

  if (!playback.active) return null;

  const restart = () => {
    setPlaybackIndex(0);
    setPlaybackPlaying(true);
  };

  return (
    <div className="playback-dock">
      {level && playback.mode === 'scenario' && (
        <select
          className="field-select dock-scenario"
          value={playback.scenarioName ?? level.scenarios[0].name}
          onChange={(e) => simulateScenario(e.target.value)}
          aria-label="Scenario"
          title="Test scenario"
        >
          {level.scenarios.map((sc) => (
            <option key={sc.name} value={sc.name}>{sc.name}</option>
          ))}
        </select>
      )}
      {playback.mode === 'sandbox' && <span className="dock-label">Sandbox run</span>}

      <div className="dock-transport">
        <button type="button" className="icon-btn" onClick={restart} title="Restart playback" disabled={trace.length === 0}>
          <IconRestart size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => { setPlaybackPlaying(false); setPlaybackIndex(index - 1); }}
          title="Step back"
          disabled={index <= 0}
        >
          <IconStepBack size={16} />
        </button>
        <button
          type="button"
          className="icon-btn dock-play"
          onClick={() => (atEnd && !playing ? restart() : setPlaybackPlaying(!playing))}
          title={playing ? 'Pause' : 'Play'}
        >
          {playing ? <IconPause size={17} /> : <IconPlay size={17} />}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => { setPlaybackPlaying(false); setPlaybackIndex(index + 1); }}
          title="Step forward"
          disabled={atEnd}
        >
          <IconStepFwd size={16} />
        </button>
      </div>

      <input
        type="range"
        className="dock-scrub"
        min={0}
        max={Math.max(0, trace.length - 1)}
        value={index}
        onPointerDown={() => setPlaybackPlaying(false)}
        onChange={(e) => setPlaybackIndex(Number(e.target.value))}
        aria-label="Trace timeline"
      />
      {entry && (
        <span className="dock-action" title={entry.message}>
          {entry.message}
        </span>
      )}
      <span className="dock-clock mono">
        t={entry?.t ?? 0} · {index + 1}/{trace.length}
      </span>

      <select
        className="field-select dock-speed"
        value={speed}
        onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
        aria-label="Playback speed"
        title="Playback speed"
      >
        <option value={0.5}>0.5×</option>
        <option value={1}>1×</option>
        <option value={2}>2×</option>
        <option value={4}>4×</option>
      </select>

      <button type="button" className="icon-btn" onClick={stopPlayback} title="Stop simulation">
        <IconX size={16} />
      </button>
    </div>
  );
}
