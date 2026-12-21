/**
 * Scored inspection report (spec §12). Shows the 1,000-point breakdown,
 * per-requirement verdicts with observed-vs-expected details, coverage and
 * diagnostics — never the reference topology (§10.5).
 */

import { useEditorStore } from './store';
import { getLevel } from '../levels/certification-01';
import {
  IconAlert,
  IconCheck,
  IconChevronRight,
  IconPlay,
  IconTrophy,
  IconX,
} from '../components/icons';

interface ResultsModalProps {
  onNextLevel: (levelId: number) => void;
  onExitToCampaign: () => void;
}

const BREAKDOWN_ROWS: { key: 'correctness' | 'edgeCases' | 'recovery' | 'safety' | 'efficiency' | 'structure'; label: string; max: number }[] = [
  { key: 'correctness', label: 'Functional correctness', max: 400 },
  { key: 'edgeCases', label: 'Edge cases', max: 150 },
  { key: 'recovery', label: 'Recovery', max: 150 },
  { key: 'safety', label: 'Safety / invariants', max: 150 },
  { key: 'efficiency', label: 'Efficiency', max: 100 },
  { key: 'structure', label: 'Structural quality', max: 50 },
];

export function ResultsModal({ onNextLevel, onExitToCampaign }: ResultsModalProps) {
  const open = useEditorStore((s) => s.resultsOpen);
  const result = useEditorStore((s) => s.lastResult);
  const level = useEditorStore((s) => s.level);
  const setResultsOpen = useEditorStore((s) => s.setResultsOpen);
  const simulateScenario = useEditorStore((s) => s.simulateScenario);
  const diagnostics = useEditorStore((s) => s.issues);

  if (!open || !result || !level) return null;

  const nextLevel = getLevel(level.id + 1);
  const firstFailedScenario = result.scenarioResults.find((s) => !s.passed)?.name;
  const passedCount = result.requirementResults.filter((r) => r.passed).length;
  const totalReqs = result.requirementResults.length;

  const heading = result.safetyViolation
    ? 'Safety Violation'
    : result.passed
      ? 'Inspection Passed'
      : 'Inspection Failed';

  const replayFailure = () => {
    if (firstFailedScenario) simulateScenario(firstFailedScenario);
    setResultsOpen(false);
  };

  const diagTexts = new Set<string>();
  const allDiags = [
    ...diagnostics.filter((d) => d.severity === 'warning').map((d) => d.message),
    ...result.diagnostics.map((d) => d.text),
  ].filter((t) => (diagTexts.has(t) ? false : (diagTexts.add(t), true)));

  return (
    <div className="modal-backdrop" onClick={() => setResultsOpen(false)}>
      <div className="modal-card results-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Inspection results">
        <button type="button" className="icon-btn modal-close" onClick={() => setResultsOpen(false)} title="Close">
          <IconX size={16} />
        </button>

        <div className={`results-hero ${result.passed ? 'passed' : 'failed'}`}>
          <span className="results-medal-icon"><IconTrophy size={30} /></span>
          <h2>{heading}</h2>
          <div className="results-score">
            <span className="results-score-num">{result.score}</span>
            <span className="results-score-max">/ 1000</span>
          </div>
          <span className={`medal-chip medal-${result.medal.toLowerCase().replace(/\s+/g, '-')}`}>
            {result.medal}
          </span>
          {result.safetyViolation && (
            <p className="results-safety-note">
              <IconAlert size={14} /> A safety requirement was violated — unsafe behavior caps the inspection below 500.
            </p>
          )}
          <p className="results-sub">
            {passedCount}/{totalReqs} requirements met · {level.scenarios.filter((s) => result.scenarioResults.find((r) => r.name === s.name)?.passed).length}/{level.scenarios.length} scenarios clean
          </p>
        </div>

        <div className="results-breakdown">
          {BREAKDOWN_ROWS.map((row) => {
            const value = result.breakdown[row.key];
            return (
              <div key={row.key} className="breakdown-row">
                <span className="breakdown-label">{row.label}</span>
                <span className="breakdown-bar"><span style={{ width: `${(value / row.max) * 100}%` }} /></span>
                <span className="breakdown-val mono">{value}<span className="breakdown-max">/{row.max}</span></span>
              </div>
            );
          })}
        </div>

        <div className="results-reqs">
          {level.scenarios.map((sc) => {
            const reqs = result.requirementResults.filter((r) => r.scenario === sc.name);
            if (reqs.length === 0) return null;
            return (
              <div key={sc.name} className="req-group">
                <div className="req-group-title">
                  {sc.name}
                  <span className={`cat-chip cat-${sc.category}`}>{sc.category}</span>
                </div>
                {reqs.map((r) => (
                  <div key={r.requirement.id} className={`req-row ${r.passed ? 'passed' : 'failed'}`}>
                    <span className="req-icon">{r.passed ? <IconCheck size={13} /> : <IconX size={13} />}</span>
                    <span>
                      <span className="req-text">{r.requirement.text}</span>
                      <span className="req-detail">{r.detail}</span>
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>

        {allDiags.length > 0 && (
          <div className="results-diags">
            <div className="req-group-title">Diagnostics</div>
            {allDiags.slice(0, 8).map((t, i) => (
              <div key={i} className="diag-row info"><IconAlert size={12} /><span>{t}</span></div>
            ))}
            <p className="field-hint">
              Coverage: {result.coverage.visitedStates}/{result.coverage.totalStates} states entered across all scenarios.
            </p>
          </div>
        )}

        <div className="results-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setResultsOpen(false)}>
            Keep designing
          </button>
          {firstFailedScenario && (
            <button type="button" className="btn btn-simulate" onClick={replayFailure}>
              <IconPlay size={14} /> Replay failure
            </button>
          )}
          {result.passed && nextLevel && (
            <button type="button" className="btn btn-submit" onClick={() => onNextLevel(nextLevel.id)}>
              Next level <IconChevronRight size={15} />
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onExitToCampaign}>
            Campaign
          </button>
        </div>
      </div>
    </div>
  );
}
