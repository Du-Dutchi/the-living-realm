/**
 * Households: the unit that shares a home and a family name.
 *
 * Founders pair into couples (opposite sexes) where they can; the rest are
 * single-person households. Later, unattached adults marry (forming a new
 * household, or one moves into the other's), children are born into their
 * mother's household, and households leave together when they emigrate.
 */
import type { Citizen } from '../citizens/types';
import { POPULATION } from '../config/balance';
import type { Rng } from '../core/rng';
import type { SimulationState } from '../core/types';
import { stageOf } from '../wellbeing/metrics';

export interface Household {
  readonly id: number;
  readonly settlementId: number;
  /** Family name members share. */
  family: string;
  readonly memberIds: number[];
  /** Shared home (house or hall), or null. */
  homeId: number | null;
  readonly formedTick: number;
  /** Last birth in the household (for the cooldown). */
  lastBirthTick: number | null;
}

export function familyOf(name: string): string {
  const parts = name.split(' ');
  return parts.slice(1).join(' ') || name;
}

export function givenOf(name: string): string {
  return name.split(' ')[0] ?? name;
}

export function getHousehold(state: SimulationState, id: number | null): Household | undefined {
  return id === null ? undefined : state.households.find((h) => h.id === id);
}

export function householdMembers(state: SimulationState, h: Household): Citizen[] {
  return h.memberIds.map((id) => state.citizens.find((c) => c.id === id)).filter((c): c is Citizen => c !== undefined);
}

export function createHousehold(state: SimulationState, settlementId: number, family: string, tick: number, homeId: number | null): Household {
  const h: Household = { id: state.nextEntityId++, settlementId, family, memberIds: [], homeId, formedTick: tick, lastBirthTick: null };
  state.households.push(h);
  return h;
}

/** Moves a citizen into a household (leaving any previous one). */
export function joinHousehold(state: SimulationState, c: Citizen, h: Household): void {
  leaveHousehold(state, c);
  h.memberIds.push(c.id);
  c.householdId = h.id;
  c.homeId = h.homeId;
}

/** Removes a citizen from their household; empty households are dissolved. */
export function leaveHousehold(state: SimulationState, c: Citizen): void {
  const h = getHousehold(state, c.householdId);
  c.householdId = null;
  if (!h) return;
  const i = h.memberIds.indexOf(c.id);
  if (i >= 0) h.memberIds.splice(i, 1);
  if (h.memberIds.length === 0) state.households.splice(state.households.indexOf(h), 1);
}

/** Two unattached adults marry. The couple takes the husband's family name (one moves into the other's household if they head one alone). */
export function marry(state: SimulationState, a: Citizen, b: Citizen, tick: number): Household {
  const husband = a.sex === 'male' ? a : b;
  const wife = husband === a ? b : a;
  const family = familyOf(husband.name);
  husband.partnerId = wife.id;
  wife.partnerId = husband.id;
  wife.name = `${givenOf(wife.name)} ${family}`;
  // Reuse a household one of them heads alone; otherwise start a new one.
  const ownH = (c: Citizen): Household | undefined => {
    const h = getHousehold(state, c.householdId);
    return h && h.memberIds.length === 1 ? h : undefined;
  };
  const home = ownH(husband) ?? ownH(wife) ?? createHousehold(state, husband.settlementId, family, tick, husband.homeId ?? wife.homeId);
  home.family = family;
  if (husband.householdId !== home.id) joinHousehold(state, husband, home);
  if (wife.householdId !== home.id) joinHousehold(state, wife, home);
  return home;
}

/** Founding households: pair settlers into couples of opposite sex; the rest live alone. */
export function foundHouseholds(state: SimulationState, rng: Rng, settlementId: number, tick: number): void {
  const settlers = state.citizens.filter((c) => c.settlementId === settlementId && c.householdId === null);
  const women = settlers.filter((c) => c.sex === 'female');
  const men = settlers.filter((c) => c.sex === 'male');
  shuffle(rng, women);
  shuffle(rng, men);
  const couples = Math.floor(Math.min(women.length, men.length) * 0.75);
  for (let n = 0; n < couples; n++) marry(state, women[n] as Citizen, men[n] as Citizen, tick);
  for (const c of settlers) {
    if (c.householdId !== null) continue;
    const h = createHousehold(state, settlementId, familyOf(c.name), tick, c.homeId);
    joinHousehold(state, c, h);
  }
}

export function shuffle<T>(rng: Rng, items: T[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i + 1);
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
}

/** Unattached adults who could marry. */
export function isEligible(c: Citizen): boolean {
  return c.partnerId === null && c.age >= POPULATION.MARRY_MIN_AGE && stageOf(c) !== 'child';
}
