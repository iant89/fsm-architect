/**
 * Group frames + alignment guides on the canvas (spec §7.1).
 *
 * Group frames are soft coloured rectangles drawn behind nodes via xyflow's
 * ViewportPortal (presentation only — they do not participate in compilation).
 * Alignment guides appear while dragging a node, snapping it to the edges and
 * centres of its neighbours.
 */

import { ViewportPortal } from '@xyflow/react';
import { useEditorStore, type FNode } from './store';

const NODE_W_DEFAULT = 198;
const NODE_H_DEFAULT = 72;
const PAD = 26;

function nodeBox(n: FNode) {
  const w = (n.measured?.width ?? n.width ?? NODE_W_DEFAULT) as number;
  const h = (n.measured?.height ?? n.height ?? NODE_H_DEFAULT) as number;
  return { x: n.position.x, y: n.position.y, w, h };
}

const GROUP_COLORS = ['#2dd4bf', '#38bdf8', '#f5b544', '#8b7cf6', '#f0564f'];

export function GroupFrames() {
  const groups = useEditorStore((s) => s.groups);
  const nodes = useEditorStore((s) => s.nodes);
  if (groups.length === 0) return null;

  return (
    <ViewportPortal>
      {groups.map((g, gi) => {
        const members = nodes.filter((n) => g.nodeIds.includes(n.id));
        if (members.length === 0) return null;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const n of members) {
          const b = nodeBox(n);
          minX = Math.min(minX, b.x);
          minY = Math.min(minY, b.y);
          maxX = Math.max(maxX, b.x + b.w);
          maxY = Math.max(maxY, b.y + b.h);
        }
        const color = g.color ?? GROUP_COLORS[gi % GROUP_COLORS.length];
        return (
          <div
            key={g.id}
            className="group-frame"
            style={{
              left: minX - PAD,
              top: minY - PAD,
              width: maxX - minX + PAD * 2,
              height: maxY - minY + PAD * 2,
              borderColor: color,
              background: `${color}0d`,
            } as React.CSSProperties}
          >
            <span className="group-frame-label" style={{ color }}>{g.name}</span>
          </div>
        );
      })}
    </ViewportPortal>
  );
}

/** Compute alignment guide lines for the node currently being dragged. */
export function computeGuides(nodes: FNode[], draggedId: string | null): { vertical: number[]; horizontal: number[] } {
  const dragged = nodes.find((n) => n.id === draggedId);
  if (!dragged) return { vertical: [], horizontal: [] };
  const d = nodeBox(dragged);
  const dEdgesX = [d.x, d.x + d.w / 2, d.x + d.w];
  const dEdgesY = [d.y, d.y + d.h / 2, d.y + d.h];
  const vertical = new Set<number>();
  const horizontal = new Set<number>();
  const TOL = 6;
  for (const n of nodes) {
    if (n.id === draggedId) continue;
    const b = nodeBox(n);
    const eX = [b.x, b.x + b.w / 2, b.x + b.w];
    const eY = [b.y, b.y + b.h / 2, b.y + b.h];
    for (const gx of eX) {
      for (const dx of dEdgesX) {
        if (Math.abs(gx - dx) <= TOL) vertical.add(gx);
      }
    }
    for (const gy of eY) {
      for (const dy of dEdgesY) {
        if (Math.abs(gy - dy) <= TOL) horizontal.add(gy);
      }
    }
  }
  return { vertical: [...vertical], horizontal: [...horizontal] };
}

/** Snap a dragged position to nearby node edges/centres (within 6px). */
export function snapWithGuides(
  nodes: FNode[],
  draggedId: string,
  pos: { x: number; y: number },
): { x: number; y: number } {
  const dragged = nodes.find((n) => n.id === draggedId);
  if (!dragged) return pos;
  const w = (dragged.measured?.width ?? dragged.width ?? NODE_W_DEFAULT) as number;
  const h = (dragged.measured?.height ?? dragged.height ?? NODE_H_DEFAULT) as number;
  const TOL = 6;
  let x = pos.x;
  let y = pos.y;
  let snappedX = false;
  let snappedY = false;
  const myX = [pos.x, pos.x + w / 2, pos.x + w];
  const myY = [pos.y, pos.y + h / 2, pos.y + h];
  for (const n of nodes) {
    if (n.id === draggedId) continue;
    const b = nodeBox(n);
    const eX = [b.x, b.x + b.w / 2, b.x + b.w];
    const eY = [b.y, b.y + b.h / 2, b.y + b.h];
    if (!snappedX) {
      outerX: for (const gx of eX) {
        for (let i = 0; i < 3; i += 1) {
          const diff = gx - myX[i];
          if (Math.abs(diff) <= TOL) {
            x = pos.x + diff;
            snappedX = true;
            break outerX;
          }
        }
      }
    }
    if (!snappedY) {
      outerY: for (const gy of eY) {
        for (let i = 0; i < 3; i += 1) {
          const diff = gy - myY[i];
          if (Math.abs(diff) <= TOL) {
            y = pos.y + diff;
            snappedY = true;
            break outerY;
          }
        }
      }
    }
  }
  return { x, y };
}

export function AlignmentGuides({ nodeId }: { nodeId: string | null }) {
  const nodes = useEditorStore((s) => s.nodes);
  const guides = computeGuides(nodes, nodeId);
  if (!nodeId || (guides.vertical.length === 0 && guides.horizontal.length === 0)) return null;
  return (
    <ViewportPortal>
      {guides.vertical.map((x) => (
        <div key={`v-${x}`} className="align-guide vertical" style={{ left: x, top: -4000, height: 8000 }} />
      ))}
      {guides.horizontal.map((y) => (
        <div key={`h-${y}`} className="align-guide horizontal" style={{ top: y, left: -4000, width: 8000 }} />
      ))}
    </ViewportPortal>
  );
}
