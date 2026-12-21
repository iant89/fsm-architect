import { useCallback, useEffect, useState } from 'react';
import { BriefingScreen, CampaignScreen, HelpModal, MenuScreen } from './screens';
import { EditorScreen } from '../editor/EditorScreen';
import { clearFailureRecord, clearGraph, loadProgress, type Progress } from '../persistence/storage';
import { useSettings } from './settings';
import { migrateFromLocalStorage } from '../persistence/idb';
import { CheatMenu } from './CheatMenu';

type View =
  | { kind: 'menu' }
  | { kind: 'campaign' }
  | { kind: 'briefing'; levelId: number }
  | { kind: 'editor'; levelId: number }
  | { kind: 'sandbox' };

export default function App() {
  const [view, setView] = useState<View>({ kind: 'menu' });
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [helpOpen, setHelpOpen] = useState(false);
  const reducedMotion = useSettings((s) => s.reducedMotion);
  const highContrast = useSettings((s) => s.highContrast);
  const textScale = useSettings((s) => s.textScale);
  const theme = useSettings((s) => s.theme);

  /* One-time legacy localStorage → IndexedDB migration (§15.8). */
  useEffect(() => {
    void migrateFromLocalStorage([
      { store: 'graphs', key: 'graph:sandbox:v1', legacyKey: 'fsm-architect:graph:sandbox:v1' },
      { store: 'progress', key: 'progress:v1', legacyKey: 'fsm-architect:progress:v1' },
      { store: 'settings', key: 'settings:v1', legacyKey: 'fsm-architect:settings:v1' },
    ]);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('reduced-motion', reducedMotion);
    document.body.classList.toggle('high-contrast', highContrast);
    document.documentElement.style.fontSize = `${16 * textScale}px`;
    document.documentElement.style.setProperty('--text-scale', String(textScale));
    document.body.dataset.theme = theme;
    document.body.classList.toggle('theme-drafting', theme === 'drafting');
    document.body.classList.toggle('theme-blueprint', theme === 'blueprint');
    document.body.classList.toggle('theme-slate', theme === 'slate');
  }, [reducedMotion, highContrast, textScale, theme]);

  const refreshProgress = useCallback(() => setProgress(loadProgress()), []);

  const resetDesign = useCallback((levelId: number) => {
    clearGraph(`level:${levelId}`);
    clearFailureRecord(levelId);
  }, []);

  return (
    <div className="app">
      {view.kind === 'menu' && (
        <MenuScreen
          onCampaign={() => setView({ kind: 'campaign' })}
          onSandbox={() => setView({ kind: 'sandbox' })}
          onHelp={() => setHelpOpen(true)}
        />
      )}
      {view.kind === 'campaign' && (
        <CampaignScreen
          progress={progress}
          onBack={() => setView({ kind: 'menu' })}
          onOpenLevel={(levelId) => setView({ kind: 'briefing', levelId })}
        />
      )}
      {view.kind === 'briefing' && (
        <BriefingScreen
          levelId={view.levelId}
          progress={progress}
          onBack={() => setView({ kind: 'campaign' })}
          onStart={() => setView({ kind: 'editor', levelId: view.levelId })}
          onResetDesign={() => resetDesign(view.levelId)}
        />
      )}
      {view.kind === 'editor' && (
        <EditorScreen
          levelId={view.levelId}
          onExit={() => setView({ kind: 'briefing', levelId: view.levelId })}
          onOpenLevel={(levelId) => setView({ kind: 'editor', levelId })}
          onExitToCampaign={() => setView({ kind: 'campaign' })}
          onProgressChanged={refreshProgress}
        />
      )}
      {view.kind === 'sandbox' && (
        <EditorScreen
          levelId={null}
          onExit={() => setView({ kind: 'menu' })}
          onOpenLevel={(levelId) => setView({ kind: 'editor', levelId })}
          onExitToCampaign={() => setView({ kind: 'menu' })}
          onProgressChanged={refreshProgress}
        />
      )}
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
      <CheatMenu />
    </div>
  );
}
