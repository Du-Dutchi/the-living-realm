/**
 * Tile change log: a ring buffer of tile indices whose appearance may have
 * changed (terrain, resource, path, explored or visible state). Renderers keep
 * a cursor and read only what changed since, instead of scanning the whole
 * map. If a reader falls more than CAPACITY changes behind it is told to do a
 * full refresh.
 *
 * Transient: not part of saved state (a loaded game starts with an empty log
 * and renderers do one full refresh).
 */
export class TileChangeLog {
  static readonly CAPACITY = 1 << 16;
  private readonly ring = new Int32Array(TileChangeLog.CAPACITY);
  /** Total changes ever pushed (the next write position, unwrapped). */
  private head = 0;

  /** Records that tile `index` changed. */
  push(index: number): void {
    this.ring[this.head & (TileChangeLog.CAPACITY - 1)] = index;
    this.head++;
  }

  /** Current position; pass to `since` later. */
  get cursor(): number {
    return this.head;
  }

  /**
   * Changes after `cursor`, de-duplicated. `overflow` means the reader fell
   * too far behind and must refresh everything.
   */
  since(cursor: number): { readonly indices: number[]; readonly cursor: number; readonly overflow: boolean } {
    if (this.head - cursor > TileChangeLog.CAPACITY || cursor > this.head) return { indices: [], cursor: this.head, overflow: true };
    const seen = new Set<number>();
    for (let k = cursor; k < this.head; k++) seen.add(this.ring[k & (TileChangeLog.CAPACITY - 1)] as number);
    return { indices: [...seen], cursor: this.head, overflow: false };
  }
}
