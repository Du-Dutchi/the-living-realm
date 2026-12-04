import { describe, expect, it } from 'vitest';
import { BuildingStage, createBuilding, findAccessTile, stampFootprint, type Building } from '../buildings';
import { abandonAction, beginAction } from '../citizens/actions';
import type { Citizen } from '../citizens/types';
import { RANCH, TIME, WILDLIFE } from '../config/balance';
import { createRng } from '../core/rng';
import { Simulation } from '../core/Simulation';
import { slaughterWanted } from '../economy';
import { createSave, loadSave } from '../persistence';
import { chooseSite, createSiteContext } from '../planning';
import { buildingView } from '../planning/placement';
import { stageOf } from '../wellbeing/metrics';
import { isWalkable } from '../world/WorldMap';
import { animalCanStand, collectable, penAnimal, ranchCapacity, ranchUse, slaughterOne, type Animal, type Species } from '.';

const DAY = TIME.TICKS_PER_DAY;
const SEED = 'ranch-tests';

/** Builds and finishes a ranch on the best site. */
function addRanch(sim: Simulation): Building {
  const s = sim.state.settlements[0];
  if (!s) throw new Error('no settlement');
  const ctx = createSiteContext(sim.state, sim.services.analysis, s.id);
  const site = ctx ? chooseSite(ctx, 'ranch', createRng(5)) : null;
  if (!site) throw new Error('no ranch site');
  const b = createBuilding({ id: sim.state.nextEntityId++, type: 'ranch', settlementId: s.id, centre: site.centre, stage: BuildingStage.Operating, tick: 0, reason: 'test', priority: 1 });
  stampFootprint(sim.state.occupancy, sim.state.world.width, sim.state.world.height, b);
  b.access = findAccessTile(b, (x, y) => isWalkable(sim.state.world, x, y), sim.state.occupancy, sim.state.world.width);
  sim.state.buildings.push(b);
  return b;
}

/** Puts `n` wild animals of a species in a new herd on open ground a few tiles from a point. */
function addFlock(sim: Simulation, species: Species, n: number, near: { x: number; y: number }): Animal[] {
  const w = sim.state.wildlife;
  const herd = { id: w.nextId++, species, hx: near.x, hy: near.y, movedTick: sim.clock.tick };
  w.herds.push(herd);
  const out: Animal[] = [];
  for (let r = 3; r < 15 && out.length < n; r++) {
    for (let dx = -r; dx <= r && out.length < n; dx += 2) {
      for (const dy of [-r, r]) {
        if (out.length >= n) break;
        const x = Math.floor(near.x) + dx + 0.5;
        const y = Math.floor(near.y) + dy + 0.5;
        if (!animalCanStand(sim.state, x, y)) continue;
        const a: Animal = { id: w.nextId++, species, herd: herd.id, x, y, prevX: x, prevY: y, tx: x, ty: y, mode: 'graze', modeTicks: 400, hunterId: null, via: null, handlerId: null, penId: null };
        w.animals.push(a);
        out.push(a);
      }
    }
  }
  if (out.length < n) throw new Error('no room for the flock');
  return out;
}

/** Shuts `n` new animals straight into a ranch. */
function fillPen(sim: Simulation, ranch: Building, species: Species, n: number): Animal[] {
  if (!ranch.access) throw new Error('no access');
  const flock = addFlock(sim, species, n, ranch.access);
  for (const a of flock) penAnimal(a, ranch, () => 0.5);
  return flock;
}

function adults(sim: Simulation): Citizen[] {
  return sim.state.citizens.filter((c) => stageOf(c) === 'adult');
}

function ctxOf(sim: Simulation) {
  return { tick: sim.clock.tick, dtSeconds: 0.1, state: sim.state, rng: { next: () => 0.5, int: (a: number) => a, range: (a: number) => a, pick: <T>(x: readonly T[]) => x[0] as T, getState: () => 0, setState: () => {} }, services: sim.services, emit: () => {} };
}

/** Gives an animal to citizen `c` to collect, taking it from anyone the AI had already sent. */
function claimFor(sim: Simulation, c: Citizen, a: Animal, ranch: Building): boolean {
  const other = sim.state.citizens.find((x) => x.id === a.handlerId && x.id !== c.id);
  if (other) {
    abandonAction(other, sim.state);
    other.action.phase = 'done';
    if (a.mode === 'led') a.mode = 'graze';
    a.penId = null;
  }
  return beginAction(c, collect(a.id, ranch.id), ctxOf(sim));
}

/** Freed by `gone`: not held by them, and if no one else took it, wild again. */
function freedFrom(a: Animal, gone: Citizen): void {
  expect(a.handlerId).not.toBe(gone.id);
  if (a.handlerId === null) {
    expect(a.penId).toBe(null);
    expect(a.mode === 'led' || a.mode === 'penned').toBe(false);
  }
}

const collect = (animalId: number, ranchId: number) => ({ kind: 'collect' as const, label: 'Bring it in', score: 1, category: 'food' as const, animalId, ranchId });

describe('ranches', () => {
  it('fill without player input: citizens bring in nearby livestock, never past capacity, one handler per animal', () => {
    const sim = new Simulation({ seed: SEED });
    const ranch = addRanch(sim);
    if (!ranch.access) throw new Error('no access');
    addFlock(sim, 'sheep', 4, ranch.access);
    addFlock(sim, 'goat', 4, ranch.access);
    const cap = ranchCapacity(ranch);
    for (let t = 0; t < DAY * 8 && ranchUse(sim.state, ranch.id).penned < cap; t += 20) {
      sim.runTicks(20);
      const use = ranchUse(sim.state, ranch.id);
      expect(use.penned + use.coming).toBeLessThanOrEqual(cap);
      const handled = sim.state.citizens.filter((c) => c.action.kind === 'collect').map((c) => c.action.collect?.animalId);
      expect(new Set(handled).size).toBe(handled.length);
      for (const a of sim.state.wildlife.animals) if (a.handlerId !== null) expect(sim.state.citizens.find((c) => c.id === a.handlerId)?.action.collect?.animalId).toBe(a.id);
    }
    const use = ranchUse(sim.state, ranch.id);
    expect(use.penned).toBeGreaterThanOrEqual(4);
    expect(sim.state.citizens.reduce((n, c) => n + c.stats.herded, 0)).toBeGreaterThanOrEqual(use.penned);
    // Penned animals stay inside the fence.
    for (const a of sim.state.wildlife.animals.filter((x) => x.penId === ranch.id && x.mode === 'penned')) {
      expect(a.x).toBeGreaterThanOrEqual(ranch.x);
      expect(a.x).toBeLessThanOrEqual(ranch.x + ranch.width);
      expect(a.y).toBeGreaterThanOrEqual(ranch.y);
      expect(a.y).toBeLessThanOrEqual(ranch.y + ranch.height);
    }
  }, 120_000);

  it('a second citizen cannot claim the same animal, and claims stop at the last free place', () => {
    const sim = new Simulation({ seed: SEED });
    const ranch = addRanch(sim);
    fillPen(sim, ranch, 'sheep', ranchCapacity(ranch) - 1);
    const [x, y] = addFlock(sim, 'goat', 2, ranch.access!);
    const [a, b] = adults(sim);
    const ctx = ctxOf(sim);
    expect(beginAction(a!, collect(x!.id, ranch.id), ctx)).toBe(true);
    expect(x!.handlerId).toBe(a!.id);
    expect(beginAction(b!, collect(x!.id, ranch.id), ctx)).toBe(false);
    // The pen is now spoken for: penned plus the one coming fill it.
    expect(beginAction(b!, collect(y!.id, ranch.id), ctx)).toBe(false);
    expect(collectable(y!)).toBe(true);
    // Penned animals and game can't be collected.
    const penned = sim.state.wildlife.animals.find((q) => q.penId === ranch.id && q.mode === 'penned')!;
    expect(collectable(penned)).toBe(false);
  });

  it('slaughters only when food runs short, keeps breeding stock unless food is critical, and yields the species’ food', () => {
    const sim = new Simulation({ seed: SEED });
    const ranch = addRanch(sim);
    fillPen(sim, ranch, 'sheep', 4);
    const s = sim.state.settlements[0]!;
    s.stockpile.food = 10_000;
    expect(slaughterWanted(sim.state, ranch)).toBe(false);
    s.stockpile.food = 0.5;
    expect(slaughterWanted(sim.state, ranch)).toBe(true);
    expect(slaughterOne(sim.state, ranch.id)).toBe(WILDLIFE.SPECIES.sheep.food);
    expect(sim.state.wildlife.slaughtered.sheep).toBe(1);
    expect(ranchUse(sim.state, ranch.id).penned).toBe(3);
    expect(slaughterOne(sim.state, ranch.id + 99_999)).toBe(0);
    // Plenty again: no butchering job.
    s.stockpile.food = 10_000;
    sim.runTicks(50);
    expect(sim.state.board.tasks.some((t) => t.kind === 'operate' && t.buildingId === ranch.id)).toBe(false);
  });

  it('the realm butchers when hungry: a job is posted, a citizen slaughters, and the pen keeps its breeding stock', () => {
    const sim = new Simulation({ seed: SEED });
    const ranch = addRanch(sim);
    fillPen(sim, ranch, 'goat', 5);
    const s = sim.state.settlements[0]!;
    // Short of food, but not critical.
    let posted = false;
    for (let t = 0; t < DAY * 3 && sim.state.wildlife.slaughtered.goat < 3; t += 10) {
      s.stockpile.food = Math.max(1, s.stockpile.food);
      const need = sim.state.citizens.length;
      s.stockpile.food = Math.min(s.stockpile.food, need * 2.5);
      sim.runTicks(10);
      posted ||= sim.state.board.tasks.some((k) => k.kind === 'operate' && k.buildingId === ranch.id);
      expect(ranchUse(sim.state, ranch.id).penned).toBeGreaterThanOrEqual(RANCH.KEEP);
    }
    expect(posted).toBe(true);
    expect(sim.state.wildlife.slaughtered.goat).toBeGreaterThanOrEqual(1);
  }, 120_000);

  it('lets an animal go when its handler gives up, vanishes or runs out of time; a demolished ranch sets its flock free', () => {
    const sim = new Simulation({ seed: SEED });
    const ranch = addRanch(sim);
    const flock = addFlock(sim, 'sheep', 3, ranch.access!);
    const [a, b, c] = adults(sim);

    // Interrupted mid-lead: the animal is let go where it stands, as wild livestock.
    const s0 = flock[0]!;
    expect(claimFor(sim, a!, s0, ranch)).toBe(true);
    s0.mode = 'led';
    abandonAction(a!, sim.state);
    expect(s0.handlerId).toBe(null);
    a!.action.phase = 'done';
    sim.runTicks(1);
    freedFrom(s0, a!);

    // The handler is gone: the sweep frees the animal.
    const s1 = flock[1]!;
    expect(claimFor(sim, b!, s1, ranch)).toBe(true);
    s1.mode = 'led';
    sim.state.citizens.splice(sim.state.citizens.indexOf(b!), 1);
    sim.runTicks(1);
    freedFrom(s1, b!);

    // Out of time (an unreachable animal): the job ends and the claim is dropped.
    const s2 = flock[2]!;
    expect(claimFor(sim, c!, s2, ranch)).toBe(true);
    c!.action = { ...c!.action, startedTick: sim.clock.tick - RANCH.MAX_TICKS - 1 };
    sim.runTicks(1);
    freedFrom(s2, c!);

    // Demolished: every penned animal goes back to the wild, on open ground.
    const penned = fillPen(sim, ranch, 'goat', 3);
    expect(sim.demolishBuilding(ranch.id).ok).toBe(true);
    for (let t = 0; t < DAY * 4 && sim.state.buildings.some((x) => x.id === ranch.id); t += 20) sim.runTicks(20);
    sim.runTicks(2);
    for (const g of penned) {
      const live = sim.state.wildlife.animals.find((x) => x.id === g.id)!;
      expect(live.penId).toBe(null);
      expect(live.mode).not.toBe('penned');
      expect(animalCanStand(sim.state, live.x, live.y)).toBe(true);
      expect(sim.state.wildlife.herds.some((h) => h.id === live.herd)).toBe(true);
    }
  }, 120_000);

  it('a game saved mid-lead loads and carries on exactly; a format 4 game loads with empty pens', () => {
    const sim = new Simulation({ seed: SEED });
    const ranch = addRanch(sim);
    addFlock(sim, 'sheep', 4, ranch.access!);
    let led = false;
    for (let t = 0; t < DAY * 4 && !led; t += 5) {
      sim.runTicks(5);
      led = sim.state.wildlife.animals.some((a) => a.mode === 'led');
    }
    expect(led).toBe(true);
    const loaded = loadSave(JSON.parse(JSON.stringify(createSave(sim, 'test', '2026-12-04T00:00:00.000Z'))));
    sim.runTicks(DAY);
    loaded.runTicks(DAY);
    expect(loaded.state.wildlife).toEqual(sim.state.wildlife);
    expect(loaded.state.citizens).toEqual(sim.state.citizens);

    // Format 4: no handlers, pens or slaughter counts.
    const old = new Simulation({ seed: SEED }).exportState() as unknown as { state: { wildlife: { animals: Array<Record<string, unknown>>; slaughtered?: unknown }; citizens: Array<{ stats: Record<string, unknown> }> }; tick: number; rng: number };
    for (const a of old.state.wildlife.animals) {
      delete a.handlerId;
      delete a.penId;
    }
    delete old.state.wildlife.slaughtered;
    for (const c of old.state.citizens) delete c.stats.herded;
    const four = new Simulation({ seed: SEED });
    four.importState(old.state, old.tick, old.rng);
    expect(four.state.wildlife.animals.every((a) => a.handlerId === null && a.penId === null)).toBe(true);
    expect(four.state.wildlife.slaughtered).toMatchObject({ sheep: 0, goat: 0 });
    expect(four.state.citizens.every((c) => c.stats.herded === 0)).toBe(true);
    four.runTicks(DAY);
  }, 120_000);

  it('the inspector shows who is in the pen and who is on the way', () => {
    const sim = new Simulation({ seed: SEED });
    const ranch = addRanch(sim);
    fillPen(sim, ranch, 'sheep', 2);
    fillPen(sim, ranch, 'goat', 1);
    const [x] = addFlock(sim, 'goat', 1, ranch.access!);
    expect(beginAction(adults(sim)[0]!, collect(x!.id, ranch.id), ctxOf(sim))).toBe(true);
    const info = buildingView(sim.state, ranch.id)?.ranch;
    expect(info?.occupancy).toBe(`3 / ${ranchCapacity(ranch)} (1 goat, 2 sheep)`);
    expect(info?.coming).toBe(1);
    expect(info?.slaughter).toMatch(/slaughtered/);
    // Other buildings have no pen.
    expect(buildingView(sim.state, sim.state.buildings[0]!.id)?.ranch).toBe(null);
  });
});
