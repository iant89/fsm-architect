/**
 * Menu, campaign map, level briefing and help screens (spec §4, §13, §14).
 */

import { CERTIFICATIONS } from '../levels/types';
import { ALL_LEVELS, getLevel } from '../levels';
import { DIFFICULTY_LABEL, difficultyOf } from '../levels/types';
import { ACHIEVEMENTS, isLevelUnlocked, loadProgress, type Progress } from '../persistence/storage';
import { useSettings } from './settings';
import {
  IconBook,
  IconCheck,
  IconChevronRight,
  IconFlask,
  IconLock,
  IconTrophy,
  IconVolume,
  IconVolumeOff,
  LogoMark,
  NODE_META,
  NodeKindIcon,
} from '../components/icons';

function HeroGraph() {
  return (
    <svg className="hero-graph" viewBox="0 0 900 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="hero-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2dd4bf" />
          <stop offset="0.5" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#hero-line)" strokeWidth="2.5" strokeLinecap="round">
        <path className="hero-path" d="M120 260 C 260 260, 300 150, 430 150" />
        <path className="hero-path" d="M120 260 C 260 260, 300 340, 430 320" />
        <path className="hero-path" d="M430 150 C 540 150, 560 220, 660 220" />
        <path className="hero-path" d="M430 320 C 540 320, 560 240, 660 220" />
        <path className="hero-path" d="M660 220 L 790 220" />
        <path className="hero-path" d="M430 150 L 430 320" strokeDasharray="1 9" opacity="0.6" />
      </g>
      <g>
        <circle className="hero-node n-start" cx="120" cy="260" r="26" />
        <circle className="hero-node n-state" cx="430" cy="150" r="22" />
        <circle className="hero-node n-state2" cx="430" cy="320" r="22" />
        <circle className="hero-node n-cond" cx="660" cy="220" r="24" />
        <rect className="hero-node n-end" x="772" y="202" width="36" height="36" rx="10" />
      </g>
      <g fill="#0b0f13" fontFamily="Inter, sans-serif" fontWeight="800" textAnchor="middle">
        <text x="120" y="266" fontSize="19">▶</text>
        <text x="430" y="157" fontSize="15">S</text>
        <text x="430" y="327" fontSize="15">S</text>
        <text x="660" y="227" fontSize="18">?</text>
      </g>
    </svg>
  );
}

export function MenuScreen({ onCampaign, onSandbox, onHelp }: { onCampaign: () => void; onSandbox: () => void; onHelp: () => void }) {
  const { sound, reducedMotion, highContrast, textScale, theme, toggleSound, toggleReducedMotion, toggleHighContrast, setTextScale, setTheme } = useSettings();
  const progress = loadProgress();
  return (
    <div className="menu-screen">
      <HeroGraph />
      <div className="menu-content">
        <div className="menu-brand">
          <LogoMark size={54} />
          <div>
            <h1 className="menu-title">FSM ARCHITECT</h1>
            <p className="menu-tagline">Design. Simulate. Solve.</p>
          </div>
        </div>
        <p className="menu-lede">
          A premium puzzle game where you design Finite State Machines to solve
          real engineering jobs — then prove your machine behaves correctly.
        </p>
        <div className="menu-actions">
          <button type="button" className="btn btn-submit btn-large" onClick={onCampaign}>
            <IconTrophy size={18} /> Campaign
          </button>
          <button type="button" className="btn btn-ghost btn-large" onClick={onSandbox}>
            <IconFlask size={18} /> Sandbox Laboratory
          </button>
          <button type="button" className="btn btn-ghost btn-large" onClick={onHelp}>
            <IconBook size={18} /> How to Play
          </button>
        </div>
        <div className="menu-stats">
          <span><strong>100</strong> levels</span>
          <span className="dot-sep" />
          <span><strong>10</strong> certifications</span>
          <span className="dot-sep" />
          <span><strong>Deterministic</strong> simulation</span>
          <span className="dot-sep" />
          <span><strong>No solution shown</strong> — behavior is judged</span>
        </div>
        <div className="menu-settings">
          <button type="button" className={`toggle-pill ${sound ? 'on' : ''}`} onClick={toggleSound}>
            {sound ? <IconVolume size={14} /> : <IconVolumeOff size={14} />} Sound {sound ? 'on' : 'off'}
          </button>
          <button type="button" className={`toggle-pill ${reducedMotion ? 'on' : ''}`} onClick={toggleReducedMotion}>
            Reduced motion {reducedMotion ? 'on' : 'off'}
          </button>
          <button type="button" className={`toggle-pill ${highContrast ? 'on' : ''}`} onClick={toggleHighContrast}>
            High contrast {highContrast ? 'on' : 'off'}
          </button>
          <span className="text-scale" role="group" aria-label="Text size">
            <button type="button" className="icon-btn small" onClick={() => setTextScale(textScale - 0.1)} aria-label="Smaller text" title="Smaller text">A−</button>
            <span className="text-scale-value">{Math.round(textScale * 100)}%</span>
            <button type="button" className="icon-btn small" onClick={() => setTextScale(textScale + 0.1)} aria-label="Larger text" title="Larger text">A+</button>
          </span>
          <span className="theme-picker" role="group" aria-label="Canvas skin">
            {(['ivory', 'drafting', 'blueprint', 'slate'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`toggle-pill ${theme === t ? 'on' : ''}`}
                onClick={() => setTheme(t)}
                title={`Canvas skin: ${t}`}
              >
                {t}
              </button>
            ))}
          </span>
        </div>
        <CareerStrip progress={progress} />
      </div>
      <footer className="menu-footer">Think in states. Build the logic.</footer>
    </div>
  );
}

function medalClass(medal: string): string {
  return medal.toLowerCase().replace(/\s+/g, '-');
}

function CareerStrip({ progress }: { progress: Progress }) {
  const unlocked = new Set(progress.achievements ?? []);
  const recent = (progress.history ?? []).slice(-3).reverse();
  return (
    <details className="career-panel">
      <summary>
        Career — {unlocked.size}/{ACHIEVEMENTS.length} achievements · {progress.history?.length ?? 0} submissions
      </summary>
      <div className="career-achievements">
        {ACHIEVEMENTS.map((a) => (
          <span key={a.id} className={`career-achievement ${unlocked.has(a.id) ? 'unlocked' : ''}`} title={a.description}>
            {a.label}
          </span>
        ))}
      </div>
      {recent.length > 0 && (
        <div className="career-history">
          <div className="career-history-title">Recent submissions</div>
          {recent.map((h, i) => (
            <div key={i} className="career-history-row">
              <span className={h.passed ? 'career-pass' : 'career-fail'}>{h.passed ? 'Passed' : 'Failed'}</span>
              <span className="mono">{h.score}</span>
              <span>{h.medal}</span>
              <span className="mono">{new Date(h.at).toLocaleDateString()}</span>
            </div>
          ))}
        </div>
      )}
    </details>
  );
}

export function CampaignScreen({
  progress,
  onBack,
  onOpenLevel,
}: {
  progress: Progress;
  onBack: () => void;
  onOpenLevel: (levelId: number) => void;
}) {
  const playablePassed = ALL_LEVELS.filter((l) => progress.levels[l.id]?.passed).length;
  const totalBest = ALL_LEVELS.reduce((sum, l) => sum + (progress.levels[l.id]?.bestScore ?? 0), 0);

  return (
    <div className="screen-page">
      <header className="page-head">
        <button type="button" className="btn btn-ghost btn-small" onClick={onBack}>← Menu</button>
        <div>
          <h1>Campaign</h1>
          <p className="page-sub">{playablePassed}/{ALL_LEVELS.length} jobs passed · best scores total {totalBest}/{ALL_LEVELS.length * 1000}</p>
        </div>
      </header>

      {CERTIFICATIONS.map((cert) => (
        <section key={cert.index} className={`cert-section ${cert.playable ? '' : 'locked'}`}>
          <div className="cert-head">
            <span className="cert-badge">Cert {String(cert.index).padStart(2, '0')}</span>
            <div>
              <h2>{cert.title}</h2>
              <p>{cert.focus}</p>
            </div>
            {!cert.playable && (
              <span className="cert-lock-note"><IconLock size={13} /> In development</span>
            )}
          </div>

          {cert.playable ? (
            <div className="level-grid">
              {cert.levelTitles.map((title, i) => {
                const levelId = (cert.index - 1) * 10 + i + 1;
                const level = getLevel(levelId);
                const prog = progress.levels[levelId];
                const unlocked = isLevelUnlocked(progress, levelId);
                return (
                  <button
                    key={levelId}
                    type="button"
                    className={`level-card ${!unlocked ? 'locked' : ''} ${prog?.passed ? 'passed' : ''}`}
                    disabled={!unlocked || !level}
                    onClick={() => onOpenLevel(levelId)}
                  >
                    <span className="level-card-top">
                      <span className="level-num">{String(levelId).padStart(3, '0')}</span>
                      {prog?.passed ? (
                        <span className={`medal-chip small medal-${medalClass(prog.medal)}`}>{prog.medal}</span>
                      ) : !unlocked ? (
                        <IconLock size={15} className="level-lock" />
                      ) : level ? (
                        <span className="level-new">New job</span>
                      ) : null}
                    </span>
                    <span className="level-title">{title}</span>
                    <span className="level-brief">{level?.endResult ?? ''}</span>
                    {level && (
                      <span className="level-difficulty" title={`Difficulty: ${DIFFICULTY_LABEL[difficultyOf(level)]}`}>
                        {'●'.repeat(difficultyOf(level))}{'○'.repeat(5 - difficultyOf(level))}
                        <em>{DIFFICULTY_LABEL[difficultyOf(level)]}</em>
                      </span>
                    )}
                    {prog && (
                      <span className="level-score">
                        <IconTrophy size={13} /> Best {prog.bestScore}/1000
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="locked-levels">
              {cert.levelTitles.map((title, i) => (
                <span key={i} className="locked-level" title="Coming soon">
                  <IconLock size={11} /> {String((cert.index - 1) * 10 + i + 1).padStart(3, '0')} · {title}
                </span>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

export function BriefingScreen({
  levelId,
  progress,
  onBack,
  onStart,
  onResetDesign,
}: {
  levelId: number;
  progress: Progress;
  onBack: () => void;
  onStart: () => void;
  onResetDesign: () => void;
}) {
  const level = getLevel(levelId);
  if (!level) return null;
  const prog = progress.levels[levelId];

  return (
    <div className="screen-page narrow">
      <header className="page-head">
        <button type="button" className="btn btn-ghost btn-small" onClick={onBack}>← Campaign</button>
        <div>
          <h1>Level {String(levelId).padStart(3, '0')} — {level.title}</h1>
          <p className="page-sub">
            Certification {String(level.certification).padStart(2, '0')} · {CERTIFICATIONS[level.certification - 1]?.title} · {DIFFICULTY_LABEL[difficultyOf(level)]} difficulty · pass at {level.passScore}/1000
            {prog?.passed ? ` · best ${prog.bestScore} (${prog.medal})` : ''}
          </p>
        </div>
      </header>

      <section className="brief-card">
        <h2>The job</h2>
        <p className="brief-endresult">{level.endResult}</p>
        {level.description && <p className="brief-desc">{level.description}</p>}

        <h3>Required steps</h3>
        <ol className="brief-steps-list">
          {level.steps.map((s, i) => (
            <li key={i}><span className="step-num">{i + 1}</span>{s}</li>
          ))}
        </ol>

        <div className="brief-cols">
          <div>
            <h3>Signals you receive</h3>
            <ul className="signal-list">
              {level.catalogs.events.map((ev) => (
                <li key={ev.name}>
                  <span className="signal-dot event" />
                  <span>
                    <strong>{ev.label}</strong>{ev.description ? <em> — {ev.description}</em> : null}
                    {ev.payloadFields && ev.payloadFields.length > 0 && (
                      <span className="payload-fields">
                        {ev.payloadFields.map((f) => (
                          <span key={f.name} className="payload-chip">
                            {f.name}: {f.type === 'enum' ? (f.values ?? []).join(' | ') : f.type}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Outputs you control</h3>
            <ul className="signal-list">
              {level.catalogs.outputs.map((o) => (
                <li key={o.name}>
                  <span className="signal-dot output" />
                  <span><strong>{o.label}</strong> <em>(starts {o.initial ? 'ON' : 'OFF'})</em></span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {level.catalogs.variables.length > 0 && (
          <>
            <h3>Variables</h3>
            <ul className="signal-list">
              {level.catalogs.variables.map((v) => (
                <li key={v.name}>
                  <span className="signal-dot variable" />
                  <span><strong>{v.label}</strong> <em>({v.type}, starts {String(v.initial)})</em></span>
                </li>
              ))}
            </ul>
          </>
        )}

        {level.constraints && level.constraints.length > 0 && (
          <>
            <h3>Constraints</h3>
            <ul className="brief-constraints">
              {level.constraints.map((c, i) => <li key={i}>{c}</li>)}
            </ul>
          </>
        )}

        <h3>Acceptance criteria</h3>
        <ul className="acceptance-list big">
          {level.acceptance.map((a, i) => (
            <li key={i}><IconCheck size={15} className="accept-check" />{a}</li>
          ))}
        </ul>

        <p className="brief-note">
          Your design is judged on <strong>behavior</strong>, not on matching a reference diagram.
          Three hints are available — using them caps your medal, never blocks completion.
          {prog?.passed ? ' You can replay this job anytime to improve your score.' : ''}
        </p>

        <div className="brief-actions">
          <button type="button" className="btn btn-submit btn-large" onClick={onStart}>
            {prog ? 'Continue designing' : 'Start designing'} <IconChevronRight size={16} />
          </button>
          <button type="button" className="btn btn-ghost" onClick={onResetDesign} title="Discard the saved design for this level">
            Reset design
          </button>
        </div>
      </section>
    </div>
  );
}

export function HelpModal({ onClose }: { onClose: () => void }) {
  const legend: { kind: keyof typeof NODE_META; title: string; text: string }[] = [
    { kind: 'start', title: 'Start', text: 'The single entry point. Its wire defines the initial state.' },
    { kind: 'state', title: 'State', text: 'A resting condition of the machine. It waits here for events; entry/exit actions run on transitions.' },
    { kind: 'condition', title: 'Condition', text: 'A diamond that tests a guard (variable, output, or event payload) and routes flow down its True or False wire.' },
    { kind: 'action', title: 'Action', text: 'Performs one whitelisted operation as flow passes: set an output, update a variable, emit an event, drive a timer…' },
    { kind: 'end', title: 'End', text: 'Terminates the run with a success, failure, or cancelled outcome.' },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card help-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to play">
        <button type="button" className="icon-btn modal-close" onClick={onClose}>×</button>
        <h2>How to play</h2>
        <p className="help-lede">
          Every job is judged by <strong>observable behavior</strong> — outputs over time,
          across standard, edge-case, recovery and safety scenarios. Any topology that
          behaves correctly earns full marks; you never see a reference diagram.
        </p>

        <div className="help-loop">
          {['Read the job brief', 'Design your FSM', 'Simulate & step the trace', 'Diagnose failures', 'Refine & submit'].map((s, i) => (
            <span key={s} className="help-loop-step">
              <span className="step-num">{i + 1}</span> {s}
              {i < 4 && <IconChevronRight size={14} className="help-loop-arrow" />}
            </span>
          ))}
        </div>

        <h3>Nodes</h3>
        <div className="help-legend">
          {legend.map((l) => (
            <div key={l.kind} className="help-legend-row">
              <span className="palette-icon" style={{ color: NODE_META[l.kind].color, background: NODE_META[l.kind].colorSoft }}>
                <NodeKindIcon kind={l.kind} size={18} />
              </span>
              <span><strong>{l.title}</strong> — {l.text}</span>
            </div>
          ))}
        </div>

        <h3>Wiring rules</h3>
        <ul className="help-rules">
          <li>Drag from a node's right port to another node's left port. Condition diamonds have separate <strong>True</strong> / <strong>False</strong> ports.</li>
          <li>A wire leaving a <strong>State</strong> can be labeled with a trigger event; unlabeled wires are the fallback for any event.</li>
          <li>Actions and Conditions can sit between States — the compiler folds each path into one guarded transition.</li>
          <li>Every machine needs exactly one <strong>Start</strong>. Loops that never reach a State are rejected as zero-time loops.</li>
        </ul>

        <h3>Scoring (1000 pts)</h3>
        <p className="help-lede">
          Correctness 400 · Edge cases 150 · Recovery 150 · Safety 150 · Efficiency 100 · Structure 50.
          Violating a safety requirement fails the inspection outright. 950+ is Master Engineer.
        </p>

        <h3>Controls</h3>
        <div className="help-controls">
          <span><kbd>Drag node</kbd> move</span>
          <span><kbd>Middle-drag / Space+drag</kbd> pan</span>
          <span><kbd>Wheel</kbd> zoom</span>
          <span><kbd>Del</kbd> delete</span>
          <span><kbd>Ctrl+D</kbd> duplicate</span>
          <span><kbd>Ctrl+Z / Y</kbd> undo / redo</span>
        </div>
      </div>
    </div>
  );
}
