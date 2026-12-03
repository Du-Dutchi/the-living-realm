/**
 * Settlements module.
 *
 * Owns settlement records: name, centre, storage, the communal stockpile and
 * a production/consumption ledger. Each settlement also keeps its own daily
 * metrics and its own policy weights (realm policies plus local overrides).
 * A settlement founded by an expansion exists from the moment the expedition
 * sets out (status 'expedition', its stockpile being the carried supplies)
 * and becomes 'established' when its communal hall is raised.
 *
 * Each settlement also holds its own coin (treasury), its carts, and a trade
 * book of imports, exports and coin earned and spent. Nothing is shared
 * between settlements: goods and coin move only on a merchant's cart.
 */
import { SETTLERS, TIME, TRADE } from '../config/balance';
import type { Rng } from '../core/rng';
import type { SimSystem, TickContext } from '../core/types';
import { ALL_GOODS, emptyStockpile, type Good, type Stockpile } from '../resources';
import type { TilePoint } from '../world/WorldMap';
import type { PolicyId, PolicyState } from '../policies';
import type { MetricsState } from '../wellbeing/metrics';

/** 'expedition': settlers on the road with the stores; 'established': a hall stands. */
export type SettlementStatus = 'expedition' | 'established';

/** Running totals plus the last completed day, for statistics and forecasts. */
export interface Ledger {
  /** Goods deposited into storage since founding. */
  readonly produced: Stockpile;
  /** Goods taken out of storage (eaten, used, burnt, spoiled) since founding. */
  readonly consumed: Stockpile;
  /** The part of `consumed` lost to spoilage. */
  readonly spoiled: Stockpile;
  /** Totals at the start of the current day. */
  dayStart: { produced: Stockpile; consumed: Stockpile; spoiled: Stockpile };
  /** Net movement during the last complete day, or null before day one ends. */
  yesterday: { produced: Stockpile; consumed: Stockpile; spoiled: Stockpile } | null;
}

/** Coin and goods that crossed the settlement's market (running totals). */
export interface TradeTotals {
  /** Units bought from other settlements and delivered here. */
  readonly imports: Stockpile;
  /** Units sold to other settlements (carted away). */
  readonly exports: Stockpile;
  /** Coin earned by this settlement's merchants abroad. */
  exportIncome: number;
  /** Coin paid for imports. */
  importSpending: number;
  /** Market dues kept from sales here. */
  tolls: number;
  /** Taxes raised. */
  taxes: number;
  /** Coin spent on roads, bridges and the market's upkeep. */
  works: number;
}

export interface TradeBook {
  readonly total: TradeTotals;
  dayStart: TradeTotals;
  /** The last complete day, or null before day one ends. */
  yesterday: TradeTotals | null;
}

export function emptyTradeTotals(): TradeTotals {
  return { imports: emptyStockpile(), exports: emptyStockpile(), exportIncome: 0, importSpending: 0, tolls: 0, taxes: 0, works: 0 };
}

function copyTotals(t: TradeTotals): TradeTotals {
  return { ...t, imports: { ...t.imports }, exports: { ...t.exports } };
}

function diffTotals(a: TradeTotals, b: TradeTotals): TradeTotals {
  return {
    imports: diff(a.imports, b.imports),
    exports: diff(a.exports, b.exports),
    exportIncome: a.exportIncome - b.exportIncome,
    importSpending: a.importSpending - b.importSpending,
    tolls: a.tolls - b.tolls,
    taxes: a.taxes - b.taxes,
    works: a.works - b.works,
  };
}

export interface Settlement {
  readonly id: number;
  readonly name: string;
  readonly center: TilePoint;
  foundedTick: number;
  /** Building whose access tile is the drop-off point for goods (the communal hall). */
  storageBuildingId: number | null;
  /** Goods held in communal storage. */
  readonly stockpile: Stockpile;
  /** When the last newcomer arrived (null: none yet). */
  lastArrivalTick: number | null;
  /** 0..1: how much of yesterday's firewood need was met (warmth at home scales with it). */
  heating: number;
  readonly ledger: Ledger;
  status: SettlementStatus;
  /** Daily metrics, history and counters for this settlement. */
  readonly metrics: MetricsState;
  /** Policy values in force here (realm values with local overrides applied) and their eased weights. */
  readonly policy: PolicyState;
  /** Local overrides of realm policies; absent means inherited. */
  readonly policyOverrides: Partial<Record<PolicyId, number>>;
  /** Coin in the settlement's chest. */
  treasury: number;
  /** Carts owned (some may be on the road). */
  carts: number;
  /** Round trips made since the last cart wore out. */
  cartTrips: number;
  readonly book: TradeBook;
  /** Tick each good was last imported (re-exporting it is barred for a while). */
  readonly lastImportTick: Record<Good, number>;
}

/** Per-settlement state created by the caller (avoids an import cycle with metrics and policies). */
export interface LocalState {
  readonly metrics: MetricsState;
  readonly policy: PolicyState;
}

export interface FoundingOptions {
  readonly name?: string;
  readonly status?: SettlementStatus;
  /** Starting stores (default: the founders' starting stockpile). */
  readonly stockpile?: Stockpile;
  /** Starting coin (default: the founders' chest). */
  readonly treasury?: number;
}

const PREFIXES = ['Ash', 'Oak', 'Thorn', 'Wil', 'Har', 'Bram', 'Elm', 'Stan', 'Mar', 'Ald', 'Kings', 'Brook'] as const;
const SUFFIXES = ['ford', 'wick', 'ton', 'by', 'stead', 'ham', 'field', 'mere', 'bury', 'dale', 'holm', 'well'] as const;

export function generateSettlementName(rng: Rng, taken: ReadonlySet<string> = new Set()): string {
  for (let k = 0; k < 40; k++) {
    const name = rng.pick(PREFIXES) + rng.pick(SUFFIXES);
    if (!taken.has(name)) return name;
  }
  return `New ${rng.pick(PREFIXES)}${rng.pick(SUFFIXES)}`;
}

export function foundSettlement(id: number, center: TilePoint, rng: Rng, tick: number, local: LocalState, options: FoundingOptions = {}): Settlement {
  return {
    id,
    name: options.name ?? generateSettlementName(rng),
    center,
    foundedTick: tick,
    storageBuildingId: null,
    stockpile: options.stockpile ? { ...options.stockpile } : { ...SETTLERS.STARTING_STOCKPILE },
    lastArrivalTick: null,
    heating: 1,
    ledger: {
      produced: emptyStockpile(),
      consumed: emptyStockpile(),
      spoiled: emptyStockpile(),
      dayStart: { produced: emptyStockpile(), consumed: emptyStockpile(), spoiled: emptyStockpile() },
      yesterday: null,
    },
    status: options.status ?? 'established',
    metrics: local.metrics,
    policy: local.policy,
    policyOverrides: {},
    treasury: options.treasury ?? TRADE.STARTING_GOLD,
    carts: 0,
    cartTrips: 0,
    book: { total: emptyTradeTotals(), dayStart: emptyTradeTotals(), yesterday: null },
    lastImportTick: { food: NEVER, wood: NEVER, stone: NEVER, tools: NEVER, firewood: NEVER },
  };
}

/** "Long ago" for last-import ticks. */
export const NEVER = -1_000_000;

/** Established settlements (those with a hall), in founding order. */
export function establishedSettlements<T extends { readonly settlements: readonly Settlement[] }>(state: T): Settlement[] {
  return state.settlements.filter((s) => s.status === 'established');
}

export function settlementById(state: { readonly settlements: readonly Settlement[] }, id: number): Settlement | undefined {
  return state.settlements.find((s) => s.id === id);
}

/**
 * Puts goods into storage and records them as produced. With a `capacity`,
 * anything beyond it is lost (spoils or is left lying). Returns what was stored.
 */
export function depositGoods(settlement: Settlement, good: Good, amount: number, capacity = Infinity): number {
  const stored = Math.max(0, Math.min(amount, capacity - settlement.stockpile[good]));
  settlement.stockpile[good] += stored;
  settlement.ledger.produced[good] += stored;
  return stored;
}

/** Moves goods out of storage without counting them as consumed (e.g. a hauler loading up). */
export function takeGoods(settlement: Settlement, good: Good, amount: number): number {
  const taken = Math.max(0, Math.min(amount, settlement.stockpile[good]));
  settlement.stockpile[good] -= taken;
  return taken;
}

/** Puts goods back that left storage without being used (an interrupted haul). */
export function returnGoods(settlement: Settlement, good: Good, amount: number): void {
  settlement.stockpile[good] += Math.max(0, amount);
}

/** Records goods used up outside storage (materials built into a building). */
export function recordUse(settlement: Settlement, good: Good, amount: number): void {
  settlement.ledger.consumed[good] += Math.max(0, amount);
}

/** Takes goods out of storage (if available) and records the consumption. Returns the amount taken. */
export function consumeGoods(settlement: Settlement, good: Good, amount: number): number {
  const taken = Math.max(0, Math.min(amount, settlement.stockpile[good]));
  settlement.stockpile[good] -= taken;
  settlement.ledger.consumed[good] += taken;
  return taken;
}

function diff(a: Stockpile, b: Stockpile): Stockpile {
  const d = emptyStockpile();
  for (const g of ALL_GOODS) d[g] = a[g] - b[g];
  return d;
}

/** Closes each day's books so the UI can show yesterday's production and consumption. */
export class LedgerSystem implements SimSystem {
  readonly id = 'settlements.ledger';

  update({ tick, state }: TickContext): void {
    if (tick % TIME.TICKS_PER_DAY !== 0) return;
    for (const s of state.settlements) {
      const l = s.ledger;
      l.yesterday = {
        produced: diff(l.produced, l.dayStart.produced),
        consumed: diff(l.consumed, l.dayStart.consumed),
        spoiled: diff(l.spoiled, l.dayStart.spoiled),
      };
      l.dayStart = { produced: { ...l.produced }, consumed: { ...l.consumed }, spoiled: { ...l.spoiled } };
      s.book.yesterday = diffTotals(s.book.total, s.book.dayStart);
      s.book.dayStart = copyTotals(s.book.total);
    }
  }
}
