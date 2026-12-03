/**
 * Buildings module.
 *
 * Placed building records, their life-cycle stage, construction/repair state
 * and the tile occupancy grid. The communal hall is placed at founding; everything
 * else is ordered by the player from the build catalog (src/engine/planning/
 * placement.ts), or by the settlement planner when auto-build is on (headless
 * soaks and tests), and raised by citizens through the construction system
 * (src/engine/construction).
 *
 * Life cycle:
 *   planned → site_reserved → supplying → constructing → complete → operating
 *
 * - planned:       the planner has chosen a type and site; nothing is held yet.
 * - site_reserved: the footprint is staked out and the full material cost is
 *                  reserved in storage (both happen together, only when the
 *                  materials are actually available).
 * - supplying:     haulers carry the reserved materials to the site.
 * - constructing:  everything is delivered; builders work.
 * - complete:      finished this tick; effects (beds, storage, jobs) are applied.
 * - operating:     in use. Condition decays; repairs reuse the construction
 *                  state (materials delivered, then labour) while it operates.
 */
import { BUILDING_DEFS, type BuildingDef, type BuildingType } from '../config/buildings';
import { ALL_GOODS, emptyStockpile, type GoodAmounts, type Stockpile } from '../resources';
import type { TilePoint } from '../world/WorldMap';

export {
  ALL_BUILDING_TYPES,
  BUILDING_DEFS,
  BuildingType,
  getBuildingDef,
  type BuildingDef,
  type Production,
  type TerrainRequirement,
} from '../config/buildings';

export const BuildingStage = {
  Planned: 'planned',
  SiteReserved: 'site_reserved',
  Supplying: 'supplying',
  Constructing: 'constructing',
  Complete: 'complete',
  Operating: 'operating',
} as const;
export type BuildingStage = (typeof BuildingStage)[keyof typeof BuildingStage];

export const STAGE_LABELS: Readonly<Record<BuildingStage, string>> = {
  planned: 'Planned — awaiting materials',
  site_reserved: 'Site reserved',
  supplying: 'Delivering materials',
  constructing: 'Under construction',
  complete: 'Complete',
  operating: 'Operating',
};

export interface ConstructionState {
  readonly kind: 'build' | 'repair';
  /** Total materials the job needs. */
  readonly required: Stockpile;
  /** Materials already on site. */
  readonly delivered: Stockpile;
  /** Materials in a hauler's hands on the way here. */
  readonly inTransit: Stockpile;
  /** Materials still in storage but set aside for this job. */
  readonly reserved: Stockpile;
  /** Work points done / needed. */
  work: number;
  readonly workRequired: number;
}

export interface Building {
  readonly id: number;
  readonly type: BuildingType;
  readonly settlementId: number;
  /** Top-left tile of the footprint. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Walkable tile citizens stand on to use (or build) the building: its door. */
  access: TilePoint | null;
  stage: BuildingStage;
  /** Construction or repair in progress, else null. */
  construction: ConstructionState | null;
  /** 0..100; decays with use, restored by repairs. At 0 the building stops working. */
  condition: number;
  readonly plannedTick: number;
  completedTick: number | null;
  /** Why the planner wanted it (shown in the UI). */
  readonly reason: string;
  /** Planner priority when it was chosen. */
  readonly priority: number;
  /** Place in the build queue: unfinished projects claim materials and builders lowest first. */
  order: number;
  /** Ordered by the player (never expires while it waits for materials). */
  readonly byPlayer: boolean;
}

/** Tile under the centre of a building's footprint. */
export function buildingCentre(b: Pick<Building, 'x' | 'y' | 'width' | 'height'>): TilePoint {
  return { x: b.x + Math.floor(b.width / 2), y: b.y + Math.floor(b.height / 2) };
}

type Rect = Pick<Building, 'x' | 'y' | 'width' | 'height'>;

/** Do two footprints share an edge (not just a corner)? */
export function edgesTouch(a: Rect, b: Rect): boolean {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return (overlapY > 0 && (a.x + a.width === b.x || b.x + b.width === a.x)) || (overlapX > 0 && (a.y + a.height === b.y || b.y + b.height === a.y));
}

/**
 * The other farms joined to `start` field to field (edge to edge), directly
 * or through each other; `start` itself is not included. A path or a free
 * tile between fields keeps farms apart.
 */
export function farmGroup<T extends Rect & { readonly type: BuildingType }>(farms: readonly T[], start: Rect): T[] {
  const group: T[] = [];
  const seen = new Set<Rect>([start]);
  const queue: Rect[] = [start];
  while (queue.length > 0) {
    const r = queue.pop() as Rect;
    for (const f of farms) {
      if (f.type !== 'farm' || seen.has(f) || (f.x === start.x && f.y === start.y)) continue;
      if (!edgesTouch(r, f)) continue;
      seen.add(f);
      group.push(f);
      queue.push(f);
    }
  }
  return group;
}

/** Top-left corner of a footprint centred on `centre`. */
export function footprintOrigin(def: Pick<BuildingDef, 'width' | 'height'>, centre: TilePoint): TilePoint {
  return { x: centre.x - Math.floor(def.width / 2), y: centre.y - Math.floor(def.height / 2) };
}

export function isOperational(b: Building): boolean {
  return b.stage === BuildingStage.Operating && b.condition > 0;
}

/** Planned or being built (not yet operating). */
export function isProject(b: Building): boolean {
  return b.stage !== BuildingStage.Operating;
}

/** Holds a footprint in the occupancy grid (from site reservation on). */
export function holdsFootprint(b: Building): boolean {
  return b.stage !== BuildingStage.Planned;
}

export function toStockpile(amounts: GoodAmounts): Stockpile {
  const s = emptyStockpile();
  for (const g of ALL_GOODS) s[g] = amounts[g] ?? 0;
  return s;
}

export function newConstruction(kind: 'build' | 'repair', required: GoodAmounts, workRequired: number): ConstructionState {
  return {
    kind,
    required: toStockpile(required),
    delivered: emptyStockpile(),
    inTransit: emptyStockpile(),
    reserved: emptyStockpile(),
    work: 0,
    workRequired,
  };
}

/** Materials still to arrive that nobody is carrying yet. */
export function outstanding(c: ConstructionState): Stockpile {
  const s = emptyStockpile();
  for (const g of ALL_GOODS) s[g] = Math.max(0, c.required[g] - c.delivered[g] - c.inTransit[g]);
  return s;
}

export function fullyDelivered(c: ConstructionState): boolean {
  return ALL_GOODS.every((g) => c.delivered[g] >= c.required[g]);
}

/** 0..1 overall progress: materials count for the first half, labour for the second. */
export function constructionProgress(c: ConstructionState): number {
  let need = 0;
  let have = 0;
  for (const g of ALL_GOODS) {
    need += c.required[g];
    have += Math.min(c.required[g], c.delivered[g]);
  }
  const materials = need === 0 ? 1 : have / need;
  const labour = c.workRequired === 0 ? 1 : Math.min(1, c.work / c.workRequired);
  return materials * 0.5 + labour * 0.5;
}

export interface NewBuildingParams {
  id: number;
  type: BuildingType;
  settlementId: number;
  centre: TilePoint;
  stage: BuildingStage;
  tick: number;
  reason: string;
  priority: number;
  byPlayer?: boolean;
}

/** Creates a building record. Does not touch the occupancy grid. */
export function createBuilding(params: NewBuildingParams): Building {
  const def = BUILDING_DEFS[params.type];
  const origin = footprintOrigin(def, params.centre);
  const operating = params.stage === BuildingStage.Operating;
  return {
    id: params.id,
    type: params.type,
    settlementId: params.settlementId,
    x: origin.x,
    y: origin.y,
    width: def.width,
    height: def.height,
    access: null,
    stage: params.stage,
    construction: operating ? null : newConstruction('build', def.cost, def.buildWork),
    condition: 100,
    plannedTick: params.tick,
    completedTick: operating ? params.tick : null,
    reason: params.reason,
    priority: params.priority,
    order: params.id,
    byPlayer: params.byPlayer ?? false,
  };
}

/** Stamps a footprint into the occupancy grid. Throws if out of bounds or overlapping. */
export function stampFootprint(occupancy: Int32Array, mapWidth: number, mapHeight: number, b: Building): void {
  const name = BUILDING_DEFS[b.type].name;
  for (let ty = b.y; ty < b.y + b.height; ty++) {
    for (let tx = b.x; tx < b.x + b.width; tx++) {
      if (tx < 0 || ty < 0 || tx >= mapWidth || ty >= mapHeight) throw new Error(`${name} footprint out of bounds`);
      if (occupancy[ty * mapWidth + tx] !== 0) throw new Error(`${name} footprint overlaps another building`);
    }
  }
  for (let ty = b.y; ty < b.y + b.height; ty++) {
    for (let tx = b.x; tx < b.x + b.width; tx++) occupancy[ty * mapWidth + tx] = b.id;
  }
}

/**
 * Creates an already-operating building centred on `centre` and stamps it
 * into the occupancy grid (used at founding).
 */
export function placeBuilding(
  occupancy: Int32Array,
  mapWidth: number,
  mapHeight: number,
  params: { id: number; type: BuildingType; settlementId: number; centre: TilePoint; tick?: number },
): Building {
  const b = createBuilding({
    id: params.id,
    type: params.type,
    settlementId: params.settlementId,
    centre: params.centre,
    stage: BuildingStage.Operating,
    tick: params.tick ?? 0,
    reason: 'Founding',
    priority: 0,
  });
  stampFootprint(occupancy, mapWidth, mapHeight, b);
  return b;
}

/** Candidate door tiles around a footprint, best (centre of south wall) first. */
export function accessCandidates(b: Pick<Building, 'x' | 'y' | 'width' | 'height'>): TilePoint[] {
  const cx = b.x + Math.floor(b.width / 2);
  const cy = b.y + Math.floor(b.height / 2);
  const candidates: TilePoint[] = [{ x: cx, y: b.y + b.height }];
  for (let x = b.x - 1; x <= b.x + b.width; x++) candidates.push({ x, y: b.y + b.height });
  for (let y = b.y; y < b.y + b.height; y++) candidates.push({ x: b.x + b.width, y }, { x: b.x - 1, y });
  for (let x = b.x - 1; x <= b.x + b.width; x++) candidates.push({ x, y: b.y - 1 });
  // Prefer tiles nearest the centre line.
  candidates.sort((p, q) => Math.abs(p.x - cx) + Math.abs(p.y - cy) * 0.01 - (Math.abs(q.x - cx) + Math.abs(q.y - cy) * 0.01));
  return candidates;
}

/**
 * Picks the building's door: the walkable, unoccupied tile just below the
 * centre of its south wall if possible, else the first such tile around the
 * footprint (south, east, west, north). Null if it is completely enclosed.
 */
export function findAccessTile(
  b: Pick<Building, 'x' | 'y' | 'width' | 'height'>,
  isWalkable: (x: number, y: number) => boolean,
  occupancy: Int32Array,
  mapWidth: number,
): TilePoint | null {
  for (const c of accessCandidates(b)) {
    if (isWalkable(c.x, c.y) && occupancy[c.y * mapWidth + c.x] === 0) return c;
  }
  return null;
}

// ── Settlement-wide capacities (operational buildings only) ───────────────

export function storageCapacity(buildings: readonly Building[], settlementId: number): Stockpile {
  const cap = emptyStockpile();
  for (const b of buildings) {
    if (b.settlementId !== settlementId || !isOperational(b)) continue;
    const storage = BUILDING_DEFS[b.type].storage;
    for (const g of ALL_GOODS) cap[g] += storage[g] ?? 0;
  }
  return cap;
}

/** Sum of a per-building number over buildings matching `include` (default: operational). */
export function sumOver(
  buildings: readonly Building[],
  settlementId: number,
  value: (def: BuildingDef) => number,
  include: (b: Building) => boolean = isOperational,
): number {
  let n = 0;
  for (const b of buildings) if (b.settlementId === settlementId && include(b)) n += value(BUILDING_DEFS[b.type]);
  return n;
}

/** Does this operating building accept deposits of `good`? */
export function acceptsGood(b: Building, good: keyof Stockpile): boolean {
  return isOperational(b) && (BUILDING_DEFS[b.type].storage[good] ?? 0) > 0;
}
