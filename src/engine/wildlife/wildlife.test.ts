import { describe, expect, it } from 'vitest';
import { WILDLIFE } from '../config/balance';
import { Simulation } from '../core/Simulation';
import { beginAction } from '../citizens/actions';
import { stageOf } from '../wellbeing/metrics';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import { animalCanStand, type Animal } from '.';

const SEED = 'wildlife-tests';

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
  it('a new world has deer, goats, boar and birds, clear of the founding hall', () => {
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
    // A goat strays close to the settlement.
    const spot = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2]].map(([dx, dy]) => ({ x: Math.floor(hunter.x) + dx! + 0.5, y: Math.floor(hunter.y) + dy! + 0.5 })).find((p) => animalCanStand(sim.state, p.x, p.y))!;
    const goat: Animal = { id: w.nextId++, species: 'goat', herd: -1, x: spot.x, y: spot.y, prevX: spot.x, prevY: spot.y, tx: spot.x, ty: spot.y, mode: 'graze', modeTicks: 400, hunterId: null };
    w.animals.push(goat);
    const ctx = { tick: sim.clock.tick, dtSeconds: 0.1, state: sim.state, rng: { next: () => 0.5, int: (a: number) => a, range: (a: number) => a, pick: <T>(x: readonly T[]) => x[0] as T, getState: () => 0, setState: () => {} }, services: sim.services, emit: () => {} };
    const before = hunter.stats.gathered.food;
    expect(beginAction(hunter, { kind: 'hunt', label: 'Hunt the goat', score: 1, category: 'food', animalId: goat.id }, ctx)).toBe(true);
    expect(goat.hunterId).toBe(hunter.id);
    for (let t = 0; t < 600 && hunter.action.kind === 'hunt' && hunter.action.phase !== 'done'; t++) sim.runTicks(1);
    expect(w.hunted.goat).toBe(1);
    expect(w.animals.some((a) => a.id === goat.id)).toBe(false);
    expect(hunter.stats.gathered.food - before).toBe(WILDLIFE.SPECIES.goat.meat);
  });

  it('a claimed animal is not offered to a second hunter, and is freed when the hunt ends', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const [a, b] = sim.state.citizens.filter((c) => stageOf(c) === 'adult');
    const goat = sim.state.wildlife.animals.find((x) => x.species !== 'bird')!;
    const ctx = { tick: 0, dtSeconds: 0.1, state: sim.state, rng: { next: () => 0.5, int: (x: number) => x, range: (x: number) => x, pick: <T>(x: readonly T[]) => x[0] as T, getState: () => 0, setState: () => {} }, services: sim.services, emit: () => {} };
    expect(beginAction(a!, { kind: 'hunt', label: 'Hunt', score: 1, category: 'food', animalId: goat.id }, ctx)).toBe(true);
    expect(beginAction(b!, { kind: 'hunt', label: 'Hunt', score: 1, category: 'food', animalId: goat.id }, ctx)).toBe(false);
    a!.action.phase = 'done';
    sim.runTicks(1);
    expect(goat.hunterId).toBe(null);
  });
});
