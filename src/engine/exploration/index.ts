/**
 * Exploration module.
 *
 * The realm only knows the land its citizens have seen. `explored` marks
 * known tiles; citizens reveal a small radius as they walk (scouts see
 * further). Work tasks are only posted on explored tiles, so exploring is how
 * a settlement discovers more forest, stone and food.
 *
 * Later: discovery events, expansion proposals for new settlements.
 */
import { AI } from '../config/balance';
import type { Rng } from '../core/rng';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import { inBounds, type TilePoint, type WorldMap } from '../world/WorldMap';

export interface ExplorationState {
  readonly world: WorldMap;
  readonly explored: Uint8Array;
  /** Bumped whenever terrain, resources or exploration change (renderers diff on it). */
  mapRevision: number;
}

/** Reveals a circle of tiles. Returns the number of newly explored tiles. */
export function revealAround(state: ExplorationState, cx: number, cy: number, radius: number): number {
  const { world, explored } = state;
  let revealed = 0;
  const r2 = radius * radius;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (!inBounds(world, x, y)) continue;
      const i = y * world.width + x;
      if (explored[i] === 1) continue;
      explored[i] = 1;
      revealed++;
    }
  }
  if (revealed > 0) state.mapRevision++;
  return revealed;
}

export function isExplored(state: ExplorationState, x: number, y: number): boolean {
  return inBounds(state.world, x, y) && state.explored[y * state.world.width + x] === 1;
}

function unexploredAround(state: ExplorationState, cx: number, cy: number, radius: number): number {
  let count = 0;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (inBounds(state.world, x, y) && state.explored[y * state.world.width + x] === 0) count++;
    }
  }
  return count;
}

/** Fraction (0..1) of tiles within the exploration radius of `home` still unexplored. */
export function frontierFraction(state: ExplorationState, home: TilePoint, radius: number = AI.EXPLORE_RADIUS): number {
  let total = 0;
  let unknown = 0;
  // Sample every 4th tile: plenty accurate, 16× cheaper.
  for (let y = home.y - radius; y <= home.y + radius; y += 4) {
    for (let x = home.x - radius; x <= home.x + radius; x += 4) {
      if (!inBounds(state.world, x, y)) continue;
      total++;
      if (state.explored[y * state.world.width + x] === 0) unknown++;
    }
  }
  return total === 0 ? 0 : unknown / total;
}

/**
 * Picks somewhere worth scouting: a known, walkable tile on the edge of the
 * unknown, within the exploration radius of home. Deterministic given the RNG.
 */
export function pickExploreTarget(
  state: ExplorationState,
  from: TilePoint,
  home: TilePoint,
  rng: Rng,
  samples = 24,
): TilePoint | null {
  let best: TilePoint | null = null;
  let bestScore = 0;
  for (let s = 0; s < samples; s++) {
    const angle = rng.next() * Math.PI * 2;
    const dist = AI.EXPLORE_MIN_DISTANCE + rng.next() * (AI.EXPLORE_RADIUS - AI.EXPLORE_MIN_DISTANCE);
    const x = Math.round(home.x + Math.cos(angle) * dist);
    const y = Math.round(home.y + Math.sin(angle) * dist);
    if (!inBounds(state.world, x, y)) continue;
    const terrain = state.world.terrain[y * state.world.width + x] as Terrain;
    if (!TERRAIN_INFO[terrain].walkable || terrain === Terrain.River) continue;
    const unknown = unexploredAround(state, x, y, AI.SCOUT_VISION_RADIUS);
    if (unknown === 0) continue;
    // Prefer lots of unknown nearby, not too far from where the scout stands.
    const score = unknown / (1 + Math.hypot(x - from.x, y - from.y) / 30);
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best;
}
