import { CERT01_LEVELS } from './certification-01';
import { CERT02_LEVELS } from './certification-02';
import { CERT03_LEVELS } from './certification-03';
import { CERT04_LEVELS } from './certification-04';
import { CERT05_LEVELS } from './certification-05';
import { CERT06_LEVELS } from './certification-06';
import { CERT07_LEVELS } from './certification-07';
import { CERT08_LEVELS } from './certification-08';
import { CERT09_LEVELS } from './certification-09';
import { CERT10_LEVELS } from './certification-10';
import { defaultDifficultyForCertification, type LevelDef } from './types';

export { CERT01_LEVELS, SANDBOX_CATALOGS } from './certification-01';
export { CERT02_LEVELS } from './certification-02';
export { CERT03_LEVELS } from './certification-03';
export { CERT04_LEVELS } from './certification-04';
export { CERT05_LEVELS } from './certification-05';
export { CERT06_LEVELS } from './certification-06';
export { CERT07_LEVELS } from './certification-07';
export { CERT08_LEVELS } from './certification-08';
export { CERT09_LEVELS } from './certification-09';
export { CERT10_LEVELS } from './certification-10';
export { CERTIFICATIONS } from './types';
export { defaultDifficultyForCertification, difficultyOf } from './types';
export type { CertificationMeta, Difficulty, LevelDef } from './types';

export const ALL_LEVELS: LevelDef[] = [...CERT01_LEVELS, ...CERT02_LEVELS, ...CERT03_LEVELS, ...CERT04_LEVELS, ...CERT05_LEVELS, ...CERT06_LEVELS, ...CERT07_LEVELS, ...CERT08_LEVELS, ...CERT09_LEVELS, ...CERT10_LEVELS].map(
  (level) => ({
    ...level,
    difficulty: level.difficulty ?? defaultDifficultyForCertification(level.certification),
  }),
);

export function getLevel(id: number): LevelDef | undefined {
  return ALL_LEVELS.find((l) => l.id === id);
}

/** Levels that are playable in this build (per CERTIFICATIONS.playable). */
export function playableLevels(): LevelDef[] {
  return ALL_LEVELS;
}
