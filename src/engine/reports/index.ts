/**
 * Read-only reports for the management interface: the status bar (with the
 * breakdowns its tooltips explain), resources, and historical progress.
 * Everything here is plain, copy-safe data computed on demand.
 */
import { HAPPINESS_BASE, happinessFactors, moodFor } from '../citizens/needs';
import { dailyFuelNeed, temperatureAt } from '../climate';
import { AGES } from '../config/progress';
import { ageDef, featureUnlocked } from '../progress';
import { Feature } from '../policies';
import { tickToCalendar, type CalendarDate } from '../core/calendar';
import type { SimulationState, WorldAnalysis } from '../core/types';
import { isHouse, reservedGoods, settlementCapacity, waterCapacity } from '../economy';
import { ALL_GOODS, GOOD_NAMES, type Good } from '../resources';
import { dailyFoodNeed, stageOf, type SettlementMetrics } from '../wellbeing/metrics';

export interface GoodStatus {
  readonly good: Good;
  readonly name: string;
  readonly stock: number;
  readonly capacity: number;
  /** Set aside for construction. */
  readonly reserved: number;
  readonly producedYesterday: number;
  readonly consumedYesterday: number;
  readonly spoiledYesterday: number;
  /** Days the stock lasts at its daily use (food, firewood), else null. */
  readonly daysOfSupply: number | null;
  readonly dailyUse: number | null;
}

export interface MoodFactor {
  readonly label: string;
  /** Average contribution to the happiness target across citizens (points). */
  readonly points: number;
}

export interface StatusReport {
  readonly settlementName: string;
  readonly calendar: CalendarDate;
  readonly temperature: number;
  readonly age: { readonly name: string; readonly description: string; readonly next: string | null };
  readonly population: {
    readonly total: number;
    readonly children: number;
    readonly adults: number;
    readonly elders: number;
    readonly households: number;
    readonly inHall: number;
  };
  readonly goods: readonly GoodStatus[];
  /** The settlement's coin: treasury, tax rate and yesterday's movements. */
  readonly gold: {
    readonly treasury: number;
    /** Whether Currency is known (taxes and coin exist at all). */
    readonly coinage: boolean;
    readonly taxRate: number;
    /** Yesterday: taxes raised, trade income (sales abroad + dues − imports) and works (roads, bridges, upkeep). */
    readonly taxes: number | null;
    readonly trade: number | null;
    readonly works: number | null;
  };
  readonly happiness: { readonly average: number; readonly base: number; readonly factors: readonly MoodFactor[] };
  readonly health: {
    readonly average: number;
    readonly sick: number;
    readonly causes: readonly string[];
  };
  readonly stability: {
    readonly value: number | null;
    readonly components: ReadonlyArray<{ readonly label: string; readonly score: number; readonly weight: number }>;
  };
  readonly metrics: SettlementMetrics | null;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

export function buildStatusReport(state: SimulationState, analysis: WorldAnalysis, tick: number, settlementId: number = state.settlements[0]?.id ?? -1): StatusReport {
  const s = state.settlements.find((x) => x.id === settlementId);
  const sid = s?.id ?? -1;
  const people = state.citizens.filter((c) => c.settlementId === sid);
  const pop = people.length;
  const m = s?.metrics.latest ?? null;
  const cap = settlementCapacity(state, sid);
  const reserved = reservedGoods(state, sid);
  const y = s?.ledger.yesterday;
  const foodUse = dailyFoodNeed(state, sid);
  const fuelUse = dailyFuelNeed(state, sid, tick);

  const goods: GoodStatus[] = ALL_GOODS.map((g) => {
    const stock = s?.stockpile[g] ?? 0;
    const use = g === 'food' ? foodUse : g === 'firewood' ? fuelUse : null;
    return {
      good: g,
      name: g === 'wood' ? 'Timber' : GOOD_NAMES[g],
      stock: r1(stock),
      capacity: cap[g],
      reserved: r1(reserved[g]),
      producedYesterday: r1(y?.produced[g] ?? 0),
      consumedYesterday: r1((y?.consumed[g] ?? 0) - (y?.spoiled[g] ?? 0)),
      spoiledYesterday: r1(y?.spoiled[g] ?? 0),
      daysOfSupply: use && use > 0 ? r1(stock / use) : null,
      dailyUse: use === null ? null : r1(use),
    };
  });

  // Happiness: average each named factor across citizens.
  const mood = moodFor(state, sid, analysis, (m?.inHall ?? 0) > 12);
  const sums = new Map<string, number>();
  for (const c of people) {
    const housed = isHouse(state.buildings.find((b) => b.id === c.homeId));
    for (const [label, v] of happinessFactors(c, housed, mood)) sums.set(label, (sums.get(label) ?? 0) + v);
  }
  const factors: MoodFactor[] = [...sums.entries()]
    .map(([label, total]) => ({ label, points: pop === 0 ? 0 : r1(total / pop) }))
    .filter((f) => Math.abs(f.points) >= 0.5)
    .sort((a, b) => a.points - b.points);

  // Health: causes of illness in the settlement now.
  const causes: string[] = [];
  const water = waterCapacity(state, sid, analysis);
  if (water < pop) causes.push(`Water for ${water} of ${pop}`);
  if (m && m.inHall > 12) causes.push(`${m.inHall} crowded into the hall`);
  if ((s?.heating ?? 1) < 0.9) causes.push(`Homes ${Math.round((s?.heating ?? 1) * 100)}% heated`);
  const hungry = people.filter((c) => c.hunger > 60).length;
  if (hungry > 0) causes.push(`${hungry} hungry`);
  const elders = people.filter((c) => stageOf(c) === 'elder').length;
  if (elders > 0) causes.push(`${elders} elders (frailer)`);

  const avg = (f: (c: (typeof people)[number]) => number): number => (pop === 0 ? 0 : people.reduce((n, c) => n + f(c), 0) / pop);
  const age = ageDef(state.progress.age);
  const nextAge = AGES[state.progress.age];
  return {
    settlementName: s?.name ?? 'Unnamed',
    calendar: tickToCalendar(tick),
    temperature: r1(temperatureAt(tick)),
    age: { name: age.name, description: age.focus, next: nextAge?.name ?? null },
    population: {
      total: pop,
      children: m?.children ?? people.filter((c) => stageOf(c) === 'child').length,
      adults: m?.adults ?? people.filter((c) => stageOf(c) === 'adult').length,
      elders,
      households: state.households.filter((h) => h.settlementId === sid).length,
      inHall: people.filter((c) => !isHouse(state.buildings.find((b) => b.id === c.homeId))).length,
    },
    goods,
    gold: {
      treasury: Math.floor(s?.treasury ?? 0),
      coinage: featureUnlocked(state, Feature.Taxation),
      taxRate: Math.round((mood.taxRate ?? 0) * 100) / 100,
      taxes: s?.book.yesterday ? r1(s.book.yesterday.taxes) : null,
      trade: s?.book.yesterday ? r1(s.book.yesterday.exportIncome + s.book.yesterday.tolls - s.book.yesterday.importSpending) : null,
      works: s?.book.yesterday ? r1(s.book.yesterday.works) : null,
    },
    happiness: { average: r1(avg((c) => c.happiness)), base: HAPPINESS_BASE, factors },
    health: { average: r1(avg((c) => c.health)), sick: people.filter((c) => c.sickTicks > 0).length, causes },
    stability: {
      value: m ? m.stability : null,
      components: m
        ? [
            { label: 'Food security', score: m.foodSecurity, weight: 0.25 },
            { label: 'Housing', score: m.housingAvailability, weight: 0.15 },
            { label: 'Public health', score: m.publicHealth, weight: 0.2 },
            { label: 'Happiness', score: m.happiness, weight: 0.2 },
            { label: 'Warmth (firewood)', score: m.warmth, weight: 0.1 },
            { label: 'Water', score: m.waterCoverage, weight: 0.1 },
          ]
        : [],
    },
    metrics: m,
  };
}

