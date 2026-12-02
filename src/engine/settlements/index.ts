/**
 * Settlements module.
 *
 * Owns settlement records: name, centre, storage, the communal stockpile and
 * a production/consumption ledger. Growth, territory and multi-settlement
 * networks arrive later (ROADMAP.md).
 */
import { SETTLERS, TIME } from '../config/balance';
import type { Rng } from '../core/rng';
import type { SimSystem, TickContext } from '../core/types';
import { ALL_GOODS, emptyStockpile, type Good, type Stockpile } from '../resources';
import type { TilePoint } from '../world/WorldMap';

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

export interface Settlement {
  readonly id: number;
  readonly name: string;
  readonly center: TilePoint;
  readonly foundedTick: number;
  /** Building whose access tile is the drop-off point for goods (the communal hall). */
  storageBuildingId: number | null;
  /** Goods held in communal storage. */
  readonly stockpile: Stockpile;
  /** When the last newcomer arrived (null: none yet). */
  lastArrivalTick: number | null;
  /** 0..1: how much of yesterday's firewood need was met (warmth at home scales with it). */
  heating: number;
  readonly ledger: Ledger;
}

const PREFIXES = ['Ash', 'Oak', 'Thorn', 'Wil', 'Har', 'Bram', 'Elm', 'Stan', 'Mar', 'Ald', 'Kings', 'Brook'] as const;
const SUFFIXES = ['ford', 'wick', 'ton', 'by', 'stead', 'ham', 'field', 'mere', 'bury', 'dale', 'holm', 'well'] as const;

export function generateSettlementName(rng: Rng): string {
  return rng.pick(PREFIXES) + rng.pick(SUFFIXES);
}

export function foundSettlement(id: number, center: TilePoint, rng: Rng, tick = 0): Settlement {
  return {
    id,
    name: generateSettlementName(rng),
    center,
    foundedTick: tick,
    storageBuildingId: null,
    stockpile: { ...SETTLERS.STARTING_STOCKPILE },
    lastArrivalTick: null,
    heating: 1,
    ledger: {
      produced: emptyStockpile(),
      consumed: emptyStockpile(),
      spoiled: emptyStockpile(),
      dayStart: { produced: emptyStockpile(), consumed: emptyStockpile(), spoiled: emptyStockpile() },
      yesterday: null,
    },
  };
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
    }
  }
}
