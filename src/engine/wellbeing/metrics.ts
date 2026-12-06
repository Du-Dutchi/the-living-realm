/**
 * Settlement metrics: a daily reading of how the settlement is doing.
 *
 *   food security        stores (days) against METRICS.FOOD_SECURE_DAYS, tempered by yesterday's net food
 *   housing availability beds (houses + hall) against population; crowding in the hall
 *   public health        average health, the share of people sick, water coverage
 *   happiness            average happiness
 *   employment           share of working-age time spent on productive work rather than idling
 *   productivity         goods produced per working-age citizen per day (weighted)
 *   population growth    births, deaths, arrivals and departures; 10-day growth rate
 *   stability            weighted blend of food, housing, health, happiness, warmth and water
 *
 * Stability gates growth (births and newcomers) and drives emigration, so a
 * settlement can only grow while its living conditions hold up.
 */
import { BUILDING_DEFS, isOperational } from '../buildings';
import type { Citizen, DeathCause } from '../citizens/types';
import { METRICS, NEEDS, POPULATION, TIME } from '../config/balance';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { ALL_GOODS } from '../resources';

export interface SettlementMetrics {
  readonly day: number;
  readonly population: number;
  readonly children: number;
  readonly adults: number;
  readonly elders: number;
  readonly households: number;
  /** 0..1 */
  readonly foodSecurity: number;
  readonly foodDays: number;
  /** Beds (houses + hall) per citizen, capped at 1. */
  readonly housingAvailability: number;
  readonly houseBeds: number;
  readonly inHall: number;
  /** 0..1 */
  readonly publicHealth: number;
  readonly sick: number;
  readonly waterCoverage: number;
  /** 0..1 */
  readonly happiness: number;
  /** 0..1: productive share of working-age time not spent on personal needs. */
  readonly employment: number;
  /** Weighted goods per working-age citizen per day. */
  readonly productivity: number;
  /** Yesterday. */
  readonly births: number;
  readonly deaths: number;
  readonly arrivals: number;
  readonly departures: number;
  /** % per day over the last 10 days. */
  readonly growthRate: number;
  /** 0..1: how well homes were heated. */
  readonly warmth: number;
  /** 0..100 */
  readonly stability: number;
}

/** Compact history sample for charts. */
export interface MetricsSample {
  readonly day: number;
  readonly population: number;
  readonly stability: number;
  readonly food: number;
  readonly firewood: number;
  /** Food brought into store / eaten (excluding spoilage) that day. */
  readonly foodProduced: number;
  readonly foodEaten: number;
}

export interface MetricsCounters {
  births: number;
  deaths: number;
  arrivals: number;
  departures: number;
  /** Working-age citizen-ticks spent working / idle (personal needs excluded). */
  workTicks: number;
  idleTicks: number;
}

export interface MetricsState {
  latest: SettlementMetrics | null;
  readonly history: MetricsSample[];
  today: MetricsCounters;
  readonly totals: { births: number; deaths: number; arrivals: number; departures: number; deathsByCause: Record<DeathCause, number> };
}

function emptyCounters(): MetricsCounters {
  return { births: 0, deaths: 0, arrivals: 0, departures: 0, workTicks: 0, idleTicks: 0 };
}

export function createMetricsState(): MetricsState {
  return {
    latest: null,
    history: [],
    today: emptyCounters(),
    totals: {
      births: 0,
      deaths: 0,
      arrivals: 0,
      departures: 0,
      deathsByCause: { starvation: 0, dehydration: 0, cold: 0, illness: 0, exhaustion: 0, 'old age': 0, disaster: 0, 'red ones': 0, 'red bugs': 0 },
    },
  };
}

export function recordBirth(m: MetricsState): void {
  m.today.births++;
  m.totals.births++;
}
export function recordDeath(m: MetricsState, cause: DeathCause): void {
  m.today.deaths++;
  m.totals.deaths++;
  m.totals.deathsByCause[cause] = (m.totals.deathsByCause[cause] ?? 0) + 1;
}
export function recordArrival(m: MetricsState, n = 1): void {
  m.today.arrivals += n;
  m.totals.arrivals += n;
}
export function recordDeparture(m: MetricsState, n = 1): void {
  m.today.departures += n;
  m.totals.departures += n;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export function stageOf(c: Pick<Citizen, 'age'>): 'child' | 'adult' | 'elder' {
  return c.age < POPULATION.ADULT_AGE ? 'child' : c.age >= POPULATION.ELDER_AGE ? 'elder' : 'adult';
}

/** Units of food an adult eats per day at the base hunger rate (hunger/day ÷ satiation per unit). */
export const FOOD_PER_CITIZEN_DAY = (NEEDS.HUNGER_PER_TICK * TIME.TICKS_PER_DAY) / NEEDS.FOOD_SATIATION;

/** Food the settlement eats per day (children eat less). */
export function dailyFoodNeed(state: SimulationState, settlementId: number): number {
  let need = 0;
  for (const c of state.citizens) {
    if (c.settlementId !== settlementId) continue;
    need += stageOf(c) === 'child' ? POPULATION.CHILD_NEED_RATE : 1;
  }
  return need * FOOD_PER_CITIZEN_DAY;
}

export interface MetricInputs {
  readonly waterCapacity: number;
}

/** Computes today's metrics from state plus the counters accumulated since yesterday. */
export function computeMetrics(state: SimulationState, settlementId: number, inputs: MetricInputs, day: number): SettlementMetrics {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const people = state.citizens.filter((c) => c.settlementId === settlementId);
  const pop = people.length;
  const stages = { child: 0, adult: 0, elder: 0 };
  for (const c of people) stages[stageOf(c)]++;
  const avg = (f: (c: Citizen) => number): number => (pop === 0 ? 0 : people.reduce((n, c) => n + f(c), 0) / pop);

  // Food.
  const foodNeed = dailyFoodNeed(state, settlementId);
  const stock = settlement?.stockpile.food ?? 0;
  const foodDays = foodNeed > 0 ? stock / foodNeed : Infinity;
  const y = settlement?.ledger.yesterday;
  const netFood = y ? y.produced.food - y.consumed.food : 0;
  const trend = foodNeed > 0 ? clamp01(0.5 + netFood / (2 * foodNeed)) : 1;
  const foodSecurity = pop === 0 ? 1 : clamp01(0.75 * Math.min(1, foodDays / METRICS.FOOD_SECURE_DAYS) + 0.25 * trend);

  // Housing.
  let houseBeds = 0;
  let hallBeds = 0;
  for (const b of state.buildings) {
    if (b.settlementId !== settlementId || !isOperational(b)) continue;
    const beds = BUILDING_DEFS[b.type].housing;
    if (b.type === 'communal_hall') hallBeds += beds;
    else houseBeds += beds;
  }
  const inHall = people.filter((c) => {
    const home = state.buildings.find((b) => b.id === c.homeId);
    return !home || home.type === 'communal_hall';
  }).length;
  const housingAvailability = pop === 0 ? 1 : clamp01((houseBeds + Math.min(hallBeds, inHall) * 0.7) / pop);

  // Health.
  const sick = people.filter((c) => c.sickTicks > 0).length;
  const waterCoverage = pop === 0 ? 1 : clamp01(inputs.waterCapacity / pop);
  const publicHealth = pop === 0 ? 1 : clamp01((avg((c) => c.health) / 100) * (1 - 0.5 * (sick / pop)) * (0.7 + 0.3 * waterCoverage));

  const happiness = avg((c) => c.happiness) / 100;
  const own = metricsOf(state, settlementId);
  const t = own.today;
  const employment = t.workTicks + t.idleTicks > 0 ? t.workTicks / (t.workTicks + t.idleTicks) : 0;
  const working = stages.adult + stages.elder;
  let produced = 0;
  if (y) for (const g of ALL_GOODS) produced += Math.max(0, y.produced[g]) * METRICS.PRODUCTIVITY_WEIGHTS[g];
  const productivity = working > 0 ? produced / working : 0;
  const warmth = settlement?.heating ?? 1;

  const w = METRICS.STABILITY_WEIGHTS;
  const stability =
    100 *
    (w.food * foodSecurity +
      w.housing * housingAvailability +
      w.health * publicHealth +
      w.happiness * happiness +
      w.warmth * warmth +
      w.water * waterCoverage);

  // 10-day growth rate from history.
  const past = own.history.length >= 10 ? own.history[own.history.length - 10] : own.history[0];
  const growthRate = past && past.population > 0 ? ((pop - past.population) / past.population / Math.max(1, day - past.day)) * 100 : 0;

  const households = state.households.filter((h) => h.settlementId === settlementId).length;
  return {
    day,
    population: pop,
    children: stages.child,
    adults: stages.adult,
    elders: stages.elder,
    households,
    foodSecurity: round3(foodSecurity),
    foodDays: Number.isFinite(foodDays) ? Math.round(foodDays * 10) / 10 : 99,
    housingAvailability: round3(housingAvailability),
    houseBeds,
    inHall,
    publicHealth: round3(publicHealth),
    sick,
    waterCoverage: round3(waterCoverage),
    happiness: round3(happiness),
    employment: round3(employment),
    productivity: Math.round(productivity * 10) / 10,
    births: t.births,
    deaths: t.deaths,
    arrivals: t.arrivals,
    departures: t.departures,
    growthRate: Math.round(growthRate * 100) / 100,
    warmth: round3(warmth),
    stability: Math.round(stability * 10) / 10,
  };
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Activities that count as productive work for employment. */
const WORK_ACTIVITIES: ReadonlySet<string> = new Set([
  'gathering_food',
  'chopping_wood',
  'gathering_stone',
  'collecting_firewood',
  'carrying',
  'depositing',
  'constructing',
  'farming',
  'crafting',
  'exploring',
]);

/**
 * Accumulates employment every tick (working-age citizens working vs idle;
 * time on personal needs isn't counted either way) and computes the metrics
 * once a day, keeping a history for charts.
 */
export class MetricsSystem implements SimSystem {
  readonly id = 'wellbeing.metrics';

  constructor(private readonly waterCapacity: (state: SimulationState, settlementId: number) => number) {}

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    for (const c of state.citizens) {
      if (stageOf(c) === 'child') continue;
      const m = metricsOf(state, c.settlementId);
      const kind = c.action.kind;
      if (kind === 'idle' || c.action.phase === 'done') m.today.idleTicks++;
      else if (WORK_ACTIVITIES.has(c.activity) || kind === 'work' || kind === 'haul' || kind === 'build' || kind === 'operate') m.today.workTicks++;
    }
    if (tick % TIME.TICKS_PER_DAY !== 0 || tick === 0) return;
    const day = Math.floor(tick / TIME.TICKS_PER_DAY);
    for (const settlement of state.settlements) {
      const m = settlement.metrics;
      if (settlement.status !== 'established') {
        m.today = emptyCounters();
        continue;
      }
      const metrics = computeMetrics(state, settlement.id, { waterCapacity: this.waterCapacity(state, settlement.id) }, day);
      m.latest = metrics;
      m.history.push({
        day,
        population: metrics.population,
        stability: metrics.stability,
        food: Math.round(settlement.stockpile.food),
        firewood: Math.round(settlement.stockpile.firewood),
        foodProduced: Math.round(settlement.ledger.yesterday?.produced.food ?? 0),
        foodEaten: Math.round((settlement.ledger.yesterday?.consumed.food ?? 0) - (settlement.ledger.yesterday?.spoiled.food ?? 0)),
      });
      if (m.history.length > METRICS.HISTORY_DAYS) m.history.splice(0, m.history.length - METRICS.HISTORY_DAYS);
      m.today = emptyCounters();
    }
  }
}

/** A settlement's metrics (a detached empty record for an unknown id). */
export function metricsOf(state: Pick<SimulationState, 'settlements'>, settlementId: number): MetricsState {
  return state.settlements.find((s) => s.id === settlementId)?.metrics ?? DETACHED;
}
const DETACHED = createMetricsState();

/** Stability before the first daily reading: assume a calm founding. */
export function currentStability(state: Pick<SimulationState, 'settlements'>, settlementId: number): number {
  return metricsOf(state, settlementId).latest?.stability ?? 70;
}
