/**
 * Pathfinding module.
 *
 * `Pathfinder` is a reusable A* search. `PathService` is what systems use: it
 * adds an LRU path cache (gather trips repeat the same storage ↔ site legs, so
 * most requests are cache hits) and a per-tick search budget so a burst of
 * requests is spread over several ticks instead of spiking one frame.
 *
 * Paths are computed once per journey leg and stored on the citizen; nothing
 * re-paths per frame.
 */
import { PATHFINDING } from '../config/balance';
import type { WorldMap } from '../world/WorldMap';
import { Pathfinder, type PathGrid } from './Pathfinder';

export { Pathfinder, type PathGrid } from './Pathfinder';

/** Result of a path request. */
export type PathResult =
  | { readonly status: 'found'; readonly path: readonly number[] }
  | { readonly status: 'unreachable' }
  /** Over this tick's search budget; ask again next tick. */
  | { readonly status: 'deferred' };

/** Walkable terrain, excluding building footprints. */
export function createWorldGrid(world: WorldMap, occupancy: Int32Array): PathGrid {
  return {
    width: world.width,
    height: world.height,
    cost: (i) => (occupancy[i] !== 0 ? Infinity : (world.moveCost[i] ?? Infinity)),
  };
}

export class PathService {
  private readonly pathfinder: Pathfinder;
  private readonly cache = new Map<number, readonly number[] | null>();
  private searchesThisTick = 0;
  /** Lifetime counters, for diagnostics and tests. */
  readonly stats = { searches: 0, cacheHits: 0, deferred: 0, unreachable: 0 };

  constructor(
    private readonly grid: PathGrid,
    private readonly budgetPerTick: number = PATHFINDING.MAX_SEARCHES_PER_TICK,
    private readonly cacheSize: number = PATHFINDING.CACHE_SIZE,
  ) {
    this.pathfinder = new Pathfinder(grid);
  }

  /** Call once at the start of every tick. */
  beginTick(): void {
    this.searchesThisTick = 0;
  }

  request(from: number, to: number): PathResult {
    const key = from * this.grid.width * this.grid.height + to;
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      // Refresh LRU position.
      this.cache.delete(key);
      this.cache.set(key, cached);
      this.stats.cacheHits++;
      return cached ? { status: 'found', path: cached } : { status: 'unreachable' };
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

  /** Drop cached paths, e.g. after terrain becomes impassable. */
  invalidate(): void {
    this.cache.clear();
  }

  private remember(key: number, path: readonly number[] | null): void {
    if (this.cache.size >= this.cacheSize) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(key, path);
  }
}
