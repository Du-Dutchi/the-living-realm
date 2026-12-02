import { CitizenAISystem } from '../ai';
import { buildGovernanceReport, type GovernanceReport } from '../ai/governance';
import { BUILDING_DEFS, BuildingType, findAccessTile, isProject, placeBuilding } from '../buildings';
import { CitizenActionSystem, NeedsSystem, describeCitizen, generateSettlers, type CitizenView } from '../citizens';
import { AI, TIME } from '../config/balance';
import { ConstructionSystem } from '../construction';
import { ProductionSystem } from '../economy';
import { revealAround } from '../exploration';
import { FootpathSystem, PATH_LEVEL_NAMES, createPathNetwork, type PathLevel } from '../infrastructure';
import { PathService, createWorldGrid } from '../pathfinding';
import { SettlementPlannerSystem, createPlanningState } from '../planning';
import { buildDevelopmentReport, buildingStatusText, type DevelopmentReport } from '../planning/report';
import { ImmigrationSystem } from '../population';
import {
  PolicySystem,
  applyPreset,
  createPolicyState,
  isPolicyId,
  isPresetId,
  setPolicyValue,
  type PolicyId,
  type PresetId,
} from '../policies';
import { LedgerSystem, foundSettlement } from '../settlements';
import { TaskPlannerSystem, createTaskBoard } from '../tasks';
import { findStartSite } from '../world/StartSite';
import { generateWorld } from '../world/WorldGenerator';
import { distanceField } from '../world/grid';
import { TERRAIN_INFO, type Terrain } from '../world/terrain';
import { getTileInfo, isWalkable, type TileInfo } from '../world/WorldMap';
import { tickToCalendar } from './calendar';
import { EventBus } from './EventBus';
import { createRng, normaliseSeed, type Rng } from './rng';
import { SimulationClock, type SimSpeed } from './SimulationClock';
import type { SimEvents, SimServices, SimSnapshot, SimSystem, SimulationState, TickContext } from './types';

export interface SimulationOptions {
  seed: number | string;
}

/** Tile details for the inspector: terrain data plus what people have made of it. */
export interface TileDetails extends TileInfo {
  readonly building: { readonly id: number; readonly name: string; readonly status: string } | null;
  readonly path: string | null;
  /** Recent foot traffic (decays daily). */
  readonly traffic: number;
}

/**
 * The headless simulation. Owns state, the clock and the ordered list of
 * systems. Knows nothing about Phaser, React or the DOM: a host calls
 * advance(realDeltaMs), issues policy commands and reads state back out.
 */
export class Simulation {
  readonly clock = new SimulationClock();
  readonly events = new EventBus<SimEvents>();
  readonly state: SimulationState;
  readonly services: SimServices;
  private readonly rng: Rng;
  private readonly systems: SimSystem[];
  private exploredCache = { revision: -1, fraction: 0 };

  constructor(options: SimulationOptions) {
    const seed = normaliseSeed(options.seed);
    // World generation uses its own noise seeded from `seed`; the gameplay RNG
    // is a separate stream so world shape never shifts when gameplay changes.
    this.rng = createRng(seed ^ 0x5bd1e995);

    const world = generateWorld({ seed });
    const startSite = findStartSite(world);
    const occupancy = new Int32Array(world.width * world.height);
    const roads = createPathNetwork(world.width * world.height);
    this.state = {
      seed,
      world,
      startSite,
      settlements: [],
      buildings: [],
      occupancy,
      citizens: [],
      board: createTaskBoard(),
      policies: createPolicyState(),
      explored: new Uint8Array(world.width * world.height),
      roads,
      planning: createPlanningState(),
      mapRevision: 0,
      nextEntityId: 1,
    };
    this.services = {
      paths: new PathService(createWorldGrid(world, occupancy, roads)),
      analysis: {
        freshWaterDistance: distanceField(world.width, world.height, (i) => TERRAIN_INFO[world.terrain[i] as Terrain].isFreshWater),
      },
    };

    // ── Founding ────────────────────────────────────────────────────────
    const capital = foundSettlement(this.state.nextEntityId++, startSite.location, this.rng);
    this.state.settlements.push(capital);
    const hall = placeBuilding(occupancy, world.width, world.height, {
      id: this.state.nextEntityId++,
      type: BuildingType.CommunalHall,
      settlementId: capital.id,
      centre: startSite.location,
    });
    hall.access = findAccessTile(hall, (x, y) => isWalkable(world, x, y), occupancy, world.width);
    this.state.buildings.push(hall);
    capital.storageBuildingId = hall.id;
    revealAround(this.state, startSite.location.x, startSite.location.y, AI.STARTING_REVEAL_RADIUS);

    const settlers = generateSettlers(this.rng, {
      settlementId: capital.id,
      homeId: hall.id,
      origin: hall.access ?? { x: startSite.location.x, y: startSite.location.y + 2 },
      nextId: () => this.state.nextEntityId++,
    });
    this.state.citizens.push(...settlers);

    // Order matters: policy weights ease, needs change, the settlement
    // planner decides what to build, construction and production post their
    // jobs, the task planner posts gathering, citizens decide, then act;
    // footpaths and arrivals update, and the books are closed.
    this.systems = [
      new PolicySystem(),
      new NeedsSystem(),
      new SettlementPlannerSystem(),
      new ConstructionSystem(),
      new ProductionSystem(),
      new TaskPlannerSystem(),
      new CitizenAISystem(),
      new CitizenActionSystem(),
      new FootpathSystem(),
      new ImmigrationSystem(),
      new LedgerSystem(),
    ];
  }

  /** Feed real elapsed milliseconds; runs however many ticks are due. */
  advance(realDeltaMs: number): number {
    const { ticksRun, droppedMs } = this.clock.advance(realDeltaMs, (tick) => this.step(tick));
    if (droppedMs > 0) this.events.emit('overload', { droppedMs });
    return ticksRun;
  }

  /** Run exactly `count` ticks immediately (headless tests, fast-forward). Ignores pause. */
  runTicks(count: number): void {
    this.clock.stepTicks(count, (tick) => this.step(tick));
  }

  private step(tick: number): void {
    this.services.paths.beginTick();
    const ctx = this.context(tick);
    for (const system of this.systems) system.update(ctx);
  }

  private context(tick: number): TickContext {
    return {
      tick,
      dtSeconds: 1 / TIME.TICKS_PER_SECOND,
      state: this.state,
      rng: this.rng,
      services: this.services,
      emit: (event, payload) => this.events.emit(event, payload),
    };
  }

  // ── Commands ───────────────────────────────────────────────────────────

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

  /**
   * Government policy: set one slider (0–100). Relative priorities are
   * renormalised immediately; behaviour follows gradually.
   */
  setPolicy(id: PolicyId, value: number): void {
    if (!isPolicyId(id)) throw new Error(`Unknown policy: ${String(id)}`);
    setPolicyValue(this.state.policies, id, value);
    this.events.emit('policyChanged', this.clonePolicies());
  }

  /** Apply a named preset to every slider. */
  applyPolicyPreset(id: PresetId): void {
    if (!isPresetId(id)) throw new Error(`Unknown preset: ${String(id)}`);
    applyPreset(this.state.policies, id);
    this.events.emit('policyChanged', this.clonePolicies());
  }

  // ── Queries (read-only, copy-safe) ─────────────────────────────────────

  getSnapshot(): SimSnapshot {
    const settlement = this.state.settlements[0];
    return {
      seed: this.state.seed,
      tick: this.clock.tick,
      paused: this.clock.paused,
      speed: this.clock.speed,
      calendar: tickToCalendar(this.clock.tick),
      population: this.state.citizens.length,
      settlementName: settlement?.name ?? 'Unnamed',
      stockpile: settlement ? { ...settlement.stockpile } : { food: 0, wood: 0, stone: 0, tools: 0 },
      policies: this.clonePolicies(),
      mapRevision: this.state.mapRevision,
      explored: this.exploredFraction(),
      buildings: this.state.buildings.filter((b) => !isProject(b)).length,
      projects: this.state.buildings.filter((b) => isProject(b) || b.construction !== null).length,
    };
  }

  /** Read-only query: all simulation data for one tile, or null off-map. */
  getTileInfo(x: number, y: number): TileDetails | null {
    const info = getTileInfo(this.state.world, x, y);
    if (!info) return null;
    const i = y * this.state.world.width + x;
    const id = this.state.occupancy[i] as number;
    const planned = id === 0 ? this.state.buildings.find((b) => b.stage === 'planned' && x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) : undefined;
    const b = id !== 0 ? this.state.buildings.find((x2) => x2.id === id) : planned;
    const level = this.state.roads.level[i] as PathLevel;
    return {
      ...info,
      building: b ? { id: b.id, name: BUILDING_DEFS[b.type].name, status: buildingStatusText(b) } : null,
      path: level > 0 ? PATH_LEVEL_NAMES[level] : null,
      traffic: Math.round((this.state.roads.traffic[i] as number) * 10) / 10,
    };
  }

  /** Everything the development panel shows: needs, projects, buildings, capacities. */
  getDevelopmentReport(): DevelopmentReport {
    return buildDevelopmentReport(this.state, this.services.analysis, this.clock.tick);
  }

  /** Everything the policy panel shows: policies, workforce, statistics, warnings. */
  getGovernanceReport(): GovernanceReport {
    // Projection only reads state, but evaluateOptions takes a tick context.
    return buildGovernanceReport(this.context(this.clock.tick), this.exploredFraction());
  }

  /** Inspector view of a citizen, or null if they no longer exist. */
  getCitizenView(id: number): CitizenView | null {
    const c = this.state.citizens.find((x) => x.id === id);
    return c ? describeCitizen(this.state, c, this.clock.tick) : null;
  }

  dispose(): void {
    this.events.clear();
  }

  private clonePolicies(): SimSnapshot['policies'] {
    return { values: { ...this.state.policies.values }, presetId: this.state.policies.presetId };
  }

  private exploredFraction(): number {
    if (this.exploredCache.revision !== this.state.mapRevision) {
      let n = 0;
      for (const v of this.state.explored) n += v;
      this.exploredCache = { revision: this.state.mapRevision, fraction: n / this.state.explored.length };
    }
    return this.exploredCache.fraction;
  }

  private emitControl(): void {
    this.events.emit('control', { paused: this.clock.paused, speed: this.clock.speed });
  }
}
