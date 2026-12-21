import { describe, expect, it } from 'vitest';
import { compileGraph } from './compiler/compile';
import { runScenario, createSession } from './runtime/runtime';
import type { Catalogs, EditorGraph } from './model/types';
import { E, G, N, setOut } from '../test-helpers';

const catalogs: Catalogs = {
  events: [
    { name: 'press', label: 'Press' },
    { name: 'release', label: 'Release' },
    { name: 'timerExpired', label: 'Timer expired', payloadFields: [{ name: 'timer', label: 'Timer', type: 'enum', values: ['t1'] }] },
    { name: 'ping', label: 'Ping' },
  ],
  outputs: [{ name: 'lamp', label: 'Lamp', initial: false }],
  variables: [{ name: 'count', label: 'Count', type: 'number', initial: 0, min: 0, max: 2 }],
};

function lampGraph(): EditorGraph {
  return G(
    [
      N.start(),
      N.state('idle', 'Idle'),
      N.state('on', 'On', [setOut('lamp', true)]),
      N.state('off', 'Off', [setOut('lamp', false)]),
    ],
    [
      E('start', 'idle'),
      E('idle', 'on', { event: 'press' }),
      E('on', 'off', { event: 'release' }),
      E('off', 'on', { event: 'press' }),
    ],
  );
}

describe('runtime determinism & traces', () => {
  it('produces identical traces across runs', () => {
    const { machine } = compileGraph(lampGraph(), catalogs);
    expect(machine).not.toBeNull();
    const events = [
      { at: 1, event: 'press' },
      { at: 2, event: 'release' },
      { at: 3, event: 'press' },
    ];
    const a = runScenario(machine!, events);
    const b = runScenario(machine!, events);
    expect(a.trace.map((t) => [t.t, t.type, t.message])).toEqual(
      b.trace.map((t) => [t.t, t.type, t.message]),
    );
    expect(a.finalSnapshot.outputs.lamp).toBe(true);
    expect(a.stats.firedTransitions).toBe(3);
  });

  it('records unhandled events without changing state', () => {
    const { machine } = compileGraph(lampGraph(), catalogs);
    const run = runScenario(machine!, [
      { at: 1, event: 'release' }, // idle has no release transition
      { at: 2, event: 'press' },
    ]);
    expect(run.stats.unhandled).toEqual([{ t: 1, event: 'release' }]);
    expect(run.trace.some((t) => t.type === 'unhandled')).toBe(true);
    expect(run.finalSnapshot.outputs.lamp).toBe(true);
  });

  it('supports live sessions (sandbox-style dispatch)', () => {
    const { machine } = compileGraph(lampGraph(), catalogs);
    const s = createSession(machine!);
    s.dispatch('press');
    expect(s.snapshot().outputs.lamp).toBe(true);
    s.dispatch('release');
    expect(s.snapshot().outputs.lamp).toBe(false);
    expect(s.snapshot().stateId).not.toBe('idle');
  });
});

describe('boundaries & counters', () => {
  it('clamps counters to declared bounds', () => {
    const graph = G(
      [
        N.start(),
        N.state('a', 'A', [], [{ kind: 'increment', variable: 'count', by: 5 }]),
        N.state('b', 'B'),
      ],
      [E('start', 'a'), E('a', 'b', { event: 'press' })],
    );
    const { machine } = compileGraph(graph, catalogs);
    const run = runScenario(machine!, [{ at: 1, event: 'press' }]);
    expect(run.finalSnapshot.vars.count).toBe(2); // max bound
  });
});

describe('timers on the virtual clock', () => {
  function timerGraph() {
    return G(
      [
        N.start(),
        N.state('idle', 'Idle'),
        N.action('arm', { kind: 'startTimer', timer: 't1', duration: 3 }, 'Arm'),
        N.state('waiting', 'Waiting'),
        N.state('done', 'Done', [setOut('lamp', true)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'arm', { event: 'press' }),
        E('arm', 'waiting'),
        E('waiting', 'done', { event: 'timerExpired' }),
      ],
    );
  }

  it('fires timerExpired after the requested duration', () => {
    const { machine } = compileGraph(timerGraph(), catalogs);
    expect(machine).not.toBeNull();
    const run = runScenario(machine!, [{ at: 1, event: 'press' }]);
    expect(run.trace.some((t) => t.type === 'timer' && t.t === 4)).toBe(true);
    expect(run.finalSnapshot.outputs.lamp).toBe(true);
    expect(run.finalSnapshot.stateId).toBe('done');
  });

  it('cancelTimer prevents expiry', () => {
    const graph = G(
      [
        N.start(),
        N.state('idle', 'Idle'),
        N.action('arm', { kind: 'startTimer', timer: 't1', duration: 3 }, 'Arm'),
        N.action('cancel', { kind: 'cancelTimer', timer: 't1' }, 'Cancel'),
        N.state('waiting', 'Waiting'),
        N.state('stopped', 'Stopped'),
      ],
      [
        E('start', 'idle'),
        E('idle', 'arm', { event: 'press' }),
        E('arm', 'waiting'),
        E('waiting', 'cancel', { event: 'timerExpired' }),
        E('cancel', 'stopped'),
      ],
    );
    const { machine } = compileGraph(graph, catalogs);
    const run = runScenario(machine!, [{ at: 1, event: 'press' }]);
    // Timer fires at t=4 → cancel action → Stopped; lamp never turns on.
    expect(run.finalSnapshot.stateId).toBe('stopped');
    expect(run.finalSnapshot.outputs.lamp).toBe(false);
  });
});

describe('guards & payloads', () => {
  it('evaluates condition branches on variables and payload', () => {
    const graph = G(
      [
        N.start(),
        N.state('idle', 'Idle'),
        N.condition('chk', {
          kind: 'cmp',
          target: 'payload',
          name: 'code',
          op: '==',
          value: 42,
        }),
        N.state('yes', 'Yes', [setOut('lamp', true)]),
        N.state('no', 'No'),
      ],
      [
        E('start', 'idle'),
        E('idle', 'chk', { event: 'ping' }),
        E('chk', 'yes', { branch: 'true' }),
        E('chk', 'no', { branch: 'false' }),
      ],
    );
    const { machine } = compileGraph(graph, catalogs);
    const good = runScenario(machine!, [{ at: 1, event: 'ping', payload: { code: 42 } }]);
    const bad = runScenario(machine!, [{ at: 1, event: 'ping', payload: { code: 7 } }]);
    expect(good.finalSnapshot.stateId).toBe('yes');
    expect(bad.finalSnapshot.stateId).toBe('no');
    expect(good.trace.some((t) => t.type === 'guard' && t.message.startsWith('✓'))).toBe(true);
  });
});

describe('budgets', () => {
  it('stops with a fault on zero-time emit loops', () => {
    const graph = G(
      [
        N.start(),
        N.state('a', 'A'),
        N.action('loop', { kind: 'emit', event: 'ping' }, 'Loop'),
      ],
      [E('start', 'a'), E('a', 'loop', { event: 'ping' }), E('loop', 'a')],
    );
    const { machine } = compileGraph(graph, catalogs);
    const run = runScenario(machine!, [{ at: 0, event: 'ping' }], { maxSteps: 50 });
    expect(run.stats.fault).toBe('step-budget-exceeded');
    expect(run.trace.some((t) => t.type === 'fault')).toBe(true);
  });
});
