import { create } from 'zustand';
import type { GameSession } from '../app/GameSession';

/** Which screen is showing, and the game being played (if any). */
export interface AppStore {
  session: GameSession | null;
  /** The save slot this game was loaded from or last saved to ("Save" writes here). */
  slot: { id: string; name: string } | null;
  /** A one-off message for the player (load recovered from a backup, save failed …). */
  notice: { text: string; tone: 'info' | 'warning' | 'error' } | null;
  setSession: (session: GameSession | null) => void;
  setSlot: (slot: { id: string; name: string } | null) => void;
  setNotice: (notice: AppStore['notice']) => void;
}

export const useAppStore = create<AppStore>()((set) => ({
  session: null,
  slot: null,
  notice: null,
  setSession: (session) => set({ session }),
  setSlot: (slot) => set({ slot }),
  setNotice: (notice) => set({ notice }),
}));
