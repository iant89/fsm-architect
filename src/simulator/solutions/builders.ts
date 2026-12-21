/**
 * Compact builders for hand-authored EditorGraphs (moved out of test helpers so
 * the reference solutions can share them). Positions are irrelevant to
 * compilation/runtime, so dummies are fine.
 */

import type {
  EditorEdge,
  EditorGraph,
  EditorNode,
  EditorNodeData,
  FSMAction,
  GuardExpr,
} from '../../fsm/model/types';

let seq = 0;
function pos() {
  seq += 1;
  return { x: (seq % 10) * 140, y: Math.floor(seq / 10) * 120 };
}

export const N = {
  start(id = 'start'): EditorNode {
    return { id, type: 'start', position: pos(), data: { kind: 'start', name: 'Start' } };
  },
  state(id: string, name = id, entry: FSMAction[] = [], exit: FSMAction[] = []): EditorNode {
    return {
      id,
      type: 'state',
      position: pos(),
      data: { kind: 'state', name, entryActions: entry, exitActions: exit },
    };
  },
  action(id: string, action: FSMAction, name = 'Action'): EditorNode {
    return { id, type: 'action', position: pos(), data: { kind: 'action', name, action } };
  },
  condition(id: string, guard: GuardExpr, name = 'Check'): EditorNode {
    return { id, type: 'condition', position: pos(), data: { kind: 'condition', name, guard } };
  },
  end(id: string, outcome: EditorNodeData['outcome'] = 'success', name = 'End'): EditorNode {
    return { id, type: 'end', position: pos(), data: { kind: 'end', name, outcome } };
  },
};

let edgeSeq = 0;
export function E(
  source: string,
  target: string,
  opts: { event?: string; branch?: 'true' | 'false'; id?: string } = {},
): EditorEdge {
  edgeSeq += 1;
  return {
    id: opts.id ?? `e${edgeSeq}`,
    source,
    target,
    sourceHandle: opts.branch ?? null,
    data: { event: opts.event, branch: opts.branch },
  };
}

export function G(nodes: EditorNode[], edges: EditorEdge[]): EditorGraph {
  return { version: 1, nodes, edges };
}

export const setOut = (output: string, value: boolean): FSMAction => ({
  kind: 'setOutput',
  output,
  value,
});
