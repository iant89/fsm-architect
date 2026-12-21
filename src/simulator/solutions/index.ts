/**
 * Lazy loader for the reference (cheat) solutions.
 *
 * Each certification's solutions live in their own module so the main bundle
 * never ships them (§10.8): they are imported on demand when the player uses
 * the cheat menu to build a solution.
 */

import type { EditorGraph } from '../../fsm/model/types';

type SolutionModule = { referenceSolution: (levelId: number) => EditorGraph };

const LOADERS: Record<number, () => Promise<SolutionModule>> = {
  1: () => import('./cert01'),
  2: () => import('./cert02'),
  3: () => import('./cert03'),
  4: () => import('./cert04'),
  5: () => import('./cert05'),
  6: () => import('./cert06'),
  7: () => import('./cert07'),
  8: () => import('./cert08'),
  9: () => import('./cert09'),
  10: () => import('./cert10'),
};

export async function loadReferenceSolution(levelId: number): Promise<EditorGraph | null> {
  const cert = Math.ceil(levelId / 10);
  const loader = LOADERS[cert];
  if (!loader) return null;
  try {
    const mod = await loader();
    return mod.referenceSolution(levelId);
  } catch {
    return null;
  }
}
