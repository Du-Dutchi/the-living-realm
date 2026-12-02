import { create } from 'zustand';
import type { SimSnapshot, TilePoint } from '../engine';

/**
 * Shared UI state. React reads simulation data ONLY through `snapshot`, which
 * the SimulationDriver publishes at a throttled rate. Commands go to the
 * simulation via the GameSession, never by writing into this store.
 */
export interface GameStore {
  snapshot: SimSnapshot | null;
  /** Ticks dropped recently because the machine fell behind. */
  overloaded: boolean;
  /** Tile under the mouse cursor (set by the renderer, only when it changes). */
  hoveredTile: TilePoint | null;
  setSnapshot: (snapshot: SimSnapshot) => void;
  setOverloaded: (overloaded: boolean) => void;
  setHoveredTile: (tile: TilePoint | null) => void;
}

export const useGameStore = create<GameStore>()((set) => ({
  snapshot: null,
  overloaded: false,
  hoveredTile: null,
  setSnapshot: (snapshot) => set({ snapshot }),
  setOverloaded: (overloaded) => set({ overloaded }),
  setHoveredTile: (hoveredTile) => set({ hoveredTile }),
}));
