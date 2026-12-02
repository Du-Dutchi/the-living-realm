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
import { BUILDING_DEFS, BuildingStage, acceptsGood, isOperational, storageCapacity, sumOver, type Building } from '../buildings';
import { HOUSING, PRODUCTION, TIME } from '../config/balance';
import { tickToCalendar } from '../core/calendar';
import type { SimSystem, SimulationState, TickContext, WorldAnalysis } from '../core/types';
import { labourWeight } from '../policies';
import { ALL_GOODS, emptyStockpile, type Good, type Stockpile } from '../resources';
import { postJob } from '../tasks';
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

export interface HousingStatus {
  /** Beds in operating houses (not the hall). */
  readonly houseBeds: number;
  /** Citizens living in a house. */
  readonly housed: number;
  /** Citizens sleeping in the communal hall (or nowhere). */
  readonly unhoused: number;
  /** Beds in houses that are planned or being built. */
  readonly bedsUnderway: number;
}

const houseBedsOf = (d: { type: string; housing: number }): number => (d.type === 'communal_hall' ? 0 : d.housing);

export function isHouse(b: Building | undefined): boolean {
  return b !== undefined && houseBedsOf(BUILDING_DEFS[b.type]) > 0;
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
  return { houseBeds, housed, unhoused: pop - housed, bedsUnderway };
}

/** Moves citizens without a house into free beds. Returns how many moved. */
export function assignHousing(state: SimulationState, settlementId: number): number {
  const houses = state.buildings.filter((b) => b.settlementId === settlementId && isHouse(b) && isOperational(b));
  if (houses.length === 0) return 0;
  const occupants = new Map<number, number>();
  for (const c of state.citizens) if (c.homeId !== null) occupants.set(c.homeId, (occupants.get(c.homeId) ?? 0) + 1);
  let moves = 0;
  for (const c of state.citizens) {
    if (c.settlementId !== settlementId) continue;
    if (isHouse(state.buildings.find((b) => b.id === c.homeId))) continue;
    const free = houses.find((h) => (occupants.get(h.id) ?? 0) < BUILDING_DEFS[h.type].housing);
    if (!free) break;
    c.homeId = free.id;
    occupants.set(free.id, (occupants.get(free.id) ?? 0) + 1);
    moves++;
  }
  return moves;
}

/** Free beds in operating houses. */
export function freeHouseBeds(state: SimulationState, settlementId: number): number {
  const s = housingStatus(state, settlementId);
  return Math.max(0, s.houseBeds - s.housed);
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

/** Food one farm shift yields right now. */
export function farmYield(state: SimulationState, farm: Building, tick: number): number {
  const production = BUILDING_DEFS[farm.type].production;
  if (production?.kind !== 'farm') return 0;
  const season = PRODUCTION.FARM_SEASON[tickToCalendar(tick).seasonIndex] ?? 1;
  return Math.max(1, Math.round(production.yield * (PRODUCTION.FARM_FERTILITY_BASE + footprintFertility(state, farm)) * season));
}

/** Can a workshop start a batch (inputs available and unreserved)? */
export function canCraft(state: SimulationState, workshop: Building): boolean {
  const production = BUILDING_DEFS[workshop.type].production;
  if (production?.kind !== 'craft') return false;
  return ALL_GOODS.every((g) => availableGood(state, workshop.settlementId, g) >= (production.inputs[g] ?? 0));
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
      if (!production || (production.kind !== 'farm' && production.kind !== 'craft')) continue;
      const category = production.kind === 'farm' ? 'farming' : 'crafting';
      const weight = labourWeight(state.policies, category);
      const mine = state.board.tasks.filter((t) => t.kind === 'operate' && t.buildingId === b.id);
      const working = isOperational(b) && b.access !== null && weight > 0.02;
      const wanted = working ? def.workers : 0;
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
