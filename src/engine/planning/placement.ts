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
  ageName,
  bedsOf,
  constructionProgress,
  hasWorkOrder,
  newConstruction,
  rateOf,
  ranchCapacityOf,
  storageOf,
  upgradeCost,
  waterOf,
  workLabel,
  accessCandidates,
  buildingCentre,
  createBuilding,
  edgesTouch,
  farmGroup,
  buildingFootprint,
  type Building,
  type BuildingType,
  type BuildingRotation,
} from '../buildings';
import { ALL_BUILDING_TYPES } from '../config/buildings';
import { PLACEMENT, PLANNING, PRODUCTION, RANCH, UPGRADES } from '../config/balance';
import { demolitionRefund, refundDelivered, removeBuilding } from '../construction';
import type { SimServices, SimulationState } from '../core/types';
import { availableGood, farmGroupFactor, slaughterWanted } from '../economy';
import { isPreparedByPath } from '../infrastructure';
import { ALL_SPECIES, ranchCapacity, ranchUse, SPECIES_NAMES } from '../wildlife';
import { buildingUnlocked } from '../progress';
import { ALL_GOODS, ResourceType, type Good } from '../resources';
import { removeOpenTasksFor } from '../tasks';
import { TERRAIN_INFO, type Terrain } from '../world/terrain';
import type { TilePoint } from '../world/WorldMap';
import { createSiteContext, evaluateSite, rectGap, resourceNear, type SiteContext } from './sites';
import { logPlanning } from './state';

/** What the player can order (the communal hall comes only with a new settlement). */
export const CATALOG_TYPES: readonly BuildingType[] = ALL_BUILDING_TYPES.filter((t) => BUILDING_DEFS[t].plannable);

export interface PlacementCheck {
  readonly ok: boolean;
  /** Why it can't go here (null when ok). */
  readonly reason: string | null;
  readonly type: BuildingType;
  readonly rotation: BuildingRotation;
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
  rotation: BuildingRotation = 0,
): PlacementCheck {
  const def = BUILDING_DEFS[type];
  const rect = { ...buildingFootprint(def, centre, rotation), rotation };
  const notes: string[] = [];
  const base = { type, ...rect };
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
      if (state.redOnes.vines.has(i)) return refuse('Clear the red vines before building here.', settlementId);
      if (!isPreparedByPath(state, i)) {
        const terrain = world.terrain[i] as Terrain;
        const info = TERRAIN_INFO[terrain];
        if (!info.walkable || info.isWater) return refuse(`Can't build on ${info.name.toLowerCase()}.`, settlementId);
        const r = world.resource[i];
        if (r === ResourceType.Timber) return refuse('Lay a path to prepare this wooded tile for building.', settlementId);
        if (r !== ResourceType.None && r !== ResourceType.WildFood) return refuse('Lay a path to prepare this rocky tile for building.', settlementId);
        if (!req.allowed.includes(terrain) || (world.buildSuitability[i] as number) < req.minSuitability) {
          return refuse('Lay a path to prepare this rough ground for building.', settlementId);
        }
      }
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
    const bothDefences = def.defenceHealth !== undefined && BUILDING_DEFS[b.type].defenceHealth !== undefined;
    if (gap < (bothFarms || bothDefences ? 0 : PLANNING.SITE_SPACING)) {
      return refuse(gap < 0 ? `Overlaps the ${BUILDING_DEFS[b.type].name.toLowerCase()} there.` : 'Leave a free tile between buildings (only fields may touch).', settlementId);
    }
    if (!bothDefences && b.access && b.access.x >= rect.x && b.access.x < rect.x + rect.width && b.access.y >= rect.y && b.access.y < rect.y + rect.height) {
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
    const amount = resourceNear(ctx, centre, category, radius, rect);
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
  const site = evaluateSite(ctx, type, centre, 0, false, rotation);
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
  /** A new building, or an upgrade or demolition of a finished one. */
  readonly work: 'build' | 'upgrade' | 'demolish';
}

export function buildQueueView(state: SimulationState, settlementId: number): QueueEntry[] {
  return buildQueue(state, settlementId).map((b) => ({
    id: b.id,
    type: b.type,
    name: BUILDING_DEFS[b.type].name,
    stage: b.stage,
    stageLabel: hasWorkOrder(b) ? workLabel(b) : STAGE_LABELS[b.stage],
    progress: b.construction && b.construction.kind !== 'repair' ? constructionProgress(b.construction) : b.stage === BuildingStage.Operating ? 0 : 1,
    location: buildingCentre(b),
    byPlayer: b.byPlayer,
    work: !hasWorkOrder(b) ? 'build' : b.construction?.kind === 'demolish' ? 'demolish' : 'upgrade',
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
  readonly defenceHealth: string | null;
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
  /** 1–5 and its age's name ("Settlement Age"). */
  readonly level: number;
  readonly levelName: string;
  /** Three to five key numbers for the context menu. */
  readonly stats: ReadonlyArray<{ readonly label: string; readonly value: string }>;
  readonly upgrade: UpgradeInfo;
  /** Being pulled down by citizens (cancelling leaves it standing). */
  readonly demolishing: boolean;
  /** An upgrade or demolition order that can be cancelled. */
  readonly workOrder: 'upgrade' | 'demolish' | null;
}

/** Whether a building can be upgraded now, to what, for what, and what it gains. */
export interface UpgradeInfo {
  /** The level an upgrade would reach, or null at the newest style. */
  readonly toLevel: number | null;
  readonly toName: string | null;
  /** Can be ordered now. */
  readonly available: boolean;
  /** Why not ("Reach the Agricultural Age", "Already the newest style", "Upgrade under way", "Not finished yet", "Being pulled down"). */
  readonly reason: string | null;
  /** Each material: in store (free) and needed. */
  readonly materials: ReadonlyArray<{ readonly good: Good; readonly have: number; readonly need: number }>;
  /** "Short of 12 wood": the order would wait in the queue for it. */
  readonly shortfall: string | null;
  /** What the upgrade brings, e.g. "beds 4 → 5". */
  readonly gains: string;
}

/** The upgrade line for a building (also used for commands). */
export function upgradeInfo(state: SimulationState, b: Building): UpgradeInfo {
  const max = UPGRADES.MAX_LEVEL;
  const toLevel = BUILDING_DEFS[b.type].defenceHealth === undefined && b.level < max ? b.level + 1 : null;
  const cost = toLevel === null ? {} : upgradeCost(b.type, toLevel);
  const materials = ALL_GOODS.filter((g) => (cost[g] ?? 0) > 0).map((g) => ({ good: g, have: Math.floor(availableGood(state, b.settlementId, g)), need: cost[g] ?? 0 }));
  const short = materials.filter((m) => m.have < m.need).map((m) => `${m.need - m.have} ${m.good}`);
  let reason: string | null = null;
  if (BUILDING_DEFS[b.type].defenceHealth !== undefined) reason = 'No upgrade available';
  else if (b.stage !== BuildingStage.Operating) reason = 'Not finished yet';
  else if (b.construction?.kind === 'demolish') reason = 'Being pulled down';
  else if (b.upgradeOrder !== null || b.construction?.kind === 'upgrade') reason = 'Upgrade under way';
  else if (toLevel === null) reason = 'Already the newest style';
  else if (toLevel > state.progress.age) reason = `Reach the ${ageName(toLevel)}`;
  return {
    toLevel,
    toName: toLevel === null ? null : ageName(toLevel),
    available: reason === null,
    reason,
    materials,
    shortfall: short.length > 0 ? `Short of ${short.join(', ')}` : null,
    gains: toLevel === null ? '' : levelGains(b, toLevel),
  };
}

/** What changes from a building's level to `to`: "beds 4 → 5 · storage +50 %". */
export function levelGains(b: Building, to: number): string {
  const next = { ...b, level: to };
  const parts: string[] = [];
  if (b.type === 'house' && bedsOf(next) !== bedsOf(b)) parts.push(`beds ${bedsOf(b)} → ${bedsOf(next)}`);
  const total = (x: Building): number => Object.values(storageOf(x)).reduce((n: number, v) => n + (v ?? 0), 0);
  if (total(next) !== total(b)) parts.push(`storage ${total(b)} → ${total(next)}`);
  if (waterOf(next) !== waterOf(b)) parts.push(`water for ${waterOf(b)} → ${waterOf(next)}`);
  if (ranchCapacityOf(next) !== ranchCapacityOf(b)) parts.push(`livestock ${ranchCapacityOf(b)} → ${ranchCapacityOf(next)}`);
  const rate = (x: Building): number => rateOf({ ...x, construction: null });
  if (rate(next) !== rate(b)) parts.push(`output +${Math.round((rate(next) / rate(b) - 1) * 100)} %`);
  return parts.length > 0 ? parts.join(' · ') : 'the new style';
}

function keyStats(state: SimulationState, b: Building, defenceHealth: string | null): Array<{ label: string; value: string }> {
  const def = BUILDING_DEFS[b.type];
  const out: Array<{ label: string; value: string }> = [];
  const residents = state.citizens.filter((x) => x.homeId === b.id).length;
  const beds = b.type === 'communal_hall' ? def.housing : bedsOf(b);
  if (beds > 0) out.push({ label: 'Residents', value: `${residents} / ${beds} beds` });
  const storage = storageOf(b);
  const kinds = ALL_GOODS.filter((g) => (storage[g] ?? 0) > 0);
  if (kinds.length > 0) out.push({ label: 'Storage', value: kinds.map((g) => `${storage[g]} ${g}`).join(', ') });
  if (def.workers > 0) {
    const working = state.citizens.filter((x) => x.action.buildingId === b.id && x.action.kind === 'operate').length;
    out.push({ label: 'Workers', value: `${working} / ${def.workers}` });
  }
  if (waterOf(b) > 0) out.push({ label: 'Water', value: `for ${waterOf(b)} people` });
  if (def.production?.kind === 'ranch') {
    const use = ranchUse(state, b.id);
    out.push({ label: 'Livestock', value: `${use.penned} / ${ranchCapacity(b)}` });
  }
  if (defenceHealth !== null) {
    out.push({ label: 'Health', value: defenceHealth });
    if (b.condition < 100) out.push({ label: 'Condition', value: `${Math.round(b.condition)} %` });
  } else if (b.stage === BuildingStage.Operating) out.push({ label: 'Condition', value: `${Math.round(b.condition)} %` });
  return out.slice(0, 5);
}

export function buildingView(state: SimulationState, id: number): BuildingView | null {
  const b = state.buildings.find((x) => x.id === id);
  if (!b) return null;
  const def = BUILDING_DEFS[b.type];
  const finished = b.stage === BuildingStage.Operating;
  const maxHealth = def.defenceHealth;
  const defenceHealth = maxHealth === undefined ? null : `${maxHealth - (state.redOnes.buildingHits.get(b.id) ?? 0)} / ${maxHealth}`;
  const inQueue = !finished || hasWorkOrder(b);
  const queue = inQueue ? buildQueue(state, b.settlementId) : [];
  const c = b.construction;
  const refund = finished ? demolitionRefund(b) : { ...(c ? Object.fromEntries(ALL_GOODS.filter((g) => c.delivered[g] > 0).map((g) => [g, c.delivered[g]])) : {}) };
  const hall = b.type === 'communal_hall' || state.settlements.some((s) => s.storageBuildingId === b.id);
  return {
    id: b.id,
    type: b.type,
    name: def.name,
    description: def.description,
    settlement: state.settlements.find((s) => s.id === b.settlementId)?.name ?? '',
    stageLabel: finished && !c && defenceHealth !== null && b.condition === 100 ? 'Operating' : workLabel(b),
    finished,
    condition: b.condition,
    defenceHealth,
    progress: c ? constructionProgress(c) : null,
    materials: c ? ALL_GOODS.filter((g) => c.required[g] > 0).map((g) => `${Math.floor(c.delivered[g])}/${c.required[g]} ${g}`).join(' · ') : null,
    queuePosition: inQueue ? queue.indexOf(b) + 1 : null,
    queueLength: queue.length,
    residents: state.citizens.filter((x) => x.homeId === b.id).length,
    byPlayer: b.byPlayer,
    locked: hall ? 'The communal hall is the heart of the settlement.' : null,
    refund: goodsText(refund, '').trim() || 'nothing',
    ranch: ranchInfo(state, b),
    level: b.level,
    levelName: ageName(b.level),
    stats: keyStats(state, b, defenceHealth),
    upgrade: upgradeInfo(state, b),
    demolishing: c?.kind === 'demolish',
    workOrder: !hasWorkOrder(b) ? null : c?.kind === 'demolish' ? 'demolish' : 'upgrade',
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

/** The settlement's unfinished projects, upgrades and demolitions in queue order (repairs excluded). */
export function buildQueue(state: SimulationState, settlementId: number): Building[] {
  return state.buildings
    .filter((b) => b.settlementId === settlementId && (b.stage !== BuildingStage.Operating || hasWorkOrder(b)))
    .sort((a, b) => a.order - b.order || a.id - b.id);
}

/** Orders a building: it is planned at once and waits in the queue for materials. */
export function orderBuilding(state: SimulationState, services: Pick<SimServices, 'analysis'>, type: BuildingType, centre: TilePoint, tick: number, rotation: BuildingRotation = 0): CommandResult & { readonly check: PlacementCheck } {
  const check = checkPlacement(state, services, type, centre, undefined, rotation);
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
    rotation,
  });
  if (rotation || def.defenceHealth !== undefined) building.access = check.access;
  building.order = Math.max(building.id, ...queue.map((b) => b.order + 1));
  state.buildings.push(building);
  state.mapRevision++;
  logPlanning(state.planning, tick, `${placeName(state, check.settlementId)}Ordered ${def.name.toLowerCase()} at ${centre.x}, ${centre.y}`);
  return { ok: true, message: `${def.name} ordered: it starts once its materials are in store.`, id: building.id, check };
}

function placeName(state: SimulationState, settlementId: number): string {
  return state.settlements.length > 1 ? `${state.settlements.find((s) => s.id === settlementId)?.name ?? ''}: ` : '';
}

/** Cancels an unfinished building; everything delivered goes back into store. */
export function cancelProject(state: SimulationState, services: Pick<SimServices, 'paths'>, id: number, tick: number): CommandResult {
  const b = state.buildings.find((x) => x.id === id);
  if (!b) return { ok: false, message: 'No such building.' };
  if (hasWorkOrder(b)) return cancelWorkOrder(state, b, tick);
  if (b.stage === BuildingStage.Operating || b.stage === BuildingStage.Complete) return { ok: false, message: 'It is already finished: demolish it instead.' };
  const refund = refundDelivered(state, b);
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
  if (b.construction?.kind === 'demolish') return { ok: true, message: `The ${def.name.toLowerCase()} is already being pulled down.` };
  // An upgrade (or repair) under way is called off first: its delivered materials go back into store.
  let note = '';
  if (b.construction) {
    const back = refundDelivered(state, b);
    if (b.construction.kind === 'upgrade') note = ` The upgrade is called off${goodsText(back, ': returned to store')}.`;
  } else if (b.upgradeOrder !== null) note = ' The upgrade order is called off.';
  removeOpenTasksFor(state.board, b.id);
  b.upgradeOrder = null;
  b.construction = newConstruction('demolish', {}, Math.max(1, Math.round(def.buildWork * PLACEMENT.DEMOLISH_WORK_SHARE)));
  b.order = nextOrder(state, b.settlementId, b);
  logPlanning(state.planning, tick, `${placeName(state, b.settlementId)}Ordered the ${def.name.toLowerCase()} pulled down`);
  return { ok: true, message: `Citizens will pull the ${def.name.toLowerCase()} down${goodsText(demolitionRefund(b), ', recovering')}.${note}` };
}

/** Orders a finished building upgraded to the next level: it joins the build queue and waits for its materials. */
export function orderUpgrade(state: SimulationState, id: number, tick: number): CommandResult {
  const b = state.buildings.find((x) => x.id === id);
  if (!b) return { ok: false, message: 'No such building.' };
  const info = upgradeInfo(state, b);
  const name = BUILDING_DEFS[b.type].name;
  if (!info.available || info.toLevel === null) return { ok: false, message: `${name}: ${info.reason ?? "can't be upgraded"}.` };
  b.upgradeOrder = info.toLevel;
  b.order = nextOrder(state, b.settlementId, b);
  logPlanning(state.planning, tick, `${placeName(state, b.settlementId)}Ordered ${name.toLowerCase()} upgraded to the ${info.toName}`);
  return { ok: true, message: `${name} upgrade to the ${info.toName} ordered${info.shortfall ? `: it waits for its materials (${info.shortfall.toLowerCase()})` : ''}.` };
}

/** Calls off an upgrade or demolition order; delivered materials go back into store and the building stands as it was. */
function cancelWorkOrder(state: SimulationState, b: Building, tick: number): CommandResult {
  const name = BUILDING_DEFS[b.type].name;
  const what = b.construction?.kind === 'demolish' ? 'demolition' : 'upgrade';
  const refund = b.construction && b.construction.kind !== 'repair' ? refundDelivered(state, b) : {};
  if (b.construction && b.construction.kind !== 'repair') {
    b.construction = null;
    removeOpenTasksFor(state.board, b.id);
  }
  b.upgradeOrder = null;
  logPlanning(state.planning, tick, `${placeName(state, b.settlementId)}Called off the ${name.toLowerCase()} ${what}`);
  return { ok: true, message: `${name} ${what} called off${goodsText(refund, ': returned to store')}.` };
}

/** The place at the back of a settlement's build queue. */
function nextOrder(state: SimulationState, settlementId: number, b: Building): number {
  return Math.max(b.id, state.nextEntityId, ...buildQueue(state, settlementId).filter((x) => x !== b).map((x) => x.order + 1));
}

/** Moves an unfinished project up or down its settlement's build queue, or to the front. */
export function moveProject(state: SimulationState, id: number, to: 'up' | 'down' | 'first'): CommandResult {
  const b = state.buildings.find((x) => x.id === id);
  if (!b || (b.stage === BuildingStage.Operating && !hasWorkOrder(b))) return { ok: false, message: 'Only unfinished buildings, upgrades and demolitions are in the queue.' };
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
