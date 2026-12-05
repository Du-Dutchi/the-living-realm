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
import { RANCH, UPGRADES } from '../config/balance';
import { BUILDING_DEFS, BuildingType, type BuildingDef } from '../config/buildings';
import { AGES } from '../config/progress';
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

export type ConstructionKind = 'build' | 'repair' | 'upgrade' | 'demolish';
export type BuildingRotation = 0 | 1 | 2 | 3;

export const BUILDING_ROTATIONS = [0, 1, 2, 3] as const;

export interface ConstructionState {
  /**
   * build: a new building; repair: restoring condition; upgrade: raising the
   * level (`toLevel`), materials reserved all at once when in store;
   * demolish: pulling it down (labour only), the refund when done.
   */
  readonly kind: ConstructionKind;
  /** Upgrades: the level it becomes. */
  readonly toLevel?: number;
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
  /** Clockwise quarter turns. Existing buildings without this field face south. */
  readonly rotation?: BuildingRotation;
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
  /** 1–5: the age it was finished in or last upgraded to (style and stats follow it). */
  level: number;
  /** An upgrade the player ordered (the level it is to become) that waits for its materials; null if none. */
  upgradeOrder: number | null;
}

/** Tile under the centre of a building's footprint. */
export function buildingCentre(b: Pick<Building, 'x' | 'y' | 'width' | 'height'>): TilePoint {
  return { x: b.x + Math.floor(b.width / 2), y: b.y + Math.floor(b.height / 2) };
}

type Rect = Pick<Building, 'x' | 'y' | 'width' | 'height'>;

export function orientedSize(width: number, height: number, rotation: BuildingRotation): { width: number; height: number } {
  return rotation % 2 === 0 ? { width, height } : { width: height, height: width };
}

/** Turn a point about an unrotated footprint and express it from the new origin. */
export function turnFootprintPoint(x: number, y: number, width: number, height: number, rotation: BuildingRotation): TilePoint {
  switch (rotation) {
    case 1: return { x: height - y, y: x };
    case 2: return { x: width - x, y: height - y };
    case 3: return { x: y, y: width - x };
    default: return { x, y };
  }
}

export function buildingFootprint(def: Pick<BuildingDef, 'width' | 'height'>, centre: TilePoint, rotation: BuildingRotation): Rect {
  const size = orientedSize(def.width, def.height, rotation);
  return { ...footprintOrigin(size, centre), ...size };
}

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

/** The occupancy grid still reserves the footprint of a gate for construction and enemies. */
export function isOpenGate(buildings: readonly Building[], id: number): boolean {
  return buildings.some((b) => b.id === id && b.type === BuildingType.Gate && b.stage === BuildingStage.Operating);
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

export function newConstruction(kind: ConstructionKind, required: GoodAmounts, workRequired: number, toLevel?: number): ConstructionState {
  return {
    kind,
    ...(toLevel === undefined ? {} : { toLevel }),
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
  rotation?: BuildingRotation;
  /** Defaults to 1; set to the current age when the building is finished. */
  level?: number;
}

/** Creates a building record. Does not touch the occupancy grid. */
export function createBuilding(params: NewBuildingParams): Building {
  const def = BUILDING_DEFS[params.type];
  const footprint = buildingFootprint(def, params.centre, params.rotation ?? 0);
  const operating = params.stage === BuildingStage.Operating;
  return {
    id: params.id,
    type: params.type,
    settlementId: params.settlementId,
    ...footprint,
    ...(params.rotation ? { rotation: params.rotation } : {}),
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
    level: params.level ?? 1,
    upgradeOrder: null,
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
  params: { id: number; type: BuildingType; settlementId: number; centre: TilePoint; tick?: number; level?: number },
): Building {
  const b = createBuilding({
    level: params.level ?? 1,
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
export function accessCandidates(b: Rect & Pick<Building, 'rotation'>): TilePoint[] {
  if (b.rotation) {
    const rotation = b.rotation;
    const { width, height } = orientedSize(b.width, b.height, rotation);
    return accessCandidates({ x: 0, y: 0, width, height }).map(({ x, y }) => {
      const turned = turnFootprintPoint(x + 0.5, y + 0.5, width, height, rotation);
      return { x: b.x + Math.floor(turned.x), y: b.y + Math.floor(turned.y) };
    });
  }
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
  b: Rect & Pick<Building, 'rotation'>,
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
    const storage = storageOf(b);
    for (const g of ALL_GOODS) cap[g] += storage[g] ?? 0;
  }
  return cap;
}

/** Sum of a per-building number over buildings matching `include` (default: operational). */
export function sumOver(
  buildings: readonly Building[],
  settlementId: number,
  value: (def: BuildingDef, b: Building) => number,
  include: (b: Building) => boolean = isOperational,
): number {
  let n = 0;
  for (const b of buildings) if (b.settlementId === settlementId && include(b)) n += value(BUILDING_DEFS[b.type], b);
  return n;
}

// ── Levels ────────────────────────────────────────────────────────────────

type Leveled = Pick<Building, 'type' | 'level'>;

const lv = (b: Leveled): number => Math.max(1, Math.min(UPGRADES.MAX_LEVEL, b.level || 1));

/** Beds at the building's level. */
export function bedsOf(b: Leveled): number {
  return b.type === 'house' ? (UPGRADES.HOUSE_BEDS[lv(b) - 1] ?? BUILDING_DEFS.house.housing) : BUILDING_DEFS[b.type].housing;
}

const storageCache = new Map<string, GoodAmounts>();
/** Storage at the building's level. */
export function storageOf(b: Leveled): GoodAmounts {
  const level = lv(b);
  const per = UPGRADES.STORAGE_PER_LEVEL[b.type] ?? 0;
  const base = BUILDING_DEFS[b.type].storage;
  if (per === 0 || level === 1) return base;
  const key = `${b.type}|${level}`;
  let out = storageCache.get(key);
  if (!out) {
    const s: Partial<Record<keyof Stockpile, number>> = {};
    for (const g of ALL_GOODS) if (base[g]) s[g] = Math.round((base[g] ?? 0) * (1 + per * (level - 1)));
    out = s;
    storageCache.set(key, out);
  }
  return out;
}

/** People whose water the building meets, at its level. */
export function waterOf(b: Leveled): number {
  const def = BUILDING_DEFS[b.type];
  return def.water > 0 ? def.water + (UPGRADES.WATER_PER_LEVEL[b.type] ?? 0) * (lv(b) - 1) : 0;
}

/** Output multiplier (farm yield, craft and gathering rate, study): its level, halved while builders upgrade it. */
export function rateOf(b: Pick<Building, 'type' | 'level' | 'construction'>): number {
  const base = 1 + (UPGRADES.RATE_PER_LEVEL[b.type] ?? 0) * (lv(b) - 1);
  const c = b.construction;
  return c?.kind === 'upgrade' && fullyDelivered(c) ? base * UPGRADES.RATE_WHILE_UPGRADING : base;
}

/** Head of livestock a ranch holds at its level (0 for other buildings). */
export function ranchCapacityOf(b: Leveled): number {
  return BUILDING_DEFS[b.type].production?.kind === 'ranch' ? (RANCH.CAPACITY_BY_LEVEL[lv(b) - 1] ?? 0) : 0;
}

/** Materials for raising a building of this type to `toLevel`. */
export function upgradeCost(type: BuildingType, toLevel: number): GoodAmounts {
  const cost = BUILDING_DEFS[type].cost;
  const out: Partial<Record<keyof Stockpile, number>> = {};
  for (const g of ALL_GOODS) if (cost[g]) out[g] = Math.ceil((cost[g] ?? 0) * UPGRADES.COST_SHARE);
  if (toLevel >= UPGRADES.STONE_FROM_LEVEL) out.stone = (out.stone ?? 0) + Math.max(2, Math.ceil((cost.wood ?? 0) * UPGRADES.STONE_SHARE));
  return out;
}

/** Labour for an upgrade. */
export function upgradeWork(type: BuildingType): number {
  return Math.round(BUILDING_DEFS[type].buildWork * UPGRADES.WORK_SHARE);
}

/** Is a finished building waiting on, or under, an upgrade or demolition order? (Such orders sit in the build queue.) */
export function hasWorkOrder(b: Pick<Building, 'stage' | 'construction' | 'upgradeOrder'>): boolean {
  return b.stage === BuildingStage.Operating && (b.upgradeOrder !== null || b.construction?.kind === 'upgrade' || b.construction?.kind === 'demolish');
}

/** The name of an age (and so of a building level), e.g. "Agricultural Age". */
export function ageName(level: number): string {
  return AGES[level - 1]?.name ?? `Age ${level}`;
}

/** What a building is doing, for the inspector and reports: its stage, or the repair, upgrade or demolition under way. */
export function workLabel(b: Building): string {
  const c = b.construction;
  if (c?.kind === 'repair') return `Repairs under way (condition ${Math.round(b.condition)}%)`;
  if (c?.kind === 'upgrade') return `Upgrading to the ${ageName(c.toLevel ?? b.level + 1)} style`;
  if (c?.kind === 'demolish') return 'Being pulled down';
  if (b.upgradeOrder !== null && b.stage === BuildingStage.Operating) return `Upgrade to the ${ageName(b.upgradeOrder)} style ordered: waits for its materials`;
  if (b.stage === BuildingStage.Operating) return b.condition > 0 ? `Operating · condition ${Math.round(b.condition)}%` : 'Derelict — needs repair';
  return STAGE_LABELS[b.stage];
}

/**
 * The level of an old save's building (format 5), from the age it was
 * finished in, taken to the first level of that age's art tier (I–II → 1,
 * III–IV → 3, V → 5). Old saves drew every building by its tier alone, so
 * this keeps the look identical on load: no oven or inner pen appears.
 */
export function levelFromHistory(completedTick: number | null, ageTicks: ReadonlyArray<number | undefined>, currentAge: number): number {
  if (completedTick === null) return 1;
  return tierFloor(ageFinishedIn(completedTick, ageTicks, currentAge));
}

function tierFloor(age: number): number {
  return age >= 5 ? 5 : age >= 3 ? 3 : 1;
}

function ageFinishedIn(completedTick: number, ageTicks: ReadonlyArray<number | undefined>, currentAge: number): number {
  let age = 1;
  for (let n = 1; n < currentAge; n++) {
    const t = ageTicks[n] ?? 0;
    if (t <= completedTick) age = n + 1;
  }
  return age;
}

/** Does this operating building accept deposits of `good`? */
export function acceptsGood(b: Building, good: keyof Stockpile): boolean {
  return isOperational(b) && (storageOf(b)[good] ?? 0) > 0;
}
