/**
 * Glue between the editor store and the orthogonal A* router (spec §7.4/§7.5).
 *
 * Computes every wire's route from live node boxes (inflated as obstacles),
 * caches results by geometry key, and exposes the routes through a tiny
 * subscribable store so each memoised wire component only re-renders when
 * its own path changes.
 */

import { create } from 'zustand';
import type { FEdge, FNode } from './store';
import { routeAllEdges, type Pt, type Rect, type RoutedEdge, type WireGeometryInput } from './router';

export const NODE_W = 198;
export const NODE_H = 72;

export interface WireRoutesState {
  routes: Record<string, RoutedEdge>;
  setRoutes: (routes: Record<string, RoutedEdge>) => void;
}

export const useWireRoutes = create<WireRoutesState>()((set) => ({
  routes: {},
  setRoutes: (routes) => set({ routes }),
}));

const cache = new Map<string, { key: string; routed: RoutedEdge }>();

function nodeRect(n: FNode): Rect {
  const w = (n.measured?.width ?? n.width ?? NODE_W) as number;
  const h = (n.measured?.height ?? n.height ?? NODE_H) as number;
  return { x: n.position.x, y: n.position.y, w, h };
}

function handlePoints(n: FNode): { left: Pt; right: Pt } {
  const r = nodeRect(n);
  return {
    left: { x: r.x, y: r.y + r.h / 2 },
    right: { x: r.x + r.w, y: r.y + r.h / 2 },
  };
}

/** Build the router input list for the current graph. */
export function buildRouteInputs(nodes: FNode[], edges: FEdge[]): WireGeometryInput[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const inputs: WireGeometryInput[] = [];
  for (const e of edges) {
    const s = byId.get(e.source);
    const t = byId.get(e.target);
    if (!s || !t) continue;
    const sp = handlePoints(s);
    const tp = handlePoints(t);
    const obstacles: Rect[] = [];
    for (const n of nodes) {
      if (n.id === e.source || n.id === e.target) continue;
      obstacles.push(nodeRect(n));
    }
    inputs.push({
      id: e.id,
      start: sp.right,
      end: tp.left,
      obstacles,
      waypoints: e.data?.waypoints ?? [],
    });
  }
  return inputs;
}

/** Recompute routes (cached) and push into the wire-route store. */
export function refreshRoutes(nodes: FNode[], edges: FEdge[]): void {
  const inputs = buildRouteInputs(nodes, edges);
  // Evict cache entries for removed edges
  const ids = new Set(inputs.map((i) => i.id));
  for (const key of [...cache.keys()]) if (!ids.has(key)) cache.delete(key);

  const routed = routeAllEdges(inputs, cache);
  const record: Record<string, RoutedEdge> = {};
  for (const [id, r] of routed) record[id] = r;
  const cur = useWireRoutes.getState().routes;
  if (sameRoutes(cur, record)) return;
  useWireRoutes.getState().setRoutes(record);
}

function sameRoutes(a: Record<string, RoutedEdge>, b: Record<string, RoutedEdge>): boolean {
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (const k of bk) {
    if (!a[k] || a[k].path !== b[k].path) return false;
  }
  return true;
}

/** Test hook: drop the module cache. */
export function clearRouteCache(): void {
  cache.clear();
}
