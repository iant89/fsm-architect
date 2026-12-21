import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import { generateScenarios } from './verifier/generated';
import type { Catalogs, EditorGraph } from '../fsm/model/types';

const catalogs: Catalogs = {
  events: [
    { name: 'go', label: 'Go' },
    { name: 'stop', label: 'Stop' },
  ],
  outputs: [{ name: 'lamp', label: 'Lamp', initial: false }],
  variables: [],
};

const graph: EditorGraph = {
  version: 1,
  nodes: [
    { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { kind: 'start', name: 'Start' } },
    { id: 'a', type: 'state', position: { x: 100, y: 0 }, data: { kind: 'state', name: 'A' } },
    { id: 'b', type: 'state', position: { x: 200, y: 0 }, data: { kind: 'state', name: 'B' } },
  ],
  edges: [
    { id: 'e0', source: 'start', target: 'a' },
    { id: 'e1', source: 'a', target: 'b', data: { event: 'go' } },
    { id: 'e2', source: 'b', target: 'a', data: { event: 'stop' } },
  ],
};

describe('generated property-based scenarios (§10.3, §10.4)', () => {
  it('walks reachable states in deterministic BFS order', () => {
    const { machine } = compileGraph(graph, catalogs);
    expect(machine).not.toBeNull();
    const sc = generateScenarios(machine!, { maxScenarios: 10 });
    expect(sc.map((s) => s.name)).toEqual(expect.arrayContaining(['reach B']));
    const reachB = sc.find((s) => s.name === 'reach B')!;
    expect(reachB.events.map((e) => e.event)).toEqual(['go']);
  });

  it('adds repeat-event boundary probes and is deterministic across runs', () => {
    const { machine } = compileGraph(graph, catalogs);
    const a = generateScenarios(machine!, { maxScenarios: 10 });
    const b = generateScenarios(machine!, { maxScenarios: 10 });
    expect(a).toEqual(b);
    expect(a.some((s) => s.name.endsWith('(repeat)'))).toBe(true);
  });
});
