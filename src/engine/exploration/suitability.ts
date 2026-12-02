/**
 * Settlement suitability: how good a place each tile would be to found a
 * settlement, scored 0–100 from
 *   ground  — the tile's own build suitability (flat, dry, clear);
 *   fertile — fertile soil within SUITABILITY.FERTILE_RADIUS;
 *   water   — fresh water within SUITABILITY.WATER_RADIUS;
 *   timber  — woodland within SUITABILITY.TIMBER_RADIUS;
 *   stone   — stone deposits within SUITABILITY.STONE_RADIUS.
 *
 * With a mask (the explored map) only known tiles are counted and unknown
 * tiles score UNKNOWN, so the overlay never reveals what nobody has seen.
 * Each call is O(map) with summed-area tables, so it is computed on demand
 * (when the overlay is shown and exploration changed), never per frame.
 */
import { SUITABILITY } from '../config/balance';
import { ResourceType } from '../resources';
import { IntegralImage } from '../world/grid';
import { TERRAIN_INFO, Terrain, isForest } from '../world/terrain';
import type { WorldMap } from '../world/WorldMap';

export const UNKNOWN = 255;

export interface SuitabilityBreakdown {
  readonly score: number;
  readonly ground: number;
  readonly fertile: number;
  readonly water: number;
  readonly timber: number;
  readonly stone: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Summed-area tables of the indicators, counting only tiles in `mask` (or all). */
export class SuitabilityModel {
  private readonly fertile: IntegralImage;
  private readonly timber: IntegralImage;
  private readonly water: IntegralImage;
  private readonly stone: IntegralImage;

  constructor(
    private readonly world: WorldMap,
    private readonly mask: Uint8Array | null,
  ) {
    const { width, height, terrain, resource } = world;
    const known = (i: number): boolean => !mask || mask[i] === 1;
    this.fertile = new IntegralImage(width, height, (i) => (known(i) && terrain[i] === Terrain.FertileSoil ? 1 : 0));
    this.timber = new IntegralImage(width, height, (i) => (known(i) && isForest(terrain[i] as Terrain) ? 1 : 0));
    this.water = new IntegralImage(width, height, (i) => (known(i) && TERRAIN_INFO[terrain[i] as Terrain].isFreshWater ? 1 : 0));
    this.stone = new IntegralImage(width, height, (i) => (known(i) && resource[i] === ResourceType.Stone ? 1 : 0));
  }

  /** Breakdown for one tile (null if unknown or unbuildable). */
  explain(x: number, y: number): SuitabilityBreakdown | null {
    const { world, mask } = this;
    const i = y * world.width + x;
    if (mask && mask[i] !== 1) return null;
    const ground = (world.buildSuitability[i] as number) / 100;
    if (ground <= 0) return { score: 0, ground: 0, fertile: 0, water: 0, timber: 0, stone: 0 };
    const S = SUITABILITY;
    const fertile = clamp01(this.fertile.sumAround(x, y, S.FERTILE_RADIUS) / S.FERTILE_GOOD);
    const water = this.water.sumAround(x, y, S.WATER_RADIUS) > 0 ? 1 : this.water.sumAround(x, y, S.WATER_RADIUS * 2) > 0 ? 0.4 : 0;
    const timber = clamp01(this.timber.sumAround(x, y, S.TIMBER_RADIUS) / S.TIMBER_GOOD);
    const stone = clamp01(this.stone.sumAround(x, y, S.STONE_RADIUS) / S.STONE_GOOD);
    const w = S.WEIGHTS;
    const score = Math.round(100 * (w.ground * ground + w.fertile * fertile + w.water * water + w.timber * timber + w.stone * stone));
    return { score, ground, fertile, water, timber, stone };
  }

  /** Scores for every tile: 0–100, or UNKNOWN where the mask hides it. */
  scores(): Uint8Array {
    const { width, height } = this.world;
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const b = this.explain(x, y);
        out[y * width + x] = b ? b.score : UNKNOWN;
      }
    }
    return out;
  }
}
