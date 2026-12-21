/**
 * Verification worker (spec §15.5, §17): runs the deterministic runtime and
 * contract verifier off the main thread so heavy graphs keep the canvas
 * responsive. The protocol is plain JSON; results are structured-clone safe
 * (Map fields are converted to arrays across the boundary).
 */

import { compileGraph } from '../../fsm/compiler/compile';
import { verifyMachine, type ScenarioDef, type VerifyResult } from '../verifier/verifier';
import type { RunResult, RunStats } from '../../fsm/runtime/runtime';
import type { Catalogs, EditorGraph, Scalar } from '../../fsm/model/types';

export interface VerifyRequest {
  type: 'verify';
  graph: EditorGraph;
  catalogs: Catalogs;
  scenarios: ScenarioDef[];
  nodeCount: number;
  parNodes: number;
  passScore: number;
  hintLevel?: number;
  weights?: Parameters<typeof verifyMachine>[2]['weights'];
  challenges?: string[];
}

/** Structured-clone-safe serialization of a VerifyResult (Maps/Sets → arrays). */
export type SerializedRun = Omit<RunResult, 'stats'> & {
  stats: Omit<RunStats, 'visitedStateIds'> & { visitedStateIds: string[] };
};

export interface SerializedResult extends Omit<VerifyResult, 'runs'> {
  runs: [string, SerializedRun][];
}

export interface VerifyResponse {
  type: 'result';
  /** null when the graph does not compile. */
  result: SerializedResult | null;
  issues: { severity: 'error' | 'warning'; code: string; message: string; nodeId?: string; edgeId?: string }[];
}

type Scope = {
  onmessage: ((e: MessageEvent<VerifyRequest>) => void) | null;
  postMessage: (msg: VerifyResponse, transfer?: Transferable[]) => void;
};

const scope = globalThis as unknown as Scope;

if (typeof scope.postMessage === 'function') {
  scope.onmessage = (e) => {
    const req = e.data;
    if (!req || req.type !== 'verify') return;
    const { machine, issues } = compileGraph(req.graph, req.catalogs);
    if (!machine) {
      scope.postMessage({ type: 'result', result: null, issues });
      return;
    }
    const result = verifyMachine(machine, req.scenarios, {
      nodeCount: req.nodeCount,
      parNodes: req.parNodes,
      passScore: req.passScore,
      hintLevel: req.hintLevel,
      weights: req.weights,
      challenges: req.challenges,
      graph: req.graph,
    });
    const runs: [string, SerializedRun][] = [...result.runs.entries()].map(([name, run]) => [
      name,
      { ...run, stats: { ...run.stats, visitedStateIds: [...run.stats.visitedStateIds] } },
    ]);
    scope.postMessage({
      type: 'result',
      result: { ...result, runs } as unknown as SerializedResult,
      issues,
    });
  };
}

/** Coerce an unknown value coming from the runtime. */
export function _typeCheck(v: Scalar): Scalar {
  return v;
}
