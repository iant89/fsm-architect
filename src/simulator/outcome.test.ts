import { describe, expect, it } from 'vitest';
import { compileGraph } from '../fsm/compiler/compile';
import type { Catalogs, EditorGraph } from '../fsm/model/types';
import { verifyMachine } from './verifier/verifier';

const catalogs: Catalogs = {
  events: [{ name: 'go', label: 'Go' }],
  outputs: [{ name: 'lamp', label: 'Lamp', initial: false }],
  variables: [],
};

function graphWithEnd(outcome: 'success' | 'failure' | 'cancelled'): EditorGraph {
  return {
    version: 1,
    nodes: [
      { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { kind: 'start', name: 'Start' } },
      { id: 'idle', type: 'state', position: { x: 100, y: 0 }, data: { kind: 'state', name: 'Idle' } },
      { id: 'done', type: 'end', position: { x: 200, y: 0 }, data: { kind: 'end', name: 'Done', outcome } },
    ],
    edges: [
      { id: 'e0', source: 'start', target: 'idle' },
      { id: 'e1', source: 'idle', target: 'done', data: { event: 'go' } },
    ],
  };
}

const scenarios = [
  {
    name: 'completes as success',
    category: 'standard' as const,
    events: [{ at: 1, event: 'go' }],
    requirements: [{ id: 'r1', text: 'outcome is success', expectation: { kind: 'endsOutcome' as const, outcome: 'success' as const } }],
  },
];

describe('endsOutcome expectation (§8.6, §10.7)', () => {
  it('passes when the machine terminates on the expected outcome', () => {
    const { machine } = compileGraph(graphWithEnd('success'), catalogs);
    expect(machine).not.toBeNull();
    const res = verifyMachine(machine!, scenarios, { nodeCount: 3, parNodes: 3, passScore: 700 });
    expect(res.requirementResults[0].passed).toBe(true);
    expect(res.requirementResults[0].detail).toMatch(/outcome "success"/);
  });

  it('fails when the outcome differs and explains observed vs expected', () => {
    const { machine } = compileGraph(graphWithEnd('failure'), catalogs);
    const res = verifyMachine(machine!, scenarios, { nodeCount: 3, parNodes: 3, passScore: 700 });
    expect(res.requirementResults[0].passed).toBe(false);
    expect(res.requirementResults[0].detail).toMatch(/expected "success"/);
  });
});
