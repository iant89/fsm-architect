/**
 * Main-thread entry point for submission verification (spec §15.5).
 *
 * Uses a module Web Worker when available (browser build), falling back to
 * synchronous execution (tests, node env, or if worker construction fails).
 */

import { verifyMachine, type VerifyResult } from '../verifier/verifier';
import type { VerifyRequest, VerifyResponse, SerializedResult } from './verify.worker';
import type { RunResult } from '../../fsm/runtime/runtime';
import { compileGraph } from '../../fsm/compiler/compile';

export type VerifyOutcome =
  | { kind: 'result'; result: VerifyResult; issues: { severity: 'error' | 'warning'; code: string; message: string; nodeId?: string; edgeId?: string }[] }
  | { kind: 'compile-error'; issues: { severity: 'error' | 'warning'; code: string; message: string; nodeId?: string; edgeId?: string }[] };

let worker: Worker | null = null;
let workerFailed = false;
let pending: ((outcome: VerifyOutcome) => void) | null = null;

function getWorker(): Worker | null {
  if (workerFailed) return null;
  if (worker) return worker;
  try {
    if (typeof Worker === 'undefined') {
      workerFailed = true;
      return null;
    }
    worker = new Worker(new URL('./verify.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<VerifyResponse>) => {
      const cb = pending;
      pending = null;
      if (!cb) return;
      if (!e.data.result) {
        cb({ kind: 'compile-error', issues: e.data.issues });
      } else {
        cb({ kind: 'result', result: rehydrate(e.data.result), issues: e.data.issues });
      }
    };
    worker.onerror = () => {
      workerFailed = true;
      worker = null;
      const cb = pending;
      pending = null;
      if (cb) {
        // Fall back to synchronous verification on the main thread.
        cb({ kind: 'compile-error', issues: [] });
      }
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

/** Rebuild the runs Map (and visitedStateIds Sets) after the worker boundary. */
function rehydrate(serialized: SerializedResult): VerifyResult {
  const runs = new Map<string, RunResult>();
  for (const [name, run] of serialized.runs) {
    runs.set(name, {
      ...run,
      stats: { ...run.stats, visitedStateIds: new Set(run.stats.visitedStateIds) },
    });
  }
  return { ...serialized, runs } as VerifyResult;
}

/**
 * Verify a graph. Returns a Promise that resolves with the verification
 * result; callers on the store layer resume with a callback.
 */
export function verifyGraphAsync(
  req: Omit<VerifyRequest, 'type'>,
  onDone: (outcome: VerifyOutcome) => void,
): void {
  const w = getWorker();
  if (!w) {
    // Synchronous fallback.
    const { machine, issues } = compileGraph(req.graph, req.catalogs);
    if (!machine) {
      onDone({ kind: 'compile-error', issues });
      return;
    }
    onDone({
      kind: 'result',
      result: verifyMachine(machine, req.scenarios, {
        nodeCount: req.nodeCount,
        parNodes: req.parNodes,
        passScore: req.passScore,
        hintLevel: req.hintLevel,
        weights: req.weights,
        challenges: req.challenges,
        graph: req.graph,
      }),
      issues,
    });
    return;
  }
  pending = onDone;
  w.postMessage({ type: 'verify', ...req } satisfies VerifyRequest);
}

/** True when a live worker path is available in this environment. */
export function workerAvailable(): boolean {
  return getWorker() !== null;
}
