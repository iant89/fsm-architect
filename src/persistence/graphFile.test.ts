import { describe, expect, it } from 'vitest';
import { parseGraphFile, serializeGraphFile } from './graphFile';
import type { EditorGraph } from '../fsm/model/types';

const sample: EditorGraph = {
  version: 1,
  nodes: [
    { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: { kind: 'start', name: 'Start' } },
    { id: 's1', type: 'state', position: { x: 200, y: 0 }, data: { kind: 'state', name: 'Idle', entryActions: [{ kind: 'setOutput', output: 'light', value: false }] } },
  ],
  edges: [{ id: 'e1', source: 'start', target: 's1', sourceHandle: 'out', targetHandle: 'in' }],
};

describe('graph file import/export (§4.2, §17.4)', () => {
  it('round-trips a valid graph', () => {
    const { graph, error } = parseGraphFile(serializeGraphFile(sample));
    expect(error).toBeNull();
    expect(graph?.nodes).toHaveLength(2);
    expect(graph?.nodes[1].data.entryActions?.[0]).toEqual({ kind: 'setOutput', output: 'light', value: false });
    expect(graph?.edges[0].source).toBe('start');
  });

  it('rejects malformed JSON', () => {
    const { graph, error } = parseGraphFile('{not json');
    expect(graph).toBeNull();
    expect(error).toMatch(/not valid JSON/i);
  });

  it('rejects structurally invalid graphs', () => {
    const bad = JSON.stringify({ version: 1, nodes: [{ id: 'x', type: 'bogus', position: { x: 0, y: 0 }, data: { kind: 'state', name: 'X' } }], edges: [] });
    const { graph, error } = parseGraphFile(bad);
    expect(graph).toBeNull();
    expect(error).toMatch(/not a valid/i);
  });

  it('rejects unknown action kinds', () => {
    const bad = JSON.stringify({
      version: 1,
      nodes: [
        {
          id: 's1',
          type: 'state',
          position: { x: 0, y: 0 },
          data: { kind: 'state', name: 'X', entryActions: [{ kind: 'evalJs', code: 'alert(1)' }] },
        },
      ],
      edges: [],
    });
    expect(parseGraphFile(bad).graph).toBeNull();
  });
});
