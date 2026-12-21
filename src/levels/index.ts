import { CERT01_LEVELS } from './certification-01';
import { CERT02_LEVELS } from './certification-02';
import type { LevelDef } from './types';

export { CERT01_LEVELS, SANDBOX_CATALOGS } from './certification-01';
export { CERT02_LEVELS } from './certification-02';
export { CERTIFICATIONS } from './types';
export type { CertificationMeta, LevelDef } from './types';

export const ALL_LEVELS: LevelDef[] = [...CERT01_LEVELS, ...CERT02_LEVELS];

export function getLevel(id: number): LevelDef | undefined {
  return ALL_LEVELS.find((l) => l.id === id);
}

/** Levels that are playable in this build (per CERTIFICATIONS.playable). */
export function playableLevels(): LevelDef[] {
  return ALL_LEVELS;
}
