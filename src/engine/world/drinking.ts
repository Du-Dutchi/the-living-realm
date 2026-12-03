/**
 * Natural drinking places: walkable land beside fresh water near each
 * settlement, and for every tile the nearest of them.
 */
import type { WorldAnalysis } from '../core/types';
import { TERRAIN_INFO, type Terrain } from './terrain';
import type { TilePoint, WorldMap } from './WorldMap';

const RADIUS = 48;

/** Walkable land beside fresh water within reach of `centre`. */
export function findDrinkingSpots(world: WorldMap, freshWaterDistance: Uint16Array, centre: TilePoint): number[] {
  const spots: number[] = [];
  for (let y = Math.max(0, centre.y - RADIUS); y <= Math.min(world.height - 1, centre.y + RADIUS); y++) {
    for (let x = Math.max(0, centre.x - RADIUS); x <= Math.min(world.width - 1, centre.x + RADIUS); x++) {
      const i = y * world.width + x;
      const info = TERRAIN_INFO[world.terrain[i] as Terrain];
      if (info.walkable && !info.isWater && freshWaterDistance[i] === 1) spots.push(i);
    }
  }
  return spots;
}

/** Multi-source BFS: for each tile, the index of the nearest source tile (4-neighbour steps), or −1. */
export function nearestSourceField(width: number, height: number, sources: readonly number[]): Int32Array {
  const nearest = new Int32Array(width * height).fill(-1);
  const queue = new Int32Array(width * height);
  let tail = 0;
  for (const s of sources) {
    if (nearest[s] !== -1) continue;
    nearest[s] = s;
    queue[tail++] = s;
  }
  for (let head = 0; head < tail; head++) {
    const i = queue[head] as number;
    const x = i % width;
    const y = (i - x) / width;
    const src = nearest[i] as number;
    if (x > 0 && nearest[i - 1] === -1) (nearest[i - 1] = src), (queue[tail++] = i - 1);
    if (x < width - 1 && nearest[i + 1] === -1) (nearest[i + 1] = src), (queue[tail++] = i + 1);
    if (y > 0 && nearest[i - width] === -1) (nearest[i - width] = src), (queue[tail++] = i - width);
    if (y < height - 1 && nearest[i + width] === -1) (nearest[i + width] = src), (queue[tail++] = i + width);
  }
  return nearest;
}

/** Adds the drinking places around a new settlement and recomputes the nearest-spot field. */
export function extendDrinkingSpots(world: WorldMap, analysis: WorldAnalysis, centre: TilePoint): void {
  const known = new Set(analysis.drinkingSpots);
  for (const i of findDrinkingSpots(world, analysis.freshWaterDistance, centre)) if (!known.has(i)) analysis.drinkingSpots.push(i);
  analysis.nearestDrinkingSpot = nearestSourceField(world.width, world.height, analysis.drinkingSpots);
}
