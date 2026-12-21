import { describe, expect, it } from 'vitest';
import { computeGuides, snapWithGuides } from './groupFrames';
import type { FNode } from './store';
import type { NodeKind } from '../fsm/model/types';

function node(id: string, x: number, y: number, w = 198, h = 72): FNode {
  return {
    id,
    type: 'state' as NodeKind,
    position: { x, y },
    data: { kind: 'state', name: id },
    measured: { width: w, height: h },
  } as FNode;
}

describe('alignment guides & snapping (§7.1)', () => {
  const nodes = [node('a', 0, 0), node('b', 400, 200)];

  it('reports vertical guides when a dragged node shares an edge with a neighbour', () => {
    const dragged = node('c', 402, 500);
    const guides = computeGuides([...nodes, dragged], 'c');
    expect(guides.vertical).toContain(400);
  });

  it('reports horizontal guides when centres line up', () => {
    // b is at y=200 h=72 → centre 236; drag c so its own centre is 236 (y=200).
    const dragged = node('c', 700, 200);
    const guides = computeGuides([...nodes, dragged], 'c');
    expect(guides.horizontal).toContain(200);
  });

  it('snaps a near-aligned drag onto the neighbour edge and leaves far drags alone', () => {
    const snapped = snapWithGuides(nodes, 'a', { x: 3, y: 0 });
    // a's left edge (3) is within tolerance of b? b.x=400 — no; but same-y rows align.
    expect(snapped.x).toBe(3);
    const far = snapWithGuides(nodes, 'a', { x: 900, y: 900 });
    expect(far).toEqual({ x: 900, y: 900 });
    // c at x=398 should snap its left edge to b.x=400.
    const c = node('c', 398, 600);
    const snappedC = snapWithGuides([...nodes, c], 'c', { x: 398, y: 600 });
    expect(snappedC.x).toBe(400);
  });
});
