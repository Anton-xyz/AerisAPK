import { create } from 'zustand';
import { Preferences } from '@capacitor/preferences';

const KEY_LOW_QUALITY_3D = 'aeris_low_quality_3d';

export interface PreferencesState {
  loaded: boolean;
  lowQuality3D: boolean;
  loadPreferences: () => Promise<void>;
  setLowQuality3D: (value: boolean) => Promise<void>;
}

export const usePreferencesStore = create<PreferencesState>((set) => ({
  loaded: false,
  lowQuality3D: false,

  loadPreferences: async () => {
    try {
      const { value } = await Preferences.get({ key: KEY_LOW_QUALITY_3D });
      set({ lowQuality3D: value === 'true', loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  setLowQuality3D: async (value) => {
    set({ lowQuality3D: value });
    try {
      await Preferences.set({ key: KEY_LOW_QUALITY_3D, value: value ? 'true' : 'false' });
    } catch {
      // ignore storage failure
    }
  },
}));
