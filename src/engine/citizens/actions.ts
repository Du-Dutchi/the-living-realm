/**
 * Action execution: turns the AI's chosen action into movement and work,
 * tick by tick. Paths are requested once per journey leg (from the cached,
 * budgeted PathService) and then followed; nothing re-paths per frame.
 */
import { AI, NEEDS, WORK } from '../config/balance';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { revealAround } from '../exploration';
import { RESOURCE_FOR_CATEGORY, type GatherCategory } from '../resources';
import { consumeGoods, depositGoods } from '../settlements';
import { claimTask, getTask, markUnreachable, releaseTask, removeTask } from '../tasks';
import { harvestTile } from '../world/mutate';
import type { TilePoint } from '../world/WorldMap';
import {
  Activity,
  OCCUPATION_FOR_CATEGORY,
  SKILL_FOR_CATEGORY,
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
  readonly category?: GatherCategory;
  readonly target?: TilePoint;
}

export function tileOf(c: Citizen): TilePoint {
  return { x: Math.floor(c.x), y: Math.floor(c.y) };
}

/** The tile citizens of this settlement drop goods at, eat and rest (the hall door). */
export function storagePoint(state: SimulationState, settlementId: number): TilePoint | null {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const storage = state.buildings.find((b) => b.id === settlement?.storageBuildingId);
  return storage?.access ?? null;
}

export function homePoint(state: SimulationState, c: Citizen): TilePoint | null {
  const home = state.buildings.find((b) => b.id === c.homeId);
  return home?.access ?? storagePoint(state, c.settlementId);
}

export function isActive(action: CurrentAction): boolean {
  return action.phase !== 'done';
}

/** Gives up the current action cleanly: releases any task reservation. */
export function abandonAction(c: Citizen, state: SimulationState): void {
  if (c.action.taskId !== null) releaseTask(state.board, c.action.taskId, c.id);
  c.path = null;
}

/** Starts an action chosen by the AI. Returns false if it could not start (e.g. task taken). */
export function beginAction(c: Citizen, plan: ActionPlan, ctx: TickContext): boolean {
  const { state, tick } = ctx;
  const wasActive = isActive(c.action);
  const sameTask = plan.kind === 'work' && plan.taskId === c.action.taskId;
  if (!sameTask) abandonAction(c, state);
  if (wasActive && !sameTask && c.action.kind !== plan.kind) c.stats.switches++;

  const base = {
    kind: plan.kind,
    taskId: null as number | null,
    category: plan.category ?? null,
    phaseTicks: 0,
    score: plan.score,
    startedTick: tick,
    label: plan.label,
  };

  switch (plan.kind) {
    case 'work': {
      const task = getTask(state.board, plan.taskId ?? null);
      if (!task || !claimTask(state.board, task.id, c.id)) return false;
      c.action = { ...base, taskId: task.id, phase: 'to_target', targetX: task.x, targetY: task.y };
      c.activity = Activity.Walking;
      break;
    }
    case 'eat':
    case 'rest': {
      const point = plan.kind === 'rest' ? homePoint(state, c) : storagePoint(state, c.settlementId);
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
      c.activity = Activity.Idle;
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
  let budget = c.speed * ctx.dtSeconds;
  if (c.energy <= NEEDS.CRITICAL_ENERGY) budget *= NEEDS.EXHAUSTED_SPEED;
  if (c.inventory.amount > 0) budget *= NEEDS.CARRYING_SPEED;

  while (budget > 0 && path.index < path.tiles.length) {
    const tile = path.tiles[path.index] as number;
    const wx = (tile % world.width) + 0.5;
    const wy = Math.floor(tile / world.width) + 0.5;
    const cost = Math.max(1, Number.isFinite(world.moveCost[tile]) ? (world.moveCost[tile] as number) : 1);
    const dx = wx - c.x;
    const dy = wy - c.y;
    const dist = Math.hypot(dx, dy);
    const needed = dist * cost;
    if (needed <= budget) {
      c.x = wx;
      c.y = wy;
      budget -= needed;
      path.index++;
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

function depositAll(c: Citizen, state: SimulationState): void {
  const { good, amount } = c.inventory;
  if (!good || amount <= 0) return;
  const settlement = state.settlements.find((s) => s.id === c.settlementId);
  if (!settlement) return;
  depositGoods(settlement, good, amount);
  c.inventory.good = null;
  c.inventory.amount = 0;
}

function finish(c: Citizen): void {
  c.action.phase = 'done';
  c.path = null;
  c.activity = Activity.Idle;
}

function workDuration(c: Citizen, category: GatherCategory): number {
  const skill = c.skills[SKILL_FOR_CATEGORY[category]];
  return Math.round(WORK.WORK_TICKS[category] / (0.6 + 0.8 * skill));
}

function handleUnreachable(c: Citizen, ctx: TickContext): void {
  if (c.action.kind === 'work') markUnreachable(ctx.state.board, c.action.taskId, ctx.tick);
  c.action.taskId = null;
  finish(c);
}

/** Advances one citizen's current action by one tick. */
export function stepAction(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;

  switch (a.phase) {
    case 'to_target':
    case 'to_storage': {
      const result = moveTowardTarget(c, ctx);
      if (result === 'unreachable') handleUnreachable(c, ctx);
      else if (result === 'arrived') onArrive(c, ctx);
      return;
    }

    case 'working': {
      a.phaseTicks++;
      const category = a.category ?? 'food';
      const skillKey = SKILL_FOR_CATEGORY[category];
      c.skills[skillKey] = Math.min(1, c.skills[skillKey] + WORK.SKILL_GAIN_PER_TICK);
      const duration = a.kind === 'forage_eat' ? Math.round(workDuration(c, 'food') / 2) : workDuration(c, category);
      if (a.phaseTicks >= duration) {
        if (a.kind === 'forage_eat') finishForaging(c, ctx);
        else finishGathering(c, ctx);
      }
      return;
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
      c.energy = Math.min(100, c.energy + NEEDS.ENERGY_REST_PER_TICK);
      if (c.energy >= NEEDS.RESTED_ENERGY) finish(c);
      return;
    }

    case 'idling': {
      a.phaseTicks++;
      if (a.phaseTicks >= AI.IDLE_TICKS) finish(c);
      return;
    }

    case 'done':
      return;
  }
}

function onArrive(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  c.path = null;

  switch (a.kind) {
    case 'work': {
      if (a.phase === 'to_storage') {
        a.phase = 'depositing';
        a.phaseTicks = 0;
        c.activity = Activity.Depositing;
        return;
      }
      const task = getTask(state.board, a.taskId);
      if (!task || !resourcePresent(state, task.tileIndex, task.category)) {
        removeTask(state.board, a.taskId);
        a.taskId = null;
        finish(c);
        return;
      }
      a.phase = 'working';
      a.phaseTicks = 0;
      c.activity = WORK_ACTIVITY[task.category];
      return;
    }
    case 'eat':
      depositAll(c, state);
      a.phase = 'eating';
      a.phaseTicks = 0;
      c.activity = Activity.Eating;
      return;
    case 'rest':
      depositAll(c, state);
      a.phase = 'resting';
      a.phaseTicks = 0;
      c.activity = Activity.Resting;
      return;
    case 'forage_eat': {
      const i = a.targetY * state.world.width + a.targetX;
      if (!resourcePresent(state, i, 'food')) {
        finish(c);
        return;
      }
      a.phase = 'working';
      a.phaseTicks = 0;
      c.activity = Activity.GatheringFood;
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

/** Work done at the site: pick up the harvest, free the task, head for storage. */
function finishGathering(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  const task = getTask(state.board, a.taskId);
  const category = a.category ?? task?.category ?? 'food';
  if (!task) {
    finish(c);
    return;
  }
  const room = c.inventory.capacity - (c.inventory.good === category ? c.inventory.amount : 0);
  const taken = harvestTile(state, task.tileIndex, Math.min(WORK.YIELD[category], room));
  if (taken > 0) {
    if (c.inventory.good !== category) c.inventory.amount = 0;
    c.inventory.good = category;
    c.inventory.amount += taken;
  }
  // Leaving the site: the task goes back to the board (or away if exhausted).
  if (resourcePresent(state, task.tileIndex, category)) releaseTask(state.board, task.id, c.id);
  else removeTask(state.board, task.id);
  a.taskId = null;

  const storage = storagePoint(state, c.settlementId);
  if (!storage || c.inventory.amount === 0) {
    finish(c);
    return;
  }
  a.phase = 'to_storage';
  a.targetX = storage.x;
  a.targetY = storage.y;
  c.activity = Activity.Carrying;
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
