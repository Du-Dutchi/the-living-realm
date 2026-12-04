/**
 * The player's build orders: the build catalog, placement checks, and the
 * controls over projects (cancel, demolish, queue order).
 *
 * A placed building enters the same pipeline the planner's plans use
 * (planned → site reserved → supplying → constructing → operating): it waits
 * until the settlement has its whole bill of materials, then citizens haul
 * and build. The player decides what and where; the citizens still do the
 * work, and the queue order decides which project gets materials and builders
 * first.
 *
 * Placement checks use the same rules as the planner's site search (terrain,
 * fertility, clear ground, a tile's lane between buildings, a reachable
 * door), but explain every refusal. Unlike the planner, the player may join
 * more than four farms field to field; the crowding penalty then applies.
 */
import {
  BUILDING_DEFS,
  BuildingStage,
  STAGE_LABELS,
  constructionProgress,
  accessCandidates,
  buildingCentre,
  createBuilding,
  edgesTouch,
  farmGroup,
  footprintOrigin,
  isOperational,
  type Building,
  type BuildingType,
} from '../buildings';
import { ALL_BUILDING_TYPES } from '../config/buildings';
import { PLACEMENT, PLANNING, PRODUCTION, RANCH } from '../config/balance';
import type { SimServices, SimulationState } from '../core/types';
import { assignHousing, availableGood, farmGroupFactor, slaughterWanted } from '../economy';
import { ALL_SPECIES, ranchCapacity, ranchUse, SPECIES_NAMES } from '../wildlife';
import { buildingUnlocked } from '../progress';
import { ALL_GOODS, RESOURCE_FOR_CATEGORY, ResourceType, type Good } from '../resources';
import { returnGoods } from '../settlements';
import { removeOpenTasksFor } from '../tasks';
import { TERRAIN_INFO, type Terrain } from '../world/terrain';
import type { TilePoint } from '../world/WorldMap';
import { createSiteContext, evaluateSite, rectGap, type SiteContext } from './sites';
import { logPlanning } from './state';

/** What the player can order (the communal hall comes only with a new settlement). */
export const CATALOG_TYPES: readonly BuildingType[] = ALL_BUILDING_TYPES.filter((t) => BUILDING_DEFS[t].plannable);

export interface PlacementCheck {
  readonly ok: boolean;
  /** Why it can't go here (null when ok). */
  readonly reason: string | null;
  readonly type: BuildingType;
  readonly settlementId: number | null;
  /** Footprint (top-left and size). */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The door citizens would use. */
  readonly access: TilePoint | null;
  /** Helpful facts about the site (soil, farm group, quality). */
  readonly notes: readonly string[];
  /** 0–1 how good the planner would think this spot (null when refused). */
  readonly quality: number | null;
}

export interface CommandResult {
  readonly ok: boolean;
  readonly message: string;
  readonly id?: number;
}

/** The established settlement whose hall is nearest `at`, within the build range. */
export function settlementForPlacement(state: SimulationState, at: TilePoint): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (const s of state.settlements) {
    if (s.status !== 'established') continue;
    const hall = state.buildings.find((b) => b.id === s.storageBuildingId);
    if (!hall) continue;
    const c = buildingCentre(hall);
    const d = Math.hypot(c.x - at.x, c.y - at.y);
    if (d <= PLACEMENT.RADIUS && d < bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return best;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/**
 * Can a building of `type` go with its footprint centred on `centre`? Never
 * changes state. Pass a cached SiteContext when checking many tiles for the
 * same settlement (the hover preview does).
 */
export function checkPlacement(
  state: SimulationState,
  services: Pick<SimServices, 'analysis'>,
  type: BuildingType,
  centre: TilePoint,
  cached?: SiteContext | null,
): PlacementCheck {
  const def = BUILDING_DEFS[type];
  const origin = footprintOrigin(def, centre);
  const rect = { x: origin.x, y: origin.y, width: def.width, height: def.height };
  const notes: string[] = [];
  const base = { type, x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  const refuse = (reason: string, settlementId: number | null = null): PlacementCheck => ({ ...base, ok: false, reason, settlementId, access: null, notes, quality: null });

  if (!CATALOG_TYPES.includes(type)) return refuse('A communal hall comes only with a new settlement.');
  if (!buildingUnlocked(state, type)) return refuse(`Your people don't know how to build a ${def.name.toLowerCase()} yet.`);
  const settlementId = settlementForPlacement(state, centre);
  if (settlementId === null) return refuse(`Too far from your settlements: build within ${PLACEMENT.RADIUS} tiles of a hall.`);
  const ctx = cached && cached.settlementId === settlementId ? cached : createSiteContext(state, services.analysis, settlementId, PLACEMENT.RADIUS);
  if (!ctx) return refuse('That settlement has no hall to build from.', settlementId);

  // The footprint itself.
  const { world, occupancy, explored } = state;
  const req = def.terrain;
  let fertility = 0;
  let moisture = 0;
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      if (x < 1 || y < 1 || x >= world.width - 1 || y >= world.height - 1) return refuse('Too close to the edge of the map.', settlementId);
      const i = y * world.width + x;
      if (explored[i] !== 1) return refuse("That land hasn't been explored.", settlementId);
      if (occupancy[i] !== 0) return refuse('Something is already built there.', settlementId);
      const r = world.resource[i];
      if (r === ResourceType.Timber) return refuse('Trees stand in the way: build on open ground.', settlementId);
      if (r !== ResourceType.None && r !== ResourceType.WildFood) return refuse('Rock stands in the way: build on open ground.', settlementId);
      const terrain = world.terrain[i] as Terrain;
      const info = TERRAIN_INFO[terrain];
      if (!info.walkable) return refuse(`Can't build on ${info.name.toLowerCase()}.`, settlementId);
      if (!req.allowed.includes(terrain)) return refuse(`A ${def.name.toLowerCase()} can't stand on ${info.name.toLowerCase()}.`, settlementId);
      if ((world.buildSuitability[i] as number) < req.minSuitability) return refuse('The ground is too rough here.', settlementId);
      fertility += world.fertility[i] as number;
      moisture += world.moisture[i] as number;
    }
  }
  const area = rect.width * rect.height;
  fertility /= area;
  moisture /= area;
  if (req.minFertility !== undefined && fertility < req.minFertility) {
    return refuse(`The soil is too poor for a ${def.name.toLowerCase()} (fertility ${pct(fertility)}, needs ${pct(req.minFertility)}).`, settlementId);
  }
  if (req.minMoisture !== undefined && moisture < req.minMoisture) {
    return refuse(`Too dry: a ${def.name.toLowerCase()} needs damp ground (${pct(moisture)}, needs ${pct(req.minMoisture)}).`, settlementId);
  }

  // Neighbours: a lane between buildings (fields may touch), and no buried doors.
  for (const b of state.buildings) {
    const gap = rectGap(rect, b);
    const bothFarms = type === 'farm' && b.type === 'farm';
    if (gap < (bothFarms ? 0 : PLANNING.SITE_SPACING)) {
      return refuse(gap < 0 ? `Overlaps the ${BUILDING_DEFS[b.type].name.toLowerCase()} there.` : 'Leave a free tile between buildings (only fields may touch).', settlementId);
    }
    if (b.access && b.access.x >= rect.x && b.access.x < rect.x + rect.width && b.access.y >= rect.y && b.access.y < rect.y + rect.height) {
      return refuse(`Would block the door of the ${BUILDING_DEFS[b.type].name.toLowerCase()}.`, settlementId);
    }
  }

  // A door the settlement's people can walk to.
  let access: TilePoint | null = null;
  for (const c of accessCandidates(rect)) {
    if (c.x < 0 || c.y < 0 || c.x >= world.width || c.y >= world.height) continue;
    const i = c.y * world.width + c.x;
    if (ctx.reachable[i] !== 1 || occupancy[i] !== 0) continue;
    if (state.buildings.some((b) => c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + b.height)) continue;
    access = c;
    break;
  }
  if (!access) return refuse("No door could be reached on foot from the hall.", settlementId);

  // Gather bases need their resource close by.
  if (req.nearResource) {
    const { category, radius, minAmount } = req.nearResource;
    const want = RESOURCE_FOR_CATEGORY[category];
    let amount = 0;
    for (let y = Math.max(0, centre.y - radius); y <= Math.min(world.height - 1, centre.y + radius); y++) {
      for (let x = Math.max(0, centre.x - radius); x <= Math.min(world.width - 1, centre.x + radius); x++) {
        const i = y * world.width + x;
        if (world.resource[i] !== want || explored[i] !== 1 || (x - centre.x) ** 2 + (y - centre.y) ** 2 > radius * radius) continue;
        amount += world.resourceAmount[i] as number;
      }
    }
    if (amount < minAmount) {
      const what = category === 'wood' ? 'standing timber' : 'stone';
      return refuse(`Not enough ${what} within ${radius} tiles (${Math.floor(amount)} of ${minAmount} needed).`, settlementId);
    }
  }

  // Facts worth knowing.
  if (def.production?.kind === 'farm') {
    const farms = state.buildings.filter((b) => b.type === 'farm' && b.settlementId === settlementId);
    const joined = new Set<Building>();
    for (const t of farms.filter((b) => edgesTouch(rect, b))) {
      joined.add(t);
      for (const g of farmGroup(farms, t)) joined.add(g);
    }
    const size = joined.size + 1;
    const group = farmGroupFactor(size);
    const soil = PRODUCTION.FARM_FERTILITY_BASE + fertility;
    notes.push(`Soil fertility ${pct(fertility)}: harvests ×${soil.toFixed(2)}.`);
    if (size === 1) notes.push('A lone field. Four fields side by side yield 10% more each.');
    else if (group > 1) notes.push(`Completes a group of ${size} fields: +${pct(group - 1)} each.`);
    else if (group < 1) notes.push(`A group of ${size} fields crowds the land: ${pct(1 - group)} less each.`);
    else notes.push(`Joins a group of ${size} fields (four give a bonus).`);
  }
  const site = evaluateSite(ctx, type, centre, 0, false);
  const quality = site ? Math.max(0, Math.min(1, site.score)) : null;
  return { ...base, ok: true, reason: null, settlementId, access, notes, quality };
}

/** One entry of the build catalog. */
export interface CatalogEntry {
  readonly type: BuildingType;
  readonly name: string;
  readonly description: string;
  readonly width: number;
  readonly height: number;
  readonly cost: Readonly<Partial<Record<Good, number>>>;
  readonly unlocked: boolean;
  /** Every material is free in store right now. */
  readonly affordable: boolean;
  readonly operating: number;
  readonly underway: number;
  /** What the council says about it (the planner's assessment), if anything. */
  readonly advice: string | null;
  /** 0–1 how pressing the council thinks it is (0 when not needed). */
  readonly urgency: number;
}

/** The build catalog for a settlement: every building the player can order, with the council's view of each. */
export function buildCatalog(state: SimulationState, settlementId: number): CatalogEntry[] {
  const needs = state.planning.local[settlementId]?.needs ?? [];
  return CATALOG_TYPES.map((type) => {
    const def = BUILDING_DEFS[type];
    const need = needs.find((n) => n.type === type);
    let operating = 0;
    let underway = 0;
    for (const b of state.buildings) {
      if (b.settlementId !== settlementId || b.type !== type) continue;
      if (b.stage === BuildingStage.Operating) operating++;
      else underway++;
    }
    const cost = def.cost as Partial<Record<Good, number>>;
    return {
      type,
      name: def.name,
      description: def.description,
      width: def.width,
      height: def.height,
      cost,
      unlocked: buildingUnlocked(state, type),
      affordable: ALL_GOODS.every((g) => availableGood(state, settlementId, g) >= (cost[g] ?? 0)),
      operating,
      underway,
      advice: need && need.priority >= PLANNING.MIN_PRIORITY ? need.reason + (need.blocked ? ` (${need.blocked.toLowerCase()})` : '') : null,
      urgency: need ? Math.min(1, need.urgency) : 0,
    };
  });
}

/** An unfinished building as the build queue shows it. */
export interface QueueEntry {
  readonly id: number;
  readonly type: BuildingType;
  readonly name: string;
  readonly stage: BuildingStage;
  readonly stageLabel: string;
  /** 0–1 materials then labour. */
  readonly progress: number;
  readonly location: TilePoint;
  readonly byPlayer: boolean;
}

export function buildQueueView(state: SimulationState, settlementId: number): QueueEntry[] {
  return buildQueue(state, settlementId).map((b) => ({
    id: b.id,
    type: b.type,
    name: BUILDING_DEFS[b.type].name,
    stage: b.stage,
    stageLabel: STAGE_LABELS[b.stage],
    progress: b.construction ? constructionProgress(b.construction) : 1,
    location: buildingCentre(b),
    byPlayer: b.byPlayer,
  }));
}

/** One building as its inspector shows it. */
export interface BuildingView {
  readonly id: number;
  readonly type: BuildingType;
  readonly name: string;
  readonly description: string;
  readonly settlement: string;
  readonly stageLabel: string;
  readonly finished: boolean;
  /** 0–100. */
  readonly condition: number;
  /** Construction (or repair) progress 0–1, null when none. */
  readonly progress: number | null;
  /** Materials delivered of each needed, e.g. "12/20 wood · 0/4 stone". */
  readonly materials: string | null;
  /** 1-based place in the build queue and its length (unfinished buildings only). */
  readonly queuePosition: number | null;
  readonly queueLength: number;
  readonly residents: number;
  readonly byPlayer: boolean;
  /** Why it can't be removed (the hall), else null. */
  readonly locked: string | null;
  /** What pulling it down (finished) or cancelling it (unfinished) would give back. */
  readonly refund: string;
  /** A ranch: who is in the pen and when one is slaughtered; null for other buildings. */
  readonly ranch: { readonly occupancy: string; readonly coming: number; readonly slaughter: string } | null;
}

export function buildingView(state: SimulationState, id: number): BuildingView | null {
  const b = state.buildings.find((x) => x.id === id);
  if (!b) return null;
  const def = BUILDING_DEFS[b.type];
  const finished = b.stage === BuildingStage.Operating;
  const queue = finished ? [] : buildQueue(state, b.settlementId);
  const c = b.construction;
  const refund: Partial<Record<Good, number>> = {};
  for (const g of ALL_GOODS) {
    const back = (finished ? Math.floor((def.cost[g] ?? 0) * PLACEMENT.DEMOLISH_REFUND * (isOperational(b) ? 1 : 0.5)) : 0) + (c?.delivered[g] ?? 0);
    if (back > 0) refund[g] = back;
  }
  const hall = b.type === 'communal_hall' || state.settlements.some((s) => s.storageBuildingId === b.id);
  return {
    id: b.id,
    type: b.type,
    name: def.name,
    description: def.description,
    settlement: state.settlements.find((s) => s.id === b.settlementId)?.name ?? '',
    stageLabel: c?.kind === 'repair' ? `Repairs under way (condition ${Math.round(b.condition)}%)` : finished ? (b.condition > 0 ? `Operating · condition ${Math.round(b.condition)}%` : 'Derelict — needs repair') : STAGE_LABELS[b.stage],
    finished,
    condition: b.condition,
    progress: c ? constructionProgress(c) : null,
    materials: c ? ALL_GOODS.filter((g) => c.required[g] > 0).map((g) => `${Math.floor(c.delivered[g])}/${c.required[g]} ${g}`).join(' · ') : null,
    queuePosition: finished ? null : queue.indexOf(b) + 1,
    queueLength: queue.length,
    residents: state.citizens.filter((x) => x.homeId === b.id).length,
    byPlayer: b.byPlayer,
    locked: hall ? 'The communal hall is the heart of the settlement.' : null,
    refund: goodsText(refund, '').trim() || 'nothing',
    ranch: ranchInfo(state, b),
  };
}

function ranchInfo(state: SimulationState, b: Building): BuildingView['ranch'] {
  if (BUILDING_DEFS[b.type].production?.kind !== 'ranch') return null;
  const use = ranchUse(state, b.id);
  const kinds = ALL_SPECIES.filter((s) => use.bySpecies[s] > 0).map((s) => `${use.bySpecies[s]} ${SPECIES_NAMES[s].replace('wild ', '')}${use.bySpecies[s] > 1 && s === 'goat' ? 's' : ''}`);
  const occupancy = `${use.penned} / ${ranchCapacity(b)}${kinds.length > 0 ? ` (${kinds.join(', ')})` : ''}`;
  const slaughter = slaughterWanted(state, b)
    ? 'Food is short: one animal is being slaughtered.'
    : `One is slaughtered when food falls below ${RANCH.SLAUGHTER_BELOW_DAYS} days (adjusted by Food production); ${RANCH.KEEP} are kept unless food is critical.`;
  return { occupancy, coming: use.coming, slaughter };
}

/** The settlement's unfinished projects in queue order (repairs excluded). */
export function buildQueue(state: SimulationState, settlementId: number): Building[] {
  return state.buildings
    .filter((b) => b.settlementId === settlementId && b.stage !== BuildingStage.Operating)
    .sort((a, b) => a.order - b.order || a.id - b.id);
}

/** Orders a building: it is planned at once and waits in the queue for materials. */
export function orderBuilding(state: SimulationState, services: Pick<SimServices, 'analysis'>, type: BuildingType, centre: TilePoint, tick: number): CommandResult & { readonly check: PlacementCheck } {
  const check = checkPlacement(state, services, type, centre);
  if (!check.ok || check.settlementId === null) return { ok: false, message: check.reason ?? "Can't build here.", check };
  const def = BUILDING_DEFS[type];
  const queue = buildQueue(state, check.settlementId);
  const building = createBuilding({
    id: state.nextEntityId++,
    type,
    settlementId: check.settlementId,
    centre,
    stage: BuildingStage.Planned,
    tick,
    reason: 'Ordered by you',
    priority: 1,
    byPlayer: true,
  });
  building.order = Math.max(building.id, ...queue.map((b) => b.order + 1));
  state.buildings.push(building);
  state.mapRevision++;
  logPlanning(state.planning, tick, `${placeName(state, check.settlementId)}Ordered ${def.name.toLowerCase()} at ${centre.x}, ${centre.y}`);
  return { ok: true, message: `${def.name} ordered: it starts once its materials are in store.`, id: building.id, check };
}

function placeName(state: SimulationState, settlementId: number): string {
  return state.settlements.length > 1 ? `${state.settlements.find((s) => s.id === settlementId)?.name ?? ''}: ` : '';
}

/** Takes a building off the map: frees its footprint, drops its open jobs, rehouses its people. */
function removeBuilding(state: SimulationState, services: Pick<SimServices, 'paths'>, b: Building): void {
  const { world, occupancy } = state;
  const tiles = new Set<number>();
  for (let y = b.y; y < b.y + b.height; y++) {
    for (let x = b.x; x < b.x + b.width; x++) {
      const i = y * world.width + x;
      if (occupancy[i] === b.id) {
        occupancy[i] = 0;
        tiles.add(i);
      }
    }
  }
  if (tiles.size > 0) services.paths.invalidateTiles(tiles);
  removeOpenTasksFor(state.board, b.id);
  // Jobs already taken end themselves when their citizen finds the building gone;
  // a hauler's load goes back to storage (construction.settleCargo).
  const i = state.buildings.indexOf(b);
  if (i >= 0) state.buildings.splice(i, 1);
  for (const h of state.households) if (h.homeId === b.id) h.homeId = null;
  for (const c of state.citizens) if (c.homeId === b.id) c.homeId = null;
  assignHousing(state, b.settlementId);
  state.mapRevision++;
}

/** Cancels an unfinished building; everything delivered goes back into store. */
export function cancelProject(state: SimulationState, services: Pick<SimServices, 'paths'>, id: number, tick: number): CommandResult {
  const b = state.buildings.find((x) => x.id === id);
  if (!b) return { ok: false, message: 'No such building.' };
  if (b.stage === BuildingStage.Operating || b.stage === BuildingStage.Complete) return { ok: false, message: 'It is already finished: demolish it instead.' };
  const settlement = state.settlements.find((s) => s.id === b.settlementId);
  const refund: Partial<Record<Good, number>> = {};
  if (b.construction && settlement) {
    for (const g of ALL_GOODS) {
      const back = b.construction.delivered[g];
      if (back > 0) {
        returnGoods(settlement, g, back);
        refund[g] = back;
      }
    }
  }
  removeBuilding(state, services, b);
  const name = BUILDING_DEFS[b.type].name;
  logPlanning(state.planning, tick, `${placeName(state, b.settlementId)}Cancelled ${name.toLowerCase()}`);
  return { ok: true, message: `${name} cancelled${goodsText(refund, ': returned to store')}.` };
}

/** Pulls down a finished building and recovers part of its materials. */
export function demolishBuilding(state: SimulationState, services: Pick<SimServices, 'paths'>, id: number, tick: number): CommandResult {
  const b = state.buildings.find((x) => x.id === id);
  if (!b) return { ok: false, message: 'No such building.' };
  if (b.stage !== BuildingStage.Operating) return cancelProject(state, services, id, tick);
  if (b.type === 'communal_hall' || state.settlements.some((s) => s.storageBuildingId === b.id)) {
    return { ok: false, message: 'The communal hall is the heart of the settlement and cannot be pulled down.' };
  }
  const def = BUILDING_DEFS[b.type];
  const settlement = state.settlements.find((s) => s.id === b.settlementId);
  const refund: Partial<Record<Good, number>> = {};
  if (settlement) {
    const share = PLACEMENT.DEMOLISH_REFUND * (isOperational(b) ? 1 : 0.5);
    for (const g of ALL_GOODS) {
      const back = Math.floor((def.cost[g] ?? 0) * share) + (b.construction?.delivered[g] ?? 0);
      if (back > 0) {
        returnGoods(settlement, g, back);
        refund[g] = back;
      }
    }
  }
  removeBuilding(state, services, b);
  logPlanning(state.planning, tick, `${placeName(state, b.settlementId)}Demolished ${def.name.toLowerCase()}`);
  return { ok: true, message: `${def.name} pulled down${goodsText(refund, ': recovered')}.` };
}

/** Moves an unfinished project up or down its settlement's build queue, or to the front. */
export function moveProject(state: SimulationState, id: number, to: 'up' | 'down' | 'first'): CommandResult {
  const b = state.buildings.find((x) => x.id === id);
  if (!b || b.stage === BuildingStage.Operating) return { ok: false, message: 'Only unfinished buildings are in the queue.' };
  const queue = buildQueue(state, b.settlementId);
  const k = queue.indexOf(b);
  if (to === 'first') {
    if (k <= 0) return { ok: true, message: 'Already first.' };
    b.order = (queue[0] as Building).order - 1;
    return { ok: true, message: `${BUILDING_DEFS[b.type].name} moved to the front of the queue.` };
  }
  const other = queue[to === 'up' ? k - 1 : k + 1];
  if (!other) return { ok: true, message: to === 'up' ? 'Already first.' : 'Already last.' };
  // Swap places (orders may be equal after old saves: separate them first).
  const [lo, hi] = other.order === b.order ? [b.order, b.order + 1] : [Math.min(b.order, other.order), Math.max(b.order, other.order)];
  if (to === 'up') {
    b.order = lo;
    other.order = hi;
  } else {
    b.order = hi;
    other.order = lo;
  }
  return { ok: true, message: `${BUILDING_DEFS[b.type].name} moved ${to}.` };
}

function goodsText(goods: Partial<Record<Good, number>>, lead: string): string {
  const parts = Object.entries(goods)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([g, n]) => `${Math.floor(n as number)} ${g}`);
  return parts.length > 0 ? `${lead} ${parts.join(', ')}` : '';
}
