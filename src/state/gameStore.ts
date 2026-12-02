import { create } from 'zustand';
import type { SimSnapshot } from '../engine';

/**
 * Shared UI state. React reads simulation data ONLY through `snapshot`, which
 * the SimulationDriver publishes at a throttled rate. Commands go to the
 * simulation via the GameSession, never by writing into this store.
 */
export interface GameStore {
  snapshot: SimSnapshot | null;
  /** Ticks dropped recently because the machine fell behind. */
  overloaded: boolean;
  setSnapshot: (snapshot: SimSnapshot) => void;
  setOverloaded: (overloaded: boolean) => void;
}

export const useGameStore = create<GameStore>()((set) => ({
  snapshot: null,
  overloaded: false,
  setSnapshot: (snapshot) => set({ snapshot }),
  setOverloaded: (overloaded) => set({ overloaded }),
}));
