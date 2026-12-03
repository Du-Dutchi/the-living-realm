/**
 * Hazards and civilisation events (Phase 12).
 *
 * Every day each settlement's risk of eighteen hazards is assessed from its
 * conditions: woods felled, rivers near, food in store, crowding, wells,
 * work, taxes, happiness, roads, the size of the realm, and the events
 * already under way (so drought feeds fire and crop failure, crop failure
 * feeds famine, famine feeds unrest, and so on). A risk at warning level
 * is reported by the advisors at once; only after it has stayed there for
 * the difficulty's warning period can the event strike, with a chance that
 * rises with the risk. Nothing happens out of a clear sky.
 *
 * Events are disasters (they run their course) or conditions (they last
 * while their causes do and end once the risk falls well below the
 * warning level, so fixing the cause ends them). Their effects reach the
 * rest of the simulation through `hazardEffects` (effects.ts).
 *
 * Emergency measures are temporary, per settlement, cost goods, gold,
 * work or happiness every day, and lapse if they cannot be paid for.
 *
 * Hazards draw from their own random generator, so turning difficulty up
 * or down changes nothing else in the simulation's course.
 */
import { BuildingStage, BuildingType, type Building } from '../buildings';
import { chronicle } from '../chronicle';
import { FUEL, TAX, TIME } from '../config/balance';
import {
  DIFFICULTIES,
  DIFFICULTY_IDS,
  EMERGENCY_DEFS,
  EMERGENCY_IDS,
  HAZARD,
  HAZARD_DEFS,
  HAZARD_IDS,
  type DifficultyId,
  type EmergencyId,
  type HazardCategory,
  type HazardEffectsDef,
  type HazardId,
} from '../config/hazards';
import { tickToCalendar } from '../core/calendar';
import { createRng, type Rng } from '../core/rng';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import type { Citizen } from '../citizens/types';
import { occupiedDwellings } from '../climate';
import { housingStatus, toolCoverage } from '../economy';
import { currentWorkforce } from '../ai/governance';
import { Feature } from '../policies';
import { removeCitizen } from '../population';
import { featureUnlocked, knows, maxSettlements, modifiers } from '../progress';
import { ResourceType, ALL_GOODS } from '../resources';
import { consumeGoods, type Settlement } from '../settlements';
import { disruptRoute, taxRate } from '../trade';
import { hasMarket, importShare } from '../trade/market';
import { harvestTile } from '../world/mutate';
import { Terrain } from '../world/terrain';
import { addEffects, NO_HAZARD_EFFECTS, type HazardEffects, type HazardEvent, type HazardState, type RiskReading } from './effects';

export * from '../config/hazards';
export * from './effects';

const DAY = TIME.TICKS_PER_DAY;
const round2 = (v: number): number => Math.round(v * 100) / 100;

export function createHazardState(seed: number, difficulty: DifficultyId = 'standard'): HazardState {
  return {
    difficulty,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    risks: {},
    active: [],
    history: [],
    cooldown: {},
    respiteUntil: {},
    emergencies: [],
    emergencyCooldown: {},
    baseline: {},
    effects: {},
    idle: {},
    productivity: {},
    weather: { year: -1, dry: 0, wet: 0, cold: 0 },
    nextId: 1,
    totals: { events: 0, byHazard: {} },
  };
}

export function isDifficultyId(v: unknown): v is DifficultyId {
  return typeof v === 'string' && (DIFFICULTY_IDS as readonly string[]).includes(v);
}

export function setDifficulty(state: SimulationState, d: DifficultyId, tick: number): void {
  if (state.hazards.difficulty === d) return;
  state.hazards.difficulty = d;
  chronicle(state, tick, {
    category: 'hazard',
    severity: 'info',
    title: `Difficulty set to ${DIFFICULTIES[d].name}`,
    detail: DIFFICULTIES[d].description,
    location: null,
  });
}

// ── Conditions around a settlement ───────────────────────────────────────

interface Surroundings {
  readonly forest: number;
  readonly timber: number;
  readonly stone: number;
  readonly tiles: number;
  readonly riverTiles: number;
  /** Tile indices within 3 tiles of a river. */
  readonly nearRiver: ReadonlySet<number>;
  /** Forest tiles with timber, nearest first. */
  readonly forestTiles: readonly number[];
  readonly river: readonly number[];
}

function surroundings(state: SimulationState, s: Settlement): Surroundings {
  const { world } = state;
  const R = HAZARD.RADIUS;
  let forest = 0;
  let timber = 0;
  let stone = 0;
  let tiles = 0;
  const river: number[] = [];
  const forestTiles: Array<[number, number]> = [];
  for (let y = Math.max(0, s.center.y - R); y <= Math.min(world.height - 1, s.center.y + R); y++) {
    for (let x = Math.max(0, s.center.x - R); x <= Math.min(world.width - 1, s.center.x + R); x++) {
      const i = y * world.width + x;
      tiles++;
      const t = world.terrain[i];
      const res = world.resource[i];
      const amt = world.resourceAmount[i] ?? 0;
      if ((t === Terrain.Forest || t === Terrain.DenseForest) && res === ResourceType.Timber) {
        forest++;
        forestTiles.push([i, Math.hypot(x - s.center.x, y - s.center.y)]);
      }
      if (res === ResourceType.Timber) timber += amt;
      if (res === ResourceType.Stone) stone += amt;
      if (t === Terrain.River) river.push(i);
    }
  }
  const nearRiver = new Set<number>();
  for (const i of river) {
    const rx = i % world.width;
    const ry = Math.floor(i / world.width);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) nearRiver.add((ry + dy) * world.width + rx + dx);
  }
  forestTiles.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return { forest, timber, stone, tiles, riverTiles: river.length, nearRiver, forestTiles: forestTiles.map((f) => f[0]), river };
}

/** Everything the risk rules read about one settlement. */
export interface HazardInputs {
  readonly s: Settlement;
  readonly isCapital: boolean;
  readonly pop: number;
  readonly season: number;
  readonly dayOfSeason: number;
  readonly foodDays: number;
  readonly foodSecurity: number;
  /** 0..100 */
  readonly happiness: number;
  readonly stability: number;
  readonly employment: number;
  /** Smoothed idle share of the workforce. */
  readonly idle: number;
  readonly waterCoverage: number;
  readonly inHallShare: number;
  readonly hallOvercrowding: number;
  readonly housesDownShare: number;
  readonly taxRate: number;
  readonly tolerated: number;
  readonly coin: boolean;
  readonly treasury: number;
  readonly deforestation: number;
  readonly forestShare: number;
  readonly riverTiles: number;
  readonly riverBuildingsShare: number;
  readonly firewoodDays: number;
  readonly timberLeft: number;
  readonly stoneLeft: number;
  readonly farms: number;
  readonly productivity: number;
  readonly toolCoverage: number;
  readonly sickShare: number;
  readonly routes: number;
  readonly worstRouteExposure: number;
  readonly fords: number;
  readonly shipmentsOut: number;
  readonly maxImportShare: number;
  readonly realmLoad: number;
  readonly distance: number;
  readonly capitalStability: number;
  readonly active: ReadonlySet<HazardId>;
  readonly measures: ReadonlySet<EmergencyId>;
}

function buildingsOf(state: SimulationState, sid: number): Building[] {
  return state.buildings.filter((b) => b.settlementId === sid);
}

function inputsFor(state: SimulationState, s: Settlement, tick: number, sur: Surroundings): HazardInputs | null {
  const m = s.metrics.latest;
  if (!m) return null;
  const h = state.hazards;
  const base = (h.baseline[s.id] ??= { forest: sur.forest, timber: sur.timber, stone: sur.stone });
  const cal = tickToCalendar(tick);
  const people = state.citizens.filter((c) => c.settlementId === s.id);
  const pop = people.length;
  const housing = housingStatus(state, s.id);
  const mine = buildingsOf(state, s.id);
  const houses = mine.filter((b) => b.type === BuildingType.House && b.stage === BuildingStage.Operating);
  const housesDown = houses.filter((b) => b.condition <= 0).length;
  const riverBuildings = mine.filter((b) => sur.nearRiver.has(b.y * state.world.width + b.x)).length;
  const winterFuel = occupiedDwellings(state, s.id) * (FUEL.PER_HOME_PER_DAY[3] ?? 4) * Math.max(0.2, 1 + modifiers(state).fuelUse);
  const capital = state.settlements[0];
  const routes = state.trade.routes.filter((r) => (r.a === s.id || r.b === s.id) && r.tiles.length > 0);
  let worst = 0;
  let fords = 0;
  for (const r of routes) {
    let rough = 0;
    for (const i of r.tiles) if ((state.roads.level[i] ?? 0) < 2) rough++;
    worst = Math.max(worst, (rough / r.tiles.length) * Math.min(1, r.tiles.length / 60));
    fords += r.fords;
  }
  const market = state.trade.markets[s.id];
  let maxImport = 0;
  if (market) for (const g of ALL_GOODS) maxImport = Math.max(maxImport, importShare(market, g));
  const active = new Set(h.active.filter((e) => e.settlementId === s.id).map((e) => e.hazard));
  const measures = new Set(h.emergencies.filter((o) => o.settlementId === s.id).map((o) => o.id));
  const coin = featureUnlocked(state, Feature.Taxation);
  return {
    s,
    isCapital: s.id === capital?.id,
    pop,
    season: cal.seasonIndex,
    dayOfSeason: cal.day,
    foodDays: m.foodDays,
    foodSecurity: m.foodSecurity,
    happiness: m.happiness * 100,
    stability: m.stability,
    employment: m.employment,
    idle: h.idle[s.id] ?? 0,
    waterCoverage: Math.min(1, m.waterCoverage),
    inHallShare: pop > 0 ? m.inHall / pop : 0,
    hallOvercrowding: housing.hallOvercrowding,
    housesDownShare: houses.length > 0 ? housesDown / houses.length : 0,
    taxRate: coin ? taxRate(state, s.id) : 0,
    tolerated: TAX.TOLERATED_RATE + modifiers(state).taxTolerance,
    coin,
    treasury: s.treasury,
    deforestation: base.forest > 0 ? Math.max(0, 1 - sur.forest / base.forest) : 0,
    forestShare: sur.tiles > 0 ? sur.forest / sur.tiles : 0,
    riverTiles: sur.riverTiles,
    riverBuildingsShare: mine.length > 0 ? riverBuildings / mine.length : 0,
    firewoodDays: winterFuel > 0 ? s.stockpile.firewood / winterFuel : 99,
    timberLeft: base.timber > 0 ? sur.timber / base.timber : 1,
    stoneLeft: base.stone > 0 ? sur.stone / base.stone : 1,
    farms: mine.filter((b) => b.type === BuildingType.Farm).length,
    productivity: h.productivity[s.id] ?? m.productivity,
    toolCoverage: toolCoverage(state, s.id),
    sickShare: pop > 0 ? people.filter((c) => c.sickTicks > 0).length / pop : 0,
    routes: routes.length,
    worstRouteExposure: worst,
    fords,
    shipmentsOut: state.trade.shipments.filter((sh) => sh.homeId === s.id).length,
    maxImportShare: maxImport,
    realmLoad: state.settlements.length / Math.max(1, maxSettlements(state)),
    distance: capital ? Math.hypot(capital.center.x - s.center.x, capital.center.y - s.center.y) : 0,
    capitalStability: capital?.metrics.latest?.stability ?? m.stability,
    active,
    measures,
  };
}

/** A settlement's hazard inputs right now (null before its first day's metrics). For reports and tests. */
export function hazardInputs(state: SimulationState, s: Settlement, tick: number): HazardInputs | null {
  return inputsFor(state, s, tick, surroundings(state, s));
}

// ── Risk rules ───────────────────────────────────────────────────────────

type Factor = readonly [string, number];
const on = (cond: boolean, v: number): number => (cond ? v : 0);

/** The named causes of each hazard's risk (before mitigation). */
const RISK_RULES: Readonly<Record<HazardId, (i: HazardInputs, state: SimulationState) => Factor[]>> = {
  drought: (i, state) =>
    i.season === 1 || (i.season === 0 && i.dayOfSeason >= 6)
      ? [
          ['Dry season', i.season === 1 ? 0.2 : 0.1],
          ['A dry year', state.hazards.weather.dry],
          ['Woods felled around the settlement', i.deforestation * 0.4],
          ['Too few wells', (1 - i.waterCoverage) * 0.25],
          ['No river to draw on', on(i.riverTiles === 0, 0.1)],
        ]
      : [['Not the dry season', 0]],
  flood: (i, state) =>
    i.riverTiles === 0
      ? [['No river nearby', 0]]
      : [
          ['Season of high water', i.season === 0 ? 0.22 : i.season === 2 ? 0.08 : 0.02],
          ['A wet year', i.season === 1 ? 0 : state.hazards.weather.wet],
          ['River on the doorstep', Math.min(0.2, i.riverTiles / 40)],
          ['Woods felled upstream', i.deforestation * 0.35],
          ['Buildings on low ground', i.riverBuildingsShare * 0.25],
        ],
  wildfire: (i, state) => [
    ['A dry year', i.season === 3 ? 0 : state.hazards.weather.dry * 0.6],
    ['Dry weather', i.season === 1 ? 0.15 : i.season === 2 ? 0.08 : i.season === 0 ? 0.03 : 0],
    ['Woodland close by', Math.min(0.25, i.forestShare * 0.5)],
    ['Drought', on(i.active.has('drought'), 0.35)],
  ],
  severe_winter: (i, state) =>
    i.season === 3 || (i.season === 2 && i.dayOfSeason >= 5)
      ? [
          ['Winter is coming', i.season === 3 ? 0.25 : 0.2],
          ['A cold year', state.hazards.weather.cold],
          ['Too little firewood for a hard winter', i.firewoodDays < 15 ? ((15 - i.firewoodDays) / 15) * 0.3 : 0],
          ['People without a house', i.inHallShare * 0.15],
        ]
      : [['Not the cold season', 0]],
  crop_failure: (i, state) =>
    i.farms === 0
      ? [['No fields', 0]]
      : [
          ['Pests and blight', 0.05],
          ['Drought', on(i.active.has('drought'), 0.3)],
          ['Flooded fields', on(i.active.has('flood'), 0.2)],
          ['No crop rotation', on(!knows(state, 'crop_rotation'), 0.08)],
          ['Many fields of one crop', on(i.farms >= 6, 0.1)],
        ],
  resource_depletion: (i) => [
    ['Woods nearly felled', i.timberLeft < 0.4 ? ((0.4 - i.timberLeft) / 0.4) * 0.6 : 0],
    ['Quarries worked out', i.stoneLeft < 0.4 ? ((0.4 - i.stoneLeft) / 0.4) * 0.6 : 0],
    ['Wildfire', on(i.active.has('wildfire'), 0.2)],
  ],
  disease: (i) => [
    ['Overcrowding', Math.min(0.35, (i.hallOvercrowding / Math.max(1, i.pop)) * 0.8 + on(i.active.has('overcrowding'), 0.15))],
    ['Poor sanitation', (1 - i.waterCoverage) * 0.3 + on(i.active.has('poor_sanitation'), 0.2)],
    ['Hunger', (1 - i.foodSecurity) * 0.2],
    ['Winter', on(i.season === 3, 0.08)],
    ['Floodwater', on(i.active.has('flood'), 0.25)],
    ['Already sick', i.sickShare * 0.5],
  ],
  famine: (i) => [
    ['Food in store', i.foodDays < 8 ? ((8 - i.foodDays) / 8) * 0.6 : 0],
    ['Harvests failing', on(i.active.has('crop_failure') || i.active.has('drought'), 0.2)],
    ['Winter ahead with little food', on(i.season === 2 && i.foodDays < 15, 0.1)],
    ['Imports cut off', on(i.active.has('trade_disruption') && i.maxImportShare > 0.3, 0.1)],
  ],
  overcrowding: (i) =>
    i.pop < 8
      ? [['Too few people to crowd', 0]]
      : [
          ['Living in the hall', i.inHallShare * 0.5],
          ['Hall beyond its beds', on(i.hallOvercrowding > 0, 0.2) + Math.min(0.15, (i.hallOvercrowding / i.pop) * 0.5)],
          ['Houses damaged', i.housesDownShare * 0.3],
        ],
  poor_sanitation: (i) => [
    ['Too few wells', (1 - i.waterCoverage) * 0.6],
    ['Crowded hall', on(i.hallOvercrowding > 0, 0.15)],
    ['Floodwater', on(i.active.has('flood'), 0.3)],
    ['Drought', on(i.active.has('drought'), 0.2)],
  ],
  unemployment: (i) =>
    i.pop < 10
      ? [['Too few people', 0]]
      : [
          ['Idle hands', Math.max(0, i.idle - 0.15) * 1.6],
          ['Sickness keeping people from work', on(i.active.has('disease'), 0.05)],
        ],
  poverty: (i, state) => [
    ['Little made per worker', Math.max(0, 1.5 - i.productivity) * 0.3],
    ['Empty treasury', on(i.coin && i.treasury < i.pop * 0.5, 0.15)],
    ['Taxes the poor cannot bear', i.coin ? Math.max(0, i.taxRate - i.tolerated) * 2 : 0],
    ['Unemployment', on(i.active.has('unemployment'), 0.15)],
    ['Few tools', on(state.progress.age >= 2 && i.toolCoverage < 0.3, 0.1)],
  ],
  civil_unrest: (i) => [
    ['Unhappiness', (Math.max(0, 60 - i.happiness) / 60) * 0.7],
    ['Heavy taxes', i.coin ? Math.max(0, i.taxRate - i.tolerated) * 3 : 0],
    ['Famine', on(i.active.has('famine'), 0.2)],
    ['Unemployment', on(i.active.has('unemployment'), 0.15)],
    ['Corruption', on(i.active.has('corruption'), 0.15)],
    ['Poverty', on(i.active.has('poverty'), 0.1)],
    ['Tax resistance', on(i.active.has('excessive_taxation'), 0.15)],
    ['Resented emergency measures', (on(i.measures.has('food_rationing'), 1) + on(i.measures.has('emergency_construction'), 1)) * 0.05],
  ],
  excessive_taxation: (i) =>
    !i.coin
      ? [['No coin, no taxes', 0]]
      : [
          ['Tax above what people accept', Math.max(0, i.taxRate - i.tolerated) * 4],
          ['Unhappiness', on(i.happiness < 55, 0.15)],
          ['Poverty', on(i.active.has('poverty'), 0.15)],
        ],
  banditry: (i) => [
    ['Long, unguarded roads', i.worstRouteExposure * 0.4],
    ['Carts on the road', on(i.shipmentsOut > 0, 0.08)],
    ['Idle, hungry people', on(i.active.has('unemployment'), 0.15) + on(i.active.has('poverty'), 0.1) + on(i.active.has('famine'), 0.1)],
    ['Far from the capital', i.isCapital ? 0 : Math.min(0.2, (i.distance / 200) * 0.2)],
  ],
  trade_disruption: (i) =>
    i.routes === 0
      ? [['No trade routes', 0]]
      : [
          ['Depends on imports', i.maxImportShare * 0.5],
          ['Banditry', on(i.active.has('banditry'), 0.3)],
          ['Flood', on(i.active.has('flood'), 0.25)],
          ['Fords on the routes', on(i.fords > 0, 0.1)],
        ],
  corruption: (i, state) =>
    !i.coin
      ? [['No coin to steal', 0]]
      : [
          ['More settlements than the realm can govern', Math.max(0, i.realmLoad - 0.5) * 0.5],
          ['A full treasury', i.treasury > 300 ? Math.min(0.2, i.treasury / 3000) : 0],
          ['Far from the capital', i.isCapital ? 0 : Math.min(0.3, (i.distance / 250) * 0.3)],
          ['Instability', on(i.stability < 60, 0.15)],
          ['Bookkeeping', on(knows(state, 'bookkeeping'), -0.1)],
        ],
  regional_dissatisfaction: (i, state) =>
    i.isCapital || state.settlements.length < 2
      ? [['The capital speaks for itself', 0]]
      : [
          ['Worse off than the capital', (Math.max(0, i.capitalStability - i.stability) / 40) * 0.5],
          ['Far from the capital', Math.min(0.25, (i.distance / 200) * 0.25)],
          ['Taxed but neglected', on(i.coin && i.taxRate > 0.1 && i.stability < 60, 0.15)],
          ['Hardship', on(i.active.has('famine') || i.active.has('disease'), 0.1)],
        ],
};

/** Risk of a hazard (0..1) with its named causes and the measures that reduce it. */
export function assessRisk(state: SimulationState, i: HazardInputs, hazard: HazardId): { level: number; factors: Factor[] } {
  const raw = RISK_RULES[hazard](i, state);
  const factors = raw.filter(([, v]) => Math.abs(v) >= 0.005 || raw.length === 1);
  for (const id of i.measures) {
    const cut = EMERGENCY_DEFS[id].mitigates[hazard];
    if (cut) factors.push([EMERGENCY_DEFS[id].name, -cut]);
  }
  const level = Math.max(0, Math.min(1, factors.reduce((n, [, v]) => n + v, 0)));
  return { level: Math.round(level * 1000) / 1000, factors: factors.map(([l, v]) => [l, Math.round(v * 1000) / 1000] as const) };
}

// ── Effects ──────────────────────────────────────────────────────────────

/** What an event does each day while it lasts, at a given severity. */
export function eventEffects(hazard: HazardId, sev: number, measures: ReadonlySet<EmergencyId> = new Set()): HazardEffectsDef {
  const guarded = measures.has('increased_security') ? 0.5 : 1;
  switch (hazard) {
    case 'drought':
      return { farmYield: 1 - 0.5 * sev, forageYield: 1 - 0.4 * sev, water: 0.3 * sev };
    case 'flood':
      return { farmYield: 1 - 0.3 * sev, water: 0.15 * sev };
    case 'wildfire':
      return { happiness: -4 * sev };
    case 'severe_winter':
      return { cold: 7 * sev, fuelUse: 1 + 0.6 * sev, forageYield: 1 - 0.6 * sev };
    case 'crop_failure':
      return { farmYield: 1 - 0.6 * sev };
    case 'resource_depletion':
      return { gatherYield: 1 - 0.3 * sev };
    case 'disease':
      return { sickness: 1 + 3 * sev, happiness: -3 * sev };
    case 'famine':
      return { happiness: -10 * sev, emigration: 1 + sev, workRate: 1 - 0.1 * sev };
    case 'overcrowding':
      return { happiness: -8 * sev, sickness: 1 + sev, emigration: 1 + 0.5 * sev };
    case 'poor_sanitation':
      return { water: 0.2 * sev, sickness: 1 + sev, happiness: -3 * sev };
    case 'unemployment':
      return { happiness: -6 * sev };
    case 'poverty':
      return { happiness: -5 * sev, sickness: 1 + 0.2 * sev };
    case 'civil_unrest':
      return { workRate: 1 - 0.35 * sev * guarded, happiness: -4 * sev, taxIncome: 1 - 0.5 * sev * guarded };
    case 'excessive_taxation':
      return { taxIncome: 1 - 0.6 * sev, happiness: -6 * sev };
    case 'banditry':
      return { happiness: -4 * sev * guarded };
    case 'trade_disruption':
      return {};
    case 'corruption':
      return { leak: 0.03 * sev * guarded, taxIncome: 1 - 0.3 * sev * guarded };
    case 'regional_dissatisfaction':
      return { happiness: -8 * sev, taxIncome: 1 - 0.5 * sev, emigration: 1 + 0.5 * sev };
  }
}

/** Rebuilds every settlement's combined effects from its events and measures. */
export function refreshEffects(state: SimulationState): void {
  const h = state.hazards;
  for (const k of Object.keys(h.effects)) delete h.effects[Number(k)];
  for (const s of state.settlements) {
    const events = h.active.filter((e) => e.settlementId === s.id);
    const orders = h.emergencies.filter((o) => o.settlementId === s.id);
    if (events.length === 0 && orders.length === 0) continue;
    const e: HazardEffects = { ...NO_HAZARD_EFFECTS };
    const measures = new Set(orders.map((o) => o.id));
    for (const ev of events) addEffects(e, eventEffects(ev.hazard, ev.severity, measures), false);
    for (const o of orders) addEffects(e, EMERGENCY_DEFS[o.id].effects, true);
    h.effects[s.id] = e;
  }
}

function effectsOf(def: HazardEffectsDef): HazardEffects {
  const x: HazardEffects = { ...NO_HAZARD_EFFECTS };
  addEffects(x, def, false);
  return x;
}

/** One-line descriptions of combined effects, for the panel. */
export function describeEffects(e: Readonly<HazardEffects>): string[] {
  const out: string[] = [];
  const pct = (label: string, v: number): void => {
    if (Math.abs(v - 1) >= 0.01) out.push(`${label} ${v > 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)} %`);
  };
  pct('Farm yields', e.farmYield);
  pct('Wild food', e.forageYield);
  pct('Timber and stone', e.gatherYield);
  pct('Work', e.workRate);
  pct('Building', e.buildSpeed);
  pct('Chance of falling ill', e.sickness);
  pct('Recovery from illness', e.sickRecovery);
  pct('Firewood burnt', e.fuelUse);
  pct('Food eaten', e.hunger);
  pct('Tax collected', e.taxIncome);
  pct('Families leaving', e.emigration);
  pct('Food and firewood wanted at market', e.importDemand);
  if (e.happinessEvents) out.push(`Happiness ${Math.round(e.happinessEvents)} (hard times)`);
  if (e.happinessMeasures) out.push(`Happiness ${Math.round(e.happinessMeasures)} (emergency measures)`);
  if (e.water) out.push(`Clean water ${Math.round(e.water * 100)} % short`);
  if (e.cold) out.push(`${Math.round(e.cold)} °C colder`);
  if (e.leak) out.push(`${(e.leak * 100).toFixed(1)} % of the treasury lost each day`);
  return out;
}

// ── Onset: what happens the moment an event strikes ──────────────────────

function hurt(ctx: TickContext, c: Citizen, amount: number): void {
  c.health -= amount;
  if (c.health <= 0) removeCitizen(ctx, c, { died: 'disaster' });
}

function evacuated(state: SimulationState, sid: number): boolean {
  return state.hazards.emergencies.some((o) => o.settlementId === sid && o.id === 'evacuation');
}

function routesOf(state: SimulationState, sid: number) {
  return state.trade.routes.filter((r) => (r.a === sid || r.b === sid) && r.tiles.length > 0);
}

/** Applies an event's immediate harm. Returns a sentence for the chronicle and the danger zone. */
function onset(ctx: TickContext, rng: Rng, s: Settlement, hazard: HazardId, sev: number, sur: Surroundings): { note: string; zone: HazardEvent['zone'] } {
  const { state, tick } = ctx;
  const w = state.world.width;
  const people = state.citizens.filter((c) => c.settlementId === s.id && !c.journey);
  const guarded = evacuated(state, s.id) ? 0.15 : 1;
  const security = state.hazards.emergencies.some((o) => o.settlementId === s.id && o.id === 'increased_security') ? 0.5 : 1;
  switch (hazard) {
    case 'flood': {
      let damaged = 0;
      for (const b of buildingsOf(state, s.id)) {
        if (b.stage !== BuildingStage.Operating || !sur.nearRiver.has(b.y * w + b.x)) continue;
        b.condition = Math.max(0, b.condition - Math.round(50 * sev));
        damaged++;
      }
      const food = consumeGoods(s, 'food', Math.floor(s.stockpile.food * 0.2 * sev));
      const wood = consumeGoods(s, 'wood', Math.floor(s.stockpile.wood * 0.1 * sev));
      s.ledger.spoiled.food += food;
      let hurtCount = 0;
      for (const c of people) {
        if (!sur.nearRiver.has(Math.round(c.y) * w + Math.round(c.x))) continue;
        hurt(ctx, c, 25 * sev * guarded);
        hurtCount++;
      }
      for (const r of routesOf(state, s.id)) if (r.fords > 0) disruptRoute(state, r.id, 3 + Math.round(3 * sev), 'Floodwater over the fords', tick);
      const near = sur.river.reduce((best, i) => {
        const d = Math.hypot((i % w) - s.center.x, Math.floor(i / w) - s.center.y);
        return d < best.d ? { i, d } : best;
      }, { i: -1, d: Infinity });
      return {
        note: `${damaged} building${damaged === 1 ? '' : 's'} damaged, ${food} food and ${wood} timber lost${hurtCount > 0 ? `, ${hurtCount} people caught by the water${guarded < 1 ? ' (most had been evacuated)' : ''}` : ''}.`,
        zone: near.i >= 0 ? { x: near.i % w, y: Math.floor(near.i / w), r: 6 } : null,
      };
    }
    case 'wildfire': {
      const candidates = sur.forestTiles.slice(0, 12);
      const start = candidates[rng.int(0, Math.max(1, candidates.length))];
      if (start === undefined) return { note: 'It burnt itself out before reaching anything.', zone: null };
      const fx = start % w;
      const fy = Math.floor(start / w);
      const r = 2 + Math.round(3 * sev);
      let burnt = 0;
      for (let y = fy - r; y <= fy + r; y++) {
        for (let x = fx - r; x <= fx + r; x++) {
          if (x < 0 || y < 0 || x >= w || y >= state.world.height || Math.hypot(x - fx, y - fy) > r) continue;
          const i = y * w + x;
          if (state.world.resource[i] !== ResourceType.Timber) continue;
          burnt += harvestTile(state, i, state.world.resourceAmount[i] ?? 0) > 0 ? 1 : 0;
        }
      }
      let damaged = 0;
      for (const b of buildingsOf(state, s.id)) {
        if (Math.hypot(b.x - fx, b.y - fy) > r + 2) continue;
        b.condition = Math.max(0, b.condition - Math.round(70 * sev));
        damaged++;
      }
      let caught = 0;
      for (const c of people) {
        if (Math.hypot(c.x - fx, c.y - fy) > r + 1) continue;
        hurt(ctx, c, 35 * sev * guarded);
        caught++;
      }
      return {
        note: `${burnt} stands of timber burnt${damaged > 0 ? `, ${damaged} building${damaged === 1 ? '' : 's'} damaged` : ''}${caught > 0 ? `, ${caught} people caught by the fire${guarded < 1 ? ' (most had been evacuated)' : ''}` : ''}.`,
        zone: { x: fx, y: fy, r: r + 2 },
      };
    }
    case 'disease': {
      const healthy = people.filter((c) => c.sickTicks <= 0);
      const n = Math.min(healthy.length, Math.ceil(people.length * (0.1 + 0.2 * sev)));
      for (let k = 0; k < n; k++) {
        const j = rng.int(k, healthy.length);
        const c = healthy[j] as Citizen;
        healthy[j] = healthy[k] as Citizen;
        healthy[k] = c;
        c.sickTicks = rng.int(3, 7) * DAY;
      }
      return { note: `${n} people fell ill at once.`, zone: null };
    }
    case 'civil_unrest': {
      const targets = buildingsOf(state, s.id).filter((b) => b.stage === BuildingStage.Operating && b.type !== BuildingType.CommunalHall);
      const b = targets[rng.int(0, Math.max(1, targets.length))];
      if (!b) return { note: 'Crowds gathered at the hall.', zone: null };
      b.condition = Math.max(0, b.condition - Math.round(40 * sev * security));
      return { note: `Rioters wrecked a ${b.type.replace(/_/g, ' ')}.`, zone: null };
    }
    case 'banditry': {
      const share = (0.1 + 0.15 * sev) * security;
      const food = consumeGoods(s, 'food', Math.floor(s.stockpile.food * share));
      const tools = consumeGoods(s, 'tools', Math.floor(s.stockpile.tools * share));
      const gold = Math.round(s.treasury * share * 10) / 10;
      s.treasury = Math.round((s.treasury - gold) * 100) / 100;
      const route = routesOf(state, s.id)[0];
      if (route) disruptRoute(state, route.id, 3 + Math.round(3 * sev), 'Bandits on the road', tick);
      return { note: `Bandits made off with ${food} food, ${tools} tools${gold > 0 ? ` and ${gold} gold` : ''}${route ? '; merchants will not take the road' : ''}.`, zone: null };
    }
    case 'trade_disruption': {
      const route = [...routesOf(state, s.id)].sort((a, b) => b.daily.ab + b.daily.ba - (a.daily.ab + a.daily.ba))[0];
      const days = 4 + Math.round(4 * sev);
      if (route) disruptRoute(state, route.id, days, 'The road is cut (washouts and fallen trees)', tick);
      return { note: route ? `The busiest route is closed for about ${days} days.` : 'Merchants stayed away.', zone: null };
    }
    default:
      return { note: HAZARD_DEFS[hazard].description, zone: null };
  }
}

// ── Starting and ending events ───────────────────────────────────────────

function begin(ctx: TickContext, rng: Rng, s: Settlement, hazard: HazardId, severity: number, days: number, sur: Surroundings): HazardEvent {
  const { state, tick } = ctx;
  const h = state.hazards;
  const def = HAZARD_DEFS[hazard];
  const { note, zone } = onset(ctx, rng, s, hazard, severity, sur);
  const ev: HazardEvent = { id: h.nextId++, hazard, settlementId: s.id, severity, startTick: tick, endTick: tick + days * DAY, zone, note };
  h.active.push(ev);
  h.totals.events++;
  h.totals.byHazard[hazard] = (h.totals.byHazard[hazard] ?? 0) + 1;
  chronicle(state, tick, {
    category: 'hazard',
    severity: severity >= 0.6 ? 'critical' : 'warning',
    title: `${def.name} strikes ${s.name}`,
    detail: `${def.description} ${note} Severity ${Math.round(severity * 100)} %.`,
    location: zone ? { x: zone.x, y: zone.y } : s.center,
  });
  return ev;
}

/** Starts an event now, bypassing the warning period and chance (tests, scenarios). */
export function triggerHazard(ctx: TickContext, settlementId: number, hazard: HazardId, severity: number, days?: number): HazardEvent | null {
  const s = ctx.state.settlements.find((x) => x.id === settlementId);
  if (!s) return null;
  const h = ctx.state.hazards;
  const rng = createRng(h.rngState);
  const [lo, hi] = HAZARD_DEFS[hazard].days;
  const ev = begin(ctx, rng, s, hazard, severity, days ?? Math.round((lo + hi) / 2), surroundings(ctx.state, s));
  h.rngState = rng.getState();
  refreshEffects(ctx.state);
  return ev;
}

function end(state: SimulationState, ev: HazardEvent, tick: number, outcome: string): void {
  const h = state.hazards;
  const diff = DIFFICULTIES[h.difficulty];
  h.active = h.active.filter((e) => e.id !== ev.id);
  h.history.push({ hazard: ev.hazard, settlementId: ev.settlementId, severity: ev.severity, startTick: ev.startTick, endTick: tick, outcome });
  if (h.history.length > 80) h.history.splice(0, h.history.length - 80);
  h.cooldown[`${ev.settlementId}:${ev.hazard}`] = tick + Math.round(HAZARD.COOLDOWN_DAYS * diff.recovery * DAY);
  h.respiteUntil[ev.settlementId] = Math.max(h.respiteUntil[ev.settlementId] ?? 0, tick + Math.round(diff.respiteDays * DAY));
  const s = state.settlements.find((x) => x.id === ev.settlementId);
  chronicle(state, tick, {
    category: 'hazard',
    severity: 'positive',
    title: `${HAZARD_DEFS[ev.hazard].name} ${HAZARD_DEFS[ev.hazard].kind === 'disaster' ? 'has passed' : 'is over'}${s ? ` in ${s.name}` : ''}`,
    detail: outcome,
    location: s?.center ?? null,
  });
}

// ── Emergency measures ───────────────────────────────────────────────────

export type EmergencyResult = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Why a measure cannot be enacted in a settlement now (null = it can). */
export function emergencyBlocked(state: SimulationState, sid: number, id: EmergencyId, tick: number): string | null {
  const h = state.hazards;
  if (h.emergencies.some((o) => o.settlementId === sid && o.id === id)) return 'Already in force.';
  const until = h.emergencyCooldown[`${sid}:${id}`] ?? -1;
  if (until > tick) return `Can be ordered again in ${Math.ceil((until - tick) / DAY)} days.`;
  const def = EMERGENCY_DEFS[id];
  if (def.requires === 'trade' && !(featureUnlocked(state, Feature.Trade) && hasMarket(state, sid))) return 'Needs a market (Markets and merchants).';
  const s = state.settlements.find((x) => x.id === sid);
  if (!s) return 'No such settlement.';
  const coin = featureUnlocked(state, Feature.Taxation);
  if (coin && (def.upkeep.gold ?? 0) > s.treasury) return `Needs ${def.upkeep.gold} gold a day; the treasury holds ${Math.floor(s.treasury)}.`;
  return null;
}

export function enactEmergency(state: SimulationState, sid: number, id: EmergencyId, tick: number): EmergencyResult {
  const blocked = emergencyBlocked(state, sid, id, tick);
  if (blocked) return { ok: false, reason: blocked };
  const def = EMERGENCY_DEFS[id];
  state.hazards.emergencies.push({ id, settlementId: sid, startTick: tick, endTick: tick + def.days * DAY });
  refreshEffects(state);
  const s = state.settlements.find((x) => x.id === sid);
  chronicle(state, tick, {
    category: 'hazard',
    severity: 'info',
    title: `${def.name} ordered${s ? ` in ${s.name}` : ''}`,
    detail: `${def.description} For ${def.days} days. ${def.gains} Cost: ${def.costs}`,
    location: s?.center ?? null,
  });
  return { ok: true };
}

function lapse(state: SimulationState, sid: number, id: EmergencyId, tick: number, why: string): void {
  const h = state.hazards;
  h.emergencies = h.emergencies.filter((o) => !(o.settlementId === sid && o.id === id));
  h.emergencyCooldown[`${sid}:${id}`] = tick + EMERGENCY_DEFS[id].cooldownDays * DAY;
  refreshEffects(state);
  const s = state.settlements.find((x) => x.id === sid);
  chronicle(state, tick, { category: 'hazard', severity: 'info', title: `${EMERGENCY_DEFS[id].name} ended${s ? ` in ${s.name}` : ''}`, detail: why, location: s?.center ?? null });
}

export function revokeEmergency(state: SimulationState, sid: number, id: EmergencyId, tick: number): EmergencyResult {
  if (!state.hazards.emergencies.some((o) => o.settlementId === sid && o.id === id)) return { ok: false, reason: 'Not in force.' };
  lapse(state, sid, id, tick, 'Revoked by the council.');
  return { ok: true };
}

/** Pays a day's upkeep; false if the settlement cannot. */
function payUpkeep(state: SimulationState, s: Settlement, id: EmergencyId): boolean {
  const u = EMERGENCY_DEFS[id].upkeep;
  const pop = state.citizens.filter((c) => c.settlementId === s.id).length;
  const per10 = Math.max(1, Math.ceil(pop / 10));
  const need = { food: (u.foodPer10 ?? 0) * per10, firewood: (u.firewoodPer10 ?? 0) * per10, wood: u.wood ?? 0, stone: u.stone ?? 0 } as const;
  const gold = featureUnlocked(state, Feature.Taxation) ? (u.gold ?? 0) : 0;
  if (s.treasury < gold) return false;
  for (const [g, n] of Object.entries(need) as Array<[keyof typeof need, number]>) if (s.stockpile[g] < n) return false;
  for (const [g, n] of Object.entries(need) as Array<[keyof typeof need, number]>) {
    if (n <= 0) continue;
    consumeGoods(s, g, n); // records the consumption in the ledger
  }
  if (gold > 0) {
    s.treasury = Math.round((s.treasury - gold) * 100) / 100;
    s.book.total.works = Math.round((s.book.total.works + gold) * 100) / 100;
  }
  return true;
}

// ── The daily round ──────────────────────────────────────────────────────

export class HazardSystem implements SimSystem {
  readonly id = 'hazards.daily';

  update(ctx: TickContext): void {
    if (ctx.tick % HAZARD.IDLE_SAMPLE_TICKS === 7) sampleIdle(ctx.state);
    if (ctx.tick % DAY !== HAZARD.TICK_OFFSET) return;
    dailyHazards(ctx);
  }
}

/** Folds the share of idle working people into each settlement's running average. */
function sampleIdle(state: SimulationState): void {
  for (const s of state.settlements) {
    const w = currentWorkforce(state, s.id);
    let total = 0;
    for (const v of Object.values(w)) total += v;
    const working = total - w.personal_needs;
    if (working <= 0) continue;
    const share = w.idle / working;
    const prev = state.hazards.idle[s.id];
    state.hazards.idle[s.id] = prev === undefined ? share : prev + (share - prev) * HAZARD.IDLE_SMOOTHING;
  }
}

export function dailyHazards(ctx: TickContext): void {
  const { state, tick } = ctx;
  const h = state.hazards;
  const diff = DIFFICULTIES[h.difficulty];
  const rng = createRng(h.rngState);

  // Emergency measures: expire, or pay for today.
  for (const o of [...h.emergencies]) {
    const s = state.settlements.find((x) => x.id === o.settlementId);
    if (!s) {
      h.emergencies = h.emergencies.filter((x) => x !== o);
      continue;
    }
    if (tick >= o.endTick) lapse(state, s.id, o.id, tick, `Its ${EMERGENCY_DEFS[o.id].days} days are up.`);
    else if (!payUpkeep(state, s, o.id)) lapse(state, s.id, o.id, tick, 'The settlement could no longer pay for it.');
  }
  // Disaster recovery: crews restore damaged buildings and disasters pass sooner.
  for (const o of h.emergencies) {
    if (o.id !== 'disaster_recovery') continue;
    for (const b of buildingsOf(state, o.settlementId)) {
      if (b.stage === BuildingStage.Operating && b.condition < 100) b.condition = Math.min(100, b.condition + HAZARD.RECOVERY_REPAIR);
    }
    for (const ev of h.active) {
      if (ev.settlementId === o.settlementId && HAZARD_DEFS[ev.hazard].category === 'environmental' && HAZARD_DEFS[ev.hazard].kind === 'disaster') ev.endTick -= DAY / 2;
    }
  }

  // The year's weather, rolled each spring and announced.
  const cal0 = tickToCalendar(tick);
  if (h.weather.year !== cal0.year) {
    h.weather = { year: cal0.year, dry: round2(rng.next() * 0.25), wet: round2(rng.next() * 0.2), cold: round2(rng.next() * 0.15) };
    const marks = [h.weather.dry >= 0.15 ? 'dry' : null, h.weather.wet >= 0.12 ? 'wet' : null, h.weather.cold >= 0.1 ? 'cold' : null].filter((x): x is string => x !== null);
    if (marks.length > 0 && tick > 0) {
      chronicle(state, tick, {
        category: 'hazard',
        severity: 'info',
        title: `The almanac foretells a ${marks.join(' and ')} year`,
        detail: `${marks.includes('dry') ? 'Droughts and fires are likelier this summer. ' : ''}${marks.includes('wet') ? 'Rivers will run high. ' : ''}${marks.includes('cold') ? 'Lay in firewood for a hard winter.' : ''}`.trim(),
        location: null,
      });
    }
  }
  for (const s of state.settlements) {
    const m = s.metrics.latest;
    if (!m) continue;
    const prev = h.productivity[s.id];
    h.productivity[s.id] = prev === undefined ? m.productivity : round2(prev + (m.productivity - prev) * 0.15);
  }

  const surround = new Map<number, Surroundings>();
  const inputs = new Map<number, HazardInputs>();
  for (const s of state.settlements) {
    if (s.status !== 'established') continue;
    const sur = surroundings(state, s);
    surround.set(s.id, sur);
    const i = inputsFor(state, s, tick, sur);
    if (i) inputs.set(s.id, i);
  }

  // Events under way: ongoing harm, then do they end?
  for (const ev of [...h.active]) {
    const s = state.settlements.find((x) => x.id === ev.settlementId);
    if (!s) {
      h.active = h.active.filter((e) => e !== ev);
      continue;
    }
    if (ev.zone && (ev.hazard === 'flood' || ev.hazard === 'wildfire') && !evacuated(state, s.id)) {
      const z = ev.zone;
      for (const c of state.citizens.filter((x) => x.settlementId === s.id && !x.journey)) {
        if (Math.hypot(c.x - z.x, c.y - z.y) <= z.r) hurt(ctx, c, HAZARD.ZONE_DAMAGE * ev.severity);
      }
    }
    const leak = eventEffects(ev.hazard, ev.severity).leak ?? 0;
    if (leak > 0 && s.treasury > 0) {
      const lost = Math.round(s.treasury * leak * 100) / 100;
      s.treasury = Math.round((s.treasury - lost) * 100) / 100;
    }
    const def = HAZARD_DEFS[ev.hazard];
    const i = inputs.get(s.id);
    if (tick >= ev.endTick) {
      end(state, ev, tick, def.kind === 'disaster' ? 'It ran its course.' : 'It faded with time.');
    } else if (def.kind === 'condition' && i && tick - ev.startTick >= HAZARD.MIN_DAYS * DAY) {
      const { level } = assessRisk(state, i, ev.hazard);
      if (level < HAZARD.WARN * HAZARD.RESOLVE_FACTOR) end(state, ev, tick, 'Its causes were dealt with.');
    }
  }

  // Assess risks; warn; perhaps strike.
  const cal = tickToCalendar(tick);
  for (const s of state.settlements) {
    const i0 = inputs.get(s.id);
    const sur = surround.get(s.id);
    if (!i0 || !sur) continue;
    // Re-read the active set (events may have ended above).
    const i: HazardInputs = { ...i0, active: new Set(h.active.filter((e) => e.settlementId === s.id).map((e) => e.hazard)) };
    const risks = (h.risks[s.id] ??= {});
    for (const hazard of HAZARD_IDS) {
      const { level, factors } = assessRisk(state, i, hazard);
      const prev: RiskReading = risks[hazard] ?? { level: 0, factors: [], warnedSince: null, chronicled: false };
      prev.level = level;
      prev.factors = factors;
      if (level >= HAZARD.WARN) prev.warnedSince ??= tick;
      else if (level < HAZARD.WARN * 0.8) {
        prev.warnedSince = null;
        prev.chronicled = false;
      }
      if (level >= HAZARD.CHRONICLE_WARN && !prev.chronicled && !i.active.has(hazard)) {
        prev.chronicled = true;
        const top = factors.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l]) => l.toLowerCase());
        chronicle(state, tick, {
          category: 'hazard',
          severity: 'warning',
          title: `${s.name} is at risk of ${HAZARD_DEFS[hazard].name.toLowerCase()}`,
          detail: `Risk ${Math.round(level * 100)} %: ${top.join(' and ')}. ${HAZARD_DEFS[hazard].advice}`,
          location: s.center,
        });
      }
      risks[hazard] = prev;
    }

    // Strike?
    if (diff.frequency <= 0 || tick < diff.graceDays * DAY) continue;
    if ((h.respiteUntil[s.id] ?? -1) > tick) continue;
    let activeHere = h.active.filter((e) => e.settlementId === s.id).length;
    for (const hazard of HAZARD_IDS) {
      if (activeHere >= diff.maxActive) break;
      const r = risks[hazard];
      const def = HAZARD_DEFS[hazard];
      if (!r || r.warnedSince === null || r.level < HAZARD.WARN) continue;
      if (tick - r.warnedSince < diff.warningDays * DAY) continue;
      if (!def.seasons.includes(cal.seasonIndex)) continue;
      if (h.active.some((e) => e.settlementId === s.id && e.hazard === hazard)) continue;
      if ((h.cooldown[`${s.id}:${hazard}`] ?? -1) > tick) continue;
      const p = HAZARD.BASE_CHANCE * def.chance * diff.frequency * (0.2 + 0.8 * ((r.level - HAZARD.WARN) / (1 - HAZARD.WARN)));
      if (rng.next() >= p) continue;
      const severity = Math.max(0.15, Math.min(1, (0.2 + 0.8 * r.level) * diff.severity * (0.85 + 0.3 * rng.next())));
      const [lo, hi] = def.days;
      const days = Math.max(1, Math.round(rng.int(lo, hi + 1) / diff.recovery));
      begin(ctx, rng, s, hazard, Math.round(severity * 100) / 100, days, sur);
      activeHere++;
    }
  }

  h.rngState = rng.getState();
  refreshEffects(state);
}

// ── Reports ──────────────────────────────────────────────────────────────

export interface HazardRiskView {
  readonly hazard: HazardId;
  readonly name: string;
  readonly category: HazardCategory;
  readonly level: number;
  readonly warning: boolean;
  /** Days of warning left before it could strike (0 = it could strike any day). Null below warning. */
  readonly warningDaysLeft: number | null;
  readonly inSeason: boolean;
  readonly factors: ReadonlyArray<readonly [string, number]>;
  readonly advice: string;
  readonly remedies: ReadonlyArray<{ readonly id: EmergencyId; readonly name: string }>;
}

export interface HazardEventView {
  readonly id: number;
  readonly hazard: HazardId;
  readonly name: string;
  readonly category: HazardCategory;
  readonly kind: 'disaster' | 'condition';
  readonly severity: number;
  readonly daysIn: number;
  readonly daysLeft: number;
  readonly description: string;
  readonly note: string;
  readonly effects: readonly string[];
  readonly remedies: ReadonlyArray<{ readonly id: EmergencyId; readonly name: string; readonly active: boolean }>;
}

export interface EmergencyView {
  readonly id: EmergencyId;
  readonly name: string;
  readonly description: string;
  readonly gains: string;
  readonly costs: string;
  readonly days: number;
  readonly active: boolean;
  readonly daysLeft: number | null;
  /** Why it cannot be ordered now (null = it can). */
  readonly blocked: string | null;
}

export interface HazardReport {
  readonly settlementId: number;
  readonly settlementName: string;
  readonly difficulty: { readonly id: DifficultyId; readonly name: string; readonly description: string };
  readonly difficulties: ReadonlyArray<{ readonly id: DifficultyId; readonly name: string; readonly description: string }>;
  readonly active: readonly HazardEventView[];
  readonly risks: readonly HazardRiskView[];
  readonly emergencies: readonly EmergencyView[];
  readonly effects: readonly string[];
  readonly history: ReadonlyArray<{ readonly name: string; readonly settlement: string; readonly severity: number; readonly day: number; readonly days: number; readonly outcome: string }>;
  readonly realm: { readonly events: number; readonly activeEvents: number; readonly warnings: number };
}

export function buildHazardReport(state: SimulationState, settlementId: number, tick: number): HazardReport {
  const h = state.hazards;
  const s = state.settlements.find((x) => x.id === settlementId);
  const sid = s?.id ?? -1;
  const diff = DIFFICULTIES[h.difficulty];
  const season = tickToCalendar(tick).seasonIndex;
  const orders = h.emergencies.filter((o) => o.settlementId === sid);
  const measures = new Set(orders.map((o) => o.id));
  const risks = h.risks[sid] ?? {};
  const remedyList = (hz: HazardId) => HAZARD_DEFS[hz].remedies.map((id) => ({ id, name: EMERGENCY_DEFS[id].name, active: measures.has(id) }));
  const settlementName = (id: number): string => state.settlements.find((x) => x.id === id)?.name ?? '—';
  let warnings = 0;
  for (const r of Object.values(h.risks)) for (const v of Object.values(r)) if (v && v.level >= HAZARD.WARN) warnings++;
  return {
    settlementId: sid,
    settlementName: s?.name ?? '—',
    difficulty: { id: diff.id, name: diff.name, description: diff.description },
    difficulties: DIFFICULTY_IDS.map((id) => ({ id, name: DIFFICULTIES[id].name, description: DIFFICULTIES[id].description })),
    active: h.active
      .filter((e) => e.settlementId === sid)
      .map((e) => {
        const def = HAZARD_DEFS[e.hazard];
        return {
          id: e.id,
          hazard: e.hazard,
          name: def.name,
          category: def.category,
          kind: def.kind,
          severity: e.severity,
          daysIn: Math.floor((tick - e.startTick) / DAY),
          daysLeft: Math.max(0, Math.ceil((e.endTick - tick) / DAY)),
          description: def.description,
          note: e.note,
          effects: describeEffects(effectsOf(eventEffects(e.hazard, e.severity, measures))),
          remedies: remedyList(e.hazard),
        };
      }),
    risks: HAZARD_IDS.map((hz): HazardRiskView => {
      const r = risks[hz];
      const def = HAZARD_DEFS[hz];
      const level = r?.level ?? 0;
      const warned = r?.warnedSince ?? null;
      return {
        hazard: hz,
        name: def.name,
        category: def.category,
        level,
        warning: level >= HAZARD.WARN,
        warningDaysLeft: warned === null ? null : Math.max(0, Math.ceil((warned + diff.warningDays * DAY - tick) / DAY)),
        inSeason: def.seasons.includes(season),
        factors: r?.factors ?? [],
        advice: def.advice,
        remedies: remedyList(hz).map(({ id, name }) => ({ id, name })),
      };
    }).sort((a, b) => b.level - a.level || HAZARD_IDS.indexOf(a.hazard) - HAZARD_IDS.indexOf(b.hazard)),
    emergencies: EMERGENCY_IDS.map((id): EmergencyView => {
      const def = EMERGENCY_DEFS[id];
      const o = orders.find((x) => x.id === id);
      return {
        id,
        name: def.name,
        description: def.description,
        gains: def.gains,
        costs: def.costs,
        days: def.days,
        active: o !== undefined,
        daysLeft: o ? Math.max(0, Math.ceil((o.endTick - tick) / DAY)) : null,
        blocked: o ? null : emergencyBlocked(state, sid, id, tick),
      };
    }),
    effects: describeEffects(h.effects[sid] ?? NO_HAZARD_EFFECTS),
    history: h.history
      .slice(-15)
      .reverse()
      .map((e) => ({
        name: HAZARD_DEFS[e.hazard].name,
        settlement: settlementName(e.settlementId),
        severity: e.severity,
        day: Math.floor(e.startTick / DAY),
        days: Math.max(1, Math.round((e.endTick - e.startTick) / DAY)),
        outcome: e.outcome,
      })),
    realm: { events: h.totals.events, activeEvents: h.active.length, warnings },
  };
}
