import { WORLD } from '../config/balance';
import { createValueNoise2D, fbm } from '../core/noise';
import { Terrain } from './terrain';
import { isWalkable, terrainAt, type TilePoint, type WorldMap } from './WorldMap';

export interface WorldGenOptions {
  seed: number;
  width?: number;
  height?: number;
}

function classify(elevation: number, moisture: number): Terrain {
  if (elevation < 0.28) return Terrain.DeepWater;
  if (elevation < 0.34) return Terrain.ShallowWater;
  if (elevation < 0.37) return Terrain.Sand;
  if (elevation > 0.82) return Terrain.Mountain;
  if (elevation > 0.72) return Terrain.Hills;
  return moisture > 0.55 ? Terrain.Forest : Terrain.Grassland;
}

/**
 * Seeded procedural world generation.
 *
 * Phase 1: elevation + moisture value noise with an edge falloff, producing a
 * landmass ringed by sea. Rivers, ore deposits, fertility and biomes arrive in
 * later phases (see ROADMAP.md). Same seed ⇒ byte-identical output.
 */
export function generateWorld(options: WorldGenOptions): WorldMap {
  const width = options.width ?? WORLD.WIDTH;
  const height = options.height ?? WORLD.HEIGHT;
  const seed = options.seed >>> 0;

  const elevationNoise = createValueNoise2D(seed);
  const moistureNoise = createValueNoise2D((seed ^ 0x9e3779b9) >>> 0);

  const size = width * height;
  const terrain = new Uint8Array(size);
  const elevation = new Float32Array(size);
  const moisture = new Float32Array(size);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const dx = x / width - 0.5;
      const dy = y / height - 0.5;
      const edge = (dx * dx + dy * dy) * 4; // 0 at centre, 1 at mid-edge
      const e =
        fbm(elevationNoise, x / WORLD.ELEVATION_SCALE, y / WORLD.ELEVATION_SCALE) +
        WORLD.ELEVATION_BIAS -
        edge * WORLD.EDGE_FALLOFF;
      const m = fbm(moistureNoise, x / WORLD.MOISTURE_SCALE, y / WORLD.MOISTURE_SCALE, 4);
      elevation[i] = e;
      moisture[i] = m;
      terrain[i] = classify(e, m);
    }
  }

  return { seed, width, height, terrain, elevation, moisture };
}

/**
 * Find a sensible founding site: open grassland closest to the map centre with
 * a fully walkable 5×5 neighbourhood. Falls back to any walkable tile.
 */
export function findStartLocation(world: WorldMap): TilePoint {
  const cx = Math.floor(world.width / 2);
  const cy = Math.floor(world.height / 2);
  const maxRadius = Math.max(world.width, world.height);
  let fallback: TilePoint | null = null;

  for (let r = 0; r < maxRadius; r++) {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        // Only visit the ring at distance r.
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
        if (!isWalkable(world, x, y)) continue;
        fallback ??= { x, y };
        if (terrainAt(world, x, y) === Terrain.Grassland && neighbourhoodOpen(world, x, y, 2)) {
          return { x, y };
        }
      }
    }
  }
  if (fallback) return fallback;
  throw new Error(`World seed ${world.seed} has no walkable land`);
}

function neighbourhoodOpen(world: WorldMap, x: number, y: number, radius: number): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (!isWalkable(world, x + dx, y + dy)) return false;
    }
  }
  return true;
}
