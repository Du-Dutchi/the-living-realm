import { create } from 'zustand';
import { BUILDING_ROTATIONS, type BuildingRotation, type BuildingType, type PathGrade, type PlacementCheck, type PolicyId, type SimSnapshot, type TilePoint } from '../engine';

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
  /** Art comparison in the opt-in graphics settlement. */
  spritePilot: 'baked' | 'current' | null;
  setSpritePilot: (mode: GameStore['spritePilot']) => void;
  snapshot: SimSnapshot | null;
  /** Ticks dropped recently because the machine fell behind. */
  overloaded: boolean;
  /** Tile under the mouse cursor (set by the renderer, only when it changes). */
  hoveredTile: TilePoint | null;
  /** Citizen being observed in the inspector (observation only — no commands). */
  selectedCitizenId: number | null;
  selectedRaids: readonly number[];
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
  selectRaids: (ids: readonly number[]) => void;
  raidOrder: { readonly ids: readonly number[]; readonly tile: TilePoint } | null;
  requestRaidOrder: (tile: TilePoint) => void;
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
  /** Whether the build catalog is open (B). */
  buildOpen: boolean;
  /** Building type being placed on the map (from the catalog), else null. */
  placing: BuildingType | null;
  placementRotation: BuildingRotation;
  rotatePlacement: () => void;
  diagonalGrid: boolean;
  toggleDiagonalGrid: () => void;
  /** The placement check for `placing` at the hovered tile (drawn as a green or red footprint). */
  placementCheck: PlacementCheck | null;
  /** A click on the map while placing, waiting for the placement controller to order it. */
  placeRequest: { readonly x: number; readonly y: number; readonly keep: boolean; readonly rotation: BuildingRotation; readonly seq: number } | null;
  /** Path grade being laid (from the catalog), else null. Left-drag on the map paints a stroke. */
  pathing: PathGrade | null;
  /** Tiles of the stroke being dragged (empty when not dragging). */
  pathStroke: readonly TilePoint[];
  /** Per tile of the stroke (or the hovered tile): why the path can't go there, or null. */
  pathCheck: { readonly tiles: readonly TilePoint[]; readonly reasons: ReadonlyArray<string | null> } | null;
  /** A finished stroke, waiting for the path controller to order it. */
  pathRequest: { readonly tiles: readonly TilePoint[]; readonly seq: number } | null;
  setPathing: (grade: PathGrade | null) => void;
  setPathStroke: (tiles: readonly TilePoint[]) => void;
  setPathCheck: (check: GameStore['pathCheck']) => void;
  requestPath: (tiles: readonly TilePoint[]) => void;
  /** Building selected on the map (its inspector offers cancel, demolish and queue order). */
  selectedBuildingId: number | null;
  /** Result of the last build command, shown briefly. */
  buildMessage: { readonly text: string; readonly ok: boolean; readonly seq: number } | null;
  setBuildOpen: (open: boolean) => void;
  /** Starts placing a building type (null stops). */
  setPlacing: (type: BuildingType | null) => void;
  setPlacementCheck: (check: PlacementCheck | null) => void;
  requestPlacement: (x: number, y: number, keep: boolean) => void;
  selectBuilding: (id: number | null) => void;
  showBuildMessage: (text: string, ok: boolean) => void;
  /** The right-click menu on a building, at a screen point (null when closed). */
  buildingMenu: { readonly id: number; readonly x: number; readonly y: number } | null;
  openBuildingMenu: (id: number, x: number, y: number) => void;
  closeBuildingMenu: () => void;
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
  spritePilot: null,
  raidOrder: null,
  snapshot: null,
  overloaded: false,
  hoveredTile: null,
  selectedCitizenId: null,
  selectedRaids: [],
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
  buildOpen: false,
  placing: null,
  placementRotation: 0,
  diagonalGrid: false,
  pathing: null,
  pathStroke: [],
  pathCheck: null,
  pathRequest: null,
  placementCheck: null,
  placeRequest: null,
  selectedBuildingId: null,
  buildMessage: null,
  buildingMenu: null,
} as const;

export const useGameStore = create<GameStore>()((set) => ({
  spritePilot: null,
  setSpritePilot: (spritePilot) => set({ spritePilot }),
  raidOrder: null,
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
  selectedRaids: [],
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
  selectCitizen: (selectedCitizenId) => set({ selectedCitizenId, selectedRaids: [], ...(selectedCitizenId !== null ? { selectedBuildingId: null } : {}) }),
  selectRaids: (selectedRaids) => set({ selectedRaids, selectedCitizenId: null, selectedBuildingId: null, buildingMenu: null }),
  requestRaidOrder: (tile) => set((s) => ({ raidOrder: { ids: s.selectedRaids, tile } })),
  togglePanel: (id) => set((s) => ({ activePanel: s.activePanel === id ? null : id, focusPolicy: null })),
  openPanel: (activePanel) => set({ activePanel, focusPolicy: null }),
  showPolicy: (focusPolicy) => set({ activePanel: 'government', focusPolicy }),
  toggleCouncil: () => set((s) => ({ councilOpen: !s.councilOpen })),
  toggleSuitability: () => set((s) => ({ suitabilityOverlay: !s.suitabilityOverlay })),
  toggleTrade: () => set((s) => ({ tradeOverlay: !s.tradeOverlay })),
  setTechTree: (techTreeOpen) => set({ techTreeOpen }),
  setViewedSettlement: (viewedSettlementId) => set({ viewedSettlementId }),
  buildOpen: false,
  placing: null,
  placementRotation: 0,
  diagonalGrid: false,
  rotatePlacement: () => set((s) => s.placing
    ? { placementRotation: BUILDING_ROTATIONS[(s.placementRotation + 1) % BUILDING_ROTATIONS.length]!, placementCheck: null }
    : s),
  toggleDiagonalGrid: () => set((s) => ({ diagonalGrid: !s.diagonalGrid, pathStroke: [], pathCheck: null })),
  placementCheck: null,
  placeRequest: null,
  pathing: null,
  pathStroke: [],
  pathCheck: null,
  pathRequest: null,
  selectedBuildingId: null,
  buildMessage: null,
  setBuildOpen: (buildOpen) =>
    set((s) => ({ buildOpen, placing: buildOpen ? s.placing : null, placementCheck: buildOpen ? s.placementCheck : null, ...(buildOpen ? {} : { pathing: null, pathStroke: [], pathCheck: null }) })),
  setPlacing: (placing) =>
    set({ placing, placementRotation: 0, placementCheck: null, designating: false, proposal: null, ...(placing ? { buildOpen: true, selectedBuildingId: null, pathing: null, pathStroke: [], pathCheck: null } : {}) }),
  setPathing: (pathing) =>
    set({ pathing, pathStroke: [], pathCheck: null, ...(pathing ? { buildOpen: true, selectedBuildingId: null, placing: null, placementCheck: null, designating: false, proposal: null } : {}) }),
  setPathStroke: (pathStroke) => set({ pathStroke }),
  setPathCheck: (pathCheck) => set({ pathCheck }),
  requestPath: (tiles) => set((s) => ({ pathRequest: { tiles, seq: (s.pathRequest?.seq ?? 0) + 1 }, pathStroke: [] })),
  setPlacementCheck: (placementCheck) => set({ placementCheck }),
  requestPlacement: (x, y, keep) => set((s) => ({ placeRequest: { x, y, keep, rotation: s.placementRotation, seq: (s.placeRequest?.seq ?? 0) + 1 } })),
  selectBuilding: (selectedBuildingId) => set(selectedBuildingId === null ? { selectedBuildingId } : { selectedBuildingId, selectedCitizenId: null }),
  showBuildMessage: (text, ok) => set((s) => ({ buildMessage: { text, ok, seq: (s.buildMessage?.seq ?? 0) + 1 } })),
  buildingMenu: null,
  openBuildingMenu: (id, x, y) => set({ buildingMenu: { id, x, y } }),
  closeBuildingMenu: () => set({ buildingMenu: null }),
  setDesignating: (designating) => set((s) => ({ designating, proposal: designating ? null : s.proposal, suitabilityOverlay: designating || s.suitabilityOverlay, ...(designating ? { placing: null, placementCheck: null, pathing: null, pathStroke: [], pathCheck: null } : {}) })),
  setProposal: (proposal) => set({ proposal, designating: false }),
}));

/** The settlement the panels describe, for Simulation queries (undefined = the capital). */
export function viewedSettlement(): number | undefined {
  return useGameStore.getState().viewedSettlementId ?? undefined;
}
