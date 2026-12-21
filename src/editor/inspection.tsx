/**
 * Inspection Mode (spec §4.3) — post-run analysis overlay:
 *   - state coverage and transition coverage across the verified scenarios
 *   - unreachable states and never-fired transitions
 *   - variable history over the longest recorded run
 *   - failure traces (first failing entry per failing scenario)
 *   - runtime statistics (steps, transitions fired, unhandled events, faults)
 *
 * Reads only the store's compiled machine + last verification result, so it
 * can never drift from the simulator's recorded traces (§9.4 / §10.2).
 */

import { useMemo, useState } from 'react';
import { useEditorStore } from './store';
import { exploreMachine } from '../simulator/verifier/explore';
import { generateScenarios } from '../simulator/verifier/generated';
import type { TraceEntry } from '../fsm/runtime/runtime';
import { IconAlert, IconCheck, IconClock, IconX, IconZap } from '../components/icons';

type Tab = 'coverage' | 'transitions' | 'variables' | 'traces' | 'stats';

const TABS: { id: Tab; label: string }[] = [
  { id: 'coverage', label: 'Coverage' },
  { id: 'transitions', label: 'Transitions' },
  { id: 'variables', label: 'Variables' },
  { id: 'traces', label: 'Failure traces' },
  { id: 'stats', label: 'Statistics' },
];

export function InspectionModal({ onClose }: { onClose: () => void }) {
  const compiled = useEditorStore((s) => s.compiled);
  const lastResult = useEditorStore((s) => s.lastResult);
  const level = useEditorStore((s) => s.level);
  const catalogs = useEditorStore((s) => s.catalogs);
  const [tab, setTab] = useState<Tab>('coverage');

  const exploration = useMemo(() => (compiled ? exploreMachine(compiled) : null), [compiled]);
  const generated = useMemo(() => (compiled ? generateScenarios(compiled, { maxScenarios: 16 }) : []), [compiled]);

  const runs = useMemo(() => {
    if (!lastResult) return [];
    return [...lastResult.runs.entries()].map(([name, run]) => ({ name, run }));
  }, [lastResult]);

  const visitedTransitions = useMemo(() => {
    const fired = new Set<string>();
    for (const { run } of runs) {
      for (const e of run.trace) {
        if (e.type === 'exit' && e.transitionId) fired.add(e.transitionId);
        if (e.type === 'exit' && e.edgeIds) {
          for (const id of e.edgeIds) fired.add(id);
        }
      }
    }
    return fired;
  }, [runs]);

  const neverFired = useMemo(() => {
    if (!compiled) return [];
    return compiled.transitions.filter(
      (t) => !visitedTransitions.has(t.id) && !t.edgeIds.some((id) => visitedTransitions.has(id)),
    );
  }, [compiled, visitedTransitions]);

  const longest = useMemo(() => {
    let best: { name: string; trace: TraceEntry[] } | null = null;
    for (const { name, run } of runs) {
      if (!best || run.trace.length > best.trace.length) best = { name, trace: run.trace };
    }
    return best;
  }, [runs]);

  const variableHistory = useMemo(() => {
    if (!longest) return [];
    return catalogs.variables.map((v) => {
      const points: { t: number; value: string }[] = [];
      let prev: string | undefined;
      for (const e of longest.trace) {
        const val = String(e.snapshot.vars[v.name]);
        if (val !== prev) {
          points.push({ t: e.t, value: val });
          prev = val;
        }
      }
      return { def: v, points };
    });
  }, [longest, catalogs.variables]);

  const failureTraces = useMemo(() => {
    if (!lastResult) return [];
    const failing = lastResult.scenarioResults.filter((s) => !s.passed);
    return failing.map((sc) => {
      const run = lastResult.runs.get(sc.name);
      const reqs = lastResult.requirementResults.filter((r) => r.scenario === sc.name && !r.passed);
      // Last transition boundary before the end of the run — the context of failure.
      const trace = run?.trace ?? [];
      let failEntry: TraceEntry | undefined;
      for (let i = trace.length - 1; i >= 0; i -= 1) {
        const e = trace[i];
        if (e.type === 'unhandled' || e.type === 'fault' || e.type === 'outcome') {
          failEntry = e;
          break;
        }
      }
      return {
        scenario: sc.name,
        category: sc.category,
        requirements: reqs,
        failure: failEntry,
        trace,
        outcome: run?.outcome,
      };
    });
  }, [lastResult]);

  const totalStats = useMemo(() => {
    const stats = { steps: 0, fired: 0, unhandled: 0, faults: 0, maxT: 0 };
    for (const { run } of runs) {
      stats.steps += run.stats.steps;
      stats.fired += run.stats.firedTransitions;
      stats.unhandled += run.stats.unhandled.length;
      if (run.stats.fault) stats.faults += 1;
      for (const e of run.trace) if (e.t > stats.maxT) stats.maxT = e.t;
    }
    return stats;
  }, [runs]);

  if (!compiled) return null;

  const transitionsCovered = compiled.transitions.filter(
    (t) => visitedTransitions.has(t.id) || t.edgeIds.some((id) => visitedTransitions.has(id)),
  ).length;
  const transitionPct = compiled.transitions.length === 0 ? 0 : Math.round((transitionsCovered / compiled.transitions.length) * 100);
  const statePct =
    compiled.states.size === 0 || !lastResult
      ? 0
      : Math.round((lastResult.coverage.visitedStates / compiled.states.size) * 100);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card inspection-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Inspection mode">
        <button type="button" className="icon-btn modal-close" onClick={onClose} title="Close">
          <IconX size={16} />
        </button>
        <h2 className="inspection-title">Inspection Mode</h2>
        <p className="inspection-sub">
          {level ? `Level ${String(level.id).padStart(3, '0')} — ${level.title}` : 'Sandbox Laboratory'}
          {lastResult ? '' : ' · Run a scenario or submit to populate coverage data'}
        </p>

        <div className="inspection-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`inspection-tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="inspection-body">
          {tab === 'coverage' && (
            <>
              <div className="inspection-metrics">
                <Metric label="State coverage" value={`${lastResult?.coverage.visitedStates ?? 0}/${compiled.states.size}`} pct={statePct} />
                <Metric label="Transition coverage" value={`${transitionsCovered}/${compiled.transitions.length}`} pct={transitionPct} />
              </div>
              <h3>Unreachable states</h3>
              {exploration!.unreachableStateIds.length === 0 ? (
                <p className="inspection-ok"><IconCheck size={14} /> Every state is reachable from Start.</p>
              ) : (
                <ul className="inspection-list">
                  {exploration!.unreachableStateIds.map((id) => (
                    <li key={id}><IconAlert size={13} /> {compiled.states.get(id)?.name ?? id}</li>
                  ))}
                </ul>
              )}
              <h3>Never entered (no scenario visited them)</h3>
              {lastResult ? (
                lastResult.coverage.neverEnteredStates.length === 0 ? (
                  <p className="inspection-ok"><IconCheck size={14} /> Every reachable state was entered by the test scenarios.</p>
                ) : (
                  <ul className="inspection-list">
                    {lastResult.coverage.neverEnteredStates.map((n) => (
                      <li key={n}><IconAlert size={13} /> {n}</li>
                    ))}
                  </ul>
                )
              ) : (
                <p className="inspection-muted">Run the verification to measure exercised states.</p>
              )}
              {exploration!.stalledStates.length > 0 && (
                <>
                  <h3>States with no outgoing transitions</h3>
                  <ul className="inspection-list">
                    {exploration!.stalledStates.map((s) => (
                      <li key={s.stateId}><IconAlert size={13} /> {s.stateName}</li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}

          {tab === 'transitions' && (
            <>
              <h3>Never-fired transitions</h3>
              {neverFired.length === 0 ? (
                <p className="inspection-ok"><IconCheck size={14} /> All compiled transitions fired in at least one scenario.</p>
              ) : (
                <ul className="inspection-list">
                  {neverFired.slice(0, 40).map((t, i) => (
                    <li key={i} className="mono inspection-transition">
                      {compiled.states.get(t.from)?.name ?? t.from} —{t.event === '*' ? 'any' : t.event}→ {compiled.states.get(t.to)?.name ?? t.to}
                    </li>
                  ))}
                </ul>
              )}
              <h3>Events with no handler in a reachable state</h3>
              {exploration!.unhandledByState.length === 0 ? (
                <p className="inspection-ok"><IconCheck size={14} /> Every reachable state handles every catalog event (or has an any-event fallback).</p>
              ) : (
                <ul className="inspection-list">
                  {exploration!.unhandledByState.map((u) => (
                    <li key={u.stateId}>
                      <strong>{u.stateName}</strong>: {u.events.join(', ')}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {tab === 'variables' && (
            <>
              <h3>Variable history{longest ? ` — ${longest.name}` : ''}</h3>
              {variableHistory.length === 0 ? (
                <p className="inspection-muted">This level declares no variables.</p>
              ) : !longest ? (
                <p className="inspection-muted">Run the verification to record variable changes.</p>
              ) : (
                <div className="inspection-vars">
                  {variableHistory.map(({ def, points }) => (
                    <div key={def.name} className="inspection-var-block">
                      <div className="inspection-var-head">
                        <span>{def.label}</span>
                        <span className="mono">{points.length} change{points.length === 1 ? '' : 's'}</span>
                      </div>
                      <div className="inspection-var-points">
                        {points.length === 0 ? (
                          <span className="inspection-muted">never changed</span>
                        ) : (
                          points.map((p, i) => (
                            <span key={i} className="inspection-var-point mono">
                              t={p.t} {p.value}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'traces' && (
            <>
              {failureTraces.length === 0 ? (
                <p className="inspection-ok">
                  <IconCheck size={14} /> {lastResult ? 'No failing scenarios in the last verification.' : 'Run the verification to collect failure traces.'}
                </p>
              ) : (
                failureTraces.map((ft) => (
                  <div key={ft.scenario} className="inspection-failure">
                    <div className="inspection-failure-head">
                      <strong>{ft.scenario}</strong>
                      <span className={`cat-chip cat-${ft.category}`}>{ft.category}</span>
                    </div>
                    {ft.requirements.map((r) => (
                      <div key={r.requirement.id} className="inspection-failure-req">
                        <IconX size={12} /> {r.requirement.text} — <em>{r.detail}</em>
                      </div>
                    ))}
                    {ft.failure && (
                      <div className="inspection-failure-entry">
                        <IconClock size={12} /> t={ft.failure.t}: {ft.failure.message}
                      </div>
                    )}
                    <details>
                      <summary>Show full event trace ({ft.trace.length} entries)</summary>
                      <ol className="inspection-trace">
                        {ft.trace.map((e) => (
                          <li key={e.seq} className="mono">
                            t={e.t} · {e.type} · {e.message}
                          </li>
                        ))}
                      </ol>
                    </details>
                  </div>
                ))
              )}
            </>
          )}

          {tab === 'stats' && (
            <>
              <div className="inspection-metrics">
                <Metric label="Scenarios run" value={String(runs.length)} />
                <Metric label="Runtime steps" value={String(totalStats.steps)} />
                <Metric label="Transitions fired" value={String(totalStats.fired)} />
                <Metric label="Unhandled events" value={String(totalStats.unhandled)} />
                <Metric label="Fault stops" value={String(totalStats.faults)} />
                <Metric label="Max virtual time" value={`t=${totalStats.maxT}`} />
                <Metric label="Compiled transitions" value={String(compiled.transitions.length)} />
                <Metric label="Compiled states" value={String(compiled.states.size)} />
              </div>
              {lastResult && (
                <p className="inspection-muted">
                  <IconZap size={12} /> Explored up to depth {exploration!.depth} · {exploration!.reachableStateIds.length} reachable state
                  {exploration!.reachableStateIds.length === 1 ? '' : 's'} · {exploration!.transitionsTotal} transition
                  {exploration!.transitionsTotal === 1 ? '' : 's'}
                </p>
              )}
              <h3>Generated probes ({generated.length})</h3>
              {generated.length === 0 ? (
                <p className="inspection-muted">No event sequences can be generated yet.</p>
              ) : (
                <ul className="inspection-list">
                  {generated.map((g) => (
                    <li key={g.name} title={g.rationale}>
                      <span className="inspection-probe-name">{g.name}</span>{' '}
                      <span className="mono inspection-probe-events">{g.events.map((e) => `${e.event}@${e.at}`).join(' → ')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, pct }: { label: string; value: string; pct?: number }) {
  return (
    <div className="inspection-metric">
      <span className="inspection-metric-label">{label}</span>
      <span className="inspection-metric-value mono">{value}</span>
      {pct !== undefined && (
        <span className="breakdown-bar inspection-metric-bar">
          <span style={{ width: `${Math.min(100, pct)}%` }} />
        </span>
      )}
    </div>
  );
}
