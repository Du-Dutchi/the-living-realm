/**
 * Action execution: turns the AI's chosen action into movement and work,
 * tick by tick. Paths are requested once per journey leg (from the cached,
 * budgeted PathService) and then followed; nothing re-paths per frame.
 *
 * Every step onto a new tile is recorded as foot traffic (footpaths).
 */
import { hazardEffects } from '../hazards/effects';
import { BUILDING_DEFS, BuildingStage, fullyDelivered, isOpenGate, outstanding, rateOf, type Building } from '../buildings';
import { AI, CLIMATE, CONSTRUCTION, EXPANSION, EXPLORATION, HUNTING, NEEDS, POPULATION, RANCH, STRESS, TIME, TRADE, WELLBEING, WILDLIFE, WORK } from '../config/balance';
import { chronicle } from '../chronicle';
import { completeJourney, contributeHallWork } from '../expansion';
import { bySeason } from '../climate';
import { stageOf } from '../wellbeing/metrics';
import { finishConstructionWork, settleCargo } from '../construction';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { canCraft, farmYield, nearestStore, settlementCapacity, toolSpeed } from '../economy';
import { EXPEDITION_MAX_TICKS, isVisibleVineGrowth, nextSurveyPoint, returnFromExpedition } from '../exploration';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import { contributeRoadWork, pathCostFactor, recordStep, roadProject } from '../infrastructure';
import { arriveAtMarket, completeShipment, fordMishap, marketDoor, routeOpen, shipmentOf, turnBack } from '../trade';
import type { LabourCategory } from '../policies';
import { ALL_GOODS, RESOURCE_FOR_CATEGORY, type GatherCategory, type Good } from '../resources';
import { consumeGoods, depositGoods, recordUse, takeGoods } from '../settlements';
import { claimTask, getTask, markUnreachable, releaseTask, removeTask } from '../tasks';
import { harvestTile } from '../world/mutate';
import type { TilePoint } from '../world/WorldMap';
import { gainKnowledge, modifiers, studyYield } from '../progress';
import { animalById, animalCanStand, collectable, huntable, killAnimal, penAnimal, ranchCapacity, ranchUse, releaseToWild, slaughterOne, speciesClass, startle, type Animal } from '../wildlife';
import { releaseSalvage } from '../redOnes/salvage';
import { CORRUPTION } from '../config/redOnes';
import { idleAction } from './generate';
import {
  Activity,
  Occupation,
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
  /** The quarry of a hunt, or the animal to collect. */
  readonly animalId?: number;
  /** The ranch a collected animal is bound for. */
  readonly ranchId?: number;
  readonly remainsTile?: number;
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
  releaseSalvage(state, c);
  if (c.action.taskId !== null) releaseTask(state.board, c.action.taskId, c.id);
  releaseQuarry(c, state);
  // Livestock being collected or led goes free (the wildlife system lets a led animal go where it stands).
  const led = animalById(state, c.action.collect?.animalId);
  if (led && led.handlerId === c.id) {
    led.handlerId = null;
    if (led.mode !== 'led') led.penId = null;
  }
  // A scout pulled away by a pressing need heads home; their news is shared on arrival.
  if (c.expedition && !c.expedition.returning) {
    c.expedition.returning = true;
    c.expedition.returnReason = 'a pressing need';
  }
  if (c.inventory.forBuilding !== null) settleCargo(state, c, 'returned');
  c.path = null;
}

/** Starts an action chosen by the AI. Returns false if it could not start (e.g. task taken). */
export function beginAction(c: Citizen, plan: ActionPlan, ctx: TickContext): boolean {
  const { state, tick } = ctx;
  const wasActive = isActive(c.action);
  const usesTask = plan.kind === 'work' || plan.kind === 'haul' || plan.kind === 'build' || plan.kind === 'operate' || plan.kind === 'roadwork';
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
    case 'salvage': {
      const index = plan.remainsTile;
      if (index === undefined) return false;
      const pile = state.redOnes.remains.get(index);
      if (!pile || pile.units <= 0 || pile.claimedBy !== null) return false;
      pile.claimedBy = c.id;
      c.action = { ...base, phase: 'to_target', targetX: index % state.world.width,
        targetY: Math.floor(index / state.world.width), salvage: { pile: index, pickedAt: null } };
      c.activity = Activity.Walking;
      break;
    }
    case 'hunt': {
      const animal = animalById(state, plan.animalId);
      // Livestock is never hunted (it is for ranches).
      if (!animal || speciesClass(animal.species) !== 'game' || (animal.hunterId !== null && animal.hunterId !== c.id)) return false;
      animal.hunterId = c.id;
      c.action = { ...base, phase: 'to_target', targetX: Math.floor(animal.x), targetY: Math.floor(animal.y), hunt: { animalId: animal.id, attempts: 0 } };
      c.activity = Activity.Hunting;
      break;
    }
    case 'collect': {
      const animal = animalById(state, plan.animalId);
      const ranch = buildingOf(state, plan.ranchId ?? null);
      if (!animal || !ranch?.access || !collectable(animal)) return false;
      const use = ranchUse(state, ranch.id);
      if (use.penned + use.coming >= ranchCapacity(ranch)) return false;
      // Claim the animal and reserve its place in the pen.
      animal.handlerId = c.id;
      animal.penId = ranch.id;
      c.action = { ...base, buildingId: ranch.id, phase: 'to_pickup', targetX: Math.floor(animal.x), targetY: Math.floor(animal.y), collect: { animalId: animal.id, ranchId: ranch.id } };
      c.activity = Activity.Herding;
      break;
    }
    case 'work':
    case 'build':
    case 'operate':
    case 'roadwork': {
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
    case 'rest': {
      const point = plan.kind === 'eat' ? foodPoint(state, c) : homePoint(state, c) ?? tileOf(c);
      if (!point) return false;
      c.action = { ...base, phase: 'to_target', targetX: point.x, targetY: point.y };
      c.activity = Activity.Walking;
      break;
    }
    case 'drink': {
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
      // An expedition: collect rations at the food store, then make for the frontier.
      const task = getTask(state.board, plan.taskId ?? null);
      if (task?.kind !== 'scout' || !claimTask(state.board, task.id, c.id)) return false;
      c.expedition = {
        regionId: task.regionId,
        startedTick: tick,
        legs: 0,
        returning: false,
        returnReason: null,
        water: EXPLORATION.WATERSKIN,
        camping: false,
        charted: 0,
      };
      state.exploration.expeditionsSent++;
      const store = foodPoint(state, c);
      const settlement = state.settlements.find((s) => s.id === c.settlementId);
      const provision = store && (settlement?.stockpile.food ?? 0) >= 1 && c.supplies < EXPLORATION.RATIONS;
      c.action = {
        ...base,
        taskId: task.id,
        phase: provision ? 'to_pickup' : 'to_target',
        targetX: provision && store ? store.x : task.x,
        targetY: provision && store ? store.y : task.y,
      };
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

type MoveResult = 'arrived' | 'moving' | 'waiting' | 'unreachable' | 'vines';

/** Tiles' worth of walking this tick (before terrain cost). */
function moveBudget(c: Citizen, ctx: TickContext): number {
  let budget = c.speed * ctx.dtSeconds * bySeason(CLIMATE.SEASON_MOVE, ctx.tick) * lifeSpeed(c);
  if (c.energy <= NEEDS.CRITICAL_ENERGY) budget *= NEEDS.EXHAUSTED_SPEED;
  if (c.inventory.amount > 0 || c.action.salvage?.pickedAt != null) budget *= NEEDS.CARRYING_SPEED;
  if (c.shipmentId !== null) budget *= TRADE.CART_SPEED;
  return budget;
}

/** Can a citizen walk straight from here to there (open, unbuilt ground all the way)? */
function clearLine(state: SimulationState, x0: number, y0: number, x1: number, y1: number): boolean {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  const { world } = state;
  for (let k = 1; k <= steps; k++) {
    const x = Math.floor(x0 + ((x1 - x0) * k) / steps);
    const y = Math.floor(y0 + ((y1 - y0) * k) / steps);
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return false;
    const i = y * world.width + x;
    const id = state.occupancy[i] ?? 0;
    if (!Number.isFinite(world.moveCost[i] as number) || (id !== 0 && !isOpenGate(state.buildings, id))) return false;
  }
  return true;
}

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
  const surveying = c.action.kind === 'explore' && c.action.phase === 'to_target';
  let budget = moveBudget(c, ctx);

  while (budget > 0 && path.index < path.tiles.length) {
    const tile = path.tiles[path.index] as number;
    if (surveying && isVisibleVineGrowth(state, ctx.services.visibility, tile)) return 'vines';
    const id = state.occupancy[tile] ?? 0;
    if (id !== 0 && state.buildings.some((b) => b.id === id && BUILDING_DEFS[b.type].defenceHealth !== undefined)
      && !isOpenGate(state.buildings, id)) {
      c.path = null;
      return tile === target ? 'unreachable' : 'waiting';
    }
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

  // Sight and exploration are updated by the ExplorationSystem from positions.
  void startTileX;
  void startTileY;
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

/** Building under hazards and emergency measures: work rate (strikes, evacuation) × building speed (emergency construction). */
function hazardBuild(state: SimulationState, settlementId: number): number {
  const e = hazardEffects(state, settlementId);
  return Math.max(0.2, e.workRate) * e.buildSpeed;
}

/** Work speed: elders and the sick are slower. */
export function workSpeed(c: Citizen): number {
  return (stageOf(c) === 'elder' ? POPULATION.ELDER_WORK_SPEED : 1) * (c.sickTicks > 0 ? WELLBEING.SICK_WORK_SPEED : 1);
}

/** Skill, tools, age and health turn a nominal duration into this citizen's duration. */
function skilledDuration(c: Citizen, state: SimulationState, ticks: number, skill: number): number {
  return Math.max(1, Math.round(ticks / ((0.6 + 0.8 * skill) * toolSpeed(state, c.settlementId) * workSpeed(c) * Math.max(0.2, hazardEffects(state, c.settlementId).workRate))));
}

function workDuration(c: Citizen, state: SimulationState, category: GatherCategory): number {
  return skilledDuration(c, state, WORK.WORK_TICKS[category], c.skills[SKILL_FOR_CATEGORY[category]]);
}

/** Skills improve faster with specialisation (technologies and charters). */
function skillGainFactor(state: SimulationState): number {
  return Math.max(0.2, 1 + modifiers(state).skillGain);
}

function practise(c: Citizen, category: LabourCategory | null, gain: number = WORK.SKILL_GAIN_PER_TICK): void {
  if (!category) return;
  const key = SKILL_FOR_LABOUR[category];
  c.skills[key] = Math.min(1, c.skills[key] + gain);
}

function handleUnreachable(c: Citizen, ctx: TickContext, vineGrowth = false): void {
  if (c.action.salvage) {
    const index = c.action.salvage.pickedAt === null ? c.action.salvage.pile : Math.floor(c.y) * ctx.state.world.width + Math.floor(c.x);
    releaseSalvage(ctx.state, c, ctx.tick);
    const pile = ctx.state.redOnes.remains.get(index);
    if (pile) pile.retryAt = ctx.tick + CORRUPTION.REMAINS_RETRY_SECONDS * TIME.TICKS_PER_SECOND;
  }
  if (c.action.kind === 'explore' && c.expedition) {
    const exp = c.expedition;
    if (c.action.phase === 'to_storage') {
      // Can't find the way home from here: give up on the route; the AI takes over.
      returnFromExpedition(ctx.state, c, ctx.tick);
    } else {
      if (exp.legs === 0 || vineGrowth) ctx.state.exploration.regionCooldown[exp.regionId] = ctx.tick + EXPLORATION.REGION_COOLDOWN_TICKS;
      removeTask(ctx.state.board, c.action.taskId);
      c.action.taskId = null;
      beginReturn(c, ctx.state, vineGrowth ? 'red vines blocked the way' : 'the way was impassable');
      return;
    }
  }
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
  if (c.journey) {
    stepJourney(c, ctx);
    return;
  }
  if (c.shipmentId !== null) {
    stepTrade(c, ctx);
    return;
  }
  expeditionUpkeep(c, ctx);
  if (c.expedition?.camping && a.kind === 'explore') return; // resting in camp

  if (a.kind === 'hunt' && (a.phase === 'to_target' || a.phase === 'working')) {
    stepHunt(c, ctx);
    return;
  }
  if (a.kind === 'collect' && a.phase !== 'done') {
    stepCollect(c, ctx);
    return;
  }

  switch (a.phase) {
    case 'to_pickup':
    case 'to_target':
    case 'to_storage': {
      const result = moveTowardTarget(c, ctx);
      if (result === 'unreachable') handleUnreachable(c, ctx);
      else if (result === 'vines') handleUnreachable(c, ctx, true);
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
        case 'salvage':
          if (a.phaseTicks >= WORK.DEPOSIT_TICKS) pickRemains(c, ctx);
          return;
        case 'build':
          buildTick(c, ctx);
          return;
        case 'operate':
          operateTick(c, ctx);
          return;
        case 'roadwork':
          roadworkTick(c, ctx);
          return;
        case 'forage_eat':
          practise(c, 'food', WORK.SKILL_GAIN_PER_TICK * skillGainFactor(state));
          if (a.phaseTicks >= Math.round(workDuration(c, state, 'food') / 2)) finishForaging(c, ctx);
          return;
        default: {
          const category = (a.category ?? 'food') as GatherCategory;
          practise(c, category, WORK.SKILL_GAIN_PER_TICK * skillGainFactor(state));
          if (a.phaseTicks >= workDuration(c, state, category)) finishGathering(c, ctx);
          return;
        }
      }
    }

    case 'depositing': {
      a.phaseTicks++;
      if (a.phaseTicks >= WORK.DEPOSIT_TICKS) {
        if (a.kind === 'salvage') {
          const stores = storagePoint(state, c.settlementId);
          if (stores?.x === a.targetX && stores.y === a.targetY && a.salvage?.pickedAt != null) {
            const stock = state.redOnes.salvaged;
            stock.set(c.settlementId, (stock.get(c.settlementId) ?? 0) + 1);
            delete a.salvage;
          } else releaseSalvage(state, c, ctx.tick);
          finish(c);
          return;
        }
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
      const windingDown = c.stress > STRESS.RESTED_THRESHOLD && a.phaseTicks < STRESS.MAX_REST_TICKS;
      if (c.energy >= NEEDS.RESTED_ENERGY && !sickStay && !windingDown) finish(c);
      return;
    }

    case 'drinking':
      a.phaseTicks++;
      c.thirst = Math.max(0, c.thirst - 100 / WELLBEING.DRINK_TICKS);
      if (a.phaseTicks >= WELLBEING.DRINK_TICKS) finish(c);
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

function pickRemains(c: Citizen, ctx: TickContext): void {
  const { state, tick } = ctx;
  const load = c.action.salvage;
  const pile = load ? state.redOnes.remains.get(load.pile) : undefined;
  const stores = storagePoint(state, c.settlementId);
  if (!load || !pile || pile.claimedBy !== c.id || pile.units <= 0 || !stores || state.redOnes.vines.get(load.pile)?.stage === 'thick') {
    releaseSalvage(state, c, tick);
    finish(c);
    return;
  }
  pile.units--;
  pile.claimedBy = null;
  if (pile.units === 0) state.redOnes.remains.delete(load.pile);
  load.pickedAt = tick;
  c.action.targetX = stores.x;
  c.action.targetY = stores.y;
  startPhase(c, 'to_storage', Activity.Carrying);
}

function onArrive(c: Citizen, ctx: TickContext): void {
  const { state } = ctx;
  const a = c.action;
  c.path = null;

  switch (a.kind) {
    case 'salvage':
      if (a.phase === 'to_storage') startPhase(c, 'depositing', Activity.Depositing);
      else startPhase(c, 'working', Activity.GatheringRemains);
      return;
    case 'hunt':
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
    case 'roadwork': {
      const task = getTask(state.board, a.taskId);
      if (task?.kind !== 'roadwork' || !roadProject(state, task.projectId)) {
        removeTask(state.board, a.taskId);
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
      if (production.kind === 'study') {
        depositAll(c, state);
        startPhase(c, 'working', Activity.Studying);
        return;
      }
      if (production.kind === 'ranch') {
        // Nothing left in the pen: nothing to do.
        if (ranchUse(state, workplace.id).penned === 0) {
          removeTask(state.board, a.taskId);
          a.taskId = null;
          finish(c);
          return;
        }
        depositAll(c, state);
        startPhase(c, 'working', Activity.Butchering);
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
      onExpeditionArrive(c, ctx);
      return;
    case 'idle':
      finish(c);
      return;
  }
}

/** Turns a scout for home. */
function beginReturn(c: Citizen, state: SimulationState, reason: string): void {
  const home = homePoint(state, c);
  if (c.expedition) {
    c.expedition.returning = true;
    c.expedition.returnReason ??= reason;
  }
  if (!home) {
    finish(c);
    return;
  }
  c.action.phase = 'to_storage';
  c.action.targetX = home.x;
  c.action.targetY = home.y;
  c.path = null;
  c.activity = Activity.Walking;
}

/** Expedition legs: rations, then the frontier, then survey legs, then home. */
function onExpeditionArrive(c: Citizen, ctx: TickContext): void {
  const { state, tick } = ctx;
  const a = c.action;
  const exp = c.expedition;
  if (a.phase === 'to_pickup') {
    const settlement = state.settlements.find((s) => s.id === c.settlementId);
    if (settlement) c.supplies += consumeGoods(settlement, 'food', EXPLORATION.RATIONS - c.supplies);
    // Drink deep and fill the waterskin before setting out.
    c.thirst = 0;
    if (exp) exp.water = EXPLORATION.WATERSKIN;
    const task = getTask(state.board, a.taskId);
    if (!task) {
      beginReturn(c, state, 'their task was withdrawn');
      return;
    }
    a.phase = 'to_target';
    a.targetX = task.x;
    a.targetY = task.y;
    c.activity = Activity.Exploring;
    return;
  }
  if (a.phase === 'to_storage' || !exp) {
    // Home: share the news, hand back unused rations, stand down.
    const settlement = state.settlements.find((s) => s.id === c.settlementId);
    if (settlement && c.supplies > 0) depositGoods(settlement, 'food', c.supplies, settlementCapacity(state, c.settlementId).food);
    c.supplies = 0;
    returnFromExpedition(state, c, tick);
    removeTask(state.board, a.taskId);
    a.taskId = null;
    c.occupation = OCCUPATION_FOR_CATEGORY.exploration;
    finish(c);
    return;
  }
  // At the frontier or a survey waypoint: on to the next, or home.
  exp.legs++;
  const next = exp.legs < EXPLORATION.SURVEY_LEGS ? nextSurveyPoint(state, ctx.services.regions, exp.regionId, tileOf(c), ctx.services.visibility) : null;
  if (!next) {
    beginReturn(c, state, exp.legs >= EXPLORATION.SURVEY_LEGS ? 'the survey was done' : 'the region was charted');
    return;
  }
  a.targetX = next.x;
  a.targetY = next.y;
  c.activity = Activity.Exploring;
}

// ── Journeys: settlers on the road to a new settlement, households moving ──

/**
 * One tick on the road: eat (colonists from the expedition's stores,
 * migrants from their rations), drink at rivers or from the waterskin, camp
 * when worn out, walk on, and face the dangers of fords and rough ground. At
 * the site colonists raise the hall; migrants settle into their new home.
 */
function stepJourney(c: Citizen, ctx: TickContext): void {
  const j = c.journey;
  if (!j) return;
  const { state, tick } = ctx;
  const a = c.action;
  const own = state.settlements.find((s) => s.id === c.settlementId);
  if (c.hunger >= EXPLORATION.RATION_HUNGER) {
    if (j.kind === 'colonise' && own && own.stockpile.food >= 1) {
      consumeGoods(own, 'food', 1);
      c.hunger = Math.max(0, c.hunger - NEEDS.FOOD_SATIATION);
      c.stats.mealsEaten++;
    } else if (c.supplies > 0) {
      c.supplies--;
      c.hunger = Math.max(0, c.hunger - NEEDS.FOOD_SATIATION);
      c.stats.mealsEaten++;
    }
  }
  if (c.thirst >= EXPLORATION.FIELD_DRINK_THIRST) {
    const site = tileOf(c);
    const nearWater = (state.world.width > 0 && besideFreshWater(state, c)) || (a.phase === 'working' && (ctx.services.analysis.freshWaterDistance[site.y * state.world.width + site.x] as number) <= 10);
    if (nearWater) {
      // At a river, or fetching water from the stream near the site.
      c.thirst = 0;
      j.water = EXPANSION.WATER_PER_COLONIST;
    } else if (j.water > 0) {
      j.water--;
      c.thirst = Math.max(0, c.thirst - 60);
    }
  }
  if (j.camping) {
    c.energy = Math.min(100, c.energy + NEEDS.ENERGY_REST_PER_TICK * WELLBEING.ROUGH_SLEEP_REST);
    if (c.energy >= EXPLORATION.CAMP_UNTIL) {
      j.camping = false;
      c.activity = a.phase === 'working' ? Activity.Constructing : Activity.Walking;
    }
    return;
  }
  if (c.energy <= EXPLORATION.CAMP_ENERGY) {
    j.camping = true;
    c.activity = Activity.Resting;
    return;
  }

  if (a.phase === 'working') {
    // Raising the communal hall with the carried timber and stone.
    c.activity = Activity.Constructing;
    a.phaseTicks++;
    contributeHallWork(state, c, workSpeed(c), tick);
    c.stats.built += workSpeed(c);
    return;
  }

  const result = moveTowardTarget(c, ctx);
  journeyHazards(c, ctx);
  if (!state.citizens.includes(c) || c.journey === null) return;
  const tooLong = tick - j.startedTick > EXPANSION.MAX_JOURNEY_DAYS * TIME.TICKS_PER_DAY;
  if (result === 'arrived' || result === 'unreachable' || tooLong) arriveFromJourney(c, ctx);
}

/** The end of the road: colonists set to work on the hall (if it is not up yet); migrants move in. */
function arriveFromJourney(c: Citizen, ctx: TickContext): void {
  const j = c.journey;
  if (!j) return;
  const dest = ctx.state.settlements.find((s) => s.id === j.toSettlementId);
  c.path = null;
  if (j.kind === 'colonise' && dest?.status === 'expedition') {
    c.action = { ...c.action, phase: 'working', phaseTicks: 0, label: 'Raise the communal hall' };
    c.activity = Activity.Constructing;
    contributeHallWork(ctx.state, c, 0, ctx.tick);
    return;
  }
  completeJourney(ctx.state, c);
  finish(c);
}

/** Fords and rough ground: injuries, and stores swept away at river crossings. */
function journeyHazards(c: Citizen, ctx: TickContext): void {
  const j = c.journey;
  if (!j) return;
  const { state, rng, tick } = ctx;
  const here = tileOf(c);
  const i = here.y * state.world.width + here.x;
  if (i === j.lastTile) return;
  j.lastTile = i;
  const t = state.world.terrain[i] as Terrain;
  if (t === Terrain.River) {
    if (rng.next() < EXPANSION.FORD_INJURY_CHANCE) c.health = Math.max(0, c.health - EXPANSION.INJURY);
    const own = state.settlements.find((s) => s.id === c.settlementId);
    if (j.kind === 'colonise' && own && own.status === 'expedition' && rng.next() < EXPANSION.FORD_LOSS_CHANCE) {
      const lost: string[] = [];
      for (const g of ['food', 'wood', 'stone'] as const) {
        const amount = Math.floor(own.stockpile[g] * EXPANSION.FORD_LOSS_SHARE);
        if (amount > 0) {
          consumeGoods(own, g, amount);
          lost.push(`${amount} ${g === 'wood' ? 'timber' : g}`);
        }
      }
      if (lost.length > 0) {
        chronicle(state, tick, {
          category: 'expansion',
          severity: 'warning',
          title: `Stores lost at a river crossing`,
          detail: `The settlers bound for ${own.name} lost ${lost.join(', ')} fording the river.`,
          location: here,
        });
      }
    }
  } else if ((t === Terrain.Hills || t === Terrain.DenseForest) && rng.next() < EXPANSION.ROUGH_INJURY_CHANCE) {
    c.health = Math.max(0, c.health - EXPANSION.INJURY);
  }
}

/** Fresh water within one tile (scouts drink from rivers and lakes in the field). */
function besideFreshWater(state: SimulationState, c: Citizen): boolean {
  const { world } = state;
  const x0 = Math.floor(c.x);
  const y0 = Math.floor(c.y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = x0 + dx;
      const y = y0 + dy;
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
      if (TERRAIN_INFO[world.terrain[y * world.width + x] as Terrain].isFreshWater) return true;
    }
  }
  return false;
}

/**
 * A scout's upkeep in the field, every tick: eat a ration when hungry, drink
 * at rivers, and turn for home when supplies, health or morale run low or
 * the expedition has gone on too long (avoiding needless danger).
 */
function expeditionUpkeep(c: Citizen, ctx: TickContext): void {
  const exp = c.expedition;
  if (!exp || c.action.kind !== 'explore' || c.action.phase === 'done') return;
  if (c.hunger >= EXPLORATION.RATION_HUNGER && c.supplies > 0) {
    c.supplies--;
    c.hunger = Math.max(0, c.hunger - NEEDS.FOOD_SATIATION);
    c.stats.mealsEaten++;
  }
  if (c.thirst >= EXPLORATION.FIELD_DRINK_THIRST) {
    if (besideFreshWater(ctx.state, c)) {
      c.thirst = 0;
      exp.water = EXPLORATION.WATERSKIN; // refill
    } else if (exp.water > 0) {
      exp.water--;
      c.thirst = Math.max(0, c.thirst - 60);
    }
  }
  // Tired scouts make camp rather than turning back.
  if (exp.camping) {
    c.energy = Math.min(100, c.energy + NEEDS.ENERGY_REST_PER_TICK * WELLBEING.ROUGH_SLEEP_REST);
    if (c.energy >= EXPLORATION.CAMP_UNTIL) {
      exp.camping = false;
      c.activity = exp.returning ? Activity.Walking : Activity.Exploring;
    }
    return;
  }
  if (c.energy <= EXPLORATION.CAMP_ENERGY) {
    exp.camping = true;
    c.activity = Activity.Resting;
    return;
  }
  if (exp.returning) return;
  const E = EXPLORATION;
  const reason =
    c.supplies === 0 && c.hunger >= E.RETURN_HUNGER
      ? 'their rations ran out'
      : c.thirst >= E.RETURN_THIRST && exp.water === 0
        ? 'there was no water to be found'
        : c.stress >= STRESS.SCOUT_RETURN_THRESHOLD
          ? 'the stress of the journey'
          : c.health <= E.RETURN_HEALTH || c.sickTicks > 0
            ? 'ill health'
            : ctx.tick - exp.startedTick >= EXPEDITION_MAX_TICKS
              ? 'they had been away long enough'
              : null;
  if (reason) beginReturn(c, ctx.state, reason);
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
  practise(c, a.category, CONSTRUCTION.BUILD_SKILL_GAIN_PER_TICK * skillGainFactor(state));
  const rate = CONSTRUCTION.BUILD_RATE * (0.6 + 0.8 * c.skills.building) * toolSpeed(state, c.settlementId) * (1 + modifiers(state).buildSpeed) * hazardBuild(state, c.settlementId);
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

/** One tick with a road gang or on a bridge. */
function roadworkTick(c: Citizen, ctx: TickContext): void {
  const { state, tick } = ctx;
  const a = c.action;
  const task = getTask(state.board, a.taskId);
  if (task?.kind !== 'roadwork') {
    a.taskId = null;
    finish(c);
    return;
  }
  practise(c, a.category, CONSTRUCTION.BUILD_SKILL_GAIN_PER_TICK * skillGainFactor(state));
  const rate = CONSTRUCTION.BUILD_RATE * (0.6 + 0.8 * c.skills.building) * toolSpeed(state, c.settlementId) * (1 + modifiers(state).buildSpeed) * hazardBuild(state, c.settlementId);
  c.stats.built += rate;
  if (!contributeRoadWork(state, ctx.services, task.projectId, rate, tick)) {
    removeTask(state.board, a.taskId);
    a.taskId = null;
    if (a.category) c.occupation = OCCUPATION_FOR_CATEGORY[a.category];
    finish(c);
    return;
  }
  if (a.phaseTicks >= CONSTRUCTION.BUILD_SHIFT_TICKS) {
    releaseTask(state.board, a.taskId, c.id);
    a.taskId = null;
    if (a.category) c.occupation = OCCUPATION_FOR_CATEGORY[a.category];
    finish(c);
  }
}

/**
 * One tick on the road with a trade cart: eat from the provisions, drink at
 * rivers or from the waterskin, camp when worn out, drive on; at the buyer's
 * market sell (and perhaps buy), then drive home and unload. Fords may cost
 * part of the load; a closed route or a way that cannot be found turns an
 * outbound cart back.
 */
function stepTrade(c: Citizen, ctx: TickContext): void {
  const { state, tick } = ctx;
  const sh = shipmentOf(state, c.shipmentId);
  if (!sh) {
    c.shipmentId = null;
    c.path = null;
    finish(c);
    return;
  }
  if (c.hunger >= EXPLORATION.RATION_HUNGER && sh.provisions >= 1) {
    sh.provisions--;
    c.hunger = Math.max(0, c.hunger - NEEDS.FOOD_SATIATION);
    c.stats.mealsEaten++;
  }
  if (c.thirst >= EXPLORATION.FIELD_DRINK_THIRST) {
    if (besideFreshWater(state, c)) {
      c.thirst = 0;
      sh.water = EXPANSION.WATER_PER_COLONIST;
    } else if (sh.water > 0) {
      sh.water--;
      c.thirst = Math.max(0, c.thirst - 60);
    }
  }
  if (sh.camping) {
    c.energy = Math.min(100, c.energy + NEEDS.ENERGY_REST_PER_TICK * WELLBEING.ROUGH_SLEEP_REST);
    if (c.energy >= EXPLORATION.CAMP_UNTIL) {
      sh.camping = false;
      c.activity = Activity.Walking;
    }
    return;
  }
  if (c.energy <= EXPLORATION.CAMP_ENERGY) {
    sh.camping = true;
    c.activity = Activity.Resting;
    return;
  }

  const route = state.trade.routes.find((r) => r.id === sh.routeId);
  const tooLong = tick - sh.startedTick > TRADE.MAX_TRIP_DAYS * TIME.TICKS_PER_DAY;
  if (sh.phase === 'outbound' && (!route || !routeOpen(route, tick) || tooLong)) {
    turnBack(sh, !route ? 'the route is gone' : tooLong ? 'too long on the road' : (route.closedReason ?? 'the road is closed'));
    headHome(c, sh.homeId, ctx, `Turn the cart back to ${state.settlements.find((s) => s.id === sh.homeId)?.name ?? 'home'}`);
    return;
  }

  const result = moveTowardTarget(c, ctx);
  // Fords: injuries, and part of the load swept away (bridges are safe).
  const here = tileOf(c);
  const i = here.y * state.world.width + here.x;
  if (i !== sh.lastTile) {
    sh.lastTile = i;
    if (state.world.terrain[i] === Terrain.River && state.roads.bridge[i] !== 1) {
      if (ctx.rng.next() < EXPANSION.FORD_INJURY_CHANCE) c.health = Math.max(0, c.health - EXPANSION.INJURY);
      const lost = fordMishap(state, sh, ctx.rng.next());
      if (lost >= 5) {
        chronicle(state, tick, {
          category: 'trade',
          severity: 'warning',
          title: 'Goods lost at a ford',
          detail: `${c.name} lost ${lost} units of cargo to the river on the way ${sh.phase === 'outbound' ? 'to' : 'home from'} ${state.settlements.find((s) => s.id === sh.destId)?.name ?? 'market'}. A bridge would keep carts dry.`,
          location: here,
        });
      }
    }
  }
  if (result === 'moving' || result === 'waiting') return;
  if (sh.phase === 'outbound') {
    if (result === 'unreachable') {
      turnBack(sh, 'no way through');
      headHome(c, sh.homeId, ctx, 'Turn the cart back home');
      return;
    }
    const label = arriveAtMarket(state, sh, tick);
    headHome(c, sh.homeId, ctx, label);
    return;
  }
  // Home (or as near as the way allows, or too long on the road).
  if (result === 'arrived' || result === 'unreachable' || tooLong) {
    completeShipment(state, sh, tick);
    c.shipmentId = null;
    c.path = null;
    c.occupation = 'merchant';
    c.stats.trips++;
    finish(c);
  }
}

function headHome(c: Citizen, homeId: number, ctx: TickContext, label: string): void {
  const door = marketDoor(ctx.state, homeId) ?? tileOf(c);
  c.path = null;
  c.action = { ...c.action, phase: 'to_target', targetX: door.x, targetY: door.y, label };
  c.activity = Activity.Walking;
}

/** One tick at a farm or workshop. */
function operateTick(c: Citizen, ctx: TickContext): void {
  const { state, tick } = ctx;
  const a = c.action;
  const workplace = buildingOf(state, a.buildingId);
  const production = workplace ? BUILDING_DEFS[workplace.type].production : null;
  if (!workplace || !production || (production.kind !== 'farm' && production.kind !== 'craft' && production.kind !== 'study' && production.kind !== 'ranch')) {
    removeTask(state.board, a.taskId);
    a.taskId = null;
    finish(c);
    return;
  }
  practise(c, a.category, WORK.SKILL_GAIN_PER_TICK * skillGainFactor(state));
  const skill = c.skills[SKILL_FOR_LABOUR[a.category ?? 'farming']];
  if (a.phaseTicks < skilledDuration(c, state, production.workTicks, skill)) return;
  if (production.kind === 'study') {
    // A shift of study: knowledge for the realm, nothing to carry.
    gainKnowledge(state, studyYield(state, production.knowledge * rateOf(workplace)), tick);
    c.occupation = Occupation.Scholar;
    releaseTask(state.board, a.taskId, c.id);
    a.taskId = null;
    finish(c);
    return;
  }

  if (production.kind === 'ranch') {
    // One animal from the pen, as meat for the stores.
    const meat = slaughterOne(state, workplace.id);
    removeTask(state.board, a.taskId);
    a.taskId = null;
    if (meat <= 0) {
      finish(c);
      return;
    }
    c.inventory.good = 'food';
    c.inventory.amount = Math.min(c.inventory.capacity, meat);
    c.inventory.forBuilding = null;
    carryToStorage(c, state);
    return;
  }
  const output: Good = production.kind === 'farm' ? 'food' : production.output;
  const made = production.kind === 'farm' ? farmYield(state, workplace, tick) : Math.round(production.amount * rateOf(workplace) * (1 + modifiers(state).craftOutput) * 10) / 10;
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
  const bonus = production?.kind === 'gather_base' && base ? production.yieldBonus * rateOf(base) : 1;
  const room = c.inventory.capacity - (c.inventory.good === category ? c.inventory.amount : 0);
  const season = category === 'food' ? bySeason(CLIMATE.WILD_FOOD_YIELD, ctx.tick) : 1;
  const m = modifiers(state);
  const hz = hazardEffects(state, c.settlementId);
  const known = Math.max(0.2, 1 + (category === 'food' ? m.forageYield : m.gatherYield)) * (category === 'food' ? hz.forageYield : hz.gatherYield);
  const taken = harvestTile(state, task.tileIndex, Math.max(1, Math.min(Math.round(WORK.YIELD[category] * bonus * season * known), room)));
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

/** Lets go of a hunt's quarry (another hunter may take it up). */
function releaseQuarry(c: Citizen, state: SimulationState): void {
  const animal = animalById(state, c.action.hunt?.animalId);
  if (animal && animal.hunterId === c.id) animal.hunterId = null;
}

/** Count a kill in the citizen's record, this season and in all. */
function recordGame(c: Citizen, tick: number): void {
  const season = Math.floor(tick / (TIME.TICKS_PER_DAY * TIME.DAYS_PER_SEASON));
  if (c.stats.gameSeason !== season) {
    c.stats.gameSeason = season;
    c.stats.gameThisSeason = 0;
  }
  c.stats.gameThisSeason++;
  c.stats.game++;
}

function endHunt(c: Citizen, state: SimulationState): void {
  releaseQuarry(c, state);
  finish(c);
}

/**
 * A hunt: follow the quarry (re-aiming the path now and then as it moves),
 * close to throwing range, take aim, throw. A hit brings the meat home as
 * food; a miss sends the animal running and the hunter after it, a few times.
 */
function stepHunt(c: Citizen, ctx: TickContext): void {
  const { state, tick } = ctx;
  const a = c.action;
  const hunt = a.hunt;
  const animal = animalById(state, hunt?.animalId);
  if (!hunt || !animal || (animal.hunterId !== null && animal.hunterId !== c.id) || tick - a.startedTick > WILDLIFE.SPECIES[animal.species].chase) {
    endHunt(c, state);
    return;
  }
  animal.hunterId = c.id;
  const distance = Math.hypot(animal.x - c.x, animal.y - c.y);

  if (a.phase === 'working') {
    a.phaseTicks++;
    if (a.phaseTicks < HUNTING.AIM_TICKS) return;
    const spec = WILDLIFE.SPECIES[animal.species];
    const chance = spec.hit + HUNTING.SKILL_HIT_BONUS * c.skills.foraging;
    practise(c, 'food', WORK.SKILL_GAIN_PER_TICK * HUNTING.AIM_TICKS * skillGainFactor(state));
    if (huntable(animal) && distance <= HUNTING.STRIKE_RANGE * 1.5 && ctx.rng.next() < chance) {
      killAnimal(state, animal.id);
      recordGame(c, tick);
      if (c.inventory.good !== 'food') c.inventory.amount = 0;
      c.inventory.good = 'food';
      c.inventory.amount = Math.min(c.inventory.capacity, c.inventory.amount + spec.food);
      delete a.hunt;
      carryToStorage(c, state);
      return;
    }
    // Missed: the quarry bolts (a bird takes wing and is gone).
    startle(state, animal, c.x, c.y, ctx.rng);
    hunt.attempts++;
    if (hunt.attempts >= HUNTING.MAX_ATTEMPTS || animal.species === 'bird') {
      endHunt(c, state);
      return;
    }
    startPhase(c, 'to_target', Activity.Hunting);
    a.targetX = Math.floor(animal.x);
    a.targetY = Math.floor(animal.y);
    c.path = null;
    return;
  }

  // Stalking.
  if (distance <= HUNTING.STRIKE_RANGE && huntable(animal)) {
    c.path = null;
    startPhase(c, 'working', Activity.Hunting);
    return;
  }
  const ax = Math.floor(animal.x);
  const ay = Math.floor(animal.y);
  // Close and in the open: creep straight at it (no path needed).
  if (distance <= HUNTING.DIRECT_RANGE && clearLine(state, c.x, c.y, animal.x, animal.y)) {
    c.path = null;
    const i = Math.floor(c.y) * state.world.width + Math.floor(c.x);
    const cost = (state.world.moveCost[i] as number) * pathCostFactor(state.roads, i);
    const step = Math.min(distance - HUNTING.STRIKE_RANGE * 0.8, moveBudget(c, ctx) / (Number.isFinite(cost) ? cost : 1));
    if (step > 0) {
      c.x += ((animal.x - c.x) / distance) * step;
      c.y += ((animal.y - c.y) / distance) * step;
    }
    a.targetX = Math.floor(animal.x);
    a.targetY = Math.floor(animal.y);
    return;
  }
  // Re-aim only when the quarry has moved off a few tiles (a fresh path each time is a fresh search).
  if (Math.max(Math.abs(ax - a.targetX), Math.abs(ay - a.targetY)) > HUNTING.RETARGET_TILES && (tick + c.id) % HUNTING.RETARGET_TICKS === 0) {
    a.targetX = ax;
    a.targetY = ay;
    c.path = null;
  }
  const result = moveTowardTarget(c, ctx);
  if (result === 'unreachable') endHunt(c, state);
  else if (result === 'arrived') {
    // Where it was; close in on where it is now.
    c.path = null;
    a.targetX = ax;
    a.targetY = ay;
  }
}

/** Lets go of livestock being collected or led: back to the wild where it stands. */
function endCollect(c: Citizen, state: SimulationState, tick: number): void {
  const animal = animalById(state, c.action.collect?.animalId);
  if (animal && animal.handlerId === c.id) {
    if (animal.mode === 'led') releaseToWild(state, animal, tick);
    else {
      animal.handlerId = null;
      animal.penId = null;
    }
  }
  finish(c);
}

/** A led animal keeps a pace behind its handler, on ground it can stand on. */
function follow(animal: Animal, c: Citizen, state: SimulationState): void {
  animal.prevX = animal.x;
  animal.prevY = animal.y;
  const dx = c.x - animal.x;
  const dy = c.y - animal.y;
  const d = Math.hypot(dx, dy);
  if (d <= RANCH.LEAD_DISTANCE) return;
  const nx = c.x - (dx / d) * RANCH.LEAD_DISTANCE;
  const ny = c.y - (dy / d) * RANCH.LEAD_DISTANCE;
  if (animalCanStand(state, nx, ny)) {
    animal.x = nx;
    animal.y = ny;
  } else {
    // Round a corner or over a ford: step where the handler just was.
    animal.x = c.prevX;
    animal.y = c.prevY;
  }
}

/**
 * Collecting livestock: walk up to the animal (it does not shy from its
 * handler), then lead it, a pace behind, to the ranch door, where it is penned.
 * Any interruption lets it go where it stands.
 */
function stepCollect(c: Citizen, ctx: TickContext): void {
  const { state, tick } = ctx;
  const a = c.action;
  const job = a.collect;
  const animal = animalById(state, job?.animalId);
  const ranch = buildingOf(state, job?.ranchId ?? null);
  if (!job || !animal || animal.handlerId !== c.id || !ranch?.access || tick - a.startedTick > RANCH.MAX_TICKS) {
    endCollect(c, state, tick);
    return;
  }
  if (a.phase === 'to_pickup') {
    const distance = Math.hypot(animal.x - c.x, animal.y - c.y);
    if (distance <= RANCH.LEAD_DISTANCE + 0.4) {
      animal.mode = 'led';
      animal.via = null;
      animal.herd = -1;
      a.phase = 'to_target';
      a.targetX = ranch.access.x;
      a.targetY = ranch.access.y;
      c.path = null;
      c.activity = Activity.Herding;
      return;
    }
    if (distance <= HUNTING.DIRECT_RANGE && clearLine(state, c.x, c.y, animal.x, animal.y)) {
      c.path = null;
      const i = Math.floor(c.y) * state.world.width + Math.floor(c.x);
      const cost = (state.world.moveCost[i] as number) * pathCostFactor(state.roads, i);
      const step = Math.min(distance - RANCH.LEAD_DISTANCE, moveBudget(c, ctx) / (Number.isFinite(cost) ? cost : 1));
      if (step > 0) {
        c.x += ((animal.x - c.x) / distance) * step;
        c.y += ((animal.y - c.y) / distance) * step;
      }
      return;
    }
    const ax = Math.floor(animal.x);
    const ay = Math.floor(animal.y);
    if (Math.max(Math.abs(ax - a.targetX), Math.abs(ay - a.targetY)) > HUNTING.RETARGET_TILES && (tick + c.id) % HUNTING.RETARGET_TICKS === 0) {
      a.targetX = ax;
      a.targetY = ay;
      c.path = null;
    }
    const result = moveTowardTarget(c, ctx);
    if (result === 'unreachable') endCollect(c, state, tick);
    else if (result === 'arrived') {
      c.path = null;
      a.targetX = ax;
      a.targetY = ay;
    }
    return;
  }
  // Leading it home.
  const result = moveTowardTarget(c, ctx);
  follow(animal, c, state);
  if (result === 'unreachable') {
    endCollect(c, state, tick);
    return;
  }
  if (result === 'arrived') {
    penAnimal(animal, ranch, () => ctx.rng.next());
    c.stats.herded++;
    c.occupation = OCCUPATION_FOR_CATEGORY.food;
    finish(c);
  }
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

/** Minimum ticks a sick citizen stays in bed once resting. */
const TIME_IN_BED_WHEN_SICK = 200;

/** Executes every citizen's current action. */
export class CitizenActionSystem implements SimSystem {
  readonly id = 'citizens.actions';

  update(ctx: TickContext): void {
    for (const c of ctx.state.citizens) {
      const fighter = ctx.state.redOnes.fighters.get(c.id);
      if (fighter && fighter.partyId !== null) {
        // An older save may have a raider partway through an urgent need.
        if (isActive(c.action)) {
          abandonAction(c, ctx.state);
          c.action = idleAction(ctx.tick);
        }
        continue;
      }
      if (fighter && !isActive(c.action)) continue;
      c.prevX = c.x;
      c.prevY = c.y;
      stepAction(c, ctx);
    }
  }
}
