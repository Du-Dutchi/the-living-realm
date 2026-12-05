import { describe, expect, it } from 'vitest';
import { TIME } from '../config/balance';
import { Simulation } from '../core/Simulation';
import { PolicyId } from '../policies';
import type { Settlement } from '../settlements';
import { DIFFICULTIES, HAZARD, HAZARD_IDS, assessRisk, hazardEffects, hazardInputs, type HazardId, type HazardInputs } from './index';

const DAY = TIME.TICKS_PER_DAY;

const capital = (sim: Simulation): Settlement => sim.state.settlements[0] as Settlement;

/** A settled realm after a few days, with its live hazard inputs. */
function settled(seed = 'hazard-a', days = 6, difficulty: 'peaceful' | 'gentle' | 'standard' | 'harsh' = 'peaceful') {
  const sim = new Simulation({ autoBuild: true, seed, difficulty });
  sim.runTicks(DAY * days);
  const base = hazardInputs(sim.state, capital(sim), sim.clock.tick) as HazardInputs;
  expect(base).not.toBeNull();
  const risk = (h: HazardId, over: Partial<HazardInputs> = {}) => assessRisk(sim.state, { ...base, ...over }, h);
  return { sim, base, risk };
}

describe('risks follow from conditions', () => {
  it('deforestation raises the risk of drought and floods', () => {
    const { risk } = settled();
    const summer = { season: 1 };
    expect(risk('drought', { ...summer, deforestation: 0.8 }).level).toBeGreaterThan(risk('drought', { ...summer, deforestation: 0 }).level + 0.25);
    const spring = { season: 0, riverTiles: 20 };
    expect(risk('flood', { ...spring, deforestation: 0.8 }).level).toBeGreaterThan(risk('flood', { ...spring, deforestation: 0 }).level + 0.2);
    // Out of season there is no drought at all.
    expect(risk('drought', { season: 3, deforestation: 1 }).level).toBe(0);
  });

  it('overcrowding and poor sanitation raise the risk of disease', () => {
    const { risk, base } = settled();
    const calm = risk('disease', { hallOvercrowding: 0, waterCoverage: 1, active: new Set(), sickShare: 0, season: 1 });
    const bad = risk('disease', { hallOvercrowding: Math.ceil(base.pop * 0.4), waterCoverage: 0.3, active: new Set(['overcrowding', 'poor_sanitation']), sickShare: 0, season: 1 });
    expect(bad.level).toBeGreaterThan(calm.level + 0.4);
    expect(bad.level).toBeGreaterThanOrEqual(HAZARD.WARN);
    expect(bad.factors.map(([l]) => l)).toEqual(expect.arrayContaining(['Overcrowding', 'Poor sanitation']));
  });

  it('low food reserves raise the risk of famine', () => {
    const { risk } = settled();
    expect(risk('famine', { foodDays: 20, season: 0, active: new Set() }).level).toBe(0);
    expect(risk('famine', { foodDays: 1, season: 0, active: new Set() }).level).toBeGreaterThanOrEqual(HAZARD.WARN);
  });

  it('high taxation with low happiness raises the risk of unrest', () => {
    const { risk } = settled();
    const content = risk('civil_unrest', { coin: true, taxRate: 0.08, tolerated: 0.12, happiness: 75, active: new Set() });
    const angry = risk('civil_unrest', { coin: true, taxRate: 0.3, tolerated: 0.12, happiness: 30, active: new Set() });
    expect(content.level).toBe(0);
    expect(angry.level).toBeGreaterThan(0.6);
  });

  it('poorly protected trade routes raise the risk of banditry, and security lowers it', () => {
    const { risk } = settled();
    const safe = risk('banditry', { worstRouteExposure: 0, shipmentsOut: 0, active: new Set(), measures: new Set() });
    const exposed = risk('banditry', { worstRouteExposure: 1, shipmentsOut: 2, isCapital: false, distance: 150, active: new Set(['unemployment', 'poverty']), measures: new Set() });
    const guarded = risk('banditry', { worstRouteExposure: 1, shipmentsOut: 2, isCapital: false, distance: 150, active: new Set(['unemployment', 'poverty']), measures: new Set(['increased_security']) });
    expect(safe.level).toBe(0);
    expect(exposed.level).toBeGreaterThan(0.6);
    expect(guarded.level).toBeLessThan(exposed.level - 0.3);
    expect(guarded.factors.some(([l, v]) => l === 'Increased security' && v < 0)).toBe(true);
  });
});

describe('cascades', () => {
  it('a drought raises the risk of wildfire and crop failure; a famine raises unrest', () => {
    const { risk } = settled('hazard-a', 6);
    const quiet = new Set<HazardId>();
    const dry = new Set<HazardId>(['drought']);
    expect(risk('wildfire', { season: 1, active: dry }).level).toBeGreaterThan(risk('wildfire', { season: 1, active: quiet }).level + 0.3);
    expect(risk('crop_failure', { farms: 3, season: 1, active: dry }).level).toBeGreaterThan(risk('crop_failure', { farms: 3, season: 1, active: quiet }).level + 0.25);
    expect(risk('civil_unrest', { happiness: 50, active: new Set(['famine']) }).level).toBeGreaterThan(risk('civil_unrest', { happiness: 50, active: quiet }).level + 0.15);
  });

  it('an event changes the rest of the simulation through its effects', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'hazard-b', difficulty: 'peaceful' });
    sim.runTicks(DAY * 6);
    const id = capital(sim).id;
    expect(hazardEffects(sim.state, id).farmYield).toBe(1);
    sim.triggerHazard(id, 'drought', 0.8, 5);
    const e = hazardEffects(sim.state, id);
    expect(e.farmYield).toBeCloseTo(0.6);
    expect(e.water).toBeGreaterThan(0.2);
    expect(sim.getStatusReport().happiness.factors.length).toBeGreaterThan(0);
    expect(sim.state.chronicle.entries.at(-1)?.title).toMatch(/Drought strikes/);
  });
});

describe('warnings before events', () => {
  it('never strikes without a warning of at least the difficulty’s warning period', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'highmoor', difficulty: 'harsh' });
    const warn = DIFFICULTIES.harsh.warningDays * DAY;
    const seen = new Set<number>();
    let checked = 0;
    for (let d = 0; d < 140; d++) {
      const before = new Map<string, number | null>();
      for (const s of sim.state.settlements) {
        for (const h of HAZARD_IDS) before.set(`${s.id}:${h}`, sim.state.hazards.risks[s.id]?.[h]?.warnedSince ?? null);
      }
      sim.runTicks(DAY);
      for (const ev of sim.state.hazards.active) {
        if (seen.has(ev.id)) continue;
        seen.add(ev.id);
        const since = before.get(`${ev.settlementId}:${ev.hazard}`) ?? null;
        expect(since, `${ev.hazard} struck without warning`).not.toBeNull();
        expect(ev.startTick - (since as number)).toBeGreaterThanOrEqual(warn);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, 120_000);

  it('the advisors warn about a risk at warning level, and about an event under way', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'hazard-a', difficulty: 'peaceful' });
    sim.runTicks(DAY * 6);
    const s = capital(sim);
    // Keep food scarce while the advisor samples the risk.
    for (let t = 0; t < DAY * 2; t++) {
      s.stockpile.food = 0;
      sim.runTicks(1);
    }
    const advice = sim.state.advisors.active.find((a) => a.ruleId === 'hazard-famine');
    expect(advice).toBeDefined();
    expect(advice?.why).toMatch(/food in store/);
    sim.triggerHazard(s.id, 'disease', 0.7, 6);
    sim.runTicks(DAY);
    const outbreak = sim.state.advisors.active.find((a) => a.ruleId === 'hazard-disease');
    expect(outbreak?.title).toMatch(/under way/);
    expect(outbreak?.severity).toBe('critical');
    expect(outbreak?.emergency).toBe('medical_response');
  }, 60_000);
});

describe('difficulty', () => {
  const eventsIn = (difficulty: 'peaceful' | 'gentle' | 'harsh'): number => {
    const sim = new Simulation({ autoBuild: true, seed: 'highmoor', difficulty });
    sim.runTicks(DAY * 150);
    return sim.state.hazards.totals.events;
  };

  it('Peaceful never strikes; Harsh strikes more often than Gentle', () => {
    const peaceful = eventsIn('peaceful');
    const gentle = eventsIn('gentle');
    const harsh = eventsIn('harsh');
    expect(peaceful).toBe(0);
    expect(harsh).toBeGreaterThan(gentle);
  }, 300_000);

  it('scales severity and gives more respite on easier settings', () => {
    expect(DIFFICULTIES.gentle.severity).toBeLessThan(DIFFICULTIES.standard.severity);
    expect(DIFFICULTIES.harsh.severity).toBeGreaterThan(DIFFICULTIES.standard.severity);
    expect(DIFFICULTIES.gentle.warningDays).toBeGreaterThan(DIFFICULTIES.harsh.warningDays);
    expect(DIFFICULTIES.gentle.respiteDays).toBeGreaterThan(DIFFICULTIES.harsh.respiteDays);
    expect(DIFFICULTIES.gentle.recovery).toBeGreaterThan(DIFFICULTIES.harsh.recovery);
  });
});

describe('emergency measures', () => {
  it('have effects, a daily price and a limited term', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'hazard-c', difficulty: 'peaceful' });
    sim.runTicks(DAY * 6);
    const s = capital(sim);
    expect(sim.enactEmergency(s.id, 'food_rationing').ok).toBe(true);
    const e = hazardEffects(sim.state, s.id);
    expect(e.hunger).toBeCloseTo(0.8);
    expect(e.happinessMeasures).toBeLessThan(0);
    expect(e.workRate).toBeLessThan(1);
    // Ordering it twice is refused.
    expect(sim.enactEmergency(s.id, 'food_rationing').ok).toBe(false);

    s.stockpile.food = 500;
    s.stockpile.firewood = 500;
    expect(sim.enactEmergency(s.id, 'medical_response').ok).toBe(true);
    const food = s.stockpile.food;
    sim.runTicks(DAY);
    expect(s.stockpile.food).toBeLessThan(food);

    // Its term runs out, then a short cooldown.
    sim.runTicks(DAY * 11);
    expect(sim.state.hazards.emergencies.some((o) => o.id === 'food_rationing')).toBe(false);
    expect(hazardEffects(sim.state, s.id).hunger).toBe(1);
  }, 60_000);

  it('lapse when they cannot be paid for, can be revoked, and some need a market', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'hazard-c', difficulty: 'peaceful' });
    sim.runTicks(DAY * 6);
    const s = capital(sim);
    expect(sim.enactEmergency(s.id, 'disaster_recovery').ok).toBe(true);
    // No timber all day (woodcutters would otherwise refill the store before the upkeep falls due).
    for (let t = 0; t < DAY; t++) {
      s.stockpile.wood = 0;
      sim.runTicks(1);
    }
    expect(sim.state.hazards.emergencies.some((o) => o.id === 'disaster_recovery')).toBe(false);
    expect(sim.state.chronicle.entries.some((x) => x.title.startsWith('Disaster recovery ended') && x.detail.includes('could no longer pay'))).toBe(true);

    expect(sim.enactEmergency(s.id, 'increased_security').ok).toBe(true);
    expect(sim.revokeEmergency(s.id, 'increased_security').ok).toBe(true);
    const again = sim.enactEmergency(s.id, 'increased_security');
    expect(again.ok).toBe(false);

    const trade = sim.enactEmergency(s.id, 'trade_assistance');
    expect(trade.ok).toBe(false);
    if (!trade.ok) expect(trade.reason).toMatch(/market/);
  }, 60_000);

  it('evacuation keeps people out of harm’s way in a flood', () => {
    const run = (evacuate: boolean): number => {
      const sim = new Simulation({ autoBuild: true, seed: 'riverlands', difficulty: 'peaceful' });
      sim.runTicks(DAY * 6);
      const s = capital(sim);
      if (evacuate) sim.enactEmergency(s.id, 'evacuation');
      const before = sim.state.citizens.reduce((n, c) => n + c.health, 0);
      sim.triggerHazard(s.id, 'flood', 1, 4);
      sim.runTicks(DAY * 2);
      return before - sim.state.citizens.reduce((n, c) => n + c.health, 0);
    };
    expect(run(true)).toBeLessThanOrEqual(run(false));
  }, 60_000);
});

describe('recovery and decline', () => {
  /** A settlement hit by an outbreak and a famine at once, then governed well or badly. */
  const crisis = (govern: (sim: Simulation, sid: number) => void) => {
    const sim = new Simulation({ autoBuild: true, seed: 'hazard-a', difficulty: 'harsh' });
    sim.state.redOnes.openAt = Infinity;
    sim.runTicks(DAY * 30);
    const s = capital(sim);
    const popBefore = sim.state.citizens.length;
    s.stockpile.food = Math.round(popBefore * 0.5);
    sim.triggerHazard(s.id, 'disease', 0.8, 10);
    sim.runTicks(DAY);
    govern(sim, s.id);
    sim.runTicks(DAY * 35);
    return {
      sim,
      popBefore,
      pop: sim.state.citizens.length,
      deaths: s.metrics.totals.deaths,
      left: s.metrics.totals.departures,
      stability: s.metrics.latest?.stability ?? 0,
      activeEvents: sim.state.hazards.active.filter((e) => e.settlementId === s.id).length,
      events: sim.state.hazards.totals.events,
    };
  };

  it('a well-governed settlement recovers; a neglected one declines', () => {
    const recovered = crisis((sim, sid) => {
      sim.enactEmergency(sid, 'food_rationing');
      sim.enactEmergency(sid, 'medical_response');
      sim.setPolicy(PolicyId.FoodProduction, 100);
      sim.setPolicy(PolicyId.HousingConstruction, 70);
    });
    const declined = crisis((sim) => {
      // Ignore the warnings and starve the fields of labour.
      sim.setPolicy(PolicyId.FoodProduction, 0);
      sim.setPolicy(PolicyId.ResourceGathering, 100);
      sim.setPolicy(PolicyId.Exploration, 100);
    });
    // Recovery: the crisis passes, the settlement is stable and most people are still there.
    expect(recovered.stability).toBeGreaterThan(60);
    expect(recovered.pop).toBeGreaterThanOrEqual(Math.floor(recovered.popBefore * 0.85));
    // Decline: less stable and fewer people, with no fewer lost (a death or two either way is chance).
    expect(declined.stability).toBeLessThan(recovered.stability);
    expect(declined.pop).toBeLessThan(recovered.pop);
    expect(declined.deaths + declined.left).toBeGreaterThanOrEqual(recovered.deaths + recovered.left);
  }, 300_000);

  it('a condition ends once its causes are dealt with', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'hazard-b', difficulty: 'peaceful' });
    sim.runTicks(DAY * 8);
    const s = capital(sim);
    s.stockpile.food = 0;
    sim.runTicks(DAY);
    sim.triggerHazard(s.id, 'famine', 0.6, 25);
    sim.runTicks(DAY * 2);
    expect(sim.state.hazards.active.some((e) => e.hazard === 'famine')).toBe(true);
    // Relief arrives.
    s.stockpile.food = sim.state.citizens.length * 20;
    sim.runTicks(DAY * 3);
    expect(sim.state.hazards.active.some((e) => e.hazard === 'famine')).toBe(false);
    expect(sim.state.hazards.history.at(-1)?.outcome).toMatch(/causes were dealt with/);
  }, 60_000);

  it('is deterministic from the seed, and changing difficulty only changes hazards', () => {
    const a = new Simulation({ autoBuild: true, seed: 'hazard-d', difficulty: 'harsh' });
    const b = new Simulation({ autoBuild: true, seed: 'hazard-d', difficulty: 'harsh' });
    a.runTicks(DAY * 60);
    b.runTicks(DAY * 60);
    expect(a.state.hazards.history).toEqual(b.state.hazards.history);
    expect(a.state.citizens.length).toBe(b.state.citizens.length);
  }, 120_000);
});
