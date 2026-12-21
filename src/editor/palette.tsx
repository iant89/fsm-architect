/**
 * Left node palette (spec §7.2): click-to-place at canvas center or
 * drag-and-drop onto the canvas. Locked kinds explain themselves.
 * Also hosts the sandbox event-injection panel.
 */

import { useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useEditorStore } from './store';
import type { NodeKind, Scalar } from '../fsm/model/types';
import { IconLock, IconRestart, IconSend, NODE_META } from '../components/icons';

const KIND_ORDER: NodeKind[] = ['state', 'start', 'condition', 'action', 'end'];

export function Palette({ className = '', onPlaced }: { className?: string; onPlaced?: () => void }) {
  const level = useEditorStore((s) => s.level);
  const addNode = useEditorStore((s) => s.addNode);
  const notify = useEditorStore((s) => s.notify);
  const nodeCount = useEditorStore((s) => s.nodes.length);
  const { screenToFlowPosition } = useReactFlow();

  const placeAtCenter = (kind: NodeKind) => {
    if (level && !level.allowedNodes.includes(kind)) {
      notify(`${kind} nodes unlock in a later certification.`);
      return;
    }
    const pane = document.querySelector('.react-flow');
    const rect = pane?.getBoundingClientRect();
    const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
    const cascade = (nodeCount % 6) * 28;
    const pos = screenToFlowPosition({ x: cx + cascade - 60, y: cy + cascade - 40 });
    addNode(kind, pos);
    onPlaced?.();
  };

  return (
    <aside className={`palette ${className}`}>
      <div className="palette-head">Node Palette</div>
      <div className="palette-list">
        {KIND_ORDER.map((kind) => {
          const meta = NODE_META[kind];
          const locked = !!level && !level.allowedNodes.includes(kind);
          return (
            <div
              key={kind}
              role="button"
              tabIndex={0}
              draggable={!locked}
              className={`palette-item ${locked ? 'locked' : ''}`}
              style={{ ['--accent' as string]: meta.color }}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/fsm-node-kind', kind);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onClick={() => placeAtCenter(kind)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); placeAtCenter(kind); } }}
              title={locked ? 'Unlocks in a later certification' : `Add ${kind} node (click or drag)`}
            >
              <span className="palette-icon" style={{ color: meta.color, background: meta.colorSoft }}>
                <meta.icon size={19} />
              </span>
              <span className="palette-text">
                <span className="palette-name">{kind[0].toUpperCase() + kind.slice(1)}</span>
                <span className="palette-blurb">{locked ? 'Locked in this certification' : meta.blurb}</span>
              </span>
              {locked && <IconLock size={14} className="palette-lock" />}
            </div>
          );
        })}
      </div>

      <div className="palette-tips">
        <div className="palette-head">Tips</div>
        <div className="tip-row"><kbd>Del</kbd><span>Delete selection</span></div>
        <div className="tip-row"><kbd>Ctrl + D</kbd><span>Duplicate node</span></div>
        <div className="tip-row"><kbd>Ctrl + Z</kbd><span>Undo</span></div>
        <div className="tip-row"><kbd>Ctrl + Y</kbd><span>Redo</span></div>
        <div className="tip-row"><kbd>Space + drag</kbd><span>Pan canvas</span></div>
        <div className="tip-row"><kbd>2× click</kbd><span>Add State at cursor</span></div>
      </div>
    </aside>
  );
}

/* ---------------- Sandbox event injection ---------------- */

export function SandboxInjectPanel() {
  const sandbox = useEditorStore((s) => s.sandbox);
  const catalogs = useEditorStore((s) => s.catalogs);
  const dispatch = useEditorStore((s) => s.sandboxDispatch);
  const reset = useEditorStore((s) => s.sandboxReset);
  const [payloadValues, setPayloadValues] = useState<Record<string, Record<string, string>>>({});

  if (!sandbox) return null;

  const buildPayload = (eventName: string): Record<string, Scalar> => {
    const def = catalogs.events.find((e) => e.name === eventName);
    const raw = payloadValues[eventName] ?? {};
    const payload: Record<string, Scalar> = {};
    for (const field of def?.payloadFields ?? []) {
      const v = raw[field.name];
      if (v === undefined || v === '') continue;
      if (field.type === 'number') {
        const n = Number(v);
        if (!Number.isNaN(n)) payload[field.name] = n;
      } else if (field.type === 'boolean') {
        payload[field.name] = v === 'true';
      } else {
        payload[field.name] = v;
      }
    }
    return payload;
  };

  return (
    <div className="sandbox-panel">
      <div className="sandbox-panel-head">
        <span>Inject event</span>
        <button type="button" className="icon-btn small" onClick={reset} title="Reset run">
          <IconRestart size={13} />
        </button>
      </div>
      <div className="sandbox-events">
        {catalogs.events.map((ev) => (
          <div key={ev.name} className="sandbox-event-row">
            <button
              type="button"
              className="btn btn-ghost btn-small sandbox-inject"
              onClick={() => dispatch(ev.name, buildPayload(ev.name))}
              title={`Send "${ev.label}" to the machine`}
            >
              <IconSend size={12} /> {ev.label}
            </button>
            {(ev.payloadFields ?? []).map((f) => (
              <span key={f.name} className="sandbox-payload">
                <label>{f.label}</label>
                {f.type === 'enum' && f.values ? (
                  <select
                    className="field-select slim"
                    value={payloadValues[ev.name]?.[f.name] ?? f.values[0]}
                    onChange={(e) =>
                      setPayloadValues((p) => ({ ...p, [ev.name]: { ...(p[ev.name] ?? {}), [f.name]: e.target.value } }))
                    }
                  >
                    {f.values.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="field-input slim"
                    type={f.type === 'number' ? 'number' : 'text'}
                    placeholder={f.name}
                    value={payloadValues[ev.name]?.[f.name] ?? ''}
                    onChange={(e) =>
                      setPayloadValues((p) => ({ ...p, [ev.name]: { ...(p[ev.name] ?? {}), [f.name]: e.target.value } }))
                    }
                  />
                )}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
