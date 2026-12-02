/** Grid utilities shared by world generation and analysis. Pure and allocation-light. */

export const UNREACHED = 0xffff;

/** 4-neighbour offsets (dx, dy). Orthogonal only, so rivers stay edge-connected. */
export const NEIGHBOURS_4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * Multi-source breadth-first distance (in tiles, 4-neighbour) from every tile
 * where `isSource(i)` holds. Unreached tiles get UNREACHED (65535).
 */
export function distanceField(width: number, height: number, isSource: (i: number) => boolean): Uint16Array {
  const size = width * height;
  const dist = new Uint16Array(size).fill(UNREACHED);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < size; i++) {
    if (isSource(i)) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++] as number;
    const x = i % width;
    const y = (i - x) / width;
    const next = (dist[i] as number) + 1;
    for (const [dx, dy] of NEIGHBOURS_4) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if ((dist[j] as number) <= next) continue;
      dist[j] = next;
      queue[tail++] = j;
    }
  }
  return dist;
}

/** Value at quantile q (0..1) of the given values. */
export function quantile(values: ArrayLike<number>, q: number): number {
  if (values.length === 0) return 0;
  const sorted = Float64Array.from(values).sort();
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))));
  return sorted[idx] as number;
}

/** Binary min-heap of tile indices keyed by priority. Deterministic ordering for equal keys is by insertion pattern. */
export class MinHeap {
  private readonly items: Int32Array;
  private readonly keys: Float64Array;
  private count = 0;

  constructor(capacity: number) {
    this.items = new Int32Array(capacity);
    this.keys = new Float64Array(capacity);
  }

  get size(): number {
    return this.count;
  }

  push(item: number, key: number): void {
    let i = this.count++;
    this.items[i] = item;
    this.keys[i] = key;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((this.keys[parent] as number) <= key) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  /** Removes and returns the item with the smallest key. Caller checks size first. */
  pop(): number {
    const top = this.items[0] as number;
    const last = --this.count;
    if (last > 0) {
      this.items[0] = this.items[last] as number;
      this.keys[0] = this.keys[last] as number;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < last && (this.keys[l] as number) < (this.keys[smallest] as number)) smallest = l;
        if (r < last && (this.keys[r] as number) < (this.keys[smallest] as number)) smallest = r;
        if (smallest === i) break;
        this.swap(i, smallest);
        i = smallest;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const item = this.items[a] as number;
    const key = this.keys[a] as number;
    this.items[a] = this.items[b] as number;
    this.keys[a] = this.keys[b] as number;
    this.items[b] = item;
    this.keys[b] = key;
  }
}

/** Summed-area table for O(1) rectangle sums. */
export class IntegralImage {
  private readonly table: Float64Array;
  private readonly stride: number;

  constructor(
    private readonly width: number,
    private readonly height: number,
    value: (i: number) => number,
  ) {
    this.stride = width + 1;
    this.table = new Float64Array((width + 1) * (height + 1));
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      for (let x = 0; x < width; x++) {
        rowSum += value(y * width + x);
        this.table[(y + 1) * this.stride + x + 1] = (this.table[y * this.stride + x + 1] as number) + rowSum;
      }
    }
  }

  /** Sum over the square of the given radius around (cx, cy), clipped to the map. */
  sumAround(cx: number, cy: number, radius: number): number {
    const x0 = Math.max(0, cx - radius);
    const y0 = Math.max(0, cy - radius);
    const x1 = Math.min(this.width, cx + radius + 1);
    const y1 = Math.min(this.height, cy + radius + 1);
    if (x1 <= x0 || y1 <= y0) return 0;
    const t = this.table;
    const s = this.stride;
    return (
      (t[y1 * s + x1] as number) - (t[y0 * s + x1] as number) - (t[y1 * s + x0] as number) + (t[y0 * s + x0] as number)
    );
  }
}
