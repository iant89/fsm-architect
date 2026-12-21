import { describe, expect, it } from 'vitest';
import { addHops, midpointOf, pointsToPath, routeAllEdges, routeOrthogonal, simplify, type Pt, type Rect } from './router';

const obstacle: Rect = { x: 200, y: 150, w: 120, h: 80 };

function hitsObstacle(points: Pt[], r: Rect): boolean {
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (a.x === b.x) {
      if (a.x > r.x && a.x < r.x + r.w && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.h) return true;
    } else {
      if (a.y > r.y && a.y < r.y + r.h && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.w) return true;
    }
  }
  return false;
}

function isOrthogonal(points: Pt[]): boolean {
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (a.x !== b.x && a.y !== b.y) return false;
  }
  return true;
}

describe('orthogonal A* wire router (§7.4)', () => {
  it('routes a clean straight run when nothing is in the way', () => {
    const pts = routeOrthogonal({ x: 0, y: 100 }, { x: 300, y: 100 }, [])!;
    expect(pts).toBeTruthy();
    expect(pts[0]).toEqual({ x: 0, y: 100 });
    expect(pts[pts.length - 1]).toEqual({ x: 300, y: 100 });
    expect(isOrthogonal(pts)).toBe(true);
    expect(pts).toHaveLength(2);
  });

  it('detours around an inflated obstacle and still ends on the target', () => {
    const pts = routeOrthogonal({ x: 0, y: 190 }, { x: 400, y: 190 }, [obstacle])!;
    expect(pts).toBeTruthy();
    expect(isOrthogonal(pts)).toBe(true);
    expect(hitsObstacle(pts, obstacle)).toBe(false);
    // At least one bend above or below the obstacle band.
    const ys = pts.map((p) => p.y);
    expect(ys.some((y) => y <= obstacle.y - 20 || y >= obstacle.y + obstacle.h + 20)).toBe(true);
  });

  it('honours manual waypoints in order', () => {
    const wp = { x: 150, y: 60 };
    const pts = routeOrthogonal({ x: 0, y: 100 }, { x: 300, y: 100 }, [], [wp])!;
    expect(pts).toBeTruthy();
    expect(pts.some((p) => p.x === wp.x && p.y === wp.y)).toBe(true);
    expect(isOrthogonal(pts)).toBe(true);
  });

  it('adds a bend penalty so routes prefer straight corridors', () => {
    // A longer straight alignment should beat a shorter path with extra turns
    // when the endpoints are offset vertically by a few pixels.
    const pts = routeOrthogonal({ x: 0, y: 0 }, { x: 400, y: 12 }, [])!;
    expect(pts).toBeTruthy();
    const bends = pts.length - 2;
    expect(bends).toBeLessThanOrEqual(3);
  });

  it('keeps already-routed wires apart with the crossing penalty', () => {
    const inputs = [
      { id: 'a', start: { x: 0, y: 100 }, end: { x: 400, y: 100 }, obstacles: [] },
      { id: 'b', start: { x: 200, y: 0 }, end: { x: 200, y: 300 }, obstacles: [] },
    ];
    const cache = new Map();
    const routes = routeAllEdges(inputs, cache);
    expect(routes.get('a')?.path).toBeTruthy();
    expect(routes.get('b')?.path).toBeTruthy();
    expect(isOrthogonal(routes.get('b')!.points)).toBe(true);
  });

  it('caches routes by geometry and only reports identical paths for unchanged inputs', () => {
    const inputs = [{ id: 'e1', start: { x: 0, y: 0 }, end: { x: 200, y: 0 }, obstacles: [] }];
    const cache = new Map();
    const first = routeAllEdges(inputs, cache).get('e1')!;
    const second = routeAllEdges(inputs, cache).get('e1')!;
    expect(second.path).toBe(first.path);
    const moved = [{ id: 'e1', start: { x: 0, y: 0 }, end: { x: 200, y: 120 }, obstacles: [] }];
    const third = routeAllEdges(moved, cache).get('e1')!;
    expect(third.path).not.toBe(first.path);
  });

  it('generates an SVG path with rounded corners and a midpoint label anchor', () => {
    const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    const d = pointsToPath(pts, 10);
    expect(d.startsWith('M 0 0')).toBe(true);
    expect(d).toContain('Q 100 0');
    expect(d.endsWith('L 100 100')).toBe(true);
    expect(midpointOf(pts)).toEqual({ x: 100, y: 0 });
  });

  it('inserts hop bridges where two wires cross', () => {
    const under = [{ x: 0, y: 100 }, { x: 200, y: 100 }];
    const over = [{ x: 100, y: 0 }, { x: 100, y: 200 }];
    const hopped = addHops(over, under);
    expect(hopped).toBeTruthy();
    // The hop detours sideways around the crossing point.
    expect(hopped!.some((p) => p.x !== 100)).toBe(true);
    expect(isOrthogonal(hopped!)).toBe(true);
    expect(addHops([{ x: 0, y: 0 }, { x: 100, y: 0 }], [{ x: 0, y: 100 }, { x: 100, y: 100 }])).toBeNull();
  });

  it('collapses collinear points', () => {
    expect(simplify([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }])).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
    ]);
  });
});
