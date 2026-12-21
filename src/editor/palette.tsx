/**
 * Left node palette (spec §7.2): click-to-place at canvas center or
 * drag-and-drop onto the canvas. Locked kinds explain themselves.
 * Also hosts the sandbox event-injection panel.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useEditorStore } from './store';
import type { NodeKind, Scalar } from '../fsm/model/types';
import { IconChevronRight, IconGrip, IconLock, IconRestart, IconSend, NODE_META } from '../components/icons';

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
        <div className="tip-row"><kbd>2× click</kbd><span>Quick-add node at cursor</span></div>
        <div className="tip-row"><kbd>Ctrl + C / V</kbd><span>Copy / paste selection</span></div>
        <div className="tip-row"><kbd>Ctrl + L</kbd><span>Lock / unlock position</span></div>
        <div className="tip-row"><kbd>Ctrl + ⇧ + L</kbd><span>Auto-layout</span></div>
        <div className="tip-row"><kbd>Ctrl + K</kbd><span>Search nodes</span></div>
        <div className="tip-row"><kbd>C</kbd><span>Connect two selected nodes</span></div>
        <div className="tip-row"><kbd>Right click</kbd><span>Context menu</span></div>
      </div>
    </aside>
  );
}

/* ---------------- Sandbox event injection ---------------- */

interface PanelPos {
  x: number;
  y: number;
}

const SANDBOX_PANEL_KEY = 'fsm-architect:sandbox-panel:v1';

function loadSandboxPanelPrefs(): { pos: PanelPos | null; collapsed: boolean } {
  try {
    const raw = localStorage.getItem(SANDBOX_PANEL_KEY);
    if (!raw) return { pos: null, collapsed: false };
    const parsed = JSON.parse(raw) as { pos?: unknown; collapsed?: unknown };
    const pos =
      parsed.pos &&
      typeof parsed.pos === 'object' &&
      typeof (parsed.pos as PanelPos).x === 'number' &&
      typeof (parsed.pos as PanelPos).y === 'number'
        ? { x: (parsed.pos as PanelPos).x, y: (parsed.pos as PanelPos).y }
        : null;
    return { pos, collapsed: parsed.collapsed === true };
  } catch {
    return { pos: null, collapsed: false };
  }
}

function saveSandboxPanelPrefs(prefs: { pos: PanelPos | null; collapsed: boolean }): void {
  try {
    localStorage.setItem(SANDBOX_PANEL_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable — panel layout is best-effort */
  }
}

function clampToRange(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), Math.max(min, max));
}

export function SandboxInjectPanel() {
  const sandbox = useEditorStore((s) => s.sandbox);
  const catalogs = useEditorStore((s) => s.catalogs);
  const dispatch = useEditorStore((s) => s.sandboxDispatch);
  const reset = useEditorStore((s) => s.sandboxReset);
  const [payloadValues, setPayloadValues] = useState<Record<string, Record<string, string>>>({});

  /* Collapsible + draggable: starts bottom-left; once dragged, the position
     is remembered (relative to the canvas) and stays within the canvas. */
  const [initialPrefs] = useState(loadSandboxPanelPrefs);
  const [collapsed, setCollapsed] = useState(initialPrefs.collapsed);
  const [pos, setPos] = useState<PanelPos | null>(initialPrefs.pos);
  const [dragging, setDragging] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  const pendingRef = useRef<{ pointerId: number; startX: number; startY: number; offsetX: number; offsetY: number } | null>(
    null,
  );

  const clampPos = useCallback((next: PanelPos): PanelPos => {
    const panel = panelRef.current;
    const container = panel?.offsetParent as HTMLElement | null;
    if (!panel || !container) return next;
    return {
      x: clampToRange(next.x, 0, container.clientWidth - panel.offsetWidth),
      y: clampToRange(next.y, 0, container.clientHeight - panel.offsetHeight),
    };
  }, []);

  /* Persist layout (position + collapsed state) across sessions. */
  useEffect(() => {
    saveSandboxPanelPrefs({ pos, collapsed });
  }, [pos, collapsed]);

  /* Keep the panel inside the canvas when the window resizes or it expands. */
  const clampInPlace = useCallback(() => {
    if (!panelRef.current) return;
    const container = panelRef.current.offsetParent as HTMLElement | null;
    if (!container || container === panelRef.current.closest('.palette')) return;
    setPos((p) => {
      if (!p) return p;
      const next = clampPos(p);
      return next.x === p.x && next.y === p.y ? p : next;
    });
  }, [clampPos]);

  useEffect(() => {
    window.addEventListener('resize', clampInPlace);
    return () => window.removeEventListener('resize', clampInPlace);
  }, [clampInPlace]);

  useLayoutEffect(() => {
    clampInPlace();
  }, [collapsed, clampInPlace]);

  const positionFromEvent = (
    panel: HTMLElement,
    container: HTMLElement,
    clientX: number,
    clientY: number,
    offsetX: number,
    offsetY: number,
  ): PanelPos => {
    const cRect = container.getBoundingClientRect();
    const pRect = panel.getBoundingClientRect();
    return {
      x: Math.min(Math.max(clientX - cRect.left - offsetX, 0), Math.max(0, cRect.width - pRect.width)),
      y: Math.min(Math.max(clientY - cRect.top - offsetY, 0), Math.max(0, cRect.height - pRect.height)),
    };
  };

  const onHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.sandbox-panel-reset')) return; // let the reset button be clicked
    const panel = panelRef.current;
    const container = panel?.offsetParent as HTMLElement | null;
    if (!panel || !container || container === panel.closest('.palette')) return;
    const rect = panel.getBoundingClientRect();
    /* Wait for a small movement before treating it as a drag, so clicks on
       the title button still collapse/expand the panel. */
    pendingRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
    };
  };

  const onHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    const container = panel?.offsetParent as HTMLElement | null;
    if (!panel || !container) return;

    if (!dragRef.current) {
      const pending = pendingRef.current;
      if (!pending || e.pointerId !== pending.pointerId) return;
      if (Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY) < 4) return;
      dragRef.current = { pointerId: pending.pointerId, offsetX: pending.offsetX, offsetY: pending.offsetY };
      pendingRef.current = null;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    }

    const drag = dragRef.current;
    if (e.pointerId !== drag.pointerId) return;
    setPos(positionFromEvent(panel, container, e.clientX, e.clientY, drag.offsetX, drag.offsetY));
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const pending = pendingRef.current;
    if (pending && e.pointerId === pending.pointerId) pendingRef.current = null;
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    /* Swallow the click that follows a drag so grabbing the title doesn't
       also toggle the panel's collapsed state. */
    const swallow = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
  };

  /* Re-clamp when the panel's own size changes (e.g. new events/payload rows). */
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => clampInPlace());
    ro.observe(panel);
    return () => ro.disconnect();
  }, [clampInPlace, collapsed]);

  const toggleCollapsed = useCallback(() => setCollapsed((c) => !c), []);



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
    <div
      ref={panelRef}
      className={`sandbox-panel ${collapsed ? 'collapsed' : ''} ${dragging ? 'dragging' : ''} ${pos ? 'dragged' : ''}`}
      style={
        pos
          ? ({ ['--sandbox-x' as string]: `${pos.x}px`, ['--sandbox-y' as string]: `${pos.y}px` } as React.CSSProperties)
          : undefined
      }
    >
      <div
        className="sandbox-panel-head"
        onPointerDown={onHeaderPointerDown}
        onPointerMove={onHeaderPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        title="Drag to move"
      >
        <span className="sandbox-panel-grip" aria-hidden="true">
          <IconGrip size={12} />
        </span>
        <button
          type="button"
          className="sandbox-panel-title"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-controls="sandbox-events"
          draggable={false}
          title={collapsed ? 'Expand inject event panel' : 'Collapse inject event panel'}
        >
          <IconChevronRight size={12} className="sandbox-panel-chevron" />
          <span>Inject event</span>
        </button>
        <button
          type="button"
          className="icon-btn small sandbox-panel-reset"
          onClick={reset}
          title="Reset run"
        >
          <IconRestart size={13} />
        </button>
      </div>
      {!collapsed && (
        <div id="sandbox-events" className="sandbox-events">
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
      )}
    </div>
  );
}
