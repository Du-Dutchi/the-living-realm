/**
 * Construction module: turns planned buildings into real ones.
 *
 *   planned ──(materials available)──▶ site_reserved ──▶ supplying ──▶ constructing ──▶ complete ──▶ operating
 *
 * - A planned building waits until the settlement has its *entire* material
 *   bill free in storage. Only then is the site staked out (footprint stamped
 *   into the occupancy grid) and the bill reserved. Construction never starts
 *   on materials the settlement doesn't have.
 * - Haul jobs move reserved materials, one load at a time, from storage to the
 *   site. Every unit is carried by a citizen.
 * - Once everything has been delivered, build jobs (one per builder slot)
 *   accumulate labour until the building is complete.
 * - Completion applies effects (housing, storage, jobs) and the building
 *   starts operating.
 * - Operating buildings decay; below REPAIR_BELOW a repair job is opened that
 *   reuses the same pipeline (reserve → haul → work) while the building keeps
 *   working.
 * - Upgrades the player orders (`upgradeOrder`) wait in the build queue until
 *   their whole bill is free in store, then reserve it, fold in any repair, and
 *   run the same pipeline; the building keeps working (at reduced output while
 *   builders are on site). Finishing raises its level and restores condition.
 * - Demolition orders are labour only; when the work is done the building
 *   comes down and part of its cost goes back into store.
 */
import {
  BUILDING_DEFS,
  BuildingStage,
  BuildingType,
  upgradeCost,
  upgradeWork,
  findAccessTile,
  fullyDelivered,
  newConstruction,
  outstanding,
  stampFootprint,
  type Building,
  type ConstructionState,
} from '../buildings';
import type { Citizen } from '../citizens/types';
import { CONSTRUCTION, PLACEMENT, SETTLERS, TIME } from '../config/balance';
import type { SimServices, SimSystem, SimulationState, TickContext } from '../core/types';
import { assignHousing, availableGood } from '../economy';
import { isPreparedByPath } from '../infrastructure';
import { logPlanning } from '../planning/state';
import { ALL_GOODS, ResourceType, type Good } from '../resources';
import { clearTile } from '../world/mutate';
import { recordUse, returnGoods } from '../settlements';
import { postJob, removeOpenTasksFor, type WorkTask } from '../tasks';
import { TERRAIN_INFO, type Terrain } from '../world/terrain';
import { isWalkable } from '../world/WorldMap';

/** The planner's projects that can't get their materials within this time are dropped (it may retry). The player's orders wait. */
export const PLAN_EXPIRY_TICKS = TIME.TICKS_PER_DAY * 8;

/** Can the footprint still be built on (nothing has moved in since planning)? */
export function siteStillFree(state: SimulationState, b: Building): boolean {
  const { world, occupancy } = state;
  for (let y = b.y; y < b.y + b.height; y++) {
    for (let x = b.x; x < b.x + b.width; x++) {
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) return false;
      const i = y * world.width + x;
      if (occupancy[i] !== 0 || state.redOnes.vines.has(i)) return false;
      if (!TERRAIN_INFO[world.terrain[i] as Terrain].walkable) return false;
      if (world.resource[i] !== ResourceType.None && world.resource[i] !== ResourceType.WildFood && !isPreparedByPath(state, i)) return false;
    }
  }
  return true;
}

/** True when the full bill of materials is free in storage. */
export function canReserve(state: SimulationState, b: Building): boolean {
  const c = b.construction;
  if (!c) return false;
  return ALL_GOODS.every((g) => availableGood(state, b.settlementId, g) >= c.required[g]);
}

/**
 * Site reservation: stakes out the footprint and reserves the whole bill of
 * materials. Returns false (changing nothing) if either is impossible.
 */
export function reserveSite(state: SimulationState, b: Building): boolean {
  const c = b.construction;
  if (!c || b.stage !== BuildingStage.Planned) return false;
  if (!siteStillFree(state, b) || !canReserve(state, b)) return false;
  const { world, occupancy } = state;
  const preferred = b.access;
  if (BUILDING_DEFS[b.type].defenceHealth !== undefined && state.buildings.some((other) =>
    other.id !== b.id && other.construction && other.stage !== BuildingStage.Planned &&
    other.access?.x === b.x && other.access.y === b.y)) return false;
  stampFootprint(occupancy, world.width, world.height, b);
  const access = preferred && isWalkable(world, preferred.x, preferred.y) && occupancy[preferred.y * world.width + preferred.x] === 0
    ? preferred : findAccessTile(b, (x, y) => isWalkable(world, x, y), occupancy, world.width);
  if (!access) {
    // Would be sealed in: undo.
    for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) occupancy[y * world.width + x] = 0;
    return false;
  }
  for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) clearTile(state, y * world.width + x);
  b.access = access;
  for (const g of ALL_GOODS) c.reserved[g] = c.required[g];
  b.stage = BuildingStage.SiteReserved;
  return true;
}

/** Drops a building record (planned projects only hold no footprint, so nothing else to undo). */
function cancelPlanned(state: SimulationState, b: Building): void {
  const i = state.buildings.indexOf(b);
  if (i >= 0) state.buildings.splice(i, 1);
  removeOpenTasksFor(state.board, b.id);
}

/** Re-reserves anything lost (e.g. a hauler died carrying it) from free stock. */
function topUpReservation(state: SimulationState, b: Building, c: ConstructionState): void {
  for (const g of ALL_GOODS) {
    const short = c.required[g] - c.delivered[g] - c.inTransit[g] - c.reserved[g];
    if (short <= 0) continue;
    c.reserved[g] += Math.min(short, availableGood(state, b.settlementId, g));
  }
}

function labourOf(b: Building): 'construction' | 'infrastructure' {
  return BUILDING_DEFS[b.type].labour;
}

function siteTasks(state: SimulationState, b: Building, kind: WorkTask['kind']): WorkTask[] {
  return state.board.tasks.filter((t) => t.buildingId === b.id && t.kind === kind);
}

/** Keeps enough haul jobs open to move the reserved materials (capped per site). */
function postHaulJobs(state: SimulationState, b: Building, c: ConstructionState, tick: number): void {
  if (!b.access) return;
  const hauls = siteTasks(state, b, 'haul');
  const toCarry = outstanding(c);
  for (const g of ALL_GOODS) {
    const carryable = Math.min(toCarry[g], c.reserved[g]);
    const wanted = Math.ceil(carryable / SETTLERS.CARRY_CAPACITY);
    let have = hauls.filter((t) => t.kind === 'haul' && t.good === g).length;
    while (have < wanted && hauls.length < CONSTRUCTION.HAULERS_PER_SITE) {
      const task = postJob(
        state.board,
        {
          kind: 'haul',
          category: labourOf(b),
          settlementId: b.settlementId,
          buildingId: b.id,
          good: g,
          tileIndex: b.access.y * state.world.width + b.access.x,
          x: b.access.x,
          y: b.access.y,
        },
        tick,
      );
      hauls.push(task);
      have++;
    }
  }
}

function postBuildJobs(state: SimulationState, b: Building, tick: number): void {
  if (!b.access) return;
  const builds = siteTasks(state, b, 'build');
  const slots = BUILDING_DEFS[b.type].builders;
  for (let n = builds.length; n < slots; n++) {
    postJob(
      state.board,
      {
        kind: 'build',
        category: labourOf(b),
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

/** Completion: the building starts working and its effects apply. */
function complete(ctx: TickContext, b: Building): void {
  const { state, tick } = ctx;
  b.stage = BuildingStage.Operating;
  if (b.type === BuildingType.Gate) ctx.services.paths.invalidateTiles(new Set([b.y * state.world.width + b.x]));
  b.construction = null;
  b.condition = 100;
  b.completedTick = tick;
  // Built in the style (and to the standard) of the age it was finished in.
  b.level = state.progress.age;
  removeOpenTasksFor(state.board, b.id);
  assignHousing(state, b.settlementId);
  state.mapRevision++;
  ctx.emit('buildingCompleted', { id: b.id, type: b.type });
}

/** Called by a builder when their work finishes the job. */
export function finishConstructionWork(state: SimulationState, b: Building): void {
  const c = b.construction;
  if (!c) return;
  if (c.kind === 'repair') {
    b.construction = null;
    b.condition = 100;
    removeOpenTasksFor(state.board, b.id);
    return;
  }
  if (c.kind === 'upgrade') {
    // Residents, stock and penned animals stay; stats follow the new level.
    b.level = c.toLevel ?? b.level + 1;
    b.construction = null;
    b.condition = 100;
    removeOpenTasksFor(state.board, b.id);
    assignHousing(state, b.settlementId);
    state.mapRevision++;
    return;
  }
  // Demolition: the construction system takes it down on its next pass.
  if (c.kind === 'demolish') return;
  b.stage = BuildingStage.Complete;
}

/** Puts a job's delivered materials back into store (an order cancelled or replaced). Returns what went back. */
export function refundDelivered(state: SimulationState, b: Building): Partial<Record<Good, number>> {
  const out: Partial<Record<Good, number>> = {};
  const c = b.construction;
  const settlement = state.settlements.find((s) => s.id === b.settlementId);
  if (!c || !settlement) return out;
  for (const g of ALL_GOODS) {
    const back = c.delivered[g];
    if (back > 0) {
      returnGoods(settlement, g, back);
      out[g] = back;
    }
  }
  return out;
}

/** Takes a building off the map: frees its footprint, drops its open jobs, rehouses its people. */
export function removeBuilding(state: SimulationState, services: Pick<SimServices, 'paths'>, b: Building): void {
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
  state.redOnes.buildingHits.delete(b.id);
  state.redOnes.towerShots.delete(b.id);
  removeOpenTasksFor(state.board, b.id);
  // Jobs already taken end themselves when their citizen finds the building gone;
  // a hauler's load goes back to storage (settleCargo).
  const i = state.buildings.indexOf(b);
  if (i >= 0) state.buildings.splice(i, 1);
  for (const h of state.households) if (h.homeId === b.id) h.homeId = null;
  for (const c of state.citizens) if (c.homeId === b.id) c.homeId = null;
  assignHousing(state, b.settlementId);
  state.mapRevision++;
}

/** What pulling a finished building down gives back: half its cost (a quarter if derelict), plus anything delivered for a job on it. */
export function demolitionRefund(b: Building): Partial<Record<Good, number>> {
  const def = BUILDING_DEFS[b.type];
  const share = PLACEMENT.DEMOLISH_REFUND * (b.condition > 0 ? 1 : 0.5);
  const out: Partial<Record<Good, number>> = {};
  for (const g of ALL_GOODS) {
    const back = Math.floor((def.cost[g] ?? 0) * share) + (b.construction?.delivered[g] ?? 0);
    if (back > 0) out[g] = back;
  }
  return out;
}

/** The citizens have taken a building down: it goes, and its refund goes into store. */
function pullDown(ctx: TickContext, b: Building): void {
  const { state } = ctx;
  const settlement = state.settlements.find((s) => s.id === b.settlementId);
  const refund = demolitionRefund(b);
  if (settlement) for (const [g, n] of Object.entries(refund) as [Good, number][]) returnGoods(settlement, g, n);
  removeBuilding(state, ctx.services, b);
  logPlanning(state.planning, ctx.tick, `Pulled down ${BUILDING_DEFS[b.type].name.toLowerCase()}`);
}

/** Starts an ordered upgrade once its whole bill is free in store; a repair under way is folded into it. */
function startUpgrade(state: SimulationState, b: Building): boolean {
  const to = b.upgradeOrder;
  if (to === null || b.construction?.kind === 'upgrade' || b.construction?.kind === 'demolish') return false;
  const cost = upgradeCost(b.type, to);
  const repairGoods = b.construction?.kind === 'repair' ? b.construction.delivered : null;
  if (!ALL_GOODS.every((g) => availableGood(state, b.settlementId, g) + (repairGoods?.[g] ?? 0) >= (cost[g] ?? 0))) return false;
  if (b.construction) refundDelivered(state, b);
  removeOpenTasksFor(state.board, b.id);
  const c = newConstruction('upgrade', cost, upgradeWork(b.type), to);
  for (const g of ALL_GOODS) c.reserved[g] = c.required[g];
  b.construction = c;
  b.upgradeOrder = null;
  return true;
}

/**
 * What to do with construction materials a citizen still holds when their
 * haul ends early: 'returned' puts them back in storage (still reserved for
 * the site); 'lost' writes them off (the citizen died).
 */
export function settleCargo(state: SimulationState, c: Citizen, outcome: 'returned' | 'lost'): void {
  const { good, amount, forBuilding } = c.inventory;
  if (forBuilding === null || good === null || amount <= 0) return;
  const site = state.buildings.find((b) => b.id === forBuilding);
  const settlement = state.settlements.find((s) => s.id === c.settlementId);
  if (site?.construction) site.construction.inTransit[good] = Math.max(0, site.construction.inTransit[good] - amount);
  if (settlement) {
    if (outcome === 'returned') {
      returnGoods(settlement, good, amount);
      if (site?.construction) site.construction.reserved[good] += amount;
    } else {
      recordUse(settlement, good, amount);
    }
  }
  c.inventory.good = null;
  c.inventory.amount = 0;
  c.inventory.forBuilding = null;
}

/**
 * Advances every project: reserves sites when materials allow, keeps haul and
 * build jobs posted, finalises completed buildings, and schedules repairs.
 */
export class ConstructionSystem implements SimSystem {
  readonly id = 'construction.sites';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % TIME.TICKS_PER_DAY === 0) this.decay(state);
    if (tick % CONSTRUCTION.INTERVAL_TICKS !== 0) return;

    // The build queue: projects earlier in it claim materials first (the player may reorder it).
    const projects = state.buildings.filter((b) => b.construction !== null || b.upgradeOrder !== null || b.stage === BuildingStage.Complete);
    projects.sort((a, b) => a.order - b.order || a.id - b.id);

    for (const b of projects) {
      switch (b.stage) {
        case BuildingStage.Planned: {
          if (!siteStillFree(state, b) || (!b.byPlayer && tick - b.plannedTick > PLAN_EXPIRY_TICKS)) {
            cancelPlanned(state, b);
            logPlanning(state.planning, tick, `Dropped ${BUILDING_DEFS[b.type].name.toLowerCase()} plan (${b.byPlayer ? 'something now stands on the site' : 'site or materials unavailable'})`);
            continue;
          }
          if (reserveSite(state, b)) {
            // The footprint now blocks movement: forget routes through it.
            const tiles = new Set<number>();
            for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) tiles.add(y * state.world.width + x);
            ctx.services.paths.invalidateTiles(tiles);
            state.mapRevision++;
          }
          break;
        }
        case BuildingStage.SiteReserved:
          b.stage = BuildingStage.Supplying;
          this.supply(ctx, b);
          break;
        case BuildingStage.Supplying:
          this.supply(ctx, b);
          break;
        case BuildingStage.Constructing:
          postBuildJobs(state, b, tick);
          break;
        case BuildingStage.Complete:
          complete(ctx, b);
          break;
        case BuildingStage.Operating: {
          const job = b.construction;
          if (job?.kind === 'demolish') {
            if (job.work >= job.workRequired) pullDown(ctx, b);
            else postBuildJobs(state, b, tick);
            break;
          }
          if (b.upgradeOrder !== null) startUpgrade(state, b);
          // Repairs and upgrades.
          if (b.construction) this.supply(ctx, b);
          break;
        }
      }
    }
  }

  private supply(ctx: TickContext, b: Building): void {
    const { state, tick } = ctx;
    const c = b.construction;
    if (!c) return;
    topUpReservation(state, b, c);
    if (fullyDelivered(c)) {
      removeOpenTasksFor(state.board, b.id, (t) => t.kind === 'build');
      if (b.stage === BuildingStage.Supplying) b.stage = BuildingStage.Constructing;
      postBuildJobs(state, b, tick);
      return;
    }
    postHaulJobs(state, b, c, tick);
  }

  /** Daily wear; opens repair jobs for worn buildings. */
  private decay(state: SimulationState): void {
    for (const b of state.buildings) {
      if (b.stage !== BuildingStage.Operating) continue;
      if (BUILDING_DEFS[b.type].defenceHealth === undefined) b.condition = Math.max(0, b.condition - CONSTRUCTION.DECAY_PER_DAY);
      if (b.condition < CONSTRUCTION.REPAIR_BELOW && !b.construction) {
        const def = BUILDING_DEFS[b.type];
        b.construction = newConstruction('repair', def.maintenance, Math.round(def.buildWork * CONSTRUCTION.REPAIR_WORK_FRACTION));
      }
    }
  }
}

