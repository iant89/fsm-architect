import { create } from 'zustand';
import { loadSettings, saveSettings, type Settings } from '../persistence/storage';
import { setSoundEnabled } from '../effects/sound';

interface SettingsState extends Settings {
  toggleSound: () => void;
  toggleReducedMotion: () => void;
}

export const useSettings = create<SettingsState>()((set, get) => {
  const initial = loadSettings();
  setSoundEnabled(initial.sound);
  return {
    ...initial,
    toggleSound: () => {
      const next = !get().sound;
      setSoundEnabled(next);
      set({ sound: next });
      saveSettings({ sound: next, reducedMotion: get().reducedMotion });
    },
    toggleReducedMotion: () => {
      const next = !get().reducedMotion;
      set({ reducedMotion: next });
      saveSettings({ sound: get().sound, reducedMotion: next });
    },
  };
});
