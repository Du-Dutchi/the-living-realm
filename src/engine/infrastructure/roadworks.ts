/**
 * Road works: built roads and bridges.
 *
 * Once a day each settlement looks at the ways within ROADS.REACH of its
 * hall. A tile's case for improvement is its foot traffic plus the trade
 * carried along it (units per day × TRADE_WEIGHT): busy ways and trade routes
 * earn a dirt road, then an improved road, then paving. The Infrastructure
 * policy lowers or raises the bar; each stage needs local stone or timber
 * (kept back above a reserve) and coin from the treasury, paid when the gang
 * sets out. A gang (ROADS.CREW 'roadwork' tasks for the Infrastructure
 * labour) improves a stretch of up to SEGMENT_TILES tiles, tile by tile.
 *
 * Bridges: a river tile that people ford often, or that carries trade,
 * earns a bridge across the narrowest span there (up to BRIDGE_MAX_SPAN
 * tiles of river). A bridged tile costs a quarter as much to cross and is
 * safe from floods and lost cargo.
 */
import { chronicle } from '../chronicle';
import { ROADS, TIME } from '../config/balance';
import type { SimServices, SimSystem, SimulationState, TickContext } from '../core/types';
import { Feature, labourWeight, policyOf } from '../policies';
import { featureUnlocked, maxRoadLevel, modifiers } from '../progress';
import { consumeGoods, type Settlement } from '../settlements';
import { postJob, removeTask } from '../tasks';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import { Activity } from '../citizens/types';
import { PathLevel, PATH_LEVEL_NAMES, canHoldPath, upgradePath } from './index';

export type RoadLevel = 2 | 3 | 4;

export interface RoadProject {
  readonly id: number;
  readonly settlementId: number;
  readonly kind: 'road' | 'bridge';
  /** Level the stretch is raised to (roads). */
  readonly level: RoadLevel | null;
  /** Tiles in working order. */
  readonly tiles: readonly number[];
  /** Tiles finished. */
  done: number;
  /** Labour on the current tile (roads) or on the whole span (bridges). */
  work: number;
  readonly workPerTile: number;
  readonly startedTick: number;
  readonly reason: string;
  /** Ordered by the player (planning/paths.ts): waits for materials, never planned by the realm. */
  readonly byPlayer?: boolean;
  /** Player orders: materials for the whole stretch, taken from store when `paid`. */
  readonly cost?: { readonly wood: number; readonly stone: number };
  paid?: boolean;
}

export interface RoadWorksState {
  readonly projects: RoadProject[];
  nextId: number;
  /** Why a settlement's next project waits (materials, coin), by settlement. */
  readonly waiting: Record<number, string>;
  readonly built: { roadTiles: number; bridges: number };
}

export function createRoadWorksState(): RoadWorksState {
  return { projects: [], nextId: 1, waiting: {}, built: { roadTiles: 0, bridges: 0 } };
}

/** Thresholds scale with the Infrastructure policy (high policy → lower bar). */
function policyScale(state: SimulationState, settlementId: number): number {
  const w = labourWeight(policyOf(state, settlementId), 'infrastructure');
  return w <= 0.05 ? Infinity : 1 / Math.min(2, Math.max(0.4, w));
}

function hallOf(state: SimulationState, s: Settlement): { x: number; y: number } | null {
  const hall = state.buildings.find((b) => b.id === s.storageBuildingId);
  return hall ? { x: hall.x + Math.floor(hall.width / 2), y: hall.y + Math.floor(hall.height / 2) } : null;
}

function tileXY(state: SimulationState, i: number): { x: number; y: number } {
  return { x: i % state.world.width, y: Math.floor(i / state.world.width) };
}

/** Level a tile's traffic and trade argue for (0 = none). */
export function wantedLevel(score: number, scale: number): number {
  if (score >= ROADS.PAVED_AT * scale) return PathLevel.PavedRoad;
  if (score >= ROADS.IMPROVED_AT * scale) return PathLevel.ImprovedRoad;
  if (score >= ROADS.DIRT_AT * scale) return PathLevel.DirtRoad;
  return 0;
}

/** Trade flow per tile, provided by the trade module (units per day). */
export type TradeFlow = ReadonlyMap<number, number>;

function inProjects(state: SimulationState): Set<number> {
  const set = new Set<number>();
  for (const p of state.roadworks.projects) for (const i of p.tiles) set.add(i);
  return set;
}

/** Who looks after a tile: the settlement whose hall is nearest (so a route is shared). */
function nearestSettlement(state: SimulationState, x: number, y: number): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (const s of state.settlements) {
    if (s.status !== 'established') continue;
    const d = Math.max(Math.abs(s.center.x - x), Math.abs(s.center.y - y));
    if (d < bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return best;
}

interface Candidate {
  readonly index: number;
  readonly score: number;
  readonly next: RoadLevel;
}

/** Tiles near the hall that deserve a better road than they have. */
function roadCandidates(state: SimulationState, s: Settlement, flow: TradeFlow, scale: number, busy: ReadonlySet<number>): Map<number, Candidate> {
  const out = new Map<number, Candidate>();
  const hall = hallOf(state, s);
  if (!hall || !Number.isFinite(scale)) return out;
  const { world, roads } = state;
  const r = ROADS.REACH;
  const cap = maxRoadLevel(state);
  for (let y = Math.max(0, hall.y - r); y <= Math.min(world.height - 1, hall.y + r); y++) {
    for (let x = Math.max(0, hall.x - r); x <= Math.min(world.width - 1, hall.x + r); x++) {
      const i = y * world.width + x;
      const level = roads.level[i] as number;
      const trade = flow.get(i) ?? 0;
      if (level < PathLevel.Footpath && trade <= 0) continue;
      if (busy.has(i) || !canHoldPath(state, i)) continue;
      const score = (roads.traffic[i] as number) + trade * ROADS.TRADE_WEIGHT;
      const want = Math.min(wantedLevel(score, scale), cap);
      if (want <= level) continue;
      const next = Math.max(PathLevel.DirtRoad, level + 1) as RoadLevel;
      if (nearestSettlement(state, x, y) !== s.id) continue;
      out.set(i, { index: i, score, next });
    }
  }
  return out;
}

/** A connected stretch (8-neighbours) of candidates needing the same level, best tile first. */
function growSegment(state: SimulationState, seed: Candidate, candidates: ReadonlyMap<number, Candidate>): number[] {
  const w = state.world.width;
  const seen = new Set<number>([seed.index]);
  const order: number[] = [seed.index];
  for (let head = 0; head < order.length && order.length < ROADS.SEGMENT_TILES; head++) {
    const i = order[head] as number;
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const j = (y + dy) * w + (x + dx);
        if (seen.has(j)) continue;
        const c = candidates.get(j);
        if (!c || c.next !== seed.next) continue;
        seen.add(j);
        order.push(j);
        if (order.length >= ROADS.SEGMENT_TILES) break;
      }
      if (order.length >= ROADS.SEGMENT_TILES) break;
    }
  }
  return order;
}

/** The narrowest run of river tiles through `i` (horizontal or vertical), or null if too wide. */
export function bridgeSpan(state: SimulationState, i: number): number[] | null {
  const { world } = state;
  const w = world.width;
  const isRiver = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < world.height && world.terrain[y * w + x] === Terrain.River;
  const landAt = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= w || y >= world.height) return false;
    const info = TERRAIN_INFO[world.terrain[y * w + x] as Terrain];
    return info.walkable && !info.isWater;
  };
  const { x, y } = tileXY(state, i);
  let best: number[] | null = null;
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ] as const) {
    let a = 0;
    while (isRiver(x - (a + 1) * dx, y - (a + 1) * dy) && a < ROADS.BRIDGE_MAX_SPAN) a++;
    let b = 0;
    while (isRiver(x + (b + 1) * dx, y + (b + 1) * dy) && b < ROADS.BRIDGE_MAX_SPAN) b++;
    const span = a + b + 1;
    if (span > ROADS.BRIDGE_MAX_SPAN) continue;
    // Both ends must reach dry land.
    if (!landAt(x - (a + 1) * dx, y - (a + 1) * dy) || !landAt(x + (b + 1) * dx, y + (b + 1) * dy)) continue;
    const tiles: number[] = [];
    for (let k = -a; k <= b; k++) tiles.push((y + k * dy) * w + (x + k * dx));
    if (!best || tiles.length < best.length) best = tiles;
  }
  return best;
}

/** The busiest unbridged ford near the hall worth a bridge, or null. */
function bridgeCandidate(state: SimulationState, s: Settlement, flow: TradeFlow, scale: number, busy: ReadonlySet<number>): { tiles: number[]; score: number } | null {
  const hall = hallOf(state, s);
  if (!hall || !Number.isFinite(scale)) return null;
  const { world, roads } = state;
  const r = Math.round(ROADS.REACH * 1.3);
  let best: { tiles: number[]; score: number } | null = null;
  for (let y = Math.max(0, hall.y - r); y <= Math.min(world.height - 1, hall.y + r); y++) {
    for (let x = Math.max(0, hall.x - r); x <= Math.min(world.width - 1, hall.x + r); x++) {
      const i = y * world.width + x;
      if (world.terrain[i] !== Terrain.River || roads.bridge[i] === 1 || busy.has(i)) continue;
      const trade = flow.get(i) ?? 0;
      const traffic = roads.traffic[i] as number;
      const meaningful = traffic >= ROADS.BRIDGE_TRAFFIC_AT * scale || trade >= ROADS.BRIDGE_TRADE_AT * scale;
      if (!meaningful) continue;
      const score = traffic + trade * ROADS.TRADE_WEIGHT;
      if (best && score <= best.score) continue;
      if (nearestSettlement(state, x, y) !== s.id) continue;
      const span = bridgeSpan(state, i);
      if (!span || span.some((t) => busy.has(t) || roads.bridge[t] === 1)) continue;
      best = { tiles: span, score };
    }
  }
  return best;
}

export function postCrew(state: SimulationState, p: RoadProject, tick: number): void {
  const at = p.tiles[Math.min(p.done, p.tiles.length - 1)] as number;
  const { x, y } = tileXY(state, at);
  for (let k = 0; k < ROADS.CREW; k++) {
    postJob(state.board, { kind: 'roadwork', category: 'infrastructure', settlementId: p.settlementId, tileIndex: at, x, y, buildingId: null, projectId: p.id }, tick);
  }
}

/** Removes a project's open tasks (reserved ones end at the worker's next tick). */
function clearCrew(state: SimulationState, projectId: number): void {
  for (const t of [...state.board.tasks]) if (t.kind === 'roadwork' && t.projectId === projectId && t.reservedBy === null) removeTask(state.board, t.id);
}

/** Spare material above the reserve. */
function spare(s: Settlement, good: 'wood' | 'stone'): number {
  return s.stockpile[good] - ROADS.RESERVE[good];
}

/** What a project still lacks (empty when it can start). */
function lacking(s: Settlement, wood: number, stone: number, gold: number): string[] {
  const out: string[] = [];
  if (wood > 0 && spare(s, 'wood') < wood) out.push(`${wood} timber`);
  if (stone > 0 && spare(s, 'stone') < stone) out.push(`${stone} stone`);
  if (gold > 0 && s.treasury < gold) out.push(`${Math.ceil(gold)} gold`);
  return out;
}

function pay(s: Settlement, wood: number, stone: number, gold: number): void {
  if (wood > 0) consumeGoods(s, 'wood', wood);
  if (stone > 0) consumeGoods(s, 'stone', stone);
  s.treasury = Math.round((s.treasury - gold) * 100) / 100;
  s.book.total.works = Math.round((s.book.total.works + gold) * 100) / 100;
}

/** Plans the next bridge or road stretch for a settlement, if it can afford one. */
export function planRoadWorks(state: SimulationState, s: Settlement, flow: TradeFlow, tick: number): RoadProject | null {
  const rw = state.roadworks;
  const scale = policyScale(state, s.id);
  if (!Number.isFinite(scale)) {
    delete rw.waiting[s.id];
    return null;
  }
  const limit = scale <= 1 / 1.3 ? 2 : 1;
  if (rw.projects.filter((p) => p.settlementId === s.id && !p.byPlayer).length >= limit) return null;
  const busy = inProjects(state);

  // Bridges first: they change the network most.
  const costF = Math.max(0.2, 1 + modifiers(state).roadCost);
  const coin = featureUnlocked(state, Feature.Taxation) ? 1 : 0;
  const bridge = featureUnlocked(state, Feature.Bridges) ? bridgeCandidate(state, s, flow, scale, busy) : null;
  if (bridge) {
    const n = bridge.tiles.length;
    const wood = Math.ceil(ROADS.BRIDGE_WOOD_PER_TILE * n * costF);
    const stone = Math.ceil(ROADS.BRIDGE_STONE_PER_TILE * n * costF);
    const gold = ROADS.BRIDGE_GOLD_PER_TILE * n * costF * coin;
    const missing = lacking(s, wood, stone, gold);
    if (missing.length === 0) {
      pay(s, wood, stone, gold);
      const p: RoadProject = {
        id: rw.nextId++,
        settlementId: s.id,
        kind: 'bridge',
        level: null,
        tiles: bridge.tiles,
        done: 0,
        work: 0,
        workPerTile: ROADS.BRIDGE_WORK_PER_TILE,
        startedTick: tick,
        reason: `A busy ford (${Math.round(bridge.score)} crossings and carts)`,
      };
      rw.projects.push(p);
      postCrew(state, p, tick);
      delete rw.waiting[s.id];
      return p;
    }
    rw.waiting[s.id] = `A bridge waits for ${missing.join(', ')}`;
  }

  // When the player builds, roads are theirs to lay (the build catalog); the realm still bridges busy fords.
  if (!state.planning.autoBuild) {
    if (!bridge) delete rw.waiting[s.id];
    return null;
  }
  const candidates = roadCandidates(state, s, flow, scale, busy);
  if (candidates.size === 0) {
    if (!bridge) delete rw.waiting[s.id];
    return null;
  }
  const ranked = [...candidates.values()].sort((a, b) => b.score - a.score || a.index - b.index);
  for (const seed of ranked.slice(0, 6)) {
    const tiles = growSegment(state, seed, candidates);
    if (tiles.length < 3 && seed.score < ROADS.PAVED_AT) continue; // not worth a gang for a stub
    const level = seed.next;
    const n = tiles.length;
    const wood = Math.ceil(ROADS.WOOD_PER_TILE[level] * n * costF);
    const stone = Math.ceil(ROADS.STONE_PER_TILE[level] * n * costF);
    const gold = ROADS.GOLD_PER_TILE[level] * n * costF * coin;
    const missing = lacking(s, wood, stone, gold);
    if (missing.length > 0) {
      if (!bridge) rw.waiting[s.id] = `A ${PATH_LEVEL_NAMES[level].toLowerCase()} waits for ${missing.join(', ')}`;
      continue;
    }
    pay(s, wood, stone, gold);
    const p: RoadProject = {
      id: rw.nextId++,
      settlementId: s.id,
      kind: 'road',
      level,
      tiles,
      done: 0,
      work: 0,
      workPerTile: ROADS.WORK_PER_TILE[level],
      startedTick: tick,
      reason: (flow.get(seed.index) ?? 0) > 0 ? 'Carries trade' : 'Busy way',
    };
    rw.projects.push(p);
    postCrew(state, p, tick);
    delete rw.waiting[s.id];
    return p;
  }
  return null;
}

/**
 * Labour on a road project (from a worker's shift). Returns false once the
 * project is finished or gone, so the worker stops.
 */
export function contributeRoadWork(state: SimulationState, services: SimServices, projectId: number, amount: number, tick: number): boolean {
  const rw = state.roadworks;
  const p = rw.projects.find((x) => x.id === projectId);
  if (!p) return false;
  p.work += amount;
  if (p.kind === 'bridge') {
    if (p.work < p.workPerTile * p.tiles.length) return true;
    for (const i of p.tiles) {
      state.roads.bridge[i] = 1;
      state.changes.push(i);
    }
    p.done = p.tiles.length;
    rw.built.bridges++;
    state.mapRevision++;
    services.paths.invalidate();
    finishProject(state, p);
    const s = state.settlements.find((x) => x.id === p.settlementId);
    const at = tileXY(state, p.tiles[0] as number);
    chronicle(state, tick, {
      category: 'building',
      severity: 'positive',
      title: `${s?.name ?? 'A settlement'} bridges the river`,
      detail: `A ${p.tiles.length}-span timber and stone bridge now carries people and carts dry-shod over the ford.`,
      location: at,
    });
    return false;
  }
  while (p.work >= p.workPerTile && p.done < p.tiles.length) {
    p.work -= p.workPerTile;
    const i = p.tiles[p.done] as number;
    if (p.level !== null && upgradePath(state.roads, i, p.level)) {
      state.changes.push(i);
      rw.built.roadTiles++;
      state.mapRevision++;
    }
    p.done++;
    if (p.done < p.tiles.length) {
      clearCrew(state, p.id);
      postCrew(state, p, tick);
    }
  }
  if (p.done >= p.tiles.length) {
    finishProject(state, p);
    return false;
  }
  return true;
}

export function finishProject(state: SimulationState, p: RoadProject): void {
  const ended = new Set<number>();
  for (const t of [...state.board.tasks]) {
    if (t.kind !== 'roadwork' || t.projectId !== p.id) continue;
    ended.add(t.id);
    removeTask(state.board, t.id);
  }
  // The rest of the crew stops at once (instead of walking on to a finished road).
  for (const c of state.citizens) {
    if (c.action.taskId === null || !ended.has(c.action.taskId)) continue;
    c.action.taskId = null;
    c.action.phase = 'done';
    c.path = null;
    c.activity = Activity.Idle;
  }
  const k = state.roadworks.projects.indexOf(p);
  if (k >= 0) state.roadworks.projects.splice(k, 1);
}

export function roadProject(state: SimulationState, id: number): RoadProject | undefined {
  return state.roadworks.projects.find((p) => p.id === id);
}

/** Plans road works once a day; drops projects of settlements that are gone. */
export class RoadWorksSystem implements SimSystem {
  readonly id = 'infrastructure.roadworks';

  /** `flow` reads the trade carried over each tile (from the trade module). */
  constructor(private readonly flow: (state: SimulationState) => TradeFlow) {}

  update({ state, tick }: TickContext): void {
    if (tick % (TIME.TICKS_PER_DAY * ROADS.PLAN_INTERVAL_DAYS) !== ROADS.TICK_OFFSET) return;
    const rw = state.roadworks;
    for (const p of [...rw.projects]) {
      const s = state.settlements.find((x) => x.id === p.settlementId);
      if (!s || s.status !== 'established') finishProject(state, p);
    }
    const flow = this.flow(state);
    for (const s of state.settlements) {
      if (s.status !== 'established') continue;
      planRoadWorks(state, s, flow, tick);
    }
  }
}

/** Road tasks for the planner's report. */
export interface RoadWorksView {
  readonly projects: Array<{ id: number; kind: 'road' | 'bridge'; label: string; progress: number; tiles: number; reason: string; at: { x: number; y: number } }>;
  readonly waiting: string | null;
}

export function describeRoadWorks(state: SimulationState, settlementId: number): RoadWorksView {
  const rw = state.roadworks;
  return {
    projects: rw.projects
      .filter((p) => p.settlementId === settlementId)
      .map((p) => ({
        id: p.id,
        kind: p.kind,
        label: p.kind === 'bridge' ? `Bridge (${p.tiles.length} span${p.tiles.length === 1 ? '' : 's'})` : `${PATH_LEVEL_NAMES[p.level ?? 2]} (${p.tiles.length} tiles)`,
        progress:
          p.kind === 'bridge'
            ? Math.min(1, p.work / (p.workPerTile * p.tiles.length))
            : Math.min(1, (p.done + p.work / p.workPerTile) / p.tiles.length),
        tiles: p.tiles.length,
        reason: p.reason,
        at: tileXY(state, p.tiles[Math.min(p.done, p.tiles.length - 1)] as number),
      })),
    waiting: rw.waiting[settlementId] ?? null,
  };
}

