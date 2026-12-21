import type { EditorGraph, Scalar } from '../fsm/model/types';
import type { TimedEvent } from '../fsm/runtime/runtime';

/** Shared helpers for level definitions (starter graph + scenario events). */
export function starter(y = 200): EditorGraph {
  return {
    version: 1,
    nodes: [
      {
        id: 'start',
        type: 'start',
        position: { x: 80, y },
        data: { kind: 'start', name: 'Start' },
      },
    ],
    edges: [],
  };
}

export function ev(at: number, event: string, payload?: Record<string, Scalar>): TimedEvent {
  return payload ? { at, event, payload } : { at, event };
}
