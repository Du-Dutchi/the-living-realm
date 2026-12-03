import { describe, expect, it } from 'vitest';
import { coldScore, evaluateOptions, lonelinessScore, thirstScore, workInclination } from '../ai';
import { BuildingStage, createBuilding, findAccessTile, stampFootprint, type Building } from '../buildings';
import { TICKS_PER_AGE_YEAR } from '../citizens/generate';
import type { Citizen } from '../citizens/types';
import {
  bySeason,
  coldness,
  dailyFuelNeed,
  foodSpoilage,
  regrowWildFood,
  temperatureAt,
} from '../climate';
import { CLIMATE, EMIGRATION, FOOD, METRICS, POPULATION, TIME, WELLBEING } from '../config/balance';
import { Simulation } from '../core/Simulation';
import type { TickContext } from '../core/types';
import { sicknessChance } from '../citizens/needs';
import { assignHousing, emptyHouses } from '../economy';
import { ALL_GOODS, ResourceType } from '../resources';
import { isWalkable } from '../world/WorldMap';
import { createSiteContext, chooseSite } from '../planning';
import { createRng } from '../core/rng';
import { stageOf } from '../wellbeing/metrics';
import {
  birthConditions,
  householdMembers,
  immigrationCheck,
  isEligible,
  marry,
  oldAgeHazard,
  removeCitizen,
} from './index';

const SEED = 'population-tests';
const DAY = TIME.TICKS_PER_DAY;
const YEAR_TICKS = DAY * TIME.DAYS_PER_SEASON * 4;

function ctxOf(sim: Simulation): TickContext {
  return (sim as unknown as { context(tick: number): TickContext }).context(sim.clock.tick);
}

function settlement(sim: Simulation) {
  const s = sim.state.settlements[0];
  if (!s) throw new Error('no settlement');
  return s;
}

/** Builds and finishes a house on the best site (for housing tests). */
function addHouse(sim: Simulation): Building {
  const ctx = createSiteContext(sim.state, sim.services.analysis, settlement(sim).id);
  const site = ctx ? chooseSite(ctx, 'house', createRng(3)) : null;
  if (!site) throw new Error('no house site');
  const b = createBuilding({
    id: sim.state.nextEntityId++,
    type: 'house',
    settlementId: settlement(sim).id,
    centre: site.centre,
    stage: BuildingStage.Operating,
    tick: 0,
    reason: 'test',
    priority: 1,
  });
  stampFootprint(sim.state.occupancy, sim.state.world.width, sim.state.world.height, b);
  b.access = findAccessTile(b, (x, y) => isWalkable(sim.state.world, x, y), sim.state.occupancy, sim.state.world.width);
  sim.state.buildings.push(b);
  return b;
}

// ── Seasons and climate ────────────────────────────────────────────────────

describe('seasons and climate', () => {
  const midSeason = (season: number): number => (season * TIME.DAYS_PER_SEASON + TIME.DAYS_PER_SEASON / 2) * DAY + DAY / 2;

  it('repeats a four-season year with winter coldest and summer warmest', () => {
    const t = [0, 1, 2, 3].map((s) => temperatureAt(midSeason(s)));
    expect(t[1]).toBeGreaterThan(t[0] as number);
    expect(t[3]).toBeLessThan(t[2] as number);
    expect(Math.min(...t)).toBe(t[3]);
    expect(Math.max(...t)).toBe(t[1]);
    // The year repeats.
    expect(temperatureAt(midSeason(3) + YEAR_TICKS)).toBeCloseTo(t[3] as number, 5);
  });

  it('makes nights colder than days and moves smoothly across seasons', () => {
    const noon = midSeason(0);
    expect(temperatureAt(noon - DAY / 2)).toBeLessThan(temperatureAt(noon));
    for (let tick = 0; tick < YEAR_TICKS; tick += 37) {
      expect(Math.abs(temperatureAt(tick + 1) - temperatureAt(tick))).toBeLessThan(0.5);
    }
    expect(coldness(midSeason(3))).toBeGreaterThan(coldness(midSeason(1)));
  });

  it('affects farming, movement, needs and wild food by season', () => {
    const winter = midSeason(3);
    const summer = midSeason(1);
    expect(bySeason(CLIMATE.SEASON_MOVE, winter)).toBeLessThan(bySeason(CLIMATE.SEASON_MOVE, summer));
    expect(bySeason(CLIMATE.SEASON_HUNGER, winter)).toBeGreaterThan(1);
    expect(bySeason(CLIMATE.SEASON_THIRST, summer)).toBeGreaterThan(1);
    expect(bySeason(CLIMATE.WILD_FOOD_REGROWTH, winter)).toBe(0);
    // Autumn lays in stores for winter.
    expect(bySeason(FOOD.TARGET_DAYS, midSeason(2))).toBe(Math.max(...FOOD.TARGET_DAYS));
  });

  it('regrows picked bushes except in winter', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const { world } = sim.state;
    const bush = world.resource.findIndex((r) => r === ResourceType.WildFood);
    world.resourceAmount[bush] = 0;
    regrowWildFood(sim.state, midSeason(3));
    expect(world.resourceAmount[bush]).toBe(0);
    regrowWildFood(sim.state, midSeason(0));
    expect(world.resourceAmount[bush]).toBe(CLIMATE.WILD_FOOD_REGROWTH[0]);
    expect(world.resource[bush]).toBe(ResourceType.WildFood);
  });

  it('spoils stored food, much less in a granary and in winter', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const s = settlement(sim);
    s.stockpile.food = 200;
    const summer = foodSpoilage(sim.state, s, midSeason(1));
    const winter = foodSpoilage(sim.state, s, midSeason(3));
    expect(summer).toBeCloseTo(200 * (FOOD.SPOILAGE_PER_DAY[1] as number));
    expect(winter).toBeLessThan(summer);
    const granary = addHouse(sim);
    (granary as { type: string }).type = 'granary';
    expect(foodSpoilage(sim.state, s, midSeason(1))).toBeLessThan(summer * 0.5);
  });

  it('burns firewood daily for every occupied home, falling back to spare timber', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const s = settlement(sim);
    // Run to the end of a winter day; the daily burn happens on the next tick.
    const winterDay = midSeason(3) - (midSeason(3) % DAY);
    sim.runTicks(winterDay - sim.clock.tick);
    s.stockpile.firewood = 0;
    s.stockpile.wood = 0;
    sim.runTicks(2);
    expect(s.heating).toBe(0);
    sim.runTicks(DAY - 2);
    s.stockpile.firewood = 1000;
    const need = dailyFuelNeed(sim.state, s.id, sim.clock.tick + 1);
    sim.runTicks(2);
    expect(s.heating).toBe(1);
    expect(1000 - s.stockpile.firewood).toBeCloseTo(need, 6);
    // Out of firewood, spare timber (above the reserve) is burnt instead.
    sim.runTicks(DAY - 2);
    s.stockpile.firewood = 0;
    s.stockpile.wood = 500;
    sim.runTicks(2);
    expect(s.heating).toBe(1);
    expect(s.stockpile.wood).toBeLessThan(500);
  }, 20_000);
});

// ── Needs ──────────────────────────────────────────────────────────────────

describe('citizen needs', () => {
  it('scores thirst, cold and loneliness only when they matter', () => {
    expect(thirstScore(10)).toBe(0);
    expect(thirstScore(WELLBEING.CRITICAL_THIRST)).toBeGreaterThan(thirstScore(50));
    expect(coldScore(90)).toBe(0);
    expect(coldScore(WELLBEING.CRITICAL_WARMTH)).toBeGreaterThan(coldScore(30));
    expect(lonelinessScore(90)).toBe(0);
    expect(lonelinessScore(5)).toBeGreaterThan(lonelinessScore(40));
  });

  it('thirsty citizens go and drink, and are quenched', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(20);
    const c = sim.state.citizens[0] as Citizen;
    c.thirst = 70;
    c.action.phase = 'done';
    let drank = false;
    for (let t = 0; t < 600 && !drank; t++) {
      sim.runTicks(1);
      if (c.action.kind === 'drink' && (c.action.phase as string) === 'drinking') drank = true;
    }
    expect(drank).toBe(true);
    sim.runTicks(WELLBEING.DRINK_TICKS + 1);
    expect(c.thirst).toBeLessThan(20);
  });

  it('a critical thirst outranks a critical hunger', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(5);
    const c = sim.state.citizens[0] as Citizen;
    c.thirst = 95;
    c.hunger = 95;
    const best = evaluateOptions(c, ctxOf(sim))[0];
    expect(best?.key).toBe('drink');
  });

  it('the cold drive people home, where a heated hearth warms them', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(5);
    const c = sim.state.citizens[0] as Citizen;
    c.warmth = WELLBEING.CRITICAL_WARMTH - 1;
    expect(evaluateOptions(c, ctxOf(sim))[0]?.key).toBe('warm');
  });

  it('lonely people seek company', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(5);
    const c = sim.state.citizens[0] as Citizen;
    c.social = 0;
    c.hunger = 0;
    c.thirst = 0;
    c.energy = 100;
    const options = evaluateOptions(c, ctxOf(sim));
    expect(options.find((o) => o.key === 'socialise')?.score).toBeGreaterThan(0.4);
  });

  it('crowding, cold, bad water and age raise the risk of illness', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const c = sim.state.citizens[0] as Citizen;
    const calm = { waterShortage: 0, heating: 1, hallCrowded: false };
    const base = sicknessChance(c, calm, false);
    expect(sicknessChance(c, { ...calm, waterShortage: 1 }, false)).toBeGreaterThan(base);
    expect(sicknessChance(c, calm, true)).toBeGreaterThan(base);
    c.warmth = 10;
    expect(sicknessChance(c, calm, false)).toBeGreaterThan(base);
  });

  it('keeps every need within 0–100 over a season', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    for (let d = 0; d < 10; d++) {
      sim.runTicks(DAY);
      for (const c of sim.state.citizens) {
        for (const v of [c.hunger, c.thirst, c.energy, c.warmth, c.shelter, c.social, c.health, c.happiness]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(100);
        }
      }
    }
  });
});

// ── Population ─────────────────────────────────────────────────────────────

describe('population', () => {
  it('founds households: couples share a family name and home', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const { households, citizens } = sim.state;
    expect(households.length).toBeGreaterThan(0);
    expect(households.reduce((n, h) => n + h.memberIds.length, 0)).toBe(citizens.length);
    const couple = households.find((h) => h.memberIds.length === 2);
    expect(couple).toBeDefined();
    const [a, b] = householdMembers(sim.state, couple as NonNullable<typeof couple>);
    expect(a?.partnerId).toBe(b?.id);
    expect(a?.sex).not.toBe(b?.sex);
    expect(a?.name.split(' ')[1]).toBe(b?.name.split(' ')[1]);
    for (const c of citizens) expect(stageOf(c)).toBe('adult');
  });

  it('ages everyone on compressed lifespans', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const c = sim.state.citizens[0] as Citizen;
    const before = c.age;
    sim.runTicks(Math.round(TICKS_PER_AGE_YEAR * 2));
    expect(c.age).toBeGreaterThan(before + 1.5);
    expect(TICKS_PER_AGE_YEAR * POPULATION.AGE_YEARS_PER_YEAR).toBe(YEAR_TICKS);
  });

  it('old-age mortality rises steeply with age and spares the young', () => {
    expect(oldAgeHazard(30)).toBe(0);
    expect(oldAgeHazard(70)).toBeGreaterThan(oldAgeHazard(60));
    expect(oldAgeHazard(85)).toBeGreaterThan(0.1);
  });

  it('children and elders: children never work, elders less inclined', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const c = sim.state.citizens[0] as Citizen;
    c.age = 8;
    expect(workInclination(c)).toBe(0);
    sim.runTicks(30);
    const opts = evaluateOptions(c, ctxOf(sim));
    expect(opts.some((o) => ['work', 'haul', 'build', 'operate', 'explore'].includes(o.plan.kind))).toBe(false);
    c.age = 70;
    expect(workInclination(c)).toBe(POPULATION.ELDER_WORK_INCLINATION);
  });

  it('unattached adults can marry and form a household', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const singles = sim.state.citizens.filter((c) => isEligible(c));
    const w = singles.find((c) => c.sex === 'female');
    const m = singles.find((c) => c.sex === 'male');
    if (!w || !m) return; // seed has no such pair; covered by founding test
    const h = marry(sim.state, w, m, 0);
    expect(w.partnerId).toBe(m.id);
    expect(h.memberIds).toEqual(expect.arrayContaining([w.id, m.id]));
    expect(w.name.endsWith(h.family)).toBe(true);
  });

  it('families get a house of their own; single adults lodge together', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const houses = [addHouse(sim), addHouse(sim), addHouse(sim)];
    assignHousing(sim.state, settlement(sim).id);
    for (const house of houses) {
      const residents = sim.state.citizens.filter((c) => c.homeId === house.id);
      const households = new Set(residents.map((c) => c.householdId));
      const family = residents.some((c) => c.partnerId !== null);
      if (family) expect(households.size).toBe(1);
      expect(residents.length).toBeLessThanOrEqual(4);
    }
  });

  it('births need a couple, a spare bed in their own house and decent conditions', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    // In the hall nobody has children.
    sim.runTicks(DAY * 3);
    expect(sim.state.settlements[0]!.metrics.totals.births).toBe(0);
    for (let n = 0; n < 6; n++) addHouse(sim);
    assignHousing(sim.state, settlement(sim).id);
    settlement(sim).stockpile.food = 2000;
    settlement(sim).stockpile.firewood = 2000;
    expect(birthConditions(sim.state, settlement(sim).id)).toBeGreaterThan(0.3);
    sim.runTicks(DAY * 25);
    expect(sim.state.settlements[0]!.metrics.totals.births).toBeGreaterThan(0);
    const child = sim.state.citizens.find((c) => c.motherId !== null);
    expect(child).toBeDefined();
    const mother = sim.state.citizens.find((c) => c.id === child?.motherId);
    expect(child?.householdId).toBe(mother?.householdId);
    // No births without food.
    expect(birthConditions({ ...sim.state, settlements: [{ ...settlement(sim), stockpile: { ...settlement(sim).stockpile, food: 0 } }] }, settlement(sim).id)).toBe(0);
  });

  it('newcomers need a free house, food for the season, stability and warmth', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    expect(immigrationCheck(sim.state, settlement(sim).id, 0).ok).toBe(false); // no empty house
    for (let n = 0; n < 8; n++) addHouse(sim);
    assignHousing(sim.state, settlement(sim).id);
    expect(emptyHouses(sim.state, settlement(sim).id).length).toBeGreaterThan(0);
    settlement(sim).stockpile.food = 0;
    expect(immigrationCheck(sim.state, settlement(sim).id, 0).reason).toMatch(/food/i);
    settlement(sim).stockpile.food = 2000;
    settlement(sim).heating = 0.2;
    expect(immigrationCheck(sim.state, settlement(sim).id, 0).reason).toMatch(/cold/i);
    settlement(sim).heating = 1;
    expect(immigrationCheck(sim.state, settlement(sim).id, 0).ok).toBe(true);
  });

  it('households leave a failing settlement', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * (EMIGRATION.GRACE_DAYS + 1));
    const latest = sim.state.settlements[0]!.metrics.latest;
    if (!latest) throw new Error('no metrics');
    sim.state.settlements[0]!.metrics.latest = { ...latest, stability: 0 };
    let left = 0;
    sim.events.on('citizenLeft', () => left++);
    for (let d = 0; d < 20 && left === 0; d++) {
      sim.runTicks(DAY);
      sim.state.settlements[0]!.metrics.latest = { ...(sim.state.settlements[0]!.metrics.latest ?? latest), stability: 0 };
    }
    expect(left).toBeGreaterThan(0);
    expect(sim.state.settlements[0]!.metrics.totals.departures).toBe(left);
  });

  it('removing a citizen keeps households, partners and tasks consistent', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(30);
    const c = sim.state.citizens.find((x) => x.partnerId !== null) as Citizen;
    const partner = sim.state.citizens.find((x) => x.id === c.partnerId) as Citizen;
    removeCitizen(ctxOf(sim), c, { died: 'illness' });
    expect(sim.state.citizens.includes(c)).toBe(false);
    expect(partner.partnerId).toBeNull();
    for (const h of sim.state.households) expect(h.memberIds).not.toContain(c.id);
    expect(sim.state.board.tasks.some((t) => t.reservedBy === c.id)).toBe(false);
    expect(sim.state.settlements[0]!.metrics.totals.deathsByCause.illness).toBe(1);
  });
});

// ── Metrics, conservation and long runs ────────────────────────────────────

describe('settlement metrics', () => {
  it('computes every metric within range each day', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const w = METRICS.STABILITY_WEIGHTS;
    expect(w.food + w.housing + w.health + w.happiness + w.warmth + w.water).toBeCloseTo(1);
    for (let d = 0; d < 6; d++) {
      sim.runTicks(DAY);
      const m = sim.state.settlements[0]!.metrics.latest;
      if (!m) continue;
      for (const v of [m.foodSecurity, m.housingAvailability, m.publicHealth, m.happiness, m.employment, m.warmth, m.waterCoverage]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(m.stability).toBeGreaterThanOrEqual(0);
      expect(m.stability).toBeLessThanOrEqual(100);
      expect(m.children + m.adults + m.elders).toBe(m.population);
    }
    expect(sim.state.settlements[0]!.metrics.history.length).toBeGreaterThan(3);
  });

  it('never creates or destroys goods outside the ledger (no duplication)', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const s = settlement(sim);
    const start = { ...s.stockpile };
    for (let d = 0; d < 40; d++) {
      sim.runTicks(DAY);
      for (const g of ALL_GOODS) {
        const inTransit = sim.state.buildings.reduce((n, b) => n + (b.construction?.inTransit[g] ?? 0), 0);
        expect(s.stockpile[g] + inTransit).toBeCloseTo(start[g] + s.ledger.produced[g] - s.ledger.consumed[g], 6);
        expect(s.stockpile[g]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('survives its first year without collapse, and grows', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const deaths: string[] = [];
    sim.events.on('citizenDied', ({ cause }) => deaths.push(cause));
    sim.runTicks(YEAR_TICKS);
    expect(sim.state.citizens.length).toBeGreaterThan(12);
    expect(deaths.filter((d) => d !== 'old age').length).toBeLessThanOrEqual(1);
    expect(sim.state.settlements[0]!.metrics.latest?.stability).toBeGreaterThan(50);
  });

  it('cannot grow past what its land, food and fuel support', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(YEAR_TICKS * 3);
    const pop = sim.state.citizens.length;
    // Growth is gated by houses, food stores, warmth and stability, far below the safety cap.
    expect(pop).toBeLessThan(120);
    const history = sim.state.settlements[0]!.metrics.history;
    const last = history[history.length - 1];
    const earlier = history[history.length - 41];
    if (last && earlier) expect((last.population - earlier.population) / 40).toBeLessThan(1);
  }, 120000);

  it('lives identically from the same seed', () => {
    const a = new Simulation({ autoBuild: true, seed: SEED });
    const b = new Simulation({ autoBuild: true, seed: SEED });
    a.runTicks(DAY * 5);
    b.runTicks(DAY * 5);
    expect(a.state.households).toEqual(b.state.households);
    expect(a.state.citizens.map((c) => [c.name, c.age, c.thirst, c.warmth])).toEqual(b.state.citizens.map((c) => [c.name, c.age, c.thirst, c.warmth]));
  });
});

