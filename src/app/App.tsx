import { useCallback, useEffect, useState } from 'react';
import { BriefingScreen, CampaignScreen, HelpModal, MenuScreen } from './screens';
import { EditorScreen } from '../editor/EditorScreen';
import { clearGraph, loadProgress, type Progress } from '../persistence/storage';
import { useSettings } from './settings';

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

  useEffect(() => {
    document.body.classList.toggle('reduced-motion', reducedMotion);
  }, [reducedMotion]);

  const refreshProgress = useCallback(() => setProgress(loadProgress()), []);

  const resetDesign = useCallback((levelId: number) => {
    clearGraph(`level:${levelId}`);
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
    </div>
  );
}
