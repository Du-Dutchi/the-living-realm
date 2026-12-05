/**
 * Site selection: where should a new building go?
 *
 * Every explored tile within SEARCH_RADIUS of the communal hall is tried as a
 * footprint centre. Hard constraints reject unusable sites (terrain, slope,
 * resources in the way, overlap, spacing, no reachable door, unmet terrain
 * requirements). Surviving sites are scored on eight criteria:
 *
 *   terrain         build suitability (farms: fertility) of the footprint
 *   resources       what the building needs nearby (timber, stone, soil, groundwater)
 *   cluster         nearness to related buildings (houses by the hall and wells,
 *                   granaries by farms…); "avoid" neighbours (quarry noise) penalise
 *   distance        travel distance to the hall
 *   space           free land around the footprint (room to grow, no choke points)
 *   risk            flooding next to rivers and lakes, building on hills
 *   infrastructure  footpaths near the door; wells within reach of houses
 *   symmetry        footprint edges or centre lines in line with nearby buildings,
 *                   and a twin of the same type mirrored across the hall
 *   accessibility   (hard) the door tile must be reachable from the hall
 *
 * Symmetry carries real weight, so settlements grow in orderly rows and
 * mirrored pairs about the hall, while related buildings still gather into
 * clusters. Farms join field to field in groups of up to four (a fifth would
 * crowd the land, so it keeps a tile's gap). A small random term breaks
 * near-ties differently from game to game.
 */
import {
  isOpenGate,
  BUILDING_DEFS,
  accessCandidates,
  buildingCentre,
  edgesTouch,
  farmGroup,
  buildingFootprint,
  type Building,
  type BuildingType,
  type BuildingRotation,
} from '../buildings';
import { PLANNING } from '../config/balance';
import type { Rng } from '../core/rng';
import type { SimulationState, WorldAnalysis } from '../core/types';
import { isPreparedByPath, PathLevel } from '../infrastructure';
import { RESOURCE_FOR_CATEGORY, ResourceType } from '../resources';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import type { TilePoint } from '../world/WorldMap';

export type SiteFactors = Record<'terrain' | 'resources' | 'cluster' | 'distance' | 'space' | 'risk' | 'infrastructure' | 'symmetry', number>;

export interface SiteScore {
  readonly centre: TilePoint;
  /** Top-left of the footprint. */
  readonly origin: TilePoint;
  readonly access: TilePoint;
  readonly score: number;
  readonly factors: SiteFactors;
}

/** Everything the evaluator needs, computed once per planning pass. */
export interface SiteContext {
  readonly state: SimulationState;
  readonly analysis: WorldAnalysis;
  readonly settlementId: number;
  readonly hallCentre: TilePoint;
  /** Existing and planned buildings (all stages). */
  readonly buildings: readonly Building[];
  /** 1 = reachable on foot from the hall door. */
  readonly reachable: Uint8Array;
  /** Search radius: a settlement spreads further out as it grows. */
  readonly radius: number;
}

/** Tiles from the hall the planner searches: wider as the population grows. */
export function searchRadius(state: SimulationState, settlementId: number): number {
  let pop = 0;
  for (const c of state.citizens) if (c.settlementId === settlementId) pop++;
  const beyond = Math.max(0, pop - PLANNING.SEARCH_GROWTH_FROM);
  return PLANNING.SEARCH_RADIUS + Math.min(PLANNING.SEARCH_GROWTH_MAX, Math.floor(beyond / PLANNING.SEARCH_GROWTH_PER));
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function octile(a: TilePoint, b: TilePoint): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

/** Free tiles between two rectangles (Chebyshev gap; 0 = touching). */
export function rectGap(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): number {
  const gx = Math.max(a.x - (b.x + b.width), b.x - (a.x + a.width), -1);
  const gy = Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height), -1);
  return Math.max(gx, gy);
}

/** Flood fill (4-neighbour) of walkable, unoccupied land from the hall door, within a box. */
export function reachableFrom(state: SimulationState, start: TilePoint, radius: number, canPass = (id: number) => isOpenGate(state.buildings, id)): Uint8Array {
  const { world, occupancy } = state;
  const mask = new Uint8Array(world.width * world.height);
  const x0 = Math.max(0, start.x - radius);
  const x1 = Math.min(world.width - 1, start.x + radius);
  const y0 = Math.max(0, start.y - radius);
  const y1 = Math.min(world.height - 1, start.y + radius);
  const queue: number[] = [start.y * world.width + start.x];
  mask[queue[0] as number] = 1;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head] as number;
    const x = i % world.width;
    const y = (i - x) / world.width;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
      const j = ny * world.width + nx;
      const id = occupancy[j] ?? 0;
      if (mask[j] === 1 || (id !== 0 && !canPass(id)) || !Number.isFinite(world.moveCost[j] as number)) continue;
      mask[j] = 1;
      queue.push(j);
    }
  }
  return mask;
}

/** `radius` overrides the planner's search radius (the player's build range). */
export function createSiteContext(state: SimulationState, analysis: WorldAnalysis, settlementId: number, radius = searchRadius(state, settlementId)): SiteContext | null {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const hall = state.buildings.find((b) => b.id === settlement?.storageBuildingId);
  if (!settlement || !hall?.access) return null;
  return {
    state,
    analysis,
    settlementId,
    hallCentre: buildingCentre(hall),
    buildings: state.buildings,
    reachable: reachableFrom(state, hall.access, radius + 12),
    radius,
  };
}

/** Nearby explored resources that will remain after clearing the building footprint. */
export function resourceNear(ctx: SiteContext, centre: TilePoint, category: 'wood' | 'stone', radius: number, footprint: Pick<Building, 'x' | 'y' | 'width' | 'height'>): number {
  const { world, explored } = ctx.state;
  const type = RESOURCE_FOR_CATEGORY[category];
  let total = 0;
  for (let y = Math.max(0, centre.y - radius); y <= Math.min(world.height - 1, centre.y + radius); y++) {
    for (let x = Math.max(0, centre.x - radius); x <= Math.min(world.width - 1, centre.x + radius); x++) {
      if (x >= footprint.x && x < footprint.x + footprint.width && y >= footprint.y && y < footprint.y + footprint.height) continue;
      const i = y * world.width + x;
      if (world.resource[i] !== type || explored[i] !== 1) continue;
      if ((x - centre.x) ** 2 + (y - centre.y) ** 2 > radius * radius) continue;
      total += world.resourceAmount[i] as number;
    }
  }
  return total;
}

/**
 * Scores a footprint centred on `centre`, or returns null if the site breaks
 * a hard constraint. Pure apart from reading state; `jitter` is added as-is.
 * `limitFarmGroups`: the planner never grows a farm group past
 * FARM_GROUP_MAX; the player may (and pays the crowding penalty).
 */
export function evaluateSite(ctx: SiteContext, type: BuildingType, centre: TilePoint, jitter = 0, limitFarmGroups = true, rotation: BuildingRotation = 0): SiteScore | null {
  const { state } = ctx;
  const { world, occupancy, explored, roads } = state;
  const def = BUILDING_DEFS[type];
  const rect = { ...buildingFootprint(def, centre, rotation), rotation };
  const origin = { x: rect.x, y: rect.y };
  const req = def.terrain;

  // ── Hard constraints on the footprint ──
  let suitability = 0;
  let fertility = 0;
  let moisture = 0;
  let hills = 0;
  let onPath = 0;
  let floodRisk = 0;
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      if (x < 1 || y < 1 || x >= world.width - 1 || y >= world.height - 1) return null;
      const i = y * world.width + x;
      const terrain = world.terrain[i] as Terrain;
      if (explored[i] !== 1 || occupancy[i] !== 0 || state.redOnes.vines.has(i)) return null;
      const prepared = isPreparedByPath(state, i);
      const ground = world.buildSuitability[i] as number;
      if (!prepared) {
        if (world.resource[i] !== ResourceType.None && world.resource[i] !== ResourceType.WildFood) return null;
        if (!TERRAIN_INFO[terrain].walkable || !req.allowed.includes(terrain) || ground < req.minSuitability) return null;
      }
      suitability += prepared ? Math.max(ground, req.minSuitability) : ground;
      fertility += world.fertility[i] as number;
      moisture += world.moisture[i] as number;
      if (terrain === Terrain.Hills) hills++;
      if ((roads.level[i] as number) >= PathLevel.Footpath) onPath++;
      const water = ctx.analysis.freshWaterDistance[i] as number;
      if (water <= 1) floodRisk = Math.max(floodRisk, 0.6);
      else if (water <= 2) floodRisk = Math.max(floodRisk, 0.3);
    }
  }
  const area = rect.width * rect.height;
  fertility /= area;
  moisture /= area;
  if (req.minFertility !== undefined && fertility < req.minFertility) return null;
  if (req.minMoisture !== undefined && moisture < req.minMoisture) return null;

  // Spacing from every other building (planned ones too); fields may abut fields.
  let nearestAffinity = Infinity;
  let avoidPenalty = 0;
  for (const b of ctx.buildings) {
    const gap = rectGap(rect, b);
    const bothFarms = type === 'farm' && b.type === 'farm';
    if (gap < (bothFarms ? 0 : PLANNING.SITE_SPACING)) return null;
    if (b.access && b.access.x >= rect.x && b.access.x < rect.x + rect.width && b.access.y >= rect.y && b.access.y < rect.y + rect.height) {
      return null; // would bury another building's door
    }
    if (b.settlementId !== ctx.settlementId) continue;
    if (def.affinity.includes(b.type)) nearestAffinity = Math.min(nearestAffinity, Math.max(0, gap));
    if (def.avoid.includes(b.type) && gap < 6) avoidPenalty = Math.max(avoidPenalty, 1 - gap / 6);
  }

  // Farms: fields touching edge to edge form a group; never let one grow past the best size.
  let farmGroupSize = 0;
  if (type === 'farm') {
    const farms = ctx.buildings.filter((b) => b.type === 'farm' && b.settlementId === ctx.settlementId);
    const touching = farms.filter((b) => edgesTouch(rect, b));
    if (touching.length > 0) {
      const joined = new Set(touching);
      for (const t of touching) for (const g of farmGroup(farms, t)) joined.add(g);
      farmGroupSize = joined.size + 1;
      if (limitFarmGroups && farmGroupSize > PLANNING.FARM_GROUP_MAX) return null;
    } else farmGroupSize = 1;
  }

  // Door: first walkable, free, reachable tile around the footprint not inside another plan.
  let access: TilePoint | null = null;
  for (const c of accessCandidates(rect)) {
    if (c.x < 0 || c.y < 0 || c.x >= world.width || c.y >= world.height) continue;
    const i = c.y * world.width + c.x;
    if (ctx.reachable[i] !== 1 || occupancy[i] !== 0) continue;
    if (ctx.buildings.some((b) => c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + b.height)) continue;
    access = c;
    break;
  }
  if (!access) return null;

  // Resources the building needs nearby.
  let resources = 0.5;
  if (req.nearResource) {
    const amount = resourceNear(ctx, centre, req.nearResource.category, req.nearResource.radius, rect);
    if (amount < req.nearResource.minAmount) return null;
    resources = clamp01(amount / PLANNING.CAMP_RESOURCE_SATURATION);
  } else if (def.production?.kind === 'farm') {
    resources = clamp01(fertility / 0.8);
  } else if (req.minMoisture !== undefined) {
    resources = clamp01(moisture / 0.7);
  }

  // Free land around the footprint (ring of radius 2).
  let ringTiles = 0;
  let ringFree = 0;
  for (let y = rect.y - 2; y < rect.y + rect.height + 2; y++) {
    for (let x = rect.x - 2; x < rect.x + rect.width + 2; x++) {
      if (x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height) continue;
      ringTiles++;
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
      const i = y * world.width + x;
      if (occupancy[i] === 0 && TERRAIN_INFO[world.terrain[i] as Terrain].walkable) ringFree++;
    }
  }

  // Existing infrastructure: footpaths by the door; wells within reach of homes.
  let pathNearDoor = 0;
  for (let y = access.y - 2; y <= access.y + 2; y++) {
    for (let x = access.x - 2; x <= access.x + 2; x++) {
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
      if ((roads.level[y * world.width + x] as number) >= PathLevel.Footpath) pathNearDoor = 1;
    }
  }
  let infrastructure = pathNearDoor * 0.6;
  if (def.housing > 0) {
    const wellNear = ctx.buildings.some((b) => b.type === 'well' && octile(buildingCentre(b), centre) <= 8);
    infrastructure += wellNear ? 0.4 : 0;
  } else {
    infrastructure += 0.2;
  }
  // Don't bulldoze desire lines that are already in use.
  infrastructure -= 0.5 * (onPath / area);

  let cluster =
    def.affinity.length === 0
      ? 0.5
      : Number.isFinite(nearestAffinity)
        ? Math.exp(-Math.max(0, nearestAffinity - 1) / PLANNING.CLUSTER_FALLOFF)
        : 0.1;
  // A farm that completes or grows a group (field to field) is the best neighbour of all.
  if (farmGroupSize > 1) cluster = farmGroupSize === PLANNING.FARM_GROUP_MAX ? 1 : Math.max(cluster, 0.9);

  const symmetry = symmetryOf(ctx, type, rect, centre);

  const factors: SiteFactors = {
    terrain: def.production?.kind === 'farm' ? clamp01(fertility / 0.8) : suitability / area / 100,
    resources,
    cluster: clamp01(cluster - 0.6 * avoidPenalty),
    distance: 1 / (1 + octile(centre, ctx.hallCentre) / PLANNING.DISTANCE_HALF),
    space: ringTiles === 0 ? 1 : ringFree / ringTiles,
    risk: clamp01(1 - floodRisk - 0.3 * (hills / area)),
    infrastructure: clamp01(infrastructure),
    symmetry,
  };
  const w = PLANNING.SITE_WEIGHTS;
  const score =
    w.terrain * factors.terrain +
    w.resources * factors.resources +
    w.cluster * factors.cluster +
    w.distance * factors.distance +
    w.space * factors.space +
    w.risk * factors.risk +
    w.infrastructure * factors.infrastructure +
    w.symmetry * factors.symmetry +
    jitter;
  return { centre, origin, access, score, factors };
}

/**
 * How orderly a footprint would sit (0–1):
 * - alignment: its edges or centre lines in line with a nearby building's,
 *   on one axis (half) or both (full);
 * - mirroring: a building of the same type at its mirror image across the
 *   hall's centre lines.
 */
export function symmetryOf(ctx: SiteContext, type: BuildingType, rect: { x: number; y: number; width: number; height: number }, centre: TilePoint): number {
  let align = 0;
  let mirror = 0;
  const h = ctx.hallCentre;
  const cx2 = 2 * rect.x + rect.width;
  const cy2 = 2 * rect.y + rect.height;
  for (const b of ctx.buildings) {
    if (b.settlementId !== ctx.settlementId) continue;
    const bc = buildingCentre(b);
    if (octile(bc, centre) > PLANNING.SYMMETRY_RADIUS) continue;
    const ax = rect.x === b.x || rect.x + rect.width === b.x + b.width || cx2 === 2 * b.x + b.width ? 1 : 0;
    const ay = rect.y === b.y || rect.y + rect.height === b.y + b.height || cy2 === 2 * b.y + b.height ? 1 : 0;
    align = Math.max(align, (ax + ay) / 2);
    if (b.type === type) {
      const mx = 2 * h.x - centre.x;
      const my = 2 * h.y - centre.y;
      const near = (x: number, y: number): boolean => Math.abs(bc.x - x) <= 1 && Math.abs(bc.y - y) <= 1;
      if (near(mx, centre.y) || near(centre.x, my) || near(mx, my)) mirror = 1;
    }
  }
  return clamp01(0.65 * align + 0.35 * mirror);
}

/** Best site for a building type, or null if nowhere qualifies. */
export function chooseSite(ctx: SiteContext, type: BuildingType, rng: Rng): SiteScore | null {
  const r = ctx.radius;
  const { world } = ctx.state;
  let best: SiteScore | null = null;
  const h = ctx.hallCentre;
  for (let y = Math.max(0, h.y - r); y <= Math.min(world.height - 1, h.y + r); y++) {
    for (let x = Math.max(0, h.x - r); x <= Math.min(world.width - 1, h.x + r); x++) {
      if ((x - h.x) ** 2 + (y - h.y) ** 2 > r * r) continue;
      const site = evaluateSite(ctx, type, { x, y }, rng.range(0, PLANNING.SITE_JITTER));
      if (site && (!best || site.score > best.score)) best = site;
    }
  }
  return best;
}
