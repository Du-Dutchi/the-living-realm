import { create } from 'zustand';
import type { PolicyId, SimSnapshot, TilePoint } from '../engine';

/** The management panels, in dock order. */
export const PANEL_IDS = ['government', 'settlement', 'population', 'resources', 'economy', 'technology', 'map', 'chronicle'] as const;
export type PanelId = (typeof PANEL_IDS)[number];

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
  /** Management panel open in the drawer, if any. */
  activePanel: PanelId | null;
  /** A policy to highlight in the Government panel (e.g. from an advisor). */
  focusPolicy: PolicyId | null;
  /** Whether the advisors' council is expanded. */
  councilOpen: boolean;
  /** Whether the settlement suitability overlay is drawn over the map. */
  suitabilityOverlay: boolean;
  setSnapshot: (snapshot: SimSnapshot) => void;
  setOverloaded: (overloaded: boolean) => void;
  setHoveredTile: (tile: TilePoint | null) => void;
  selectCitizen: (id: number | null) => void;
  /** Opens a panel, or closes it if it is already open. */
  togglePanel: (id: PanelId) => void;
  openPanel: (id: PanelId | null) => void;
  /** Opens the Government panel with a policy highlighted. */
  showPolicy: (id: PolicyId) => void;
  toggleCouncil: () => void;
  toggleSuitability: () => void;
}

export const useGameStore = create<GameStore>()((set) => ({
  snapshot: null,
  overloaded: false,
  hoveredTile: null,
  selectedCitizenId: null,
  activePanel: null,
  focusPolicy: null,
  councilOpen: true,
  suitabilityOverlay: false,
  setSnapshot: (snapshot) => set({ snapshot }),
  setOverloaded: (overloaded) => set({ overloaded }),
  setHoveredTile: (hoveredTile) => set({ hoveredTile }),
  selectCitizen: (selectedCitizenId) => set({ selectedCitizenId }),
  togglePanel: (id) => set((s) => ({ activePanel: s.activePanel === id ? null : id, focusPolicy: null })),
  openPanel: (activePanel) => set({ activePanel, focusPolicy: null }),
  showPolicy: (focusPolicy) => set({ activePanel: 'government', focusPolicy }),
  toggleCouncil: () => set((s) => ({ councilOpen: !s.councilOpen })),
  toggleSuitability: () => set((s) => ({ suitabilityOverlay: !s.suitabilityOverlay })),
}));
