/**
 * The player's path orders: dirt, wooden and stone paths from the build
 * catalog.
 *
 * A path can go on any explored land tile that has no building on it:
 * grass, sand, forest, hills. Water and mountains are refused. Each grade
 * makes walking cheaper (FOOTPATHS.COST_FACTOR: dirt path 0.65, wooden path
 * 0.55, stone path 0.45 of the ground's cost), so citizens and carts route
 * along them.
 *
 * A dirt path costs only labour. A wooden path costs PATHS.WOOD_PER_TILE
 * timber per tile, a stone path PATHS.STONE_PER_TILE stone; ordering a grade
 * more than one step above a tile's current one pays for every step between
 * (bare ground → stone path costs wood and stone). The materials are taken
 * from the settlement's stores when the order can be paid in full (stock
 * already promised to building sites doesn't count), then a road gang lays
 * the stretch tile by tile. An order waits, without expiring, until then.
 * A better grade may be ordered over a path still being laid; the tile ends
 * at the better grade.
 *
 * Orders are road projects (roadworks.ts) marked `byPlayer`, so they share
 * the road gangs, the roadwork tasks and the map layer with the realm's own
 * road works.
 */
import { FOOTPATHS, PATHS } from '../config/balance';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { availableGood } from '../economy';
import { PATH_LEVEL_NAMES, PathLevel, finishProject, postCrew, type RoadLevel, type RoadProject } from '../infrastructure';
import { consumeGoods, returnGoods } from '../settlements';
import { TERRAIN_INFO, type Terrain } from '../world/terrain';
import type { TilePoint } from '../world/WorldMap';
import type { CommandResult } from './placement';

/** The grades the player can order. */
export type PathGrade = RoadLevel;

export interface PathKind {
  readonly level: PathGrade;
  readonly name: string;
  readonly description: string;
  /** Materials per tile when laid on bare ground. */
  readonly cost: { readonly wood: number; readonly stone: number };
  /** Walking cost on it, as a share of the bare ground's (lower is quicker). */
  readonly costFactor: number;
}

export function pathKinds(): PathKind[] {
  const cost = (level: PathGrade): { wood: number; stone: number } => pathTileCost(PathLevel.None, level);
  const factor = (level: PathGrade): number => FOOTPATHS.COST_FACTOR[level];
  const quicker = (level: PathGrade): string => `${Math.round((1 / factor(level) - 1) * 100)} % quicker than open ground`;
  return [
    { level: 2, name: PATH_LEVEL_NAMES[2], description: `Beaten earth. Free: the gang only needs time. ${quicker(2)}.`, cost: cost(2), costFactor: factor(2) },
    { level: 3, name: PATH_LEVEL_NAMES[3], description: `Planked over a dirt path. ${quicker(3)}.`, cost: cost(3), costFactor: factor(3) },
    { level: 4, name: PATH_LEVEL_NAMES[4], description: `Laid stone over a wooden path. ${quicker(4)}.`, cost: cost(4), costFactor: factor(4) },
  ];
}

/** Materials to raise one tile from `from` to `to` (every step between is paid). */
export function pathTileCost(from: number, to: PathGrade): { wood: number; stone: number } {
  return {
    wood: from < PathLevel.ImprovedRoad && to >= PathLevel.ImprovedRoad ? PATHS.WOOD_PER_TILE : 0,
    stone: from < PathLevel.PavedRoad && to >= PathLevel.PavedRoad ? PATHS.STONE_PER_TILE : 0,
  };
}

/** Tiles a gang has yet to lay, with the best grade ordered for each (bridges count as top grade). */
function busyTiles(state: SimulationState): Map<number, number> {
  const map = new Map<number, number>();
  for (const p of state.roadworks.projects) {
    const level = p.level ?? PathLevel.PavedRoad;
    for (let k = p.done; k < p.tiles.length; k++) {
      const i = p.tiles[k] as number;
      map.set(i, Math.max(map.get(i) ?? 0, level));
    }
  }
  return map;
}

/** Why a path of `level` can't go on a tile, or null if it can. */
export function checkPathTile(state: SimulationState, x: number, y: number, level: PathGrade, busy: ReadonlyMap<number, number> = busyTiles(state)): string | null {
  const { world } = state;
  if (x < 0 || y < 0 || x >= world.width || y >= world.height) return 'Off the map.';
  const i = y * world.width + x;
  if (state.explored[i] !== 1) return "That land hasn't been explored.";
  const info = TERRAIN_INFO[world.terrain[i] as Terrain];
  if (info.isWater) return 'Paths can’t be laid on water.';
  if (!info.walkable) return `Can't lay a path on ${info.name.toLowerCase()}.`;
  if (state.occupancy[i] !== 0) return 'A building stands there.';
  if ((state.roads.level[i] as number) >= level) return `Already a ${PATH_LEVEL_NAMES[state.roads.level[i] as PathLevel].toLowerCase()}.`;
  if ((busy.get(i) ?? 0) >= level) return 'Already ordered there.';
  return null;
}

/** Per-tile checks for a stroke (for the map preview). */
export function checkPathStroke(state: SimulationState, tiles: readonly TilePoint[], level: PathGrade): Array<string | null> {
  const busy = busyTiles(state);
  const seen = new Set<number>();
  return tiles.map((t) => {
    const reason = checkPathTile(state, t.x, t.y, level, busy);
    const i = t.y * state.world.width + t.x;
    if (reason === null && seen.has(i)) return null;
    seen.add(i);
    return reason;
  });
}

/** The established settlement whose hall is nearest (it supplies the gang and the materials). */
function nearestSettlementId(state: SimulationState, at: TilePoint): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (const s of state.settlements) {
    if (s.status !== 'established') continue;
    const d = Math.max(Math.abs(s.center.x - at.x), Math.abs(s.center.y - at.y));
    if (d < bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return best;
}

/** The unpaid materials an order still waits for, as text, or null when it can be paid. */
function missingFor(state: SimulationState, p: RoadProject): string | null {
  const cost = p.cost;
  if (!cost || p.paid) return null;
  const parts: string[] = [];
  const wood = availableGood(state, p.settlementId, 'wood');
  const stone = availableGood(state, p.settlementId, 'stone');
  if (wood < cost.wood) parts.push(`${Math.ceil(cost.wood - wood)} wood`);
  if (stone < cost.stone) parts.push(`${Math.ceil(cost.stone - stone)} stone`);
  return parts.length > 0 ? parts.join(' and ') : null;
}

/** Pays for an order and sends out its gang, if the stores allow. */
function tryStart(state: SimulationState, p: RoadProject, tick: number): boolean {
  if (p.paid) return true;
  if (missingFor(state, p) !== null) return false;
  const s = state.settlements.find((x) => x.id === p.settlementId);
  if (!s) return false;
  const cost = p.cost ?? { wood: 0, stone: 0 };
  if (cost.wood > 0) consumeGoods(s, 'wood', cost.wood);
  if (cost.stone > 0) consumeGoods(s, 'stone', cost.stone);
  p.paid = true;
  postCrew(state, p, tick);
  return true;
}

/**
 * Orders a path along `tiles` (in walking order). Tiles that can't take it
 * are skipped; the rest are laid in stretches of PATHS.STRETCH_TILES, each
 * with its own gang.
 */
export function orderPath(state: SimulationState, tiles: readonly TilePoint[], level: PathGrade, tick: number): CommandResult & { readonly ids: readonly number[]; readonly tiles: number } {
  const busy = busyTiles(state);
  const seen = new Set<number>();
  const good: number[] = [];
  let firstReason: string | null = null;
  for (const t of tiles) {
    const reason = checkPathTile(state, t.x, t.y, level, busy);
    const i = t.y * state.world.width + t.x;
    if (reason !== null) {
      firstReason ??= reason;
      continue;
    }
    if (seen.has(i)) continue;
    seen.add(i);
    good.push(i);
  }
  const name = PATH_LEVEL_NAMES[level].toLowerCase();
  if (good.length === 0) return { ok: false, message: firstReason ?? 'No tiles to lay.', ids: [], tiles: 0 };
  const first = good[0] as number;
  const sid = nearestSettlementId(state, { x: first % state.world.width, y: Math.floor(first / state.world.width) });
  if (sid === null) return { ok: false, message: 'No settlement to send a gang.', ids: [], tiles: 0 };

  const rw = state.roadworks;
  const ids: number[] = [];
  let waiting = false;
  // Even stretches (13 tiles → 7 + 6, not 12 + 1).
  const count = Math.ceil(good.length / PATHS.STRETCH_TILES);
  for (let n = 0; n < count; n++) {
    const stretch = good.slice(Math.round((n * good.length) / count), Math.round(((n + 1) * good.length) / count));
    const cost = { wood: 0, stone: 0 };
    for (const i of stretch) {
      const c = pathTileCost(state.roads.level[i] as number, level);
      cost.wood += c.wood;
      cost.stone += c.stone;
    }
    const p: RoadProject = {
      id: rw.nextId++,
      settlementId: sid,
      kind: 'road',
      level,
      tiles: stretch,
      done: 0,
      work: 0,
      workPerTile: PATHS.WORK_PER_TILE[level],
      startedTick: tick,
      reason: 'Ordered',
      byPlayer: true,
      cost,
      paid: false,
    };
    rw.projects.push(p);
    ids.push(p.id);
    if (!tryStart(state, p, tick)) waiting = true;
  }
  const skipped = tiles.length - good.length;
  const what = `${good.length} tile${good.length === 1 ? '' : 's'} of ${name}`;
  const message = waiting ? `${what} ordered: waits for materials.` : `${what} ordered.`;
  return { ok: true, message: skipped > 0 && firstReason ? `${message} Skipped ${skipped}: ${firstReason}` : message, id: ids[0] as number, ids, tiles: good.length };
}

/** Cancels a path order; materials paid for tiles not yet laid go back into store. */
export function cancelPathOrder(state: SimulationState, id: number): CommandResult {
  const p = state.roadworks.projects.find((x) => x.id === id);
  if (!p || !p.byPlayer) return { ok: false, message: 'No such path order.' };
  const s = state.settlements.find((x) => x.id === p.settlementId);
  let refund = '';
  if (p.paid && p.cost && s) {
    const share = (p.tiles.length - p.done) / p.tiles.length;
    const wood = Math.floor(p.cost.wood * share);
    const stone = Math.floor(p.cost.stone * share);
    if (wood > 0) returnGoods(s, 'wood', wood);
    if (stone > 0) returnGoods(s, 'stone', stone);
    const parts = [wood > 0 ? `${wood} wood` : '', stone > 0 ? `${stone} stone` : ''].filter(Boolean);
    if (parts.length > 0) refund = ` ${parts.join(' and ')} returned to store.`;
  }
  finishProject(state, p);
  return { ok: true, message: `Path order cancelled (${p.done} of ${p.tiles.length} tiles laid).${refund}` };
}

/** One path order as the build panel lists it. */
export interface PathOrderView {
  readonly id: number;
  readonly level: PathGrade;
  readonly name: string;
  readonly tiles: number;
  readonly done: number;
  /** 0–1. */
  readonly progress: number;
  /** What it waits for, or null once the gang is at work. */
  readonly waiting: string | null;
  readonly at: TilePoint;
}

export function pathOrdersView(state: SimulationState, settlementId: number): PathOrderView[] {
  const w = state.world.width;
  return state.roadworks.projects
    .filter((p) => p.byPlayer && p.settlementId === settlementId)
    .map((p) => {
      const at = p.tiles[Math.min(p.done, p.tiles.length - 1)] as number;
      const missing = missingFor(state, p);
      return {
        id: p.id,
        level: (p.level ?? 2) as PathGrade,
        name: PATH_LEVEL_NAMES[(p.level ?? 2) as PathGrade],
        tiles: p.tiles.length,
        done: p.done,
        progress: Math.min(1, (p.done + p.work / p.workPerTile) / p.tiles.length),
        waiting: p.paid ? null : `Waits for ${missing ?? 'its turn'}`,
        at: { x: at % w, y: Math.floor(at / w) },
      };
    });
}

/** Starts waiting path orders once their materials are in store (oldest first). */
export class PathOrderSystem implements SimSystem {
  readonly id = 'planning.paths';

  update({ state, tick }: TickContext): void {
    if (tick % PATHS.CHECK_INTERVAL_TICKS !== 0) return;
    for (const p of [...state.roadworks.projects]) {
      if (!p.byPlayer || p.paid) continue;
      tryStart(state, p, tick);
    }
  }
}
