import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { getLevel } from '../levels';
import { exploreMachine } from './verifier/explore';
import { E, G, N, setOut } from '../test-helpers';

describe('bounded state-space exploration (spec §4.3 / §10.4)', () => {
  it('reports reachable / unreachable states and stalled states', () => {
    const level = getLevel(1)!;
    const graph = G(
      [
        N.start(),
        N.state('idle', 'Idle', [setOut('light', false)]),
        N.state('on', 'On', [setOut('light', true)]),
        N.state('dead', 'Dead', [setOut('light', false)]),
      ],
      [
        E('start', 'idle'),
        E('idle', 'on', { event: 'switchPressed' }),
        E('on', 'idle', { event: 'switchReleased' }),
      ],
    );
    const { machine } = compileGraph(graph, level.catalogs);
    expect(machine).not.toBeNull();
    const report = exploreMachine(machine!);
    expect(report.reachableStateIds.sort()).toEqual(['idle', 'on']);
    expect(report.unreachableStateIds).toEqual(['dead']);
    // 'on' is reachable but has no outgoing transition for switchPressed; not stalled (handles switchReleased)
    expect(report.stalledStates.map((s) => s.stateName)).toEqual([]);
    // 'idle' does not handle switchReleased and has no wildcard
    expect(report.unhandledByState.find((u) => u.stateId === 'idle')?.events).toContain('switchReleased');
  });

  it('marks a reachable non-terminal state with no outgoing wires as stalled', () => {
    const level = getLevel(1)!;
    const graph = G(
      [N.start(), N.state('idle', 'Idle', [setOut('light', false)]), N.state('on', 'On', [setOut('light', true)])],
      [E('start', 'idle'), E('idle', 'on', { event: 'switchPressed' })],
    );
    const { machine } = compileGraph(graph, level.catalogs);
    const report = exploreMachine(machine!);
    expect(report.stalledStates.map((s) => s.stateName)).toContain('On');
  });

  it('counts compiled transitions and respects the depth bound', () => {
    const level = getLevel(1)!;
    const graph = G(
      [N.start(), N.state('a', 'A', [setOut('light', false)]), N.state('b', 'B', [setOut('light', true)])],
      [
        E('start', 'a'),
        E('a', 'b', { event: 'switchPressed' }),
        E('b', 'a', { event: 'switchReleased' }),
      ],
    );
    const { machine } = compileGraph(graph, level.catalogs);
    const report = exploreMachine(machine!, { maxDepth: 0 });
    expect(report.transitionsTotal).toBe(2);
    // With depth 0 we still include the initial state and its outgoing transitions
    expect(report.reachableTransitions.length).toBeGreaterThanOrEqual(1);
  });
});
