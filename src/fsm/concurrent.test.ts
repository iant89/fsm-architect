import { describe, expect, it } from 'vitest';
import { compileGraph } from './compiler/compile';
import type { Catalogs, EditorGraph, FSMAction } from './model/types';
import { runCluster } from './runtime/concurrent';
import { E, G, N, setOut } from '../test-helpers';

const catalogs: Catalogs = {
  events: [
    { name: 'go', label: 'Go' },
    { name: 'done', label: 'Done' },
  ],
  outputs: [{ name: 'busy', label: 'Busy', initial: false }],
  variables: [],
};

const reserve = (resource: string): FSMAction => ({ kind: 'reserveResource', resource });
const release = (resource: string): FSMAction => ({ kind: 'releaseResource', resource });

function user(): EditorGraph {
  return G(
    [
      N.start(),
      N.state('idle', 'Idle'),
      N.state('working', 'Working', [setOut('busy', true), reserve('press')]),
      N.state('doneState', 'Done', [setOut('busy', false), release('press')]),
    ],
    [
      E('start', 'idle'),
      E('idle', 'working', { event: 'go' }),
      E('working', 'doneState', { event: 'done' }),
    ],
  );
}

describe('multi-instance scheduling (§9.7)', () => {
  it('runs two machines on one virtual clock with deterministic ordering', () => {
    const a = compileGraph(user(), catalogs).machine!;
    const b = compileGraph(user(), catalogs).machine!;
    const res = runCluster(
      [
        { name: 'A', machine: a },
        { name: 'B', machine: b },
      ],
      [
        { at: 1, target: 'A', event: 'go' },
        { at: 1, target: 'B', event: 'go' },
        { at: 5, target: 'A', event: 'done' },
        { at: 5, target: 'B', event: 'done' },
      ],
    );
    expect(res.instances.A.finalSnapshot.stateId).toBe('doneState');
    expect(res.instances.B.finalSnapshot.stateId).toBe('doneState');
    // Deterministic: rerun yields the identical timeline.
    const again = runCluster(
      [
        { name: 'A', machine: a },
        { name: 'B', machine: b },
      ],
      [
        { at: 1, target: 'A', event: 'go' },
        { at: 1, target: 'B', event: 'go' },
        { at: 5, target: 'A', event: 'done' },
        { at: 5, target: 'B', event: 'done' },
      ],
    );
    expect(again.timeline).toEqual(res.timeline);
  });

  it('arbitrates a shared resource: the second reservation conflicts', () => {
    const a = compileGraph(user(), catalogs).machine!;
    const b = compileGraph(user(), catalogs).machine!;
    const res = runCluster(
      [
        { name: 'A', machine: a },
        { name: 'B', machine: b },
      ],
      [
        { at: 1, target: '*', event: 'go' },
        { at: 5, target: 'A', event: 'done' },
        { at: 6, target: 'B', event: 'done' },
      ],
    );
    // A reserves at t=1 first; B's reserve conflicts with the same resource.
    expect(res.conflicts.some((c) => c.instance === 'B' && c.resource === 'press')).toBe(true);
    expect(res.instances.B.finalSnapshot.resources.press).toBe(false);
    // After A releases, the press is free again.
    expect(res.held.press).toBeNull();
  });

  it('supports broadcast events to every instance in declaration order', () => {
    const a = compileGraph(user(), catalogs).machine!;
    const b = compileGraph(user(), catalogs).machine!;
    const res = runCluster(
      [
        { name: 'A', machine: a },
        { name: 'B', machine: b },
      ],
      [{ at: 2, target: '*', event: 'go' }],
    );
    expect(res.instances.A.finalSnapshot.stateId).toBe('working');
    expect(res.instances.B.finalSnapshot.stateId).toBe('working');
    const firstA = res.timeline.findIndex((e) => e.instance === 'A' && e.message.includes('Working'));
    const firstB = res.timeline.findIndex((e) => e.instance === 'B' && e.message.includes('Working'));
    expect(firstA).toBeLessThan(firstB);
  });

  it('interleaves timers across instances deterministically', () => {
    const timed: Catalogs = { ...catalogs, events: [...catalogs.events, { name: 'timerExpired', label: 'Timer expired' }] };
    const withTimer = (timer: string): EditorGraph =>
      G(
        [
          N.start(),
          N.state('idle', 'Idle'),
          N.state('waiting', 'Waiting', [{ kind: 'startTimer', timer, duration: 10 }]),
          N.state('finished', 'Finished'),
        ],
        [
          E('start', 'idle'),
          E('idle', 'waiting', { event: 'go' }),
          E('waiting', 'finished', { event: 'timerExpired' }),
        ],
      );
    const a = compileGraph(withTimer('tA'), timed).machine!;
    const b = compileGraph(withTimer('tB'), timed).machine!;
    const res = runCluster(
      [
        { name: 'A', machine: a },
        { name: 'B', machine: b },
      ],
      [
        { at: 1, target: 'A', event: 'go' },
        { at: 2, target: 'B', event: 'go' },
      ],
    );
    expect(res.instances.A.finalSnapshot.stateId).toBe('finished');
    expect(res.instances.B.finalSnapshot.stateId).toBe('finished');
    expect(res.instances.A.finalSnapshot.timers).toEqual([]);
    expect(res.instances.B.finalSnapshot.timers).toEqual([]);
  });
});
