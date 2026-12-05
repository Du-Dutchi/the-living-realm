/**
 * Where decorative props stand (graphics Phase 07): pure, seeded and
 * DOM-free, so placement and depletion are testable.
 *
 * Props are the trees, stumps, bushes, boulders, reeds and ground cover of
 * the dimetric map. They are drawn from what the simulation (or the
 * remembered map) says is on a tile and never feed back into it: a prop
 * blocks nothing and yields nothing. Each prop's position is fixed by the
 * tile's hash, so the landscape is the same every time it is seen. As a
 * forest is cut, its trees give way to stumps in a fixed order.
 */

/** Terrain codes (engine `Terrain`), kept local so this file stays dependency-free. */
const T = { DeepWater: 0, ShallowWater: 1, Sand: 2, Grassland: 3, FertileSoil: 4, Forest: 5, DenseForest: 6, Hills: 7, Mountain: 8, River: 9, Lake: 10 } as const;
/** Resource codes (engine `ResourceType`). */
const R = { None: 0, Timber: 1, Stone: 2, Iron: 3, WildFood: 4 } as const;

export type PropKind = 'broadleaf' | 'conifer' | 'stump' | 'bush' | 'berrybush' | 'boulder' | 'ironrock' | 'reeds' | 'tuft' | 'flowers' | 'stone' | 'fern';

export const PROP_VARIANTS: Readonly<Record<PropKind, number>> = {
  broadleaf: 3,
  conifer: 3,
  stump: 2,
  bush: 2,
  berrybush: 2,
  boulder: 3,
  ironrock: 2,
  reeds: 2,
  tuft: 3,
  flowers: 2,
  stone: 2,
  fern: 2,
};

export interface Prop {
  readonly kind: PropKind;
  readonly variant: number;
  /** Position inside the tile, 0..1 along tile x and y. */
  readonly u: number;
  readonly v: number;
  /** Size multiplier (about 0.8 – 1.2). */
  readonly scale: number;
}

export interface TileFacts {
  readonly terrain: number;
  readonly resource: number;
  /** Remaining over the most this tile has held (1 untouched … 0 used up). */
  readonly remaining: number;
  /** The tile was forest when first seen and has been cleared since. */
  readonly cleared: boolean;
  /** Water on a side (for reeds). */
  readonly nearWater: boolean;
  /** A road or footpath runs here (no ground cover on it). */
  readonly path: boolean;
}

/** How far (|u − ½| + |v − ½|) from a path tile's centre a prop must stand. */
export const PATH_CLEARANCE = 0.35;

/** Trees a full forest tile holds. */
export const TREES_PER_TILE = { forest: 4, dense: 6 } as const;

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Points spread over a tile without bunching (a jittered grid, shuffled by the hash). */
function spots(r: () => number, n: number, margin: number): Array<[number, number]> {
  const side = Math.ceil(Math.sqrt(n));
  const cells: Array<[number, number]> = [];
  for (let gy = 0; gy < side; gy++) for (let gx = 0; gx < side; gx++) cells.push([gx, gy]);
  for (let k = cells.length - 1; k > 0; k--) {
    const j = Math.floor(r() * (k + 1));
    [cells[k], cells[j]] = [cells[j] as [number, number], cells[k] as [number, number]];
  }
  const span = 1 - margin * 2;
  return cells.slice(0, n).map(([gx, gy]) => [margin + ((gx + 0.15 + r() * 0.7) / side) * span, margin + ((gy + 0.15 + r() * 0.7) / side) * span]);
}

/** The props of one tile, back to front. */
export function propsFor(tile: TileFacts, hash: number): Prop[] {
  const r = rng(hash ^ 0x5bd1e995);
  const out: Prop[] = [];
  const pick = (kind: PropKind): number => Math.floor(r() * PROP_VARIANTS[kind]);
  const forest = tile.terrain === T.Forest || tile.terrain === T.DenseForest;

  if (forest || tile.cleared) {
    const dense = tile.terrain === T.DenseForest;
    const full = dense ? TREES_PER_TILE.dense : TREES_PER_TILE.forest;
    const standing = forest ? (tile.resource === R.Timber ? Math.max(1, Math.ceil(full * Math.max(0, Math.min(1, tile.remaining)) - 1e-9)) : full) : 0;
    const coniferShare = dense ? 0.78 : 0.39;
    const places = spots(r, full, 0.14);
    // The order trees are felled in is fixed by the hash: later ones go first.
    places.forEach(([u, v], k) => {
      const conifer = r() < coniferShare;
      const scale = 0.76 + r() * 0.54;
      const variant = conifer ? pick('conifer') : pick('broadleaf');
      if (k < standing) out.push({ kind: conifer ? 'conifer' : 'broadleaf', variant, u, v, scale });
      else out.push({ kind: 'stump', variant: pick('stump'), u, v, scale: 0.9 + r() * 0.2 });
    });
    // Undergrowth: berry bushes where the forest has wild food (bare once picked).
    if (forest && tile.resource === R.WildFood) {
      const ripe = tile.remaining > 0.02;
      for (const [u, v] of spots(r, 2, 0.2)) out.push({ kind: ripe ? 'berrybush' : 'bush', variant: pick(ripe ? 'berrybush' : 'bush'), u, v, scale: 0.8 + r() * 0.3 });
    } else if (forest && r() < 0.6) {
      const [u, v] = spots(r, 1, 0.2)[0] as [number, number];
      const kind = r() < 0.62 ? 'fern' : 'bush';
      out.push({ kind, variant: pick(kind), u, v, scale: 0.8 + r() * 0.3 });
    }
  } else if (tile.resource === R.WildFood) {
    // Berry bushes: picked clean they stay, bare, until they regrow.
    const ripe = tile.remaining > 0.02;
    for (const [u, v] of spots(r, 3, 0.18)) out.push({ kind: ripe ? 'berrybush' : 'bush', variant: pick(ripe ? 'berrybush' : 'bush'), u, v, scale: 0.85 + r() * 0.3 });
  } else if (tile.resource === R.Stone || tile.resource === R.Iron) {
    // Boulders shrink in number as the deposit is quarried; a little rubble always remains.
    const kind: PropKind = tile.resource === R.Iron ? 'ironrock' : 'boulder';
    const n = Math.max(1, Math.ceil(3 * Math.max(0, Math.min(1, tile.remaining))));
    for (const [u, v] of spots(r, 3, 0.2).slice(0, n)) out.push({ kind, variant: pick(kind), u, v, scale: 0.8 + r() * 0.4 });
    if (n < 3) out.push({ kind: 'stone', variant: pick('stone'), u: 0.5 + (r() - 0.5) * 0.3, v: 0.5 + (r() - 0.5) * 0.3, scale: 1 });
  } else if (!tile.path) {
    // Ground cover: sparse, by terrain.
    if (tile.nearWater && (tile.terrain === T.Grassland || tile.terrain === T.Sand || tile.terrain === T.FertileSoil) && r() < 0.7) {
      for (const [u, v] of spots(r, 1 + Math.floor(r() * 2), 0.12)) out.push({ kind: 'reeds', variant: pick('reeds'), u, v, scale: 0.8 + r() * 0.4 });
    }
    if (tile.terrain === T.Grassland || tile.terrain === T.FertileSoil) {
      if (r() < 0.69) out.push({ kind: 'tuft', variant: pick('tuft'), u: 0.12 + r() * 0.76, v: 0.12 + r() * 0.76, scale: 0.64 + r() * 0.58 });
      if (r() < 0.13) out.push({ kind: 'flowers', variant: pick('flowers'), u: 0.15 + r() * 0.7, v: 0.15 + r() * 0.7, scale: 0.75 + r() * 0.37 });
      if (r() < 0.06) out.push({ kind: 'bush', variant: pick('bush'), u: 0.2 + r() * 0.6, v: 0.2 + r() * 0.6, scale: 0.7 + r() * 0.3 });
    } else if (tile.terrain === T.Hills) {
      if (r() < 0.5) out.push({ kind: 'stone', variant: pick('stone'), u: 0.2 + r() * 0.6, v: 0.2 + r() * 0.6, scale: 0.8 + r() * 0.4 });
      if (r() < 0.35) out.push({ kind: 'tuft', variant: pick('tuft'), u: 0.2 + r() * 0.6, v: 0.2 + r() * 0.6, scale: 0.8 + r() * 0.3 });
    } else if (tile.terrain === T.Sand && r() < 0.2) {
      out.push({ kind: 'stone', variant: pick('stone'), u: 0.2 + r() * 0.6, v: 0.2 + r() * 0.6, scale: 0.6 + r() * 0.3 });
    }
  }
  // A road or footpath keeps its middle clear: only props off to the sides stay.
  const kept = tile.path ? out.filter((p) => Math.abs(p.u - 0.5) + Math.abs(p.v - 0.5) > PATH_CLEARANCE) : out;
  // Back to front: larger u + v stands nearer the camera.
  return kept.sort((a, b) => a.u + a.v - (b.u + b.v));
}

/** Terrains that never carry props (water, rock faces). */
export function isPropless(terrain: number): boolean {
  return terrain === T.DeepWater || terrain === T.ShallowWater || terrain === T.River || terrain === T.Lake || terrain === T.Mountain;
}

/** Terrains that count as water for reeds. */
export function isWater(terrain: number): boolean {
  return terrain === T.ShallowWater || terrain === T.River || terrain === T.Lake;
}
