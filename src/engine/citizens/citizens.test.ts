import { beforeAll, describe, expect, it } from 'vitest';
import { evaluateOptions } from '../ai';
import { NEEDS, SETTLERS, TASKS } from '../config/balance';
import { Simulation } from '../core/Simulation';
import type { TickContext } from '../core/types';
import { ResourceType } from '../resources';
import { claimTask, createTaskBoard, postTask, releaseAllFor, releaseTask } from '../tasks';
import { Terrain } from '../world/terrain';
import { harvestTile } from '../world/mutate';
import type { Citizen } from './types';
import { POLICY_IDS, targetMultipliers, type PolicyId } from '../policies';

/** Set a slider and skip the gradual easing (tests that aren't about easing). */
function setPolicyNow(sim: Simulation, id: PolicyId, value: number): void {
  sim.setPolicy(id, value);
  Object.assign(sim.state.policies.effective, targetMultipliers(sim.state.policies.values));
  for (const s of sim.state.settlements) Object.assign(s.policy.effective, targetMultipliers(s.policy.values));
}

const DAY = 200;
const SEED = 'citizen-tests';

/** A tick context for calling AI functions directly in tests. */
function ctxOf(sim: Simulation): TickContext {
  return {
    tick: sim.clock.tick,
    dtSeconds: 0.1,
    state: sim.state,
    rng: { next: () => 0.5, int: (a) => a, range: (a) => a, pick: (x) => x[0] as never, getState: () => 0, setState: () => {} },
    services: sim.services,
    emit: () => {},
  };
}

function storageOf(sim: Simulation) {
  const access = sim.state.buildings[0]?.access;
  if (!access) throw new Error('hall has no access tile');
  return access;
}

describe('founding settlers', () => {
  const sim = new Simulation({ autoBuild: true, seed: SEED });
  const settlers = sim.state.citizens;

  it('creates 12 adults with unique ids and names', () => {
    expect(settlers).toHaveLength(SETTLERS.COUNT);
    expect(new Set(settlers.map((c) => c.id)).size).toBe(12);
    expect(new Set(settlers.map((c) => c.name)).size).toBe(12);
    expect(new Set(settlers.map((c) => c.name.split(' ')[0])).size).toBe(12);
  });

  it('gives each settler the full set of individual attributes', () => {
    const hall = sim.state.buildings[0];
    for (const c of settlers) {
      expect(c.age).toBeGreaterThanOrEqual(SETTLERS.AGE_MIN);
      expect(c.age).toBeLessThanOrEqual(SETTLERS.AGE_MAX);
      expect(c.speed).toBeGreaterThanOrEqual(SETTLERS.SPEED_MIN);
      expect(c.speed).toBeLessThanOrEqual(SETTLERS.SPEED_MAX);
      for (const v of [c.hunger, c.energy, c.health, c.happiness]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
      expect(Object.keys(c.skills).sort()).toEqual(['building', 'crafting', 'farming', 'foraging', 'learning', 'mining', 'scouting', 'woodcutting']);
      expect(c.homeId).toBe(hall?.id);
      expect(c.inventory).toEqual({ good: null, amount: 0, capacity: SETTLERS.CARRY_CAPACITY, forBuilding: null });
      expect(c.occupation).toBe('settler');
      expect(c.action.kind).toBe('idle');
      // Arrive at the hall door.
      expect(Math.hypot(c.x - (storageOf(sim).x + 0.5), c.y - (storageOf(sim).y + 0.5))).toBeLessThan(3);
    }
  });
});

describe('task board reservations', () => {
  it('lets only one citizen hold a task at a time', () => {
    const board = createTaskBoard();
    const task = postTask(board, { category: 'wood', settlementId: 1, tileIndex: 5, x: 5, y: 0, tick: 0 });
    expect(claimTask(board, task.id, 10)).toBe(true);
    expect(claimTask(board, task.id, 11)).toBe(false);
    expect(claimTask(board, task.id, 10)).toBe(true); // re-claim own task is fine
    releaseTask(board, task.id, 11); // not the holder: no effect
    expect(task.reservedBy).toBe(10);
    releaseTask(board, task.id, 10);
    expect(claimTask(board, task.id, 11)).toBe(true);
    releaseAllFor(board, 11);
    expect(task.reservedBy).toBeNull();
  });

  it('never posts two tasks on one tile, and only on explored tiles near storage', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY);
    const { board, explored, world } = sim.state;
    // Jobs at a building (scholars at the hall) share its door; field tasks never share a tile.
    const tiles = board.tasks.filter((t) => t.kind !== 'operate').map((t) => t.tileIndex);
    expect(new Set(tiles).size).toBe(tiles.length);
    const storage = storageOf(sim);
    // Gathering only (scout tasks deliberately point at the unexplored frontier).
    for (const t of board.tasks.filter((x) => x.kind !== 'scout' && x.kind !== 'operate')) {
      expect(explored[t.tileIndex]).toBe(1);
      expect(Math.hypot(t.x - storage.x, t.y - storage.y)).toBeLessThanOrEqual(TASKS.WORK_RADIUS);
      expect(world.resourceAmount[t.tileIndex]).toBeGreaterThan(0);
    }
    for (const category of ['food', 'wood', 'stone'] as const) {
      expect(board.tasks.filter((t) => t.category === category).length).toBeLessThanOrEqual(TASKS.MAX_OPEN[category]);
    }
  });

  it('keeps reservations consistent: one holder per task, holder is actually working it', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    for (let tick = 0; tick < DAY * 3; tick++) {
      sim.runTicks(1);
      const holders = new Map<number, number>();
      for (const c of sim.state.citizens) {
        if (c.action.taskId === null || c.action.phase === 'done') continue;
        expect(holders.has(c.action.taskId), `task ${c.action.taskId} held twice`).toBe(false);
        holders.set(c.action.taskId, c.id);
      }
      for (const t of sim.state.board.tasks) {
        if (t.reservedBy !== null) expect(holders.get(t.id)).toBe(t.reservedBy);
      }
    }
  });

  it('never offers a citizen a task reserved by someone else', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY);
    const [a, b] = sim.state.citizens as [Citizen, Citizen];
    const task = sim.state.board.tasks[0];
    if (!task) throw new Error('no tasks posted');
    task.reservedBy = a.id;
    const offered = evaluateOptions(b, ctxOf(sim)).map((o) => o.key);
    expect(offered).not.toContain(`work:${task.id}`);
    task.reservedBy = null;
  });
});

describe('gathering', () => {
  let sim: Simulation;
  let before: { wood: number; stone: number; timber: number };

  beforeAll(() => {
    sim = new Simulation({ autoBuild: true, seed: SEED });
    // Gathering on its own: no game about to lure hunters on one-off chases (wildlife.test.ts covers hunting).
    sim.state.wildlife.animals.length = 0;
    const { world } = sim.state;
    let timber = 0;
    for (let i = 0; i < world.resource.length; i++) if (world.resource[i] === ResourceType.Timber) timber += world.resourceAmount[i] as number;
    before = { wood: sim.state.settlements[0]?.stockpile.wood ?? 0, stone: sim.state.settlements[0]?.stockpile.stone ?? 0, timber };
  });

  it('works at the site and deposits at storage — physically, tick by tick', () => {
    const storage = storageOf(sim);
    for (let tick = 0; tick < DAY * 4; tick++) {
      sim.runTicks(1);
      for (const c of sim.state.citizens) {
        const tx = Math.floor(c.x);
        const ty = Math.floor(c.y);
        if (c.action.kind === 'work' && c.action.phase === 'working') {
          expect([tx, ty]).toEqual([c.action.targetX, c.action.targetY]);
        }
        if (c.action.phase === 'depositing') expect([tx, ty]).toEqual([storage.x, storage.y]);
      }
    }
  });

  it('fills communal storage with wood, stone and food', () => {
    const stock = sim.state.settlements[0]?.stockpile;
    expect(stock?.wood).toBeGreaterThan(before.wood);
    expect(stock?.stone).toBeGreaterThan(before.stone);
    const gatheredFood = sim.state.citizens.reduce((n, c) => n + c.stats.gathered.food, 0);
    expect(gatheredFood).toBeGreaterThan(0);
    expect(sim.state.citizens.reduce((n, c) => n + c.stats.trips, 0)).toBeGreaterThan(10);
  });

  it('depletes the world resources it harvested', () => {
    const { world } = sim.state;
    let timber = 0;
    for (let i = 0; i < world.resource.length; i++) if (world.resource[i] === ResourceType.Timber) timber += world.resourceAmount[i] as number;
    const woodGathered = sim.state.citizens.reduce((n, c) => n + c.stats.gathered.wood, 0);
    expect(timber).toBeLessThan(before.timber);
    // Everything gathered left the forest (carried wood may not be deposited yet).
    expect(before.timber - timber).toBeGreaterThanOrEqual(woodGathered);
  });

  it('reuses cached paths for repeated trips instead of re-searching', () => {
    // Two more days of the same trips: repeat journeys are where the cache pays.
    // Game regrows near the realm; keep it away so no chase (a fresh search each time) muddies the count.
    for (let t = 0; t < DAY * 2; t += 50) {
      sim.state.wildlife.animals.length = 0;
      sim.runTicks(50);
    }
    const { searches, cacheHits } = sim.services.paths.stats;
    expect(cacheHits).toBeGreaterThan(searches);
  });

  it('explores beyond the starting area', () => {
    const revealed = sim.state.citizens.reduce((n, c) => n + c.stats.tilesExplored, 0);
    expect(revealed).toBeGreaterThan(0);
  });
});

describe('survival behaviour', () => {
  it('drops work to eat when hunger becomes critical, and recovers', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(60);
    const c = sim.state.citizens.find((x) => x.action.kind === 'work');
    if (!c) throw new Error('no worker found');
    const taskId = c.action.taskId;
    const foodBefore = sim.state.settlements[0]?.stockpile.food ?? 0;
    c.hunger = 90;
    sim.runTicks(1);
    expect(c.action.kind).toBe('eat');
    expect(c.lastDecision?.reason).toMatch(/critical/i);
    // The abandoned task went back to the board.
    const task = sim.state.board.tasks.find((t) => t.id === taskId);
    if (task) expect(task.reservedBy).not.toBe(c.id);
    sim.runTicks(DAY);
    expect(c.hunger).toBeLessThan(40);
    expect(sim.state.settlements[0]?.stockpile.food ?? 0).toBeLessThan(foodBefore + 200);
    expect(c.stats.mealsEaten).toBeGreaterThan(0);
  });

  it('rests when exhausted, even with work available', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(60);
    const c = sim.state.citizens[0] as Citizen;
    c.energy = NEEDS.CRITICAL_ENERGY - 5;
    c.hunger = 0;
    sim.runTicks(1);
    expect(c.action.kind).toBe('rest');
    let rested = false;
    for (let i = 0; i < DAY * 2 && !rested; i++) {
      sim.runTicks(1);
      rested = c.energy >= NEEDS.RESTED_ENERGY - 1;
    }
    expect(rested).toBe(true);
  });

  it('forages wild food directly when storage is empty', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const settlement = sim.state.settlements[0];
    if (!settlement) throw new Error('no settlement');
    settlement.stockpile.food = 0;
    const c = sim.state.citizens[0] as Citizen;
    c.hunger = 85;
    sim.runTicks(1);
    expect(c.action.kind).toBe('forage_eat');
    for (let i = 0; i < DAY && c.hunger > 50; i++) sim.runTicks(1);
    expect(c.hunger).toBeLessThan(50);
  });

  it('policy cannot suppress survival: eating still wins with every policy at zero', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    for (const id of POLICY_IDS) setPolicyNow(sim, id, 0);
    const c = sim.state.citizens[0] as Citizen;
    c.hunger = 90;
    sim.runTicks(1);
    expect(c.action.kind).toBe('eat');
  });

  it('starves to death without food, releasing its task and announcing the death', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const deaths: string[] = [];
    sim.events.on('citizenDied', (e) => deaths.push(e.cause));
    const c = sim.state.citizens[0] as Citizen;
    c.hunger = 100;
    c.health = 0.05;
    sim.runTicks(1);
    expect(sim.state.citizens.includes(c)).toBe(false);
    expect(deaths).toEqual(['starvation']);
    expect(sim.state.board.tasks.some((t) => t.reservedBy === c.id)).toBe(false);
  });
});

describe('policy and stability', () => {
  it('a policy at zero means its labour is never worked', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    setPolicyNow(sim, 'resource_gathering', 0);
    sim.runTicks(DAY * 3);
    expect(sim.state.settlements[0]?.stockpile.wood).toBe(0);
    expect(sim.state.settlements[0]?.stockpile.stone).toBe(0);
    expect(sim.state.citizens.every((c) => c.stats.gathered.wood === 0 && c.stats.gathered.stone === 0)).toBe(true);
  });

  it('emphasising a policy shifts labour towards it', () => {
    const run = (food: number, resources: number) => {
      const sim = new Simulation({ autoBuild: true, seed: SEED });
      setPolicyNow(sim, 'food_production', food);
      setPolicyNow(sim, 'resource_gathering', resources);
      sim.runTicks(DAY * 3);
      const sum = (g: 'food' | 'wood' | 'stone'): number => sim.state.citizens.reduce((n, c) => n + c.stats.gathered[g], 0);
      return { food: sum('food'), resources: sum('wood') + sum('stone') };
    };
    const foodFirst = run(100, 20);
    const resourcesFirst = run(20, 100);
    expect(foodFirst.food).toBeGreaterThan(resourcesFirst.food);
    expect(resourcesFirst.resources).toBeGreaterThan(foodFirst.resources);
  });

  it('citizens commit to activities instead of flip-flopping', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 4);
    const switches = sim.state.citizens.map((c) => c.stats.switches);
    const mean = switches.reduce((a, b) => a + b, 0) / switches.length;
    expect(mean).toBeLessThan(4); // a handful over four days
    expect(Math.max(...switches)).toBeLessThan(10);
  });

  it('every citizen ends up with a reasoned decision on record', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY);
    for (const c of sim.state.citizens) {
      expect(c.lastDecision).not.toBeNull();
      expect(c.lastDecision?.options.length).toBeGreaterThan(0);
    }
    const view = sim.getCitizenView(sim.state.citizens[0]?.id ?? -1);
    expect(view?.decision?.reason).toBeTruthy();
  });
});

describe('world harvesting', () => {
  it('clears a forest tile to grassland when its last timber is taken', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const { world } = sim.state;
    const i = world.resource.findIndex((r) => r === ResourceType.Timber);
    const revision = sim.state.mapRevision;
    const amount = world.resourceAmount[i] as number;
    expect(harvestTile(sim.state, i, 5)).toBe(5);
    expect(harvestTile(sim.state, i, 1e6)).toBe(amount - 5);
    expect(world.resource[i]).toBe(ResourceType.None);
    expect(world.terrain[i]).toBe(Terrain.Grassland);
    expect(world.moveCost[i]).toBe(1);
    expect(sim.state.mapRevision).toBeGreaterThan(revision);
    expect(harvestTile(sim.state, i, 1)).toBe(0);
  });
});
