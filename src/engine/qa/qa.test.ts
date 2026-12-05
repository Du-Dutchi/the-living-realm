/**
 * Quality assurance: long runs with whole-realm invariants checked every
 * day, collected as violations and asserted once (per CLAUDE.md).
 *
 * - Conservation: goods in stores, on building sites and on carts equal what
 *   the realm started with plus everything produced minus everything consumed.
 * - Tasks: every held task exists and is held by the citizen holding it; no
 *   reservation outlives its holder.
 * - Deadlock: no citizen stands still in the same activity for days.
 * - Construction: no site stays unfinished for ever.
 * - Population: growth stays within what the realm can house and feed.
 * - Progression: every age's requirements can actually be met.
 */
import { describe, expect, it } from 'vitest';
import { TIME } from '../config/balance';
import { AGES, TECHNOLOGIES } from '../config/progress';
import { ageNumber } from '../progress';
import { Simulation } from '../core/Simulation';
import type { SimulationState } from '../core/types';
import { ALL_GOODS, type Good } from '../resources';
import { addSettlers } from '../scenarios';

const DAY = TIME.TICKS_PER_DAY;

interface Audit {
  readonly violations: string[];
  readonly days: number;
  readonly peakPopulation: number;
  readonly finalPopulation: number;
  readonly events: number;
}

/** Goods somewhere in the realm, by kind. */
function realmGoods(state: SimulationState): Record<Good, number> {
  const out = {} as Record<Good, number>;
  for (const g of ALL_GOODS) {
    let n = 0;
    for (const s of state.settlements) n += s.stockpile[g];
    for (const b of state.buildings) n += b.construction?.inTransit[g] ?? 0;
    for (const sh of state.trade.shipments) n += sh.cargo[g] + sh.bought[g];
    out[g] = n;
  }
  return out;
}

function ledgerNet(state: SimulationState): Record<Good, number> {
  const out = {} as Record<Good, number>;
  for (const g of ALL_GOODS) out[g] = state.settlements.reduce((n, s) => n + s.ledger.produced[g] - s.ledger.consumed[g], 0);
  return out;
}

/** Runs `days` days and checks the invariants every day. */
function audit(sim: Simulation, days: number, opts: { stuckDays?: number; siteDays?: number } = {}): Audit {
  const violations: string[] = [];
  const note = (v: string): void => {
    if (violations.length < 40) violations.push(v);
  };
  const state = sim.state;
  const start = realmGoods(state);
  const startNet = ledgerNet(state);
  const stuckDays = opts.stuckDays ?? 3;
  const siteDays = opts.siteDays ?? 45;
  const still = new Map<number, { key: string; since: number }>();
  const siteSince = new Map<number, number>();
  let peak = state.citizens.length;
  const knownSettlements = new Set(state.settlements.map((s) => s.id));
  const offset = {} as Record<Good, number>;
  for (const g of ALL_GOODS) offset[g] = 0;

  for (let d = 0; d < days; d++) {
    sim.runTicks(DAY);
    const tick = sim.clock.tick;
    const day = Math.floor(tick / DAY);
    // New settlements founded with stores that did not pass through a ledger.
    for (const s of state.settlements) {
      if (knownSettlements.has(s.id)) continue;
      knownSettlements.add(s.id);
    }
    // Conservation.
    const now = realmGoods(state);
    const net = ledgerNet(state);
    for (const g of ALL_GOODS) {
      const expected = start[g] + (net[g] - startNet[g]) + offset[g];
      if (Math.abs(now[g] - expected) > 1e-6 * Math.max(1, Math.abs(expected))) note(`day ${day}: ${g} ${now[g].toFixed(3)} in the realm, ledger says ${expected.toFixed(3)}`);
    }
    for (const s of state.settlements) for (const g of ALL_GOODS) if (s.stockpile[g] < -1e-9) note(`day ${day}: ${s.name} has negative ${g}`);
    // Tasks.
    const byId = new Map(state.citizens.map((c) => [c.id, c]));
    const taskIds = new Set(state.board.tasks.map((t) => t.id));
    for (const t of state.board.tasks) {
      if (t.reservedBy === null) continue;
      const holder = byId.get(t.reservedBy);
      if (!holder) note(`day ${day}: task ${t.id} (${t.kind}) reserved by citizen ${t.reservedBy}, who is gone`);
    }
    for (const c of state.citizens) {
      if (c.action.taskId !== null && !taskIds.has(c.action.taskId)) note(`day ${day}: ${c.name} holds task ${c.action.taskId}, which no longer exists`);
    }
    // Deadlock: same place, same activity, same phase for days (rest and sickness excepted).
    for (const c of state.citizens) {
      // Stuck = the same place and activity with no new decision for days (sampling alone would catch a child who plays in the same spot each morning).
      const key = `${Math.round(c.x * 4)},${Math.round(c.y * 4)},${c.activity},${c.action.phase},${c.action.taskId},${c.lastDecision?.tick ?? -1},${c.action.startedTick}`;
      const prev = still.get(c.id);
      if (!prev || prev.key !== key) still.set(c.id, { key, since: day });
      else if (day - prev.since >= stuckDays && c.action.phase !== 'resting' && c.sickTicks <= 0 && !c.journey) {
        note(`day ${day}: ${c.name} has been "${c.activity}" (${c.action.phase}) at ${c.x.toFixed(1)},${c.y.toFixed(1)} for ${day - prev.since} days`);
        still.set(c.id, { key, since: day });
      }
    }
    for (const id of still.keys()) if (!byId.has(id)) still.delete(id);
    // Construction that never finishes.
    for (const b of state.buildings) {
      if (b.stage === 'operating') {
        siteSince.delete(b.id);
        continue;
      }
      const since = siteSince.get(b.id) ?? day;
      siteSince.set(b.id, since);
      if (day - since === siteDays) note(`day ${day}: ${b.type} #${b.id} has been "${b.stage}" for ${siteDays} days`);
    }
    peak = Math.max(peak, state.citizens.length);
  }
  return { violations, days, peakPopulation: peak, finalPopulation: state.citizens.length, events: state.hazards.totals.events };
}

describe('long-running realms (QA)', () => {
  for (const seed of ['greenvale', 'highmoor', 'riverlands']) {
    it(`${seed}: two years on Standard with every invariant holding`, () => {
      const sim = new Simulation({ autoBuild: true, seed, difficulty: 'standard' });
      // This baseline measures unattended economic growth. Combat has its own scenarios.
      sim.state.redOnes.openAt = Infinity;
      const a = audit(sim, 80);
      expect(a.violations).toEqual([]);
      // Growth, but not runaway growth.
      expect(a.finalPopulation).toBeGreaterThan(12);
      expect(a.peakPopulation).toBeLessThan(120);
    }, 300_000);
  }

  it('a harsh realm with emergencies in force still conserves every good', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'qa-harsh', difficulty: 'harsh' });
    sim.runTicks(DAY * 30);
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    s.stockpile.food += 0; // touch nothing directly: only the ledger may move goods
    sim.enactEmergency(s.id, 'medical_response');
    sim.enactEmergency(s.id, 'food_rationing');
    sim.enactEmergency(s.id, 'disaster_recovery');
    const a = audit(sim, 40);
    expect(a.violations).toEqual([]);
  }, 300_000);

  it('a trading, expanding realm conserves goods across settlements and carts', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'highmoor', age: 4, difficulty: 'peaceful' });
    sim.runTicks(DAY * 80);
    // Wait (up to 30 days) for the timber and stone the new settlement needs.
    let r = sim.approveExpansion(212, 156);
    for (let d = 0; d < 30 && r.settlementId === null; d++) {
      sim.runTicks(DAY);
      r = sim.approveExpansion(212, 156);
    }
    expect(r.settlementId).not.toBeNull();
    const a = audit(sim, 60, { stuckDays: 4 });
    expect(sim.state.settlements.length).toBeGreaterThanOrEqual(2);
    expect(a.violations).toEqual([]);
  }, 300_000);
});

describe('large populations (QA)', () => {
  it('400 people crammed into a young village: goods conserved, nobody stuck, no runaway growth', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'qa-crowd', difficulty: 'standard' });
    sim.runTicks(DAY);
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    const added = addSettlers(sim.state, s.id, 388, sim.state.seed, sim.clock.tick);
    expect(added).toBe(388);
    const a = audit(sim, 20, { stuckDays: 4 });
    expect(a.violations).toEqual([]);
    // Overcrowding pushes people away rather than drawing more in.
    expect(a.peakPopulation).toBeLessThanOrEqual(400 + 10);
  }, 600_000);
});

describe('progression is always possible (data check)', () => {
  it('each age asks only for what earlier ages make possible', () => {
    const problems: string[] = [];
    AGES.forEach((age, k) => {
      if (k === 0) return;
      const prev = AGES[k - 1];
      if (!prev) return;
      for (const r of age.requirements) {
        if (r.kind === 'technologies') {
          const available = TECHNOLOGIES.filter((t) => ageNumber(t.age) === prev.number && !t.planned).length;
          if (r.target > available) problems.push(`${age.name}: needs ${r.target} ${prev.name} technologies but only ${available} can be researched`);
        }
        if (r.kind === 'infrastructure') {
          const level = r.level ?? 1;
          let best = 2;
          for (const t of TECHNOLOGIES) if (ageNumber(t.age) <= prev.number && !t.planned && t.roadLevel) best = Math.max(best, t.roadLevel);
          if (level > best) problems.push(`${age.name}: needs roads of level ${level}, but only level ${best} can be built by then`);
        }
        if (r.kind === 'settlements') {
          let extra = 0;
          for (const t of TECHNOLOGIES) if (ageNumber(t.age) <= prev.number && !t.planned) extra += t.effects?.settlements ?? 0;
          if (r.target > prev.maxSettlements + extra) problems.push(`${age.name}: needs ${r.target} settlements but the ${prev.name} can govern ${prev.maxSettlements + extra}`);
        }
        if (r.target <= 0) problems.push(`${age.name}: a requirement with no target`);
      }
    });
    expect(problems).toEqual([]);
  });
});
