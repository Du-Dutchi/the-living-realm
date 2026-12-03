import { create } from 'zustand';
import type { PolicyId, SimSnapshot, TilePoint } from '../engine';

/** The management panels, in dock order. */
export const PANEL_IDS = ['government', 'settlement', 'settlements', 'population', 'resources', 'economy', 'technology', 'hazards', 'map', 'chronicle'] as const;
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
  /** Whether trade routes and the goods on them are drawn over the map. */
  tradeOverlay: boolean;
  /** Whether the full technology tree is open over the map. */
  techTreeOpen: boolean;
  /** Settlement whose figures the panels show (null = the capital). */
  viewedSettlementId: number | null;
  /** Waiting for the player to click where a new settlement should go. */
  designating: boolean;
  /** Point the player chose for a new settlement (the council's judgement is shown for it). */
  proposal: TilePoint | null;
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
  toggleTrade: () => void;
  setTechTree: (open: boolean) => void;
  setViewedSettlement: (id: number | null) => void;
  /** Starts (or cancels) choosing a place for a new settlement; the suitability overlay comes on to help. */
  setDesignating: (on: boolean) => void;
  setProposal: (point: TilePoint | null) => void;
  /** In-game menu (save, load, settings, quit) and the debug overlay (F3). */
  gameMenuOpen: boolean;
  debugOpen: boolean;
  setGameMenu: (open: boolean) => void;
  toggleDebug: () => void;
  /** Observation mode (U): the interface steps aside so the realm can be watched. */
  observing: boolean;
  setObserving: (on: boolean) => void;
  /** Back to a fresh state for a new or loaded game. */
  resetForNewGame: () => void;
}

const FRESH = {
  snapshot: null,
  overloaded: false,
  hoveredTile: null,
  selectedCitizenId: null,
  activePanel: null,
  focusPolicy: null,
  suitabilityOverlay: false,
  tradeOverlay: false,
  techTreeOpen: false,
  viewedSettlementId: null,
  designating: false,
  proposal: null,
  gameMenuOpen: false,
  observing: false,
} as const;

export const useGameStore = create<GameStore>()((set) => ({
  gameMenuOpen: false,
  debugOpen: false,
  setGameMenu: (gameMenuOpen) => set({ gameMenuOpen }),
  toggleDebug: () => set((s) => ({ debugOpen: !s.debugOpen })),
  observing: false,
  setObserving: (observing) => set({ observing }),
  resetForNewGame: () => set({ ...FRESH }),
  snapshot: null,
  overloaded: false,
  hoveredTile: null,
  selectedCitizenId: null,
  activePanel: null,
  focusPolicy: null,
  councilOpen: true,
  suitabilityOverlay: false,
  tradeOverlay: false,
  techTreeOpen: false,
  viewedSettlementId: null,
  designating: false,
  proposal: null,
  setSnapshot: (snapshot) => set({ snapshot }),
  setOverloaded: (overloaded) => set({ overloaded }),
  setHoveredTile: (hoveredTile) => set({ hoveredTile }),
  selectCitizen: (selectedCitizenId) => set({ selectedCitizenId }),
  togglePanel: (id) => set((s) => ({ activePanel: s.activePanel === id ? null : id, focusPolicy: null })),
  openPanel: (activePanel) => set({ activePanel, focusPolicy: null }),
  showPolicy: (focusPolicy) => set({ activePanel: 'government', focusPolicy }),
  toggleCouncil: () => set((s) => ({ councilOpen: !s.councilOpen })),
  toggleSuitability: () => set((s) => ({ suitabilityOverlay: !s.suitabilityOverlay })),
  toggleTrade: () => set((s) => ({ tradeOverlay: !s.tradeOverlay })),
  setTechTree: (techTreeOpen) => set({ techTreeOpen }),
  setViewedSettlement: (viewedSettlementId) => set({ viewedSettlementId }),
  setDesignating: (designating) => set((s) => ({ designating, proposal: designating ? null : s.proposal, suitabilityOverlay: designating || s.suitabilityOverlay })),
  setProposal: (proposal) => set({ proposal, designating: false }),
}));

/** The settlement the panels describe, for Simulation queries (undefined = the capital). */
export function viewedSettlement(): number | undefined {
  return useGameStore.getState().viewedSettlementId ?? undefined;
}
