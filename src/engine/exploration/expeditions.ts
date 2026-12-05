/**
 * Expeditions: autonomous scouting.
 *
 * The map is divided into square regions (EXPLORATION.REGION_SIZE). Each
 * region keeps a count of its unexplored tiles, maintained incrementally as
 * tiles are explored. Every EXPEDITION_PLANNER_INTERVAL ticks the planner —
 * if the Exploration policy allows any expeditions, it isn't winter and there
 * is food for rations — picks the most worthwhile regions and posts a scout
 * task for each, aimed at a known, walkable tile on the edge of the unknown:
 *
 *   value = unexplored share × 1/(1 + distance/40) × 1/(1 + danger/DANGER_HALF)
 *
 * where danger is the share of the region's known tiles that are impassable
 * or rivers, and regions beyond MAX_RANGE (rations run out) are skipped.
 *
 * A scout (see citizens/actions.ts) collects rations, walks to the frontier,
 * surveys the region in legs, eats rations and drinks from rivers in the
 * field, turns for home when supplies, health or warmth run low or time runs
 * out, and shares what they found on returning.
 */
import { EXPLORATION, TIME } from '../config/balance';
import { tickToCalendar } from '../core/calendar';
import type { SimulationState } from '../core/types';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import type { TilePoint } from '../world/WorldMap';
import type { VisibilityMap } from './visibility';

export interface RegionGrid {
  readonly size: number;
  readonly cols: number;
  readonly rows: number;
  /** Unexplored tiles per region (kept up to date as tiles are explored). */
  readonly unexplored: Uint16Array;
  /** Tiles per region (edge regions are smaller). */
  readonly area: Uint16Array;
}

export function createRegionGrid(width: number, height: number, explored: Uint8Array): RegionGrid {
  const size = EXPLORATION.REGION_SIZE;
  const cols = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const unexplored = new Uint16Array(cols * rows);
  const area = new Uint16Array(cols * rows);
  for (let i = 0; i < width * height; i++) {
    const r = regionOf(i, width, size, cols);
    area[r] = (area[r] as number) + 1;
    if (explored[i] === 0) unexplored[r] = (unexplored[r] as number) + 1;
  }
  return { size, cols, rows, unexplored, area };
}

export function regionOf(i: number, width: number, size: number, cols: number): number {
  return Math.floor(Math.floor(i / width) / size) * cols + Math.floor((i % width) / size);
}

export function regionCentre(g: RegionGrid, r: number): TilePoint {
  return { x: (r % g.cols) * g.size + g.size / 2, y: Math.floor(r / g.cols) * g.size + g.size / 2 };
}

/** Expeditions the Exploration policy allows at once; a small settlement can spare few scouts. */
export function expeditionLimit(weight: number, population: number): number {
  if (weight <= 0.02) return 0;
  const spare = Math.max(1, Math.floor(population / EXPLORATION.POP_PER_SCOUT));
  return Math.max(1, Math.min(EXPLORATION.MAX_EXPEDITIONS, spare, Math.round(EXPLORATION.EXPEDITIONS_PER_WEIGHT * weight)));
}

export function expeditionSeason(tick: number): boolean {
  return EXPLORATION.WINTER_EXPEDITIONS || tickToCalendar(tick).seasonIndex !== 3;
}

/** Scouts react to growth in sight without using information from under fog. */
export function isVisibleVineGrowth(state: SimulationState, visibility: Pick<VisibilityMap, 'isVisible'>, i: number): boolean {
  return state.redOnes.vines.has(i) && !state.redOnes.retracting.has(i) && visibility.isVisible(i);
}

/** Share of a region's known tiles that are impassable or rivers. */
function regionDanger(state: SimulationState, g: RegionGrid, r: number): number {
  const { world, explored } = state;
  const x0 = (r % g.cols) * g.size;
  const y0 = Math.floor(r / g.cols) * g.size;
  let known = 0;
  let bad = 0;
  for (let y = y0; y < Math.min(world.height, y0 + g.size); y += 2) {
    for (let x = x0; x < Math.min(world.width, x0 + g.size); x += 2) {
      const i = y * world.width + x;
      if (explored[i] !== 1) continue;
      known++;
      const t = world.terrain[i] as Terrain;
      if (!TERRAIN_INFO[t].walkable || t === Terrain.River) bad++;
    }
  }
  return known === 0 ? 0 : bad / known;
}

export interface RegionChoice {
  readonly region: number;
  readonly value: number;
  readonly target: TilePoint;
}

/**
 * A known, walkable land tile next to unexplored land, as close as possible to
 * the region's centre (searched within the region and a margin around it).
 */
export function frontierTile(state: SimulationState, g: RegionGrid, r: number, visibility: Pick<VisibilityMap, 'isVisible'>): TilePoint | null {
  const { world, explored } = state;
  const centre = regionCentre(g, r);
  const margin = g.size;
  let best: TilePoint | null = null;
  let bestD = Infinity;
  const x0 = Math.max(1, (r % g.cols) * g.size - margin);
  const y0 = Math.max(1, Math.floor(r / g.cols) * g.size - margin);
  const x1 = Math.min(world.width - 2, x0 + g.size + margin * 2);
  const y1 = Math.min(world.height - 2, y0 + g.size + margin * 2);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * world.width + x;
      if (explored[i] !== 1 || isVisibleVineGrowth(state, visibility, i)) continue;
      const t = world.terrain[i] as Terrain;
      if (!TERRAIN_INFO[t].walkable || TERRAIN_INFO[t].isWater) continue;
      if (explored[i - 1] === 1 && explored[i + 1] === 1 && explored[i - world.width] === 1 && explored[i + world.width] === 1) continue;
      const d = (x - centre.x) ** 2 + (y - centre.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/** Regions worth an expedition from `home`, best first (excluding `skip`). */
export function rankRegions(state: SimulationState, g: RegionGrid, home: TilePoint, skip: ReadonlySet<number>, tick: number): RegionChoice[] {
  const choices: RegionChoice[] = [];
  for (let r = 0; r < g.cols * g.rows; r++) {
    if (skip.has(r) || (state.exploration.regionCooldown[r] ?? -1) > tick) continue;
    const unknown = (g.unexplored[r] as number) / Math.max(1, g.area[r] as number);
    if (unknown < 0.05) continue;
    const c = regionCentre(g, r);
    const d = Math.hypot(c.x - home.x, c.y - home.y);
    if (d > EXPLORATION.MAX_RANGE) continue;
    const danger = regionDanger(state, g, r);
    const value = unknown * (1 / (1 + d / 40)) * (1 / (1 + danger / EXPLORATION.DANGER_HALF));
    choices.push({ region: r, value, target: c });
  }
  choices.sort((a, b) => b.value - a.value || a.region - b.region);
  return choices;
}

/**
 * Next survey waypoint for a scout inside its region: the frontier tile there
 * with the most unknown around it, at least a few tiles from where they stand.
 */
export function nextSurveyPoint(state: SimulationState, g: RegionGrid, r: number, from: TilePoint, visibility: Pick<VisibilityMap, 'isVisible'>): TilePoint | null {
  const { world, explored } = state;
  const x0 = Math.max(1, (r % g.cols) * g.size - 4);
  const y0 = Math.max(1, Math.floor(r / g.cols) * g.size - 4);
  const x1 = Math.min(world.width - 2, x0 + g.size + 8);
  const y1 = Math.min(world.height - 2, y0 + g.size + 8);
  let best: TilePoint | null = null;
  let bestScore = 0;
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const i = y * world.width + x;
      if (explored[i] !== 1 || isVisibleVineGrowth(state, visibility, i)) continue;
      const t = world.terrain[i] as Terrain;
      if (!TERRAIN_INFO[t].walkable || TERRAIN_INFO[t].isWater) continue;
      const d = Math.hypot(x - from.x, y - from.y);
      if (d < 4) continue;
      let unknown = 0;
      for (let dy = -6; dy <= 6; dy += 2) {
        for (let dx = -6; dx <= 6; dx += 2) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < world.width && yy < world.height && explored[yy * world.width + xx] === 0) unknown++;
        }
      }
      if (unknown === 0) continue;
      const score = unknown / (1 + d / 20);
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best;
}

/** Persistent exploration bookkeeping (saved). */
export interface ExplorationState {
  /** Region → tick until which it is not targeted (unreachable). */
  readonly regionCooldown: Record<number, number>;
  /** Expeditions sent out and come back, for the panel. */
  expeditionsSent: number;
  expeditionsReturned: number;
}

export function createExplorationState(): ExplorationState {
  return { regionCooldown: {}, expeditionsSent: 0, expeditionsReturned: 0 };
}

export const EXPEDITION_MAX_TICKS = EXPLORATION.MAX_EXPEDITION_DAYS * TIME.TICKS_PER_DAY;
