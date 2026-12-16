import { create } from 'zustand';

export interface PreferencesState {
  loaded: boolean;
  loadPreferences: () => Promise<void>;
}

export const usePreferencesStore = create<PreferencesState>((set) => ({
  loaded: false,

  loadPreferences: () => {
    set({ loaded: true });
    return Promise.resolve();
  },
}));
