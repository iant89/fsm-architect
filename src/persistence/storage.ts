/**
 * Persistence layer (spec §15.8).
 *
 * v1 uses versioned localStorage keys with Zod validation on read.
 * The API (load/save graph, progress, settings) is storage-agnostic so an
 * IndexedDB backend can drop in later without touching callers.
 */

import { z } from 'zod';
import type { EditorGraph } from '../fsm/model/types';
import { idbSet } from './idb';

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
  // Mirror into IndexedDB when available (best-effort, async) (§15.8).
  void idbSet('graphs', `graph:${key}:v1`, graph);
}

export function clearGraph(key: GraphKey): void {
  try {
    localStorage.removeItem(`fsm-architect:graph:${key}:v1`);
  } catch {
    /* ignore */
  }
  void idbSet('graphs', `graph:${key}:v1`, null);
}

/* ---------------- campaign progress ---------------- */

export interface LevelProgress {
  bestScore: number;
  medal: string;
  passed: boolean;
  hintsUsed: number;
}

/** A single recorded submission in the performance history (§12.6). */
export interface HistoryEntry {
  at: number; // epoch ms
  score: number;
  medal: string;
  passed: boolean;
  hintsUsed: number;
}

export interface Progress {
  levels: Record<number, LevelProgress>;
  /** Most recent submissions across the campaign (capped at 40). */
  history: HistoryEntry[];
  /** Achievement ids unlocked so far (§12.6). */
  achievements: string[];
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
  history: z
    .array(
      z.object({
        at: z.number(),
        score: z.number(),
        medal: z.string(),
        passed: z.boolean(),
        hintsUsed: z.number(),
      }),
    )
    .optional(),
  achievements: z.array(z.string()).optional(),
});

export function loadProgress(): Progress {
  const parsed = readJSON('fsm-architect:progress:v1', progressSchema);
  if (!parsed) return { levels: {}, history: [], achievements: [] };
  return {
    levels: parsed.levels as Progress['levels'],
    history: parsed.history ?? [],
    achievements: parsed.achievements ?? [],
  };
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
  progress.history = [
    ...(progress.history ?? []),
    { at: Date.now(), score, medal, passed, hintsUsed },
  ].slice(-40);
  const unlocked = computeAchievements(progress);
  progress.achievements = [...new Set([...(progress.achievements ?? []), ...unlocked])];
  writeJSON('fsm-architect:progress:v1', progress);
  return progress;
}

/** Achievement catalogue (spec §12.6). Evaluated after every recorded result. */
export interface AchievementDef {
  id: string;
  label: string;
  description: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-pass', label: 'First Certification', description: 'Pass your first level.' },
  { id: 'ten-levels', label: 'Certified Operator', description: 'Pass 10 levels.' },
  { id: 'fifty-levels', label: 'Senior Engineer', description: 'Pass 50 levels.' },
  { id: 'campaign-clear', label: 'Master Architect', description: 'Pass all 100 levels.' },
  { id: 'perfect-score', label: 'Flawless Inspection', description: 'Earn a 1,000-point score.' },
  { id: 'no-hints', label: 'Unaided', description: 'Pass 10 levels without using any hint.' },
  { id: 'no-hint-streak', label: 'Clean Desk', description: 'Pass 25 levels without using any hint.' },
  { id: 'all-excellent', label: 'Excellence Streak', description: 'Earn Excellent or better on 20 levels.' },
];

function computeAchievements(progress: Progress): string[] {
  const unlocked: string[] = [];
  const entries = Object.values(progress.levels);
  const passed = entries.filter((l) => l.passed).length;
  const hintFree = entries.filter((l) => l.passed && l.hintsUsed === 0).length;
  const excellent = entries.filter((l) => l.passed && l.bestScore >= 850).length;
  if (passed >= 1) unlocked.push('first-pass');
  if (passed >= 10) unlocked.push('ten-levels');
  if (passed >= 50) unlocked.push('fifty-levels');
  if (passed >= 100) unlocked.push('campaign-clear');
  if (entries.some((l) => l.bestScore >= 1000)) unlocked.push('perfect-score');
  if (hintFree >= 10) unlocked.push('no-hints');
  if (hintFree >= 25) unlocked.push('no-hint-streak');
  if (excellent >= 20) unlocked.push('all-excellent');
  return unlocked;
}

/** Wipe all campaign progress (used by the cheat menu). */
export function resetProgress(): void {
  writeJSON('fsm-architect:progress:v1', { levels: {}, history: [], achievements: [] });
}

export function isLevelUnlocked(progress: Progress, levelId: number): boolean {
  if (levelId <= 1) return true;
  return progress.levels[levelId - 1]?.passed ?? false;
}

/* ---------------- settings ---------------- */

export type CanvasTheme = 'ivory' | 'drafting' | 'blueprint' | 'slate';

export interface Settings {
  sound: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  textScale: number; // 0.9–1.5 (spec §5.6 scalable text)
  theme: CanvasTheme; // cosmetic canvas skin (§12.6)
}

const settingsSchema = z.object({
  sound: z.boolean(),
  reducedMotion: z.boolean(),
  highContrast: z.boolean().optional(),
  textScale: z.number().optional(),
  theme: z.enum(['ivory', 'drafting', 'blueprint', 'slate']).optional(),
});

function normalizeSettings(s: z.infer<typeof settingsSchema>): Settings {
  return {
    sound: s.sound,
    reducedMotion: s.reducedMotion,
    highContrast: s.highContrast === true,
    textScale: typeof s.textScale === 'number' && s.textScale >= 0.8 && s.textScale <= 1.6 ? s.textScale : 1,
    theme: s.theme ?? 'ivory',
  };
}

export function loadSettings(): Settings {
  const stored = readJSON('fsm-architect:settings:v1', settingsSchema);
  if (stored) return normalizeSettings(stored);
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prefersContrast =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-contrast: more)').matches;
  return { sound: true, reducedMotion: prefersReduced, highContrast: prefersContrast, textScale: 1, theme: 'ivory' };
}

export function saveSettings(settings: Settings): void {
  writeJSON('fsm-architect:settings:v1', settings);
}

/* ---------------- sandbox catalogs (§4.2) ---------------- */

const payloadFieldSchema = z.object({
  name: z.string(),
  label: z.string(),
  type: z.enum(['number', 'boolean', 'enum']),
  values: z.array(z.string()).optional(),
});

const sandboxCatalogsSchema = z.object({
  events: z.array(z.object({
    name: z.string(),
    label: z.string(),
    payloadFields: z.array(payloadFieldSchema).optional(),
  })),
  outputs: z.array(z.object({
    name: z.string(),
    label: z.string(),
    initial: z.boolean(),
  })),
  variables: z.array(z.object({
    name: z.string(),
    label: z.string(),
    type: z.enum(['number', 'boolean', 'enum']),
    initial: z.union([z.number(), z.boolean(), z.string()]),
    min: z.number().optional(),
    max: z.number().optional(),
    values: z.array(z.string()).optional(),
  })),
});

export type SandboxCatalogs = z.infer<typeof sandboxCatalogsSchema>;

export function loadSandboxCatalogs(): SandboxCatalogs | null {
  return readJSON('fsm-architect:sandbox-catalogs:v1', sandboxCatalogsSchema);
}

export function saveSandboxCatalogs(catalogs: SandboxCatalogs): void {
  writeJSON('fsm-architect:sandbox-catalogs:v1', catalogs);
}

export function clearSandboxCatalogs(): void {
  try {
    localStorage.removeItem('fsm-architect:sandbox-catalogs:v1');
  } catch {
    /* ignore */
  }
}

/* ---------------- hint usage (§14.1) ---------------- */

export type HintUsage = Record<string, number>; // level id → highest hint level unlocked

const hintUsageSchema = z.record(z.string(), z.number());

export function loadHintUsage(): HintUsage {
  return readJSON('fsm-architect:hint-usage:v1', hintUsageSchema) ?? {};
}

export function saveHintUsage(usage: HintUsage): void {
  writeJSON('fsm-architect:hint-usage:v1', usage);
}

/* ---------------- last failure record (§11.5 replay) ---------------- */

export interface FailureRecord {
  levelId: number;
  scenarioName: string;
  events: { at: number; event: string; payload?: Record<string, unknown> }[];
  failedAt: number; // epoch ms
}

const failureRecordSchema = z.object({
  levelId: z.number(),
  scenarioName: z.string(),
  events: z.array(z.object({
    at: z.number(),
    event: z.string(),
    payload: z.record(z.string(), z.unknown()).optional(),
  })),
  failedAt: z.number(),
});

export function loadFailureRecord(levelId: number): FailureRecord | null {
  const rec = readJSON(`fsm-architect:failure:${levelId}:v1`, failureRecordSchema);
  return rec ? (rec as FailureRecord) : null;
}

export function saveFailureRecord(rec: FailureRecord): void {
  writeJSON(`fsm-architect:failure:${rec.levelId}:v1`, rec);
}

export function clearFailureRecord(levelId: number): void {
  try {
    localStorage.removeItem(`fsm-architect:failure:${levelId}:v1`);
  } catch {
    /* ignore */
  }
}

/* ---------------- canvas groups & bookmarks (§7.1) ---------------- */

const groupsSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    nodeIds: z.array(z.string()),
    color: z.string().optional(),
  }),
);

const bookmarksSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    x: z.number(),
    y: z.number(),
    zoom: z.number(),
  }),
);

export function loadGroups(key: GraphKey): { id: string; name: string; nodeIds: string[]; color?: string }[] {
  return readJSON(`fsm-architect:groups:${key}:v1`, groupsSchema) ?? [];
}

export function saveGroups(key: GraphKey, groups: unknown): void {
  writeJSON(`fsm-architect:groups:${key}:v1`, groups);
}

export function loadBookmarks(key: GraphKey): { id: string; name: string; x: number; y: number; zoom: number }[] {
  return readJSON(`fsm-architect:bookmarks:${key}:v1`, bookmarksSchema) ?? [];
}

export function saveBookmarks(key: GraphKey, bookmarks: unknown): void {
  writeJSON(`fsm-architect:bookmarks:${key}:v1`, bookmarks);
}
