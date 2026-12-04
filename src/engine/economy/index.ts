/**
 * Economy module: storage logistics, material reservations, capacities and
 * production (farms, workshops, tool wear).
 *
 * Storage is pooled per settlement for now: every operating store (the hall,
 * warehouses, granaries, camps for their own good) is a physical drop-off /
 * pick-up point, but the goods count against one settlement stockpile.
 * Per-building inventories and carting between stores arrive with the
 * logistics phase.
 *
 * Reservations: a construction or repair job reserves its full material bill
 * the moment it is approved (site reservation). Reserved goods stay in storage
 * until a hauler picks them up, but nothing else may use them: `availableGood`
 * is the stockpile minus every reservation.
 */
import { hazardEffects } from '../hazards/effects';
import { modifiers } from '../progress';
import { BUILDING_DEFS, BuildingStage, BuildingType, acceptsGood, farmGroup, isOperational, storageCapacity, sumOver, type Building } from '../buildings';
import { HUNTING, HOUSING, PRODUCTION, RANCH, TIME } from '../config/balance';
import { tickToCalendar } from '../core/calendar';
import type { SimSystem, SimulationState, TickContext, WorldAnalysis } from '../core/types';
import { labourWeight, policyOf } from '../policies';
import { ALL_GOODS, emptyStockpile, type Good, type Stockpile } from '../resources';
import { postJob } from '../tasks';
import { dailyFoodNeed } from '../wellbeing/metrics';
import { ranchUse } from '../wildlife';
import type { TilePoint } from '../world/WorldMap';

function octile(a: TilePoint, b: TilePoint): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

// ── Stock, reservations and capacity ───────────────────────────────────────

/** Materials held in storage for construction/repair jobs. */
export function reservedGoods(state: SimulationState, settlementId: number): Stockpile {
  const r = emptyStockpile();
  for (const b of state.buildings) {
    if (b.settlementId !== settlementId || !b.construction) continue;
    for (const g of ALL_GOODS) r[g] += b.construction.reserved[g];
  }
  return r;
}

/** Stock nobody has claimed. */
export function availableGood(state: SimulationState, settlementId: number, good: Good): number {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  if (!settlement) return 0;
  let reserved = 0;
  for (const b of state.buildings) {
    if (b.settlementId === settlementId && b.construction) reserved += b.construction.reserved[good];
  }
  return Math.max(0, settlement.stockpile[good] - reserved);
}

/** Material bills of projects still waiting for materials (drives gathering demand). */
export function pendingMaterialNeeds(state: SimulationState, settlementId: number): Stockpile {
  const need = emptyStockpile();
  for (const b of state.buildings) {
    if (b.settlementId !== settlementId || b.stage !== BuildingStage.Planned || !b.construction) continue;
    for (const g of ALL_GOODS) need[g] += b.construction.required[g];
  }
  return need;
}

export function settlementCapacity(state: SimulationState, settlementId: number): Stockpile {
  return storageCapacity(state.buildings, settlementId);
}

/** Nearest operating store with a door that accepts `good`. */
export function nearestStore(state: SimulationState, settlementId: number, from: TilePoint, good: Good): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of state.buildings) {
    if (b.settlementId !== settlementId || !b.access || !acceptsGood(b, good)) continue;
    const d = octile(from, b.access);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

// ── Housing and water ──────────────────────────────────────────────────────
//
// Households share a home. Houses take whole households up to their beds;
// the communal hall shelters everyone else (crowded beyond its beds).

export interface HousingStatus {
  /** Beds in operating houses (not the hall). */
  readonly houseBeds: number;
  /** Citizens living in a house. */
  readonly housed: number;
  /** Citizens sheltering in the communal hall (or with no home at all). */
  readonly unhoused: number;
  /** Beds in houses that are planned or being built. */
  readonly bedsUnderway: number;
  /** Hall residents beyond its beds. */
  readonly hallOvercrowding: number;
}

const houseBedsOf = (d: { type: string; housing: number }): number => (d.type === 'communal_hall' ? 0 : d.housing);

export function isHouse(b: Building | undefined): boolean {
  return b !== undefined && houseBedsOf(BUILDING_DEFS[b.type]) > 0;
}

function residentsByHome(state: SimulationState): Map<number, number> {
  const residents = new Map<number, number>();
  for (const c of state.citizens) if (c.homeId !== null) residents.set(c.homeId, (residents.get(c.homeId) ?? 0) + 1);
  return residents;
}

export function housingStatus(state: SimulationState, settlementId: number): HousingStatus {
  const houseBeds = sumOver(state.buildings, settlementId, houseBedsOf);
  const bedsUnderway = sumOver(state.buildings, settlementId, houseBedsOf, (b) => b.stage !== BuildingStage.Operating);
  let housed = 0;
  let pop = 0;
  for (const c of state.citizens) {
    if (c.settlementId !== settlementId) continue;
    pop++;
    if (isHouse(state.buildings.find((b) => b.id === c.homeId))) housed++;
  }
  const residents = residentsByHome(state);
  let hallOvercrowding = 0;
  for (const b of state.buildings) {
    if (b.settlementId !== settlementId || b.type !== 'communal_hall') continue;
    hallOvercrowding += Math.max(0, (residents.get(b.id) ?? 0) - BUILDING_DEFS[b.type].housing);
  }
  return { houseBeds, housed, unhoused: pop - housed, bedsUnderway, hallOvercrowding };
}

/** Operating houses with no household living in them. */
export function emptyHouses(state: SimulationState, settlementId: number): Building[] {
  const occupied = new Set<number>();
  for (const h of state.households) if (h.homeId !== null) occupied.add(h.homeId);
  return state.buildings.filter((b) => b.settlementId === settlementId && isHouse(b) && isOperational(b) && !occupied.has(b.id));
}

/** Spare beds in each household's house (beds − household size), by house id. */
export function freeBedsByHouse(state: SimulationState, settlementId: number): Map<number, number> {
  const free = new Map<number, number>();
  for (const h of state.households) {
    if (h.settlementId !== settlementId || h.homeId === null) continue;
    const b = state.buildings.find((x) => x.id === h.homeId);
    if (!b || !isHouse(b)) continue;
    free.set(b.id, BUILDING_DEFS[b.type].housing - h.memberIds.length);
  }
  for (const b of emptyHouses(state, settlementId)) free.set(b.id, BUILDING_DEFS[b.type].housing);
  return free;
}

/** Total beds in houses nobody lives in. */
export function freeHouseBeds(state: SimulationState, settlementId: number): number {
  return emptyHouses(state, settlementId).reduce((n, b) => n + BUILDING_DEFS[b.type].housing, 0);
}

/** Beds in the largest empty house (a newcomer household needs a house of its own). */
export function largestFreeHouse(state: SimulationState, settlementId: number): number {
  return emptyHouses(state, settlementId).reduce((n, b) => Math.max(n, BUILDING_DEFS[b.type].housing), 0);
}

/** A family (couple or parent with children) needs a house of its own; a single adult can lodge. */
export function isFamilyHousehold(state: SimulationState, h: { memberIds: readonly number[] }): boolean {
  return h.memberIds.length > 1 || h.memberIds.some((id) => state.citizens.find((c) => c.id === id)?.partnerId != null);
}

/**
 * Houses households. A family gets a house of its own (room to raise
 * children); single adults lodge together, several to a house, up to its
 * beds. Households keep a home that still suits them; the rest — newly formed
 * households, newcomers, those whose house is gone — move into a free house
 * (families first, then larger households) or a lodging house with room, or
 * else shelter in the communal hall. Returns how many households moved.
 */
export function assignHousing(state: SimulationState, settlementId: number): number {
  const hall = state.buildings.find((b) => b.settlementId === settlementId && b.type === 'communal_hall' && isOperational(b));
  const houses = state.buildings.filter((b) => b.settlementId === settlementId && isHouse(b) && isOperational(b));
  const households = state.households.filter((h) => h.settlementId === settlementId).sort((a, b) => a.id - b.id);
  /** House id → 'family' (exclusive) or remaining lodging beds. */
  const use = new Map<number, 'family' | number>();
  const waiting: typeof households = [];
  let moves = 0;

  for (const h of households) {
    const home = h.homeId === null ? undefined : houses.find((b) => b.id === h.homeId);
    const beds = home ? BUILDING_DEFS[home.type].housing : 0;
    const current = home ? use.get(home.id) : undefined;
    if (home && isFamilyHousehold(state, h)) {
      if (current === undefined && beds >= h.memberIds.length) {
        use.set(home.id, 'family');
        continue;
      }
    } else if (home) {
      const left = current === undefined ? beds : current;
      if (left !== 'family' && left >= h.memberIds.length) {
        use.set(home.id, left - h.memberIds.length);
        continue;
      }
    }
    waiting.push(h);
  }
  waiting.sort(
    (a, b) =>
      Number(isFamilyHousehold(state, b)) - Number(isFamilyHousehold(state, a)) ||
      b.memberIds.length - a.memberIds.length ||
      a.id - b.id,
  );
  for (const h of waiting) {
    const before = h.homeId;
    const size = h.memberIds.length;
    let home: number | null = null;
    if (isFamilyHousehold(state, h)) {
      const free = houses.find((b) => !use.has(b.id) && BUILDING_DEFS[b.type].housing >= size);
      if (free) {
        use.set(free.id, 'family');
        home = free.id;
      }
    } else {
      // Lodge where there's room, filling lodging houses before opening an empty one.
      const lodging = houses.find((b) => {
        const left = use.get(b.id);
        return typeof left === 'number' && left >= size;
      });
      const target = lodging ?? houses.find((b) => !use.has(b.id) && BUILDING_DEFS[b.type].housing >= size);
      if (target) {
        const left = use.get(target.id);
        use.set(target.id, (typeof left === 'number' ? left : BUILDING_DEFS[target.type].housing) - size);
        home = target.id;
      }
    }
    h.homeId = home ?? hall?.id ?? null;
    if (h.homeId !== before) moves++;
  }
  for (const h of households) {
    for (const id of h.memberIds) {
      const c = state.citizens.find((x) => x.id === id);
      if (c) c.homeId = h.homeId;
    }
  }
  return moves;
}

/**
 * People the water supply supports: natural fresh water near the hall plus
 * wells (operating ones by default; pass `include` to count projects too).
 */
export function waterCapacity(
  state: SimulationState,
  settlementId: number,
  analysis: WorldAnalysis,
  include?: (b: Building) => boolean,
): number {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  let natural = 0;
  if (settlement) {
    const i = settlement.center.y * state.world.width + settlement.center.x;
    if ((analysis.freshWaterDistance[i] ?? 0xffff) <= HOUSING.NATURAL_WATER_DISTANCE) natural = HOUSING.NATURAL_WATER;
  }
  return natural + sumOver(state.buildings, settlementId, (d) => d.water, include);
}

// ── Tools ──────────────────────────────────────────────────────────────────

/** 0..1: tools per citizen against the target. */
export function toolCoverage(state: SimulationState, settlementId: number): number {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  let pop = 0;
  for (const c of state.citizens) if (c.settlementId === settlementId) pop++;
  if (!settlement || pop === 0) return 0;
  return Math.min(1, settlement.stockpile.tools / (pop * PRODUCTION.TOOLS_PER_CITIZEN));
}

/** Work speed multiplier from tools (1 … 1 + TOOL_SPEED_BONUS). */
export function toolSpeed(state: SimulationState, settlementId: number): number {
  return 1 + PRODUCTION.TOOL_SPEED_BONUS * toolCoverage(state, settlementId);
}

// ── Production ─────────────────────────────────────────────────────────────

/** Average soil fertility over a footprint. */
export function footprintFertility(state: Pick<SimulationState, 'world'>, b: Pick<Building, 'x' | 'y' | 'width' | 'height'>): number {
  let sum = 0;
  for (let y = b.y; y < b.y + b.height; y++) {
    for (let x = b.x; x < b.x + b.width; x++) sum += state.world.fertility[y * state.world.width + x] ?? 0;
  }
  return sum / (b.width * b.height);
}

/** Yield multiplier for a group of `size` farms worked field to field. */
export function farmGroupFactor(size: number): number {
  if (size === PRODUCTION.FARM_GROUP_SIZE) return 1 + PRODUCTION.FARM_GROUP_BONUS;
  if (size > PRODUCTION.FARM_GROUP_SIZE) return Math.max(PRODUCTION.FARM_CROWDING_FLOOR, 1 - PRODUCTION.FARM_CROWDING_PENALTY * (size - PRODUCTION.FARM_GROUP_SIZE));
  return 1;
}

/** How many farms this farm's group has (finished ones; fields still being laid out don't count yet). */
export function farmGroupSize(state: SimulationState, farm: Building): number {
  const farms = state.buildings.filter((b) => b.type === BuildingType.Farm && (b.stage === BuildingStage.Operating || b.stage === BuildingStage.Complete));
  return 1 + farmGroup(farms, farm).length;
}

/** Food one farm shift yields right now. */
export function farmYield(state: SimulationState, farm: Building, tick: number): number {
  const production = BUILDING_DEFS[farm.type].production;
  if (production?.kind !== 'farm') return 0;
  const season = PRODUCTION.FARM_SEASON[tickToCalendar(tick).seasonIndex] ?? 1;
  const known = 1 + modifiers(state).farmYield;
  const hazard = hazardEffects(state, farm.settlementId).farmYield;
  const group = farmGroupFactor(farmGroupSize(state, farm));
  return Math.max(hazard < 1 ? 0 : 1, Math.round(production.yield * (PRODUCTION.FARM_FERTILITY_BASE + footprintFertility(state, farm)) * group * season * known * hazard));
}

/** Can a workshop start a batch (inputs available and unreserved)? */
export function canCraft(state: SimulationState, workshop: Building): boolean {
  const production = BUILDING_DEFS[workshop.type].production;
  if (production?.kind !== 'craft') return false;
  return ALL_GOODS.every((g) => availableGood(state, workshop.settlementId, g) >= (production.inputs[g] ?? 0));
}

/**
 * Should this ranch slaughter an animal now? When the settlement has fewer
 * than SLAUGHTER_BELOW_DAYS of food (× the Food production weight, 0.5–1.5),
 * keeping KEEP head back as breeding stock unless food is critical.
 */
export function slaughterWanted(state: SimulationState, ranch: Building): boolean {
  const settlement = state.settlements.find((s) => s.id === ranch.settlementId);
  if (!settlement) return false;
  const need = dailyFoodNeed(state, ranch.settlementId);
  const days = need > 0 ? settlement.stockpile.food / need : Infinity;
  const critical = days < HUNTING.CRITICAL_FOOD_DAYS;
  const weight = Math.min(1.5, Math.max(0.5, labourWeight(policyOf(state, ranch.settlementId), 'farming')));
  const penned = ranchUse(state, ranch.id).penned;
  return penned > (critical ? 0 : RANCH.KEEP) && days < RANCH.SLAUGHTER_BELOW_DAYS * weight;
}

const OPERATE_REFRESH_TICKS = 20;

/**
 * Keeps operate jobs posted at every working farm and workshop (one per
 * worker slot, none while policy ignores the work), and wears tools out daily.
 */
export class ProductionSystem implements SimSystem {
  readonly id = 'economy.production';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % TIME.TICKS_PER_DAY === 0) {
      for (const s of state.settlements) {
        const worn = s.stockpile.tools * PRODUCTION.TOOL_WEAR_PER_DAY;
        s.stockpile.tools = Math.max(0, s.stockpile.tools - worn);
        s.ledger.consumed.tools += worn;
      }
    }
    if (tick % OPERATE_REFRESH_TICKS !== 5) return;

    for (const b of state.buildings) {
      const def = BUILDING_DEFS[b.type];
      const production = def.production;
      if (!production || (production.kind !== 'farm' && production.kind !== 'craft' && production.kind !== 'study' && production.kind !== 'ranch')) continue;
      const category = production.kind === 'farm' || production.kind === 'ranch' ? 'farming' : production.kind === 'craft' ? 'crafting' : 'research';
      const weight = labourWeight(policyOf(state, b.settlementId), category);
      const mine = state.board.tasks.filter((t) => t.kind === 'operate' && t.buildingId === b.id);
      const working = isOperational(b) && b.access !== null && weight > 0.02;
      // A ranch posts its one butchering job only when food runs short.
      const wanted = !working ? 0 : production.kind === 'study' ? production.scholars : production.kind === 'ranch' ? (slaughterWanted(state, b) ? 1 : 0) : def.workers;
      // Remove surplus open jobs (the building broke down, or policy ignores the work).
      let excess = mine.length - wanted;
      for (const t of mine) {
        if (excess <= 0) break;
        if (t.reservedBy !== null) continue;
        state.board.tasks.splice(state.board.tasks.indexOf(t), 1);
        excess--;
      }
      if (!working || !b.access) continue;
      for (let n = mine.length; n < wanted; n++) {
        postJob(
          state.board,
          {
            kind: 'operate',
            category,
            settlementId: b.settlementId,
            buildingId: b.id,
            tileIndex: b.access.y * state.world.width + b.access.x,
            x: b.access.x,
            y: b.access.y,
          },
          tick,
        );
      }
    }
  }
}
