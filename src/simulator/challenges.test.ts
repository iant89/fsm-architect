import { describe, expect, it } from 'vitest';
import { evaluateChallenges } from './verifier/challenges';
import { compileGraph } from '../fsm/compiler/compile';
import type { Catalogs, EditorGraph } from '../fsm/model/types';

const catalogs: Catalogs = {
  events: [
    { name: 'go', label: 'Go' },
    { name: 'stop', label: 'Stop' },
  ],
  outputs: [{ name: 'lamp', label: 'Lamp', initial: false }],
  variables: [],
};

function graph(endNode: boolean): EditorGraph {
  return {
    version: 1,
    nodes: [
      { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { kind: 'start', name: 'Start' } },
      { id: 'a', type: 'state', position: { x: 100, y: 0 }, data: { kind: 'state', name: 'A' } },
      ...(endNode
        ? [{ id: 'e', type: 'end' as const, position: { x: 200, y: 0 }, data: { kind: 'end' as const, name: 'End' } }]
        : []),
    ],
    edges: [
      { id: 'e0', source: 'start', target: 'a' },
      { id: 'e1', source: 'a', target: endNode ? 'e' : 'a', data: { event: 'go' } },
    ],
  };
}

const scenarios = [
  {
    name: 'standard run',
    category: 'standard' as const,
    events: [{ at: 1, event: 'go' }],
    requirements: [],
  },
];

describe('Challenge Mode (§4.4)', () => {
  it('evaluates node-budget and restricted-kinds independently', () => {
    const g = graph(false);
    const { machine } = compileGraph(g, catalogs);
    const results = evaluateChallenges(machine!, g, scenarios, {
      enabled: ['node-budget', 'restricted-kinds'],
      nodeCount: 2,
      parNodes: 3,
    });
    expect(results.find((r) => r.id === 'node-budget')?.passed).toBe(true);
    expect(results.find((r) => r.id === 'restricted-kinds')?.passed).toBe(true);
  });

  it('fails node-budget when over par and restricted-kinds when an End node exists', () => {
    const g = graph(true);
    const { machine } = compileGraph(g, catalogs);
    const results = evaluateChallenges(machine!, g, scenarios, {
      enabled: ['node-budget', 'restricted-kinds'],
      nodeCount: 5,
      parNodes: 3,
    });
    expect(results.find((r) => r.id === 'node-budget')?.passed).toBe(false);
    expect(results.find((r) => r.id === 'restricted-kinds')?.passed).toBe(false);
  });

  it('passes no-timers and reliability-100 for a simple self-loop', () => {
    const g = graph(false);
    const { machine } = compileGraph(g, catalogs);
    const results = evaluateChallenges(machine!, g, scenarios, {
      enabled: ['no-timers', 'reliability-100'],
      nodeCount: 2,
      parNodes: 3,
      cycles: 5,
    });
    expect(results.find((r) => r.id === 'no-timers')?.passed).toBe(true);
    expect(results.find((r) => r.id === 'reliability-100')?.passed).toBe(true);
  });

  it('only evaluates enabled challenges', () => {
    const g = graph(false);
    const { machine } = compileGraph(g, catalogs);
    const results = evaluateChallenges(machine!, g, scenarios, {
      enabled: ['no-timers'],
      nodeCount: 2,
      parNodes: 3,
    });
    expect(results.map((r) => r.id)).toEqual(['no-timers']);
  });
});
