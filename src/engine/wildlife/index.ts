/**
 * Wild animals: deer, goats and boar roaming in herds, and birds flying the
 * map and perching (mostly by the water). They are game for hunters (see
 * citizens/actions.ts, the 'hunt' action) and regrow only where the realm
 * cannot see, so a hunted-out valley refills from beyond the horizon.
 *
 * Wildlife has its own random stream (saved in its state), so animals going
 * about their day never shift the randomness the rest of the realm draws.
 */
import { WILDLIFE } from '../config/balance';
import { createRng, type Rng } from '../core/rng';
import type { SimServices, SimSystem, SimulationState, TickContext } from '../core/types';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import type { WorldMap } from '../world/WorldMap';

export type Species = 'deer' | 'goat' | 'boar' | 'bird';
export const ALL_SPECIES: readonly Species[] = ['deer', 'goat', 'boar', 'bird'];
export const SPECIES_NAMES: Readonly<Record<Species, string>> = { deer: 'deer', goat: 'wild goat', boar: 'boar', bird: 'wildfowl' };

/** What an animal is doing: grazing (or perched, for birds), walking, running from people, or flying. */
export type AnimalMode = 'graze' | 'walk' | 'flee' | 'fly';

export interface Animal {
  readonly id: number;
  readonly species: Species;
  readonly herd: number;
  /** Continuous tile-space position, and last tick's (for smooth drawing). */
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  /** Where it is heading. */
  tx: number;
  ty: number;
  mode: AnimalMode;
  /** Ticks left in the current mode (grazing, perching, fleeing). */
  modeTicks: number;
  /** The citizen hunting it, if any (one hunter per animal). */
  hunterId: number | null;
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
  const lists: Record<Species, number[]> = { deer: [], goat: [], boar: [], bird: [] };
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
    bySpecies: { deer: Int32Array.from(lists.deer), goat: Int32Array.from(lists.goat), boar: Int32Array.from(lists.boar), bird: Int32Array.from(lists.bird) },
    shore: Int32Array.from(shore),
  };
  habitatCache.set(world, habitat);
  return habitat;
}

/** How many herds of each species the land supports. */
export function herdTarget(world: WorldMap, species: Species): number {
  const h = habitatOf(world);
  const tiles = species === 'bird' ? h.shore.length * 3 : h.bySpecies[species].length;
  return Math.min(WILDLIFE.MAX_HERDS_PER_SPECIES, Math.floor(tiles / WILDLIFE.SPECIES[species].tilesPerHerd));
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
  const habitat = habitatOf(state.world);
  const tiles = species === 'bird' ? habitat.shore : habitat.bySpecies[species];
  if (tiles.length === 0) return false;
  const width = state.world.width;
  for (let attempt = 0; attempt < 30; attempt++) {
    const i = tiles[rng.int(0, tiles.length)] as number;
    const x = i % width;
    const y = (i - x) / width;
    if (hidden && !hidden(i)) continue;
    if (distanceToHalls(state, x, y) < WILDLIFE.SPAWN_MIN_HALL_DISTANCE) continue;
    if (species !== 'bird' && !animalCanStand(state, x + 0.5, y + 0.5)) continue;
    const herd: Herd = { id: w.nextId++, species, hx: x + 0.5, hy: y + 0.5, movedTick: tick };
    w.herds.push(herd);
    const [min, max] = WILDLIFE.SPECIES[species].herd;
    const n = rng.int(min, max + 1);
    for (let k = 0; k < n && w.animals.length < WILDLIFE.MAX_ANIMALS; k++) {
      const ax = herd.hx + rng.range(-1.2, 1.2);
      const ay = herd.hy + rng.range(-1.2, 1.2);
      const stand = species === 'bird' || animalCanStand(state, ax, ay);
      const px = stand ? ax : herd.hx;
      const py = stand ? ay : herd.hy;
      w.animals.push({ id: w.nextId++, species, herd: herd.id, x: px, y: py, prevX: px, prevY: py, tx: px, ty: py, mode: 'graze', modeTicks: rng.int(0, 120), hunterId: null });
    }
    return true;
  }
  return false;
}

/** No animals yet (filled in once the founding site is settled). */
export function emptyWildlifeState(): WildlifeState {
  return { animals: [], herds: [], nextId: 1, rng: 0, hunted: { deer: 0, goat: 0, boar: 0, bird: 0 } };
}

/** The wildlife of a new world: herds spread over their habitats, clear of the founding site. */
export function createWildlifeState(state: SimulationState, seed: number): WildlifeState {
  const w: WildlifeState = { animals: [], herds: [], nextId: 1, rng: (seed ^ 0x2f6b9a31) >>> 0, hunted: { deer: 0, goat: 0, boar: 0, bird: 0 } };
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

/** Can this animal be hunted right now? (Not while a bird is on the wing.) */
export function huntable(a: Animal): boolean {
  return !(a.species === 'bird' && a.mode === 'fly');
}

/** A hunter's quarry bolts (a near miss, or the hunter came too close). */
export function startle(state: SimulationState, a: Animal, fromX: number, fromY: number, rng: Rng): void {
  const dx = a.x - fromX;
  const dy = a.y - fromY;
  const d = Math.hypot(dx, dy) || 1;
  const run = a.species === 'bird' ? WILDLIFE.BIRD_LEG_TILES : 6;
  const angle = Math.atan2(dy / d, dx / d) + rng.range(-0.6, 0.6);
  const clampX = (v: number): number => Math.max(0.5, Math.min(state.world.width - 0.5, v));
  const clampY = (v: number): number => Math.max(0.5, Math.min(state.world.height - 0.5, v));
  a.tx = clampX(a.x + Math.cos(angle) * run);
  a.ty = clampY(a.y + Math.sin(angle) * run);
  a.mode = a.species === 'bird' ? 'fly' : 'flee';
  a.modeTicks = WILDLIFE.FLEE_TICKS;
}

/** A hunter takes the animal: it leaves the map and is counted. */
export function killAnimal(state: SimulationState, id: number): Animal | undefined {
  const w = state.wildlife;
  const k = w.animals.findIndex((a) => a.id === id);
  if (k < 0) return undefined;
  const [a] = w.animals.splice(k, 1);
  if (a) w.hunted[a.species]++;
  return a;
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

    for (const a of w.animals) {
      a.prevX = a.x;
      a.prevY = a.y;
      // A hunter who gave up (or is gone) no longer holds the animal.
      if (a.hunterId !== null && huntingNow.get(a.hunterId) !== a.id) a.hunterId = null;
      const spec = WILDLIFE.SPECIES[a.species];

      // Watch for people (staggered).
      if ((tick + a.id) % WILDLIFE.WATCH_INTERVAL_TICKS === 0 && a.mode !== 'flee' && !(a.species === 'bird' && a.mode === 'fly')) {
        for (let k = 0; k < people.length; k++) {
          // Its own hunter creeps up unnoticed; other hunters, stalking low, only up close.
          const q = quarry[k] as number;
          const radius = q === a.id ? 0 : q >= 0 ? 2 : spec.fleeRadius;
          const dx = (px[k] as number) - a.x;
          const dy = (py[k] as number) - a.y;
          if (radius > 0 && Math.abs(dx) < radius && Math.abs(dy) < radius && dx * dx + dy * dy < radius * radius) {
            startle(state, a, a.x + dx, a.y + dy, rng);
            break;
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
          a.tx = hx + rng.range(-WILDLIFE.ROAM_RADIUS, WILDLIFE.ROAM_RADIUS);
          a.ty = hy + rng.range(-WILDLIFE.ROAM_RADIUS, WILDLIFE.ROAM_RADIUS);
          a.mode = 'walk';
          break;
        }
        case 'walk':
        case 'flee':
        case 'fly': {
          if (a.mode === 'flee' || a.mode === 'fly') a.modeTicks--;
          const dx = a.tx - a.x;
          const dy = a.ty - a.y;
          const d = Math.hypot(dx, dy);
          const step = speed * dtSeconds;
          const flying = a.species === 'bird';
          const arrived = d <= step;
          const nx = arrived ? a.tx : a.x + (dx / d) * step;
          const ny = arrived ? a.ty : a.y + (dy / d) * step;
          if (!flying && !animalCanStand(state, nx, ny) && animalCanStand(state, a.x, a.y)) {
            // Blocked (water, a building): stop and graze; the next walk picks a new way.
            // (One caught where a building has since gone up may walk out.)
            a.mode = 'graze';
            a.modeTicks = between(rng, [10, 40]);
            break;
          }
          a.x = nx;
          a.y = ny;
          if (arrived || (a.mode === 'flee' && a.modeTicks <= 0)) {
            a.mode = 'graze';
            a.modeTicks = flying ? between(rng, WILDLIFE.PERCH_TICKS) : between(rng, WILDLIFE.GRAZE_TICKS);
          }
          break;
        }
      }
    }

    // Herds drift their home range now and then.
    for (const h of w.herds) {
      if (tick - h.movedTick < WILDLIFE.HOME_DRIFT_TICKS) continue;
      h.movedTick = tick;
      const nx = h.hx + rng.range(-WILDLIFE.ROAM_RADIUS, WILDLIFE.ROAM_RADIUS);
      const ny = h.hy + rng.range(-WILDLIFE.ROAM_RADIUS, WILDLIFE.ROAM_RADIUS);
      if (h.species === 'bird' || animalCanStand(state, nx, ny)) {
        h.hx = nx;
        h.hy = ny;
      }
    }

    if (tick % WILDLIFE.REGROW_INTERVAL_TICKS === 0) regrow(state, w, rng, tick, services);
    w.rng = rng.getState();
  }
}

/** Empty herds are forgotten, and missing ones return from beyond the realm's sight. */
function regrow(state: SimulationState, w: WildlifeState, rng: Rng, tick: number, services: SimServices): void {
  const alive = new Set(w.animals.map((a) => a.herd));
  w.herds = w.herds.filter((h) => alive.has(h.id));
  let added = 0;
  for (const species of ALL_SPECIES) {
    const have = w.herds.filter((h) => h.species === species).length;
    const target = herdTarget(state.world, species);
    for (let k = have; k < target && added < WILDLIFE.REGROW_HERDS_PER_CHECK; k++) {
      if (w.animals.length >= WILDLIFE.MAX_ANIMALS) return;
      if (spawnHerd(state, w, rng, species, tick, (i) => !services.visibility.isVisible(i))) added++;
    }
  }
}
