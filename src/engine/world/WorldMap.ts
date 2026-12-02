import { TERRAIN_INFO, Terrain } from './terrain';

export interface TilePoint {
  readonly x: number;
  readonly y: number;
}

/** Dense, flat-array tile map. Row-major: index = y * width + x. */
export interface WorldMap {
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  readonly terrain: Uint8Array;
  readonly elevation: Float32Array;
  readonly moisture: Float32Array;
}

export function inBounds(world: WorldMap, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < world.width && y < world.height;
}

export function terrainAt(world: WorldMap, x: number, y: number): Terrain {
  if (!inBounds(world, x, y)) return Terrain.DeepWater;
  return (world.terrain[y * world.width + x] ?? Terrain.DeepWater) as Terrain;
}

export function isWalkable(world: WorldMap, x: number, y: number): boolean {
  return TERRAIN_INFO[terrainAt(world, Math.floor(x), Math.floor(y))].walkable;
}
