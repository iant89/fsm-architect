import { describe, expect, it, beforeEach } from 'vitest';
import { useEditorStore, graphFingerprint, toEditorGraph } from './store';

const st = () => useEditorStore.getState();

describe('editor store — live diagnostics', () => {
  beforeEach(() => {
    st().loadLevel(null); // sandbox session
  });

  it('revalidates compiler issues as soon as the graph changes', () => {
    expect(st().issues.length).toBe(0);
    // An unconnected action node is an orphan: adding one should surface a warning immediately.
    st().addNode('action', { x: 100, y: 100 });
    expect(st().issues.some((i) => i.code === 'orphan-node')).toBe(true);
    // removing the selection clears it again
    st().removeSelection();
    expect(st().issues.length).toBe(0);
  });

  it('surfaces a missing-start error after deleting Start', () => {
    st().selectOnly('start');
    st().removeSelection();
    expect(st().issues.some((i) => i.code === 'missing-start' && i.severity === 'error')).toBe(true);
  });

  it('skips recompiling when only node positions change', () => {
    const before = st().compiledFingerprint;
    const nodes = st().nodes.map((n) => ({ ...n, position: { x: n.position.x + 32, y: n.position.y } }));
    useEditorStore.setState({ nodes });
    st().revalidate();
    expect(st().compiledFingerprint).toBe(before);
  });

  it('fingerprint ignores positions but tracks structure and data', () => {
    const g = toEditorGraph(st().nodes, st().edges);
    const moved = { ...g, nodes: g.nodes.map((n) => ({ ...n, position: { x: n.position.x + 16, y: n.position.y } })) };
    expect(graphFingerprint(moved)).toBe(graphFingerprint(g));
    const renamed = { ...g, nodes: g.nodes.map((n) => ({ ...n, data: { ...n.data, name: 'Renamed' } })) };
    expect(graphFingerprint(renamed)).not.toBe(graphFingerprint(g));
  });
});

describe('editor store — editing ops (§7.7)', () => {
  beforeEach(() => {
    st().loadLevel(null);
  });

  it('copies and pastes a selected node with a fresh id and offset position', () => {
    const before = st().nodes.length;
    st().selectOnly('s1');
    st().copySelection();
    st().pasteClipboard();
    expect(st().nodes.length).toBe(before + 1);
    const pasted = st().nodes.find((n) => n.selected);
    expect(pasted).toBeTruthy();
    expect(pasted!.id).not.toBe('s1');
    expect(pasted!.position.x).toBeGreaterThan(320);
  });

  it('toggles position lock on the selection', () => {
    st().selectOnly('s1');
    st().toggleLockSelected();
    expect(st().nodes.find((n) => n.id === 's1')!.data.locked).toBe(true);
    st().toggleLockSelected();
    expect(st().nodes.find((n) => n.id === 's1')!.data.locked).toBe(false);
  });

  it('aligns two selected nodes to the same left edge', () => {
    st().addNode('state', { x: 400, y: 400 });
    const ids = st().nodes.filter((n) => n.selected).map((n) => n.id);
    expect(ids).toHaveLength(1);
    // Select both the new node and the original state.
    useEditorStore.setState({
      nodes: st().nodes.map((n) => ({ ...n, selected: n.id === 's1' || n.id === ids[0] })),
    });
    st().alignSelected('left');
    const a = st().nodes.find((n) => n.id === 's1')!;
    const b = st().nodes.find((n) => n.id === ids[0])!;
    expect(a.position.x).toBe(b.position.x);
  });

  it('auto-layout assigns distinct layered positions', () => {
    st().addNode('state', { x: 100, y: 100 });
    st().addNode('state', { x: 500, y: 500 });
    st().autoLayout();
    const xs = st().nodes.map((n) => n.position.x);
    const ys = st().nodes.map((n) => n.position.y);
    expect(new Set(st().nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(st().nodes.length);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(0);
  });

  it('imports a validated graph and rejects disallowed node kinds', () => {
    const graph = {
      version: 1 as const,
      nodes: [
        { id: 'start', type: 'start' as const, position: { x: 0, y: 0 }, data: { kind: 'start' as const, name: 'Start' } },
        { id: 'u', type: 'state' as const, position: { x: 200, y: 0 }, data: { kind: 'state' as const, name: 'Idle' } },
      ],
      edges: [{ id: 'e', source: 'start', target: 'u', sourceHandle: 'out', targetHandle: 'in' }],
    };
    expect(st().importGraph(graph)).toBe(true);
    expect(st().nodes.find((n) => n.id === 'u')?.data.name).toBe('Idle');

    // A level-2 picker (no condition nodes) rejects imports containing conditions.
    st().loadLevel(2);
    const withCondition = {
      ...graph,
      nodes: [
        ...graph.nodes,
        { id: 'c', type: 'condition' as const, position: { x: 300, y: 0 }, data: { kind: 'condition' as const, name: 'Cond' } },
      ],
    };
    expect(st().importGraph(withCondition)).toBe(false);
    expect(st().nodes.some((n) => n.id === 'c')).toBe(false);
  });
});
