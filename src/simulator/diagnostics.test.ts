import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import type { Catalogs, EditorGraph } from '../fsm/model/types';
import { verifyMachine, type ScenarioDef } from './verifier/verifier';
import { E, G, N, setOut } from '../test-helpers';

const catalogs: Catalogs = {
  events: [
    { name: 'go', label: 'Go' },
    { name: 'stop', label: 'Stop' },
    { name: 'timerExpired', label: 'Timer expired', payloadFields: [{ name: 'timer', label: 'Timer', type: 'enum', values: ['t1'] }] },
  ],
  outputs: [{ name: 'lamp', label: 'Lamp', initial: false }],
  variables: [],
};

function verify(graph: EditorGraph, scenarios: ScenarioDef[]) {
  const { machine } = compileGraph(graph, catalogs);
  expect(machine).not.toBeNull();
  return verifyMachine(machine!, scenarios, { nodeCount: graph.nodes.length, parNodes: 4, passScore: 700 });
}

describe('extended issue taxonomy (§10.6)', () => {
  it('reports a deadlock when a run stalls on an ignored event', () => {
    const graph = G(
      [N.start(), N.state('idle', 'Idle', [setOut('lamp', false)]), N.state('on', 'On', [setOut('lamp', true)])],
      [E('start', 'idle'), E('idle', 'on', { event: 'go' })],
    );
    const result = verify(graph, [
      {
        name: 'stalls after go',
        category: 'standard',
        events: [{ at: 1, event: 'go' }, { at: 2, event: 'go' }],
        requirements: [{ id: 'r1', text: 'lamp on', expectation: { kind: 'outputAtEnd', output: 'lamp', value: true } }],
      },
    ]);
    expect(result.diagnostics.some((d) => d.code === 'deadlock')).toBe(true);
  });

  it('reports a timer error when timerExpired has no handler', () => {
    const graph = G(
      [
        N.start(),
        N.state('idle', 'Idle'),
        N.state('timed', 'Timed', [{ kind: 'startTimer', timer: 't1', duration: 5 }]),
      ],
      [E('start', 'idle'), E('idle', 'timed', { event: 'go' })],
    );
    const result = verify(graph, [
      {
        name: 'timer starts',
        category: 'standard',
        events: [{ at: 1, event: 'go' }],
        requirements: [{ id: 'r1', text: 'lamp off', expectation: { kind: 'outputAtEnd', output: 'lamp', value: false } }],
      },
    ]);
    expect(result.diagnostics.some((d) => d.code === 'timer-error')).toBe(true);
  });

  it('reports a resource conflict on double reserve', () => {
    const graph = G(
      [
        N.start(),
        N.state('idle', 'Idle'),
        N.state('held', 'Held', [
          { kind: 'reserveResource', resource: 'printer' },
          { kind: 'reserveResource', resource: 'printer' },
        ]),
      ],
      [E('start', 'idle'), E('idle', 'held', { event: 'go' })],
    );
    const result = verify(graph, [
      {
        name: 'reserve twice',
        category: 'standard',
        events: [{ at: 1, event: 'go' }],
        requirements: [{ id: 'r1', text: 'lamp off', expectation: { kind: 'outputAtEnd', output: 'lamp', value: false } }],
      },
    ]);
    expect(result.diagnostics.some((d) => d.code === 'resource-conflict')).toBe(true);
  });

  it('reports excessive complexity when far above par', () => {
    // 10 chained states (each on the next event) with par deliberately tiny.
    const nodes = [N.start(), N.state('idle', 'Idle')];
    for (let i = 0; i < 10; i += 1) nodes.push(N.state(`s${i}`, `S${i}`));
    const edges = [E('start', 'idle'), E('idle', 's0', { event: 'go' })];
    for (let i = 0; i < 9; i += 1) edges.push(E(`s${i}`, `s${i + 1}`, { event: 'go' }));
    const { machine } = compileGraph(G(nodes, edges), catalogs);
    expect(machine).not.toBeNull();
    const result = verifyMachine(machine!, [
      {
        name: 'idle',
        category: 'standard',
        events: [{ at: 1, event: 'go' }],
        requirements: [{ id: 'r1', text: 'lamp off', expectation: { kind: 'outputAtEnd', output: 'lamp', value: false } }],
      },
    ], { nodeCount: nodes.length, parNodes: 4, passScore: 700 });
    expect(result.diagnostics.some((d) => d.code === 'excessive-complexity')).toBe(true);
  });

  it('reports an infinite loop when the step budget is exhausted', () => {
    // A self-loop that emits its own trigger: every entry re-queues the event.
    const graph = G(
      [N.start(), N.state('idle', 'Idle'), N.state('a', 'A', [{ kind: 'emit', event: 'go' }])],
      [E('start', 'idle'), E('idle', 'a', { event: 'go' }), E('a', 'a', { event: 'go' })],
    );
    const { machine } = compileGraph(graph, catalogs);
    expect(machine).not.toBeNull();
    const result = verifyMachine(machine!, [
      {
        name: 'loop',
        category: 'standard',
        events: [{ at: 1, event: 'go' }],
        requirements: [{ id: 'r1', text: 'lamp off', expectation: { kind: 'outputAtEnd', output: 'lamp', value: false } }],
      },
    ], { nodeCount: graph.nodes.length, parNodes: 4, passScore: 700 });
    expect(result.diagnostics.some((d) => d.code === 'infinite-loop')).toBe(true);
  });
});
