/**
 * Cheat menu state (developer / accessibility-style helpers).
 *
 * Persisted separately from the regular settings so enabling cheats is an
 * explicit, easily reversible opt-in. All gameplay entries in the cheat menu
 * are gated: by default each cheat can be used `LIMITED_USES` times per
 * session; enabling "Unlimited" removes the cap, the hint-medal penalty, and
 * marks the save as cheated.
 */

import { create } from 'zustand';

export type CheatId = 'buildSolution' | 'passLevel' | 'unlockAll' | 'revealHints' | 'resetProgress';

export const LIMITED_USES = 3;

export interface CheatFlags {
  /** Master switch: every cheat is free and repeatable. */
  unlimited: boolean;
  /** Show the cheat indicator badge in the top bar. */
  showBadge: boolean;
}

const STORAGE_KEY = 'fsm-architect:cheats:v1';

function loadFlags(): CheatFlags {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { unlimited: false, showBadge: true };
    const parsed = JSON.parse(raw) as Partial<CheatFlags>;
    return { unlimited: parsed.unlimited === true, showBadge: parsed.showBadge !== false };
  } catch {
    return { unlimited: false, showBadge: true };
  }
}

function saveFlags(flags: CheatFlags): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(flags));
  } catch {
    /* storage unavailable — cheats stay session-only */
  }
}

const usage: Record<CheatId, number> = {
  buildSolution: 0,
  passLevel: 0,
  unlockAll: 0,
  revealHints: 0,
  resetProgress: 0,
};

interface CheatState extends CheatFlags {
  /** Open/closed state of the cheat menu overlay. */
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  setUnlimited: (unlimited: boolean) => void;
  setShowBadge: (show: boolean) => void;
  /** Re-read usage counters so the UI can display remaining uses. */
  version: number;
}

export const useCheatStore = create<CheatState>()((set, get) => {
  const initial = loadFlags();
  return {
    ...initial,
    open: false,
    version: 0,
    setOpen: (open) => set({ open }),
    toggleOpen: () => set({ open: !get().open }),
    setUnlimited: (unlimited) => {
      const next = { unlimited, showBadge: get().showBadge };
      saveFlags(next);
      set({ unlimited, version: get().version + 1 });
    },
    setShowBadge: (showBadge) => {
      const next = { unlimited: get().unlimited, showBadge };
      saveFlags(next);
      set({ showBadge });
    },
  };
});

export function getCheatFlags(): CheatFlags {
  const s = useCheatStore.getState();
  return { unlimited: s.unlimited, showBadge: s.showBadge };
}

export function cheatUsesLeft(id: CheatId): number {
  if (getCheatFlags().unlimited) return Infinity;
  return Math.max(0, LIMITED_USES - usage[id]);
}

/** Returns true if the cheat may be used now (and counts the use). */
export function consumeCheat(id: CheatId): boolean {
  if (getCheatFlags().unlimited) {
    usage[id] += 1;
    useCheatStore.setState((s) => ({ version: s.version + 1 }));
    return true;
  }
  if (usage[id] >= LIMITED_USES) return false;
  usage[id] += 1;
  useCheatStore.setState((s) => ({ version: s.version + 1 }));
  return true;
}

/** Reset the per-session usage counters (test helper). */
export function resetCheatUsage(): void {
  for (const key of Object.keys(usage) as CheatId[]) usage[key] = 0;
  useCheatStore.setState((s) => ({ version: s.version + 1 }));
}
