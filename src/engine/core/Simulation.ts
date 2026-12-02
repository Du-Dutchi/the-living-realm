import { BuildingType, placeBuilding } from '../buildings';
import { PlaceholderWanderSystem, spawnPlaceholderCitizens } from '../citizens';
import { TIME } from '../config/balance';
import { foundSettlement } from '../settlements';
import { findStartSite } from '../world/StartSite';
import { generateWorld } from '../world/WorldGenerator';
import { getTileInfo, type TileInfo } from '../world/WorldMap';
import { tickToCalendar } from './calendar';
import { EventBus } from './EventBus';
import { createRng, normaliseSeed, type Rng } from './rng';
import { SimulationClock, type SimSpeed } from './SimulationClock';
import type { SimEvents, SimSnapshot, SimSystem, SimulationState, TickContext } from './types';

export interface SimulationOptions {
  seed: number | string;
}

/**
 * The headless simulation. Owns state, the clock and the ordered list of
 * systems. Knows nothing about Phaser, React or the DOM: a host calls
 * advance(realDeltaMs) and reads state / snapshots back out.
 */
export class Simulation {
  readonly clock = new SimulationClock();
  readonly events = new EventBus<SimEvents>();
  readonly state: SimulationState;
  private readonly rng: Rng;
  private readonly systems: SimSystem[];

  constructor(options: SimulationOptions) {
    const seed = normaliseSeed(options.seed);
    // World generation uses its own noise seeded from `seed`; the gameplay RNG
    // is a separate stream so world shape never shifts when gameplay changes.
    this.rng = createRng(seed ^ 0x5bd1e995);

    const world = generateWorld({ seed });
    const startSite = findStartSite(world);
    this.state = {
      seed,
      world,
      startSite,
      settlements: [],
      buildings: [],
      occupancy: new Int32Array(world.width * world.height),
      citizens: [],
      nextEntityId: 1,
    };

    const capital = foundSettlement(this.state.nextEntityId++, startSite.location, this.rng);
    this.state.settlements.push(capital);
    this.state.buildings.push(
      placeBuilding(this.state.occupancy, world.width, world.height, {
        id: this.state.nextEntityId++,
        type: BuildingType.CommunalHall,
        settlementId: capital.id,
        centre: startSite.location,
        constructed: true,
      }),
    );
    spawnPlaceholderCitizens(this.state, capital, this.rng);

    // Order matters: systems run in this sequence every tick.
    this.systems = [new PlaceholderWanderSystem()];
  }

  /** Feed real elapsed milliseconds; runs however many ticks are due. */
  advance(realDeltaMs: number): number {
    const { ticksRun, droppedMs } = this.clock.advance(realDeltaMs, (tick) => this.step(tick));
    if (droppedMs > 0) this.events.emit('overload', { droppedMs });
    return ticksRun;
  }

  private step(tick: number): void {
    const ctx: TickContext = {
      tick,
      dtSeconds: 1 / TIME.TICKS_PER_SECOND,
      state: this.state,
      rng: this.rng,
    };
    for (const system of this.systems) system.update(ctx);
  }

  pause(): void {
    this.clock.pause();
    this.emitControl();
  }

  resume(): void {
    this.clock.resume();
    this.emitControl();
  }

  togglePause(): void {
    this.clock.togglePause();
    this.emitControl();
  }

  setSpeed(speed: SimSpeed): void {
    this.clock.setSpeed(speed);
    this.emitControl();
  }

  getSnapshot(): SimSnapshot {
    return {
      seed: this.state.seed,
      tick: this.clock.tick,
      paused: this.clock.paused,
      speed: this.clock.speed,
      calendar: tickToCalendar(this.clock.tick),
      population: this.state.citizens.length,
      settlementName: this.state.settlements[0]?.name ?? 'Unnamed',
    };
  }

  /** Read-only query: all simulation data for one tile, or null off-map. */
  getTileInfo(x: number, y: number): TileInfo | null {
    return getTileInfo(this.state.world, x, y);
  }

  dispose(): void {
    this.events.clear();
  }

  private emitControl(): void {
    this.events.emit('control', { paused: this.clock.paused, speed: this.clock.speed });
  }
}
