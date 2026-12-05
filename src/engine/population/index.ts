/**
 * Population module: the life course and migration.
 *
 * Once a day (PopulationSystem):
 *   · everyone ages (lifespans compressed by POPULATION.AGE_YEARS_PER_YEAR);
 *     children become adults at ADULT_AGE and elders at ELDER_AGE;
 *   · elders may die of old age (hazard rising exponentially with age);
 *   · unattached adults may marry and form a household;
 *   · couples may have a child, if the mother is of child-bearing age, their
 *     house has a free bed and living conditions allow (food security,
 *     health, happiness and stability all scale the chance);
 *   · households may leave a failing settlement (stability below
 *     EMIGRATION.STABILITY_THRESHOLD);
 *   · newcomers (a single adult or a couple) may arrive when a house has room,
 *     food is plentiful and the settlement is stable;
 *   · households are (re)housed.
 *
 * Deaths from unmet needs happen in the NeedsSystem; all removals go through
 * `removeCitizen` so tasks, cargo, households and counters stay consistent.
 */
import { hazardEffects } from '../hazards/effects';
import { generateChild, generateNewcomer, randomFamilyName, ageAt } from '../citizens/generate';
import type { Citizen, DeathCause } from '../citizens/types';
import { bySeason } from '../climate';
import { EMIGRATION, FOOD, IMMIGRATION, POPULATION, TIME } from '../config/balance';
import { chronicle } from '../chronicle';
import { settleCargo } from '../construction';
import { releaseSalvage } from '../redOnes/salvage';
import { loseDiscoveries } from '../exploration';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { assignHousing, emptyHouses, freeBedsByHouse, isHouse, largestFreeHouse } from '../economy';
import { releaseAllFor } from '../tasks';
import {
  currentStability,
  metricsOf,
  dailyFoodNeed,
  recordArrival,
  recordBirth,
  recordDeath,
  recordDeparture,
  stageOf,
} from '../wellbeing/metrics';
import {
  createHousehold,
  getHousehold,
  householdMembers,
  isEligible,
  joinHousehold,
  leaveHousehold,
  marry,
  shuffle,
  type Household,
} from './households';

export * from './households';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Takes a citizen out of the simulation (death or departure), keeping everything consistent. */
export function removeCitizen(ctx: TickContext, c: Citizen, outcome: { died: DeathCause } | { left: true }): void {
  const { state } = ctx;
  releaseSalvage(state, c, ctx.tick);
  settleCargo(state, c, 'died' in outcome ? 'lost' : 'returned');
  releaseAllFor(state.board, c.id);
  // A scout lost far from home takes unshared discoveries with them.
  const lost = loseDiscoveries(state, ctx.services.features, c.id);
  if (lost.length > 0) {
    chronicle(state, ctx.tick, {
      category: 'expedition',
      severity: 'warning',
      title: `What ${c.name} found is lost with them`,
      detail: `News of ${lost.map((d) => d.name).join(', ')} never reached the settlement.`,
    });
  }
  const partner = state.citizens.find((x) => x.id === c.partnerId);
  if (partner) partner.partnerId = null;
  leaveHousehold(state, c);
  const i = state.citizens.indexOf(c);
  if (i >= 0) state.citizens.splice(i, 1);
  const partyId = state.redOnes.fighters.get(c.id)?.partyId;
  state.redOnes.fighters.delete(c.id);
  state.redOnes.citizenHits.delete(c.id);
  const partyIndex = state.redOnes.parties.findIndex((p) => p.id === partyId);
  const party = state.redOnes.parties[partyIndex];
  if (party) {
    const memberIndex = party.members.indexOf(c.id);
    if (memberIndex >= 0) party.members.splice(memberIndex, 1);
    if (!party.members.length) state.redOnes.parties.splice(partyIndex, 1);
  }
  if ('died' in outcome) {
    recordDeath(metricsOf(state, c.settlementId), outcome.died);
    ctx.emit('citizenDied', { id: c.id, name: c.name, cause: outcome.died });
  } else {
    recordDeparture(metricsOf(state, c.settlementId));
    ctx.emit('citizenLeft', { id: c.id, name: c.name });
  }
}

/** Days of stored food at today's consumption. */
export function foodDays(state: SimulationState, settlementId: number): number {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const need = dailyFoodNeed(state, settlementId);
  return need > 0 ? (settlement?.stockpile.food ?? 0) / need : Infinity;
}

/** 0..1 living-conditions multiplier for births. */
export function birthConditions(state: SimulationState, settlementId: number): number {
  const people = state.citizens.filter((c) => c.settlementId === settlementId);
  if (people.length === 0) return 0;
  const avg = (f: (c: Citizen) => number): number => people.reduce((n, c) => n + f(c), 0) / people.length;
  const food = clamp01((foodDays(state, settlementId) - 2) / 8);
  const health = clamp01((avg((c) => c.health) - 50) / 40);
  const happiness = clamp01((avg((c) => c.happiness) - 35) / 40);
  const stability = clamp01((currentStability(state, settlementId) - 40) / 40);
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const warmth = clamp01(0.3 + (settlement?.heating ?? 1));
  return food * health * happiness * stability * warmth;
}

/** Old-age death hazard per day for an elder. */
export function oldAgeHazard(age: number): number {
  if (age < POPULATION.ELDER_AGE) return 0;
  return Math.min(1, POPULATION.OLD_AGE_HAZARD * Math.exp((age - POPULATION.OLD_AGE_START) / POPULATION.OLD_AGE_SCALE));
}

export interface ImmigrationCheck {
  readonly ok: boolean;
  readonly reason: string;
}

/** Would a newcomer come today? (Exported for the UI and tests.) */
export function immigrationCheck(state: SimulationState, settlementId: number, tick: number): ImmigrationCheck {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const people = state.citizens.filter((c) => c.settlementId === settlementId);
  if (!settlement || people.length === 0) return { ok: false, reason: 'No settlement' };
  if (people.length >= IMMIGRATION.MAX_POPULATION) return { ok: false, reason: 'Population limit reached' };
  if (largestFreeHouse(state, settlementId) <= 0) return { ok: false, reason: 'No free beds in houses' };
  const wantedDays = Math.max(IMMIGRATION.MIN_FOOD_DAYS, bySeason(FOOD.TARGET_DAYS, tick));
  if (foodDays(state, settlementId) < wantedDays) return { ok: false, reason: 'Not enough food stored for the season to attract newcomers' };
  const happiness = people.reduce((n, c) => n + c.happiness, 0) / people.length;
  if (happiness < IMMIGRATION.MIN_HAPPINESS) return { ok: false, reason: 'Citizens are too unhappy to attract newcomers' };
  if (currentStability(state, settlementId) < IMMIGRATION.MIN_STABILITY) return { ok: false, reason: 'The settlement is too unstable to attract newcomers' };
  if (settlement.heating < IMMIGRATION.MIN_HEATING) return { ok: false, reason: 'Homes are cold: not enough firewood' };
  const last = settlement.lastArrivalTick;
  if (last !== null && tick - last < IMMIGRATION.MIN_DAYS_BETWEEN * TIME.TICKS_PER_DAY) {
    return { ok: false, reason: 'Newcomers arrived recently' };
  }
  return { ok: true, reason: 'Newcomers are attracted by free homes and full stores' };
}

export class PopulationSystem implements SimSystem {
  readonly id = 'population.life';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % TIME.TICKS_PER_DAY !== TIME.TICKS_PER_DAY / 4) return;
    for (const c of state.citizens) c.age = ageAt(c.birthTick, tick);
    for (const settlement of state.settlements) {
      if (settlement.status !== 'established') continue;
      const sid = settlement.id;
      this.oldAge(ctx, sid);
      this.marriages(ctx, sid);
      this.leavingHome(ctx, sid);
      this.births(ctx, sid);
      this.emigration(ctx, sid);
      this.immigration(ctx, sid);
      assignHousing(state, sid);
    }
  }

  private oldAge(ctx: TickContext, sid: number): void {
    for (const c of [...ctx.state.citizens]) {
      if (c.settlementId !== sid || stageOf(c) !== 'elder') continue;
      if (ctx.rng.next() < oldAgeHazard(c.age)) removeCitizen(ctx, c, { died: 'old age' });
    }
  }

  private marriages(ctx: TickContext, sid: number): void {
    const { state, rng, tick } = ctx;
    const singles = state.citizens.filter((c) => c.settlementId === sid && isEligible(c));
    const women = singles.filter((c) => c.sex === 'female');
    const men = singles.filter((c) => c.sex === 'male');
    shuffle(rng, women);
    shuffle(rng, men);
    for (const w of women) {
      if (rng.next() >= POPULATION.MARRIAGE_CHANCE_PER_DAY) continue;
      const k = men.findIndex((m) => Math.abs(m.age - w.age) <= 15 && m.motherId !== w.motherId);
      if (k < 0) continue;
      const [m] = men.splice(k, 1);
      if (m) marry(state, w, m, tick);
    }
  }

  /** Unmarried grown-up children start their own household once a house is free. */
  private leavingHome(ctx: TickContext, sid: number): void {
    const { state, tick } = ctx;
    let free = emptyHouses(state, sid).length;
    if (free === 0) return;
    for (const c of state.citizens) {
      if (free === 0) break;
      if (c.settlementId !== sid || c.partnerId !== null || c.age < POPULATION.MARRY_MIN_AGE + 2) continue;
      const h = getHousehold(state, c.householdId);
      if (!h || h.memberIds.length <= 1) continue;
      const parentHere = h.memberIds.some((id) => id === c.motherId || id === c.fatherId);
      if (!parentHere) continue;
      const own = createHousehold(state, sid, h.family, tick, null);
      joinHousehold(state, c, own);
      free--;
    }
  }

  private births(ctx: TickContext, sid: number): void {
    const { state, rng, tick } = ctx;
    const conditions = birthConditions(state, sid);
    if (conditions <= 0) return;
    const freeBeds = freeBedsByHouse(state, sid);
    for (const h of [...state.households]) {
      if (h.settlementId !== sid || h.homeId === null) continue;
      if (!isHouse(state.buildings.find((b) => b.id === h.homeId))) continue; // children are raised in houses
      if ((freeBeds.get(h.homeId) ?? 0) <= 0) continue;
      if (h.lastBirthTick !== null && tick - h.lastBirthTick < POPULATION.BIRTH_COOLDOWN_DAYS * TIME.TICKS_PER_DAY) continue;
      const members = householdMembers(state, h);
      const mother = members.find(
        (c) => c.sex === 'female' && c.partnerId !== null && c.age >= POPULATION.FERTILE_MIN_AGE && c.age <= POPULATION.FERTILE_MAX_AGE,
      );
      const father = mother ? members.find((c) => c.id === mother.partnerId) : undefined;
      if (!mother || !father || mother.sickTicks > 0) continue;
      if (rng.next() >= POPULATION.BIRTH_CHANCE_PER_DAY * conditions) continue;
      const child = generateChild(rng, {
        id: state.nextEntityId++,
        mother,
        father,
        family: h.family,
        tick,
        takenNames: state.citizens.map((c) => c.name),
      });
      state.citizens.push(child);
      h.memberIds.push(child.id);
      h.lastBirthTick = tick;
      freeBeds.set(h.homeId, (freeBeds.get(h.homeId) ?? 1) - 1);
      recordBirth(metricsOf(state, sid));
      ctx.emit('citizenBorn', { id: child.id, name: child.name, motherId: mother.id });
    }
  }

  private emigration(ctx: TickContext, sid: number): void {
    const { state, rng, tick } = ctx;
    if (tick < EMIGRATION.GRACE_DAYS * TIME.TICKS_PER_DAY) return;
    const stability = currentStability(state, sid);
    if (stability >= EMIGRATION.STABILITY_THRESHOLD) return;
    const severity = (EMIGRATION.STABILITY_THRESHOLD - stability) / EMIGRATION.STABILITY_THRESHOLD;
    for (const h of [...state.households]) {
      if (h.settlementId !== sid) continue;
      if (rng.next() >= EMIGRATION.CHANCE_PER_DAY * severity * hazardEffects(state, sid).emigration) continue;
      const members = householdMembers(state, h);
      if (members.some((c) => (state.redOnes.fighters.get(c.id)?.partyId ?? null) !== null)) continue;
      for (const c of members) removeCitizen(ctx, c, { left: true });
    }
  }

  private immigration(ctx: TickContext, sid: number): void {
    const { state, rng, tick } = ctx;
    const settlement = state.settlements.find((s) => s.id === sid);
    if (!settlement || !immigrationCheck(state, sid, tick).ok) return;
    const hall = state.buildings.find((b) => b.id === settlement.storageBuildingId);
    if (!hall?.access) return;
    const couple = largestFreeHouse(state, sid) >= 2 && rng.next() < IMMIGRATION.COUPLE_CHANCE;
    const family = randomFamilyName(rng);
    const household: Household = createHousehold(state, sid, family, tick, hall.id);
    const arrivals: Citizen[] = [];
    const sexes = couple ? (['female', 'male'] as const) : ([rng.next() < 0.5 ? 'female' : 'male'] as const);
    for (const sex of sexes) {
      const c = generateNewcomer(
        rng,
        { settlementId: sid, homeId: hall.id, origin: hall.access, nextId: () => state.nextEntityId++, tick },
        state.citizens.map((x) => x.name).concat(arrivals.map((x) => x.name)),
        { sex, family },
      );
      c.nextReassessTick = tick;
      state.citizens.push(c);
      joinHousehold(state, c, household);
      arrivals.push(c);
    }
    if (couple && arrivals[0] && arrivals[1]) {
      arrivals[0].partnerId = arrivals[1].id;
      arrivals[1].partnerId = arrivals[0].id;
    }
    settlement.lastArrivalTick = tick;
    recordArrival(metricsOf(state, sid), arrivals.length);
    assignHousing(state, sid);
    for (const c of arrivals) ctx.emit('citizenArrived', { id: c.id, name: c.name });
  }
}

export { getHousehold };
