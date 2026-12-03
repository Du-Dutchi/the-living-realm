/**
 * Task management module.
 *
 * Settlements post work to a shared task board; citizens claim tasks through
 * the utility AI. A task can be reserved by exactly one citizen at a time,
 * so two citizens never walk to the same tree. Reservations are released when
 * the citizen leaves the site, gives up or is interrupted by a survival need;
 * the task then returns to the board for anyone (including them) to take.
 *
 * Task kinds:
 * - gather:  harvest a resource tile (wild food, timber, stone). Posted by the
 *            TaskPlannerSystem near storage, and near lumber camps / quarries
 *            (`buildingId` = the base, which gives a yield bonus).
 * - haul:    carry one load of a reserved material from storage to a
 *            construction or repair site (posted by the ConstructionSystem).
 * - build:   one shift of labour on a site whose materials have all arrived.
 * - operate: one shift at a farm or workshop (posted by the ProductionSystem).
 * - scout:   an expedition into an unexplored region (posted by the
 *            ExplorationSystem's planner).
 * - roadwork: one shift with a road gang or on a bridge (posted by the
 *            RoadWorksSystem; infrastructure/roadworks.ts).
 */
import { BUILDING_DEFS, isOperational } from '../buildings';
import { POLICY, TASKS } from '../config/balance';
import type { SimSystem, TickContext } from '../core/types';
import { labourWeight, policyOf, type LabourCategory } from '../policies';
import { GATHER_CATEGORIES, RESOURCE_FOR_CATEGORY, type GatherCategory, type Good } from '../resources';
import type { TilePoint } from '../world/WorldMap';

export type TaskKind = 'gather' | 'haul' | 'build' | 'operate' | 'scout' | 'roadwork';

interface TaskBase {
  readonly id: number;
  readonly kind: TaskKind;
  readonly category: LabourCategory;
  readonly settlementId: number;
  /** Where the work happens: the resource tile, or the building's door. */
  readonly tileIndex: number;
  readonly x: number;
  readonly y: number;
  /** Citizen holding the reservation, or null if open. */
  reservedBy: number | null;
  readonly createdTick: number;
}

export interface GatherTask extends TaskBase {
  readonly kind: 'gather';
  readonly category: GatherCategory;
  /** Lumber camp / quarry this task belongs to, or null for general gathering. */
  readonly buildingId: number | null;
}

export interface HaulTask extends TaskBase {
  readonly kind: 'haul';
  readonly category: 'construction' | 'infrastructure';
  /** Site to supply. */
  readonly buildingId: number;
  readonly good: Good;
}

export interface BuildTask extends TaskBase {
  readonly kind: 'build';
  readonly category: 'construction' | 'infrastructure';
  readonly buildingId: number;
}

export interface OperateTask extends TaskBase {
  readonly kind: 'operate';
  readonly category: 'farming' | 'crafting' | 'research';
  readonly buildingId: number;
}

export interface ScoutTask extends TaskBase {
  readonly kind: 'scout';
  readonly category: 'exploration';
  readonly buildingId: null;
  /** Region to survey (see exploration/expeditions.ts). */
  readonly regionId: number;
  /** Planner's estimate of the region's worth (0..~1). */
  readonly value: number;
}

export interface RoadworkTask extends TaskBase {
  readonly kind: 'roadwork';
  readonly category: 'infrastructure';
  readonly buildingId: null;
  /** The road or bridge project (state.roadworks). */
  readonly projectId: number;
}

export type WorkTask = GatherTask | HaulTask | BuildTask | OperateTask | ScoutTask | RoadworkTask;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** Everything needed to post a non-gather job. */
export type JobSpec = DistributiveOmit<HaulTask | BuildTask | OperateTask | ScoutTask | RoadworkTask, 'id' | 'reservedBy' | 'createdTick'>;

export interface TaskBoard {
  readonly tasks: WorkTask[];
  /** Tile index → tick until which it must not be re-posted (unreachable sites). */
  readonly cooldowns: Record<number, number>;
  nextTaskId: number;
}

export function createTaskBoard(): TaskBoard {
  return { tasks: [], cooldowns: {}, nextTaskId: 1 };
}

export function getTask(board: TaskBoard, id: number | null): WorkTask | undefined {
  return id === null ? undefined : board.tasks.find((t) => t.id === id);
}

/** Posts a gather task on a resource tile. */
export function postTask(
  board: TaskBoard,
  params: {
    category: GatherCategory;
    settlementId: number;
    tileIndex: number;
    x: number;
    y: number;
    tick: number;
    buildingId?: number | null;
  },
): GatherTask {
  const task: GatherTask = {
    id: board.nextTaskId++,
    kind: 'gather',
    category: params.category,
    settlementId: params.settlementId,
    tileIndex: params.tileIndex,
    x: params.x,
    y: params.y,
    buildingId: params.buildingId ?? null,
    reservedBy: null,
    createdTick: params.tick,
  };
  board.tasks.push(task);
  return task;
}

/** Posts a haul, build or operate job. */
export function postJob(board: TaskBoard, spec: JobSpec, tick: number): WorkTask {
  const task = { ...spec, id: board.nextTaskId++, reservedBy: null, createdTick: tick } as WorkTask;
  board.tasks.push(task);
  return task;
}

export function isGatherTask(t: WorkTask | undefined): t is GatherTask {
  return t?.kind === 'gather';
}

/** Tasks attached to a building (site, workplace or gather base). */
export function tasksFor(board: TaskBoard, buildingId: number): WorkTask[] {
  return board.tasks.filter((t) => t.buildingId === buildingId);
}

/** Removes every unreserved task attached to a building that `keep` doesn't want kept. */
export function removeOpenTasksFor(board: TaskBoard, buildingId: number, keep?: (t: WorkTask) => boolean): void {
  for (let k = board.tasks.length - 1; k >= 0; k--) {
    const t = board.tasks[k] as WorkTask;
    if (t.buildingId === buildingId && t.reservedBy === null && !(keep?.(t) ?? false)) board.tasks.splice(k, 1);
  }
}

/**
 * Reserve a task for a citizen. Succeeds if it is open or already theirs;
 * fails if another citizen holds it or it no longer exists.
 */
export function claimTask(board: TaskBoard, taskId: number, citizenId: number): boolean {
  const task = getTask(board, taskId);
  if (!task) return false;
  if (task.reservedBy !== null && task.reservedBy !== citizenId) return false;
  task.reservedBy = citizenId;
  return true;
}

/** Return a task to the board. Only the holder can release it. */
export function releaseTask(board: TaskBoard, taskId: number | null, citizenId: number): void {
  const task = getTask(board, taskId);
  if (task && task.reservedBy === citizenId) task.reservedBy = null;
}

export function removeTask(board: TaskBoard, taskId: number | null): void {
  if (taskId === null) return;
  const i = board.tasks.findIndex((t) => t.id === taskId);
  if (i >= 0) board.tasks.splice(i, 1);
}

/** Drop every reservation a citizen holds (e.g. when they die). */
export function releaseAllFor(board: TaskBoard, citizenId: number): void {
  for (const t of board.tasks) if (t.reservedBy === citizenId) t.reservedBy = null;
}

/** Mark a site unreachable: remove its task and keep it off the board for a while. */
export function markUnreachable(board: TaskBoard, taskId: number | null, tick: number): void {
  const task = getTask(board, taskId);
  if (!task) return;
  if (task.kind === 'gather') board.cooldowns[task.tileIndex] = tick + TASKS.UNREACHABLE_COOLDOWN_TICKS;
  removeTask(board, taskId);
}

/**
 * How many gather tasks of a category the planner keeps posted, given the
 * effective policy weight: 0 when the policy is ignored, `base` at an even
 * split, scaled within [PLANNER_MIN_SCALE, PLANNER_MAX_SCALE] × base.
 * Emphasised work therefore offers more (and closer) choices to citizens.
 */
export function plannedTaskCount(category: GatherCategory, weight: number, base: number = TASKS.MAX_OPEN[category]): number {
  if (weight <= 0.02) return 0;
  const scale = Math.min(POLICY.PLANNER_MAX_SCALE, Math.max(POLICY.PLANNER_MIN_SCALE, weight));
  return Math.max(1, Math.round(base * scale));
}

interface GatherGroup {
  settlementId: number;
  category: GatherCategory;
  /** Gather base, or null for general gathering around storage. */
  buildingId: number | null;
  origin: TilePoint;
  radius: number;
  /** Tasks kept at an even policy split. */
  base: number;
}

/** General gathering around each settlement's storage, plus each operating gather base. */
function gatherGroups(state: TickContext['state']): GatherGroup[] {
  const groups: GatherGroup[] = [];
  for (const settlement of state.settlements) {
    if (settlement.status !== 'established') continue;
    const storage = state.buildings.find((b) => b.id === settlement.storageBuildingId);
    if (!storage?.access) continue;
    for (const category of GATHER_CATEGORIES) {
      groups.push({
        settlementId: settlement.id,
        category,
        buildingId: null,
        origin: storage.access,
        radius: TASKS.WORK_RADIUS,
        base: TASKS.MAX_OPEN[category],
      });
    }
  }
  for (const b of state.buildings) {
    const def = BUILDING_DEFS[b.type];
    const production = def.production;
    if (production?.kind !== 'gather_base' || !isOperational(b) || !b.access) continue;
    groups.push({
      settlementId: b.settlementId,
      category: production.category,
      buildingId: b.id,
      origin: b.access,
      radius: production.radius,
      base: def.workers,
    });
  }
  return groups;
}

/**
 * Keeps a handful of open gather tasks per category on the board, choosing
 * the nearest explored resource tiles to each settlement's storage, plus a
 * set around every operating lumber camp and quarry. Removes open tasks whose
 * resource has run out or that policy no longer calls for.
 */
export class TaskPlannerSystem implements SimSystem {
  readonly id = 'tasks.planner';

  update({ tick, state }: TickContext): void {
    if (tick % TASKS.PLANNER_INTERVAL_TICKS !== 1 && tick !== 1) return;
    const { world, board } = state;

    // Prune exhausted tasks and tasks of bases that stopped working.
    // Reserved tasks are never pulled from under a worker.
    for (let k = board.tasks.length - 1; k >= 0; k--) {
      const t = board.tasks[k] as WorkTask;
      if (t.kind !== 'gather' || t.reservedBy !== null) continue;
      const stillThere =
        world.resource[t.tileIndex] === RESOURCE_FOR_CATEGORY[t.category] && (world.resourceAmount[t.tileIndex] as number) > 0;
      const base = t.buildingId === null ? undefined : state.buildings.find((b) => b.id === t.buildingId);
      const baseGone = t.buildingId !== null && (!base || !isOperational(base));
      if (!stillThere || baseGone) board.tasks.splice(k, 1);
    }

    const groups = gatherGroups(state);
    // Drop open tasks beyond what policy now calls for (farthest first).
    for (const group of groups) {
      const limit = plannedTaskCount(group.category, labourWeight(policyOf(state, group.settlementId), group.category), group.base);
      const mine = board.tasks.filter(
        (t) => t.kind === 'gather' && t.category === group.category && t.settlementId === group.settlementId && t.buildingId === group.buildingId,
      );
      const open = mine.filter((t) => t.reservedBy === null);
      let excess = mine.length - limit;
      for (let k = open.length - 1; k >= 0 && excess > 0; k--, excess--) {
        board.tasks.splice(board.tasks.indexOf(open[k] as WorkTask), 1);
      }
    }
    for (const key of Object.keys(board.cooldowns)) {
      const tile = Number(key);
      if ((board.cooldowns[tile] as number) <= tick) delete board.cooldowns[tile];
    }

    for (const group of groups) this.topUp(state, group, tick);
  }

  private topUp(state: TickContext['state'], group: GatherGroup, tick: number): void {
    const { world, board, explored } = state;
    const { category, settlementId, origin } = group;
    const existing = board.tasks.filter(
      (t) => t.kind === 'gather' && t.category === category && t.settlementId === settlementId && t.buildingId === group.buildingId,
    );
    const wanted = plannedTaskCount(category, labourWeight(policyOf(state, settlementId), category), group.base) - existing.length;
    if (wanted <= 0) return;

    const taken = new Set(board.tasks.filter((t) => t.kind === 'gather').map((t) => t.tileIndex));
    const resourceType = RESOURCE_FOR_CATEGORY[category];
    const r = group.radius;
    const candidates: Array<{ index: number; x: number; y: number; d2: number }> = [];
    for (let y = Math.max(0, origin.y - r); y <= Math.min(world.height - 1, origin.y + r); y++) {
      for (let x = Math.max(0, origin.x - r); x <= Math.min(world.width - 1, origin.x + r); x++) {
        const i = y * world.width + x;
        if (world.resource[i] !== resourceType || (world.resourceAmount[i] as number) <= 0) continue;
        if (explored[i] !== 1 || taken.has(i) || board.cooldowns[i] !== undefined) continue;
        const d2 = (x - origin.x) ** 2 + (y - origin.y) ** 2;
        if (d2 > r * r) continue;
        candidates.push({ index: i, x, y, d2 });
      }
    }
    candidates.sort((a, b) => a.d2 - b.d2 || a.index - b.index);
    for (const c of candidates.slice(0, wanted)) {
      postTask(board, { category, settlementId, tileIndex: c.index, x: c.x, y: c.y, tick, buildingId: group.buildingId });
    }
  }
}
