/**
 * Infrastructure module: organic footpaths today; dirt roads, paved roads and
 * bridges later.
 *
 * Every step a citizen takes adds traffic to the tile it enters. Traffic
 * decays daily (FOOTPATHS.DAILY_RETENTION). A tile whose traffic stays above
 * FOOTPATH_AT becomes a footpath; one that falls below FOOTPATH_FADE_BELOW
 * grows over again (hysteresis, so paths don't flicker).
 *
 * Paths make walking cheaper (FOOTPATHS.COST_FACTOR), so A* prefers them and
 * well-used routes reinforce themselves — desire lines emerge instead of
 * being drawn. Levels above Footpath (dirt road, paved road) are never
 * created by traffic: they are upgrades a future Infrastructure system will
 * build on the same layer (`upgradePath`), and they never fade.
 */
import { FOOTPATHS, TIME } from '../config/balance';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { TERRAIN_INFO, type Terrain } from '../world/terrain';

export const PathLevel = {
  None: 0,
  Footpath: 1,
  DirtRoad: 2,
  PavedRoad: 3,
} as const;
export type PathLevel = (typeof PathLevel)[keyof typeof PathLevel];

export const PATH_LEVEL_NAMES: Readonly<Record<PathLevel, string>> = {
  0: 'None',
  1: 'Footpath',
  2: 'Dirt road',
  3: 'Paved road',
};

export interface PathNetwork {
  /** Recent foot traffic per tile (decays). */
  readonly traffic: Float32Array;
  /** PathLevel per tile. */
  readonly level: Uint8Array;
}

export function createPathNetwork(size: number): PathNetwork {
  return { traffic: new Float32Array(size), level: new Uint8Array(size) };
}

/** A citizen stepped onto tile `index`. */
export function recordStep(net: PathNetwork, index: number): void {
  net.traffic[index] = (net.traffic[index] as number) + 1;
}

/** Movement cost multiplier for the tile (1 = no path). */
export function pathCostFactor(net: PathNetwork, index: number): number {
  return FOOTPATHS.COST_FACTOR[net.level[index] as PathLevel] ?? 1;
}

/** Cheapest possible multiplier (for an admissible A* heuristic). */
export const MIN_PATH_COST_FACTOR = Math.min(...FOOTPATHS.COST_FACTOR);

/** Paths only form on open, dry, walkable land outside buildings. */
export function canHoldPath(state: Pick<SimulationState, 'world' | 'occupancy'>, index: number): boolean {
  const info = TERRAIN_INFO[state.world.terrain[index] as Terrain];
  return info.walkable && !info.isWater && state.occupancy[index] === 0;
}

/**
 * Decays traffic by `retention` and promotes/demotes organic footpaths.
 * Returns the number of tiles whose level changed.
 */
export function updateFootpaths(
  state: Pick<SimulationState, 'world' | 'occupancy' | 'roads'> & { readonly changes?: { push(i: number): void } },
  retention: number,
): number {
  const { traffic, level } = state.roads;
  let changed = 0;
  for (let i = 0; i < traffic.length; i++) {
    const t = traffic[i] as number;
    if (t === 0 && level[i] === PathLevel.None) continue;
    const next = t * retention;
    traffic[i] = next < 0.01 ? 0 : next;
    const current = level[i] as PathLevel;
    if (current > PathLevel.Footpath) continue; // built roads persist
    if (!canHoldPath(state, i)) {
      if (current !== PathLevel.None) {
        level[i] = PathLevel.None;
        changed++;
        state.changes?.push(i);
      }
      continue;
    }
    if (current === PathLevel.None && next >= FOOTPATHS.FOOTPATH_AT) {
      level[i] = PathLevel.Footpath;
      changed++;
      state.changes?.push(i);
    } else if (current === PathLevel.Footpath && next < FOOTPATHS.FOOTPATH_FADE_BELOW) {
      level[i] = PathLevel.None;
      changed++;
      state.changes?.push(i);
    }
  }
  return changed;
}

/** Raise a tile to a built road level (future Infrastructure construction). Never lowers. */
export function upgradePath(net: PathNetwork, index: number, to: PathLevel): boolean {
  if ((net.level[index] as number) >= to) return false;
  net.level[index] = to;
  return true;
}

export function countPathTiles(net: PathNetwork, min: PathLevel = PathLevel.Footpath): number {
  let n = 0;
  for (const l of net.level) if (l >= min) n++;
  return n;
}

/**
 * Periodically decays traffic and lets footpaths appear and fade. Cached
 * routes stay valid when path costs change (cheaper or dearer, never
 * blocked); the path cache's max age lets them follow new paths gradually.
 */
export class FootpathSystem implements SimSystem {
  readonly id = 'infrastructure.footpaths';
  private readonly retention = FOOTPATHS.DAILY_RETENTION ** (FOOTPATHS.UPDATE_INTERVAL_TICKS / TIME.TICKS_PER_DAY);

  update(ctx: TickContext): void {
    if (ctx.tick % FOOTPATHS.UPDATE_INTERVAL_TICKS !== 0) return;
    if (updateFootpaths(ctx.state, this.retention) > 0) ctx.state.mapRevision++;
  }
}
