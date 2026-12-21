/**
 * Persistence layer (spec §15.8).
 *
 * v1 uses versioned localStorage keys with Zod validation on read.
 * The API (load/save graph, progress, settings) is storage-agnostic so an
 * IndexedDB backend can drop in later without touching callers.
 */

import { z } from 'zod';
import type { EditorGraph } from '../fsm/model/types';

const nodeKind = z.enum(['start', 'state', 'condition', 'action', 'end']);

const graphSchema = z.object({
  version: z.literal(1),
  nodes: z.array(
    z.object({
      id: z.string(),
      type: nodeKind,
      position: z.object({ x: z.number(), y: z.number() }),
      data: z.object({ kind: nodeKind, name: z.string() }).passthrough(),
    }),
  ),
  edges: z.array(
    z
      .object({
        id: z.string(),
        source: z.string(),
        target: z.string(),
        sourceHandle: z.union([z.string(), z.null()]).optional(),
        targetHandle: z.union([z.string(), z.null()]).optional(),
      })
      .passthrough(),
  ),
});

function readJSON<T>(key: string, schema: z.ZodType<T>): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return schema.parse(JSON.parse(raw));
  } catch {
    return null; // corrupted / old version → caller falls back to defaults
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full/unavailable — autosave is best-effort in v1 */
  }
}

/* ---------------- graphs ---------------- */

export type GraphKey = string; // `level:1` … `sandbox`

export function loadGraph(key: GraphKey): EditorGraph | null {
  const parsed = readJSON(`fsm-architect:graph:${key}:v1`, graphSchema);
  if (!parsed) return null;
  return parsed as unknown as EditorGraph;
}

export function saveGraph(key: GraphKey, graph: EditorGraph): void {
  writeJSON(`fsm-architect:graph:${key}:v1`, graph);
}

export function clearGraph(key: GraphKey): void {
  try {
    localStorage.removeItem(`fsm-architect:graph:${key}:v1`);
  } catch {
    /* ignore */
  }
}

/* ---------------- campaign progress ---------------- */

export interface LevelProgress {
  bestScore: number;
  medal: string;
  passed: boolean;
  hintsUsed: number;
}

export interface Progress {
  levels: Record<number, LevelProgress>;
}

const progressSchema = z.object({
  levels: z.record(
    z.string(),
    z.object({
      bestScore: z.number(),
      medal: z.string(),
      passed: z.boolean(),
      hintsUsed: z.number(),
    }),
  ),
});

export function loadProgress(): Progress {
  return readJSON('fsm-architect:progress:v1', progressSchema) ?? { levels: {} };
}

export function recordResult(
  levelId: number,
  score: number,
  medal: string,
  passed: boolean,
  hintsUsed: number,
): Progress {
  const progress = loadProgress();
  const prev = progress.levels[levelId];
  const next: LevelProgress = {
    bestScore: Math.max(prev?.bestScore ?? 0, score),
    medal: score >= (prev?.bestScore ?? 0) ? medal : (prev?.medal ?? medal),
    passed: (prev?.passed ?? false) || passed,
    hintsUsed: Math.max(prev?.hintsUsed ?? 0, hintsUsed),
  };
  progress.levels[levelId] = next;
  writeJSON('fsm-architect:progress:v1', progress);
  return progress;
}

export function isLevelUnlocked(progress: Progress, levelId: number): boolean {
  if (levelId <= 1) return true;
  return progress.levels[levelId - 1]?.passed ?? false;
}

/* ---------------- settings ---------------- */

export interface Settings {
  sound: boolean;
  reducedMotion: boolean;
}

const settingsSchema = z.object({
  sound: z.boolean(),
  reducedMotion: z.boolean(),
});

export function loadSettings(): Settings {
  const stored = readJSON('fsm-architect:settings:v1', settingsSchema);
  if (stored) return stored;
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { sound: true, reducedMotion: prefersReduced };
}

export function saveSettings(settings: Settings): void {
  writeJSON('fsm-architect:settings:v1', settings);
}
