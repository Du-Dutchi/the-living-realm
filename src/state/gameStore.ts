import { create } from 'zustand';
import type { SimSnapshot, TilePoint } from '../engine';

/**
 * Shared UI state. React reads simulation data ONLY through `snapshot`, which
 * the SimulationDriver publishes at a throttled rate, and through read-only
 * Simulation queries. Commands go to the simulation via the GameSession,
 * never by writing into this store.
 */
export interface GameStore {
  snapshot: SimSnapshot | null;
  /** Ticks dropped recently because the machine fell behind. */
  overloaded: boolean;
  /** Tile under the mouse cursor (set by the renderer, only when it changes). */
  hoveredTile: TilePoint | null;
  /** Citizen being observed in the inspector (observation only — no commands). */
  selectedCitizenId: number | null;
  /** Whether the governance panel is expanded, and which tab it shows. */
  governanceOpen: boolean;
  governanceTab: GovernanceTab;
  setSnapshot: (snapshot: SimSnapshot) => void;
  setOverloaded: (overloaded: boolean) => void;
  setHoveredTile: (tile: TilePoint | null) => void;
  selectCitizen: (id: number | null) => void;
  toggleGovernance: () => void;
  /** Opens the panel on `tab`, or collapses it if that tab is already showing. */
  toggleGovernanceTab: (tab: GovernanceTab) => void;
  setGovernanceTab: (tab: GovernanceTab) => void;
}

export type GovernanceTab = 'policies' | 'development' | 'settlement';

export const useGameStore = create<GameStore>()((set) => ({
  snapshot: null,
  overloaded: false,
  hoveredTile: null,
  selectedCitizenId: null,
  governanceOpen: true,
  governanceTab: 'policies',
  setSnapshot: (snapshot) => set({ snapshot }),
  setOverloaded: (overloaded) => set({ overloaded }),
  setHoveredTile: (hoveredTile) => set({ hoveredTile }),
  selectCitizen: (selectedCitizenId) => set({ selectedCitizenId }),
  toggleGovernance: () => set((s) => ({ governanceOpen: !s.governanceOpen })),
  toggleGovernanceTab: (tab) =>
    set((s) => (s.governanceOpen && s.governanceTab === tab ? { governanceOpen: false } : { governanceOpen: true, governanceTab: tab })),
  setGovernanceTab: (governanceTab) => set({ governanceTab }),
}));
