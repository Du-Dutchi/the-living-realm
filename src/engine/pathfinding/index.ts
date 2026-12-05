/**
 * Pathfinding module.
 *
 * `Pathfinder` is a reusable A* search. `PathService` is what systems use: it
 * adds an LRU path cache (gather trips repeat the same storage ↔ site legs, so
 * most requests are cache hits) and a per-tick search budget so a burst of
 * requests is spread over several ticks instead of spiking one frame.
 *
 * Paths are computed once per journey leg and stored on the citizen; nothing
 * re-paths per frame. Cached routes expire after CACHE_MAX_AGE_TICKS so they
 * pick up footpaths that formed since (costs change slowly, so this is spread
 * out rather than clearing the whole cache at once). Building footprints
 * invalidate just the routes through them.
 */
import { PATHFINDING } from '../config/balance';
import { MIN_PATH_COST_FACTOR, pathCostFactor, type PathNetwork } from '../infrastructure';
import type { WorldMap } from '../world/WorldMap';
import { Pathfinder, type PathGrid } from './Pathfinder';

export { Pathfinder, type PathGrid } from './Pathfinder';

/** Result of a path request. */
export type PathResult =
  | { readonly status: 'found'; readonly path: readonly number[] }
  | { readonly status: 'unreachable' }
  /** Over this tick's search budget; ask again next tick. */
  | { readonly status: 'deferred' };

/** Walkable terrain, excluding building footprints; footpaths and roads are cheaper. */
export function createWorldGrid(world: WorldMap, occupancy: Int32Array, roads?: PathNetwork, canPass?: (id: number) => boolean): PathGrid {
  return {
    width: world.width,
    height: world.height,
    minCost: roads ? MIN_PATH_COST_FACTOR : 1,
    cost: (i) => {
      const id = occupancy[i] ?? 0;
      if (id !== 0 && !canPass?.(id)) return Infinity;
      const base = world.moveCost[i] ?? Infinity;
      return roads ? base * pathCostFactor(roads, i) : base;
    },
  };
}

export class PathService {
  private readonly pathfinder: Pathfinder;
  private readonly cache = new Map<number, { readonly path: readonly number[] | null; readonly born: number }>();
  private searchesThisTick = 0;
  private now = 0;
  /** Lifetime counters, for diagnostics and tests. */
  readonly stats = { searches: 0, cacheHits: 0, deferred: 0, unreachable: 0 };

  constructor(
    private readonly grid: PathGrid,
    private readonly budgetPerTick: number = PATHFINDING.MAX_SEARCHES_PER_TICK,
    private readonly cacheSize: number = PATHFINDING.CACHE_SIZE,
    private readonly maxAge: number = PATHFINDING.CACHE_MAX_AGE_TICKS,
  ) {
    this.pathfinder = new Pathfinder(grid);
  }

  /** Call once at the start of every tick. */
  beginTick(): void {
    this.searchesThisTick = 0;
    this.now++;
  }

  request(from: number, to: number): PathResult {
    const key = from * this.grid.width * this.grid.height + to;
    const cached = this.cache.get(key);
    if (cached !== undefined && this.now - cached.born <= this.maxAge) {
      // Refresh LRU position.
      this.cache.delete(key);
      this.cache.set(key, cached);
      this.stats.cacheHits++;
      return cached.path ? { status: 'found', path: cached.path } : { status: 'unreachable' };
    }
    if (this.searchesThisTick >= this.budgetPerTick) {
      this.stats.deferred++;
      return { status: 'deferred' };
    }
    this.searchesThisTick++;
    this.stats.searches++;
    const path = this.pathfinder.findPath(from, to);
    this.remember(key, path);
    if (!path) {
      this.stats.unreachable++;
      return { status: 'unreachable' };
    }
    return { status: 'found', path };
  }

  /** An immediate search outside the per-tick budget (for rare player commands). */
  findNow(from: number, to: number): readonly number[] | null {
    this.stats.searches++;
    return this.pathfinder.findPath(from, to);
  }

  /**
   * The cache, oldest first, with its clock. Saved with the game: a cached
   * route can differ from a fresh search (costs change as footpaths form),
   * so a loaded game only continues exactly as it would have with its cache.
   */
  exportCache(): { now: number; entries: Array<[number, number[] | null, number]> } {
    return { now: this.now, entries: [...this.cache.entries()].map(([k, v]) => [k, v.path ? [...v.path] : null, v.born]) };
  }

  importCache(saved: { now: number; entries: ReadonlyArray<readonly [number, readonly number[] | null, number]> }): void {
    this.cache.clear();
    this.now = saved.now;
    for (const [k, path, born] of saved.entries) this.cache.set(k, { path, born });
  }

  /** Paths held in the cache (debug overlay). */
  get cached(): number {
    return this.cache.size;
  }

  /** Searches allowed per tick. */
  get budget(): number {
    return this.budgetPerTick;
  }

  /** Drop all cached paths (e.g. after movement costs change everywhere). */
  invalidate(): void {
    this.cache.clear();
  }

  /**
   * Drop only cached paths that pass through (or end on) any of `tiles` —
   * e.g. a new building footprint. Unreachable results are dropped too, since
   * the change may have opened a way.
   */
  invalidateTiles(tiles: ReadonlySet<number>): void {
    for (const [key, entry] of this.cache) {
      if (entry.path === null || entry.path.some((t) => tiles.has(t))) this.cache.delete(key);
    }
  }

  private remember(key: number, path: readonly number[] | null): void {
    this.cache.delete(key);
    if (this.cache.size >= this.cacheSize) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(key, { path, born: this.now });
  }
}
