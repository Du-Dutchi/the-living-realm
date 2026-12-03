/**
 * Terrain transitions for the dimetric map (graphics Phase 03). Pure rules,
 * no drawing: which fringe tile, if any, a tile shows along each of its four
 * edges, so neighbouring terrains blend instead of meeting in hard diamonds.
 *
 * Terrains rank by how far they spread over a neighbour (water lowest,
 * rock highest). Along a shared edge only the LOWER-ranked tile shows a
 * fringe — the higher terrain's ground fading in from that edge — so a
 * boundary is drawn once. Water bordering land shows a shoreline (wet bank
 * and foam) instead, kept narrow so banks follow the logical water tiles.
 * Purely visual: the simulation's terrain, collision and resources are
 * never consulted or changed beyond reading the terrain type.
 */
import { Terrain } from '../../engine';
import { FOG_MEMORY_INDEX } from './tileset';

/** Edge directions of a dimetric diamond and the neighbour across each (tile-space offset). */
export const EDGE_DIRS = [
  { name: 'ne', dx: 0, dy: -1 },
  { name: 'se', dx: 1, dy: 0 },
  { name: 'sw', dx: 0, dy: 1 },
  { name: 'nw', dx: -1, dy: 0 },
] as const;

export const TRANSITION_VARIANTS = 2;

/** Blend classes, lowest spreads least. */
const CLASS: Readonly<Record<Terrain, number>> = {
  [Terrain.DeepWater]: 0,
  [Terrain.ShallowWater]: 1,
  [Terrain.River]: 1,
  [Terrain.Lake]: 1,
  [Terrain.Sand]: 2,
  [Terrain.FertileSoil]: 3,
  [Terrain.Grassland]: 4,
  [Terrain.Hills]: 5,
  [Terrain.Forest]: 6,
  [Terrain.DenseForest]: 6,
  [Terrain.Mountain]: 7,
};

/** The terrain whose ground a fringe of each kind is painted from (kinds 0–6 = classes 1–7); kind 7 is the shoreline. */
export const FRINGE_SOURCES: readonly Terrain[] = [
  Terrain.ShallowWater,
  Terrain.Sand,
  Terrain.FertileSoil,
  Terrain.Grassland,
  Terrain.Hills,
  Terrain.Forest,
  Terrain.Mountain,
];
export const SHORE_KIND = FRINGE_SOURCES.length;
export const FRINGE_KINDS = SHORE_KIND + 1;

/**
 * Corners, one per edge layer: the corner at the START of each edge going
 * clockwise (N for NE, E for SE, S for SW, W for NW), with the diagonal
 * neighbour across it. A corner fringe is only used where neither edge
 * meeting at that corner has a fringe — so it can share that edge's layer.
 */
export const CORNERS = [
  { name: 'n', dx: -1, dy: -1, edges: [0, 3] },
  { name: 'e', dx: 1, dy: -1, edges: [0, 1] },
  { name: 's', dx: 1, dy: 1, edges: [1, 2] },
  { name: 'w', dx: -1, dy: 1, edges: [2, 3] },
] as const;

/** First transition tile in the dimetric tileset (after the shared classic layout). */
export const TRANSITION_BASE = FOG_MEMORY_INDEX + 1;
const EDGE_TILES = FRINGE_KINDS * EDGE_DIRS.length * TRANSITION_VARIANTS;
export const TRANSITION_TILES = EDGE_TILES * 2;

export function terrainClass(t: number): number {
  return CLASS[t as Terrain] ?? 4;
}

export function isWaterClass(c: number): boolean {
  return c <= 1;
}

/** Tileset index of a fringe tile. */
export function transitionTileIndex(kind: number, dir: number, variant: number): number {
  return TRANSITION_BASE + (kind * EDGE_DIRS.length + dir) * TRANSITION_VARIANTS + (variant % TRANSITION_VARIANTS);
}

/** Tileset index of a corner fringe. */
export function cornerTileIndex(kind: number, corner: number, variant: number): number {
  return TRANSITION_BASE + EDGE_TILES + (kind * CORNERS.length + corner) * TRANSITION_VARIANTS + (variant % TRANSITION_VARIANTS);
}

function fringeKind(own: number, other: number): number {
  const a = terrainClass(own);
  const b = terrainClass(other);
  if (b <= a) return -1;
  return isWaterClass(a) && !isWaterClass(b) ? SHORE_KIND : b - 1;
}

/**
 * What edge layer `dir` shows at tile (x, y): the edge fringe if the
 * neighbour across that edge spreads over this tile; otherwise a corner
 * fringe if only the diagonal neighbour at that edge's corner does (an
 * outer corner, which would otherwise stay a hard step); else −1.
 * `terrainAt` returns −1 off the map.
 */
export function fringeAt(terrainAt: (x: number, y: number) => number, x: number, y: number, dir: number, hash: number): number {
  const own = terrainAt(x, y);
  const e = EDGE_DIRS[dir];
  const c = CORNERS[dir];
  if (own < 0 || !e || !c) return -1;
  const across = terrainAt(x + e.dx, y + e.dy);
  if (across >= 0) {
    const edge = transitionIndex(own, across, dir, hash);
    if (edge >= 0) return edge;
  }
  const diag = terrainAt(x + c.dx, y + c.dy);
  if (diag < 0) return -1;
  const kind = fringeKind(own, diag);
  if (kind < 0) return -1;
  for (const d of c.edges) {
    const n = EDGE_DIRS[d];
    const t = n ? terrainAt(x + n.dx, y + n.dy) : -1;
    if (t >= 0 && fringeKind(own, t) >= 0) return -1;
  }
  return cornerTileIndex(kind, dir, hash >>> 3);
}

/**
 * The fringe a tile of terrain `own` shows along edge `dir` facing terrain
 * `neighbour`, or −1 for none. `hash` picks a variant deterministically.
 */
export function transitionIndex(own: number, neighbour: number, dir: number, hash: number): number {
  const kind = fringeKind(own, neighbour);
  return kind < 0 ? -1 : transitionTileIndex(kind, dir, hash >>> 3);
}
