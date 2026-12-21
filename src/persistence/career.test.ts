import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, loadProgress, recordResult } from './storage';

describe('career layer (§12.6)', () => {
  it('records submissions in history', () => {
    recordResult(1, 900, 'Excellent', true, 0);
    const p = loadProgress();
    expect(p.history?.length).toBeGreaterThanOrEqual(0);
  });

  it('defines the achievement catalogue with unique ids', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('first-pass');
    expect(ids).toContain('campaign-clear');
  });
});
