import { BUILDING_DEFS, BuildingStage, BuildingType, accessCandidates, buildingCentre, isOpenGate, isOperational, type Building } from '../buildings';
import { chronicle } from '../chronicle';
import { abandonAction, isActive } from '../citizens/actions';
import { idleAction } from '../citizens/generate';
import { Activity, type Citizen } from '../citizens/types';
import { removeBuilding } from '../construction';
import { TIME } from '../config/balance';
import type { DifficultyId } from '../config/hazards';
import { CORRUPTION as RULES, RAID_WEAPONS, TOWER, VINE_GROWTH_TIME_SCALE } from '../config/redOnes';
import { tickToCalendar } from '../core/calendar';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { createRng } from '../core/rng';
import { reachableFrom } from '../planning/sites';
import { removeCitizen } from '../population';
import { ResourceType } from '../resources';
import { removeTask } from '../tasks';
import { stageOf } from '../wellbeing/metrics';
import { killAnimal } from '../wildlife';
import { NEIGHBOURS_4 } from '../world/grid';
import { clearTile, harvestTile } from '../world/mutate';
import type { TilePoint } from '../world/WorldMap';
import { leaveRemains, type RemainsPile } from './salvage';

const seconds = (n: number) => n * TIME.TICKS_PER_SECOND;
const days = (n: number) => n * TIME.TICKS_PER_DAY;
const SIGHT = RULES.DEFENCE_SIGHT;
const CALM_TICKS = seconds(RULES.DEFENCE_CALM_SECONDS);
const weaponFor = (age: number) => RAID_WEAPONS[Math.min(age, RAID_WEAPONS.length) - 1] ?? RAID_WEAPONS[0];

interface Route {
  target: number;
  path: readonly number[];
  cursor: number;
  retryAt: number;
}

interface Fighter {
  partyId: number | null;
  allyId: number | null;
  calmUntil: number;
  nextAttack: number;
  attack?: { target: TilePoint; tick: number; releaseAt: number; impactAt: number; style: (typeof RAID_WEAPONS)[number]['style']; flaming: boolean };
  windup?: string;
  route: Route | null;
}

export interface RedOne extends TilePoint {
  readonly id: number;
  x: number;
  y: number;
  health: number;
  nextAttack: number;
  attack?: { target: TilePoint; tick: number };
  route: Route | null;
}

export type RaidOrder = { kind: 'move' | 'vine' | 'scar' | 'red'; target: number };

export type VineStage = 'light' | 'medium' | 'thick';
export interface Vine {
  stage: VineStage;
  stageAt: number;
  health: number;
  /** When this tile was first reached. Older saves may not record it. */
  grownAt?: number;
}

interface RaidParty {
  readonly id: number;
  readonly settlementId: number;
  readonly members: number[];
  order: RaidOrder | null;
}

interface Scar {
  readonly tile: number;
  health: number;
  seen: boolean;
  spawnAt: number;
  waveAt: number;
}

export interface RedOnesState {
  rng: number;
  openAt: number;
  vineGrowthTimeScale: number;
  scar: Scar | null;
  readonly vines: Map<number, Vine>;
  /** Tile removal deadlines, earliest first. These tiles can no longer spread or attack. */
  retracting: Map<number, number>;
  readonly reds: RedOne[];
  readonly remains: Map<number, RemainsPile>;
  readonly salvaged: Map<number, number>;
  readonly fighters: Map<number, Fighter>;
  readonly parties: RaidParty[];
  readonly citizenHits: Map<number, number>;
  readonly buildingHits: Map<number, number>;
  readonly towerShots: Map<number, TowerShot>;
}

interface TowerShot {
  readonly targetId: number;
  readonly target: TilePoint;
  readonly releaseAt: number;
  readonly impactAt: number;
}

export function createRedOnes(seed: number, difficulty: DifficultyId, tick = 0): RedOnesState {
  const rng = createRng(seed ^ 0x02e75ca3);
  const openAt = tick + days(RULES.FIRST_SCAR_DAY[difficulty] + rng.int(0, RULES.FIRST_SCAR_JITTER_DAYS + 1));
  return {
    rng: rng.getState(), openAt, vineGrowthTimeScale: VINE_GROWTH_TIME_SCALE, scar: null, vines: new Map(), retracting: new Map(), reds: [], remains: new Map(), salvaged: new Map(),
    fighters: new Map(), parties: [], citizenHits: new Map(), buildingHits: new Map(), towerShots: new Map(),
  };
}

/** Upgrade saved corruption while preserving existing growth and visible remains. */
export function restoreCorruption(threat: RedOnesState, tick: number, width: number): void {
  const old = threat as unknown as { vines: Map<number, Vine | { thick: boolean; thickAt: number; health: number }>;
    remains: Map<number, RemainsPile | number>; salvaged?: Map<number, number>; towerShots?: Map<number, TowerShot> };
  old.salvaged ??= new Map();
  old.towerShots ??= new Map();
  const hadRetraction = threat.retracting !== undefined;
  threat.retracting ??= new Map();
  const scale = VINE_GROWTH_TIME_SCALE / (threat.vineGrowthTimeScale ?? 1);
  const rescale = (deadline: number) => Number.isFinite(deadline) && deadline > tick
    ? tick + Math.ceil((deadline - tick) * scale) : deadline;
  if (scale !== 1 && threat.scar) threat.scar.waveAt = rescale(threat.scar.waveAt);
  for (const [index, vine] of old.vines) {
    if ('stage' in vine) {
      if (scale !== 1) vine.stageAt = rescale(vine.stageAt);
      continue;
    }
    old.vines.set(index, { stage: vine.thick ? 'thick' : 'light',
      stageAt: vine.thick ? Infinity : Math.max(tick + days(RULES.LIGHT_DAYS), rescale(vine.thickAt)), health: vine.health });
  }
  threat.vineGrowthTimeScale = VINE_GROWTH_TIME_SCALE;
  // Earlier saves kept orphaned vines after sealing. Use the oldest remaining tile as their origin.
  const firstVine = threat.vines.keys().next().value;
  if (!hadRetraction && !threat.scar && firstVine !== undefined) scheduleRetraction(threat, firstVine, tick, width);
  for (const [index, pile] of old.remains) {
    if (typeof pile === 'number') old.remains.set(index, { since: pile, units: 0, claimedBy: null });
  }
  for (const fighter of threat.fighters.values()) {
    if (fighter.attack && !Number.isFinite(fighter.attack.impactAt)) delete fighter.attack;
  }
}

const newVine = (tick: number): Vine => ({ stage: 'light', stageAt: tick + days(RULES.LIGHT_DAYS), health: RULES.THIN_HEALTH, grownAt: tick });

/** Replay the spread in reverse. Older growth without timestamps recedes from the outside in. */
function scheduleRetraction(threat: RedOnesState, origin: number, tick: number, width: number): void {
  const wave = seconds(RULES.WAVE_SECONDS);
  const active = [...threat.vines].filter(([i]) => !threat.retracting.has(i));
  if (active.length === 1 && active[0]?.[0] === origin) {
    threat.vines.delete(origin);
    return;
  }
  const distanceFromOrigin = (i: number) => Math.abs(i % width - origin % width) + Math.abs(Math.floor(i / width) - Math.floor(origin / width));
  let farthestUnknown = 0;
  let firstRecorded = tick;
  for (const [i, vine] of active) {
    if (vine.grownAt === undefined) farthestUnknown = Math.max(farthestUnknown, distanceFromOrigin(i));
    else firstRecorded = Math.min(firstRecorded, vine.grownAt);
  }
  let latest = -Infinity;
  const growth = active.map(([i, vine]) => {
    const born = vine.grownAt ?? firstRecorded - (farthestUnknown - distanceFromOrigin(i) + 1) * wave;
    latest = Math.max(latest, born);
    return { i, born };
  });
  for (const { i, born } of growth) {
    threat.retracting.set(i, tick + Math.ceil((wave + latest - born) / RULES.RETRACTION_SPEED));
  }
  threat.retracting = new Map([...threat.retracting].sort((a, b) => a[1] - b[1]));
}

function retractVines(threat: RedOnesState, tick: number): void {
  for (const [i, deadline] of threat.retracting) {
    if (tick < deadline) break;
    threat.vines.delete(i);
    threat.retracting.delete(i);
  }
}

function distance(a: TilePoint, b: TilePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function tile(state: SimulationState, p: TilePoint): number {
  return Math.floor(p.y) * state.world.width + Math.floor(p.x);
}

function centre(state: SimulationState, i: number): TilePoint {
  const { width } = state.world;
  return { x: i % width + 0.5, y: Math.floor(i / width) + 0.5 };
}

function openTile(state: SimulationState, i: number, allowGate = false): boolean {
  const id = state.occupancy[i] ?? 0;
  return Number.isFinite(state.world.moveCost[i]) && (id === 0 || (allowGate && isOpenGate(state.buildings, id)));
}

function nearest<T extends TilePoint>(from: TilePoint, choices: Iterable<T>, limit = Infinity): T | undefined {
  let best: T | undefined;
  for (const choice of choices) {
    const d = distance(from, choice);
    if (d >= limit) continue;
    best = choice;
    limit = d;
  }
  return best;
}

/** Stay on the same route between recalculations, even when the target is moving. */
function travel(ctx: TickContext, mover: { x: number; y: number }, holder: { route: Route | null }, target: number, speed: number, red?: RedOne): void {
  const { state, tick } = ctx;
  let route = holder.route;
  if (!route || (route.target !== target && tick >= route.retryAt)) {
    if (!openTile(state, target, true)) {
      holder.route = null;
      return;
    }
    const result = ctx.services.paths.request(tile(state, mover), target);
    if (result.status === 'deferred') return;
    route = holder.route = { target, path: result.status === 'found' ? result.path : [], cursor: 0, retryAt: tick + seconds(RULES.REPATH_SECONDS) };
  }
  const next = route.path[route.cursor];
  if (next !== undefined && !openTile(state, next, true)) {
    holder.route = null;
    return;
  }
  if (next === undefined && tile(state, mover) !== route.target) {
    if (tick >= route.retryAt) holder.route = null;
    return;
  }
  const point = centre(state, next ?? route.target);
  const length = distance(mover, point);
  if (red && isOpenGate(state.buildings, state.occupancy[next ?? route.target] ?? 0) && length <= RULES.RED_REACH) {
    const gate = state.buildings.find((b) => b.id === state.occupancy[next ?? route.target]);
    if (gate && tick >= red.nextAttack) attackBuilding(ctx, red, gate, point);
    return;
  }
  const cost = state.world.moveCost[next ?? route.target] ?? 1;
  const step = Math.min(length, speed * ctx.dtSeconds / Math.max(1, cost));
  if (length > 0) {
    mover.x += (point.x - mover.x) * step / length;
    mover.y += (point.y - mover.y) * step / length;
  }
  if (next !== undefined && step >= length) route.cursor++;
}

function startFighting(ctx: TickContext, citizen: Citizen, partyId: number | null, allyId: number | null): Fighter {
  abandonAction(citizen, ctx.state);
  citizen.action = idleAction(ctx.tick);
  citizen.activity = Activity.Defending;
  const fighter = { partyId, allyId, calmUntil: ctx.tick + CALM_TICKS, nextAttack: ctx.tick, route: null };
  ctx.state.redOnes.fighters.set(citizen.id, fighter);
  return fighter;
}

function resumeWork(state: SimulationState, id: number): void {
  state.redOnes.fighters.delete(id);
  const c = state.citizens.find((person) => person.id === id);
  if (!c) return;
  if (!isActive(c.action)) c.activity = Activity.Idle;
  c.nextReassessTick = 0;
}

function canFight(c: Citizen): boolean {
  return stageOf(c) !== 'child' && !c.journey && c.shipmentId === null && !c.expedition;
}

export function getRaid(state: SimulationState, settlementId: number) {
  const party = state.redOnes.parties.find((p) => p.settlementId === settlementId);
  const settlement = state.settlements.find((s) => s.id === settlementId && s.status === 'established');
  const residents = state.citizens.filter((c) => c.settlementId === settlementId);
  const candidates = residents.filter((c) => canFight(c) && !state.redOnes.fighters.has(c.id));
  const size = Math.floor(residents.length * RULES.RAID_SHARE);
  const weapon = weaponFor(state.progress.age);
  return { party, size, candidates, weapon, settlement };
}

export function raiseRaid(ctx: TickContext, settlementId: number): number | null {
  const { state } = ctx;
  const { party, size, candidates, settlement } = getRaid(state, settlementId);
  if (!settlement || party || size === 0 || candidates.length < size) return null;
  const rally = state.buildings.find((b) => b.id === settlement.storageBuildingId)?.access;
  if (!rally) return null;
  candidates.sort((a, b) => distance(a, rally) - distance(b, rally));
  const id = state.nextEntityId++;
  const members = candidates.slice(0, size);
  for (const member of members) startFighting(ctx, member, id, null);
  state.redOnes.parties.push({ id, settlementId, members: members.map((c) => c.id), order: { kind: 'move', target: tile(state, rally) } });
  return id;
}

export function disbandRaid(state: SimulationState, id: number): void {
  const parties = state.redOnes.parties;
  const i = parties.findIndex((party) => party.id === id);
  const party = parties[i];
  if (!party) return;
  for (const member of party.members) resumeWork(state, member);
  parties.splice(i, 1);
}

export function orderRaids(ctx: TickContext, ids: readonly number[], position: TilePoint): void {
  const { state, services } = ctx;
  const { x, y } = position;
  const { width, height } = state.world;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= width || y >= height) return;
  const i = tile(state, position);
  const { scar, reds, vines, parties, fighters } = state.redOnes;
  const visible = services.visibility.isVisible(i);
  const red = visible ? reds.find((r) => tile(state, r) === i) : undefined;
  const order: RaidOrder = red ? { kind: 'red', target: red.id }
    : visible && scar?.tile === i ? { kind: 'scar', target: i }
    : visible && vines.has(i) ? { kind: 'vine', target: i }
    : { kind: 'move', target: i };
  if (order.kind === 'move' && !openTile(state, i, true)) return;
  for (const party of parties) {
    if (!ids.includes(party.id)) continue;
    party.order = order;
    for (const id of party.members) {
      const fighter = fighters.get(id);
      if (fighter) {
        fighter.route = null;
        delete fighter.windup;
        delete fighter.attack;
      }
    }
  }
}

/** Open a Scar at a site already validated by the caller. */
export function placeScar(state: SimulationState, tileIndex: number, tick: number): void {
  const threat = state.redOnes;
  threat.scar = {
    tile: tileIndex, health: RULES.SCAR_HEALTH, seen: false,
    spawnAt: tick + days(RULES.FIRST_SPAWN_DAYS), waveAt: tick + seconds(RULES.WAVE_SECONDS),
  };
  threat.vines.set(tileIndex, newVine(tick));
  chronicle(state, tick, {
    category: 'hazard', severity: 'warning', title: 'A Scar has opened',
    detail: 'A tremor rolled through the realm. Look for red vines spreading in the wilds.',
  });
}

function openScar(ctx: TickContext): void {
  const { state, tick } = ctx;
  const { redOnes: threat } = state;
  const rng = createRng(threat.rng);
  const halls = state.buildings.filter((b) => b.access && state.settlements.some((s) => s.storageBuildingId === b.id));
  const hall = halls.length > 0 ? rng.pick(halls) : undefined;
  threat.openAt = tick + days(RULES.SEARCH_RETRY_DAYS);
  if (!hall?.access) return;
  const defences = new Set(state.buildings.filter((b) => BUILDING_DEFS[b.type].defenceHealth !== undefined).map((b) => b.id));
  const accessible = reachableFrom(state, hall.access, RULES.FIND_RADIUS, (id) => defences.has(id));
  const available: number[] = [];
  for (let i = 0; i < accessible.length; i++) if (accessible[i] && state.occupancy[i] === 0 && !threat.vines.has(i)) available.push(i);
  const anchors = [...state.settlements.map((s) => s.center), ...state.citizens];
  const sites: { tile: number; weight: number }[] = [];
  let sum = 0;
  for (let sample = 0; sample < RULES.CANDIDATE_SAMPLES && available.length; sample++) {
    const i = rng.pick(available);
    const point = centre(state, i);
    const near = nearest(point, anchors);
    const d = near ? distance(near, point) : 0;
    if (d < RULES.MIN_DISTANCE || d > RULES.MAX_DISTANCE) continue;
    const weight = d * d;
    sum += weight;
    sites.push({ tile: i, weight });
  }
  let roll = rng.range(0, sum);
  threat.rng = rng.getState();
  const chosen = sites.find((site) => (roll -= site.weight) < 0);
  if (chosen) placeScar(state, chosen.tile, tick);
}

function growVines(ctx: TickContext, scar: Scar): void {
  const { state, tick } = ctx;
  const { world, redOnes: threat } = state;
  const { vines } = threat;
  const rng = createRng(threat.rng);
  const next: number[] = [];
  // Only growth still connected to the portal can spread.
  const frontier = [scar.tile];
  const reached = new Set(frontier);
  for (let head = 0; head < frontier.length; head++) {
    const i = frontier[head]!;
    const x = i % world.width;
    const y = Math.floor(i / world.width);
    const vine = vines.get(i);
    if (vine && tick >= vine.stageAt) {
      if (vine.stage === 'light') {
        vine.stage = 'medium';
        vine.stageAt += days(RULES.MEDIUM_DAYS);
        vine.health += RULES.MEDIUM_HEALTH - RULES.THIN_HEALTH;
      } else if (vine.stage === 'medium') {
        vine.stage = 'thick';
        vine.stageAt = Infinity;
        vine.health += RULES.THICK_HEALTH - RULES.MEDIUM_HEALTH;
        if (world.resource[i] === ResourceType.Timber) harvestTile(state, i, world.resourceAmount[i] ?? 0);
        if (world.resource[i] === ResourceType.WildFood) clearTile(state, i);
      }
    }
    for (const [dx, dy] of NEIGHBOURS_4) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= world.width || ny < 0 || ny >= world.height) continue;
      const j = ny * world.width + nx;
      if (reached.has(j) || threat.retracting.has(j) || !Number.isFinite(world.moveCost[j])) continue;
      if (vines.has(j)) {
        reached.add(j);
        frontier.push(j);
      }
      else if (vine && vine.stage !== 'light') {
        reached.add(j);
        if (rng.next() < RULES.GROWTH_CHANCE) next.push(j);
      }
    }
  }
  for (const i of next) vines.set(i, newVine(tick));
  threat.rng = rng.getState();
  scar.waveAt = tick + seconds(RULES.WAVE_SECONDS);
}

function updateScar(ctx: TickContext): void {
  const { state, tick } = ctx;
  const threat = state.redOnes;
  if (!threat.scar && tick >= threat.openAt && state.hazards.difficulty !== 'peaceful') openScar(ctx);
  const scar = threat.scar;
  if (!scar) return;
  if (!scar.seen && ctx.services.visibility.isVisible(scar.tile)) {
    scar.seen = true;
    const p = centre(state, scar.tile);
    chronicle(state, tick, {
      category: 'hazard', severity: 'critical', title: 'The Scar has been sighted',
      detail: 'Red Ones emerge from the portal. A Raid Party can destroy it and stop the spread.',
      location: { x: Math.floor(p.x), y: Math.floor(p.y) },
    });
  }
  if (tick >= scar.waveAt) growVines(ctx, scar);
  if (tick < scar.spawnAt) return;
  scar.spawnAt = tick + days(RULES.SPAWN_DAYS[state.hazards.difficulty]);
  if (threat.reds.length < RULES.MAX_RED_ONES) {
    threat.reds.push({ id: state.nextEntityId++, ...centre(state, scar.tile), health: RULES.RED_HEALTH, nextAttack: tick, route: null });
  }
}

function destroyBuilding(ctx: TickContext, building: Building): void {
  const { state, tick } = ctx;
  for (let y = building.y; y < building.y + building.height; y++) {
    for (let x = building.x; x < building.x + building.width; x++) {
      const i = tile(state, { x, y });
      if (state.occupancy[i] !== building.id) continue;
      state.changes.push(i);
    }
  }
  for (const task of state.board.tasks.filter((t) => t.buildingId === building.id)) {
    const worker = state.citizens.find((c) => c.id === task.reservedBy);
    if (worker) {
      abandonAction(worker, state);
      worker.action = idleAction(tick);
      worker.nextReassessTick = 0;
    }
    removeTask(state.board, task.id);
  }
  removeBuilding(state, ctx.services, building);
  const settlement = state.settlements.find((s) => s.id === building.settlementId);
  if (settlement?.storageBuildingId === building.id) settlement.storageBuildingId = null;
  chronicle(state, tick, {
    category: 'hazard', severity: 'critical', title: `${BUILDING_DEFS[building.type].name} was destroyed`,
    detail: 'The corruption has reached this settlement.',
    location: buildingCentre(building),
  });
}

function hitCitizen(ctx: TickContext, c: Citizen): void {
  const { state, tick } = ctx;
  const threat = state.redOnes;
  const hits = (threat.citizenHits.get(c.id) ?? 0) + 1;
  threat.citizenHits.set(c.id, hits);
  if (hits < RULES.CITIZEN_HITS) return;
  leaveRemains(state, tile(state, c), tick);
  removeCitizen(ctx, c, { died: 'red ones' });
}

function hitBuilding(ctx: TickContext, b: Building): void {
  const hits = ctx.state.redOnes.buildingHits;
  const count = (hits.get(b.id) ?? 0) + RULES.BUILDING_DAMAGE;
  hits.set(b.id, count);
  if (count < (BUILDING_DEFS[b.type].defenceHealth ?? RULES.BUILDING_HITS)) return;
  destroyBuilding(ctx, b);
}

function attackBuilding(ctx: TickContext, red: RedOne, building: Building, point: TilePoint): void {
  red.nextAttack = ctx.tick + seconds(RULES.RED_ATTACK_SECONDS);
  red.attack = { target: point, tick: ctx.tick };
  hitBuilding(ctx, building);
}

function spreadDamage(ctx: TickContext): void {
  const { state, tick } = ctx;
  if (tick % days(RULES.THICK_DAMAGE_DAYS) !== 0 || !state.redOnes.scar) return;
  const { vines, retracting } = state.redOnes;
  const isDangerous = (i: number) => !retracting.has(i) && vines.get(i)?.stage === 'thick';
  for (const c of [...state.citizens]) if (isDangerous(tile(state, c))) hitCitizen(ctx, c);
  for (const animal of [...state.wildlife.animals]) {
    const i = tile(state, animal);
    if (animal.mode === 'fly' || !isDangerous(i)) continue;
    killAnimal(state, animal.id, false);
    leaveRemains(state, i, tick);
  }
  const trapped = new Set<number>();
  for (const i of vines.keys()) if (state.occupancy[i] && isDangerous(i)) trapped.add(state.occupancy[i]!);
  for (const b of [...state.buildings]) if (trapped.has(b.id)) hitBuilding(ctx, b);
}

function updateRed(ctx: TickContext, red: RedOne): void {
  const { state, tick } = ctx;
  const citizen = nearest(red, state.citizens);
  const buildings = state.buildings.filter((b) => b.stage !== BuildingStage.Planned);
  const defences = buildings.filter((b) => BUILDING_DEFS[b.type].defenceHealth !== undefined);
  const barrier = nearest(red, defences.map((building) => ({ ...centre(state, tile(state, building)), building })), RULES.RED_REACH);
  if (barrier) {
    if (tick >= red.nextAttack) attackBuilding(ctx, red, barrier.building, { x: barrier.x, y: barrier.y });
    return;
  }
  const doors = buildings.flatMap((building) => {
    if (BUILDING_DEFS[building.type].defenceHealth === undefined) {
      return building.access ? [{ ...centre(state, tile(state, building.access)), building }] : [];
    }
    return NEIGHBOURS_4.map(([dx, dy]) => ({ x: building.x + dx, y: building.y + dy }))
      .filter((p) => p.x >= 0 && p.y >= 0 && p.x < state.world.width && p.y < state.world.height && openTile(state, tile(state, p)))
      .map((p) => ({ ...centre(state, tile(state, p)), building }));
  });
  const buildingTarget = nearest(red, doors, citizen ? distance(red, citizen) : Infinity);
  const target = buildingTarget ?? citizen;
  const prey = tick >= red.nextAttack && (!target || distance(red, target) > RULES.RED_REACH)
    ? nearest(red, state.wildlife.animals.filter((a) => a.mode !== 'fly'), RULES.RED_REACH)
    : undefined;
  if (prey) {
    red.nextAttack = tick + seconds(RULES.RED_ATTACK_SECONDS);
    red.attack = { target: { x: prey.x, y: prey.y }, tick };
    killAnimal(state, prey.id, false);
    leaveRemains(state, tile(state, prey), tick);
    return;
  }
  if (!target) return;
  const isDefence = buildingTarget && BUILDING_DEFS[buildingTarget.building.type].defenceHealth !== undefined;
  if (isDefence || distance(red, target) > RULES.RED_REACH) {
    const destination = tile(state, target);
    // If the closest target is sealed inside, try an exposed side of the perimeter.
    if (red.route?.target === destination && red.route.path.length === 0 && tile(state, red) !== destination && tick >= red.route.retryAt) {
      const outside = nearest(red, doors.filter((p) => BUILDING_DEFS[p.building.type].defenceHealth !== undefined && tile(state, p) !== destination));
      if (outside) travel(ctx, red, red, tile(state, outside), RULES.RED_SPEED, red);
      else red.route = null;
    } else {
      travel(ctx, red, red, destination, RULES.RED_SPEED, red);
    }
    return;
  }
  if (tick < red.nextAttack) return;
  if (buildingTarget) {
    attackBuilding(ctx, red, buildingTarget.building, { x: target.x, y: target.y });
    return;
  }
  red.nextAttack = tick + seconds(RULES.RED_ATTACK_SECONDS);
  red.attack = { target: { x: target.x, y: target.y }, tick };
  if (citizen) hitCitizen(ctx, citizen);
}

function hitRed(ctx: TickContext, red: RedOne, damage: number): void {
  const { state, tick } = ctx;
  red.health -= damage;
  if (red.health > 0) return;
  const { reds } = state.redOnes;
  reds.splice(reds.indexOf(red), 1);
  leaveRemains(state, tile(state, red), tick, 1);
}

function updateTowers(ctx: TickContext): void {
  const { state, tick } = ctx;
  const { reds, towerShots } = state.redOnes;
  for (const tower of state.buildings) {
    if (tower.type !== BuildingType.Tower || !isOperational(tower)) continue;
    const shot = towerShots.get(tower.id);
    if (shot?.impactAt === tick) {
      const red = reds.find((r) => r.id === shot.targetId);
      if (red) hitRed(ctx, red, TOWER.DAMAGE);
    }
    if (shot && tick < shot.releaseAt + seconds(TOWER.COOLDOWN_SECONDS)) continue;
    const target = nearest(centre(state, tile(state, tower)), reds, TOWER.RANGE);
    if (!target) {
      towerShots.delete(tower.id);
      continue;
    }
    towerShots.set(tower.id, {
      targetId: target.id, target: { x: target.x, y: target.y }, releaseAt: tick,
      impactAt: tick + seconds(TOWER.FLIGHT_SECONDS),
    });
  }
}

function strike(ctx: TickContext, citizen: Citizen, fighter: Fighter, point: TilePoint, targetKey: string, hit: (damage: number) => void): void {
  const weapon = weaponFor(ctx.state.progress.age);
  const launched = fighter.windup === targetKey && fighter.attack?.style !== 'thrust' && ctx.tick >= (fighter.attack?.releaseAt ?? Infinity);
  if (!launched && distance(citizen, point) > weapon.range) {
    if (fighter.windup) delete fighter.attack;
    delete fighter.windup;
    const { state } = ctx;
    const target = tile(state, point);
    const building = state.buildings.find((b) => b.id === state.occupancy[target]);
    if (building) {
      const nearby = accessCandidates(building)
        .filter((p) => p.x >= 0 && p.x < state.world.width && p.y >= 0 && p.y < state.world.height && openTile(state, tile(state, p)))
        .map((p) => centre(state, tile(state, p)))
        .filter((p) => distance(p, point) <= weapon.range);
      const approach = nearest(citizen, nearby);
      if (approach) travel(ctx, citizen, fighter, tile(state, approach), citizen.speed * RULES.COMBAT_SPEED);
    } else travel(ctx, citizen, fighter, target, citizen.speed * RULES.COMBAT_SPEED);
    return;
  }
  if (fighter.windup !== targetKey || !fighter.attack) {
    if (ctx.tick < fighter.nextAttack) return;
    fighter.windup = targetKey;
    fighter.nextAttack = ctx.tick + seconds(weapon.cooldownSeconds);
    const releaseAt = ctx.tick + weapon.windupTicks;
    const flightTicks = weapon.style === 'thrust' ? 0 : Math.max(1, Math.ceil(distance(citizen, point) * 0.7));
    fighter.attack = { target: { x: point.x, y: point.y }, tick: ctx.tick, releaseAt, impactAt: releaseAt + flightTicks,
      style: weapon.style, flaming: ctx.state.progress.age >= 4 };
    return;
  }
  fighter.attack.target = { x: point.x, y: point.y };
  if (ctx.tick < fighter.attack.impactAt) return;
  delete fighter.windup;
  hit(weapon.damage);
}

function defend(ctx: TickContext, citizen: Citizen, fighter: Fighter, people: ReadonlyMap<number, Citizen>): void {
  const { state, tick } = ctx;
  const { fighters, reds } = state.redOnes;
  const red = nearest(citizen, reds, SIGHT);
  const ally = fighter.allyId === null ? undefined : people.get(fighter.allyId);
  if (red || (ally && nearest(ally, reds, SIGHT))) fighter.calmUntil = tick + CALM_TICKS;
  if (tick >= fighter.calmUntil) {
    resumeWork(state, citizen.id);
    return;
  }
  if (isActive(citizen.action)) return;
  if (!ally) {
    fighter.allyId = null;
    const helper = nearest(citizen, state.citizens.filter((c) => {
      const other = fighters.get(c.id);
      return c !== citizen && canFight(c) && (!other || (other.allyId === null && other.partyId === null));
    }));
    if (!helper) return;
    if (distance(citizen, helper) > RULES.RALLY_REACH) {
      travel(ctx, citizen, fighter, tile(state, helper), citizen.speed * RULES.RALLY_SPEED);
      return;
    }
    fighter.allyId = helper.id;
    const other = fighters.get(helper.id) ?? startFighting(ctx, helper, null, citizen.id);
    other.allyId = citizen.id;
    other.calmUntil = tick + CALM_TICKS;
    return;
  }
  const leader = citizen.id < ally.id ? citizen : ally;
  const closest = nearest(leader, reds, SIGHT) ?? nearest(leader === ally ? citizen : ally, reds, SIGHT);
  if (closest && !isActive(ally.action) && distance(citizen, ally) <= RULES.PARTNER_DISTANCE) strike(ctx, citizen, fighter, closest, `red:${closest.id}`, (damage) => hitRed(ctx, closest, damage));
  else if (closest && citizen.id > ally.id) travel(ctx, citizen, fighter, tile(state, ally), citizen.speed * RULES.FOLLOW_SPEED);
}

function followOrder(ctx: TickContext, citizen: Citizen, fighter: Fighter, party: RaidParty | undefined): void {
  const { state, tick } = ctx;
  const threat = state.redOnes;
  const order = party?.order;
  if (!order) return;
  if (order.kind === 'red') {
    const red = threat.reds.find((r) => r.id === order.target);
    if (red) strike(ctx, citizen, fighter, red, `red:${red.id}`, (damage) => hitRed(ctx, red, damage));
    return;
  }
  const point = centre(state, order.target);
  if (order.kind === 'move') {
    const member = party?.members.indexOf(citizen.id) ?? 0;
    const angle = member * 2.4;
    const radius = Math.sqrt(member);
    const x = Math.floor(point.x + Math.cos(angle) * radius);
    const y = Math.floor(point.y + Math.sin(angle) * radius);
    const { width, height } = state.world;
    const spot = tile(state, { x, y });
    const destination = x >= 0 && x < width && y >= 0 && y < height && openTile(state, spot, true) ? spot : order.target;
    travel(ctx, citizen, fighter, destination, citizen.speed);
    return;
  }
  const scar = order.kind === 'scar' && threat.scar?.tile === order.target ? threat.scar : null;
  const vine = order.kind === 'vine' ? threat.vines.get(order.target) : undefined;
  if (scar) {
    strike(ctx, citizen, fighter, point, `scar:${order.target}`, (damage) => {
      scar.health -= damage;
      if (scar.health > 0) return;
      threat.scar = null;
      scheduleRetraction(threat, scar.tile, tick, state.world.width);
      const year = tickToCalendar(tick).year;
      const respite = Math.max(RULES.MIN_SEALED_RESPITE_DAYS, RULES.SEALED_RESPITE_DAYS - (year - 1) * RULES.RESPITE_DAYS_LOST_PER_YEAR);
      threat.openAt = tick + days(respite);
      chronicle(state, tick, { category: 'hazard', severity: 'positive', title: 'The Scar was sealed', detail: 'The vines are retreating toward the portal.' });
    });
  } else if (vine) {
    strike(ctx, citizen, fighter, point, `vine:${order.target}`, (damage) => {
      vine.health -= damage;
      if (vine.health <= 0) {
        threat.vines.delete(order.target);
        threat.retracting.delete(order.target);
      }
    });
  }
}

export class RedOnesSystem implements SimSystem {
  readonly id = 'red-ones';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    const threat = state.redOnes;
    retractVines(threat, tick);
    updateScar(ctx);
    if (tick % seconds(10) === 0) {
      for (const [i, pile] of threat.remains) if (tick - pile.since > days(RULES.REMAINS_DAYS)) threat.remains.delete(i);
    }
    spreadDamage(ctx);
    if (threat.reds.length || threat.towerShots.size) updateTowers(ctx);
    for (const red of threat.reds) updateRed(ctx, red);
    if (threat.reds.length === 0 && threat.fighters.size === 0) return;
    const people = new Map(state.citizens.map((c) => [c.id, c]));
    const parties = new Map(threat.parties.map((p) => [p.id, p]));
    for (const c of state.citizens) {
      let fighter = threat.fighters.get(c.id);
      if (!fighter && canFight(c) && nearest(c, threat.reds, SIGHT)) fighter = startFighting(ctx, c, null, null);
      if (!fighter) continue;
      if (fighter.windup && fighter.attack && tick > fighter.attack.impactAt) delete fighter.windup;
      if (!isActive(c.action)) {
        c.prevX = c.x;
        c.prevY = c.y;
        c.activity = Activity.Defending;
      }
      if (fighter.partyId === null) defend(ctx, c, fighter, people);
      else followOrder(ctx, c, fighter, parties.get(fighter.partyId));
    }
  }
}
