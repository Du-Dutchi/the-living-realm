import { CitizenAISystem } from '../ai';
import { createRedOnes, disbandRaid, getRaid, orderRaids, raiseRaid, RedOnesSystem, restoreCorruption } from '../redOnes';
import type { TilePoint } from '../world/WorldMap';
import { buildGovernanceReport, type GovernanceReport } from '../ai/governance';
import { BUILDING_DEFS, BuildingType, findAccessTile, isOpenGate, isProject, levelFromHistory, placeBuilding, type BuildingRotation } from '../buildings';
import {
  ACTIVITY_LABELS,
  Activity,
  CitizenActionSystem,
  NeedsSystem,
  OCCUPATION_LABELS,
  describeCitizen,
  generateSettlers,
  idleAction,
  type CitizenView,
  type LifeStage,
} from '../citizens';
import { EXPLORATION, TIME } from '../config/balance';
import { ConstructionSystem } from '../construction';
import { ProductionSystem } from '../economy';
import {
  ExplorationSystem,
  FEATURE_LABELS,
  SuitabilityModel,
  VisibilityMap,
  buildFeatureIndex,
  compass,
  createDiscoveryState,
  createExplorationState,
  createRegionGrid,
  describeDiscovery,
  exploredFraction,
  returnFromExpedition,
  surveyAround,
  tileVisibility,
  type Discovery,
  type FeatureKind,
  type SuitabilityBreakdown,
  type TileVisibility,
} from '../exploration';
import { chronicle } from '../chronicle';
import { createWildlifeState, emptyWildlifeState, WildlifeSystem, zeroBySpecies } from '../wildlife';
import { TileChangeLog } from './changes';
import {
  FootpathSystem,
  PATH_LEVEL_NAMES,
  RoadWorksSystem,
  createPathNetwork,
  createRoadWorksState,
  describeRoadWorks,
  isPreparedByPath,
  roadCensus,
  type PathLevel,
  type RoadWorksView,
} from '../infrastructure';
import {
  TradeSystem,
  createTradeState,
  disruptRoute,
  getRouteOverlay,
  getTradeReport,
  tradeFlowByTile,
  type RouteOverlay,
  type TradeReport,
} from '../trade';
import { PathService, createWorldGrid } from '../pathfinding';
import {
  SettlementPlannerSystem,
  buildCatalog,
  buildQueue,
  buildQueueView,
  buildingView,
  cancelProject,
  checkPlacement,
  createPlanningState,
  demolishBuilding,
  moveProject,
  orderUpgrade,
  orderBuilding,
  type BuildingView,
  type CatalogEntry,
  type CommandResult,
  type PlacementCheck,
  type QueueEntry,
  PathOrderSystem,
  cancelPathOrder,
  checkPathStroke,
  orderPath,
  pathKinds,
  pathOrdersView,
  type PathGrade,
  type PathKind,
  type PathOrderView,
} from '../planning';
import type { BuildingType as BuildingTypeT } from '../config/buildings';
import { buildDevelopmentReport, buildingStatusText, type DevelopmentReport } from '../planning/report';
import { AdvisorSystem, createAdvisorState, dismissAdvice, type Advice } from '../advisors';
import { ChronicleSystem, createChronicleState, recordEvent, recordFounding, type ChronicleEntry } from '../chronicle';
import { ClimateSystem, dailyFuelNeed, temperatureAt } from '../climate';
import { buildStatusReport, type StatusReport } from '../reports';
import {
  ProgressSystem,
  buildProgressReport,
  createProgressState,
  proclaimAge,
  type CharterId,
  type ProclaimResult,
  type ProgressReport,
} from '../progress';
import { waterCapacity } from '../economy';
import { createWellbeingState } from '../citizens/needs';
import {
  HazardSystem,
  buildHazardReport,
  createHazardState,
  enactEmergency,
  revokeEmergency,
  setDifficulty,
  triggerHazard,
  type DifficultyId,
  type EmergencyId,
  type EmergencyResult,
  type HazardEvent,
  type HazardId,
  type HazardReport,
} from '../hazards';
import { PopulationSystem, birthConditions, foundHouseholds, immigrationCheck } from '../population';
import { MetricsSystem, createMetricsState, type MetricsSample, type MetricsState, type SettlementMetrics } from '../wellbeing/metrics';
import {
  PolicySystem,
  applyPreset,
  createPolicyState,
  isPolicyId,
  isPresetId,
  createLocalPolicy,
  setPolicyOverride,
  syncLocalPolicy,
  setPolicyValue,
  type PolicyId,
  type PresetId,
} from '../policies';
import { LedgerSystem, foundSettlement, type Settlement } from '../settlements';
import { TaskPlannerSystem, createTaskBoard } from '../tasks';
import { findStartSite } from '../world/StartSite';
import {
  ExpansionSystem,
  createExpansionState,
  describeColony,
  evaluateExpansion,
  launchExpedition,
  summariseSettlement,
  type ColonyView,
  type ExpansionEvaluation,
  type SettlementSummary,
} from '../expansion';
import { abandonAction } from '../citizens/actions';
import { findDrinkingSpots, nearestSourceField } from '../world/drinking';
import { generateWorld } from '../world/WorldGenerator';
import { distanceField } from '../world/grid';
import { TERRAIN_INFO, type Terrain } from '../world/terrain';
import { ResourceType, emptyStockpile } from '../resources';
import { getTileInfo, isWalkable, type TileInfo } from '../world/WorldMap';
import { tickToCalendar } from './calendar';
import { EventBus } from './EventBus';
import { createRng, normaliseSeed, type Rng } from './rng';
import { SimulationClock, type SimSpeed } from './SimulationClock';
import type { SimEvents, SimServices, SimSnapshot, SimSystem, SimulationState, TickContext } from './types';

/** Weight of each new tick in the smoothed timings, and ticks per worst-tick window. */
const PERF_SMOOTHING = 0.05;
const PERF_WINDOW = 200;

export interface SimulationOptions {
  seed: number | string;
  /** Historical age to start in (1–5; default 1). Earlier ages' technologies are known. Scenarios and tests. */
  age?: number;
  /** How often and how hard hazards strike (default 'standard'). */
  difficulty?: DifficultyId;
  /**
   * Milliseconds clock supplied by the host (e.g. `performance.now`) to time
   * each system for the debug overlay and benchmarks. The engine never reads
   * wall-clock time itself; without a timer nothing is measured.
   */
  timer?: () => number;
  /**
   * The settlement planner places buildings itself (default false: the player
   * orders every building and the planner only advises). Headless soaks,
   * tests and benchmarks turn it on to watch a realm develop unattended.
   */
  autoBuild?: boolean;
}

/** Smoothed cost of the simulation (only measured when a timer is supplied). */
export interface PerfStats {
  /** Milliseconds per tick (exponential average). */
  readonly tickMs: number;
  /** Worst tick in the last sampling window. */
  readonly worstTickMs: number;
  /** Per system, milliseconds per tick (exponential average), most expensive first. */
  readonly systems: ReadonlyArray<{ readonly id: string; readonly ms: number }>;
  readonly ticksMeasured: number;
}

export interface CitizenSummary {
  readonly id: number;
  readonly name: string;
  readonly age: number;
  readonly sex: 'female' | 'male';
  readonly stage: LifeStage;
  readonly occupation: string;
  readonly activity: string;
  readonly health: number;
  readonly happiness: number;
  readonly sick: boolean;
  readonly household: string;
}

export interface SettlementReport {
  readonly metrics: SettlementMetrics | null;
  readonly history: readonly MetricsSample[];
  readonly totals: MetricsState['totals'];
  readonly temperature: number;
  readonly heating: number;
  readonly fuelNeedPerDay: number;
  readonly spoiledYesterday: number;
  readonly immigration: string;
  /** 0..1 how favourable conditions are for births. */
  readonly birthConditions: number;
}

/** Tile details for the inspector: terrain data plus what people have made of it. */
export interface TileDetails extends TileInfo {
  readonly building: { readonly id: number; readonly name: string; readonly status: string } | null;
  readonly path: string | null;
  readonly preparedByPath: boolean;
  /** Recent foot traffic (decays daily). */
  readonly traffic: number;
  /** Unexplored tiles hide everything; explored ones out of sight hide what may have changed. */
  readonly visibility: TileVisibility;
  /** Days since it was last in sight (explored tiles out of sight only). */
  readonly lastSeenDaysAgo: number | null;
}

export interface DiscoveryView {
  readonly id: number;
  readonly kind: FeatureKind;
  readonly kindLabel: string;
  readonly name: string;
  readonly detail: string;
  readonly location: { readonly x: number; readonly y: number };
  readonly direction: string;
  readonly distance: number;
  readonly by: string | null;
  readonly tick: number;
}

export interface ExpeditionView {
  readonly citizenId: number;
  readonly name: string;
  readonly direction: string;
  readonly daysAway: number;
  readonly legs: number;
  readonly rations: number;
  readonly returning: boolean;
  readonly reason: string | null;
  /** Discoveries they carry that the settlement doesn't know about yet. */
  readonly carrying: number;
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
  private readonly timer: (() => number) | null;
  private readonly systemMs = new Map<string, number>();
  private tickMs = 0;
  private worstTickMs = 0;
  private worstWindow = 0;
  private ticksMeasured = 0;
  private suitabilityCache: { explored: number; scores: Uint8Array; model: SuitabilityModel } | null = null;

  constructor(options: SimulationOptions) {
    const seed = normaliseSeed(options.seed);
    this.timer = options.timer ?? null;
    // World generation uses its own noise seeded from `seed`; the gameplay RNG
    // is a separate stream so world shape never shifts when gameplay changes.
    this.rng = createRng(seed ^ 0x5bd1e995);

    const world = generateWorld({ seed });
    const startSite = findStartSite(world);
    const features = buildFeatureIndex(world, startSite.location);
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
      households: [],
      chronicle: createChronicleState(),
      advisors: createAdvisorState(),
      board: createTaskBoard(),
      policies: createPolicyState(),
      explored: new Uint8Array(world.width * world.height),
      roads,
      discoveries: createDiscoveryState(features),
      exploration: createExplorationState(),
      changes: new TileChangeLog(),
      planning: createPlanningState(options.autoBuild ?? false),
      expansion: createExpansionState(),
      trade: createTradeState(),
      progress: createProgressState(options.age ?? 1),
      hazards: createHazardState(seed, options.difficulty ?? 'standard'),
      redOnes: createRedOnes(seed, options.difficulty ?? 'standard'),
      wellbeing: createWellbeingState(),
      wildlife: emptyWildlifeState(),
      roadworks: createRoadWorksState(),
      mapRevision: 0,
      nextEntityId: 1,
    };
    const freshWaterDistance = distanceField(world.width, world.height, (i) => TERRAIN_INFO[world.terrain[i] as Terrain].isFreshWater);
    this.services = {
      paths: new PathService(createWorldGrid(world, occupancy, roads, (id) => isOpenGate(this.state.buildings, id))),
      analysis: (() => {
        const drinkingSpots = findDrinkingSpots(world, freshWaterDistance, startSite.location);
        return { freshWaterDistance, drinkingSpots, nearestDrinkingSpot: nearestSourceField(world.width, world.height, drinkingSpots) };
      })(),
      visibility: new VisibilityMap(world.width, world.height),
      features,
      regions: createRegionGrid(world.width, world.height, this.state.explored),
    };

    // ── Founding ────────────────────────────────────────────────────────
    const capital = foundSettlement(this.state.nextEntityId++, startSite.location, this.rng, 0, {
      metrics: createMetricsState(),
      policy: createLocalPolicy(this.state.policies),
    });
    this.state.settlements.push(capital);
    const hall = placeBuilding(occupancy, world.width, world.height, {
      id: this.state.nextEntityId++,
      type: BuildingType.CommunalHall,
      settlementId: capital.id,
      centre: startSite.location,
      level: this.state.progress.age,
    });
    hall.access = findAccessTile(hall, (x, y) => isWalkable(world, x, y), occupancy, world.width);
    this.state.buildings.push(hall);
    capital.storageBuildingId = hall.id;
    // Herds and flocks roam the land, clear of the founders.
    Object.assign(this.state.wildlife, createWildlifeState(this.state, seed));
    // The founders surveyed the land around the site before settling.
    const known = surveyAround(this.state, this.services, startSite.location.x, startSite.location.y, EXPLORATION.FOUNDING_SURVEY_RADIUS, 0);

    const settlers = generateSettlers(this.rng, {
      settlementId: capital.id,
      homeId: hall.id,
      origin: hall.access ?? { x: startSite.location.x, y: startSite.location.y + 2 },
      nextId: () => this.state.nextEntityId++,
      tick: 0,
    });
    this.state.citizens.push(...settlers);
    foundHouseholds(this.state, this.rng, capital.id, 0);
    recordFounding(this.state);
    if (known.length > 0) {
      chronicle(this.state, 0, {
        category: 'discovery',
        severity: 'info',
        title: 'What the founders knew of the land',
        detail: known.map((d) => d.name).join(', ') + '.',
        location: startSite.location,
      });
    }
    // The chronicle records notable events as they happen.
    const tickNow = (): number => this.clock.tick;
    this.events.on('buildingCompleted', (p) => recordEvent(this.state, tickNow(), 'buildingCompleted', p));
    this.events.on('citizenBorn', (p) => recordEvent(this.state, tickNow(), 'citizenBorn', p));
    this.events.on('citizenDied', (p) => recordEvent(this.state, tickNow(), 'citizenDied', p));
    this.events.on('citizenArrived', (p) => recordEvent(this.state, tickNow(), 'citizenArrived', p));
    this.events.on('citizenLeft', (p) => recordEvent(this.state, tickNow(), 'citizenLeft', p));

    // Order matters: policy weights ease, needs change, the settlement
    // planner decides what to build, construction and production post their
    // jobs, the task planner posts gathering, citizens decide, then act;
    // footpaths update, the day's climate effects (regrowth, spoilage,
    // heating) and life events (ageing, births, deaths, migration) happen,
    // the books are closed and the day's metrics are taken.
    this.systems = [
      new PolicySystem(),
      new NeedsSystem(),
      new SettlementPlannerSystem(),
      new ConstructionSystem(),
      new RoadWorksSystem(tradeFlowByTile),
      new PathOrderSystem(),
      new ProductionSystem(),
      new TaskPlannerSystem(),
      new CitizenAISystem(),
      new CitizenActionSystem(),
      new ExplorationSystem(),
      new WildlifeSystem(),
      new RedOnesSystem(),
      new FootpathSystem(),
      new ClimateSystem(),
      new PopulationSystem(),
      new ExpansionSystem(),
      new TradeSystem(abandonAction),
      new ProgressSystem(),
      new HazardSystem(),
      new LedgerSystem(),
      new MetricsSystem((state, id) => waterCapacity(state, id, this.services.analysis)),
      new ChronicleSystem(),
      new AdvisorSystem(),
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
    const timer = this.timer;
    if (!timer) {
      for (const system of this.systems) system.update(ctx);
      return;
    }
    const start = timer();
    for (const system of this.systems) {
      const t0 = timer();
      system.update(ctx);
      const ms = timer() - t0;
      const prev = this.systemMs.get(system.id) ?? ms;
      this.systemMs.set(system.id, prev + (ms - prev) * PERF_SMOOTHING);
    }
    const total = timer() - start;
    this.tickMs = this.ticksMeasured === 0 ? total : this.tickMs + (total - this.tickMs) * PERF_SMOOTHING;
    this.worstWindow = Math.max(this.worstWindow, total);
    this.ticksMeasured++;
    if (this.ticksMeasured % PERF_WINDOW === 0) {
      this.worstTickMs = this.worstWindow;
      this.worstWindow = 0;
    }
  }

  // ── Saving and loading ─────────────────────────────────────────────────

  /**
   * Everything a save needs: the state (with only the world layers that
   * change in play; the rest is regenerated from the seed), the tick and the
   * gameplay generator's position.
   */
  exportState(): { state: Record<string, unknown>; seed: number; tick: number; rng: number; difficulty: DifficultyId } {
    const w = this.state.world;
    const world = {
      width: w.width,
      height: w.height,
      terrain: w.terrain,
      fertility: w.fertility,
      moveCost: w.moveCost,
      buildSuitability: w.buildSuitability,
      resource: w.resource,
      resourceAmount: w.resourceAmount,
    };
    return { state: { ...this.state, world, ticksPerDay: TIME.TICKS_PER_DAY, pathCache: this.services.paths.exportCache() }, seed: this.state.seed, tick: this.clock.tick, rng: this.rng.getState(), difficulty: this.state.hazards.difficulty };
  }

  /**
   * Restores exported state into this simulation (built from the same seed),
   * then rebuilds what is not saved: sight, explored regions and the path
   * cache. Throws if the state does not fit this world; check before use.
   */
  importState(raw: unknown, tick: number, rngState: number): void {
    if (!raw || typeof raw !== 'object') throw new Error('no state');
    const saved = raw as Record<string, unknown>;
    if (saved.seed !== this.state.seed) throw new Error('the seed does not match');
    for (const key of ['settlements', 'buildings', 'citizens', 'households'] as const) {
      if (!Array.isArray(saved[key])) throw new Error(`missing ${key}`);
    }
    const target = this.state as unknown as Record<string, unknown>;
    const copyInto = (into: unknown, from: unknown, what: string): void => {
      if (!ArrayBuffer.isView(into) || !ArrayBuffer.isView(from) || into.constructor !== from.constructor) throw new Error(`${what} has the wrong type`);
      const a = into as unknown as { length: number; set(v: ArrayLike<number>): void };
      const b = from as unknown as ArrayLike<number> & { length: number };
      if (a.length !== b.length) throw new Error(`${what} has the wrong size`);
      a.set(b);
    };
    // Check everything fits before changing anything.
    const world = saved.world as Record<string, unknown> | undefined;
    if (!world || world.width !== this.state.world.width || world.height !== this.state.world.height) throw new Error('the world size does not match');
    const worldLayers = ['terrain', 'fertility', 'moveCost', 'buildSuitability', 'resource', 'resourceAmount'] as const;
    for (const layer of worldLayers) {
      const from = world[layer];
      if (!ArrayBuffer.isView(from) || (from as unknown as { length: number }).length !== this.state.world[layer].length) throw new Error(`world ${layer} does not fit`);
    }
    // Now restore.
    for (const layer of worldLayers) copyInto(this.state.world[layer], world[layer], `world ${layer}`);
    for (const [key, value] of Object.entries(saved)) {
      if (key === 'world' || key === 'seed' || key === 'changes' || key === 'pathCache' || key === 'ticksPerDay') continue;
      const current = target[key];
      if (ArrayBuffer.isView(current)) copyInto(current, value, key);
      else if (key === 'roads') {
        const roads = value as Record<string, unknown>;
        for (const layer of ['traffic', 'level', 'bridge'] as const) copyInto(this.state.roads[layer], roads[layer], `roads ${layer}`);
        // The footpath update's work list: restored as saved, or rebuilt from the map.
        const net = this.state.roads;
        net.tracked.fill(0);
        const active = Array.isArray(roads.active) ? (roads.active as unknown[]).filter((i): i is number => typeof i === 'number' && i >= 0 && i < net.level.length) : null;
        net.active = active ?? [];
        if (!active) for (let i = 0; i < net.level.length; i++) if ((net.traffic[i] as number) > 0 || net.level[i] === 1) net.active.push(i);
        for (const i of net.active) net.tracked[i] = 1;
      } else target[key] = value;
    }
    // Saves from before the build queue and player orders (format 2).
    for (const b of this.state.buildings as Array<{ id: number; order?: number; byPlayer?: boolean; level?: number; upgradeOrder?: number | null; stage: string; completedTick: number | null }>) {
      if (typeof b.order !== 'number') b.order = b.id;
      if (typeof b.byPlayer !== 'boolean') b.byPlayer = false;
      // Saves from before building levels (format 5): the age it was finished in, as it was drawn.
      if (typeof b.level !== 'number') b.level = b.stage === 'operating' || b.stage === 'complete' ? levelFromHistory(b.completedTick, this.state.progress.ageTicks, this.state.progress.age) : 1;
      if (b.upgradeOrder === undefined) b.upgradeOrder = null;
    }
    if (typeof this.state.planning.autoBuild !== 'boolean') this.state.planning.autoBuild = false;
    // Saves from before rabbits and sheep (format 3).
    this.state.wildlife.hunted = { ...zeroBySpecies(), ...this.state.wildlife.hunted };
    this.state.wildlife.slaughtered = { ...zeroBySpecies(), ...this.state.wildlife.slaughtered };
    for (const a of this.state.wildlife.animals as Array<{ via?: unknown; handlerId?: unknown; penId?: unknown }>) {
      if (a.via === undefined) a.via = null;
      // Saves from before ranches (format 4).
      if (a.handlerId === undefined) a.handlerId = null;
      if (a.penId === undefined) a.penId = null;
    }
    const previousDayLength = typeof saved.ticksPerDay === 'number' && saved.ticksPerDay > 0 ? saved.ticksPerDay : 200;
    const calendarRatio = TIME.TICKS_PER_DAY / previousDayLength;
    for (const c of this.state.citizens) {
      // Preserve biological age when the calendar's day length changes.
      if (calendarRatio !== 1) Object.assign(c, { birthTick: tick - Math.round((tick - c.birthTick) * calendarRatio) });
      // Saves from before the hunting record.
      if (c.stats.game === undefined) Object.assign(c.stats, { game: 0, gameSeason: 0, gameThisSeason: 0 });
      if (c.stats.herded === undefined) c.stats.herded = 0;
      const legacy = c as typeof c & { warmth?: number; shelter?: number; social?: number };
      if (!Number.isFinite(c.stress)) {
        c.stress = Math.min(100, Math.max(0, 8 + (100 - (legacy.warmth ?? 100)) * 0.35
          + (100 - (legacy.shelter ?? 75)) * 0.2 + Math.max(0, 60 - (legacy.social ?? 60)) * 0.25));
      }
      delete legacy.warmth;
      delete legacy.shelter;
      delete legacy.social;
      const kind = String(c.action.kind);
      if (kind === 'warm' || kind === 'socialise') {
        c.action = idleAction(tick);
        c.activity = Activity.Idle;
        c.path = null;
        c.nextReassessTick = tick;
        c.lastDecision = null;
      }
    }
    delete (this.state.wellbeing as typeof this.state.wellbeing & { company?: number[] }).company;
    if (!saved.redOnes) target.redOnes = createRedOnes(this.state.seed, this.state.hazards.difficulty, tick);
    else restoreCorruption(this.state.redOnes, tick, this.state.world.width);
    this.rng.setState(rngState);
    this.clock.restoreTick(tick);
    // Caches and derived services.
    this.services.visibility.reset();
    const regions = createRegionGrid(this.state.world.width, this.state.world.height, this.state.explored);
    this.services.regions.unexplored.set(regions.unexplored);
    const cache = saved.pathCache as { now: number; entries: Array<[number, number[] | null, number]> } | undefined;
    if (cache && typeof cache.now === 'number' && Array.isArray(cache.entries)) this.services.paths.importCache(cache);
    else this.services.paths.invalidate();
    this.suitabilityCache = null;
    this.state.mapRevision++;
    this.emitControl();
  }

  /** A few facts for save lists. */
  getSaveSummary(): { settlement: string; settlements: number; population: number; day: number; year: number; season: string; age: number } {
    const cal = tickToCalendar(this.clock.tick);
    return {
      settlement: this.state.settlements[0]?.name ?? '—',
      settlements: this.state.settlements.length,
      population: this.state.citizens.length,
      day: cal.day,
      year: cal.year,
      season: cal.season,
      age: this.state.progress.age,
    };
  }

  /** Smoothed tick cost and its breakdown by system (zeros without a timer). */
  getPerfStats(): PerfStats {
    return {
      tickMs: this.tickMs,
      worstTickMs: Math.max(this.worstTickMs, this.worstWindow),
      systems: [...this.systemMs.entries()].map(([id, ms]) => ({ id, ms })).sort((a, b) => b.ms - a.ms),
      ticksMeasured: this.ticksMeasured,
    };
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

  getRaidReport(settlementId = this.state.settlements[0]?.id ?? -1) {
    const { party, size, candidates, weapon, settlement } = getRaid(this.state, settlementId);
    return {
      partyId: party?.id ?? null,
      members: party?.members.length ?? 0,
      size,
      weapon: weapon.name,
      canRaise: !!settlement?.storageBuildingId && !party && size > 0 && candidates.length >= size,
    };
  }

  raiseRaid(settlementId = this.state.settlements[0]?.id ?? -1): number | null {
    return raiseRaid(this.context(this.clock.tick), settlementId);
  }

  disbandRaid(id: number): void {
    disbandRaid(this.state, id);
  }

  orderRaids(ids: readonly number[], position: TilePoint): void {
    orderRaids(this.context(this.clock.tick), ids, position);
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

  /**
   * Government policy: set one slider (0–100). Relative priorities are
   * renormalised immediately; behaviour follows gradually.
   */
  setPolicy(id: PolicyId, value: number): void {
    if (!isPolicyId(id)) throw new Error(`Unknown policy: ${String(id)}`);
    setPolicyValue(this.state.policies, id, value);
    this.syncLocalPolicies();
    this.events.emit('policyChanged', this.clonePolicies());
  }

  /** Apply a named preset to every slider. */
  applyPolicyPreset(id: PresetId): void {
    if (!isPresetId(id)) throw new Error(`Unknown preset: ${String(id)}`);
    applyPreset(this.state.policies, id);
    this.syncLocalPolicies();
    this.events.emit('policyChanged', this.clonePolicies());
  }

  /**
   * A settlement's own value for one policy, overriding the realm's; null
   * returns it to the realm's value.
   */
  setSettlementPolicy(settlementId: number, id: PolicyId, value: number | null): void {
    if (!isPolicyId(id)) throw new Error(`Unknown policy: ${String(id)}`);
    const s = this.state.settlements.find((x) => x.id === settlementId);
    if (!s) throw new Error(`Unknown settlement: ${settlementId}`);
    setPolicyOverride(this.state.policies, s, id, value);
    this.events.emit('policyChanged', this.clonePolicies());
  }

  /** Clears every local override at a settlement: it follows the realm's policies again. */
  clearSettlementPolicies(settlementId: number): void {
    const s = this.state.settlements.find((x) => x.id === settlementId);
    if (!s) return;
    for (const id of Object.keys(s.policyOverrides) as PolicyId[]) setPolicyOverride(this.state.policies, s, id, null);
    this.events.emit('policyChanged', this.clonePolicies());
  }

  /**
   * The council's judgement of a new settlement near (x, y): the exact site
   * it would choose, every founding requirement, the route and its risks.
   */
  evaluateExpansion(x: number, y: number): ExpansionEvaluation {
    return evaluateExpansion(this.state, this.services, this.getSuitability(), { x: Math.round(x), y: Math.round(y) }, this.clock.tick);
  }

  /**
   * Approves an expedition to found a settlement near (x, y). Re-checks the
   * requirements; returns the evaluation and the new settlement's id (null if
   * any requirement is unmet).
   */
  approveExpansion(x: number, y: number): { evaluation: ExpansionEvaluation; settlementId: number | null } {
    const tick = this.clock.tick;
    const evaluation = this.evaluateExpansion(x, y);
    const ctx = this.context(tick);
    const colony = launchExpedition(this.state, this.rng, evaluation, tick, (c) => {
      abandonAction(c, this.state);
      if (c.expedition) returnFromExpedition(this.state, c, tick);
    });
    if (colony) this.services.paths.invalidate();
    void ctx;
    return { evaluation, settlementId: colony?.id ?? null };
  }

  // ── Building (the player's build orders) ────────────────────────────────

  /** Could a building of `type` go with its footprint centred on (x, y)? Changes nothing. */
  checkPlacement(type: BuildingTypeT, x: number, y: number, rotation: BuildingRotation = 0): PlacementCheck {
    return checkPlacement(this.state, this.services, type, { x: Math.round(x), y: Math.round(y) }, undefined, rotation);
  }

  /** Orders a building centred on (x, y); it joins the end of its settlement's build queue. */
  orderBuilding(type: BuildingTypeT, x: number, y: number, rotation: BuildingRotation = 0): CommandResult {
    const tick = this.clock.tick;
    const result = orderBuilding(this.state, this.services, type, { x: Math.round(x), y: Math.round(y) }, tick, rotation);
    if (result.ok && result.id !== undefined) {
      this.events.emit('buildingPlanned', { id: result.id, type, x: Math.round(x), y: Math.round(y), reason: 'Ordered by you' });
    }
    return { ok: result.ok, message: result.message, ...(result.id !== undefined ? { id: result.id } : {}) };
  }

  /** Cancels an unfinished building (materials delivered so far go back into store). */
  cancelBuilding(id: number): CommandResult {
    return cancelProject(this.state, this.services, id, this.clock.tick);
  }

  /** Pulls down a finished building, recovering part of its materials. */
  demolishBuilding(id: number): CommandResult {
    return demolishBuilding(this.state, this.services, id, this.clock.tick);
  }

  /** Orders a finished building upgraded to the next age's style (it waits in the build queue for materials). */
  orderUpgrade(id: number): CommandResult {
    return orderUpgrade(this.state, id, this.clock.tick);
  }

  /** Moves an unfinished building in its settlement's build queue. */
  moveInBuildQueue(id: number, to: 'up' | 'down' | 'first'): CommandResult {
    return moveProject(this.state, id, to);
  }

  /** What the player can order at a settlement (default: the capital), with the council's view of each. */
  getBuildCatalog(settlementId?: number): CatalogEntry[] {
    const sid = settlementId ?? this.state.settlements[0]?.id ?? -1;
    return buildCatalog(this.state, sid);
  }

  /** One building for its inspector (null if it is gone). */
  getBuildingView(id: number): BuildingView | null {
    return buildingView(this.state, id);
  }

  /** A settlement's unfinished buildings in queue order, for display. */
  getBuildQueueView(settlementId?: number): QueueEntry[] {
    const sid = settlementId ?? this.state.settlements[0]?.id ?? -1;
    return buildQueueView(this.state, sid);
  }

  /** The path grades the player can order. */
  getPathKinds(): PathKind[] {
    return pathKinds();
  }

  /** Per tile of a stroke: why a path of `level` can't go there, or null. Changes nothing. */
  checkPath(tiles: ReadonlyArray<{ x: number; y: number }>, level: PathGrade): Array<string | null> {
    return checkPathStroke(this.state, tiles, level);
  }

  /** Orders a path along `tiles` (walking order); unsuitable tiles are skipped. */
  orderPath(tiles: ReadonlyArray<{ x: number; y: number }>, level: PathGrade): CommandResult {
    const r = orderPath(this.state, tiles, level, this.clock.tick);
    return { ok: r.ok, message: r.message, ...(r.id !== undefined ? { id: r.id } : {}) };
  }

  /** Cancels a path order (materials for tiles not yet laid go back into store). */
  cancelPathOrder(id: number): CommandResult {
    return cancelPathOrder(this.state, id);
  }

  /** A settlement's path orders (default: the capital). */
  getPathOrders(settlementId?: number): PathOrderView[] {
    const sid = settlementId ?? this.state.settlements[0]?.id ?? -1;
    return pathOrdersView(this.state, sid);
  }

  /** Ids of a settlement's unfinished buildings, in queue order. */
  getBuildQueue(settlementId: number): number[] {
    return buildQueue(this.state, settlementId).map((b) => b.id);
  }

  // ── Queries (read-only, copy-safe) ─────────────────────────────────────

  /** Every settlement compared: people, stores, wellbeing, output and specialisation. */
  getSettlements(): SettlementSummary[] {
    return this.state.settlements.map((s) => summariseSettlement(this.state, s));
  }

  /** Expeditions under way. */
  getColonies(): ColonyView[] {
    return this.state.expansion.colonies.map((c) => describeColony(this.state, c));
  }

  getSnapshot(viewedId?: number): SimSnapshot {
    const settlement = this.settlementFor(viewedId);
    return {
      seed: this.state.seed,
      tick: this.clock.tick,
      paused: this.clock.paused,
      speed: this.clock.speed,
      calendar: tickToCalendar(this.clock.tick),
      population: this.state.citizens.length,
      settlementId: settlement?.id ?? -1,
      settlementName: settlement?.name ?? 'Unnamed',
      settlements: this.state.settlements.map((x) => ({
        id: x.id,
        name: x.name,
        status: x.status,
        population: this.state.citizens.filter((c) => c.settlementId === x.id).length,
      })),
      stockpile: settlement ? { ...settlement.stockpile } : emptyStockpile(),
      policies: this.clonePolicies(),
      mapRevision: this.state.mapRevision,
      explored: this.exploredFraction(),
      buildings: this.state.buildings.filter((b) => !isProject(b)).length,
      projects: this.state.buildings.filter((b) => isProject(b) || b.construction !== null).length,
      temperature: Math.round(temperatureAt(this.clock.tick) * 10) / 10,
      tileRevision: this.state.changes.cursor,
      discoveries: this.state.discoveries.list.filter((d) => d.shared).length,
      scoutsOut: this.state.citizens.filter((c) => c.expedition !== null).length,
      metrics: settlement?.metrics.latest ?? null,
    };
  }

  /** Read-only query: all simulation data for one tile, or null off-map. */
  getTileInfo(x: number, y: number): TileDetails | null {
    const info = getTileInfo(this.state.world, x, y);
    if (!info) return null;
    const i = y * this.state.world.width + x;
    const visibility = tileVisibility(this.state, this.services, i);
    const lastSeen = this.services.visibility.lastSeen[i] as number;
    const lastSeenDaysAgo = visibility === 'explored' && lastSeen >= 0 ? Math.floor((this.clock.tick - lastSeen) / TIME.TICKS_PER_DAY) : null;
    if (visibility === 'unexplored') {
      // Nothing is known of unexplored land.
      return {
        ...info,
        terrainName: 'Unexplored',
        elevation: 0,
        moisture: 0,
        fertility: 0,
        moveCost: Number.NaN,
        walkable: false,
        buildSuitability: 0,
        resource: ResourceType.None,
        resourceName: '',
        resourceAmount: 0,
        isFreshWater: false,
        building: null,
        path: null,
        preparedByPath: false,
        traffic: 0,
        visibility,
        lastSeenDaysAgo: null,
      };
    }
    const id = this.state.occupancy[i] as number;
    const planned = id === 0 ? this.state.buildings.find((b) => b.stage === 'planned' && x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) : undefined;
    const b = id !== 0 ? this.state.buildings.find((x2) => x2.id === id) : planned;
    const level = this.state.roads.level[i] as PathLevel;
    return {
      ...info,
      building: b ? { id: b.id, name: BUILDING_DEFS[b.type].name, status: buildingStatusText(b) } : null,
      path: this.state.roads.bridge[i] === 1 ? 'Bridge' : level > 0 ? PATH_LEVEL_NAMES[level] : null,
      preparedByPath: isPreparedByPath(this.state, i),
      // Foot traffic is live activity: only known while the tile is in sight.
      traffic: visibility === 'visible' ? Math.round((this.state.roads.traffic[i] as number) * 10) / 10 : 0,
      visibility,
      lastSeenDaysAgo,
    };
  }

  /** Visibility of a tile: unexplored, explored (remembered) or visible now. */
  getTileVisibility(i: number): TileVisibility {
    return tileVisibility(this.state, this.services, i);
  }

  /** Visible corruption at a tile, with the most urgent threat first. */
  getCorruptionAt(x: number, y: number): string | null {
    const { redOnes, world } = this.state;
    const index = y * world.width + x;
    if (this.getTileVisibility(index) !== 'visible') return null;
    if (redOnes.scar?.tile === index) return 'Scar';
    if (redOnes.reds.some((red) => Math.floor(red.x) === x && Math.floor(red.y) === y)) return 'Red One';
    if (redOnes.bugs.some((bug) => Math.floor(bug.x) === x && Math.floor(bug.y) === y)) return 'Red Bug';
    const pile = redOnes.remains.get(index);
    if (pile?.units) return `Red One remains · ${pile.units} to collect`;
    const vine = redOnes.vines.get(index);
    if (vine) return { light: 'Light vines', medium: 'Medium vine growth', thick: 'Thick vine growth' }[vine.stage];
    return pile ? 'Oozing remains' : null;
  }

  getRemainsStock(settlementId?: number): number {
    const id = this.settlementFor(settlementId)?.id;
    return id === undefined ? 0 : this.state.redOnes.salvaged.get(id) ?? 0;
  }

  /** Tiles changed since `cursor` (for renderers); `overflow` means redraw everything. */
  tileChangesSince(cursor: number): { readonly indices: number[]; readonly cursor: number; readonly overflow: boolean } {
    return this.state.changes.since(cursor);
  }

  /** Discoveries known to the settlement (shared), newest first. */
  getDiscoveries(): DiscoveryView[] {
    const hall = this.state.buildings.find((b) => b.id === this.state.settlements[0]?.storageBuildingId);
    const home = hall?.access ?? this.state.startSite.location;
    return this.state.discoveries.list
      .filter((d: Discovery) => d.shared)
      .map((d) => ({
        id: d.id,
        kind: d.kind,
        kindLabel: FEATURE_LABELS[d.kind],
        name: d.name,
        detail: describeDiscovery(d),
        location: d.location,
        direction: compass(home, d.location),
        distance: Math.round(Math.hypot(d.location.x - home.x, d.location.y - home.y)),
        by: d.by,
        tick: d.sharedTick ?? d.tick,
      }))
      .reverse();
  }

  /** Scouts currently out exploring. */
  getExpeditions(): ExpeditionView[] {
    const hall = this.state.buildings.find((b) => b.id === this.state.settlements[0]?.storageBuildingId);
    const home = hall?.access ?? this.state.startSite.location;
    return this.state.citizens
      .filter((c) => c.expedition !== null)
      .map((c) => {
        const e = c.expedition as NonNullable<typeof c.expedition>;
        return {
          citizenId: c.id,
          name: c.name,
          direction: compass(home, { x: c.x, y: c.y }),
          daysAway: Math.floor((this.clock.tick - e.startedTick) / TIME.TICKS_PER_DAY),
          legs: e.legs,
          rations: c.supplies,
          returning: e.returning,
          reason: e.returnReason,
          carrying: this.state.discoveries.list.filter((d) => d.byId === c.id && !d.shared).length,
        };
      });
  }

  /**
   * Settlement suitability for every tile, from explored land only (255 =
   * unexplored). Recomputed only when exploration has advanced since the last
   * call; callers should not ask every frame.
   */
  getSuitability(): Uint8Array {
    const explored = this.exploredTiles();
    if (!this.suitabilityCache || this.suitabilityCache.explored !== explored) {
      const model = new SuitabilityModel(this.state.world, this.state.explored);
      this.suitabilityCache = { explored, scores: model.scores(), model };
    }
    return this.suitabilityCache.scores;
  }

  /** Why a tile scores as it does (explored tiles only). */
  explainSuitability(x: number, y: number): SuitabilityBreakdown | null {
    this.getSuitability();
    return this.suitabilityCache?.model.explain(x, y) ?? null;
  }

  /** Every citizen in brief, for the population list. */
  getCitizenList(settlementId?: number): CitizenSummary[] {
    return this.state.citizens.filter((c) => settlementId === undefined || c.settlementId === settlementId).map((c) => ({
      id: c.id,
      name: c.name,
      age: Math.floor(c.age),
      sex: c.sex,
      stage: c.age < 16 ? 'child' : c.age >= 55 ? 'elder' : 'adult',
      occupation: OCCUPATION_LABELS[c.occupation],
      activity: ACTIVITY_LABELS[c.activity],
      health: Math.round(c.health),
      happiness: Math.round(c.happiness),
      sick: c.sickTicks > 0,
      household: this.state.households.find((h) => h.id === c.householdId)?.family ?? '',
    }));
  }

  /** The advisors' current concerns, most severe first. */
  getAdvice(): readonly Advice[] {
    return this.state.advisors.active.map((a) => ({ ...a }));
  }

  /** Dismiss a concern: the advisor stays quiet about it for a few days. */
  dismissAdvice(id: string): void {
    dismissAdvice(this.state, id, this.clock.tick);
  }

  /** The civilisation chronicle, oldest first. */
  getChronicle(): readonly ChronicleEntry[] {
    return this.state.chronicle.entries.slice();
  }

  /** Status bar figures and the breakdowns its tooltips explain. */
  getStatusReport(settlementId?: number): StatusReport {
    return buildStatusReport(this.state, this.services.analysis, this.clock.tick, this.settlementFor(settlementId)?.id);
  }

  /** Ages, knowledge, research and the technology tree. */
  getProgressReport(): ProgressReport {
    return buildProgressReport(this.state);
  }

  /** Proclaims the next age with one of its charters (only once every requirement is met). */
  proclaimAge(charterId: CharterId): ProclaimResult {
    const result = proclaimAge(this.state, charterId, this.clock.tick);
    if (result.ok) this.syncLocalPolicies();
    return result;
  }

  /** Hazard risks, events under way and emergency measures for a settlement. */
  getHazardReport(settlementId?: number): HazardReport {
    return buildHazardReport(this.state, this.settlementFor(settlementId)?.id ?? -1, this.clock.tick);
  }

  /** Orders a temporary emergency measure in a settlement. */
  enactEmergency(settlementId: number, id: EmergencyId): EmergencyResult {
    return enactEmergency(this.state, settlementId, id, this.clock.tick);
  }

  revokeEmergency(settlementId: number, id: EmergencyId): EmergencyResult {
    return revokeEmergency(this.state, settlementId, id, this.clock.tick);
  }

  setDifficulty(d: DifficultyId): void {
    setDifficulty(this.state, d, this.clock.tick);
  }

  /** Starts a hazard at once, skipping its warning (scenarios and tests). */
  triggerHazard(settlementId: number, hazard: HazardId, severity: number, days?: number): HazardEvent | null {
    return triggerHazard(this.context(this.clock.tick), settlementId, hazard, severity, days);
  }

  /** Everything the settlement panel shows: metrics, history, population, climate. */
  getSettlementReport(settlementId?: number): SettlementReport {
    const s = this.settlementFor(settlementId);
    const tick = this.clock.tick;
    const sid = s?.id ?? -1;
    const m = s?.metrics ?? createMetricsState();
    return {
      metrics: m.latest,
      history: m.history.slice(),
      totals: { ...m.totals, deathsByCause: { ...m.totals.deathsByCause } },
      temperature: Math.round(temperatureAt(tick) * 10) / 10,
      heating: s?.heating ?? 1,
      fuelNeedPerDay: Math.round(dailyFuelNeed(this.state, sid, tick) * 10) / 10,
      spoiledYesterday: Math.round((s?.ledger.yesterday?.spoiled.food ?? 0) * 10) / 10,
      immigration: immigrationCheck(this.state, sid, tick).reason,
      birthConditions: Math.round(birthConditions(this.state, sid) * 100) / 100,
    };
  }

  /** Everything the development panel shows: needs, projects, buildings, capacities. */
  getDevelopmentReport(settlementId?: number): DevelopmentReport {
    return buildDevelopmentReport(this.state, this.services.analysis, this.clock.tick, this.settlementFor(settlementId)?.id);
  }

  /** Everything the policy panel shows: policies, workforce, statistics, warnings. */
  getGovernanceReport(settlementId?: number): GovernanceReport {
    // Projection only reads state, but evaluateOptions takes a tick context.
    return buildGovernanceReport(this.context(this.clock.tick), this.exploredFraction(), this.settlementFor(settlementId)?.id);
  }

  /** Markets, prices, routes, shipments and books for one settlement. */
  getTradeReport(settlementId?: number): TradeReport {
    const s = this.settlementFor(settlementId);
    return getTradeReport(this.state, s?.id ?? 0, this.clock.tick);
  }

  /** Every known trade route, for the map overlay. */
  getRouteOverlay(): RouteOverlay[] {
    return getRouteOverlay(this.state, this.clock.tick);
  }

  /** Road and bridge projects underway or waiting for one settlement, and the realm's road census. */
  getRoadWorks(settlementId?: number): RoadWorksView & { readonly census: { readonly levels: number[]; readonly bridges: number } } {
    const s = this.settlementFor(settlementId);
    return { ...describeRoadWorks(this.state, s?.id ?? 0), census: roadCensus(this.state.roads) };
  }

  /** Closes a trade route for some days (testing and scenario hook: a washed-out ford, a blocked pass). */
  disruptTradeRoute(routeId: number, days: number, reason = 'the way is blocked'): boolean {
    return disruptRoute(this.state, routeId, days, reason, this.clock.tick);
  }

  /** Inspector view of a citizen, or null if they no longer exist. */
  getCitizenView(id: number): CitizenView | null {
    const c = this.state.citizens.find((x) => x.id === id);
    return c ? describeCitizen(this.state, c, this.clock.tick) : null;
  }

  dispose(): void {
    this.events.clear();
  }

  /** Settlements follow a realm policy change at once (their weights still ease). */
  private syncLocalPolicies(): void {
    for (const s of this.state.settlements) syncLocalPolicy(this.state.policies, s.policy, s.policyOverrides);
  }

    /** The settlement with this id, or the capital. */
  private settlementFor(id: number | undefined): Settlement | undefined {
    return (id !== undefined ? this.state.settlements.find((s) => s.id === id) : undefined) ?? this.state.settlements[0];
  }

  private clonePolicies(): SimSnapshot['policies'] {
    return { values: { ...this.state.policies.values }, presetId: this.state.policies.presetId };
  }

  private exploredFraction(): number {
    return exploredFraction(this.services.regions, this.state.explored.length);
  }

  private exploredTiles(): number {
    return Math.round(this.exploredFraction() * this.state.explored.length);
  }

  private emitControl(): void {
    this.events.emit('control', { paused: this.clock.paused, speed: this.clock.speed });
  }
}
