/**
 * Settlements module.
 *
 * Owns settlement records: name, centre, territory, local stockpiles and
 * development tier. Phase 1 only founds a single named settlement; growth,
 * territory and multi-settlement networks arrive later (see ROADMAP.md).
 */
import type { Rng } from '../core/rng';
import type { TilePoint } from '../world/WorldMap';

export interface Settlement {
  readonly id: number;
  readonly name: string;
  readonly center: TilePoint;
  readonly foundedTick: number;
}

const PREFIXES = ['Ash', 'Oak', 'Thorn', 'Wil', 'Har', 'Bram', 'Elm', 'Stan', 'Mar', 'Ald', 'Kings', 'Brook'] as const;
const SUFFIXES = ['ford', 'wick', 'ton', 'by', 'stead', 'ham', 'field', 'mere', 'bury', 'dale', 'holm', 'well'] as const;

export function generateSettlementName(rng: Rng): string {
  return rng.pick(PREFIXES) + rng.pick(SUFFIXES);
}

export function foundSettlement(id: number, center: TilePoint, rng: Rng, tick = 0): Settlement {
  return { id, name: generateSettlementName(rng), center, foundedTick: tick };
}
