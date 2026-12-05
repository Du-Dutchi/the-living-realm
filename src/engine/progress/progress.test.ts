import { describe, expect, it } from 'vitest';
import { BuildingType } from '../buildings';
import { TIME } from '../config/balance';
import { Simulation } from '../core/Simulation';
import { Feature, PolicyId } from '../policies';
import { taxRate } from '../trade';
import {
  AGES,
  CHARTERS,
  TECHNOLOGIES,
  buildingUnlocked,
  chooseResearch,
  featureUnlocked,
  gainKnowledge,
  maxRoadLevel,
  maxSettlements,
  modifiers,
  readyForNextAge,
  requirementStatus,
  researchable,
  techDef,
  techState,
} from './index';

const DAY = TIME.TICKS_PER_DAY;

describe('historical ages and technologies (data)', () => {
  it('defines five ages, each with requirements of several kinds and a choice of two charters', () => {
    expect(AGES.map((a) => a.id)).toEqual(['settlement', 'agricultural', 'commercial', 'kingdom', 'imperial']);
    for (const a of AGES.slice(1)) {
      const kinds = new Set(a.requirements.map((r) => r.kind));
      // Achievements, not just spending: people, food, stability, knowledge, technologies and roads at least.
      for (const k of ['population', 'food_days', 'stability', 'knowledge', 'technologies', 'infrastructure'] as const) expect(kinds.has(k)).toBe(true);
      expect(a.charters).toHaveLength(2);
      for (const c of a.charters) expect(CHARTERS.some((x) => x.id === c)).toBe(true);
    }
  });

  it('every prerequisite exists and belongs to the same or an earlier age', () => {
    const order = AGES.map((a) => a.id);
    for (const t of TECHNOLOGIES) {
      for (const r of t.requires) {
        const req = techDef(r);
        expect(order.indexOf(req.age)).toBeLessThanOrEqual(order.indexOf(t.age));
      }
      expect(t.benefit.length).toBeGreaterThan(10);
    }
  });

  it('marks unimplemented systems as planned rather than simulating them', () => {
    const planned = TECHNOLOGIES.filter((t) => t.planned).map((t) => t.id);
    for (const id of ['hunting', 'livestock', 'milling', 'castles', 'hospitals', 'schools', 'universities', 'diplomacy'] as const) expect(planned).toContain(id);
    for (const t of TECHNOLOGIES.filter((x) => x.planned)) {
      expect(t.effects ?? {}).toEqual({});
      expect(t.buildings ?? []).toEqual([]);
      expect(t.features ?? []).toEqual([]);
    }
  });
});

describe('the Settlement Age', () => {
  it('starts with nothing researched and later systems locked', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'progress-a' });
    const st = sim.state;
    expect(st.progress.age).toBe(1);
    expect(st.progress.researched).toEqual([]);
    for (const b of [BuildingType.Granary, BuildingType.Workshop, BuildingType.Market, BuildingType.Scriptorium]) expect(buildingUnlocked(st, b)).toBe(false);
    for (const b of [BuildingType.House, BuildingType.Farm, BuildingType.Well, BuildingType.Warehouse]) expect(buildingUnlocked(st, b)).toBe(true);
    expect(featureUnlocked(st, Feature.Taxation)).toBe(false);
    expect(featureUnlocked(st, Feature.Trade)).toBe(false);
    expect(featureUnlocked(st, Feature.Bridges)).toBe(false);
    expect(maxRoadLevel(st)).toBe(2);
    expect(maxSettlements(st)).toBe(2);
    // No coin, so no tax, whatever the policy says.
    sim.setPolicy(PolicyId.Taxation, 100);
    expect(taxRate(st, st.settlements[0]?.id ?? 0)).toBe(0);
  });

  it('scholars at the hall produce knowledge and research completes technologies', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'progress-a' });
    sim.runTicks(DAY * 25);
    const p = sim.state.progress;
    expect(p.knowledge).toBeGreaterThan(5);
    expect(p.researched.length + (p.research ? 1 : 0)).toBeGreaterThan(0);
    expect(sim.state.citizens.some((c) => c.occupation === 'scholar')).toBe(true);
  }, 60_000);
});

describe('research', () => {
  it('follows the council’s priorities: each field answers to a policy', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'progress-b' });
    const eff = sim.state.policies.effective as Record<string, number>;
    for (const k of Object.keys(eff)) eff[k] = 0.2;
    eff.research = 3;
    expect(chooseResearch(sim.state)?.category).toBe('learning');
    eff.research = 0.2;
    eff.food_production = 3;
    expect(chooseResearch(sim.state)?.category).toBe('agriculture');
  });

  it('spends knowledge on one technology at a time, carries the overflow on and applies the benefit', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'progress-b' });
    const st = sim.state;
    const eff = st.policies.effective as Record<string, number>;
    for (const k of Object.keys(eff)) eff[k] = 0.1;
    eff.housing_construction = 3; // civic first: Pottery
    expect(modifiers(st).spoilage).toBe(0);
    gainKnowledge(st, techDef('pottery').cost + 5, 10);
    expect(st.progress.researched).toContain('pottery');
    expect(modifiers(st).spoilage).toBeCloseTo(-0.25);
    expect(st.progress.research?.points).toBeCloseTo(5);
    expect(st.chronicle.entries.some((e) => e.category === 'knowledge' && e.title.includes('pottery'))).toBe(true);
  });

  it('never researches planned technologies, even when their age and prerequisites are reached', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'progress-c', age: 5 });
    const st = sim.state;
    expect(techState(st, techDef('hunting'))).toBe('planned');
    expect(techState(st, techDef('universities'))).toBe('planned');
    gainKnowledge(st, 100_000, 10);
    for (const t of TECHNOLOGIES) {
      expect(st.progress.researched.includes(t.id)).toBe(!t.planned);
    }
    expect(researchable(st)).toEqual([]);
  });

  it('a later starting age knows the earlier ages’ technologies and unlocks their systems', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'progress-c', age: 3 });
    const st = sim.state;
    expect(st.progress.age).toBe(3);
    expect(st.progress.researched).toContain('raised_granaries');
    expect(st.progress.researched).toContain('bridge_building');
    expect(st.progress.researched).not.toContain('coinage');
    expect(buildingUnlocked(st, BuildingType.Granary)).toBe(true);
    expect(buildingUnlocked(st, BuildingType.Workshop)).toBe(true);
    expect(buildingUnlocked(st, BuildingType.Market)).toBe(false);
    expect(featureUnlocked(st, Feature.Bridges)).toBe(true);
    expect(maxRoadLevel(st)).toBe(2);
    gainKnowledge(st, techDef('road_building').cost * 20, 10);
    expect(maxRoadLevel(st)).toBe(3);
  });
});

describe('proclaiming a new age', () => {
  it('needs every requirement met, then a charter, and the charter’s trade-off takes effect', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'riverlands' });
    sim.state.redOnes.openAt = Infinity;
    expect(sim.proclaimAge('open_fields').ok).toBe(false);
    let ready = false;
    for (let d = 0; d < 90 && !ready; d++) {
      sim.runTicks(DAY);
      ready = readyForNextAge(sim.state) !== null;
    }
    expect(ready).toBe(true);
    const next = AGES[1];
    if (!next) throw new Error('no second age');
    expect(requirementStatus(sim.state, next).every((r) => r.met)).toBe(true);
    // A charter of another age is refused.
    expect(sim.proclaimAge('free_markets').ok).toBe(false);
    const before = modifiers(sim.state);
    const r = sim.proclaimAge('open_fields');
    expect(r.ok).toBe(true);
    expect(sim.state.progress.age).toBe(2);
    expect(sim.state.progress.charters).toEqual(['open_fields']);
    const after = modifiers(sim.state);
    expect(after.farmYield).toBeCloseTo(before.farmYield + 0.15);
    expect(after.forageYield).toBeCloseTo(before.forageYield - 0.3);
    expect(sim.state.chronicle.entries.at(-1)?.category).toBe('history');
    // Age II technologies are now open to the scholars.
    expect(techState(sim.state, techDef('raised_granaries'))).not.toBe('locked');
    expect(sim.getProgressReport().age.id).toBe('agricultural');
  }, 120_000);

  it('progress is deterministic from the seed', () => {
    const a = new Simulation({ autoBuild: true, seed: 'progress-d' });
    const b = new Simulation({ autoBuild: true, seed: 'progress-d' });
    a.runTicks(DAY * 12);
    b.runTicks(DAY * 12);
    expect(a.state.progress).toEqual(b.state.progress);
  }, 60_000);
});
