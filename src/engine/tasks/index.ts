/**
 * Task management module.
 *
 * Settlements post work to a shared task board; citizens claim tasks through
 * the utility AI. A task can be reserved by exactly one citizen at a time,
 * so two citizens never walk to the same tree. Reservations are released when
 * the citizen leaves the site, gives up or is interrupted by a survival need;
 * the task then returns to the board for anyone (including them) to take.
 *
 * Today: gather tasks (wild food, timber, stone) posted by the planner on
 * explored tiles near storage. Later: hauling, construction, farming.
 */
import { POLICY, TASKS } from '../config/balance';
import type { SimSystem, TickContext } from '../core/types';
import { labourWeight } from '../policies';
import { RESOURCE_FOR_CATEGORY, type GatherCategory } from '../resources';
import type { TilePoint } from '../world/WorldMap';

export interface WorkTask {
  readonly id: number;
  readonly category: GatherCategory;
  readonly settlementId: number;
  /** Resource tile to work. */
  readonly tileIndex: number;
  readonly x: number;
  readonly y: number;
  /** Citizen holding the reservation, or null if open. */
  reservedBy: number | null;
  readonly createdTick: number;
}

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

export function postTask(
  board: TaskBoard,
  params: { category: GatherCategory; settlementId: number; tileIndex: number; x: number; y: number; tick: number },
): WorkTask {
  const task: WorkTask = {
    id: board.nextTaskId++,
    category: params.category,
    settlementId: params.settlementId,
    tileIndex: params.tileIndex,
    x: params.x,
    y: params.y,
    reservedBy: null,
    createdTick: params.tick,
  };
  board.tasks.push(task);
  return task;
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
  board.cooldowns[task.tileIndex] = tick + TASKS.UNREACHABLE_COOLDOWN_TICKS;
  removeTask(board, taskId);
}

/**
 * How many gather tasks of a category the planner keeps posted, given the
 * effective policy weight: 0 when the policy is ignored, MAX_OPEN at an even
 * split, scaled within [PLANNER_MIN_SCALE, PLANNER_MAX_SCALE] × MAX_OPEN.
 * Emphasised work therefore offers more (and closer) choices to citizens.
 */
export function plannedTaskCount(category: GatherCategory, weight: number): number {
  if (weight <= 0.02) return 0;
  const scale = Math.min(POLICY.PLANNER_MAX_SCALE, Math.max(POLICY.PLANNER_MIN_SCALE, weight));
  return Math.max(1, Math.round(TASKS.MAX_OPEN[category] * scale));
}

/**
 * Keeps a handful of open gather tasks per category on the board, choosing
 * the nearest explored resource tiles to each settlement's storage. Removes
 * open tasks whose resource has run out.
 */
export class TaskPlannerSystem implements SimSystem {
  readonly id = 'tasks.planner';

  update({ tick, state }: TickContext): void {
    if (tick % TASKS.PLANNER_INTERVAL_TICKS !== 1 && tick !== 1) return;
    const { world, board } = state;

    // Prune exhausted tasks, and open tasks beyond what policy now calls for
    // (farthest first). Reserved tasks are never pulled from under a worker.
    for (let k = board.tasks.length - 1; k >= 0; k--) {
      const t = board.tasks[k] as WorkTask;
      const stillThere =
        world.resource[t.tileIndex] === RESOURCE_FOR_CATEGORY[t.category] && (world.resourceAmount[t.tileIndex] as number) > 0;
      if (!stillThere && t.reservedBy === null) board.tasks.splice(k, 1);
    }
    for (const category of Object.keys(TASKS.MAX_OPEN) as GatherCategory[]) {
      const limit = plannedTaskCount(category, labourWeight(state.policies, category));
      const open = board.tasks.filter((t) => t.category === category && t.reservedBy === null);
      const reserved = board.tasks.filter((t) => t.category === category).length - open.length;
      let excess = reserved + open.length - limit;
      for (let k = open.length - 1; k >= 0 && excess > 0; k--, excess--) {
        board.tasks.splice(board.tasks.indexOf(open[k] as WorkTask), 1);
      }
    }
    for (const key of Object.keys(board.cooldowns)) {
      const tile = Number(key);
      if ((board.cooldowns[tile] as number) <= tick) delete board.cooldowns[tile];
    }

    for (const settlement of state.settlements) {
      const storage = state.buildings.find((b) => b.id === settlement.storageBuildingId);
      if (!storage?.access) continue;
      for (const category of Object.keys(TASKS.MAX_OPEN) as GatherCategory[]) {
        this.topUp(ctxFor(state, settlement.id, storage.access), category, tick);
      }
    }
  }

  private topUp(ctx: PlannerContext, category: GatherCategory, tick: number): void {
    const { state, settlementId, origin } = ctx;
    const { world, board, explored } = state;
    const existing = board.tasks.filter((t) => t.category === category && t.settlementId === settlementId);
    const wanted = plannedTaskCount(category, labourWeight(state.policies, category)) - existing.length;
    if (wanted <= 0) return;

    const taken = new Set(board.tasks.map((t) => t.tileIndex));
    const resourceType = RESOURCE_FOR_CATEGORY[category];
    const r = TASKS.WORK_RADIUS;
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
      postTask(board, { category, settlementId, tileIndex: c.index, x: c.x, y: c.y, tick });
    }
  }
}

interface PlannerContext {
  state: TickContext['state'];
  settlementId: number;
  origin: TilePoint;
}

function ctxFor(state: TickContext['state'], settlementId: number, origin: TilePoint): PlannerContext {
  return { state, settlementId, origin };
}
