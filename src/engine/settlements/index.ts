/**
 * Settlements module.
 *
 * Owns settlement records: name, centre, storage and the communal stockpile.
 * Growth, territory and multi-settlement networks arrive later (ROADMAP.md).
 */
import { SETTLERS } from '../config/balance';
import type { Rng } from '../core/rng';
import type { Stockpile } from '../resources';
import type { TilePoint } from '../world/WorldMap';

export interface Settlement {
  readonly id: number;
  readonly name: string;
  readonly center: TilePoint;
  readonly foundedTick: number;
  /** Building whose access tile is the drop-off point for goods (the communal hall). */
  storageBuildingId: number | null;
  /** Goods held in communal storage. */
  readonly stockpile: Stockpile;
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
  };
}
