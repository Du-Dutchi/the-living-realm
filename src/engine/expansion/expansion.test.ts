import { describe, expect, it } from 'vitest';
import { EXPANSION, TIME } from '../config/balance';
import { Simulation } from '../core/Simulation';
import type { TickContext } from '../core/types';
import { BuildingType } from '../buildings';
import { migrate, settlementProspects } from './index';

const SEED = 'highmoor';
const DAY = TIME.TICKS_PER_DAY;
/** On this seed scouts know a site near (212, 156) by day 80, and the capital can spare settlers soon after. */
const READY_DAY = 80;
const SITE = { x: 212, y: 156 };

/**
 * A realm the council judges ready to found a settlement at SITE. Stores
 * hover around the thresholds from day to day, so wait (up to 60 days)
 * for a day when every requirement is met rather than pinning one date.
 */
function ready(): Simulation {
  const sim = new Simulation({ autoBuild: true, seed: SEED, age: 3, difficulty: 'peaceful' });
  sim.runTicks(READY_DAY * DAY);
  for (let d = 0; d < 60 && !sim.evaluateExpansion(SITE.x, SITE.y).ok; d++) sim.runTicks(DAY);
  return sim;
}

function ctxOf(sim: Simulation): TickContext {
  return { tick: sim.clock.tick, dtSeconds: 0.1, state: sim.state, rng: { next: () => 0.5 } as never, services: sim.services, emit: () => {} };
}

describe('founding requirements', () => {
  it('a young settlement cannot yet expand, and says why', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED, age: 3, difficulty: 'peaceful' });
    sim.runTicks(2 * DAY);
    const ev = sim.evaluateExpansion(SITE.x, SITE.y);
    expect(ev.ok).toBe(false);
    const unmet = ev.requirements.filter((r) => !r.met).map((r) => r.id);
    expect(unmet).toEqual(expect.arrayContaining(['population', 'housing']));
    for (const r of ev.requirements) expect(r.detail.length).toBeGreaterThan(0);
  });

  it('refuses a site beside the capital and unexplored land', () => {
    const sim = ready();
    const home = sim.state.settlements[0]!.center;
    const near = sim.evaluateExpansion(home.x + 6, home.y);
    expect(near.requirements.find((r) => r.id === 'spacing')?.met).toBe(false);
    // Far corner of the map: nothing explored there.
    const far = sim.evaluateExpansion(sim.state.world.width - 10, sim.state.world.height - 10);
    expect(far.site).toBeNull();
    expect(far.ok).toBe(false);
  }, 60000);

  it('will not found a settlement that could never gather timber and stone', () => {
    // On riverlands the promising sites lie beyond reach of any known stone.
    const sim = new Simulation({ autoBuild: true, seed: 'riverlands', age: 3, difficulty: 'peaceful' });
    sim.runTicks(60 * DAY);
    const ev = sim.evaluateExpansion(52, 128);
    expect(ev.requirements.find((r) => r.id === 'local-materials')?.met).toBe(false);
    expect(ev.ok).toBe(false);
  }, 60000);

  it('chooses the exact site itself, on explored, buildable land near the designated point', () => {
    const sim = ready();
    const ev = sim.evaluateExpansion(SITE.x, SITE.y);
    expect(ev.ok).toBe(true);
    expect(ev.site).not.toBeNull();
    const site = ev.site!;
    expect(Math.hypot(site.x - SITE.x, site.y - SITE.y)).toBeLessThanOrEqual(EXPANSION.SITE_SEARCH_RADIUS);
    expect(sim.state.explored[site.y * sim.state.world.width + site.x]).toBe(1);
    expect(ev.routeTiles).toBeGreaterThan(0);
    expect(ev.travelDays).toBeGreaterThan(0);
  }, 60000);
});

describe('expeditions', () => {
  it('reserves supplies, sends willing households, raises a hall and develops on its own', () => {
    const sim = ready();
    const home = sim.state.settlements[0]!;
    const carried = (g: string): number => sim.state.citizens.reduce((n, c) => n + (c.inventory.good === g ? c.inventory.amount : 0), 0);
    const before = { food: home.stockpile.food, wood: home.stockpile.wood, pop: sim.state.citizens.filter((c) => c.settlementId === home.id).length, carriedFood: carried('food'), carriedWood: carried('wood') };
    const { evaluation, settlementId } = sim.approveExpansion(SITE.x, SITE.y);
    expect(evaluation.ok).toBe(true);
    expect(settlementId).not.toBeNull();
    const colony = sim.state.settlements.find((s) => s.id === settlementId)!;
    expect(colony.status).toBe('expedition');
    // Supplies leave the home stores (less anything the settlers were carrying, which they hand in).
    expect(home.stockpile.food).toBeLessThan(before.food - EXPANSION.SUPPLIES.food + before.carriedFood + 1);
    expect(home.stockpile.wood).toBeLessThan(before.wood - EXPANSION.SUPPLIES.wood + before.carriedWood + 1);
    expect(colony.stockpile.food).toBeCloseTo(EXPANSION.SUPPLIES.food, 0);
    const settlers = sim.state.citizens.filter((c) => c.settlementId === colony.id);
    expect(settlers.length).toBeGreaterThanOrEqual(EXPANSION.MIN_COLONISTS);
    expect(before.pop - settlers.length).toBeGreaterThanOrEqual(EXPANSION.MIN_REMAINING);
    // Whole households go together, and nobody old or sick.
    for (const c of settlers) {
      expect(c.journey?.kind).toBe('colonise');
      expect(c.age).toBeLessThan(55);
      const h = sim.state.households.find((x) => x.id === c.householdId);
      if (h) expect(h.settlementId).toBe(colony.id);
    }
    // Only one expedition at a time.
    expect(sim.evaluateExpansion(SITE.x - 30, SITE.y).requirements.find((r) => r.id === 'ready')?.met).toBe(false);

    sim.runTicks(8 * DAY);
    expect(colony.status).toBe('established');
    const hall = sim.state.buildings.find((b) => b.id === colony.storageBuildingId);
    expect(hall?.type).toBe(BuildingType.CommunalHall);
    expect(sim.state.expansion.colonies).toHaveLength(0);
    expect(sim.state.expansion.founded).toBe(1);
    expect(sim.getChronicle().some((e) => e.category === 'expansion' && e.title === `${colony.name} is founded`)).toBe(true);
    const people = sim.state.citizens.filter((c) => c.settlementId === colony.id);
    expect(people.every((c) => c.journey === null && c.homeId !== null)).toBe(true);

    // The new settlement plans and builds for itself.
    sim.runTicks(15 * DAY);
    const own = sim.state.buildings.filter((b) => b.settlementId === colony.id);
    expect(own.length).toBeGreaterThan(1);
    expect(colony.metrics.latest).not.toBeNull();
    const summary = sim.getSettlements().find((s) => s.id === colony.id)!;
    expect(summary.population).toBeGreaterThan(0);
    expect(summary.specialisation.length).toBeGreaterThan(0);
  }, 120000);

  it('an expedition whose settlers all perish is lost with its stores', () => {
    const sim = ready();
    const { settlementId } = sim.approveExpansion(SITE.x, SITE.y);
    for (const c of sim.state.citizens) {
      if (c.settlementId !== settlementId) continue;
      c.health = 0;
      c.hunger = 100;
    }
    sim.runTicks(2);
    expect(sim.state.settlements.some((s) => s.id === settlementId)).toBe(false);
    expect(sim.state.expansion.lost).toBe(1);
    expect(sim.getChronicle().some((e) => e.category === 'expansion' && e.severity === 'critical')).toBe(true);
    const ev = sim.evaluateExpansion(SITE.x, SITE.y);
    expect(ev.requirements.find((r) => r.id === 'ready')?.met).toBe(false);
  }, 60000);
});

describe('governance hierarchy', () => {
  it('settlements inherit realm policies unless they override them', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED, age: 3, difficulty: 'peaceful' });
    const s = sim.state.settlements[0]!;
    sim.setPolicy('food_production', 90);
    expect(s.policy.values.food_production).toBe(90);
    sim.setSettlementPolicy(s.id, 'food_production', 20);
    expect(s.policy.values.food_production).toBe(20);
    expect(sim.state.policies.values.food_production).toBe(90);
    sim.setPolicy('food_production', 70);
    expect(s.policy.values.food_production).toBe(20);
    sim.setSettlementPolicy(s.id, 'food_production', null);
    expect(s.policy.values.food_production).toBe(70);
    const report = sim.getGovernanceReport(s.id);
    expect(report.overrides).toEqual({});
  });

  it('the snapshot and reports follow the settlement being viewed', () => {
    const sim = ready();
    const { settlementId } = sim.approveExpansion(SITE.x, SITE.y);
    sim.runTicks(8 * DAY);
    const colony = sim.state.settlements.find((s) => s.id === settlementId)!;
    const snap = sim.getSnapshot(colony.id);
    expect(snap.settlementName).toBe(colony.name);
    expect(snap.settlements).toHaveLength(2);
    expect(snap.population).toBe(sim.state.citizens.length);
    expect(sim.getDevelopmentReport(colony.id).buildings.some((b) => b.type === BuildingType.CommunalHall)).toBe(true);
    expect(sim.getGovernanceReport(colony.id).settlementName).toBe(colony.name);
  }, 120000);
});

describe('migration', () => {
  it('households move towards clearly better prospects and settle in', () => {
    const sim = ready();
    const home = sim.state.settlements[0]!;
    const { settlementId } = sim.approveExpansion(SITE.x, SITE.y);
    // Let the colony establish before testing the first move along this route.
    const route = `${home.id}>${settlementId}`;
    sim.state.expansion.migrationCooldown[route] = Infinity;
    sim.runTicks(8 * DAY);
    delete sim.state.expansion.migrationCooldown[route];
    const colony = sim.state.settlements.find((s) => s.id === settlementId)!;
    // Hard times at home; plenty in the new settlement.
    Object.assign(home.metrics.latest!, { employment: 0.1, foodDays: 0.5, happiness: 0.2, stability: 30, housingAvailability: 0 });
    Object.assign(colony.metrics.latest!, { employment: 1, foodDays: 20, happiness: 0.9, stability: 95, housingAvailability: 1 });
    expect(settlementProspects(sim.state, colony)!.score).toBeGreaterThan(settlementProspects(sim.state, home)!.score);
    const before = sim.state.citizens.filter((c) => c.settlementId === colony.id).length;
    migrate(ctxOf(sim));
    const movers = sim.state.citizens.filter((c) => c.journey?.kind === 'migrate');
    expect(movers.length).toBeGreaterThan(0);
    expect(movers.every((c) => c.journey?.toSettlementId === colony.id)).toBe(true);
    expect(sim.getChronicle().some((e) => e.category === 'migration' && e.title.includes(`to ${colony.name}`))).toBe(true);
    // Nobody else makes the same move straight away.
    migrate(ctxOf(sim));
    expect(sim.state.citizens.filter((c) => c.journey?.kind === 'migrate').length).toBe(movers.length);
    sim.runTicks(6 * DAY);
    const ids = new Set(movers.map((c) => c.id));
    const arrived = sim.state.citizens.filter((c) => ids.has(c.id));
    expect(arrived.every((c) => c.settlementId === colony.id && c.journey === null)).toBe(true);
    expect(sim.state.citizens.filter((c) => c.settlementId === colony.id).length).toBeGreaterThan(before);
  }, 120000);
});
