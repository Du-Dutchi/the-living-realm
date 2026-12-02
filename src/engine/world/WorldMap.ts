import { RESOURCE_INFO, ResourceType } from '../resources';
import { TERRAIN_INFO, Terrain } from './terrain';

export interface TilePoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Dense, flat-array tile map (structure of arrays). Row-major:
 * index = y * width + x. Static after generation except resource amounts,
 * which harvesting will deplete.
 */
export interface WorldMap {
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  /** Normalised elevation (0..1) of sea level. */
  readonly seaLevel: number;

  readonly terrain: Uint8Array;
  /** 0..1 normalised. */
  readonly elevation: Float32Array;
  /** 0..1. */
  readonly moisture: Float32Array;
  /** 0..1 agricultural potential. */
  readonly fertility: Float32Array;
  /** Cost to enter the tile; Infinity if impassable. */
  readonly moveCost: Float32Array;
  /** 0..100 suitability for placing buildings. */
  readonly buildSuitability: Uint8Array;
  readonly resource: Uint8Array;
  readonly resourceAmount: Uint16Array;
  /** Downstream neighbour index for water flow (-1 = sea / off-map). */
  readonly flowTo: Int32Array;
  /** Rain-weighted upstream catchment size. */
  readonly flowAccumulation: Float32Array;
}

/** All simulation data for one tile, as a plain object (for UI and queries). */
export interface TileInfo {
  readonly x: number;
  readonly y: number;
  readonly terrain: Terrain;
  readonly terrainName: string;
  readonly elevation: number;
  readonly moisture: number;
  readonly fertility: number;
  readonly moveCost: number;
  readonly walkable: boolean;
  readonly buildSuitability: number;
  readonly resource: ResourceType;
  readonly resourceName: string;
  readonly resourceAmount: number;
  readonly isFreshWater: boolean;
}

export function inBounds(world: Pick<WorldMap, 'width' | 'height'>, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < world.width && y < world.height;
}

export function tileIndex(world: Pick<WorldMap, 'width'>, x: number, y: number): number {
  return y * world.width + x;
}

export function terrainAt(world: WorldMap, x: number, y: number): Terrain {
  if (!inBounds(world, x, y)) return Terrain.DeepWater;
  return (world.terrain[y * world.width + x] ?? Terrain.DeepWater) as Terrain;
}

export function isWalkable(world: WorldMap, x: number, y: number): boolean {
  return TERRAIN_INFO[terrainAt(world, Math.floor(x), Math.floor(y))].walkable;
}

export function getTileInfo(world: WorldMap, x: number, y: number): TileInfo | null {
  if (!inBounds(world, x, y)) return null;
  const i = y * world.width + x;
  const terrain = terrainAt(world, x, y);
  const resource = (world.resource[i] ?? ResourceType.None) as ResourceType;
  const info = TERRAIN_INFO[terrain];
  return {
    x,
    y,
    terrain,
    terrainName: info.name,
    elevation: world.elevation[i] ?? 0,
    moisture: world.moisture[i] ?? 0,
    fertility: world.fertility[i] ?? 0,
    moveCost: world.moveCost[i] ?? Infinity,
    walkable: info.walkable,
    buildSuitability: world.buildSuitability[i] ?? 0,
    resource,
    resourceName: RESOURCE_INFO[resource].name,
    resourceAmount: world.resourceAmount[i] ?? 0,
    isFreshWater: info.isFreshWater,
  };
}
