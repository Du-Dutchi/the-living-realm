import type { Building } from '../buildings';
import type { Citizen } from '../citizens/types';
import type { PathService } from '../pathfinding';
import type { PolicyId, PolicyState, PresetId } from '../policies';
import type { Stockpile } from '../resources';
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
  readonly board: TaskBoard;
  readonly policies: PolicyState;
  /** 1 = tile has been seen by a citizen. */
  readonly explored: Uint8Array;
  /** Bumped whenever terrain, resources or exploration change; renderers diff on it. */
  mapRevision: number;
  nextEntityId: number;
}

/** Engine services that are not part of saved state (caches, scratch buffers). */
export interface SimServices {
  readonly paths: PathService;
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
export interface SimSnapshot {
  readonly seed: number;
  readonly tick: number;
  readonly paused: boolean;
  readonly speed: SimSpeed;
  readonly calendar: CalendarDate;
  readonly population: number;
  readonly settlementName: string;
  readonly stockpile: Readonly<Stockpile>;
  /** Slider values and matching preset (full report: Simulation.getGovernanceReport). */
  readonly policies: { readonly values: Readonly<Record<PolicyId, number>>; readonly presetId: PresetId | null };
  readonly mapRevision: number;
  /** Fraction of the map explored, 0..1. */
  readonly explored: number;
}

export interface SimEvents {
  /** Pause state or speed changed. */
  control: { paused: boolean; speed: SimSpeed };
  /** The clock had to drop ticks because the machine fell behind. */
  overload: { droppedMs: number };
  /** A citizen died. */
  citizenDied: { id: number; name: string; cause: 'starvation' | 'exhaustion' };
  /** A policy changed. */
  policyChanged: { values: Readonly<Record<PolicyId, number>>; presetId: PresetId | null };
}
