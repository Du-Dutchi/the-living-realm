/**
 * Hydrology: drainage, lakes and rivers.
 *
 * Uses the priority-flood algorithm (Barnes et al.) seeded from the ocean and
 * map border. Every land tile receives a downstream neighbour such that
 * following `flowTo` always reaches the sea — so rivers are guaranteed to be
 * continuous and never dead-end in a pit. Depressions are "filled"; where the
 * fill is deep enough a lake forms, and rivers flow through it to its outlet.
 */
import { MinHeap, NEIGHBOURS_4 } from './grid';

export interface DrainageResult {
  /** Downstream neighbour index, or -1 for ocean/border outlets. */
  readonly flowTo: Int32Array;
  /** Tile indices in flood order (downstream before upstream). */
  readonly order: Int32Array;
  /** Elevation with depressions filled to their spill level. */
  readonly filled: Float32Array;
}

export function computeDrainage(elevation: Float32Array, ocean: Uint8Array, width: number, height: number): DrainageResult {
  const size = width * height;
  const flowTo = new Int32Array(size).fill(-1);
  const filled = new Float32Array(elevation);
  const visited = new Uint8Array(size);
  const order = new Int32Array(size);
  const heap = new MinHeap(size);
  let orderCount = 0;

  for (let i = 0; i < size; i++) {
    const x = i % width;
    const y = (i - x) / width;
    const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
    if (ocean[i] === 1 || border) {
      visited[i] = 1;
      heap.push(i, elevation[i] as number);
    }
  }

  while (heap.size > 0) {
    const i = heap.pop();
    order[orderCount++] = i;
    const x = i % width;
    const y = (i - x) / width;
    const level = filled[i] as number;
    for (const [dx, dy] of NEIGHBOURS_4) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (visited[j] === 1) continue;
      visited[j] = 1;
      flowTo[j] = i;
      const e = elevation[j] as number;
      // Raise pits to the spill level so water can escape.
      filled[j] = e > level ? e : level;
      heap.push(j, filled[j] as number);
    }
  }

  return { flowTo, order, filled };
}

/** Marks inland depressions deep and large enough to hold a lake. */
export function detectLakes(
  elevation: Float32Array,
  filled: Float32Array,
  ocean: Uint8Array,
  width: number,
  height: number,
  minDepth: number,
  minSize: number,
): Uint8Array {
  const size = width * height;
  const candidate = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    if (ocean[i] === 0 && (filled[i] as number) - (elevation[i] as number) > minDepth) candidate[i] = 1;
  }

  const lake = new Uint8Array(size);
  const seen = new Uint8Array(size);
  const stack = new Int32Array(size);
  const component: number[] = [];
  for (let start = 0; start < size; start++) {
    if (candidate[start] === 0 || seen[start] === 1) continue;
    component.length = 0;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top > 0) {
      const i = stack[--top] as number;
      component.push(i);
      const x = i % width;
      const y = (i - x) / width;
      for (const [dx, dy] of NEIGHBOURS_4) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (candidate[j] === 0 || seen[j] === 1) continue;
        seen[j] = 1;
        stack[top++] = j;
      }
    }
    if (component.length >= minSize) for (const i of component) lake[i] = 1;
  }
  return lake;
}

/** Rain-weighted upstream area for every tile. */
export function computeFlowAccumulation(order: Int32Array, flowTo: Int32Array, rainfall: Float32Array): Float32Array {
  const accumulation = new Float32Array(rainfall);
  // Reverse flood order visits every tile before its downstream neighbour.
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k] as number;
    const downstream = flowTo[i] as number;
    if (downstream >= 0) accumulation[downstream] = (accumulation[downstream] as number) + (accumulation[i] as number);
  }
  return accumulation;
}
