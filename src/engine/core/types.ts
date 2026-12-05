import type { WildlifeState } from '../wildlife';
import type { ProgressState } from '../progress';
import type { HazardState } from '../hazards/effects';
import type { WellbeingState } from '../citizens/needs';
import type { AdvisorState } from '../advisors';
import type { Building, BuildingType } from '../buildings';
import type { ChronicleState } from '../chronicle';
import type { DiscoveryState, ExplorationState, FeatureIndex, RegionGrid, VisibilityMap } from '../exploration';
import type { TileChangeLog } from './changes';
import type { PathNetwork, RoadWorksState } from '../infrastructure';
import type { TradeState } from '../trade/types';
import type { PlanningState } from '../planning/state';
import type { Citizen, DeathCause } from '../citizens/types';
import type { Household } from '../population/households';
import type { SettlementMetrics } from '../wellbeing/metrics';
import type { ExpansionState } from '../expansion';
import type { PathService } from '../pathfinding';
import type { PolicyId, PolicyState, PresetId } from '../policies';
import type { Stockpile } from '../resources';
import type { RedOnesState } from '../redOnes';
import type { Settlement } from '../settlements';
import type { TaskBoard } from '../tasks';
import type { StartSite } from '../world/StartSite';
import type { WorldMap } from '../world/WorldMap';
import type { CalendarDate } from './calendar';
import type { Rng } from './rng';
import type { SimSpeed } from './SimulationClock';

/**
 * The complete simulation state. Systems mutate this during a tick; nothing
 * outside the engine may mutate it (the UI changes policies via Simulation
 * commands).
 */
export interface SimulationState {
  readonly seed: number;
  readonly world: WorldMap;
  /** Why the founding site was chosen (kept for UI and debugging). */
  readonly startSite: StartSite;
  readonly settlements: Settlement[];
  readonly buildings: Building[];
  /** Building id occupying each tile (0 = free). Same indexing as the world. */
  readonly occupancy: Int32Array;
  readonly citizens: Citizen[];
  readonly households: Household[];
  /** The civilisation chronicle. */
  readonly chronicle: ChronicleState;
  /** The advisors' current concerns. */
  readonly advisors: AdvisorState;
  readonly board: TaskBoard;
  readonly policies: PolicyState;
  /** 1 = tile has been seen by a citizen. */
  readonly explored: Uint8Array;
  /** Foot traffic and footpath/road levels per tile. */
  readonly roads: PathNetwork;
  /** Geographical discoveries and how much of each feature has been seen. */
  readonly discoveries: DiscoveryState;
  /** Expedition bookkeeping. */
  readonly exploration: ExplorationState;
  /**
   * Tiles whose appearance changed (terrain, resources, paths, explored or
   * visible), for renderers. Transient: not saved.
   */
  readonly changes: TileChangeLog;
  /** The settlement planner's latest assessment and history. */
  readonly planning: PlanningState;
  /** Expeditions to found new settlements, and migration bookkeeping. */
  readonly expansion: ExpansionState;
  /** Routes, shipments on the road and market readings. */
  readonly trade: TradeState;
  /** Road and bridge projects. */
  readonly roadworks: RoadWorksState;
  /** Age, knowledge, research and technologies. */
  readonly progress: ProgressState;
  /** Hazard risks, events under way, emergency measures and difficulty. */
  readonly hazards: HazardState;
  readonly redOnes: RedOnesState;
  /** Wild animals and birds (game for hunters). */
  readonly wildlife: WildlifeState;
  /** Social company and hall crowding, carried between ticks by the needs system. */
  readonly wellbeing: WellbeingState;
  /** Bumped whenever terrain, resources, exploration or paths change; renderers diff on it. */
  mapRevision: number;
  nextEntityId: number;
}

/** Engine services that are not part of saved state (caches, scratch buffers). */
export interface SimServices {
  readonly paths: PathService;
  /** Static terrain analysis computed once at start. */
  readonly analysis: WorldAnalysis;
  /** Which tiles are in sight right now (rebuilt from viewers). */
  readonly visibility: VisibilityMap;
  /** Geographical features (static). */
  readonly features: FeatureIndex;
  /** Unexplored tiles per region (kept up to date as tiles are explored). */
  readonly regions: RegionGrid;
}

/** Derived, unchanging facts about the map (recomputable from the world). */
export interface WorldAnalysis {
  /** 4-neighbour tiles to the nearest fresh water (65535 = none). */
  readonly freshWaterDistance: Uint16Array;
  /** Walkable land tiles beside fresh water near the settlement, where people can drink. */
  drinkingSpots: number[];
  /** For every tile, the index of the nearest drinking spot (−1 if none). */
  nearestDrinkingSpot: Int32Array;
}

export interface TickContext {
  readonly tick: number;
  /** Simulated seconds per tick (constant). */
  readonly dtSeconds: number;
  readonly state: SimulationState;
  readonly rng: Rng;
  readonly services: SimServices;
  /** Emit a simulation event (death, etc.). */
  readonly emit: <K extends keyof SimEvents>(event: K, payload: SimEvents[K]) => void;
}

/** A system advances one slice of the simulation each tick. */
export interface SimSystem {
  readonly id: string;
  update(ctx: TickContext): void;
}

/** Lightweight, UI-facing summary published to React at a throttled rate. */
export interface SettlementBrief {
  readonly id: number;
  readonly name: string;
  readonly status: 'expedition' | 'established';
  readonly population: number;
}

export interface SimSnapshot {
  readonly seed: number;
  readonly tick: number;
  readonly paused: boolean;
  readonly speed: SimSpeed;
  readonly calendar: CalendarDate;
  /** People in the whole realm. */
  readonly population: number;
  /** The settlement the player is looking at (its name, stores and metrics below). */
  readonly settlementId: number;
  readonly settlementName: string;
  /** Every settlement in brief (full detail: Simulation.getSettlements). */
  readonly settlements: readonly SettlementBrief[];
  readonly stockpile: Readonly<Stockpile>;
  /** Slider values and matching preset (full report: Simulation.getGovernanceReport). */
  readonly policies: { readonly values: Readonly<Record<PolicyId, number>>; readonly presetId: PresetId | null };
  readonly mapRevision: number;
  /** Fraction of the map explored, 0..1. */
  readonly explored: number;
  /** Operating buildings and active projects (full detail: Simulation.getDevelopmentReport). */
  readonly buildings: number;
  readonly projects: number;
  /** Air temperature now (°C). */
  readonly temperature: number;
  /** Tile change log position (redraw maps when it moves). */
  readonly tileRevision: number;
  /** Discoveries known to the settlement, and scouts out. */
  readonly discoveries: number;
  readonly scoutsOut: number;
  /** Latest daily metrics (null before the first day ends). */
  readonly metrics: SettlementMetrics | null;
}

export interface SimEvents {
  /** Pause state or speed changed. */
  control: { paused: boolean; speed: SimSpeed };
  /** The clock had to drop ticks because the machine fell behind. */
  overload: { droppedMs: number };
  /** A citizen died. */
  citizenDied: { id: number; name: string; cause: DeathCause };
  /** A child was born. */
  citizenBorn: { id: number; name: string; motherId: number };
  /** A citizen emigrated. */
  citizenLeft: { id: number; name: string };
  /** A policy changed. */
  policyChanged: { values: Readonly<Record<PolicyId, number>>; presetId: PresetId | null };
  /** The settlement planner decided to build something. */
  buildingPlanned: { id: number; type: BuildingType; x: number; y: number; reason: string };
  /** A building finished construction and is now operating. */
  buildingCompleted: { id: number; type: BuildingType };
  /** A newcomer joined the settlement. */
  citizenArrived: { id: number; name: string };
}
