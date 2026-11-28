import { create } from 'zustand';

interface BackOverlayState {
  closeHandlers: Array<() => void>;
  register: (handler: () => void) => () => void;
  tryCloseTop: () => boolean;
}

export const useBackOverlayStore = create<BackOverlayState>((set, get) => ({
  closeHandlers: [],

  register: (handler) => {
    set((state) => ({ closeHandlers: [...state.closeHandlers, handler] }));
    return () => {
      set((state) => ({
        closeHandlers: state.closeHandlers.filter((h) => h !== handler),
      }));
    };
  },

  tryCloseTop: () => {
    const handlers = get().closeHandlers;
    const top = handlers[handlers.length - 1];
    if (!top) return false;
    top();
    return true;
  },
}));
