import { START_SITE } from '../config/balance';
import { ResourceType } from '../resources';
import { IntegralImage, UNREACHED, distanceField } from './grid';
import { TERRAIN_INFO, Terrain, isForest } from './terrain';
import type { TilePoint, WorldMap } from './WorldMap';

export type StartSiteConfig = typeof START_SITE;

export interface StartSiteCriteria {
  /** Tiles to the nearest river or lake. */
  freshWaterDistance: number;
  /** Tiles to the nearest stone deposit. */
  stoneDistance: number;
  fertileTiles: number;
  timberTiles: number;
  buildableTiles: number;
  /** 0..1, 1 = perfectly flat around the site. */
  flatness: number;
}

export interface StartSite {
  /** Centre tile of the communal hall footprint. */
  readonly location: TilePoint;
  readonly score: number;
  readonly criteria: StartSiteCriteria;
  /** False if no tile met every hard requirement and the best compromise was used. */
  readonly meetsAllRequirements: boolean;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Chooses the founding site. Every sampled tile whose 3×3 hall footprint is
 * buildable is scored on fresh water, fertile land, timber, stone, flatness,
 * open space and centrality. Sites meeting all hard requirements always beat
 * those that don't. Deterministic: ties resolve to the lowest tile index.
 */
export function findStartSite(world: WorldMap, cfg: StartSiteConfig = START_SITE): StartSite {
  const { width, height } = world;
  const terrainOf = (i: number): Terrain => world.terrain[i] as Terrain;

  const distFresh = distanceField(width, height, (i) => TERRAIN_INFO[terrainOf(i)].isFreshWater);
  const distStone = distanceField(width, height, (i) => world.resource[i] === ResourceType.Stone);
  const fertile = new IntegralImage(width, height, (i) => (terrainOf(i) === Terrain.FertileSoil ? 1 : 0));
  const timber = new IntegralImage(width, height, (i) => (isForest(terrainOf(i)) ? 1 : 0));
  const buildable = new IntegralImage(width, height, (i) =>
    (world.buildSuitability[i] as number) >= cfg.MIN_HALL_SUITABILITY ? 1 : 0,
  );
  const suitability = new IntegralImage(width, height, (i) => world.buildSuitability[i] as number);

  const flatRadius = 4;
  const flatArea = (flatRadius * 2 + 1) ** 2;
  const spaceArea = (cfg.SPACE_RADIUS * 2 + 1) ** 2;
  const margin = Math.min(cfg.EDGE_MARGIN, Math.floor(Math.min(width, height) / 4));
  const cx = width / 2;
  const cy = height / 2;
  const maxCentreDist = Math.hypot(cx, cy);
  const w = cfg.WEIGHTS;

  let best: StartSite | null = null;
  let bestQualified = false;

  for (let y = margin; y < height - margin; y += cfg.SAMPLE_STEP) {
    for (let x = margin; x < width - margin; x += cfg.SAMPLE_STEP) {
      if (!footprintBuildable(world, x, y, cfg.MIN_HALL_SUITABILITY)) continue;
      const i = y * width + x;
      const water = distFresh[i] as number;
      if (water < cfg.FRESH_WATER_MIN_DISTANCE) continue; // flood risk / no room

      const criteria: StartSiteCriteria = {
        freshWaterDistance: water === UNREACHED ? Infinity : water,
        stoneDistance: (distStone[i] as number) === UNREACHED ? Infinity : (distStone[i] as number),
        fertileTiles: fertile.sumAround(x, y, cfg.FERTILE_RADIUS),
        timberTiles: timber.sumAround(x, y, cfg.TIMBER_RADIUS),
        buildableTiles: buildable.sumAround(x, y, cfg.SPACE_RADIUS),
        // Average suitability already folds in slope; use it as a flatness proxy.
        flatness: suitability.sumAround(x, y, flatRadius) / (flatArea * 100),
      };

      const qualified =
        criteria.freshWaterDistance <= cfg.FRESH_WATER_MAX_DISTANCE &&
        criteria.stoneDistance <= cfg.STONE_MAX_DISTANCE &&
        criteria.fertileTiles >= cfg.FERTILE_MIN_TILES &&
        criteria.timberTiles >= cfg.TIMBER_MIN_TILES &&
        criteria.buildableTiles >= cfg.SPACE_MIN_TILES;

      const score =
        w.water * clamp01(1 - (criteria.freshWaterDistance - cfg.FRESH_WATER_MIN_DISTANCE) / cfg.FRESH_WATER_MAX_DISTANCE) +
        w.fertile * clamp01(criteria.fertileTiles / cfg.FERTILE_GOOD_TILES) +
        w.timber * clamp01(criteria.timberTiles / cfg.TIMBER_GOOD_TILES) +
        w.stone * clamp01(1 - criteria.stoneDistance / cfg.STONE_MAX_DISTANCE) +
        w.flatness * clamp01(criteria.flatness) +
        w.space * clamp01(criteria.buildableTiles / spaceArea) +
        w.centrality * clamp01(1 - Math.hypot(x - cx, y - cy) / maxCentreDist);

      const better = best === null || (qualified && !bestQualified) || (qualified === bestQualified && score > best.score);
      if (better) {
        best = { location: { x, y }, score, criteria, meetsAllRequirements: qualified };
        bestQualified = qualified;
      }
    }
  }

  if (best) return best;
  return fallbackSite(world);
}

function footprintBuildable(world: WorldMap, cx: number, cy: number, minSuitability: number): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) return false;
      if ((world.buildSuitability[y * world.width + x] as number) < minSuitability) return false;
    }
  }
  return true;
}

/** Last resort for degenerate maps: the most suitable tile anywhere. */
function fallbackSite(world: WorldMap): StartSite {
  let bestIndex = -1;
  let bestValue = 0;
  for (let i = 0; i < world.buildSuitability.length; i++) {
    const v = world.buildSuitability[i] as number;
    if (v > bestValue) {
      bestValue = v;
      bestIndex = i;
    }
  }
  if (bestIndex < 0) throw new Error(`World seed ${world.seed} has no buildable land`);
  const x = bestIndex % world.width;
  return {
    location: { x, y: (bestIndex - x) / world.width },
    score: 0,
    criteria: {
      freshWaterDistance: Infinity,
      stoneDistance: Infinity,
      fertileTiles: 0,
      timberTiles: 0,
      buildableTiles: 0,
      flatness: 0,
    },
    meetsAllRequirements: false,
  };
}
