import { describe, expect, it } from 'vitest';
import { ALL_LEVELS } from './index';

/**
 * Spec §12.4: hints never prescribe node placement or exact wiring. This
 * guards the authored campaign against wiring-prescriptive language creeping
 * back into the three hint levels.
 */
const PRESCRIPTIVE = [
  /\bconnect\b/i,
  /\bwire\b/i,
  /\bdraw\b/i,
  /\bdrag\b/i,
  /\bplace (a|the) (node|state|condition|action)\b/i,
  /\badd (a|the) (node|state|condition|action)\b/i,
  /\bput (a|the) (node|state|condition|action)\b/i,
  /\broute the (true|false) branch\b/i,
  /→/,
  /->/,
];

describe('level hints (§12.4)', () => {
  it('every level has exactly three non-empty hint levels', () => {
    for (const l of ALL_LEVELS) {
      expect(l.hints, `level ${l.id}`).toHaveLength(3);
      for (const h of l.hints) expect(h.trim().length, `level ${l.id}`).toBeGreaterThan(10);
    }
  });

  it('no hint prescribes exact wiring or node placement', () => {
    for (const l of ALL_LEVELS) {
      for (const h of l.hints) {
        for (const re of PRESCRIPTIVE) {
          expect(re.test(h), `level ${l.id} hint "${h}" matched ${re}`).toBe(false);
        }
      }
    }
  });
});
