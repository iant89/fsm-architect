import { describe, expect, it } from 'vitest';
import { compileGraph } from './compiler/compile';
import type { Catalogs } from './model/types';
import { E, G, N, setOut } from '../test-helpers';

const catalogs: Catalogs = {
  events: [
    { name: 'press', label: 'Press' },
    { name: 'release', label: 'Release' },
  ],
  outputs: [{ name: 'lamp', label: 'Lamp', initial: false }],
  variables: [],
};

const codes = (issues: ReturnType<typeof compileGraph>['issues']) =>
  issues.map((i) => i.code);

describe('compiler structural validation', () => {
  it('requires exactly one Start', () => {
    const none = compileGraph(G([N.state('a')], []), catalogs);
    expect(none.machine).toBeNull();
    expect(codes(none.issues)).toContain('missing-start');

    const two = compileGraph(
      G([N.start('s1'), N.start('s2'), N.state('a')], [E('s1', 'a')]),
      catalogs,
    );
    expect(two.machine).toBeNull();
    expect(codes(two.issues)).toContain('multiple-starts');
  });

  it('rejects a disconnected Start', () => {
    const { machine, issues } = compileGraph(G([N.start(), N.state('a')], []), catalogs);
    expect(machine).toBeNull();
    expect(codes(issues)).toContain('start-disconnected');
  });

  it('rejects ambiguous unconditional transitions for the same event', () => {
    const graph = G(
      [N.start(), N.state('a', 'A'), N.state('b', 'B'), N.state('c', 'C')],
      [
        E('start', 'a'),
        E('a', 'b', { event: 'press' }),
        E('a', 'c', { event: 'press' }),
      ],
    );
    const { machine, issues } = compileGraph(graph, catalogs);
    expect(machine).toBeNull();
    expect(codes(issues)).toContain('ambiguous-transition');
  });

  it('allows labeled + wildcard (labeled wins), warns on dead states', () => {
    const graph = G(
      [N.start(), N.state('a', 'A'), N.state('b', 'B', [setOut('lamp', true)]), N.state('far', 'Far')],
      [
        E('start', 'a'),
        E('a', 'b', { event: 'press' }),
        E('a', 'b'), // wildcard fallback to same target — fine
      ],
    );
    const { machine, issues } = compileGraph(graph, catalogs);
    expect(machine).not.toBeNull();
    expect(codes(issues)).toContain('unreachable-state');
    expect(machine!.unreachableStateIds).toEqual(['far']);
  });

  it('warns on missing condition branch but still compiles', () => {
    const graph = G(
      [
        N.start(),
        N.state('a', 'A'),
        N.condition('chk', { kind: 'always' }),
        N.state('b', 'B'),
      ],
      [E('start', 'a'), E('a', 'chk', { event: 'press' }), E('chk', 'b', { branch: 'true' })],
    );
    const { machine, issues } = compileGraph(graph, catalogs);
    expect(machine).not.toBeNull();
    expect(codes(issues)).toContain('condition-missing-branch');
  });

  it('detects zero-time loops through action nodes', () => {
    const graph = G(
      [
        N.start(),
        N.state('a', 'A'),
        N.action('x', { kind: 'log', message: 'x' }),
        N.action('y', { kind: 'log', message: 'y' }),
      ],
      [
        E('start', 'a'),
        E('a', 'x', { event: 'press' }),
        E('x', 'y'),
        E('y', 'x'),
      ],
    );
    const { machine, issues } = compileGraph(graph, catalogs);
    expect(machine).toBeNull();
    expect(codes(issues)).toContain('zero-time-loop');
  });

  it('rejects unknown outputs in actions', () => {
    const graph = G(
      [N.start(), N.state('a', 'A', [setOut('nope', true)])],
      [E('start', 'a')],
    );
    const { issues, machine } = compileGraph(graph, catalogs);
    expect(machine).toBeNull();
    expect(codes(issues)).toContain('unknown-output');
  });

  it('folds paths through condition nodes into guarded transitions', () => {
    const graph = G(
      [
        N.start(),
        N.state('a', 'A'),
        N.condition('chk', { kind: 'var', name: 'flag' }),
        N.state('b', 'B'),
        N.state('c', 'C'),
      ],
      [
        E('start', 'a'),
        E('a', 'chk', { event: 'press' }),
        E('chk', 'b', { branch: 'true' }),
        E('chk', 'c', { branch: 'false' }),
      ],
    );
    const withVars: Catalogs = {
      ...catalogs,
      variables: [{ name: 'flag', label: 'Flag', type: 'boolean', initial: false }],
    };
    const { machine, issues } = compileGraph(graph, withVars);
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(machine).not.toBeNull();
    const fromA = machine!.transitions.filter((t) => t.from === 'a');
    expect(fromA).toHaveLength(2);
    expect(fromA.map((t) => t.to).sort()).toEqual(['b', 'c']);
    expect(fromA.find((t) => t.to === 'b')?.guard?.kind).toBe('var');
    expect(fromA.find((t) => t.to === 'c')?.guard?.kind).toBe('not');
  });
});
