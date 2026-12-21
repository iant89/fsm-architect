import { describe, expect, it } from 'vitest';
import { compileGraph } from './compiler/compile';
import { runScenario, createSession } from './runtime/runtime';
import type { Catalogs, EditorGraph, FSMAction } from './model/types';

const catalogs: Catalogs = {
  events: [
    { name: 'press', label: 'Press' },
    { name: 'timerExpired', label: 'Timer expired', payloadFields: [{ name: 'timer', label: 'Timer', type: 'enum', values: ['t1'] }] },
  ],
  outputs: [{ name: 'lamp', label: 'Lamp', initial: false }],
  variables: [{ name: 'count', label: 'Count', type: 'number', initial: 0, min: 0, max: 5 }],
};

function graph(actions: FSMAction[], extra: { event?: string } = {}): EditorGraph {
  return {
    version: 1,
    nodes: [
      { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { kind: 'start', name: 'Start' } },
      { id: 'idle', type: 'state', position: { x: 100, y: 0 }, data: { kind: 'state', name: 'Idle' } },
      { id: 'a1', type: 'action', position: { x: 200, y: 0 }, data: { kind: 'action', name: 'Act', action: actions[0] } },
      { id: 'next', type: 'state', position: { x: 300, y: 0 }, data: { kind: 'state', name: 'Next', entryActions: actions.slice(1) } },
    ],
    edges: [
      { id: 'e0', source: 'start', target: 'idle' },
      { id: 'e1', source: 'idle', target: 'a1', data: { event: extra.event ?? 'press' } },
      { id: 'e2', source: 'a1', target: 'next' },
    ],
  };
}

describe('§8.5 extended actions: reserveResource / releaseResource / recordResult', () => {
  it('reserves and records a result; snapshot reflects both', () => {
    const { machine } = compileGraph(
      graph([
        { kind: 'reserveResource', resource: 'printer' },
        { kind: 'recordResult', result: 'jobDone' },
      ]),
      catalogs,
    );
    expect(machine).not.toBeNull();
    const run = runScenario(machine!, [{ at: 1, event: 'press' }]);
    expect(run.finalSnapshot.resources.printer).toBe(true);
    expect(run.finalSnapshot.results).toEqual(['jobDone']);
    expect(run.stats.resourceConflicts).toEqual([]);
  });

  it('records a conflict when reserving a resource already held', () => {
    const { machine } = compileGraph(
      graph([
        { kind: 'reserveResource', resource: 'printer' },
        { kind: 'reserveResource', resource: 'printer' },
      ]),
      catalogs,
    );
    const run = runScenario(machine!, [{ at: 1, event: 'press' }]);
    expect(run.stats.resourceConflicts).toHaveLength(1);
    expect(run.stats.resourceConflicts[0]).toMatchObject({ resource: 'printer', reason: 'already-held' });
  });

  it('records a conflict when releasing a resource not held', () => {
    const { machine } = compileGraph(
      graph([{ kind: 'releaseResource', resource: 'printer' }]),
      catalogs,
    );
    const run = runScenario(machine!, [{ at: 1, event: 'press' }]);
    expect(run.stats.resourceConflicts[0]).toMatchObject({ resource: 'printer', reason: 'not-held' });
  });

  it('rejects empty resource/result names at compile time', () => {
    const { machine, issues } = compileGraph(
      graph([{ kind: 'reserveResource', resource: '  ' }, { kind: 'recordResult', result: '' }]),
      catalogs,
    );
    expect(machine).toBeNull();
    expect(issues.map((i) => i.code)).toEqual(expect.arrayContaining(['empty-resource', 'empty-result']));
  });

  it('exposes pending timers on the snapshot (§11.2)', () => {
    const { machine } = compileGraph(
      graph([{ kind: 'startTimer', timer: 't1', duration: 5 }], { event: 'press' }),
      catalogs,
    );
    const session = createSession(machine!);
    session.dispatch('press', {}, 0);
    const snap = session.snapshot();
    expect(snap.timers).toEqual([{ name: 't1', expiry: 5 }]);
  });
});
