import { RESOURCE_GEN, WORLD } from '../config/balance';
import { createValueNoise2D, fbm, type Noise2D } from '../core/noise';
import { RESOURCE_INFO, ResourceType } from '../resources';
import { distanceField, quantile } from './grid';
import { computeDrainage, computeFlowAccumulation, detectLakes } from './hydrology';
import { TERRAIN_INFO, Terrain, isForest } from './terrain';
import type { WorldMap } from './WorldMap';

export type WorldGenConfig = { readonly [K in keyof typeof WORLD]: number };
export type ResourceGenConfig = { readonly [K in keyof typeof RESOURCE_GEN]: number };

export interface WorldGenOptions {
  seed: number;
  width?: number;
  height?: number;
  config?: Partial<WorldGenConfig>;
  resources?: Partial<ResourceGenConfig>;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Independent, stable sub-seed per noise layer. */
function subSeed(seed: number, layer: number): number {
  let h = Math.imul(seed ^ Math.imul(layer + 1, 0x9e3779b9), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const Layer = { Elevation: 1, WarpX: 2, WarpY: 3, Ridge: 4, Moisture: 5, Forest: 6, Stone: 7, Iron: 8, Food: 9, Amount: 10 } as const;

/**
 * Seeded procedural world generation. Pipeline:
 *
 * 1. Elevation — domain-warped fBm + ridged mountain ranges + edge falloff.
 * 2. Sea level — quantile-based; ocean = sub-sea tiles connected to the border.
 * 3. Hydrology — priority-flood drainage, lakes in deep depressions, rivers
 *    where rain-weighted catchment exceeds a threshold.
 * 4. Climate — moisture from noise + proximity to water; slope; fertility.
 * 5. Terrain classification — sea, shallows, beaches, mountains, hills,
 *    forests, fertile soil, grassland, rivers, lakes.
 * 6. Resources — timber in forests, stone in hills/foothills, iron near
 *    mountains, wild food on moist forest edges.
 * 7. Derived data — movement cost and building suitability.
 *
 * Same seed + same config ⇒ byte-identical output.
 */
export function generateWorld(options: WorldGenOptions): WorldMap {
  const cfg: WorldGenConfig = { ...WORLD, ...options.config };
  const res: ResourceGenConfig = { ...RESOURCE_GEN, ...options.resources };
  const width = options.width ?? cfg.WIDTH;
  const height = options.height ?? cfg.HEIGHT;
  const seed = options.seed >>> 0;
  const size = width * height;
  const noise = (layer: number): Noise2D => createValueNoise2D(subSeed(seed, layer));

  // ── 1. Elevation ──────────────────────────────────────────────────────
  const elevationNoise = noise(Layer.Elevation);
  const warpX = noise(Layer.WarpX);
  const warpY = noise(Layer.WarpY);
  const ridgeNoise = noise(Layer.Ridge);
  const elevation = new Float32Array(size);
  let minE = Infinity;
  let maxE = -Infinity;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const wx = x + (fbm(warpX, x / cfg.WARP_SCALE, y / cfg.WARP_SCALE, 3) - 0.5) * 2 * cfg.WARP_STRENGTH;
      const wy = y + (fbm(warpY, x / cfg.WARP_SCALE, y / cfg.WARP_SCALE, 3) - 0.5) * 2 * cfg.WARP_STRENGTH;
      const base = fbm(elevationNoise, wx / cfg.ELEVATION_SCALE, wy / cfg.ELEVATION_SCALE, cfg.ELEVATION_OCTAVES);
      const ridge = 1 - Math.abs(2 * fbm(ridgeNoise, wx / cfg.RIDGE_SCALE, wy / cfg.RIDGE_SCALE, 4) - 1);
      const ranges = ridge * ridge * ridge * cfg.RIDGE_WEIGHT * smoothstep(0.45, 0.62, base);

      const nx = (x / (width - 1)) * 2 - 1;
      const ny = (y / (height - 1)) * 2 - 1;
      // Blend of radial and square distance: organic coast that still uses the corners.
      const square = Math.max(Math.abs(nx), Math.abs(ny));
      const d = (0.5 * Math.hypot(nx, ny)) / Math.SQRT2 + 0.5 * square;
      // Broad organic falloff, plus a steep rim so the outermost tiles are always sea.
      const falloff = smoothstep(cfg.EDGE_FALLOFF_START, 1, d) * cfg.EDGE_FALLOFF + smoothstep(0.9, 1, square);

      const e = base + ranges - falloff;
      elevation[y * width + x] = e;
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
    }
  }
  const range = maxE - minE || 1;
  for (let i = 0; i < size; i++) elevation[i] = clamp01(((elevation[i] as number) - minE) / range);

  // ── 2. Sea level & ocean ──────────────────────────────────────────────
  const seaLevel = quantile(elevation, cfg.SEA_LEVEL_QUANTILE);
  const ocean = floodOcean(elevation, width, height, seaLevel);

  // ── 3. Hydrology ──────────────────────────────────────────────────────
  const moistureNoise = noise(Layer.Moisture);
  const baseMoisture = new Float32Array(size);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      baseMoisture[y * width + x] = fbm(moistureNoise, x / cfg.MOISTURE_SCALE, y / cfg.MOISTURE_SCALE, 4);
    }
  }
  const drainage = computeDrainage(elevation, ocean, width, height);
  const lake = detectLakes(elevation, drainage.filled, ocean, width, height, cfg.LAKE_MIN_DEPTH, cfg.LAKE_MIN_SIZE);
  // Wetter regions feed more water into the network.
  const rainfall = new Float32Array(size);
  for (let i = 0; i < size; i++) rainfall[i] = ocean[i] === 1 ? 0 : 0.5 + (baseMoisture[i] as number);
  const flowAccumulation = computeFlowAccumulation(drainage.order, drainage.flowTo, rainfall);
  const river = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    if (ocean[i] === 0 && lake[i] === 0 && (flowAccumulation[i] as number) >= cfg.RIVER_FLOW_THRESHOLD) river[i] = 1;
  }

  // ── 4. Distances, slope, land bands ───────────────────────────────────
  const distOcean = distanceField(width, height, (i) => ocean[i] === 1);
  const distLand = distanceField(width, height, (i) => ocean[i] === 0);
  const distFresh = distanceField(width, height, (i) => river[i] === 1 || lake[i] === 1);
  const slope = computeSlope(elevation, width, height);

  const landElevations: number[] = [];
  for (let i = 0; i < size; i++) if (ocean[i] === 0 && lake[i] === 0) landElevations.push(elevation[i] as number);
  const hillLevel = quantile(landElevations, cfg.HILL_QUANTILE);
  const mountainLevel = quantile(landElevations, cfg.MOUNTAIN_QUANTILE);

  // ── 5. Moisture & fertility ───────────────────────────────────────────
  const moisture = new Float32Array(size);
  const fertility = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    if (ocean[i] === 1 || lake[i] === 1 || river[i] === 1) {
      moisture[i] = 1;
      continue;
    }
    const nearFresh = clamp01(1 - (distFresh[i] as number) / cfg.FRESH_WATER_INFLUENCE);
    const nearSea = clamp01(1 - (distOcean[i] as number) / 8) * 0.6;
    const m = clamp01(0.6 * (baseMoisture[i] as number) + 0.4 * Math.max(nearFresh, nearSea) + 0.1);
    moisture[i] = m;
    const flat = clamp01(1 - (slope[i] as number) / cfg.SLOPE_REFERENCE);
    const lowland = clamp01(1 - ((elevation[i] as number) - seaLevel) / Math.max(1e-6, hillLevel - seaLevel));
    fertility[i] = clamp01(0.4 * m + 0.3 * nearFresh + 0.15 * flat + 0.15 * lowland);
  }

  // ── 6. Terrain classification ─────────────────────────────────────────
  const forestNoise = noise(Layer.Forest);
  const terrain = new Uint8Array(size);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const e = elevation[i] as number;
      let t: Terrain;
      if (ocean[i] === 1) {
        t = (distLand[i] as number) <= cfg.SHALLOW_WATER_MAX_DISTANCE ? Terrain.ShallowWater : Terrain.DeepWater;
      } else if (lake[i] === 1) {
        t = Terrain.Lake;
      } else if (river[i] === 1) {
        t = Terrain.River;
      } else if (e >= mountainLevel) {
        t = Terrain.Mountain;
      } else if (e >= hillLevel) {
        t = Terrain.Hills;
      } else if ((distOcean[i] as number) <= cfg.BEACH_MAX_DISTANCE && e < seaLevel + cfg.BEACH_BAND) {
        t = Terrain.Sand;
      } else {
        const forestValue =
          0.55 * (moisture[i] as number) + 0.45 * fbm(forestNoise, x / cfg.FOREST_SCALE, y / cfg.FOREST_SCALE, 4);
        if (forestValue >= cfg.DENSE_FOREST_THRESHOLD) t = Terrain.DenseForest;
        else if (forestValue >= cfg.FOREST_THRESHOLD) t = Terrain.Forest;
        else if ((fertility[i] as number) >= cfg.FERTILE_THRESHOLD) t = Terrain.FertileSoil;
        else t = Terrain.Grassland;
      }
      terrain[i] = t;
      // Poor soils.
      if (t === Terrain.Sand) fertility[i] = (fertility[i] as number) * 0.3;
      else if (t === Terrain.Hills) fertility[i] = (fertility[i] as number) * 0.5;
      else if (TERRAIN_INFO[t].isWater || t === Terrain.Mountain) fertility[i] = 0;
    }
  }

  // ── 7. Resources ──────────────────────────────────────────────────────
  const { resource, resourceAmount } = placeResources(terrain, moisture, width, height, res, {
    stone: noise(Layer.Stone),
    iron: noise(Layer.Iron),
    food: noise(Layer.Food),
    amount: noise(Layer.Amount),
  });

  // ── 8. Derived: movement cost & building suitability ──────────────────
  const moveCost = new Float32Array(size);
  const buildSuitability = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const t = terrain[i] as Terrain;
    const info = TERRAIN_INFO[t];
    const r = resource[i] as ResourceType;
    const isDeposit = RESOURCE_INFO[r].isDeposit;
    moveCost[i] = info.moveCost + (isDeposit ? 0.3 : 0);
    if (info.baseSuitability === 0 || isDeposit) continue;
    const flat = clamp01(1 - (slope[i] as number) / cfg.SLOPE_REFERENCE);
    const foodPenalty = r === ResourceType.WildFood ? 0.5 : 1;
    buildSuitability[i] = Math.round(info.baseSuitability * (0.4 + 0.6 * flat) * foodPenalty);
  }

  return {
    seed,
    width,
    height,
    seaLevel,
    terrain,
    elevation,
    moisture,
    fertility,
    moveCost,
    buildSuitability,
    resource,
    resourceAmount,
    flowTo: drainage.flowTo,
    flowAccumulation,
  };
}

/** Sub-sea-level tiles connected to the map border. Enclosed basins are left for lakes. */
function floodOcean(elevation: Float32Array, width: number, height: number, seaLevel: number): Uint8Array {
  const size = width * height;
  const ocean = new Uint8Array(size);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  const tryAdd = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * width + x;
    if (ocean[i] === 1 || (elevation[i] as number) >= seaLevel) return;
    ocean[i] = 1;
    queue[tail++] = i;
  };
  for (let x = 0; x < width; x++) {
    tryAdd(x, 0);
    tryAdd(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    tryAdd(0, y);
    tryAdd(width - 1, y);
  }
  while (head < tail) {
    const i = queue[head++] as number;
    const x = i % width;
    const y = (i - x) / width;
    tryAdd(x + 1, y);
    tryAdd(x - 1, y);
    tryAdd(x, y + 1);
    tryAdd(x, y - 1);
  }
  return ocean;
}

/** Steepest elevation difference to an orthogonal neighbour. */
function computeSlope(elevation: Float32Array, width: number, height: number): Float32Array {
  const slope = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const e = elevation[i] as number;
      let max = 0;
      if (x > 0) max = Math.max(max, Math.abs(e - (elevation[i - 1] as number)));
      if (x < width - 1) max = Math.max(max, Math.abs(e - (elevation[i + 1] as number)));
      if (y > 0) max = Math.max(max, Math.abs(e - (elevation[i - width] as number)));
      if (y < height - 1) max = Math.max(max, Math.abs(e - (elevation[i + width] as number)));
      slope[i] = max;
    }
  }
  return slope;
}

interface ResourceNoise {
  stone: Noise2D;
  iron: Noise2D;
  food: Noise2D;
  amount: Noise2D;
}

/**
 * Geographically plausible resource placement. Precedence: iron > stone >
 * wild food > timber, so each tile holds at most one resource.
 */
function placeResources(
  terrain: Uint8Array,
  moisture: Float32Array,
  width: number,
  height: number,
  cfg: ResourceGenConfig,
  noise: ResourceNoise,
): { resource: Uint8Array; resourceAmount: Uint16Array } {
  const size = width * height;
  const resource = new Uint8Array(size);
  const resourceAmount = new Uint16Array(size);
  const distMountain = distanceField(width, height, (i) => terrain[i] === Terrain.Mountain);
  const distForest = distanceField(width, height, (i) => isForest(terrain[i] as Terrain));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const t = terrain[i] as Terrain;
      if (!TERRAIN_INFO[t].walkable || t === Terrain.River) continue;
      // ±25% variation in deposit size.
      const richness = 0.75 + 0.5 * noise.amount(x / 4, y / 4);
      const nearMountain = distMountain[i] as number;

      if (
        t === Terrain.Hills &&
        nearMountain <= cfg.IRON_MAX_MOUNTAIN_DISTANCE &&
        fbm(noise.iron, x / cfg.IRON_SCALE, y / cfg.IRON_SCALE, 3) >= cfg.IRON_THRESHOLD
      ) {
        resource[i] = ResourceType.Iron;
        resourceAmount[i] = Math.round(cfg.IRON_PER_DEPOSIT * richness);
      } else if (
        (t === Terrain.Hills ||
          (nearMountain <= cfg.STONE_FOOTHILL_DISTANCE && (t === Terrain.Grassland || t === Terrain.Sand))) &&
        fbm(noise.stone, x / cfg.STONE_SCALE, y / cfg.STONE_SCALE, 3) >= cfg.STONE_THRESHOLD
      ) {
        resource[i] = ResourceType.Stone;
        resourceAmount[i] = Math.round(cfg.STONE_PER_DEPOSIT * richness);
      } else if (
        (t === Terrain.Forest ||
          ((t === Terrain.Grassland || t === Terrain.FertileSoil) &&
            (distForest[i] as number) <= cfg.WILD_FOOD_MAX_FOREST_DISTANCE)) &&
        (moisture[i] as number) >= cfg.WILD_FOOD_MIN_MOISTURE &&
        fbm(noise.food, x / cfg.WILD_FOOD_SCALE, y / cfg.WILD_FOOD_SCALE, 2) >= cfg.WILD_FOOD_THRESHOLD
      ) {
        resource[i] = ResourceType.WildFood;
        resourceAmount[i] = Math.round(cfg.WILD_FOOD_PER_TILE * richness);
      } else if (t === Terrain.Forest) {
        resource[i] = ResourceType.Timber;
        resourceAmount[i] = Math.round(cfg.TIMBER_PER_FOREST_TILE * richness);
      } else if (t === Terrain.DenseForest) {
        resource[i] = ResourceType.Timber;
        resourceAmount[i] = Math.round(cfg.TIMBER_PER_DENSE_FOREST_TILE * richness);
      }
    }
  }
  return { resource, resourceAmount };
}
