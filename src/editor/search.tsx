/**
 * Editing support overlays (spec §7.7):
 *  - NodeSearch — Ctrl/Cmd+K quick jump to any node by name/kind.
 *  - QuickAdd   — double-click on empty canvas pops a kind picker at the cursor.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useEditorStore } from './store';
import type { NodeKind } from '../fsm/model/types';
import { NODE_META } from '../components/icons';

const KIND_ORDER: NodeKind[] = ['state', 'condition', 'action', 'start', 'end'];

export function NodeSearch({ onClose }: { onClose: () => void }) {
  const nodes = useEditorStore((s) => s.nodes);
  const selectOnly = useEditorStore((s) => s.selectOnly);
  const { setCenter } = useReactFlow();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nodes
      .filter((n) => {
        if (!q) return true;
        return n.data.name.toLowerCase().includes(q) || n.data.kind.toLowerCase().includes(q);
      })
      .slice(0, 12);
  }, [nodes, query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [query]);

  const jump = (index: number) => {
    const node = results[index];
    if (!node) return;
    selectOnly(node.id);
    setCenter(node.position.x + 80, node.position.y + 40, { zoom: 1, duration: 300 });
    onClose();
  };

  return (
    <div className="search-backdrop" onClick={onClose}>
      <div
        className="search-palette"
        role="dialog"
        aria-label="Search nodes"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="field-input search-input"
          placeholder="Search nodes by name or kind…"
          value={query}
          aria-label="Search nodes"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              jump(active);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
        />
        <div className="search-results" role="listbox">
          {results.length === 0 && <div className="search-empty">No matching nodes.</div>}
          {results.map((n, i) => (
            <button
              key={n.id}
              type="button"
              role="option"
              aria-selected={i === active}
              className={`search-row ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => jump(i)}
            >
              <span
                className="search-kind-dot"
                style={{ background: NODE_META[n.data.kind].color }}
                aria-hidden="true"
              />
              <span className="search-name">{n.data.name}</span>
              <span className="search-kind">{n.data.kind}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function QuickAdd({
  x,
  y,
  flow,
  onClose,
}: {
  x: number;
  y: number;
  flow: { x: number; y: number };
  onClose: () => void;
}) {
  const level = useEditorStore((s) => s.level);
  const addNode = useEditorStore((s) => s.addNode);
  const notify = useEditorStore((s) => s.notify);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const place = (kind: NodeKind) => {
    if (level && !level.allowedNodes.includes(kind)) {
      notify(`${kind} nodes unlock in a later certification.`);
      return;
    }
    addNode(kind, { x: Math.round(flow.x / 16) * 16 - 60, y: Math.round(flow.y / 16) * 16 - 30 });
    onClose();
  };

  return (
    <div
      ref={ref}
      className="quick-add"
      style={{ left: x, top: y }}
      role="menu"
      aria-label="Quick add node"
    >
      <div className="quick-add-title">Add node</div>
      {KIND_ORDER.map((kind) => {
        const meta = NODE_META[kind];
        const locked = !!level && !level.allowedNodes.includes(kind);
        return (
          <button
            key={kind}
            type="button"
            role="menuitem"
            className={`quick-add-item ${locked ? 'locked' : ''}`}
            disabled={locked}
            onClick={() => place(kind)}
            title={locked ? 'Unlocks in a later certification' : `Add ${kind} node here`}
          >
            <span className="quick-add-icon" style={{ color: meta.color, background: meta.colorSoft }}>
              <meta.icon size={14} />
            </span>
            <span>{kind[0].toUpperCase() + kind.slice(1)}</span>
          </button>
        );
      })}
    </div>
  );
}
