import type { Citizen } from '../citizens';
import type { Settlement } from '../settlements';
import type { WorldMap } from '../world/WorldMap';
import type { CalendarDate } from './calendar';
import type { Rng } from './rng';
import type { SimSpeed } from './SimulationClock';

/**
 * The complete, serialisable simulation state. Systems mutate this during a
 * tick; nothing outside the engine may mutate it.
 */
export interface SimulationState {
  readonly seed: number;
  readonly world: WorldMap;
  readonly settlements: Settlement[];
  readonly citizens: Citizen[];
  nextEntityId: number;
}

export interface TickContext {
  readonly tick: number;
  /** Simulated seconds per tick (constant). */
  readonly dtSeconds: number;
  readonly state: SimulationState;
  readonly rng: Rng;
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
}

export interface SimEvents {
  /** Pause state or speed changed. */
  control: { paused: boolean; speed: SimSpeed };
  /** The clock had to drop ticks because the machine fell behind. */
  overload: { droppedMs: number };
}
