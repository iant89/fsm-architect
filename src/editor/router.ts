/**
 * Orthogonal wire router (spec §7.4 / §7.5).
 *
 * A* over a sparse visibility grid built from the endpoints, manual waypoints
 * and inflated node obstacles:
 *   - obstacles: every node box inflated by a clearance margin
 *   - bend penalty: turns cost extra so wires prefer long straight runs
 *   - crossing penalty: grid moves that cross existing wire segments cost extra
 *   - preferred corridors: the breathing lanes between node rows/columns are
 *     part of the grid, so wires default to them
 *   - route caching: keyed by edge id + geometry hash; only edges whose
 *     endpoints/obstacles actually moved are recomputed
 *   - bridges: where two wires cross, the later wire gets a small hop over the
 *     earlier one instead of a visually ambiguous overlap
 *
 * Pure geometry, no React, no ids from the DOM — deterministic for a given
 * input so tests can pin exact routes.
 */

export interface Pt {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RouteOptions {
  /** Extra space kept between wires and node boxes. */
  clearance?: number;
  /** Cost added every time the route turns 90°. */
  bendPenalty?: number;
  /** Cost added when a grid move crosses an already-routed wire segment. */
  crossingPenalty?: number;
  /** Corner rounding radius in the generated SVG path. */
  radius?: number;
}

export interface RoutedEdge {
  points: Pt[];
  path: string;
  labelX: number;
  labelY: number;
  /** True when a waypoint had to be honoured via a detour. */
  viaWaypoints: boolean;
}

const DEFAULT_CLEARANCE = 20;
const DEFAULT_BEND = 26;
const DEFAULT_CROSSING = 90;
const DEFAULT_RADIUS = 10;

/* ---------------- geometry helpers ---------------- */

export function inflateRect(r: Rect, by: number): Rect {
  return { x: r.x - by, y: r.y - by, w: r.w + by * 2, h: r.h + by * 2 };
}

function insideRect(p: Pt, r: Rect, eps = 0.001): boolean {
  return p.x > r.x + eps && p.x < r.x + r.w - eps && p.y > r.y + eps && p.y < r.y + r.h - eps;
}

/** True when the axis-aligned segment a→b passes through the rect (open interior). */
function segmentHitsRect(a: Pt, b: Pt, r: Rect): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (a.x === b.x) {
    // vertical
    if (a.x <= r.x || a.x >= r.x + r.w) return false;
    return maxY > r.y && minY < r.y + r.h;
  }
  if (a.y <= r.y || a.y >= r.y + r.h) return false;
  return maxX > r.x && minX < r.x + r.w;
}

function uniqSorted(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]) > 0.5) out.push(v);
  }
  return out;
}

/* ---------------- grid A* ---------------- */

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

interface Segment {
  a: Pt;
  b: Pt;
}

function crossesSegment(a: Pt, b: Pt, segs: Segment[]): boolean {
  for (const s of segs) {
    if (a.x === b.x && s.a.y === s.b.y) {
      // vertical move crossing horizontal segment
      const y = s.a.y;
      const x = a.x;
      if (y > Math.min(a.y, b.y) && y < Math.max(a.y, b.y) && x > Math.min(s.a.x, s.b.x) && x < Math.max(s.a.x, s.b.x)) {
        return true;
      }
    } else if (a.y === b.y && s.a.x === s.b.x) {
      const x = s.a.x;
      const y = a.y;
      if (x > Math.min(a.x, b.x) && x < Math.max(a.x, b.x) && y > Math.min(s.a.y, s.b.y) && y < Math.max(s.a.y, s.b.y)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Route an orthogonal polyline from `start` to `end` around `obstacles`.
 * `waypoints` (if any) are visited in order. Returns the point list, or null
 * if no route exists (caller falls back to a simple elbow).
 */
export function routeOrthogonal(
  start: Pt,
  end: Pt,
  obstacles: Rect[],
  waypoints: Pt[] = [],
  opts: RouteOptions = {},
  existingSegments: Segment[] = [],
): Pt[] | null {
  const clearance = opts.clearance ?? DEFAULT_CLEARANCE;
  const bendPenalty = opts.bendPenalty ?? DEFAULT_BEND;
  const crossingPenalty = opts.crossingPenalty ?? DEFAULT_CROSSING;

  const inflated = obstacles.map((r) => inflateRect(r, clearance));
  const stops = [start, ...waypoints, end];
  const legWaypoints: (Pt | undefined)[] = [...waypoints, undefined];

  const fullPoints: Pt[] = [{ ...start }];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const from = stops[i];
    const to = stops[i + 1];
    const leg = routeLeg(from, to, inflated, bendPenalty, crossingPenalty, existingSegments, legWaypoints[i]);
    if (!leg) return null;
    // append, dropping the shared joint point
    for (let i = 1; i < leg.length; i += 1) fullPoints.push(leg[i]);
  }
  return simplify(fullPoints);
}

function routeLeg(
  start: Pt,
  end: Pt,
  obstacles: Rect[],
  bendPenalty: number,
  crossingPenalty: number,
  existingSegments: Segment[],
  legWaypoint?: Pt,
): Pt[] | null {
  if (Math.abs(start.x - end.x) < 0.5 || Math.abs(start.y - end.y) < 0.5) {
    // Already aligned — still check obstacles. If the run passes exactly through
    // a waypoint it already satisfies the leg; otherwise fall through so the
    // waypoint is respected.
    const a = start;
    const b = end;
    const blocked = obstacles.some((r) => segmentHitsRect(a, b, r));
    if (!blocked) {
      const onRun = (w: Pt) =>
        (Math.abs(a.x - b.x) < 0.5 && Math.abs(w.x - a.x) < 0.5 && w.y >= Math.min(a.y, b.y) && w.y <= Math.max(a.y, b.y)) ||
        (Math.abs(a.y - b.y) < 0.5 && Math.abs(w.y - a.y) < 0.5 && w.x >= Math.min(a.x, b.x) && w.x <= Math.max(a.x, b.x));
      if (legWaypoint === undefined || onRun(legWaypoint)) return [{ ...start }, { ...end }];
      // Fall through: route via the waypoint with a two-elbow path (respecting
      // whichever elbow orientation does not cut through an obstacle).
      const v1: Pt[] = simplify([start, { x: legWaypoint.x, y: start.y }, { ...legWaypoint }, { x: legWaypoint.x, y: end.y }, end]);
      const v2: Pt[] = simplify([start, { x: start.x, y: legWaypoint.y }, { ...legWaypoint }, { x: end.x, y: legWaypoint.y }, end]);
      const clear = (pts: Pt[]) =>
        !pts.slice(1).some((p, i) => obstacles.some((r) => segmentHitsRect(pts[i], p, r)));
      if (clear(v1)) return v1;
      if (clear(v2)) return v2;
    }
  }

  const xsBase = [start.x, end.x];
  const ysBase = [start.y, end.y];
  // The waypoint of this leg must sit exactly on a grid line.
  if (legWaypoint) {
    xsBase.push(legWaypoint.x);
    ysBase.push(legWaypoint.y);
  }
  for (const r of obstacles) {
    xsBase.push(r.x, r.x + r.w);
    ysBase.push(r.y, r.y + r.h);
  }
  // Preferred corridors: lanes mid-way between obstacle columns/rows.
  const xs0 = uniqSorted(xsBase);
  const ys0 = uniqSorted(ysBase);
  const xs = uniqSorted([
    ...xs0,
    ...xs0.slice(0, -1).map((v, i) => (v + xs0[i + 1]) / 2),
    start.x + 28,
    end.x - 28,
  ]);
  const ys = uniqSorted([
    ...ys0,
    ...ys0.slice(0, -1).map((v, i) => (v + ys0[i + 1]) / 2),
    start.y + 28,
    end.y - 28,
  ]);

  // Clamp extreme grid coordinates so the search stays bounded.
  const MIN = -20000;
  const MAX = 20000;
  const gx = xs.filter((v) => v >= MIN && v <= MAX);
  const gy = ys.filter((v) => v >= MIN && v <= MAX);
  const nx = gx.length;
  const ny = gy.length;
  if (nx * ny > 18000) return null; // too dense — fall back

  const xi = gx.indexOf(start.x);
  const yi = gy.indexOf(start.y);
  const tx = gx.indexOf(end.x);
  const ty = gy.indexOf(end.y);
  if (xi < 0 || yi < 0 || tx < 0 || ty < 0) return null;

  const idx = (x: number, y: number, d: number) => (y * nx + x) * 4 + d;
  const total = nx * ny * 4;
  const dist = new Float64Array(total).fill(Infinity);
  const prev = new Int32Array(total).fill(-1);
  const heap: { f: number; node: number }[] = [];

  const h = (x: number, y: number) => Math.abs(gx[x] - gx[tx]) + Math.abs(gy[y] - gy[ty]);
  const push = (f: number, node: number) => {
    heap.push({ f, node });
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent].f <= heap[i].f) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = (): { f: number; node: number } | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop() as { f: number; node: number };
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };

  // Seed with all four directions at start, so the first move is unpenalised.
  for (let d = 0; d < 4; d += 1) {
    const n = idx(xi, yi, d);
    dist[n] = 0;
    push(h(xi, yi), n);
  }

  const blockedPoint = (x: number, y: number) => {
    const p = { x: gx[x], y: gy[y] };
    if (obstacles.some((r) => insideRect(p, r))) return true;
    return false;
  };
  // Start/end grid points are allowed even if an obstacle covers them (the
  // endpoints sit on handle edges of the excluded source/target boxes).
  const isStartCell = (x: number, y: number) => x === xi && y === yi;
  const isEndCell = (x: number, y: number) => x === tx && y === ty;

  let goal = -1;
  let goalBest = Infinity;
  while (heap.length > 0) {
    const cur = pop();
    if (!cur) break;
    const node = cur.node;
    if (cur.f >= goalBest) break;
    const d = node % 4;
    const cell = (node - d) / 4;
    const y = Math.floor(cell / nx);
    const x = cell % nx;
    if (x === tx && y === ty) {
      goalBest = cur.f;
      goal = node;
      continue;
    }
    const c = dist[node];
    for (let nd = 0; nd < 4; nd += 1) {
      const nxp = x + DX[nd];
      const nyp = y + DY[nd];
      if (nxp < 0 || nyp < 0 || nxp >= nx || nyp >= ny) continue;
      if (!isStartCell(nxp, nyp) && !isEndCell(nxp, nyp) && blockedPoint(nxp, nyp)) continue;
      // Do not enter an obstacle cell when we can be inside start/end only.
      const a = { x: gx[x], y: gy[y] };
      const b = { x: gx[nxp], y: gy[nyp] };
      // Moving out of an obstacle-free cell must not cut through a rect.
      if (!(isStartCell(x, y) || isStartCell(nxp, nyp))) {
        if (obstacles.some((r) => segmentHitsRect(a, b, r))) continue;
      }
      let cost = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      if (nd !== d) cost += bendPenalty;
      if (existingSegments.length > 0 && crossesSegment(a, b, existingSegments)) cost += crossingPenalty;
      const nNode = idx(nxp, nyp, nd);
      const nDist = c + cost;
      if (nDist < dist[nNode]) {
        dist[nNode] = nDist;
        prev[nNode] = node;
        push(nDist + h(nxp, nyp), nNode);
      }
    }
  }

  if (goal < 0) {
    // Try a direct elbow as a last resort (keeps routing resilient).
    const elbow: Pt[] = [{ ...start }, { x: end.x, y: start.y }, { ...end }];
    const hits = obstacles.some((r) => segmentHitsRect(elbow[0], elbow[1], r) || segmentHitsRect(elbow[1], elbow[2], r));
    if (!hits) return elbow;
    const elbow2: Pt[] = [{ ...start }, { x: start.x, y: end.y }, { ...end }];
    const hits2 = obstacles.some((r) => segmentHitsRect(elbow2[0], elbow2[1], r) || segmentHitsRect(elbow2[1], elbow2[2], r));
    return hits2 ? null : elbow2;
  }

  const pts: Pt[] = [];
  let cur = goal;
  while (cur >= 0) {
    const d = cur % 4;
    const cell = (cur - d) / 4;
    const y = Math.floor(cell / nx);
    const x = cell % nx;
    pts.push({ x: gx[x], y: gy[y] });
    cur = prev[cur];
  }
  pts.reverse();
  // Drop the extra seed duplicates at the start (same point, different dir).
  const out: Pt[] = [];
  for (const p of pts) {
    if (out.length === 0 || Math.abs(p.x - out[out.length - 1].x) > 0.5 || Math.abs(p.y - out[out.length - 1].y) > 0.5) {
      out.push(p);
    }
  }
  return out;
}

/** Collapse collinear points that continue in the same direction (keep spurs). */
export function simplify(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const sameX = a.x === b.x && b.x === p.x;
      const sameY = a.y === b.y && b.y === p.y;
      const continues =
        (sameX && (b.y - a.y) * (p.y - b.y) > 0) || (sameY && (b.x - a.x) * (p.x - b.x) > 0);
      if (continues) {
        out[out.length - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

/* ---------------- SVG path ---------------- */

/** Build an SVG path with rounded 90° corners from an orthogonal point list. */
export function pointsToPath(points: Pt[], radius: number = DEFAULT_RADIUS): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  const r = radius;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
    const rr = Math.min(r, inLen / 2, outLen / 2);
    if (rr < 0.5) {
      d += ` L ${cur.x} ${cur.y}`;
      continue;
    }
    const inDir = { x: (cur.x - prev.x) / (inLen || 1), y: (cur.y - prev.y) / (inLen || 1) };
    const outDir = { x: (next.x - cur.x) / (outLen || 1), y: (next.y - cur.y) / (outLen || 1) };
    const c1 = { x: cur.x - inDir.x * rr, y: cur.y - inDir.y * rr };
    const c2 = { x: cur.x + outDir.x * rr, y: cur.y + outDir.y * rr };
    d += ` L ${c1.x} ${c1.y} Q ${cur.x} ${cur.y} ${c2.x} ${c2.y}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

/** Point at the middle of the polyline (used to anchor wire labels). */
export function midpointOf(points: Pt[]): Pt {
  if (points.length === 0) return { x: 0, y: 0 };
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
  }
  let remaining = total / 2;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (remaining <= len) {
      const t = len === 0 ? 0 : remaining / len;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= len;
  }
  return points[points.length - 1];
}

/* ---------------- crossings / bridges ---------------- */

export interface WireGeometryInput {
  id: string;
  start: Pt;
  end: Pt;
  obstacles: Rect[];
  waypoints?: Pt[];
}

/**
 * Route every wire with A*, feeding each route's segments back into the
 * crossing penalty for later wires, then insert bridge hops where wires cross.
 * Routes are cached by a geometry key so moving one node only recomputes the
 * edges that touch it or whose obstacles changed.
 */
export function routeAllEdges(
  inputs: WireGeometryInput[],
  cache: Map<string, { key: string; routed: RoutedEdge }>,
  opts: RouteOptions = {},
): Map<string, RoutedEdge> {
  const radius = opts.radius ?? DEFAULT_RADIUS;
  const routed = new Map<string, RoutedEdge>();
  const segments: Segment[] = [];

  for (const input of inputs) {
    const key = geometryKey(input);
    const cached = cache.get(input.id);
    let pts: Pt[];
    const waypoints = input.waypoints ?? [];
    if (cached && cached.key === key) {
      pts = cached.routed.points;
    } else {
      const fresh = routeOrthogonal(input.start, input.end, input.obstacles, waypoints, opts, segments) ?? elbow(input.start, input.end);
      pts = fresh;
      cache.set(input.id, {
        key,
        routed: {
          points: pts,
          path: pointsToPath(pts, radius),
          labelX: midpointOf(pts).x,
          labelY: midpointOf(pts).y,
          viaWaypoints: waypoints.length > 0,
        },
      });
    }
    routed.set(input.id, cache.get(input.id)!.routed);
    for (let i = 1; i < pts.length; i += 1) segments.push({ a: pts[i - 1], b: pts[i] });
  }

  // Bridge hops: for each pair of edges, where their segments cross, the later
  // edge hops over the earlier one (a small rectangular detour).
  const ids = inputs.map((i) => i.id);
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const under = routed.get(ids[i]);
      const over = routed.get(ids[j]);
      if (!under || !over) continue;
      const hopped = addHops(over.points, under.points);
      if (hopped) {
        routed.set(ids[j], {
          ...over,
          points: hopped,
          path: pointsToPath(hopped, radius),
          labelX: midpointOf(hopped).x,
          labelY: midpointOf(hopped).y,
        });
      }
    }
  }
  // Keep the cache in sync with bridged geometry so unchanged frames stay stable.
  for (const [id, r] of routed) {
    const entry = cache.get(id);
    if (entry) entry.routed = r;
  }
  return routed;
}

const HOP = 7;

/**
 * Insert hop detours into `over` where its horizontal segments cross vertical
 * segments of `under` (and vice versa for vertical-over-horizontal). Returns a
 * new point list, or null when there are no crossings.
 */
export function addHops(over: Pt[], under: Pt[]): Pt[] | null {
  const crossings: { segIdx: number; x: number; y: number; horizontal: boolean }[] = [];
  for (let i = 1; i < over.length; i += 1) {
    const a = over[i - 1];
    const b = over[i];
    const overHorizontal = a.y === b.y;
    for (let j = 1; j < under.length; j += 1) {
      const c = under[j - 1];
      const d = under[j];
      const underHorizontal = c.y === d.y;
      if (overHorizontal === underHorizontal) continue;
      if (overHorizontal) {
        const y = a.y;
        const x = c.x;
        if (x > Math.min(a.x, b.x) + 3 && x < Math.max(a.x, b.x) - 3 && y > Math.min(c.y, d.y) && y < Math.max(c.y, d.y)) {
          crossings.push({ segIdx: i, x, y, horizontal: true });
        }
      } else {
        const x = a.x;
        const y = c.y;
        if (y > Math.min(a.y, b.y) + 3 && y < Math.max(a.y, b.y) - 3 && x > Math.min(c.x, d.x) && x < Math.max(c.x, d.x)) {
          crossings.push({ segIdx: i, x, y, horizontal: false });
        }
      }
    }
  }
  if (crossings.length === 0) return null;
  // Process per segment, sorted along the segment's direction.
  const bySeg = new Map<number, typeof crossings>();
  for (const c of crossings) {
    const list = bySeg.get(c.segIdx) ?? [];
    list.push(c);
    bySeg.set(c.segIdx, list);
  }
  const out: Pt[] = [over[0]];
  for (let i = 1; i < over.length; i += 1) {
    const a = over[i - 1];
    const b = over[i];
    const list = bySeg.get(i);
    if (!list || list.length === 0) {
      out.push(b);
      continue;
    }
    const horizontal = a.y === b.y;
    const forward = horizontal ? b.x > a.x : b.y > a.y;
    list.sort((p, q) => (horizontal ? p.x - q.x : p.y - q.y) * (forward ? 1 : -1));
    for (const c of list) {
      if (horizontal) {
        out.push({ x: c.x - HOP, y: c.y });
        out.push({ x: c.x - HOP, y: c.y - HOP });
        out.push({ x: c.x + HOP, y: c.y - HOP });
        out.push({ x: c.x + HOP, y: c.y });
      } else {
        out.push({ x: c.x, y: c.y - HOP });
        out.push({ x: c.x + HOP, y: c.y - HOP });
        out.push({ x: c.x + HOP, y: c.y + HOP });
        out.push({ x: c.x, y: c.y + HOP });
      }
    }
    out.push(b);
  }
  return out;
}

function elbow(a: Pt, b: Pt): Pt[] {
  const midX = a.x + 28;
  if (b.x > midX + 12) {
    return simplify([a, { x: midX, y: a.y }, { x: midX, y: b.y }, b]);
  }
  return simplify([a, { x: midX, y: a.y }, { x: midX, y: b.y }, b]);
}

function geometryKey(input: WireGeometryInput): string {
  const r = (n: number) => Math.round(n);
  return [
    r(input.start.x),
    r(input.start.y),
    r(input.end.x),
    r(input.end.y),
    ...(input.waypoints ?? []).flatMap((w) => [r(w.x), r(w.y)]),
    ...input.obstacles.map((o) => `${r(o.x)},${r(o.y)},${r(o.w)},${r(o.h)}`),
  ].join('|');
}
