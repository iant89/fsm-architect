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
import { evaluateChallenges } from './challenges';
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
  /** Optional mastery goals achieved on this submission (spec §12.5). */
  mastery: MasteryGoal[];
  /** Challenge Mode outcomes, separate from the score (spec §4.4). */
  challenges: import('./challenges').ChallengeResult[];
}

export interface MasteryGoal {
  id: string;
  label: string;
  achieved: boolean;
  detail?: string;
}

const WEIGHTS: Record<ScenarioCategory, number> = {
  standard: 400,
  edge: 150,
  recovery: 150,
  safety: 150,
};

/** Per-level scoring weights (spec §14.1). Omitted fields fall back to the 1,000-pt model (§12.1). */
export interface ScoreWeights {
  standard?: number;
  edge?: number;
  recovery?: number;
  safety?: number;
  efficiency?: number;
  structure?: number;
}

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
    weights?: ScoreWeights;
    /** Optional Challenge Mode ids to evaluate separately (§4.4). */
    challenges?: string[];
    /** Original editor graph (needed for node-kind challenges). */
    graph?: import('../../fsm/model/types').EditorGraph;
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

  const w = opts.weights ?? {};
  const weightOf = (cat: ScenarioCategory): number => w[cat] ?? WEIGHTS[cat];
  const effWeight = w.efficiency ?? 100;
  const structWeight = w.structure ?? 50;

  const categoryPoints = (cat: ScenarioCategory): number => {
    const rs = requirementResults.filter((r) => r.category === cat);
    if (rs.length === 0) return weightOf(cat);
    const passed = rs.filter((r) => r.passed).length;
    return Math.round((passed / rs.length) * weightOf(cat));
  };

  const correctness = categoryPoints('standard');
  const edgeCases = categoryPoints('edge');
  const recovery = categoryPoints('recovery');
  const safety = categoryPoints('safety');

  const excessNodes = Math.max(0, opts.nodeCount - opts.parNodes);
  const efficiency = Math.round((Math.max(15, 100 - excessNodes * 7) / 100) * effWeight);

  const structure = Math.max(
    0,
    structWeight - machine.unreachableStateIds.length * Math.round(structWeight * 0.16) - machine.warningCount * Math.round(structWeight * 0.06),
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

  /* ---------- extended issue taxonomy (spec §10.6) ---------- */

  // Deadlock: a reachable non-terminal state the run entered and then could not
  // leave because nothing handled the next event (a run ended inside it).
  const stalledReachable = new Set<string>();
  for (const [, run] of runs) {
    const last = run.finalSnapshot.stateId;
    const info = machine.states.get(last);
    if (info && info.kind !== 'end' && run.stats.unhandled.length > 0) stalledReachable.add(last);
  }
  for (const id of stalledReachable) {
    diagnostics.push({
      severity: 'warning',
      code: 'deadlock',
      text: `"${machine.states.get(id)?.name ?? id}" stalled: an incoming event was ignored and the machine could not continue.`,
      nodeId: id,
    });
  }

  // Infinite / zero-time loop: a run hit the step or time budget (fault recorded).
  const loopRuns = new Set<string>();
  for (const sc of scenarios) {
    const run = runs.get(sc.name);
    if (run?.stats.fault) {
      loopRuns.add(run.stats.fault);
      diagnostics.push({
        severity: 'warning',
        code: 'infinite-loop',
        text: `Scenario "${sc.name}" hit the ${run.stats.fault === 'time-budget-exceeded' ? 'time' : 'step'} budget — the machine may loop without making progress.`,
      });
      break;
    }
  }

  // Timer error: a timer expired and the resulting timerExpired event was
  // ignored (no transition in the current state handles it).
  let timerIgnored = false;
  for (const [, run] of runs) {
    if (run.stats.unhandled.some((u) => u.event === 'timerExpired')) timerIgnored = true;
  }
  if (timerIgnored) {
    diagnostics.push({
      severity: 'warning',
      code: 'timer-error',
      text: 'A timer expired but "timerExpired" was not handled in the state that was active — the wake-up was lost.',
    });
  }

  // Resource conflict: reserve while held, release while not held (recorded by runtime).
  let conflicts = 0;
  const conflictResources = new Set<string>();
  for (const [, run] of runs) {
    for (const c of run.stats.resourceConflicts) {
      conflicts += 1;
      conflictResources.add(c.resource);
    }
  }
  if (conflicts > 0) {
    diagnostics.push({
      severity: 'warning',
      code: 'resource-conflict',
      text: `Resource ownership conflict on ${[...conflictResources].map((r) => `"${r}"`).join(', ')} — a resource was reserved while held or released while free.`,
    });
  }

  // Race / interleaving: more than one transition matched the same event with a
  // non-deterministic guard outcome (runtime records "first wired path wins").
  let notes = 0;
  for (const [, run] of runs) {
    notes += run.trace.filter((e) => e.type === 'note' && e.message.startsWith('Multiple transitions enabled')).length;
  }
  if (notes > 0) {
    diagnostics.push({
      severity: 'info',
      code: 'race-ambiguity',
      text: `Multiple transitions were enabled by the same event ${notes} time${notes > 1 ? 's' : ''} — ordering made the choice non-obvious.`,
    });
  }

  // Excessive complexity: far over par or very many nodes for the contract.
  if (opts.nodeCount > opts.parNodes * 2 && opts.nodeCount - opts.parNodes >= 8) {
    diagnostics.push({
      severity: 'info',
      code: 'excessive-complexity',
      text: `This design uses ${opts.nodeCount} nodes against a par of ${opts.parNodes}.`,
    });
  }
  if (machine.transitions.length > 60) {
    diagnostics.push({
      severity: 'info',
      code: 'excessive-complexity',
      text: `${machine.transitions.length} compiled transitions were produced — consider simplifying.`,
    });
  }

  /* ---------- mastery challenges (spec §12.5) ---------- */

  const mastery: MasteryGoal[] = [];
  {
    // 100% state coverage
    const totalEnterable = [...machine.states.values()].filter((x) => x.kind !== 'end').length;
    const visitedNonEnd = [...visitedStates].filter((id) => machine.states.get(id)?.kind !== 'end').length;
    const fullCoverage = totalEnterable > 0 && visitedNonEnd >= totalEnterable;
    mastery.push({
      id: 'full-coverage',
      label: 'Enter every state during testing',
      achieved: fullCoverage,
      detail: `${visitedNonEnd}/${totalEnterable} states entered`,
    });
    // All tests passed
    mastery.push({
      id: 'no-failed-runs',
      label: 'Pass every test requirement',
      achieved: requirementResults.every((r) => r.passed),
    });
    // No unreachable states
    mastery.push({
      id: 'no-unreachable',
      label: 'No unreachable states',
      achieved: machine.unreachableStateIds.length === 0,
    });
    // At or under par nodes
    mastery.push({
      id: 'under-par',
      label: `At or under par (${opts.parNodes} nodes)`,
      achieved: opts.nodeCount <= opts.parNodes,
      detail: `${opts.nodeCount} nodes`,
    });
    // No timer usage / no ambiguity notes
    const usedTimer = machine.transitions.some((t) =>
      t.actions.some((a) => a.action.kind === 'startTimer' || a.action.kind === 'cancelTimer'),
    );
    mastery.push({
      id: 'no-timers',
      label: 'Solve without timers',
      achieved: !usedTimer,
    });
    // Any fault injections recovered = all recovery-category requirements passed
    const recoveryReqs = requirementResults.filter((r) => r.category === 'recovery');
    if (recoveryReqs.length > 0) {
      mastery.push({
        id: 'all-recovered',
        label: 'Recover from every fault injection',
        achieved: recoveryReqs.every((r) => r.passed),
      });
    }
    // 100 consecutive cycles: infer from a standard scenario with >= 3 output transitions
    const cycleRuns = [...runs.values()].filter((r) => r.stats.firedTransitions >= 3 && !r.stats.fault);
    if (cycleRuns.length > 0) {
      mastery.push({
        id: 'cycles',
        label: 'Run repeated cycles without error',
        achieved: cycleRuns.every((r) => r.stats.unhandled.length === 0),
      });
    }
  }

  const challengeResults = opts.challenges && opts.challenges.length > 0 && opts.graph
    ? evaluateChallenges(machine, opts.graph, scenarios, {
        enabled: opts.challenges,
        nodeCount: opts.nodeCount,
        parNodes: opts.parNodes,
      })
    : [];

  return {
    passed,
    safetyViolation,
    score,
    medal,
    breakdown,
    requirementResults,
    scenarioResults,
    diagnostics,
    mastery,
    challenges: challengeResults,
    coverage: {
      visitedStates: visitedStates.size,
      totalStates: machine.states.size,
      neverEnteredStates: neverEntered,
      unhandledCatalogEvents,
    },
    runs,
  };
}
