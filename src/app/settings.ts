import { create } from 'zustand';
import { loadSettings, saveSettings, type Settings } from '../persistence/storage';
import { setSoundEnabled, setMasterVolume } from '../effects/sound';

interface SettingsState extends Settings {
  toggleSound: () => void;
  toggleReducedMotion: () => void;
  toggleHighContrast: () => void;
  setTextScale: (scale: number) => void;
  setTheme: (theme: Settings['theme']) => void;
}

function persist(state: Settings): void {
  saveSettings({
    sound: state.sound,
    reducedMotion: state.reducedMotion,
    highContrast: state.highContrast,
    textScale: state.textScale,
    theme: state.theme,
  });
}

export const useSettings = create<SettingsState>()((set, get) => {
  const initial = loadSettings();
  setSoundEnabled(initial.sound);
  return {
    ...initial,
    toggleSound: () => {
      const next = !get().sound;
      setSoundEnabled(next);
      setMasterVolume(next ? 1 : 0);
      set({ sound: next });
      persist(get());
    },
    toggleReducedMotion: () => {
      set({ reducedMotion: !get().reducedMotion });
      persist(get());
    },
    toggleHighContrast: () => {
      set({ highContrast: !get().highContrast });
      persist(get());
    },
    setTextScale: (scale) => {
      const clamped = Math.min(1.5, Math.max(0.9, Math.round(scale * 100) / 100));
      set({ textScale: clamped });
      persist(get());
    },
    setTheme: (theme) => {
      set({ theme });
      persist(get());
    },
  };
});
