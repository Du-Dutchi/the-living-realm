import { PATHFINDING } from '../config/balance';
import { MinHeap } from '../world/grid';

/** Anything with a width, height and per-tile entry cost (Infinity = blocked). */
export interface PathGrid {
  readonly width: number;
  readonly height: number;
  /** Cost to enter tile `i`. Must be ≥ minCost (default 1) or Infinity. */
  cost(i: number): number;
  /** Lowest finite entry cost (scales the heuristic so it stays admissible). */
  readonly minCost?: number;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/**
 * A* on the tile grid, 8-directional with no corner cutting (a diagonal step
 * needs both orthogonal neighbours passable). Step cost = entry cost of the
 * destination tile × 1 or √2. Octile heuristic × grid.minCost (admissible).
 *
 * Scratch buffers are allocated once and invalidated with a search stamp, so
 * repeated searches allocate nothing but the returned path.
 */
export class Pathfinder {
  private readonly g: Float64Array;
  private readonly parent: Int32Array;
  private readonly openStamp: Uint32Array;
  private readonly closedStamp: Uint32Array;
  private readonly heap: MinHeap;
  private stamp = 0;
  /** Node expansions in the most recent search (for tests/diagnostics). */
  lastExpansions = 0;

  constructor(private readonly grid: PathGrid) {
    const size = grid.width * grid.height;
    this.g = new Float64Array(size);
    this.parent = new Int32Array(size);
    this.openStamp = new Uint32Array(size);
    this.closedStamp = new Uint32Array(size);
    // Each tile can be pushed several times (lazy decrease-key).
    this.heap = new MinHeap(size * 4);
  }

  /**
   * Returns tile indices from the first step to `goal` inclusive (empty when
   * start === goal), or null when unreachable within the expansion budget.
   * Start and goal are always treated as enterable.
   */
  findPath(start: number, goal: number, maxExpansions: number = PATHFINDING.MAX_EXPANSIONS): number[] | null {
    const { width, height } = this.grid;
    if (start === goal) return [];
    if (start < 0 || goal < 0 || start >= width * height || goal >= width * height) return null;
    if (!Number.isFinite(this.grid.cost(goal)) && !this.hasEnterableNeighbour(goal)) return null;

    this.stamp = (this.stamp + 1) >>> 0;
    if (this.stamp === 0) {
      this.openStamp.fill(0);
      this.closedStamp.fill(0);
      this.stamp = 1;
    }
    const stamp = this.stamp;
    const heap = this.heap;
    while (heap.size > 0) heap.pop();

    const gx = goal % width;
    const gy = (goal - gx) / width;
    const hScale = this.grid.minCost ?? 1;
    const h = (i: number): number => {
      const x = i % width;
      const dx = Math.abs(x - gx);
      const dy = Math.abs((i - x) / width - gy);
      return (Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)) * hScale;
    };

    this.g[start] = 0;
    this.parent[start] = -1;
    this.openStamp[start] = stamp;
    heap.push(start, h(start));
    let expansions = 0;

    while (heap.size > 0) {
      const current = heap.pop();
      if (this.closedStamp[current] === stamp) continue;
      this.closedStamp[current] = stamp;
      if (current === goal) {
        this.lastExpansions = expansions;
        return this.reconstruct(start, goal);
      }
      if (++expansions > maxExpansions) break;

      const cx = current % width;
      const cy = (current - cx) / width;
      const gCurrent = this.g[current] as number;

      for (let d = 0; d < 8; d++) {
        const dir = DIRS[d] as readonly [number, number];
        const nx = cx + dir[0];
        const ny = cy + dir[1];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const next = ny * width + nx;
        if (this.closedStamp[next] === stamp) continue;
        const enter = next === goal ? Math.min(this.grid.cost(next), 1) : this.grid.cost(next);
        if (!Number.isFinite(enter)) continue;
        const diagonal = d >= 4;
        if (diagonal) {
          // No corner cutting.
          if (!this.passable(cy * width + nx) || !this.passable(ny * width + cx)) continue;
        }
        const tentative = gCurrent + enter * (diagonal ? Math.SQRT2 : 1);
        if (this.openStamp[next] === stamp && tentative >= (this.g[next] as number)) continue;
        this.openStamp[next] = stamp;
        this.g[next] = tentative;
        this.parent[next] = current;
        heap.push(next, tentative + h(next));
      }
    }
    this.lastExpansions = expansions;
    return null;
  }

  private passable(i: number): boolean {
    return Number.isFinite(this.grid.cost(i));
  }

  private hasEnterableNeighbour(i: number): boolean {
    const { width, height } = this.grid;
    const x = i % width;
    const y = (i - x) / width;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height && this.passable(ny * width + nx)) return true;
    }
    return false;
  }

  private reconstruct(start: number, goal: number): number[] {
    const path: number[] = [];
    for (let i = goal; i !== start; i = this.parent[i] as number) path.push(i);
    return path.reverse();
  }
}
