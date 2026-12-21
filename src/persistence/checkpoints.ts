/**
 * Autosave trace checkpoints (spec §15.8).
 *
 * Stores a compact checkpoint of the last verification per level in
 * IndexedDB (falling back to nothing when unavailable): score, medal,
 * timestamp, and the per-scenario run summary. Lets the player resume
 * inspection of their last result after reloading the app.
 */

import { idbGet, idbSet, idbAvailable } from './idb';

export interface TraceCheckpoint {
  levelId: number;
  score: number;
  medal: string;
  passed: boolean;
  at: number;
  scenarioCount: number;
}

const keyFor = (levelId: number) => `checkpoint:${levelId}:v1`;

export async function saveCheckpoint(cp: TraceCheckpoint): Promise<boolean> {
  if (!idbAvailable()) return false;
  return idbSet('traces', keyFor(cp.levelId), cp);
}

export async function loadCheckpoint(levelId: number): Promise<TraceCheckpoint | null> {
  if (!idbAvailable()) return null;
  return idbGet<TraceCheckpoint>('traces', keyFor(levelId));
}

export async function clearCheckpoint(levelId: number): Promise<void> {
  if (!idbAvailable()) return;
  await idbSet('traces', keyFor(levelId), null);
}
