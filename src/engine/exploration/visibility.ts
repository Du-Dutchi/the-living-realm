/**
 * Incremental visibility.
 *
 * Every tile is in one of three states:
 *   unexplored  — never seen (explored[i] = 0);
 *   explored    — seen before, remembered, but not in anyone's sight now;
 *   visible     — inside the sight of at least one viewer right now.
 *
 * Viewers are citizens (moving) and operating buildings (fixed). For each tile
 * we keep how many viewers see it. When a viewer moves, only the tiles of its
 * old and new sight discs are touched (≈2πr² work per tile stepped, never the
 * whole map). A tile entering or leaving sight, or being explored for the first
 * time, is pushed onto the tile change log for renderers.
 *
 * The counts are derived (rebuilt from viewer positions), so they live in
 * services rather than saved state; `explored` is saved state.
 */
import type { TileChangeLog } from '../core/changes';

interface Viewer {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

export interface VisibilityEnv {
  readonly width: number;
  readonly height: number;
  readonly explored: Uint8Array;
  readonly changes: TileChangeLog;
  readonly tick: number;
  /** Called once for every tile explored for the first time, with who saw it. */
  readonly onExplored: (index: number, viewerId: number) => void;
}

export class VisibilityMap {
  /** Viewers that can see each tile. */
  readonly count: Uint16Array;
  /** Tick at which each tile last went out of sight (−1: never, or visible now). */
  readonly lastSeen: Int32Array;
  private readonly viewers = new Map<number, Viewer>();

  constructor(
    private readonly width: number,
    private readonly height: number,
  ) {
    this.count = new Uint16Array(width * height);
    this.lastSeen = new Int32Array(width * height).fill(-1);
  }

  /** Forgets every viewer (loading a save): sight is rebuilt as citizens are next placed. */
  reset(): void {
    this.count.fill(0);
    this.lastSeen.fill(-1);
    this.viewers.clear();
  }

  isVisible(index: number): boolean {
    return (this.count[index] as number) > 0;
  }

  hasViewer(id: number): boolean {
    return this.viewers.has(id);
  }

  viewerIds(): number[] {
    return [...this.viewers.keys()];
  }

  /**
   * Places (or moves) a viewer's sight disc. No work if it hasn't moved.
   * Returns how many tiles it explored for the first time.
   */
  setViewer(id: number, cx: number, cy: number, r: number, env: VisibilityEnv): number {
    const old = this.viewers.get(id);
    if (old && old.cx === cx && old.cy === cy && old.r === r) return 0;
    // Add the new disc before removing the old, so tiles in both never drop
    // out of sight and only the edges of the move are reported as changed.
    const next = { cx, cy, r };
    this.viewers.set(id, next);
    const explored = this.stamp(next, 1, env, id);
    if (old) this.stamp(old, -1, env, id);
    return explored;
  }

  removeViewer(id: number, env: VisibilityEnv): void {
    const old = this.viewers.get(id);
    if (!old) return;
    this.stamp(old, -1, env, id);
    this.viewers.delete(id);
  }

  /** Adds (+1) or removes (−1) a disc. Returns newly explored tiles (when adding). */
  private stamp(v: Viewer, delta: 1 | -1, env: VisibilityEnv, viewerId: number): number {
    const { width, height } = this;
    const r2 = v.r * v.r;
    let explored = 0;
    for (let dy = -v.r; dy <= v.r; dy++) {
      const y = v.cy + dy;
      if (y < 0 || y >= height) continue;
      for (let dx = -v.r; dx <= v.r; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const x = v.cx + dx;
        if (x < 0 || x >= width) continue;
        const i = y * width + x;
        const before = this.count[i] as number;
        const after = before + delta;
        this.count[i] = after;
        if (delta > 0 && before === 0) {
          this.lastSeen[i] = -1;
          env.changes.push(i);
          if (env.explored[i] === 0) {
            env.explored[i] = 1;
            explored++;
            env.onExplored(i, viewerId);
          }
        } else if (delta < 0 && after === 0) {
          this.lastSeen[i] = env.tick;
          env.changes.push(i);
        }
      }
    }
    return explored;
  }
}
