import { describe, expect, it } from 'vitest';
import { idbAvailable, idbGet, idbSet, migrateFromLocalStorage } from './idb';

describe('IndexedDB layer (§15.8)', () => {
  it('reports unavailability cleanly in node and no-ops without throwing', async () => {
    expect(idbAvailable()).toBe(false);
    expect(await idbGet('graphs', 'sandbox')).toBeNull();
    expect(await idbSet('graphs', 'sandbox', {})).toBe(false);
    expect(await migrateFromLocalStorage([{ store: 'graphs', key: 'sandbox', legacyKey: 'x' }])).toBe(0);
  });
});
