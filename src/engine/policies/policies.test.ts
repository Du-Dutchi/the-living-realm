import { describe, expect, it } from 'vitest';
import { scoreWork, evaluateOptions, type WorkScoreInputs } from '../ai';
import { projectWorkforce } from '../ai/governance';
import { AI, NEEDS, POLICY, TASKS, TIME } from '../config/balance';
import { Simulation } from '../core/Simulation';
import type { TickContext } from '../core/types';
import { plannedTaskCount } from '../tasks';
import {
  Feature,
  IMPLEMENTED_FEATURES,
  LABOUR_POLICY,
  POLICY_DEFS,
  POLICY_IDS,
  POLICY_PRESETS,
  PolicyId,
  applyPreset,
  clampPolicyValue,
  createPolicyState,
  easeTowards,
  isPolicyAvailable,
  normalisePolicies,
  policyShares,
  setPolicyValue,
  sharesToMultipliers,
  targetMultipliers,
  type PolicyDef,
} from './index';

const all = (): boolean => true;
const sum = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);

describe('priority normalisation', () => {
  it('turns equal sliders into equal shares that sum to 1', () => {
    const shares = normalisePolicies({ a: 50, b: 50, c: 50, d: 50 }, all);
    expect(sum(shares)).toBeCloseTo(1);
    for (const v of Object.values(shares)) expect(v).toBeCloseTo(0.25);
  });

  it('raising one policy lowers the relative priority of every other', () => {
    const before = normalisePolicies({ a: 50, b: 50, c: 50 }, all);
    const after = normalisePolicies({ a: 90, b: 50, c: 50 }, all);
    expect(after.a).toBeGreaterThan(before.a);
    expect(after.b).toBeLessThan(before.b);
    expect(after.c).toBeLessThan(before.c);
    expect(sum(after)).toBeCloseTo(1);
  });

  it('is scale-invariant: only ratios matter', () => {
    const low = normalisePolicies({ a: 10, b: 30 }, all);
    const high = normalisePolicies({ a: 25, b: 75 }, all);
    expect(low.a).toBeCloseTo(high.a);
    expect(low.a).toBeCloseTo(0.25);
  });

  it('gives a zero slider zero priority, and all-zero gives all zero', () => {
    expect(normalisePolicies({ a: 0, b: 40 }, all)).toEqual({ a: 0, b: 1 });
    expect(normalisePolicies({ a: 0, b: 0 }, all)).toEqual({ a: 0, b: 0 });
  });

  it('excludes unavailable policies from the share entirely', () => {
    const shares = normalisePolicies({ a: 50, b: 50, locked: 100 }, (id) => id !== 'locked');
    expect(shares.locked).toBe(0);
    expect(shares.a).toBeCloseTo(0.5);
    expect(shares.b).toBeCloseTo(0.5);
  });

  it('clamps slider values to 0..100 and rejects non-numbers', () => {
    expect(clampPolicyValue(150)).toBe(100);
    expect(clampPolicyValue(-5)).toBe(0);
    expect(clampPolicyValue(Number.NaN)).toBe(0);
    expect(clampPolicyValue(42.4)).toBe(42);
    expect(normalisePolicies({ a: 500, b: 100 }, all).a).toBeCloseTo(0.5);
  });

  it('maps an even split to multiplier 1 regardless of how many policies exist', () => {
    for (const n of [2, 3, 6, 10]) {
      const values = Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, 50]));
      const m = sharesToMultipliers(normalisePolicies(values, all), n);
      for (const v of Object.values(m)) expect(v).toBeCloseTo(1);
    }
  });

  it('caps a single dominant policy at MAX_MULTIPLIER', () => {
    const m = sharesToMultipliers(normalisePolicies({ a: 100, b: 0, c: 0, d: 0 }, all), 4);
    expect(m.a).toBe(POLICY.MAX_MULTIPLIER);
    expect(m.b).toBe(0);
  });

  it('uses only implemented systems for the real policy set', () => {
    const state = createPolicyState();
    const shares = policyShares(state.values);
    const available = POLICY_DEFS.filter((d) => isPolicyAvailable(d));
    expect(sum(shares)).toBeCloseTo(1);
    for (const d of POLICY_DEFS) if (!isPolicyAvailable(d)) expect(shares[d.id]).toBe(0);
    expect(available.map((d) => d.id).sort()).toEqual(
      [
        PolicyId.FoodProduction,
        PolicyId.ResourceGathering,
        PolicyId.HousingConstruction,
        PolicyId.Trade,
        PolicyId.Industry,
        PolicyId.Infrastructure,
        PolicyId.Exploration,
        PolicyId.Research,
        PolicyId.Taxation,
      ].sort(),
    );
  });
});

describe('policy registry', () => {
  it('defines the founding-age policies', () => {
    expect(POLICY_IDS).toEqual([
      'food_production',
      'resource_gathering',
      'housing_construction',
      'trade',
      'industry',
      'defence',
      'infrastructure',
      'exploration',
      'research',
      'taxation',
    ]);
    for (const d of POLICY_DEFS) {
      expect(d.description.length).toBeGreaterThan(10);
      expect(d.whenHigh.length).toBeGreaterThan(10);
      expect(d.whenLow.length).toBeGreaterThan(10);
    }
  });

  it('marks policies unavailable until their system ships', () => {
    const defence = POLICY_DEFS.find((d) => d.id === PolicyId.Defence) as PolicyDef;
    expect(isPolicyAvailable(defence)).toBe(false);
    const withMilitia = new Set([...IMPLEMENTED_FEATURES, Feature.Military]);
    expect(isPolicyAvailable(defence, withMilitia)).toBe(true);
    // Trade shipped in phase 10.
    expect(isPolicyAvailable(POLICY_DEFS.find((d) => d.id === PolicyId.Trade) as PolicyDef)).toBe(true);
    // Construction shipped in phase 5.
    expect(isPolicyAvailable(POLICY_DEFS.find((d) => d.id === PolicyId.HousingConstruction) as PolicyDef)).toBe(true);
  });

  it('supports future policies: a new available policy simply takes a share', () => {
    const futureFeatures = new Set([...IMPLEMENTED_FEATURES, Feature.Military]);
    const values = { ...createPolicyState().values };
    const shares = policyShares(values, futureFeatures);
    // Nine labour policies at 50 each (Taxation is a rate and takes no share).
    expect(shares.defence).toBeCloseTo(1 / 9);
    expect(targetMultipliers(values, futureFeatures).defence).toBeCloseTo(1);
  });

  it('keeps rate policies (Taxation) out of the labour shares', () => {
    const values = { ...createPolicyState().values, taxation: 80 };
    const shares = policyShares(values);
    expect(shares.taxation).toBe(0);
    expect(sum(shares)).toBeCloseTo(1);
    expect(targetMultipliers(values).taxation).toBeCloseTo(80 / 50);
    // Raising taxes changes no labour priority.
    const low = targetMultipliers({ ...values, taxation: 0 });
    expect(low.food_production).toBeCloseTo(targetMultipliers(values).food_production);
  });

  it('routes every labour category to an existing policy', () => {
    for (const policy of Object.values(LABOUR_POLICY)) expect(POLICY_IDS).toContain(policy);
  });
});

describe('presets', () => {
  it('provides the five named presets with valid values for every policy', () => {
    expect(POLICY_PRESETS.map((p) => p.name)).toEqual([
      'Survival',
      'Balanced development',
      'Economic growth',
      'Expansion',
      'Security',
    ]);
    for (const p of POLICY_PRESETS) {
      for (const id of POLICY_IDS) {
        expect(p.values[id]).toBeGreaterThanOrEqual(0);
        expect(p.values[id]).toBeLessThanOrEqual(100);
      }
    }
  });

  it('applies a preset and recognises it, then becomes custom when a slider moves', () => {
    const state = createPolicyState();
    expect(state.presetId).toBe('balanced');
    applyPreset(state, 'survival');
    expect(state.presetId).toBe('survival');
    const shares = policyShares(state.values);
    expect(shares.food_production).toBeGreaterThan(0.4);
    for (const id of POLICY_IDS) if (id !== 'food_production') expect(shares[id]).toBeLessThan(shares.food_production);
    setPolicyValue(state, 'food_production', 10);
    expect(state.presetId).toBeNull();
  });

  it('Survival favours food and Economic growth favours resources', () => {
    const shareOf = (id: 'survival' | 'economic_growth') => {
      const state = createPolicyState();
      applyPreset(state, id);
      return policyShares(state.values);
    };
    expect(shareOf('survival').food_production).toBeGreaterThan(shareOf('survival').resource_gathering);
    expect(shareOf('economic_growth').resource_gathering).toBeGreaterThan(shareOf('economic_growth').food_production);
  });
});

describe('gradual adoption', () => {
  it('eases effective weights towards the target instead of jumping', () => {
    const effective = { a: 1, b: 1 };
    const target = { a: 2, b: 0 };
    easeTowards(effective, target, 1);
    expect(effective.a).toBeGreaterThan(1);
    expect(effective.a).toBeLessThan(1.05);
    easeTowards(effective, target, POLICY.ADJUST_TICKS);
    expect(effective.a).toBeGreaterThan(1.6); // ~63 %+ after one time constant
    easeTowards(effective, target, POLICY.ADJUST_TICKS * 10);
    expect(effective).toEqual(target);
  });

  it('a slider change reaches the AI over about a day, not instantly', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'policy-tests' });
    const before = sim.state.policies.effective.food_production;
    sim.setPolicy('food_production', 100);
    sim.setPolicy('resource_gathering', 0);
    sim.runTicks(1);
    const afterOneTick = sim.state.policies.effective.food_production;
    expect(afterOneTick).toBeGreaterThan(before);
    expect(afterOneTick).toBeLessThan(before + 0.05);
    sim.runTicks(TIME.TICKS_PER_DAY * 3);
    // Two policies available: 100/0 ⇒ shares 1/0 ⇒ target ×2 / ×0. ~95 % there after three days.
    const target = targetMultipliers(sim.state.policies.values);
    expect(target.food_production).toBeCloseTo(2);
    expect(sim.state.policies.effective.food_production).toBeGreaterThan(0.94 * target.food_production);
    expect(sim.state.policies.effective.resource_gathering).toBeLessThan(0.1);
  });
});

describe('task scoring', () => {
  const base: WorkScoreInputs = {
    policy: 1,
    demand: 1,
    needs: 1,
    skillLevel: 0.5,
    waitedTicks: 0,
    tripTiles: 20,
    amount: 50,
    yieldPerTrip: 6,
    sameOccupation: false,
  };
  const score = (patch: Partial<WorkScoreInputs>): number => scoreWork({ ...base, ...patch }).score;

  it('reports every evaluation factor', () => {
    expect(Object.keys(scoreWork(base).factors).sort()).toEqual(
      ['accessibility', 'availability', 'demand', 'needs', 'occupation', 'policy', 'skill', 'urgency'].sort(),
    );
  });

  it('scales with policy priority, and is zero when the policy is zero', () => {
    expect(score({ policy: 2 })).toBeCloseTo(score({ policy: 1 }) * 2);
    expect(score({ policy: 0 })).toBe(0);
  });

  it('rises with local demand', () => {
    expect(score({ demand: 1.2 })).toBeGreaterThan(score({ demand: 0.5 }));
  });

  it('falls when personal needs make the trip unwise', () => {
    expect(score({ needs: 0.3 })).toBeLessThan(score({ needs: 1 }));
  });

  it('favours skilled citizens', () => {
    expect(score({ skillLevel: 0.9 })).toBeGreaterThan(score({ skillLevel: 0.1 }));
  });

  it('grows more urgent the longer a task waits, up to a cap', () => {
    expect(score({ waitedTicks: 2000 })).toBeGreaterThan(score({ waitedTicks: 0 }));
    expect(score({ waitedTicks: 1e9 })).toBeCloseTo(score({ waitedTicks: 0 }) * (1 + AI.URGENCY_MAX_BONUS));
  });

  it('prefers accessible (nearer) work', () => {
    expect(score({ tripTiles: 5 })).toBeGreaterThan(score({ tripTiles: 60 }));
    // Distance halves accessibility at 2 × DISTANCE_HALF round-trip tiles.
    expect(scoreWork({ ...base, tripTiles: 2 * AI.DISTANCE_HALF }).factors.accessibility).toBeCloseTo(0.5);
  });

  it('discounts nearly exhausted sites', () => {
    expect(score({ amount: 2 })).toBeLessThan(score({ amount: 50 }));
    expect(score({ amount: 0 })).toBe(0);
  });

  it('gives a bonus for the citizen’s own trade', () => {
    expect(score({ sameOccupation: true })).toBeCloseTo(score({}) * AI.OCCUPATION_BONUS);
  });
});

describe('policy in the live AI', () => {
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

  it('emergency survival needs beat even maximum policy emphasis', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'policy-tests' });
    sim.runTicks(30);
    for (const id of POLICY_IDS) sim.state.settlements[0]!.policy.effective[id] = POLICY.MAX_MULTIPLIER;
    const c = sim.state.citizens[0];
    if (!c) throw new Error('no citizen');
    c.hunger = NEEDS.CRITICAL_HUNGER + 5;
    const best = evaluateOptions(c, ctxOf(sim))[0];
    expect(best?.plan.kind).toBe('eat');
  });

  it('work options carry the effective policy weight as their policy factor', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'policy-tests' });
    sim.runTicks(30);
    sim.state.settlements[0]!.policy.effective.food_production = 1.7;
    const c = sim.state.citizens[0];
    if (!c) throw new Error('no citizen');
    const food = evaluateOptions(c, ctxOf(sim)).find((o) => o.plan.category === 'food');
    expect(food?.factors.policy).toBeCloseTo(1.7);
  });

  it('the planner posts more tasks for emphasised work and none for ignored work', () => {
    expect(plannedTaskCount('food', 0)).toBe(0);
    expect(plannedTaskCount('food', 1)).toBe(TASKS.MAX_OPEN.food);
    expect(plannedTaskCount('food', 2.5)).toBe(TASKS.MAX_OPEN.food * POLICY.PLANNER_MAX_SCALE);
    expect(plannedTaskCount('stone', 0.2)).toBe(Math.round(TASKS.MAX_OPEN.stone * POLICY.PLANNER_MIN_SCALE));

    const sim = new Simulation({ autoBuild: true, seed: 'policy-tests' });
    sim.setPolicy('food_production', 100);
    sim.setPolicy('resource_gathering', 10);
    sim.runTicks(TIME.TICKS_PER_DAY * 2);
    const count = (cat: string) => sim.state.board.tasks.filter((t) => t.category === cat).length;
    expect(count('food')).toBeGreaterThan(TASKS.MAX_OPEN.food);
    expect(count('wood')).toBeLessThan(TASKS.MAX_OPEN.wood);
  });

  it('projects the workforce towards the slider targets before behaviour catches up', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'policy-tests' });
    sim.runTicks(60);
    sim.setPolicy('food_production', 100);
    sim.setPolicy('resource_gathering', 0);
    const projected = projectWorkforce(ctxOf(sim));
    expect(projected.resource_gathering).toBe(0);
    expect(projected.food_production).toBeGreaterThan(0);
    expect(sum(projected)).toBe(sim.state.citizens.length);
  });

  it('the governance report flags a looming food shortage', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'policy-tests' });
    const settlement = sim.state.settlements[0];
    if (!settlement) throw new Error('no settlement');
    settlement.stockpile.food = 5;
    sim.setPolicy('food_production', 0);
    const report = sim.getGovernanceReport();
    expect(report.stats.foodDays).toBeLessThan(1);
    expect(report.warnings.some((w) => w.severity === 'danger' && /food/i.test(w.message))).toBe(true);
    expect(report.warnings.some((w) => /neglected/i.test(w.message))).toBe(true);
  });
});
