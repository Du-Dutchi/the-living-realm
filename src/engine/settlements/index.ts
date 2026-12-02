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
import { emptyStockpile, type Good, type Stockpile } from '../resources';
import type { TilePoint } from '../world/WorldMap';

/** Running totals plus the last completed day, for statistics and forecasts. */
export interface Ledger {
  /** Goods deposited into storage since founding. */
  readonly produced: Stockpile;
  /** Goods taken out of storage (eaten, used) since founding. */
  readonly consumed: Stockpile;
  /** Totals at the start of the current day. */
  dayStart: { produced: Stockpile; consumed: Stockpile };
  /** Net movement during the last complete day, or null before day one ends. */
  yesterday: { produced: Stockpile; consumed: Stockpile } | null;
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
    ledger: {
      produced: emptyStockpile(),
      consumed: emptyStockpile(),
      dayStart: { produced: emptyStockpile(), consumed: emptyStockpile() },
      yesterday: null,
    },
  };
}

/** Puts goods into storage and records them as produced. */
export function depositGoods(settlement: Settlement, good: Good, amount: number): void {
  settlement.stockpile[good] += amount;
  settlement.ledger.produced[good] += amount;
}

/** Takes goods out of storage (if available) and records the consumption. Returns the amount taken. */
export function consumeGoods(settlement: Settlement, good: Good, amount: number): number {
  const taken = Math.max(0, Math.min(amount, settlement.stockpile[good]));
  settlement.stockpile[good] -= taken;
  settlement.ledger.consumed[good] += taken;
  return taken;
}

function diff(a: Stockpile, b: Stockpile): Stockpile {
  return { food: a.food - b.food, wood: a.wood - b.wood, stone: a.stone - b.stone };
}

/** Closes each day's books so the UI can show yesterday's production and consumption. */
export class LedgerSystem implements SimSystem {
  readonly id = 'settlements.ledger';

  update({ tick, state }: TickContext): void {
    if (tick % TIME.TICKS_PER_DAY !== 0) return;
    for (const s of state.settlements) {
      const l = s.ledger;
      l.yesterday = { produced: diff(l.produced, l.dayStart.produced), consumed: diff(l.consumed, l.dayStart.consumed) };
      l.dayStart = { produced: { ...l.produced }, consumed: { ...l.consumed } };
    }
  }
}
