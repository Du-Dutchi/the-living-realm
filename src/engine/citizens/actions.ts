/**
 * Action execution: turns the AI's chosen action into movement and work,
 * tick by tick. Paths are requested once per journey leg (from the cached,
 * budgeted PathService) and then followed; nothing re-paths per frame.
 *
 * Every step onto a new tile is recorded as foot traffic (footpaths).
 */
import { BUILDING_DEFS, BuildingStage, fullyDelivered, outstanding, type Building } from '../buildings';
import { AI, CLIMATE, CONSTRUCTION, NEEDS, POPULATION, WELLBEING, WORK } from '../config/balance';
import { bySeason } from '../climate';
import { stageOf } from '../wellbeing/metrics';
import { finishConstructionWork, settleCargo } from '../construction';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { canCraft, farmYield, nearestStore, settlementCapacity, toolSpeed } from '../economy';
import { revealAround } from '../exploration';
import { pathCostFactor, recordStep } from '../infrastructure';
import type { LabourCategory } from '../policies';
import { ALL_GOODS, RESOURCE_FOR_CATEGORY, type GatherCategory, type Good } from '../resources';
import { consumeGoods, depositGoods, recordUse, takeGoods } from '../settlements';
import { claimTask, getTask, markUnreachable, releaseTask, removeTask } from '../tasks';
import { harvestTile } from '../world/mutate';
import type { TilePoint } from '../world/WorldMap';
import {
  Activity,
  OCCUPATION_FOR_CATEGORY,
  SKILL_FOR_CATEGORY,
  SKILL_FOR_LABOUR,
  WORK_ACTIVITY,
  type ActionKind,
  type Citizen,
  type CurrentAction,
} from './types';

/** What the AI hands over when it picks an option. */
export interface ActionPlan {
  readonly kind: ActionKind;
  readonly label: string;
  readonly score: number;
  readonly taskId?: number;
  readonly category?: LabourCategory;
  readonly target?: TilePoint;
}

export function tileOf(c: Citizen): TilePoint {
  return { x: Math.floor(c.x), y: Math.floor(c.y) };
}

/** The communal hall door: where citizens of this settlement gather by default. */
export function storagePoint(state: SimulationState, settlementId: number): TilePoint | null {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const storage = state.buildings.find((b) => b.id === settlement?.storageBuildingId);
  return storage?.access ?? null;
}

/**
 * Where a citizen goes to eat: home (households keep a larder stocked from the
 * communal stores) or the nearest food store (granary or hall), whichever is
 * nearer. Food always comes out of the pooled stockpile.
 */
export function foodPoint(state: SimulationState, c: Citizen): TilePoint | null {
  const here = tileOf(c);
  const store = nearestStore(state, c.settlementId, here, 'food')?.access ?? storagePoint(state, c.settlementId);
  const home = state.buildings.find((b) => b.id === c.homeId && b.type !== 'communal_hall')?.access ?? null;
  if (!home) return store;
  if (!store) return home;
  const d = (p: TilePoint): number => Math.max(Math.abs(p.x - here.x), Math.abs(p.y - here.y));
  return d(home) <= d(store) ? home : store;
}

/** Where a citizen drops a good: the nearest operating store that takes it. */
export function dropOffPoint(state: SimulationState, settlementId: number, from: TilePoint, good: Good): TilePoint | null {
  return nearestStore(state, settlementId, from, good)?.access ?? storagePoint(state, settlementId);
}

export function homePoint(state: SimulationState, c: Citizen): TilePoint | null {
  const home = state.buildings.find((b) => b.id === c.homeId);
  return home?.access ?? storagePoint(state, c.settlementId);
}

export function isActive(action: CurrentAction): boolean {
  return action.phase !== 'done';
}

function buildingOf(state: SimulationState, id: number | null): Building | undefined {
  return id === null ? undefined : state.buildings.find((b) => b.id === id);
}

/**
 * Gives up the current action cleanly: releases any task reservation. An
 * interrupted hauler's load goes back into store (still reserved for the site).
 */
export function abandonAction(c: Citizen, state: SimulationState): void {
  if (c.action.taskId !== null) releaseTask(state.board, c.action.taskId, c.id);
  if (c.inventory.forBuilding !== null) settleCargo(state, c, 'returned');
  c.path = null;
}

/** Starts an action chosen by the AI. Returns false if it could not start (e.g. task taken). */
export function beginAction(c: Citizen, plan: ActionPlan, ctx: TickContext): boolean {
  const { state, tick } = ctx;
  const wasActive = isActive(c.action);
  const usesTask = plan.kind === 'work' || plan.kind === 'haul' || plan.kind === 'build' || plan.kind === 'operate';
  const sameTask = usesTask && plan.taskId === c.action.taskId;
  if (!sameTask) abandonAction(c, state);
  if (wasActive && !sameTask && c.action.kind !== plan.kind) c.stats.switches++;

  const base = {
    kind: plan.kind,
    taskId: null as number | null,
    category: plan.category ?? null,
    buildingId: null as number | null,
    phaseTicks: 0,
    score: plan.score,
    startedTick: tick,
    label: plan.label,
  };

  switch (plan.kind) {
    case 'work':
    case 'build':
    case 'operate': {
      const task = getTask(state.board, plan.taskId ?? null);
      if (!task || !claimTask(state.board, task.id, c.id)) return false;
      c.action = { ...base, taskId: task.id, buildingId: task.buildingId, phase: 'to_target', targetX: task.x, targetY: task.y };
      c.activity = Activity.Walking;
      break;
    }
    case 'haul': {
      const task = getTask(state.board, plan.taskId ?? null);
      if (task?.kind !== 'haul') return false;
      const site = buildingOf(state, task.buildingId);
      const store = site?.access ? nearestStore(state, c.settlementId, site.access, task.good) : null;
      if (!store?.access || !claimTask(state.board, task.id, c.id)) return false;
      c.action = { ...base, taskId: task.id, buildingId: task.buildingId, phase: 'to_pickup', targetX: store.access.x, targetY: store.access.y };
      c.activity = Activity.Walking;
      break;
    }
    case 'eat':
    case 'warm':
    case 'rest': {
      const point = plan.kind === 'eat' ? foodPoint(state, c) : homePoint(state, c);
      if (!point) return false;
      c.action = { ...base, phase: 'to_target', targetX: point.x, targetY: point.y };
      c.activity = Activity.Walking;
      break;
    }
    case 'drink':
    case 'socialise': {
      const point = plan.target ?? storagePoint(state, c.settlementId);
      if (!point) return false;
      c.action = { ...base, phase: 'to_target', targetX: point.x, targetY: point.y };
      c.activity = Activity.Walking;
      break;
    }
    case 'forage_eat': {
      if (!plan.target) return false;
      c.action = { ...base, phase: 'to_target', targetX: plan.target.x, targetY: plan.target.y };
      c.activity = Activity.Walking;
      break;
    }
    case 'explore': {
      // Target -1 = "pick a frontier tile" (resolved by the AI system right after).
      c.action = { ...base, phase: 'to_target', targetX: plan.target?.x ?? -1, targetY: plan.target?.y ?? -1 };
      c.activity = Activity.Exploring;
      break;
    }
    case 'idle': {
      const here = tileOf(c);
      c.action = { ...base, phase: 'idling', targetX: here.x, targetY: here.y };
      c.activity = stageOf(c) === 'child' ? Activity.Playing : Activity.Idle;
      break;
    }
  }
  c.path = null;
  if (!sameTask || !wasActive) {
    c.nextReassessTick = tick + AI.REASSESS_INTERVAL_TICKS + ctx.rng.int(0, AI.REASSESS_JITTER_TICKS + 1);
  }
  return true;
}

type MoveResult = 'arrived' | 'moving' | 'waiting' | 'unreachable';

/** Follows (requesting if needed) a path to the action's target tile. */
function moveTowardTarget(c: Citizen, ctx: TickContext): MoveResult {
  const { state } = ctx;
  const { world } = state;
  const target = c.action.targetY * world.width + c.action.targetX;

  if (!c.path) {
    const here = tileOf(c);
    const result = ctx.services.paths.request(here.y * world.width + here.x, target);
    if (result.status === 'deferred') return 'waiting';
    if (result.status === 'unreachable') return 'unreachable';
    c.path = { tiles: result.path, index: 0 };
  }

  const path = c.path;
  const startTileX = Math.floor(c.x);
  const startTileY = Math.floor(c.y);
  let budget = c.speed * ctx.dtSeconds * bySeason(CLIMATE.SEASON_MOVE, ctx.tick) * lifeSpeed(c);
  if (c.energy <= NEEDS.CRITICAL_ENERGY) budget *= NEEDS.EXHAUSTED_SPEED;
  if (c.inventory.amount > 0) budget *= NEEDS.CARRYING_SPEED;

  while (budget > 0 && path.index < path.tiles.length) {
    const tile = path.tiles[path.index] as number;
    const wx = (tile % world.width) + 0.5;
    const wy = Math.floor(tile / world.width) + 0.5;
    const terrainCost = world.moveCost[tile] as number;
    const cost = (Number.isFinite(terrainCost) ? terrainCost : 1) * pathCostFactor(state.roads, tile);
    const dx = wx - c.x;
    const dy = wy - c.y;
    const dist = Math.hypot(dx, dy);
    const needed = dist * cost;
    if (needed <= budget) {
      c.x = wx;
      c.y = wy;
      budget -= needed;
      path.index++;
      recordStep(state.roads, tile);
    } else {
      const step = budget / cost;
      c.x += (dx / dist) * step;
      c.y += (dy / dist) * step;
      budget = 0;
    }
  }

  if (Math.floor(c.x) !== startTileX || Math.floor(c.y) !== startTileY) {
    const radius = c.action.kind === 'explore' ? AI.SCOUT_VISION_RADIUS : AI.VISION_RADIUS;
    c.stats.tilesExplored += revealAround(state, Math.floor(c.x), Math.floor(c.y), radius);
  }
  return path.index >= path.tiles.length ? 'arrived' : 'moving';
}

/** Empties the citizen's hands into storage (capped by capacity; surplus is lost). */
function depositAll(c: Citizen, state: SimulationState): void {
  if (c.inventory.forBuilding !== null) {
    settleCargo(state, c, 'returned');
    return;
  }
  const { good, amount } = c.inventory;
  if (!good || amount <= 0) return;
  const settlement = state.settlements.find((s) => s.id === c.settlementId);
  if (!settlement) return;
  depositGoods(settlement, good, amount, settlementCapacity(state, c.settlementId)[good]);
  c.inventory.good = null;
  c.inventory.amount = 0;
}

function finish(c: Citizen): void {
  c.action.phase = 'done';
  c.path = null;
  c.activity = Activity.Idle;
}

/** Walking speed by life stage. */
function lifeSpeed(c: Citizen): number {
  const stage = stageOf(c);
  return stage === 'child' ? POPULATION.CHILD_SPEED : stage === 'elder' ? POPULATION.ELDER_SPEED : 1;
}

/** Work speed: elders and the sick are slower. */
export function workSpeed(c: Citizen): number {
  return (stageOf(c) === 'elder' ? POPULATION.ELDER_WORK_SPEED : 1) * (c.sickTicks > 0 ? WELLBEING.SICK_WORK_SPEED : 1);
}

/** Skill, tools, age and health turn a nominal duration into this citizen's duration. */
function skilledDuration(c: Citizen, state: SimulationState, ticks: number, skill: number): number {
  return Math.max(1, Math.round(ticks / ((0.6 + 0.8 * skill) * toolSpeed(state, c.settlementId) * workSpeed(c))));
}

function workDuration(c: Citizen, state: SimulationState, category: GatherCategory): number {
  return skilledDuration(c, state, WORK.WORK_TICKS[category], c.skills[SKILL_FOR_CATEGORY[category]]);
}

function practise(c: Citizen, category: LabourCategory | null, gain: number = WORK.SKILL_GAIN_PER_TICK): void {
  if (!category) return;
  const key = SKILL_FOR_LABOUR[category];
  c.skills[key] = Math.min(1, c.skills[key] + gain);
}

function handleUnreachable(c: Citizen, ctx: TickContext): void {
  if (c.action.kind === 'drink') {
    const hall = storagePoint(ctx.state, c.settlementId);
    if (hall && (hall.x !== c.action.targetX || hall.y !== c.action.targetY)) {
      c.action.targetX = hall.x;
      c.action.targetY = hall.y;
      c.path = null;
      return;
    }
  }
  if (c.action.taskId !== null) markUnreachable(ctx.state.board, c.action.taskId, ctx.tick);
  if (c.inventory.forBuilding !== null) settleCargo(ctx.state, c, 'returned');
  c.action.taskId = null;
  finish(c);
}

/** Heads for the nearest store that takes what the citizen is holding. */
function carryToStorage(c: Citizen, state: SimulationState): void {
  const good = c.inventory.good;
  const store = good ? dropOffPoint(state, c.settlementId, tileOf(c), good) : null;
  if (!store || c.inventory.amount === 0) {
    finish(c);
    return;
  }
  c.action.phase = 'to_storage';
  c.action.targetX = store.x;
  c.action.targetY = store.y;
  c.activity = Activity.Carrying;
}

/** Advances one citizen's current action by one tick. */
export function stepAction(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;

  switch (a.phase) {
    case 'to_pickup':
    case 'to_target':
    case 'to_storage': {
      const result = moveTowardTarget(c, ctx);
      if (result === 'unreachable') handleUnreachable(c, ctx);
      else if (result === 'arrived') onArrive(c, ctx);
      return;
    }

    case 'loading':
      a.phaseTicks++;
      if (a.phaseTicks >= CONSTRUCTION.LOAD_TICKS) loadMaterials(c, ctx);
      return;

    case 'unloading':
      a.phaseTicks++;
      if (a.phaseTicks >= CONSTRUCTION.UNLOAD_TICKS) unloadMaterials(c, ctx);
      return;

    case 'working': {
      a.phaseTicks++;
      switch (a.kind) {
        case 'build':
          buildTick(c, ctx);
          return;
        case 'operate':
          operateTick(c, ctx);
          return;
        case 'forage_eat':
          practise(c, 'food');
          if (a.phaseTicks >= Math.round(workDuration(c, state, 'food') / 2)) finishForaging(c, ctx);
          return;
        default: {
          const category = (a.category ?? 'food') as GatherCategory;
          practise(c, category);
          if (a.phaseTicks >= workDuration(c, state, category)) finishGathering(c, ctx);
          return;
        }
      }
    }

    case 'depositing': {
      a.phaseTicks++;
      if (a.phaseTicks >= WORK.DEPOSIT_TICKS) {
        const good = c.inventory.good;
        const amount = c.inventory.amount;
        depositAll(c, state);
        if (good && amount > 0) {
          c.stats.trips++;
          c.stats.gathered[good] += amount;
          if (a.category) c.occupation = OCCUPATION_FOR_CATEGORY[a.category];
        }
        finish(c);
      }
      return;
    }

    case 'eating': {
      a.phaseTicks++;
      if (a.phaseTicks % NEEDS.EAT_TICKS_PER_UNIT !== 0) return;
      const settlement = state.settlements.find((s) => s.id === c.settlementId);
      if (!settlement || settlement.stockpile.food < 1 || c.hunger <= NEEDS.SATED_HUNGER) {
        finish(c);
        return;
      }
      consumeGoods(settlement, 'food', 1);
      c.hunger = Math.max(0, c.hunger - NEEDS.FOOD_SATIATION);
      c.stats.mealsEaten++;
      if (c.hunger <= NEEDS.SATED_HUNGER) finish(c);
      return;
    }

    case 'resting': {
      // Sleeping rough (no home) is less restful.
      const rough = c.homeId === null ? WELLBEING.ROUGH_SLEEP_REST : 1;
      c.energy = Math.min(100, c.energy + NEEDS.ENERGY_REST_PER_TICK * rough);
      a.phaseTicks++;
      if (c.sickTicks > 0) c.activity = Activity.Sick;
      // The sick stay in bed a while longer.
      const sickStay = c.sickTicks > 0 && a.phaseTicks < TIME_IN_BED_WHEN_SICK;
      if (c.energy >= NEEDS.RESTED_ENERGY && !sickStay) finish(c);
      return;
    }

    case 'drinking':
      a.phaseTicks++;
      c.thirst = Math.max(0, c.thirst - 100 / WELLBEING.DRINK_TICKS);
      if (a.phaseTicks >= WELLBEING.DRINK_TICKS) finish(c);
      return;

    case 'warming':
      a.phaseTicks++;
      if (c.warmth >= WELLBEING.WARM_ENOUGH || a.phaseTicks >= MAX_WARMING_TICKS) finish(c);
      return;

    case 'socialising':
      a.phaseTicks++;
      if (c.social >= 95 || a.phaseTicks >= WELLBEING.SOCIALISE_TICKS) finish(c);
      return;

    case 'idling': {
      a.phaseTicks++;
      if (a.phaseTicks >= AI.IDLE_TICKS) finish(c);
      return;
    }

    case 'done':
      return;
  }
}

function startPhase(c: Citizen, phase: CurrentAction['phase'], activity: Activity): void {
  c.action.phase = phase;
  c.action.phaseTicks = 0;
  c.activity = activity;
}

function onArrive(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  c.path = null;

  switch (a.kind) {
    case 'work': {
      if (a.phase === 'to_storage') {
        startPhase(c, 'depositing', Activity.Depositing);
        return;
      }
      const task = getTask(state.board, a.taskId);
      if (task?.kind !== 'gather' || !resourcePresent(state, task.tileIndex, task.category)) {
        removeTask(state.board, a.taskId);
        a.taskId = null;
        finish(c);
        return;
      }
      startPhase(c, 'working', WORK_ACTIVITY[task.category]);
      return;
    }
    case 'haul':
      if (a.phase === 'to_pickup') startPhase(c, 'loading', Activity.Depositing);
      else startPhase(c, 'unloading', Activity.Depositing);
      return;
    case 'build': {
      const site = buildingOf(state, a.buildingId);
      const job = site?.construction;
      if (!site || !job || !fullyDelivered(job)) {
        releaseTask(state.board, a.taskId, c.id);
        a.taskId = null;
        finish(c);
        return;
      }
      startPhase(c, 'working', Activity.Constructing);
      return;
    }
    case 'operate': {
      if (a.phase === 'to_storage') {
        startPhase(c, 'depositing', Activity.Depositing);
        return;
      }
      const workplace = buildingOf(state, a.buildingId);
      const production = workplace ? BUILDING_DEFS[workplace.type].production : null;
      if (!workplace || !production) {
        removeTask(state.board, a.taskId);
        a.taskId = null;
        finish(c);
        return;
      }
      if (production.kind === 'craft') {
        // Draw the inputs from the (pooled) stores; give up if they're gone.
        const settlement = state.settlements.find((s) => s.id === workplace.settlementId);
        if (!settlement || !canCraft(state, workplace)) {
          releaseTask(state.board, a.taskId, c.id);
          a.taskId = null;
          finish(c);
          return;
        }
        for (const g of ALL_GOODS) {
          const need = production.inputs[g] ?? 0;
          if (need > 0) consumeGoods(settlement, g, need);
        }
        startPhase(c, 'working', Activity.Crafting);
        return;
      }
      startPhase(c, 'working', Activity.Farming);
      return;
    }
    case 'eat':
      depositAll(c, state);
      startPhase(c, 'eating', Activity.Eating);
      return;
    case 'drink':
      startPhase(c, 'drinking', Activity.Drinking);
      return;
    case 'warm':
      depositAll(c, state);
      startPhase(c, 'warming', Activity.Warming);
      return;
    case 'socialise':
      depositAll(c, state);
      startPhase(c, 'socialising', Activity.Socialising);
      return;
    case 'rest':
      depositAll(c, state);
      startPhase(c, 'resting', Activity.Resting);
      return;
    case 'forage_eat': {
      const i = a.targetY * state.world.width + a.targetX;
      if (!resourcePresent(state, i, 'food')) {
        finish(c);
        return;
      }
      startPhase(c, 'working', Activity.GatheringFood);
      return;
    }
    case 'explore':
    case 'idle':
      finish(c);
      return;
  }
}

function resourcePresent(state: SimulationState, index: number, category: GatherCategory): boolean {
  return state.world.resource[index] === RESOURCE_FOR_CATEGORY[category] && (state.world.resourceAmount[index] as number) > 0;
}

/** At the store: pick up one load of reserved material for the site. */
function loadMaterials(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  const task = getTask(state.board, a.taskId);
  const site = buildingOf(state, a.buildingId);
  const job = site?.construction;
  const settlement = state.settlements.find((s) => s.id === c.settlementId);
  if (task?.kind !== 'haul' || !site?.access || !job || !settlement) {
    removeTask(state.board, a.taskId);
    a.taskId = null;
    finish(c);
    return;
  }
  const good = task.good;
  depositAll(c, state); // hands free first
  const amount = Math.min(c.inventory.capacity, job.reserved[good], outstanding(job)[good]);
  const taken = amount > 0 ? takeGoods(settlement, good, amount) : 0;
  if (taken <= 0) {
    removeTask(state.board, a.taskId);
    a.taskId = null;
    finish(c);
    return;
  }
  job.reserved[good] -= taken;
  job.inTransit[good] += taken;
  c.inventory.good = good;
  c.inventory.amount = taken;
  c.inventory.forBuilding = site.id;
  a.phase = 'to_target';
  a.phaseTicks = 0;
  a.targetX = site.access.x;
  a.targetY = site.access.y;
  c.activity = Activity.Carrying;
}

/** At the site: hand the load over. One haul task = one trip. */
function unloadMaterials(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  const site = buildingOf(state, a.buildingId);
  const job = site?.construction;
  const settlement = state.settlements.find((s) => s.id === c.settlementId);
  const { good, amount } = c.inventory;
  if (job && settlement && good && amount > 0 && c.inventory.forBuilding === site?.id) {
    job.inTransit[good] = Math.max(0, job.inTransit[good] - amount);
    job.delivered[good] += amount;
    recordUse(settlement, good, amount);
    c.stats.delivered += amount;
    c.inventory.good = null;
    c.inventory.amount = 0;
    c.inventory.forBuilding = null;
    c.stats.trips++;
    if (a.category) c.occupation = OCCUPATION_FOR_CATEGORY[a.category];
  } else if (c.inventory.forBuilding !== null) {
    settleCargo(state, c, 'returned');
  }
  removeTask(state.board, a.taskId);
  a.taskId = null;
  finish(c);
}

/** One tick of labour on a construction or repair site. */
function buildTick(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  const site = buildingOf(state, a.buildingId);
  const job = site?.construction;
  if (!site || !job || (site.stage !== BuildingStage.Constructing && job.kind === 'build')) {
    removeTask(state.board, a.taskId);
    a.taskId = null;
    finish(c);
    return;
  }
  practise(c, a.category, CONSTRUCTION.BUILD_SKILL_GAIN_PER_TICK);
  const rate = CONSTRUCTION.BUILD_RATE * (0.6 + 0.8 * c.skills.building) * toolSpeed(state, c.settlementId);
  job.work = Math.min(job.workRequired, job.work + rate);
  c.stats.built += rate;
  if (job.work >= job.workRequired) {
    finishConstructionWork(state, site);
    removeTask(state.board, a.taskId);
    a.taskId = null;
    if (a.category) c.occupation = OCCUPATION_FOR_CATEGORY[a.category];
    finish(c);
    return;
  }
  if (a.phaseTicks >= CONSTRUCTION.BUILD_SHIFT_TICKS) {
    // Shift over: the slot goes back on the board for whoever is best placed.
    releaseTask(state.board, a.taskId, c.id);
    a.taskId = null;
    if (a.category) c.occupation = OCCUPATION_FOR_CATEGORY[a.category];
    finish(c);
  }
}

/** One tick at a farm or workshop. */
function operateTick(c: Citizen, ctx: TickContext): void {
  const { state, tick } = ctx;
  const a = c.action;
  const workplace = buildingOf(state, a.buildingId);
  const production = workplace ? BUILDING_DEFS[workplace.type].production : null;
  if (!workplace || !production || (production.kind !== 'farm' && production.kind !== 'craft')) {
    removeTask(state.board, a.taskId);
    a.taskId = null;
    finish(c);
    return;
  }
  practise(c, a.category);
  const skill = c.skills[SKILL_FOR_LABOUR[a.category ?? 'farming']];
  if (a.phaseTicks < skilledDuration(c, state, production.workTicks, skill)) return;

  const output: Good = production.kind === 'farm' ? 'food' : production.output;
  const made = production.kind === 'farm' ? farmYield(state, workplace, tick) : production.amount;
  c.inventory.good = output;
  c.inventory.amount = Math.min(c.inventory.capacity, made);
  c.inventory.forBuilding = null;
  releaseTask(state.board, a.taskId, c.id);
  a.taskId = null;
  carryToStorage(c, state);
}

/** Work done at the site: pick up the harvest, free the task, head for storage. */
function finishGathering(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  const task = getTask(state.board, a.taskId);
  if (task?.kind !== 'gather') {
    finish(c);
    return;
  }
  const category = task.category;
  const base = buildingOf(state, task.buildingId);
  const production = base ? BUILDING_DEFS[base.type].production : null;
  const bonus = production?.kind === 'gather_base' ? production.yieldBonus : 1;
  const room = c.inventory.capacity - (c.inventory.good === category ? c.inventory.amount : 0);
  const season = category === 'food' ? bySeason(CLIMATE.WILD_FOOD_YIELD, ctx.tick) : 1;
  const taken = harvestTile(state, task.tileIndex, Math.max(1, Math.min(Math.round(WORK.YIELD[category] * bonus * season), room)));
  if (taken > 0) {
    if (c.inventory.good !== category) c.inventory.amount = 0;
    c.inventory.good = category;
    c.inventory.amount += taken;
  }
  // Leaving the site: the task goes back to the board (or away if exhausted).
  if (resourcePresent(state, task.tileIndex, category)) releaseTask(state.board, task.id, c.id);
  else removeTask(state.board, task.id);
  a.taskId = null;
  carryToStorage(c, state);
}

/** Hungry with an empty larder: eat straight from the bush. */
function finishForaging(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  const i = a.targetY * state.world.width + a.targetX;
  const wanted = Math.ceil(Math.max(0, c.hunger - NEEDS.SATED_HUNGER) / NEEDS.FOOD_SATIATION);
  const eaten = harvestTile(state, i, wanted);
  c.hunger = Math.max(0, c.hunger - eaten * NEEDS.FOOD_SATIATION);
  c.stats.mealsEaten += eaten;
  finish(c);
}

/** Longest a citizen sits by the fire in one go (a cold hearth warms slowly). */
const MAX_WARMING_TICKS = 300;
/** Minimum ticks a sick citizen stays in bed once resting. */
const TIME_IN_BED_WHEN_SICK = 200;

/** Executes every citizen's current action. */
export class CitizenActionSystem implements SimSystem {
  readonly id = 'citizens.actions';

  update(ctx: TickContext): void {
    for (const c of ctx.state.citizens) {
      c.prevX = c.x;
      c.prevY = c.y;
      stepAction(c, ctx);
    }
  }
}
