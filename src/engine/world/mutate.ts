/**
 * Runtime changes to the world: harvesting depletes resources, and clearing
 * the last timber from a forest tile turns it into grassland. Every change
 * bumps `mapRevision` so renderers know to refresh.
 */
import { RESOURCE_INFO, ResourceType } from '../resources';
import { TERRAIN_INFO, Terrain, isForest } from './terrain';
import type { WorldMap } from './WorldMap';

/** Suitability for land freed up at runtime (slope unknown here, so assume moderate). */
const CLEARED_SUITABILITY_FACTOR = 0.7;

export interface MutableWorldState {
  readonly world: WorldMap;
  mapRevision: number;
  /** Tile change log for renderers (optional for tests that build bare states). */
  readonly changes?: { push(index: number): void };
}

/** Clears resources off a tile to make room for a building, with no harvest. */
export function clearTile(state: MutableWorldState, index: number): void {
  const { world } = state;
  const resource = world.resource[index];
  if (resource === ResourceType.None) return;
  world.resourceAmount[index] = 0;
  if (resource === ResourceType.WildFood) world.resource[index] = ResourceType.None;
  else depleteTile(world, index);
  state.mapRevision++;
  state.changes?.push(index);
}

/** Removes up to `amount` of the tile's resource and depletes it when it reaches zero. */
export function harvestTile(state: MutableWorldState, index: number, amount: number): number {
  const { world } = state;
  const available = world.resourceAmount[index] as number;
  const taken = Math.max(0, Math.min(amount, available));
  if (taken === 0) return 0;
  const remaining = available - taken;
  world.resourceAmount[index] = remaining;
  if (remaining === 0) {
    depleteTile(world, index);
    state.changes?.push(index);
  }
  state.mapRevision++;
  return taken;
}

function depleteTile(world: WorldMap, index: number): void {
  const resource = world.resource[index] as ResourceType;
  // Bushes picked clean regrow (climate module); everything else is gone.
  if (resource === ResourceType.WildFood) return;
  world.resource[index] = ResourceType.None;
  let terrain = world.terrain[index] as Terrain;
  if (resource === ResourceType.Timber && isForest(terrain)) {
    terrain = Terrain.Grassland;
    world.terrain[index] = terrain;
  }
  const info = TERRAIN_INFO[terrain];
  world.moveCost[index] = info.moveCost;
  if (RESOURCE_INFO[resource].isDeposit || resource === ResourceType.Timber) {
    world.buildSuitability[index] = Math.round(info.baseSuitability * CLEARED_SUITABILITY_FACTOR);
  }
}
