/**
 * FSM Architect — behavioral verifier & scoring (spec §10, §12).
 *
 * A submission is judged against an independently authored behavioral
 * contract: observable outputs, event handling and invariants over whole
 * scenario traces. Player graphs are NEVER compared to a reference topology,
 * so structurally different but behaviorally equivalent machines earn full
 * marks (§1.3, §2.2).
 *
 * Diagnostics explain what happened vs what was expected; they never reveal
 * the reference wiring (§2.3, §10.5).
 */

import type { CompiledMachine } from '../../fsm/compiler/compile';
import { evalGuard } from '../../fsm/model/guards';
import type { CmpOp, EndOutcome, GuardExpr, Scalar } from '../../fsm/model/types';
import { runScenario, type RunResult, type TraceEntry } from '../../fsm/runtime/runtime';
import type { TimedEvent } from '../../fsm/runtime/runtime';

export type ScenarioCategory = 'standard' | 'edge' | 'recovery' | 'safety';

export type Expectation =
  | { kind: 'outputAtEnd'; output: string; value: boolean }
  | { kind: 'outputSequence'; output: string; values: boolean[] }
  | { kind: 'neverOutput'; output: string; value: boolean }
  | { kind: 'exactlyOneOf'; outputs: string[] }
  | { kind: 'endsOutcome'; outcome: EndOutcome }
  | { kind: 'handlesAll' }
  | { kind: 'invariant'; guard: GuardExpr }
  | { kind: 'finalVar'; variable: string; op: CmpOp; value: Scalar };

export interface Requirement {
  id: string;
  text: string;
  expectation: Expectation;
}

export interface ScenarioDef {
  name: string;
  category: ScenarioCategory;
  events: TimedEvent[];
  requirements: Requirement[];
}

export interface RequirementResult {
  scenario: string;
  category: ScenarioCategory;
  requirement: Requirement;
  passed: boolean;
  /** Observed-vs-expected explanation (never prescribes wiring). */
  detail: string;
}

export interface Diagnostic {
  severity: 'warning' | 'info';
  code: string;
  text: string;
  nodeId?: string;
}

export type Medal = 'Master Engineer' | 'Excellent' | 'Competent' | 'Needs Improvement' | 'Failed Inspection';

export interface ScoreBreakdown {
  correctness: number; // /400
  edgeCases: number; //   /150
  recovery: number; //    /150
  safety: number; //      /150
  efficiency: number; //  /100
  structure: number; //   /50
}

export interface VerifyResult {
  passed: boolean;
  /** True when a safety-category requirement failed (score capped < 500). */
  safetyViolation: boolean;
  score: number;
  medal: Medal;
  breakdown: ScoreBreakdown;
  requirementResults: RequirementResult[];
  scenarioResults: { name: string; category: ScenarioCategory; passed: boolean }[];
  diagnostics: Diagnostic[];
  coverage: {
    visitedStates: number;
    totalStates: number;
    neverEnteredStates: string[];
    unhandledCatalogEvents: string[];
  };
  runs: Map<string, RunResult>;
}

const WEIGHTS: Record<ScenarioCategory, number> = {
  standard: 400,
  edge: 150,
  recovery: 150,
  safety: 150,
};

function boolText(b: boolean): string {
  return b ? 'ON' : 'OFF';
}

/** Ordered sequence of distinct values an output took (change points only). */
function outputChangeSequence(trace: TraceEntry[], output: string): boolean[] {
  const seq: boolean[] = [];
  let prev: boolean | undefined;
  for (const e of trace) {
    const v = e.snapshot.outputs[output];
    if (v === undefined) continue;
    if (prev === undefined) {
      prev = v; // initial value is the baseline, not a "change"
      continue;
    }
    if (v !== prev) {
      seq.push(v);
      prev = v;
    }
  }
  return seq;
}

function isSubsequence(needle: boolean[], haystack: boolean[]): boolean {
  let i = 0;
  for (const v of haystack) {
    if (v === needle[i]) i += 1;
    if (i >= needle.length) return true;
  }
  return needle.length === 0;
}

function boundarySnapshots(trace: TraceEntry[]): TraceEntry[] {
  return trace.filter((e) => e.boundary);
}

function checkExpectation(
  exp: Expectation,
  run: RunResult,
  machine: CompiledMachine,
  outputLabel: (n: string) => string,
): { passed: boolean; detail: string } {
  const fin = run.finalSnapshot;
  switch (exp.kind) {
    case 'outputAtEnd': {
      const actual = fin.outputs[exp.output];
      return {
        passed: actual === exp.value,
        detail: `Output "${outputLabel(exp.output)}" ended ${boolText(!!actual)} — expected ${boolText(exp.value)}.`,
      };
    }
    case 'outputSequence': {
      const seq = outputChangeSequence(run.trace, exp.output);
      const ok = isSubsequence(exp.values, seq);
      const fmt = (s: boolean[]) => (s.length ? s.map(boolText).join(' → ') : '(never changed)');
      return {
        passed: ok,
        detail: `Output "${outputLabel(exp.output)}" changed: ${fmt(seq)} — expected to pass through: ${fmt(exp.values)}.`,
      };
    }
    case 'neverOutput': {
      const violated = run.trace.some((e) => e.snapshot.outputs[exp.output] === exp.value);
      // The initial value counts as "already there", not a violation trigger,
      // unless the scenario later re-enters it — snapshot check covers both;
      // to stay lenient we only fail if a *change* produces the forbidden value
      // or the machine ends there after having changed away and back.
      const seq = outputChangeSequence(run.trace, exp.output);
      const changedInto = seq.includes(exp.value);
      const initVal = machine.catalogs.outputs.find((o) => o.name === exp.output)?.initial;
      const bad = initVal === exp.value ? changedInto : violated;
      return {
        passed: !bad,
        detail: bad
          ? `Output "${outputLabel(exp.output)}" reached ${boolText(exp.value)}, which this scenario forbids.`
          : `Output "${outputLabel(exp.output)}" correctly never reached ${boolText(exp.value)}.`,
      };
    }
    case 'exactlyOneOf': {
      const bad = boundarySnapshots(run.trace).find((e) => {
        const count = exp.outputs.filter((o) => e.snapshot.outputs[o]).length;
        return count !== 1;
      });
      return {
        passed: !bad,
        detail: bad
          ? `At t=${bad.t} the outputs ${exp.outputs.map(outputLabel).join(', ')} were not in an exactly-one-ON state.`
          : `Exactly one of ${exp.outputs.map(outputLabel).join(', ')} was ON at every state boundary.`,
      };
    }
    case 'endsOutcome': {
      return {
        passed: run.outcome === exp.outcome,
        detail:
          run.outcome === exp.outcome
            ? `Machine finished with outcome "${exp.outcome}".`
            : `Machine finished with outcome "${run.outcome ?? 'none (still running)'}" — expected "${exp.outcome}".`,
      };
    }
    case 'handlesAll': {
      const n = run.stats.unhandled.length;
      return {
        passed: n === 0,
        detail:
          n === 0
            ? 'Every event was handled.'
            : `${n} event${n > 1 ? 's were' : ' was'} not handled: ${[...new Set(run.stats.unhandled.map((u) => `"${u.event}"`))].join(', ')} (e.g. "${run.stats.unhandled[0].event}" at t=${run.stats.unhandled[0].t} in state "${machine.states.get(run.trace.find((e) => e.type === 'unhandled')?.snapshot.stateId ?? '')?.name ?? '?'}").`,
      };
    }
    case 'invariant': {
      const bad = boundarySnapshots(run.trace).find(
        (e) =>
          !evalGuard(exp.guard, {
            vars: e.snapshot.vars,
            outputs: e.snapshot.outputs,
            payload: {},
          }),
      );
      return {
        passed: !bad,
        detail: bad
          ? `Safety invariant violated on entering "${machine.states.get(bad.snapshot.stateId)?.name ?? bad.snapshot.stateId}" at t=${bad.t}.`
          : 'Safety invariant held at every state boundary.',
      };
    }
    case 'finalVar': {
      const actual = fin.vars[exp.variable];
      const ok = compareValues(exp.op, actual, exp.value);
      return {
        passed: ok,
        detail: `Variable "${exp.variable}" ended at ${String(actual)} — expected ${exp.op} ${String(exp.value)}.`,
      };
    }
  }
}

function compareValues(op: CmpOp, a: Scalar | undefined, b: Scalar): boolean {
  if (a === undefined) return op === '!=';
  if (typeof a === 'number' && typeof b === 'number') {
    switch (op) {
      case '==':
        return a === b;
      case '!=':
        return a !== b;
      case '<':
        return a < b;
      case '<=':
        return a <= b;
      case '>':
        return a > b;
      case '>=':
        return a >= b;
    }
  }
  if (op === '==') return a === b;
  if (op === '!=') return a !== b;
  return false;
}

export function medalForScore(score: number): Medal {
  if (score >= 950) return 'Master Engineer';
  if (score >= 850) return 'Excellent';
  if (score >= 700) return 'Competent';
  if (score >= 500) return 'Needs Improvement';
  return 'Failed Inspection';
}

const MEDAL_RANK: Record<Medal, number> = {
  'Master Engineer': 4,
  Excellent: 3,
  Competent: 2,
  'Needs Improvement': 1,
  'Failed Inspection': 0,
};

export function verifyMachine(
  machine: CompiledMachine,
  scenarios: ScenarioDef[],
  opts: {
    nodeCount: number;
    parNodes: number;
    passScore: number;
    hintLevel?: number;
  },
): VerifyResult {
  const outputLabels = new Map(machine.catalogs.outputs.map((o) => [o.name, o.label]));
  const outputLabel = (n: string) => outputLabels.get(n) ?? n;

  const requirementResults: RequirementResult[] = [];
  const scenarioResults: VerifyResult['scenarioResults'] = [];
  const runs = new Map<string, RunResult>();

  const visitedStates = new Set<string>();

  for (const sc of scenarios) {
    const run = runScenario(machine, sc.events);
    runs.set(sc.name, run);
    for (const s of run.stats.visitedStateIds) visitedStates.add(s);

    let scenarioPassed = true;
    for (const req of sc.requirements) {
      const r = checkExpectation(req.expectation, run, machine, outputLabel);
      if (!r.passed) scenarioPassed = false;
      requirementResults.push({
        scenario: sc.name,
        category: sc.category,
        requirement: req,
        passed: r.passed,
        detail: r.detail,
      });
    }
    scenarioResults.push({ name: sc.name, category: sc.category, passed: scenarioPassed });
  }

  /* ---------- scoring (spec §12.1) ---------- */

  const categoryPoints = (cat: ScenarioCategory): number => {
    const rs = requirementResults.filter((r) => r.category === cat);
    if (rs.length === 0) return WEIGHTS[cat];
    const passed = rs.filter((r) => r.passed).length;
    return Math.round((passed / rs.length) * WEIGHTS[cat]);
  };

  const correctness = categoryPoints('standard');
  const edgeCases = categoryPoints('edge');
  const recovery = categoryPoints('recovery');
  const safety = categoryPoints('safety');

  const excessNodes = Math.max(0, opts.nodeCount - opts.parNodes);
  const efficiency = Math.max(15, 100 - excessNodes * 7);

  const structure = Math.max(
    0,
    50 - machine.unreachableStateIds.length * 8 - machine.warningCount * 3,
  );

  const breakdown: ScoreBreakdown = {
    correctness,
    edgeCases,
    recovery,
    safety,
    efficiency,
    structure,
  };
  let score = correctness + edgeCases + recovery + safety + efficiency + structure;

  // Unsafe behavior is penalized heavily (spec §12.2): any failed safety
  // requirement caps the result into Failed Inspection territory, no matter
  // how well the rest of the machine behaves.
  const safetyViolation = requirementResults.some(
    (r) => r.category === 'safety' && !r.passed,
  );
  if (safetyViolation) score = Math.min(score, 499);

  let medal = medalForScore(score);
  // Hints cap the medal (spec §12.4) but never block completion.
  const hintLevel = opts.hintLevel ?? 0;
  const cap: Medal | null = hintLevel >= 2 ? 'Competent' : hintLevel >= 1 ? 'Excellent' : null;
  if (cap && MEDAL_RANK[medal] > MEDAL_RANK[cap]) medal = cap;

  const passed = score >= opts.passScore;
  if (!passed && MEDAL_RANK[medal] >= MEDAL_RANK.Competent) {
    medal = 'Needs Improvement';
  }
  score = Math.round(score);

  /* ---------- diagnostics & coverage (spec §4.3, §10.6) ---------- */

  const diagnostics: Diagnostic[] = [];
  for (const id of machine.unreachableStateIds) {
    diagnostics.push({
      severity: 'warning',
      code: 'unreachable-state',
      text: `"${machine.states.get(id)?.name ?? id}" can never be entered from Start.`,
      nodeId: id,
    });
  }
  const neverEntered: string[] = [];
  for (const [id, info] of machine.states) {
    if (!visitedStates.has(id) && !machine.unreachableStateIds.includes(id)) {
      neverEntered.push(info.name);
      diagnostics.push({
        severity: 'info',
        code: 'never-entered',
        text: `"${info.name}" was not entered during any test scenario.`,
        nodeId: id,
      });
    }
  }

  const handledEvents = new Set(machine.transitions.map((t) => t.event));
  const unhandledCatalogEvents = machine.catalogs.events
    .map((e) => e.name)
    .filter((name) => !handledEvents.has(name));
  for (const ev of unhandledCatalogEvents) {
    const def = machine.catalogs.events.find((e) => e.name === ev);
    diagnostics.push({
      severity: 'info',
      code: 'unhandled-event',
      text: `Event "${def?.label ?? ev}" is not handled anywhere in the machine.`,
    });
  }

  return {
    passed,
    safetyViolation,
    score,
    medal,
    breakdown,
    requirementResults,
    scenarioResults,
    diagnostics,
    coverage: {
      visitedStates: visitedStates.size,
      totalStates: machine.states.size,
      neverEnteredStates: neverEntered,
      unhandledCatalogEvents,
    },
    runs,
  };
}
