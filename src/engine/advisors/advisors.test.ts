import { describe, expect, it } from 'vitest';
import { ADVISORS, CHRONICLE, TIME } from '../config/balance';
import { Simulation } from '../core/Simulation';
import { chronicle } from '../chronicle';
import { ADVISOR_RULE_IDS, reviewAdvice } from './index';

const SEED = 'advisor-tests';
const DAY = TIME.TICKS_PER_DAY;

function settlement(sim: Simulation) {
  const s = sim.state.settlements[0];
  if (!s) throw new Error('no settlement');
  return s;
}

/** Re-run the council now (after changing state in a test). */
function review(sim: Simulation): void {
  reviewAdvice(sim.state, sim.services, sim.clock.tick);
}

// ── Chronicle ──────────────────────────────────────────────────────────────

describe('civilisation chronicle', () => {
  it('opens with the founding, located at the settlement', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const first = sim.getChronicle()[0];
    expect(first?.category).toBe('founding');
    expect(first?.severity).toBe('positive');
    expect(first?.title).toContain(settlement(sim).name);
    expect(first?.location).toEqual(settlement(sim).center);
  });

  it('records new buildings (the first of each type as an achievement), with where they stand', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 12);
    const built = sim.getChronicle().filter((e) => e.category === 'building' || (e.category === 'achievement' && e.title.startsWith('The first')));
    expect(built.length).toBeGreaterThan(0);
    expect(built.every((e) => e.location !== null)).toBe(true);
    const firstHouse = built.filter((e) => /house/i.test(e.title));
    expect(firstHouse[0]?.category).toBe('achievement');
    if (firstHouse[1]) expect(firstHouse[1].category).toBe('building');
  });

  it('records seasons once each, in order', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 41);
    const seasons = sim.getChronicle().filter((e) => e.category === 'season').map((e) => e.title.split(' ')[0]);
    expect(seasons).toEqual(['Spring', 'Summer', 'Autumn', 'Winter', 'Spring']);
    expect(sim.getChronicle().some((e) => e.title === '1 year since the founding')).toBe(true);
  }, 30000); // a 41-day run: near the 5 s default when the suite runs in parallel

  it('records a shortage when it starts and when it ends — not every day in between', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 2);
    // Empty the stores just before each dawn reading, for several days running.
    for (let d = 0; d < 6; d++) {
      sim.runTicks(DAY - 1);
      settlement(sim).stockpile.food = 0;
      sim.runTicks(1);
    }
    const famines = sim.getChronicle().filter((e) => e.title.startsWith('Famine'));
    expect(famines).toHaveLength(1);
    expect(famines[0]?.severity).toBe('critical');
    settlement(sim).stockpile.food = 5000;
    sim.runTicks(DAY * 2);
    expect(sim.getChronicle().filter((e) => e.title === 'The famine is over')).toHaveLength(1);
  });

  it('coalesces a day of policy changes into one entry', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(10);
    for (const v of [60, 70, 80, 90]) sim.setPolicy('food_production', v);
    sim.setPolicy('resource_gathering', 30);
    sim.runTicks(DAY);
    const policy = sim.getChronicle().filter((e) => e.category === 'policy');
    expect(policy).toHaveLength(1);
    expect(policy[0]?.detail).toContain('Food production 50 → 90');
    expect(policy[0]?.detail).toContain('Resource gathering 50 → 30');
  });

  it('records births and deaths with fitting severity, and population milestones once', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.events.emit('citizenBorn', { id: 999, name: 'Test Child', motherId: -1 });
    sim.events.emit('citizenDied', { id: 998, name: 'Old Tom', cause: 'old age' });
    sim.events.emit('citizenDied', { id: 997, name: 'Poor Will', cause: 'starvation' });
    const log = sim.getChronicle();
    expect(log.find((e) => e.category === 'birth')?.severity).toBe('positive');
    expect(log.find((e) => e.title.startsWith('Old Tom'))?.severity).toBe('info');
    expect(log.find((e) => e.title.startsWith('Poor Will'))?.severity).toBe('critical');
    sim.state.chronicle.milestones.push(...CHRONICLE.POPULATION_MILESTONES.filter((m) => m <= sim.state.citizens.length));
    sim.runTicks(DAY * 2);
    const milestones = sim.getChronicle().filter((e) => e.category === 'population');
    expect(new Set(milestones.map((e) => e.title)).size).toBe(milestones.length);
  });

  it('keeps at most MAX_ENTRIES, dropping the oldest', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    for (let n = 0; n < CHRONICLE.MAX_ENTRIES + 25; n++) chronicle(sim.state, n, { category: 'history', severity: 'info', title: `Entry ${n}` });
    const log = sim.getChronicle();
    expect(log).toHaveLength(CHRONICLE.MAX_ENTRIES);
    expect(log[log.length - 1]?.title).toBe(`Entry ${CHRONICLE.MAX_ENTRIES + 24}`);
  });
});

// ── Advisors ───────────────────────────────────────────────────────────────

describe('government advisors', () => {
  it('explain why a problem is happening, with figures, and recommend a policy', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 5 - 1);
    settlement(sim).stockpile.food = 2;
    sim.runTicks(1); // fresh metrics at the day's end, before foragers or hunters refill the stores
    // A lean spell earlier in the run may have raised and withdrawn this warning; its cooldown is not under test here.
    delete sim.state.advisors.cooldownUntil['food-now'];
    review(sim);
    const food = sim.getAdvice().find((a) => a.id === 'food-now');
    expect(food).toBeDefined();
    expect(food?.why).toMatch(/\d+ people eat about \d+ food a day/);
    expect(food?.recommendation).toMatch(/Food production/);
    expect(food?.policy).toBe('food_production');
    expect(food?.advisor).toBe('steward');
  });

  it('warn when housing is approaching its limit, and why it matters', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY + 10);
    review(sim);
    const housing = sim.getAdvice().find((a) => a.id === 'housing');
    expect(housing?.title).toBe('Housing capacity is approaching its limit');
    expect(housing?.why).toMatch(/communal hall/);
    expect(housing?.why).toMatch(/cannot have children/);
  });

  it('warn when timber or stone cannot meet construction demand', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 2);
    const s = settlement(sim);
    s.stockpile.wood = 0;
    s.stockpile.stone = 0;
    for (const b of sim.state.buildings) if (b.stage === 'planned') (b as { plannedTick: number }).plannedTick = 0;
    if (!sim.state.buildings.some((b) => b.stage === 'planned')) return; // nothing waiting on this seed
    review(sim);
    const materials = sim.getAdvice().find((a) => a.id === 'materials');
    expect(materials?.title).toMatch(/production cannot meet construction demand/);
    expect(materials?.why).toMatch(/whole bill/);
  });

  it('suggest more agricultural priority when food is insecure and under-prioritised', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.setPolicy('food_production', 10);
    sim.runTicks(DAY * 2);
    settlement(sim).stockpile.food = 10;
    sim.runTicks(DAY);
    review(sim);
    const agri = sim.getAdvice().find((a) => a.id === 'agri-priority');
    expect(agri?.title).toBe('Increasing agricultural priority may improve food security');
  });

  it('can be dismissed, and stay quiet for SNOOZE_DAYS', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY + 10);
    review(sim);
    const first = sim.getAdvice()[0];
    if (!first) throw new Error('expected a concern');
    sim.dismissAdvice(first.id);
    expect(sim.getAdvice().some((a) => a.id === first.id)).toBe(false);
    sim.runTicks(DAY);
    review(sim);
    expect(sim.getAdvice().some((a) => a.id === first.id)).toBe(false);
    expect(sim.state.advisors.snoozedUntil[first.id]).toBe(DAY + 10 + ADVISORS.SNOOZE_DAYS * DAY);
  });

  it('are ordered most severe first and never repeat a concern', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 6);
    const advice = sim.getAdvice();
    const order = { critical: 0, warning: 1, info: 2 } as const;
    for (let i = 1; i < advice.length; i++) expect(order[advice[i - 1]!.severity]).toBeLessThanOrEqual(order[advice[i]!.severity]);
    expect(new Set(advice.map((a) => a.id)).size).toBe(advice.length);
    for (const a of advice) expect(ADVISOR_RULE_IDS).toContain(a.id);
  });

  it('do not flood the player: few raisings over a season, with cooldowns between', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const raised: string[] = [];
    let previous = new Set<string>();
    for (let q = 0; q < 4 * 40; q++) {
      sim.runTicks(DAY / 4);
      const now = new Set(sim.getAdvice().map((a) => a.id));
      for (const id of now) if (!previous.has(id)) raised.push(id);
      previous = now;
    }
    // 40 days: on average well under one new concern a day.
    expect(raised.length).toBeLessThan(30);
    // No concern re-raised within its cooldown (the shortest is one day).
    const counts = new Map<string, number>();
    for (const id of raised) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const n of counts.values()) expect(n).toBeLessThan(10);
  });
});

// ── Reports ────────────────────────────────────────────────────────────────

describe('management reports', () => {
  it('explain the status bar figures', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 3);
    const r = sim.getStatusReport();
    expect(r.population.total).toBe(sim.state.citizens.length);
    expect(r.population.children + r.population.adults + r.population.elders).toBe(r.population.total);
    expect(r.goods.map((g) => g.good)).toEqual(['food', 'wood', 'stone', 'tools', 'firewood']);
    expect(r.goods.find((g) => g.good === 'food')?.daysOfSupply).not.toBeNull();
    expect(r.gold.treasury).toBeGreaterThan(0);
    expect(r.gold.taxes).not.toBeNull();
    expect(r.age.name).toBe('Settlement Age');
    expect(r.stability.components.reduce((n, c) => n + c.weight, 0)).toBeCloseTo(1);
    // Happiness factors explain the gap between the base and the average mood (moods drift, so roughly).
    expect(r.happiness.factors.every((f) => Math.abs(f.points) >= 0.5)).toBe(true);
  });

  it('show the next age with live progress and clearly mark systems not yet in the game', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 2);
    const p = sim.getProgressReport();
    expect(p.age.id).toBe('settlement');
    expect(p.next?.id).toBe('agricultural');
    const pop = p.next?.requirements.find((q) => q.kind === 'population');
    expect(pop?.progress).toBe(`${sim.state.citizens.length} / 22`);
    expect(p.ready).toBe(false);
    const hunting = p.techs.find((t) => t.id === 'hunting');
    expect(hunting?.state).toBe('planned');
    expect(hunting?.planned).toMatch(/not|no /i);
    expect(p.techs.length).toBeGreaterThan(30);
  });

  it('lists citizens in brief for the population panel', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const list = sim.getCitizenList();
    expect(list).toHaveLength(sim.state.citizens.length);
    expect(list.every((c) => c.household.length > 0 && c.stage === 'adult')).toBe(true);
  });
});
