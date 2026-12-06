import { describe, expect, it } from 'vitest';
import { evaluateOptions } from '../ai';
import { HUNTING, WILDLIFE } from '../config/balance';
import { Simulation } from '../core/Simulation';
import { beginAction } from '../citizens/actions';
import { stageOf } from '../wellbeing/metrics';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import { ALL_SPECIES, animalCanStand, gameNear, herdTarget, speciesClass, type Animal, type Species } from '.';

const SEED = 'wildlife-tests';
const DAY_TICKS = 200;

function onLand(sim: Simulation, a: Animal): boolean {
  const t = sim.state.world.terrain[Math.floor(a.y) * sim.state.world.width + Math.floor(a.x)] as Terrain;
  return TERRAIN_INFO[t].walkable && !TERRAIN_INFO[t].isWater && t !== Terrain.River;
}

function isShore(sim: Simulation, a: Animal): boolean {
  const { world } = sim.state;
  const x = Math.floor(a.x);
  const y = Math.floor(a.y);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const t = world.terrain[(y + dy) * world.width + x + dx];
    if (t !== undefined && TERRAIN_INFO[t as Terrain].isWater) return true;
  }
  return false;
}

describe('wildlife', () => {
  it('halves carrying capacity with whole herds and a cap of 150 wild animals', () => {
    const sim = new Simulation({ seed: SEED });
    const world = { ...sim.state.world, terrain: sim.state.world.terrain.slice().fill(Terrain.Grassland) };
    expect(['deer', 'rabbit', 'sheep'].map((species) => herdTarget(world, species as Species))).toEqual([7, 6, 3]);
    expect(WILDLIFE.MAX_ANIMALS).toBe(150);
  });

  it('retires surplus herds out of sight while keeping visible animals', () => {
    const sim = new Simulation({ autoBuild: false, seed: SEED });
    sim.runTicks(WILDLIFE.REGROW_INTERVAL_TICKS - 1);
    const w = sim.state.wildlife;
    const width = sim.state.world.width;
    const visible = (x: number, y: number): boolean => sim.services.visibility.isVisible(Math.floor(y) * width + Math.floor(x));
    const sample = w.animals.find((a) => a.species === 'deer' && !visible(a.x, a.y))!;
    const site = sim.state.buildings[0]!.access!;
    const addHerd = (x: number, y: number): number => {
      const id = w.nextId++;
      w.herds.push({ id, species: sample.species, hx: x, hy: y, movedTick: sim.clock.tick });
      w.animals.push({ ...sample, id: w.nextId++, herd: id, x, y, prevX: x, prevY: y, tx: x, ty: y,
        mode: 'graze', modeTicks: 100, hunterId: null, handlerId: null, penId: null, via: null });
      return id;
    };
    const target = herdTarget(sim.state.world, sample.species);
    while (w.herds.filter((h) => h.species === sample.species).length < target) addHerd(sample.x, sample.y);
    const hidden = addHerd(sample.x, sample.y);
    const seen = addHerd(site.x + 0.5, site.y + 0.5);
    const hunted = w.hunted.deer;
    sim.runTicks(1);
    expect(w.animals.some((a) => a.herd === hidden)).toBe(false);
    expect(w.animals.some((a) => a.herd === seen)).toBe(true);
    expect(w.hunted.deer).toBe(hunted);
  });

  it('a new world has its herds and flocks, clear of the founding hall', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const w = sim.state.wildlife;
    const species = new Set(w.animals.map((a) => a.species));
    expect(species.has('bird')).toBe(true);
    expect([...species].filter((s) => s !== 'bird').length).toBeGreaterThanOrEqual(2);
    expect(w.animals.length).toBeLessThanOrEqual(WILDLIFE.MAX_ANIMALS);
    const hall = sim.state.buildings[0]!;
    for (const herd of w.herds) expect(Math.hypot(herd.hx - (hall.x + hall.width / 2), herd.hy - (hall.y + hall.height / 2))).toBeGreaterThanOrEqual(WILDLIFE.SPAWN_MIN_HALL_DISTANCE);
    for (const a of w.animals) if (a.species !== 'bird') expect(animalCanStand(sim.state, a.x, a.y)).toBe(true);
  });

  it('is deterministic for a seed', () => {
    const a = new Simulation({ autoBuild: true, seed: SEED });
    const b = new Simulation({ autoBuild: true, seed: SEED });
    a.runTicks(1500);
    b.runTicks(1500);
    expect(JSON.stringify(a.state.wildlife)).toBe(JSON.stringify(b.state.wildlife));
  }, 60_000);

  it('keeps land animals on land, and perched birds mostly by the water', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    let perched = 0;
    let byWater = 0;
    for (let k = 0; k < 40; k++) {
      sim.runTicks(50);
      for (const a of sim.state.wildlife.animals) {
        if (a.species !== 'bird') expect(onLand(sim, a)).toBe(true);
        else if (a.mode === 'graze') {
          perched++;
          if (isShore(sim, a)) byWater++;
        }
      }
    }
    expect(perched).toBeGreaterThan(20);
    expect(byWater / perched).toBeGreaterThan(0.5);
  }, 60_000);

  it('regrows only out of sight, up to the land’s carrying size', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const w = sim.state.wildlife;
    w.animals.length = 0;
    sim.runTicks(WILDLIFE.REGROW_INTERVAL_TICKS - (sim.clock.tick % WILDLIFE.REGROW_INTERVAL_TICKS) - 1);
    expect(w.animals.length).toBe(0);
    sim.runTicks(1);
    expect(w.animals.length).toBeGreaterThan(0);
    const width = sim.state.world.width;
    for (const herd of w.herds) expect(sim.services.visibility.isVisible(Math.floor(herd.hy) * width + Math.floor(herd.hx))).toBe(false);
    // Over time the herds come back, but no more than the caps allow.
    sim.runTicks(WILDLIFE.REGROW_INTERVAL_TICKS * 20);
    expect(w.herds.length).toBeGreaterThan(4);
    expect(w.animals.length).toBeLessThanOrEqual(WILDLIFE.MAX_ANIMALS);
  }, 60_000);

  it('a hunter takes game home as food', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(20);
    const hunter = sim.state.citizens.find((c) => stageOf(c) === 'adult')!;
    const w = sim.state.wildlife;
    // A deer strays close to the settlement.
    const spot = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2]].map(([dx, dy]) => ({ x: Math.floor(hunter.x) + dx! + 0.5, y: Math.floor(hunter.y) + dy! + 0.5 })).find((p) => animalCanStand(sim.state, p.x, p.y))!;
    const goat: Animal = { id: w.nextId++, species: 'deer', herd: -1, x: spot.x, y: spot.y, prevX: spot.x, prevY: spot.y, tx: spot.x, ty: spot.y, mode: 'graze', modeTicks: 400, hunterId: null, via: null, handlerId: null, penId: null };
    w.animals.push(goat);
    const ctx = { tick: sim.clock.tick, dtSeconds: 0.1, state: sim.state, rng: { next: () => 0.5, int: (a: number) => a, range: (a: number) => a, pick: <T>(x: readonly T[]) => x[0] as T, getState: () => 0, setState: () => {} }, services: sim.services, emit: () => {} };
    const before = hunter.stats.gathered.food;
    expect(beginAction(hunter, { kind: 'hunt', label: 'Hunt the deer', score: 1, category: 'food', animalId: goat.id }, ctx)).toBe(true);
    expect(goat.hunterId).toBe(hunter.id);
    // Three throws may all miss; the hunter tries again.
    for (let attempt = 0; attempt < 6 && w.hunted.deer === 0; attempt++) {
      if (attempt > 0 && !beginAction(hunter, { kind: 'hunt', label: 'Hunt the deer', score: 1, category: 'food', animalId: goat.id }, { ...ctx, tick: sim.clock.tick })) break;
      for (let t = 0; t < 600 && hunter.action.kind === 'hunt' && hunter.action.phase !== 'done'; t++) sim.runTicks(1);
    }
    expect(w.hunted.deer).toBe(1);
    expect(w.animals.some((a) => a.id === goat.id)).toBe(false);
    expect(hunter.stats.gathered.food - before).toBe(WILDLIFE.SPECIES.deer.food);
    expect(hunter.stats.game).toBe(1);
    expect(hunter.stats.gameThisSeason).toBe(1);
  });

  it('a claimed animal is not offered to a second hunter, and is freed when the hunt ends', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const [a, b] = sim.state.citizens.filter((c) => stageOf(c) === 'adult');
    const goat = sim.state.wildlife.animals.find((x) => x.species !== 'bird' && speciesClass(x.species) === 'game')!;
    const ctx = { tick: 0, dtSeconds: 0.1, state: sim.state, rng: { next: () => 0.5, int: (x: number) => x, range: (x: number) => x, pick: <T>(x: readonly T[]) => x[0] as T, getState: () => 0, setState: () => {} }, services: sim.services, emit: () => {} };
    expect(beginAction(a!, { kind: 'hunt', label: 'Hunt', score: 1, category: 'food', animalId: goat.id }, ctx)).toBe(true);
    expect(beginAction(b!, { kind: 'hunt', label: 'Hunt', score: 1, category: 'food', animalId: goat.id }, ctx)).toBe(false);
    a!.action.phase = 'done';
    sim.runTicks(1);
    expect(goat.hunterId).toBe(null);
  });

  it('across worlds there are six species in two classes, each on its own habitat, within its caps', () => {
    const seen = new Set<Species>();
    for (const seed of ['greenvale', 'stonebrook', 'ashford', SEED]) {
      const sim = new Simulation({ autoBuild: true, seed });
      const w = sim.state.wildlife;
      for (const species of ALL_SPECIES) {
        const herds = w.herds.filter((h) => h.species === species).length;
        expect(herds).toBeLessThanOrEqual(Math.max(herdTarget(sim.state.world, species), 0));
        const spec = WILDLIFE.SPECIES[species];
        expect(w.animals.filter((a) => a.species === species).length).toBeLessThanOrEqual(spec.maxHerds * spec.herd[1]);
      }
      for (const a of w.animals) {
        seen.add(a.species);
        if (a.species === 'bird') continue;
        const t = sim.state.world.terrain[Math.floor(a.y) * sim.state.world.width + Math.floor(a.x)] as number;
        // Spawned beside its herd's home, which lies on the species' habitat.
        const herd = w.herds.find((h) => h.id === a.herd)!;
        const ht = sim.state.world.terrain[Math.floor(herd.hy) * sim.state.world.width + Math.floor(herd.hx)] as number;
        expect((WILDLIFE.SPECIES[a.species].habitat as readonly number[]).includes(ht)).toBe(true);
        expect(TERRAIN_INFO[t as Terrain].walkable).toBe(true);
      }
      // No two herds of a kind crowd together.
      for (const h of w.herds) {
        for (const o of w.herds) {
          if (o === h || o.species !== h.species) continue;
          expect(Math.abs(o.hx - h.hx) >= WILDLIFE.HERD_SPACING || Math.abs(o.hy - h.hy) >= WILDLIFE.HERD_SPACING).toBe(true);
        }
      }
    }
    expect([...seen].sort()).toEqual([...ALL_SPECIES].sort());
    expect(speciesClass('sheep')).toBe('livestock');
    expect(speciesClass('goat')).toBe('livestock');
    expect(speciesClass('rabbit')).toBe('game');
  }, 120_000);

  it('rabbits are hard to hit but soon given up on; deer and boar are worth a long chase', () => {
    const { deer, rabbit, boar } = WILDLIFE.SPECIES;
    expect(rabbit.hit).toBeLessThan(deer.hit);
    expect(rabbit.chase).toBeLessThan(deer.chase);
    expect(rabbit.chase).toBeLessThan(boar.chase);
    for (const s of ALL_SPECIES) if (speciesClass(s) === 'livestock') expect(WILDLIFE.SPECIES[s].chase).toBe(0);
  });

  it('hunters spare a herd’s last animal unless food is critical, pass over thin herds, and value game less as the realm ages', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const w = sim.state.wildlife;
    const s = sim.state.settlements[0]!;
    const hunter = sim.state.citizens.find((c) => stageOf(c) === 'adult')!;
    const ctx = { tick: sim.clock.tick, dtSeconds: 0.1, state: sim.state, rng: { next: () => 0.5, int: (x: number) => x, range: (x: number) => x, pick: <T>(x: readonly T[]) => x[0] as T, getState: () => 0, setState: () => {} }, services: sim.services, emit: () => {} };
    const spots = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2], [3, 3], [-3, 3]]
      .map(([dx, dy]) => ({ x: Math.floor(hunter.x) + dx! + 0.5, y: Math.floor(hunter.y) + dy! + 0.5 }))
      .filter((p) => animalCanStand(sim.state, p.x, p.y) && sim.state.explored[Math.floor(p.y) * sim.state.world.width + Math.floor(p.x)] === 1);
    expect(spots.length).toBeGreaterThanOrEqual(4);
    const herdOf = (n: number): void => {
      w.animals = spots.slice(0, n).map((p) => ({ id: w.nextId++, species: 'deer' as const, herd: 9999, x: p.x, y: p.y, prevX: p.x, prevY: p.y, tx: p.x, ty: p.y, mode: 'graze' as const, modeTicks: 400, hunterId: null, via: null, handlerId: null, penId: null }));
    };
    const hunt = (tick: number) => evaluateOptions(hunter, { ...ctx, tick }).find((o) => o.key.startsWith('hunt'));
    let tick = ctx.tick;

    herdOf(1);
    expect(hunt(++tick)).toBeUndefined();
    const latest = s.metrics.latest;
    s.metrics.latest = { ...(latest as object), foodDays: 0 } as typeof latest;
    expect(hunt(++tick)).toBeDefined();
    s.metrics.latest = latest;

    herdOf(2);
    const thin = hunt(++tick)!.factors.game!;
    herdOf(4);
    const full = hunt(++tick)!.factors.game!;
    expect(thin / full).toBeCloseTo(Math.max(HUNTING.PLENTY_FLOOR, 1 / HUNTING.PLENTY_HERD), 2);

    sim.state.progress.age = 3;
    const later = hunt(++tick)!.factors.game!;
    expect(later / full).toBeCloseTo(HUNTING.AGE_FACTOR[2]! / HUNTING.AGE_FACTOR[0]!, 1);

    // The advisor's count sees the deer, never livestock.
    expect(gameNear(sim.state, hunter.x, hunter.y, 10).deer).toBe(4);
    w.animals.forEach((a) => Object.assign(a, { species: 'sheep' }));
    expect(gameNear(sim.state, hunter.x, hunter.y, 10).sheep).toBe(0);
  });

  it('livestock is never hunted', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const [a] = sim.state.citizens.filter((c) => stageOf(c) === 'adult');
    const w = sim.state.wildlife;
    const p = { x: a!.x, y: a!.y };
    const sheep: Animal = { id: w.nextId++, species: 'sheep', herd: -1, x: p.x, y: p.y, prevX: p.x, prevY: p.y, tx: p.x, ty: p.y, mode: 'graze', modeTicks: 400, hunterId: null, via: null, handlerId: null, penId: null };
    w.animals.push(sheep);
    const ctx = { tick: 0, dtSeconds: 0.1, state: sim.state, rng: { next: () => 0.5, int: (x: number) => x, range: (x: number) => x, pick: <T>(x: readonly T[]) => x[0] as T, getState: () => 0, setState: () => {} }, services: sim.services, emit: () => {} };
    expect(beginAction(a!, { kind: 'hunt', label: 'Hunt', score: 1, category: 'food', animalId: sheep.id }, ctx)).toBe(false);
    sim.runTicks(DAY_TICKS * 3);
    expect(w.hunted.sheep + w.hunted.goat).toBe(0);
    expect(sim.state.citizens.some((c) => c.action.kind === 'hunt' && speciesClass(w.animals.find((x) => x.id === c.action.hunt?.animalId)?.species ?? 'deer') === 'livestock')).toBe(false);
  }, 60_000);

  it('never stands in a building or in water, and walks round a building in its way', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'greenvale' });
    const { world } = sim.state;
    for (let k = 0; k < 60; k++) {
      sim.runTicks(50);
      for (const a of sim.state.wildlife.animals) if (a.species !== 'bird' && a.mode !== 'fly') expect(animalCanStand(sim.state, a.x, a.y) || sim.state.occupancy[Math.floor(a.y) * world.width + Math.floor(a.x)] !== 0).toBe(true);
    }
    // Every land animal is on land, and none ends a tick inside a building it walked into.
    for (const a of sim.state.wildlife.animals) {
      if (a.species === 'bird') continue;
      expect(onLand(sim, a)).toBe(true);
    }

    // A deer heading east with the hall square in its way goes round instead of stopping.
    // A building with open ground on both sides of one of its rows.
    let route: { b: (typeof sim.state.buildings)[number]; y: number } | null = null;
    for (const b of sim.state.buildings) {
      for (let row = 0; row < b.height && !route; row++) {
        const y = b.y + row + 0.5;
        if (animalCanStand(sim.state, b.x - 1.5, y) && animalCanStand(sim.state, b.x + b.width + 2.5, y)) route = { b, y };
      }
      if (route) break;
    }
    if (!route) throw new Error('no building to walk round');
    const hall = route.b;
    const y = route.y;
    const start = { x: hall.x - 1.5, y };
    const deer: Animal = { id: sim.state.wildlife.nextId++, species: 'deer', herd: -1, x: start.x, y: start.y, prevX: start.x, prevY: start.y, tx: hall.x + hall.width + 2.5, ty: y, mode: 'walk', modeTicks: 0, hunterId: null, via: null, handlerId: null, penId: null };
    sim.state.wildlife.animals.push(deer);
    // No one near to startle it.
    const saved = sim.state.citizens.map((c) => [c.x, c.y] as const);
    let furthest = deer.x;
    for (let t = 0; t < 160; t++) {
      for (const c of sim.state.citizens) {
        c.x = 1;
        c.y = 1;
      }
      sim.runTicks(1);
      if (deer.mode === 'walk') furthest = Math.max(furthest, deer.x);
      expect(sim.state.occupancy[Math.floor(deer.y) * world.width + Math.floor(deer.x)]).toBe(0);
    }
    sim.state.citizens.forEach((c, k) => {
      c.x = saved[k]![0];
      c.y = saved[k]![1];
    });
    expect(furthest).toBeGreaterThan(hall.x + hall.width);
  }, 120_000);
});
