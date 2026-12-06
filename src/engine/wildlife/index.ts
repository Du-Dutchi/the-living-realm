/**
 * Wild animals: deer, rabbits and boar (game), sheep and wild goats
 * (livestock) roaming in herds, and birds flying the map and perching (mostly
 * by the water). Game is hunted (citizens/actions.ts, the 'hunt' action);
 * livestock is never hunted: citizens collect it and lead it to a ranch
 * (the 'collect' action), where it is penned until slaughtered. Herds regrow
 * only where the realm cannot see, each species at its own rate, and never
 * crowd one another, so a hunted-out valley refills from beyond the horizon.
 *
 * Movement: animals wander about their herd's home and graze. One that meets
 * water, a mountain or a building turns aside (STEER_ANGLES) and walks round
 * it; only when every way is blocked does it stop and pick a new way. Targets
 * and flight paths are chosen on open land, never inside a building.
 *
 * Wildlife has its own random stream (saved in its state), so animals going
 * about their day never shift the randomness the rest of the realm draws.
 */
import { BUILDING_DEFS, isOperational, ranchCapacityOf, type Building } from '../buildings';
import { WILDLIFE } from '../config/balance';
import { createRng, type Rng } from '../core/rng';
import type { SimServices, SimSystem, SimulationState, TickContext } from '../core/types';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import type { WorldMap } from '../world/WorldMap';

export type Species = 'deer' | 'goat' | 'boar' | 'bird' | 'rabbit' | 'sheep';
export const ALL_SPECIES: readonly Species[] = ['deer', 'goat', 'boar', 'bird', 'rabbit', 'sheep'];
export const SPECIES_NAMES: Readonly<Record<Species, string>> = { deer: 'deer', goat: 'wild goat', boar: 'boar', bird: 'wildfowl', rabbit: 'rabbit', sheep: 'wild sheep' };

/** Game is hunted; livestock (sheep, goats) is kept for ranches. */
export type AnimalClass = 'game' | 'livestock';

export function speciesClass(species: Species): AnimalClass {
  return WILDLIFE.SPECIES[species].class;
}

/** A count of zero for every species. */
export function zeroBySpecies(): Record<Species, number> {
  return Object.fromEntries(ALL_SPECIES.map((s) => [s, 0])) as Record<Species, number>;
}

/**
 * What an animal is doing: grazing (or perched, for birds), walking, running
 * from people, or flying; livestock may also be led by its handler or penned
 * at a ranch.
 */
export type AnimalMode = 'graze' | 'walk' | 'flee' | 'fly' | 'led' | 'penned';

export interface Animal {
  readonly id: number;
  readonly species: Species;
  /** Its herd (−1 while led or penned). */
  herd: number;
  /** Continuous tile-space position, and last tick's (for smooth drawing). */
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  /** Where it is heading. */
  tx: number;
  ty: number;
  mode: AnimalMode;
  /** Ticks left in the current mode (grazing, perching, fleeing); detours taken on a walk. */
  modeTicks: number;
  /** The citizen hunting it, if any (one hunter per animal). */
  hunterId: number | null;
  /** A detour point round an obstacle, walked to before heading on to (tx, ty). */
  via: { x: number; y: number } | null;
  /** Livestock: the citizen collecting or leading it. */
  handlerId: number | null;
  /** Livestock: the ranch it is bound for (a reserved place) or penned in. */
  penId: number | null;
}

export interface Herd {
  readonly id: number;
  readonly species: Species;
  /** Home range centre. */
  hx: number;
  hy: number;
  /** Tick the home last moved. */
  movedTick: number;
}

export interface WildlifeState {
  animals: Animal[];
  herds: Herd[];
  nextId: number;
  /** The wildlife random stream's position. */
  rng: number;
  /** Animals taken by hunters, by species. */
  hunted: Record<Species, number>;
  /** Livestock slaughtered at ranches, by species. */
  slaughtered: Record<Species, number>;
}

/** Tiles where each species can live (and birds can perch by the water), computed from the map; not saved. */
interface Habitat {
  readonly bySpecies: Readonly<Record<Species, Int32Array>>;
  readonly shore: Int32Array;
}

const habitatCache = new WeakMap<WorldMap, Habitat>();

function isWater(t: number): boolean {
  return t === Terrain.DeepWater || t === Terrain.ShallowWater || t === Terrain.River || t === Terrain.Lake;
}

/** Walkable land an animal may stand on. */
export function animalCanStand(state: SimulationState, x: number, y: number): boolean {
  const { world } = state;
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) return false;
  const i = ty * world.width + tx;
  const t = world.terrain[i] as Terrain;
  return TERRAIN_INFO[t].walkable && t !== Terrain.River && state.occupancy[i] === 0;
}

function habitatOf(world: WorldMap): Habitat {
  const cached = habitatCache.get(world);
  if (cached) return cached;
  const lists = Object.fromEntries(ALL_SPECIES.map((s) => [s, [] as number[]])) as Record<Species, number[]>;
  const shore: number[] = [];
  const { width, height } = world;
  for (let i = 0; i < world.terrain.length; i++) {
    const t = world.terrain[i] as number;
    for (const s of ALL_SPECIES) if ((WILDLIFE.SPECIES[s].habitat as readonly number[]).includes(t)) lists[s].push(i);
    if (!TERRAIN_INFO[t as Terrain].walkable || isWater(t)) continue;
    const x = i % width;
    const y = (i - x) / width;
    if ((x > 0 && isWater(world.terrain[i - 1] as number)) || (x < width - 1 && isWater(world.terrain[i + 1] as number)) || (y > 0 && isWater(world.terrain[i - width] as number)) || (y < height - 1 && isWater(world.terrain[i + width] as number))) shore.push(i);
  }
  // Birds may perch anywhere open; they prefer the shore.
  lists.bird = lists.deer.concat(shore);
  const habitat: Habitat = {
    bySpecies: Object.fromEntries(ALL_SPECIES.map((s) => [s, Int32Array.from(lists[s])])) as Record<Species, Int32Array>,
    shore: Int32Array.from(shore),
  };
  habitatCache.set(world, habitat);
  return habitat;
}

/** How many herds of each species the land supports. */
export function herdTarget(world: WorldMap, species: Species): number {
  const h = habitatOf(world);
  const tiles = species === 'bird' ? h.shore.length * 3 : h.bySpecies[species].length;
  const spec = WILDLIFE.SPECIES[species];
  const capacity = Math.min(spec.maxHerds, Math.floor(tiles / spec.tilesPerHerd));
  return Math.round(capacity * WILDLIFE.HERD_DENSITY);
}

function streamOf(w: WildlifeState): Rng {
  const rng = createRng(0);
  rng.setState(w.rng);
  return rng;
}

function distanceToHalls(state: SimulationState, x: number, y: number): number {
  let best = Infinity;
  for (const s of state.settlements) {
    const hall = state.buildings.find((b) => b.id === s.storageBuildingId);
    if (!hall) continue;
    best = Math.min(best, Math.hypot(hall.x + hall.width / 2 - x, hall.y + hall.height / 2 - y));
  }
  return best;
}

/** Places a new herd on its habitat, away from halls and (if `hidden` is given) out of sight. Returns false if no place was found. */
function spawnHerd(state: SimulationState, w: WildlifeState, rng: Rng, species: Species, tick: number, hidden: ((i: number) => boolean) | null): boolean {
  const wild = w.animals.reduce((count, animal) => count + Number(animal.herd >= 0), 0);
  const available = WILDLIFE.MAX_ANIMALS - wild;
  if (available <= 0) return false;
  const habitat = habitatOf(state.world);
  const tiles = species === 'bird' ? habitat.shore : habitat.bySpecies[species];
  if (tiles.length === 0) return false;
  const width = state.world.width;
  const height = state.world.height;
  const habitatTerrain: readonly number[] = WILDLIFE.SPECIES[species].habitat;
  // Some land herds keep near a hall, where hunters (and later herders) can reach them.
  const halls = state.settlements.map((s) => state.buildings.find((b) => b.id === s.storageBuildingId)).filter((b) => b !== undefined);
  const nearRealm = species !== 'bird' && halls.length > 0 && rng.next() < WILDLIFE.NEAR_REALM_SHARE;
  for (let attempt = 0; attempt < 30; attempt++) {
    let i: number;
    if (nearRealm) {
      const hall = halls[rng.int(0, halls.length)] as (typeof halls)[number];
      const angle = rng.range(0, Math.PI * 2);
      const r = rng.range(WILDLIFE.SPAWN_MIN_HALL_DISTANCE, WILDLIFE.NEAR_REALM_RADIUS);
      const tx = Math.floor(hall.x + hall.width / 2 + Math.cos(angle) * r);
      const ty = Math.floor(hall.y + hall.height / 2 + Math.sin(angle) * r);
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
      i = ty * width + tx;
      if (!habitatTerrain.includes(state.world.terrain[i] as number)) continue;
    } else i = tiles[rng.int(0, tiles.length)] as number;
    const x = i % width;
    const y = (i - x) / width;
    if (hidden && !hidden(i)) continue;
    if (distanceToHalls(state, x, y) < WILDLIFE.SPAWN_MIN_HALL_DISTANCE) continue;
    if (species !== 'bird' && !animalCanStand(state, x + 0.5, y + 0.5)) continue;
    // No crowding: keep clear of the other herds of this kind.
    if (w.herds.some((h) => h.species === species && Math.abs(h.hx - x) < WILDLIFE.HERD_SPACING && Math.abs(h.hy - y) < WILDLIFE.HERD_SPACING)) continue;
    const herd: Herd = { id: w.nextId++, species, hx: x + 0.5, hy: y + 0.5, movedTick: tick };
    w.herds.push(herd);
    const [min, max] = WILDLIFE.SPECIES[species].herd;
    const n = Math.min(available, rng.int(min, max + 1));
    for (let k = 0; k < n; k++) {
      const ax = herd.hx + rng.range(-1.2, 1.2);
      const ay = herd.hy + rng.range(-1.2, 1.2);
      const stand = species === 'bird' || animalCanStand(state, ax, ay);
      const px = stand ? ax : herd.hx;
      const py = stand ? ay : herd.hy;
      w.animals.push({ id: w.nextId++, species, herd: herd.id, x: px, y: py, prevX: px, prevY: py, tx: px, ty: py, mode: 'graze', modeTicks: rng.int(0, 120), hunterId: null, via: null, handlerId: null, penId: null });
    }
    return true;
  }
  return false;
}

/** No animals yet (filled in once the founding site is settled). */
export function emptyWildlifeState(): WildlifeState {
  return { animals: [], herds: [], nextId: 1, rng: 0, hunted: zeroBySpecies(), slaughtered: zeroBySpecies() };
}

/** The wildlife of a new world: herds spread over their habitats, clear of the founding site. */
export function createWildlifeState(state: SimulationState, seed: number): WildlifeState {
  const w: WildlifeState = { animals: [], herds: [], nextId: 1, rng: (seed ^ 0x2f6b9a31) >>> 0, hunted: zeroBySpecies(), slaughtered: zeroBySpecies() };
  const rng = streamOf(w);
  for (const species of ALL_SPECIES) {
    const target = herdTarget(state.world, species);
    for (let k = 0; k < target; k++) spawnHerd(state, w, rng, species, 0, null);
  }
  w.rng = rng.getState();
  return w;
}

export function animalById(state: SimulationState, id: number | undefined): Animal | undefined {
  if (id === undefined) return undefined;
  return state.wildlife.animals.find((a) => a.id === id);
}

/** Can this animal be hunted right now? Only game, and not a bird on the wing. */
export function huntable(a: Animal): boolean {
  return speciesClass(a.species) === 'game' && !(a.species === 'bird' && a.mode === 'fly');
}

/** A hunter's quarry bolts (a near miss, or the hunter came too close). */
export function startle(state: SimulationState, a: Animal, fromX: number, fromY: number, rng: Rng): void {
  const dx = a.x - fromX;
  const dy = a.y - fromY;
  const d = Math.hypot(dx, dy) || 1;
  const run = a.species === 'bird' ? WILDLIFE.BIRD_LEG_TILES : 6;
  const away = Math.atan2(dy / d, dx / d) + rng.range(-0.6, 0.6);
  const clampX = (v: number): number => Math.max(0.5, Math.min(state.world.width - 0.5, v));
  const clampY = (v: number): number => Math.max(0.5, Math.min(state.world.height - 0.5, v));
  // Run away, bending off the straight line if it ends in water or a building.
  let angle = away;
  if (a.species !== 'bird') {
    for (const turn of [0, ...WILDLIFE.STEER_ANGLES]) {
      const x = clampX(a.x + Math.cos(away + turn) * run);
      const y = clampY(a.y + Math.sin(away + turn) * run);
      if (animalCanStand(state, x, y)) {
        angle = away + turn;
        break;
      }
    }
  }
  a.tx = clampX(a.x + Math.cos(angle) * run);
  a.ty = clampY(a.y + Math.sin(angle) * run);
  a.mode = a.species === 'bird' ? 'fly' : 'flee';
  a.modeTicks = WILDLIFE.FLEE_TICKS;
  a.via = null;
}

/** A hunter takes the animal: it leaves the map and is counted. */
// ── Ranches ──────────────────────────────────────────────────────────────

/** Head of livestock a ranch holds. */
export function ranchCapacity(b: Pick<Building, 'type' | 'level'>): number {
  return ranchCapacityOf(b);
}

export interface RanchUse {
  /** In the pen. */
  readonly penned: number;
  /** Claimed for this ranch: being collected or led here. */
  readonly coming: number;
  readonly bySpecies: Record<Species, number>;
}

/** Who is in a ranch, and who is on the way. Penned plus coming never exceeds its capacity. */
export function ranchUse(state: SimulationState, ranchId: number): RanchUse {
  let penned = 0;
  let coming = 0;
  const bySpecies = zeroBySpecies();
  for (const a of state.wildlife.animals) {
    if (a.penId !== ranchId) continue;
    if (a.mode === 'penned') {
      penned++;
      bySpecies[a.species]++;
    } else coming++;
  }
  return { penned, coming, bySpecies };
}

/** The nearest working ranch of a settlement with a free place, if any. */
export function ranchWithRoom(state: SimulationState, settlementId: number, from: { x: number; y: number }): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of state.buildings) {
    if (b.settlementId !== settlementId || BUILDING_DEFS[b.type].production?.kind !== 'ranch' || !b.access || !isOperational(b)) continue;
    const use = ranchUse(state, b.id);
    if (use.penned + use.coming >= ranchCapacity(b)) continue;
    const d = Math.hypot(b.access.x - from.x, b.access.y - from.y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Wild livestock a citizen may collect: not claimed, not led, not penned. */
export function collectable(a: Animal): boolean {
  return speciesClass(a.species) === 'livestock' && a.handlerId === null && a.penId === null && (a.mode === 'graze' || a.mode === 'walk' || a.mode === 'flee');
}

/** Shuts an animal in its pen, somewhere inside the fence. */
export function penAnimal(a: Animal, ranch: Building, r: () => number): void {
  const x = ranch.x + 0.6 + r() * (ranch.width - 1.2);
  const y = ranch.y + 0.6 + r() * (ranch.height - 1.2);
  a.x = a.tx = x;
  a.y = a.ty = y;
  a.mode = 'penned';
  a.modeTicks = 20;
  a.handlerId = null;
  a.penId = ranch.id;
  a.herd = -1;
  a.via = null;
}

/**
 * Lets livestock go wild again where it stands (a handler interrupted, a ranch
 * gone): it steps onto open ground, and rejoins the nearest herd of its kind
 * within 20 tiles or starts a herd of its own.
 */
export function releaseToWild(state: SimulationState, a: Animal, tick: number): void {
  const w = state.wildlife;
  if (!animalCanStand(state, a.x, a.y)) {
    let found = false;
    for (let r = 1; r <= 5 && !found; r++) {
      for (let dy = -r; dy <= r && !found; dy++) {
        for (let dx = -r; dx <= r && !found; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = Math.floor(a.x) + dx + 0.5;
          const y = Math.floor(a.y) + dy + 0.5;
          if (animalCanStand(state, x, y)) {
            a.x = x;
            a.y = y;
            found = true;
          }
        }
      }
    }
  }
  a.prevX = a.x;
  a.prevY = a.y;
  a.tx = a.x;
  a.ty = a.y;
  a.mode = 'graze';
  a.modeTicks = 30;
  a.via = null;
  a.handlerId = null;
  a.penId = null;
  if (w.herds.some((h) => h.id === a.herd)) return;
  let herd: Herd | null = null;
  let bestD = 20;
  for (const h of w.herds) {
    if (h.species !== a.species) continue;
    const d = Math.hypot(h.hx - a.x, h.hy - a.y);
    if (d < bestD) {
      bestD = d;
      herd = h;
    }
  }
  if (!herd) {
    herd = { id: w.nextId++, species: a.species, hx: a.x, hy: a.y, movedTick: tick };
    w.herds.push(herd);
  }
  a.herd = herd.id;
}

/** Slaughters one penned animal at a ranch (the longest penned first). Returns the food it gives (0 if the pen is empty). */
export function slaughterOne(state: SimulationState, ranchId: number): number {
  const w = state.wildlife;
  const k = w.animals.findIndex((a) => a.penId === ranchId && a.mode === 'penned');
  if (k < 0) return 0;
  const [a] = w.animals.splice(k, 1);
  if (!a) return 0;
  w.slaughtered[a.species] = (w.slaughtered[a.species] ?? 0) + 1;
  return WILDLIFE.SPECIES[a.species].food;
}

/** Animals left in each herd, counted at most once a tick (the same at the same point of a tick, loaded or not). */
const herdCounts = new WeakMap<WildlifeState, { tick: number; size: Map<number, number> }>();

export function herdSize(state: SimulationState, herd: number, tick: number): number {
  const w = state.wildlife;
  let c = herdCounts.get(w);
  if (!c || c.tick !== tick) {
    const size = new Map<number, number>();
    for (const a of w.animals) size.set(a.herd, (size.get(a.herd) ?? 0) + 1);
    c = { tick, size };
    herdCounts.set(w, c);
  }
  return c.size.get(herd) ?? 0;
}

/** Huntable game on explored ground within `radius` tiles of a point, by species. */
export function gameNear(state: SimulationState, x: number, y: number, radius: number): Record<Species, number> {
  const out = zeroBySpecies();
  const width = state.world.width;
  for (const a of state.wildlife.animals) {
    if (!huntable(a) || Math.hypot(a.x - x, a.y - y) > radius) continue;
    if (state.explored[Math.floor(a.y) * width + Math.floor(a.x)] !== 1) continue;
    out[a.species]++;
  }
  return out;
}

export function killAnimal(state: SimulationState, id: number, hunted = true): Animal | undefined {
  const w = state.wildlife;
  const k = w.animals.findIndex((a) => a.id === id);
  if (k < 0) return undefined;
  const [a] = w.animals.splice(k, 1);
  if (a && hunted) w.hunted[a.species] = (w.hunted[a.species] ?? 0) + 1;
  return a;
}

/** Is the straight way from (x0, y0) to (x1, y1) open land all along? */
function clearLine(state: SimulationState, x0: number, y0: number, x1: number, y1: number): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.ceil(d / 0.2));
  for (let k = 1; k <= n; k++) {
    if (!animalCanStand(state, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n)) return false;
  }
  return true;
}

/**
 * A point to walk to round whatever blocks the way: off to one side, with
 * the way there open. Points from which the destination is in plain view
 * are preferred, so a building is skirted in one or two legs. Null if hemmed in.
 */
function detour(state: SimulationState, a: Animal, heading: number): { x: number; y: number } | null {
  let fallback: { x: number; y: number } | null = null;
  for (const reach of WILDLIFE.DETOUR_REACH) {
    for (const turn of WILDLIFE.STEER_ANGLES) {
      const x = a.x + Math.cos(heading + turn) * reach;
      const y = a.y + Math.sin(heading + turn) * reach;
      if (!clearLine(state, a.x, a.y, x, y)) continue;
      if (clearLine(state, x, y, a.tx, a.ty)) return { x, y };
      fallback ??= { x, y };
    }
  }
  return fallback;
}

/** Picks the next perch for a bird: usually by the water, near the flock's home. */
function nextPerch(state: SimulationState, a: Animal, herd: Herd | undefined, rng: Rng): void {
  const habitat = habitatOf(state.world);
  const width = state.world.width;
  const hx = herd?.hx ?? a.x;
  const hy = herd?.hy ?? a.y;
  const shoreFirst = rng.next() < WILDLIFE.SHORE_PREFERENCE && habitat.shore.length > 0;
  let best: [number, number] | null = null;
  for (let attempt = 0; attempt < 12 && !best; attempt++) {
    if (shoreFirst) {
      const i = habitat.shore[rng.int(0, habitat.shore.length)] as number;
      const x = (i % width) + 0.5;
      const y = Math.floor(i / width) + 0.5;
      if (Math.hypot(x - hx, y - hy) <= WILDLIFE.BIRD_LEG_TILES * 1.5) best = [x, y];
    } else {
      const x = hx + rng.range(-WILDLIFE.BIRD_LEG_TILES, WILDLIFE.BIRD_LEG_TILES);
      const y = hy + rng.range(-WILDLIFE.BIRD_LEG_TILES, WILDLIFE.BIRD_LEG_TILES);
      if (animalCanStand(state, x, y)) best = [x, y];
    }
  }
  if (!best) best = [hx, hy];
  a.tx = best[0];
  a.ty = best[1];
  a.mode = 'fly';
}

/** A penned animal grazes about inside its fence; if the ranch is gone, it goes wild. */
function stepPenned(state: SimulationState, a: Animal, rng: Rng, dtSeconds: number, tick: number): void {
  const ranch = state.buildings.find((b) => b.id === a.penId);
  if (!ranch || BUILDING_DEFS[ranch.type].production?.kind !== 'ranch') {
    releaseToWild(state, a, tick);
    return;
  }
  const dx = a.tx - a.x;
  const dy = a.ty - a.y;
  const d = Math.hypot(dx, dy);
  if (d > 0.01) {
    const step = Math.min(d, WILDLIFE.SPECIES[a.species].walk * 0.6 * dtSeconds);
    a.x += (dx / d) * step;
    a.y += (dy / d) * step;
    return;
  }
  if (--a.modeTicks > 0) return;
  a.tx = ranch.x + 0.6 + rng.next() * (ranch.width - 1.2);
  a.ty = ranch.y + 0.6 + rng.next() * (ranch.height - 1.2);
  a.modeTicks = between(rng, WILDLIFE.SPECIES[a.species].graze);
}

function between(rng: Rng, range: readonly [number, number]): number {
  return rng.int(range[0], range[1] + 1);
}

/** Moves wildlife, startles it near people, releases stale hunters' claims and lets herds regrow out of sight. */
export class WildlifeSystem implements SimSystem {
  readonly id = 'wildlife';

  update(ctx: TickContext): void {
    const { state, tick, dtSeconds, services } = ctx;
    const w = state.wildlife;
    const rng = streamOf(w);
    // Where people are, and which animal each is hunting (-1 = none).
    const people = state.citizens.filter((c) => !c.journey);
    const px = people.map((c) => c.x);
    const py = people.map((c) => c.y);
    const quarry = people.map((c) => (c.action.kind === 'hunt' && c.action.phase !== 'done' ? (c.action.hunt?.animalId ?? -1) : -1));
    const huntingNow = new Map<number, number>();
    people.forEach((c, k) => {
      if ((quarry[k] as number) >= 0) huntingNow.set(c.id, quarry[k] as number);
    });
    // Livestock each citizen is collecting or leading (never startled by its own handler).
    const collectingNow = new Map<number, number>();
    for (const c of state.citizens) if (c.action.kind === 'collect' && c.action.phase !== 'done' && c.action.collect) collectingNow.set(c.id, c.action.collect.animalId);
    const handling = people.map((c) => collectingNow.get(c.id) ?? -1);
    // People bucketed by GRID_CELL tiles, so an animal only looks at those nearby.
    const cell = WILDLIFE.GRID_CELL;
    const cols = Math.ceil(state.world.width / cell);
    const grid = new Map<number, number[]>();
    for (let k = 0; k < people.length; k++) {
      const key = Math.floor((py[k] as number) / cell) * cols + Math.floor((px[k] as number) / cell);
      const list = grid.get(key);
      if (list) list.push(k);
      else grid.set(key, [k]);
    }

    for (const a of w.animals) {
      // A handler who gave up (or is gone) lets the animal go; its place at the ranch is freed.
      if (a.mode === 'led' && (a.handlerId === null || collectingNow.get(a.handlerId) !== a.id)) releaseToWild(state, a, tick);
      else if (a.handlerId !== null && collectingNow.get(a.handlerId) !== a.id) {
        a.handlerId = null;
        if (a.mode !== 'penned') a.penId = null;
      }
      // Led: its handler moves it (citizens/actions.ts).
      if (a.mode === 'led') continue;
      a.prevX = a.x;
      a.prevY = a.y;
      if (a.mode === 'penned') {
        stepPenned(state, a, rng, dtSeconds, tick);
        continue;
      }
      // A hunter who gave up (or is gone) no longer holds the animal.
      if (a.hunterId !== null && huntingNow.get(a.hunterId) !== a.id) a.hunterId = null;
      const spec = WILDLIFE.SPECIES[a.species];

      // Watch for people (staggered).
      if ((tick + a.id) % WILDLIFE.WATCH_INTERVAL_TICKS === 0 && a.mode !== 'flee' && !(a.species === 'bird' && a.mode === 'fly')) {
        // Flee radii are under one cell, so the animal's cell and its neighbours hold everyone in reach.
        const cx = Math.floor(a.x / cell);
        const cy = Math.floor(a.y / cell);
        let startled = false;
        for (let gy = cy - 1; gy <= cy + 1 && !startled; gy++) {
          for (let gx = cx - 1; gx <= cx + 1 && !startled; gx++) {
            if (gx < 0 || gx >= cols) continue;
            const near = grid.get(gy * cols + gx);
            if (!near) continue;
            for (const k of near) {
              // Its own hunter creeps up unnoticed; other hunters, stalking low, only up close.
              const q = quarry[k] as number;
              const h = handling[k] as number;
              const radius = q === a.id || h === a.id ? 0 : q >= 0 || h >= 0 ? 2 : spec.fleeRadius;
              const dx = (px[k] as number) - a.x;
              const dy = (py[k] as number) - a.y;
              if (radius > 0 && Math.abs(dx) < radius && Math.abs(dy) < radius && dx * dx + dy * dy < radius * radius) {
                startle(state, a, a.x + dx, a.y + dy, rng);
                startled = true;
                break;
              }
            }
          }
        }
      }

      const speed = a.mode === 'flee' || (a.species === 'bird' && a.mode === 'fly' && a.modeTicks > 0) ? spec.flee : spec.walk;
      switch (a.mode) {
        case 'graze': {
          a.modeTicks--;
          if (a.modeTicks > 0) break;
          const herd = w.herds.find((h) => h.id === a.herd);
          if (a.species === 'bird') {
            nextPerch(state, a, herd, rng);
            break;
          }
          const hx = herd?.hx ?? a.x;
          const hy = herd?.hy ?? a.y;
          // Somewhere open about the herd's home (a few tries; never inside a building or in water).
          let tx = hx;
          let ty = hy;
          for (let attempt = 0; attempt < 4; attempt++) {
            tx = hx + rng.range(-spec.roam, spec.roam);
            ty = hy + rng.range(-spec.roam, spec.roam);
            if (animalCanStand(state, tx, ty)) break;
          }
          a.tx = tx;
          a.ty = ty;
          a.mode = 'walk';
          break;
        }
        case 'walk':
        case 'flee':
        case 'fly': {
          if (a.mode === 'flee' || a.mode === 'fly') a.modeTicks--;
          // Heading for a detour point first, if it has one.
          const gx = a.via?.x ?? a.tx;
          const gy = a.via?.y ?? a.ty;
          const dx = gx - a.x;
          const dy = gy - a.y;
          const d = Math.hypot(dx, dy);
          const step = speed * dtSeconds;
          const flying = a.species === 'bird';
          const reached = d <= step;
          let nx = reached ? gx : a.x + (dx / d) * step;
          let ny = reached ? gy : a.y + (dy / d) * step;
          if (!flying && !animalCanStand(state, nx, ny) && animalCanStand(state, a.x, a.y)) {
            // Blocked (water, a building): pick a detour point round it.
            // (One caught where a building has since gone up may walk out.)
            // A way that needs detour after detour (across a river, say) is given up.
            const tooMany = a.mode === 'walk' && ++a.modeTicks > WILDLIFE.MAX_DETOURS;
            const via = tooMany ? null : detour(state, a, Math.atan2(dy, dx));
            const vx = via ? via.x - a.x : 0;
            const vy = via ? via.y - a.y : 0;
            const vd = Math.hypot(vx, vy) || 1;
            const sx = a.x + (vx / vd) * Math.min(step, vd);
            const sy = a.y + (vy / vd) * Math.min(step, vd);
            if (!via || !animalCanStand(state, sx, sy)) {
              // Hemmed in: stop and graze; the next walk picks a new way.
              a.via = null;
              a.mode = 'graze';
              a.modeTicks = between(rng, [10, 40]);
              break;
            }
            a.via = via;
            nx = sx;
            ny = sy;
          }
          a.x = nx;
          a.y = ny;
          if (reached && a.via) {
            // Round the obstacle: on to the real destination.
            a.via = null;
            break;
          }
          const arrived = reached;
          if (arrived || (a.mode === 'flee' && a.modeTicks <= 0)) {
            a.via = null;
            a.mode = 'graze';
            a.modeTicks = flying ? between(rng, WILDLIFE.PERCH_TICKS) : between(rng, spec.graze);
          }
          break;
        }
      }
    }

    // Herds drift their home range now and then.
    for (const h of w.herds) {
      if (tick - h.movedTick < WILDLIFE.HOME_DRIFT_TICKS) continue;
      h.movedTick = tick;
      const roam = WILDLIFE.SPECIES[h.species].roam;
      const nx = h.hx + rng.range(-roam, roam);
      const ny = h.hy + rng.range(-roam, roam);
      if (h.species === 'bird' || animalCanStand(state, nx, ny)) {
        h.hx = nx;
        h.hy = ny;
      }
    }

    if (tick % WILDLIFE.REGROW_INTERVAL_TICKS === 0) regrow(state, w, rng, tick, services);
    w.rng = rng.getState();
  }
}

/** Herds migrate and repopulate outside the realm's sight. */
function regrow(state: SimulationState, w: WildlifeState, rng: Rng, tick: number, services: SimServices): void {
  const members = new Map<number, Animal[]>();
  for (const animal of w.animals) {
    if (animal.herd < 0) continue;
    const herd = members.get(animal.herd);
    if (herd) herd.push(animal);
    else members.set(animal.herd, [animal]);
  }
  w.herds = w.herds.filter((h) => members.has(h.id));
  const target = zeroBySpecies();
  const have = zeroBySpecies();
  for (const species of ALL_SPECIES) target[species] = herdTarget(state.world, species);
  for (const herd of w.herds) have[herd.species]++;
  const hidden = (i: number): boolean => !services.visibility.isVisible(i);
  const width = state.world.width;
  const retired = new Set<number>();
  // Populations saved under the earlier balance can settle to the lower density over time.
  for (let i = w.herds.length - 1; i >= 0 && retired.size < WILDLIFE.REGROW_HERDS_PER_CHECK; i--) {
    const herd = w.herds[i]!;
    if (have[herd.species] <= target[herd.species]) continue;
    if (!hidden(Math.floor(herd.hy) * width + Math.floor(herd.hx))) continue;
    const canLeave = members.get(herd.id)?.every((a) => a.hunterId === null && a.handlerId === null && a.penId === null
      && hidden(Math.floor(a.y) * width + Math.floor(a.x)));
    if (!canLeave) continue;
    retired.add(herd.id);
    have[herd.species]--;
  }
  if (retired.size > 0) {
    w.herds = w.herds.filter((herd) => !retired.has(herd.id));
    w.animals = w.animals.filter((animal) => !retired.has(animal.herd));
  }
  let added = 0;
  for (const species of ALL_SPECIES) {
    if (have[species] >= target[species]) continue;
    // Each species returns at its own rate: rabbits quickly, livestock slowly.
    if (rng.next() >= WILDLIFE.SPECIES[species].regrowChance) continue;
    for (let k = have[species]; k < target[species] && added < WILDLIFE.REGROW_HERDS_PER_CHECK; k++) {
      if (spawnHerd(state, w, rng, species, tick, hidden)) added++;
    }
  }
}
