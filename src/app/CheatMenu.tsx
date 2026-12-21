/**
 * Cheat menu — an explicit, opt-in developer/accessibility panel.
 *
 * Every gameplay cheat can be used a limited number of times per session
 * (LIMITED_USES) unless "Unlimited cheats" is switched on, in which case the
 * caps come off and the hint-medal penalty is waived.
 */

import { useEffect } from 'react';
import { useEditorStore } from '../editor/store';
import {
  cheatUsesLeft,
  LIMITED_USES,
  useCheatStore,
  type CheatId,
} from './cheatState';
import { IconX } from '../components/icons';

function remainingLabel(id: CheatId): string {
  const left = cheatUsesLeft(id);
  return left === Infinity ? 'Unlimited' : `${left} left`;
}

export function CheatMenu() {
  const open = useCheatStore((s) => s.open);
  const setOpen = useCheatStore((s) => s.setOpen);
  const unlimited = useCheatStore((s) => s.unlimited);
  const setUnlimited = useCheatStore((s) => s.setUnlimited);
  const showBadge = useCheatStore((s) => s.showBadge);
  const setShowBadge = useCheatStore((s) => s.setShowBadge);
  const version = useCheatStore((s) => s.version);

  const level = useEditorStore((s) => s.level);
  const sandbox = useEditorStore((s) => s.sandbox);
  const revealSolution = useEditorStore((s) => s.revealSolution);
  const cheatPassLevel = useEditorStore((s) => s.cheatPassLevel);
  const cheatUnlockAll = useEditorStore((s) => s.cheatUnlockAll);
  const cheatRevealHints = useEditorStore((s) => s.cheatRevealHints);
  const cheatResetProgress = useEditorStore((s) => s.cheatResetProgress);

  /* Global shortcut: Ctrl+Shift+Alt+C toggles the cheat menu from anywhere. */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        useCheatStore.getState().toggleOpen();
      }
      if (e.key === 'Escape' && useCheatStore.getState().open) {
        useCheatStore.getState().setOpen(false);
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  const inLevel = !!level && !sandbox;

  return (
    <>
      {showBadge && (
        <button
          type="button"
          className={`cheat-fab ${unlimited ? 'unlimited' : ''}`}
          onClick={() => setOpen(!open)}
          title="Cheat menu (Ctrl+Shift+Alt+C)"
          aria-label="Open cheat menu"
        >
          ⚗ Cheats{unlimited ? ' ∞' : ''}
        </button>
      )}
      {open && (
        <div className="cheat-backdrop" onClick={() => setOpen(false)} role="presentation">
          <div
            className="cheat-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Cheat menu"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cheat-head">
              <h2>Cheat Menu</h2>
              <button type="button" className="icon-btn small" onClick={() => setOpen(false)} aria-label="Close cheat menu">
                <IconX size={14} />
              </button>
            </div>
            <p className="cheat-lede">
              Debug helpers. Each cheat works {LIMITED_USES} times per session unless unlimited
              cheats are enabled. Using cheats does not affect achievements unless you want it to.
            </p>

            <div className="cheat-section">
              <div className="cheat-section-title">Options</div>
              <label className="cheat-row">
                <input
                  type="checkbox"
                  checked={unlimited}
                  onChange={(e) => setUnlimited(e.target.checked)}
                />
                <span>
                  <strong>Enable unlimited cheats</strong>
                  <em>No use limits, and hints no longer cap your medal.</em>
                </span>
              </label>
              <label className="cheat-row">
                <input
                  type="checkbox"
                  checked={showBadge}
                  onChange={(e) => setShowBadge(e.target.checked)}
                />
                <span>
                  <strong>Show the cheat button</strong>
                  <em>Floating button in the corner. Shortcut still works when hidden.</em>
                </span>
              </label>
            </div>

            <div className="cheat-section">
              <div className="cheat-section-title">Build</div>
              <button
                type="button"
                className="btn btn-ghost cheat-action"
                disabled={!inLevel || (!unlimited && cheatUsesLeft('buildSolution') === 0)}
                onClick={() => void revealSolution()}
                title={inLevel ? 'Replace the canvas with the reference solution' : 'Open a campaign level first'}
              >
                <span>Build the solution</span>
                <em>{inLevel ? remainingLabel('buildSolution') : 'campaign levels only'}</em>
              </button>
              <button
                type="button"
                className="btn btn-ghost cheat-action"
                disabled={!inLevel || (!unlimited && cheatUsesLeft('passLevel') === 0)}
                onClick={() => cheatPassLevel()}
                title="Mark the current level as passed with 1000 points"
              >
                <span>Pass this level (1000 pts)</span>
                <em>{inLevel ? remainingLabel('passLevel') : 'campaign levels only'}</em>
              </button>
              <button
                type="button"
                className="btn btn-ghost cheat-action"
                disabled={!inLevel || (!unlimited && cheatUsesLeft('revealHints') === 0)}
                onClick={() => cheatRevealHints()}
                title="Reveal all three hints for the current level"
              >
                <span>Reveal all hints</span>
                <em>{inLevel ? remainingLabel('revealHints') : 'campaign levels only'}</em>
              </button>
            </div>

            <div className="cheat-section">
              <div className="cheat-section-title">Campaign</div>
              <button
                type="button"
                className="btn btn-ghost cheat-action"
                disabled={!unlimited && cheatUsesLeft('unlockAll') === 0}
                onClick={() => cheatUnlockAll()}
              >
                <span>Unlock all 100 levels</span>
                <em>{remainingLabel('unlockAll')}</em>
              </button>
              <button
                type="button"
                className="btn btn-danger-ghost cheat-action"
                disabled={!unlimited && cheatUsesLeft('resetProgress') === 0}
                onClick={() => {
                  if (window.confirm('Clear all campaign progress, achievements and history?')) {
                    cheatResetProgress();
                  }
                }}
              >
                <span>Reset campaign progress</span>
                <em>{remainingLabel('resetProgress')}</em>
              </button>
            </div>
            <p className="cheat-foot" data-version={version}>
              {unlimited ? '∞ Unlimited cheats active.' : `Limited mode — ${LIMITED_USES} uses per cheat.`}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
