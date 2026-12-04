import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, BuildingStage, bedsOf, createBuilding, findAccessTile, levelFromHistory, rateOf, stampFootprint, storageOf, upgradeCost, type Building, type BuildingType } from '.';
import { PLACEMENT, RANCH, TIME, UPGRADES } from '../config/balance';
import { createRng } from '../core/rng';
import { Simulation } from '../core/Simulation';
import { availableGood } from '../economy';
import { buildQueue, buildingView, chooseSite, createSiteContext } from '../planning';
import { createSave, loadSave } from '../persistence';
import { ALL_GOODS } from '../resources';
import { penAnimal, ranchCapacity, ranchUse, type Animal } from '../wildlife';
import { isWalkable } from '../world/WorldMap';

const DAY = TIME.TICKS_PER_DAY;
const SEED = 'upgrade-tests';

function capital(sim: Simulation) {
  const s = sim.state.settlements[0];
  if (!s) throw new Error('no settlement');
  return s;
}

/** Builds and finishes a building of a type on the best site. */
function add(sim: Simulation, type: BuildingType, level = 1): Building {
  const s = capital(sim);
  const ctx = createSiteContext(sim.state, sim.services.analysis, s.id);
  const site = ctx ? chooseSite(ctx, type, createRng(7)) : null;
  if (!site) throw new Error(`no ${type} site`);
  const b = createBuilding({ id: sim.state.nextEntityId++, type, settlementId: s.id, centre: site.centre, stage: BuildingStage.Operating, tick: 0, reason: 'test', priority: 1, level });
  stampFootprint(sim.state.occupancy, sim.state.world.width, sim.state.world.height, b);
  b.access = findAccessTile(b, (x, y) => isWalkable(sim.state.world, x, y), sim.state.occupancy, sim.state.world.width);
  sim.state.buildings.push(b);
  return b;
}

/** Reaches an age at once (as a proclamation would). */
function reachAge(sim: Simulation, age: number): void {
  const p = sim.state.progress;
  for (let n = p.age; n < age; n++) p.ageTicks[n] = sim.clock.tick;
  p.age = age;
}

function stock(sim: Simulation, amount = 400): void {
  const s = capital(sim);
  for (const g of ['wood', 'stone', 'food'] as const) s.stockpile[g] = amount;
}

/** Runs until `done`, a few ticks at a time, for at most `days`. */
function runUntil(sim: Simulation, done: () => boolean, days = 10): void {
  for (let t = 0; t < DAY * days && !done(); t += 10) sim.runTicks(10);
}

describe('building levels and upgrades', () => {
  it('reaching an age changes no building; new ones are finished to the new age', () => {
    const sim = new Simulation({ seed: SEED });
    const house = add(sim, 'house');
    const hall = sim.state.buildings.find((b) => b.type === 'communal_hall')!;
    expect([house.level, hall.level]).toEqual([1, 1]);
    reachAge(sim, 3);
    sim.runTicks(DAY);
    expect([house.level, hall.level, bedsOf(house)]).toEqual([1, 1, 4]);
    // An ordered house finishes in the Commercial Age, to its standard.
    stock(sim);
    const site = createSiteContext(sim.state, sim.services.analysis, capital(sim).id)!;
    const spot = chooseSite(site, 'house', createRng(9))!;
    const r = sim.orderBuilding('house', spot.centre.x, spot.centre.y);
    expect(r.ok).toBe(true);
    const built = () => sim.state.buildings.find((b) => b.id === r.id)!;
    runUntil(sim, () => built().stage === BuildingStage.Operating, 12);
    expect(built().level).toBe(3);
    expect(bedsOf(built())).toBe(UPGRADES.HOUSE_BEDS[2]);
    // A game begun in a later age founds its hall in that age's style.
    expect(new Simulation({ seed: SEED, age: 3 }).state.buildings[0]!.level).toBe(3);
  }, 120_000);

  it('says why a building cannot be upgraded, in every state', () => {
    const sim = new Simulation({ seed: SEED });
    const house = add(sim, 'house');
    const reason = (b: Building) => buildingView(sim.state, b.id)!.upgrade.reason;
    expect(reason(house)).toBe('Reach the Agricultural Age');
    expect(sim.orderUpgrade(house.id).ok).toBe(false);
    reachAge(sim, 2);
    expect(reason(house)).toBe(null);
    // Short of materials: it may still be ordered, and waits.
    capital(sim).stockpile.wood = 0;
    const info = buildingView(sim.state, house.id)!.upgrade;
    expect(info.shortfall).toMatch(/^Short of \d+ wood/);
    expect(info.materials.find((m) => m.good === 'wood')).toMatchObject({ have: 0, need: upgradeCost('house', 2).wood });
    expect(info.gains).toBe('beds 4 → 5');
    expect(sim.orderUpgrade(house.id).ok).toBe(true);
    expect(reason(house)).toBe('Upgrade under way');
    expect(buildingView(sim.state, house.id)!.stageLabel).toMatch(/waits for its materials/);
    expect(buildQueue(sim.state, capital(sim).id)).toContain(house);
    const old = add(sim, 'well', 5);
    reachAge(sim, 5);
    expect(reason(old)).toBe('Already the newest style');
    const planned = createBuilding({ id: sim.state.nextEntityId++, type: 'farm', settlementId: capital(sim).id, centre: { x: 1, y: 1 }, stage: BuildingStage.Planned, tick: 0, reason: 'test', priority: 1 });
    sim.state.buildings.push(planned);
    expect(reason(planned)).toBe('Not finished yet');
    sim.state.buildings.pop();
    const doomed = add(sim, 'granary');
    sim.demolishBuilding(doomed.id);
    expect(reason(doomed)).toBe('Being pulled down');
    // The hall may be upgraded, but not pulled down.
    const hall = sim.state.buildings.find((b) => b.type === 'communal_hall')!;
    expect(reason(hall)).toBe(null);
    expect(sim.demolishBuilding(hall.id).ok).toBe(false);
  });

  it('an ordered upgrade waits for its materials, takes them, is built by citizens and keeps the residents', () => {
    const sim = new Simulation({ seed: SEED });
    const house = add(sim, 'house');
    sim.runTicks(DAY / 2);
    reachAge(sim, 2);
    const s = capital(sim);
    s.stockpile.wood = 0;
    expect(sim.orderUpgrade(house.id).ok).toBe(true);
    sim.runTicks(60);
    // Nothing reserved or started without the whole bill in store.
    expect(house.construction).toBe(null);
    expect(house.upgradeOrder).toBe(2);
    const residents = sim.state.citizens.filter((c) => c.homeId === house.id).map((c) => c.id);
    stock(sim);
    const cost = upgradeCost('house', 2);
    sim.runTicks(30);
    expect(house.construction?.kind).toBe('upgrade');
    expect(house.upgradeOrder).toBe(null);
    for (const g of ALL_GOODS) expect(house.construction!.required[g]).toBe(cost[g] ?? 0);
    runUntil(sim, () => house.level === 2, 8);
    expect(house.level).toBe(2);
    expect(house.construction).toBe(null);
    expect(house.condition).toBe(100);
    expect(bedsOf(house)).toBe(UPGRADES.HOUSE_BEDS[1]);
    // Residents who lived there still do.
    for (const id of residents) expect(sim.state.citizens.find((c) => c.id === id)?.homeId ?? house.id).toBe(house.id);
    expect(buildQueue(sim.state, s.id)).not.toContain(house);
  }, 120_000);

  it('levels change stats exactly: storage, output, water and ranch capacity (penned animals stay)', () => {
    const sim = new Simulation({ seed: SEED });
    reachAge(sim, 3);
    const granary = add(sim, 'granary');
    const food = storageOf(granary).food ?? 0;
    granary.level = 2;
    expect(storageOf(granary).food).toBe(Math.round(food * 1.5));
    const farm = add(sim, 'farm', 3);
    expect(rateOf(farm)).toBeCloseTo(1.2);
    const well = add(sim, 'well', 2);
    expect(buildingView(sim.state, well.id)!.upgrade.gains).toBe('water for 14 → 18');

    const ranch = add(sim, 'ranch');
    const w = sim.state.wildlife;
    for (let k = 0; k < 6; k++) {
      const a: Animal = { id: w.nextId++, species: 'sheep', herd: -1, x: 0, y: 0, prevX: 0, prevY: 0, tx: 0, ty: 0, mode: 'graze', modeTicks: 0, hunterId: null, via: null, handlerId: null, penId: null };
      w.animals.push(a);
      penAnimal(a, ranch, () => 0.5);
    }
    expect(ranchCapacity(ranch)).toBe(RANCH.CAPACITY_BY_LEVEL[0]);
    stock(sim);
    expect(sim.orderUpgrade(ranch.id).ok).toBe(true);
    runUntil(sim, () => ranch.level === 2, 8);
    expect(ranch.level).toBe(2);
    expect(ranchCapacity(ranch)).toBe(RANCH.CAPACITY_BY_LEVEL[1]);
    expect(ranchUse(sim.state, ranch.id).penned).toBe(6);
  }, 120_000);

  it('citizens pull a building down and the refund lands when they finish; cancelling leaves it standing', () => {
    const sim = new Simulation({ seed: SEED });
    const s = capital(sim);
    const granary = add(sim, 'granary');
    const before = s.stockpile.wood;
    expect(sim.demolishBuilding(granary.id).ok).toBe(true);
    sim.runTicks(20);
    expect(sim.state.buildings).toContain(granary);
    expect(granary.construction?.kind).toBe('demolish');
    expect(s.stockpile.wood).toBe(before);
    // Called off: the granary stands as it was.
    expect(sim.cancelBuilding(granary.id).ok).toBe(true);
    expect(granary.construction).toBe(null);
    runUntil(sim, () => false, 1);
    expect(sim.state.buildings).toContain(granary);

    expect(sim.demolishBuilding(granary.id).ok).toBe(true);
    for (let t = 0; t < DAY * 6 && !(granary.construction !== null && granary.construction.work >= granary.construction.workRequired); t++) sim.runTicks(1);
    // The work is done; the refund lands as it comes down.
    expect(sim.state.buildings).toContain(granary);
    const stone = s.stockpile.stone;
    for (let t = 0; t < 20 && sim.state.buildings.includes(granary); t++) sim.runTicks(1);
    expect(sim.state.buildings).not.toContain(granary);
    expect(sim.state.occupancy[granary.y * sim.state.world.width + granary.x]).toBe(0);
    // The refund arrived: half the granary's stone (nothing else uses stone here).
    expect(s.stockpile.stone).toBe(stone + Math.floor((BUILDING_DEFS.granary.cost.stone ?? 0) * PLACEMENT.DEMOLISH_REFUND));
  }, 120_000);

  it('demolishing during an upgrade calls the upgrade off and returns what was delivered', () => {
    const sim = new Simulation({ seed: SEED });
    reachAge(sim, 2);
    const house = add(sim, 'house');
    stock(sim);
    sim.orderUpgrade(house.id);
    runUntil(sim, () => (house.construction?.delivered.wood ?? 0) > 0, 4);
    const delivered = house.construction!.delivered.wood;
    expect(delivered).toBeGreaterThan(0);
    const wood = availableGood(sim.state, capital(sim).id, 'wood');
    const r = sim.demolishBuilding(house.id);
    expect(r.message).toMatch(/upgrade is called off/);
    expect(house.construction?.kind).toBe('demolish');
    expect(availableGood(sim.state, capital(sim).id, 'wood')).toBeGreaterThanOrEqual(wood + delivered - 1);
  }, 120_000);

  it('a format 5 game loads with each building in the style of the age it was finished in', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 4);
    reachAge(sim, 3);
    sim.runTicks(DAY * 4);
    const exported = sim.exportState();
    const old = exported.state as { buildings: Array<Record<string, unknown>> };
    const expected = sim.state.buildings.map((b) => (b.stage === 'operating' ? levelFromHistory(b.completedTick, sim.state.progress.ageTicks, 3) : 1));
    for (const b of old.buildings) {
      delete b.level;
      delete b.upgradeOrder;
    }
    const loaded = new Simulation({ seed: SEED });
    loaded.importState(old, exported.tick, exported.rng);
    expect(loaded.state.buildings.map((b) => b.level)).toEqual(expected);
    expect(loaded.state.buildings.every((b) => b.upgradeOrder === null)).toBe(true);
    // Both ages are represented, and a save round trip keeps levels.
    expect(new Set(expected).size).toBeGreaterThan(1);
    const again = loadSave(JSON.parse(JSON.stringify(createSave(loaded, 'test', '2026-12-04T00:00:00.000Z'))));
    expect(again.state.buildings.map((b) => b.level)).toEqual(expected);
  }, 120_000);
});
