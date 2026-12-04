import { POPULATION, SETTLERS, TIME } from '../config/balance';
import { DAYS_PER_YEAR } from '../core/calendar';
import type { Rng } from '../core/rng';
import type { TilePoint } from '../world/WorldMap';
import { Activity, Occupation, type Citizen, type CurrentAction, type Sex, type Skills } from './types';

/** Ticks per year of a citizen's life (lifespans are compressed; see POPULATION). */
export const TICKS_PER_AGE_YEAR = (DAYS_PER_YEAR * TIME.TICKS_PER_DAY) / POPULATION.AGE_YEARS_PER_YEAR;

export function ageAt(birthTick: number, tick: number): number {
  return Math.max(0, (tick - birthTick) / TICKS_PER_AGE_YEAR);
}

const GIVEN_NAMES = [
  'Alys', 'Bertram', 'Cecily', 'Edric', 'Godwin', 'Hild', 'Isolde', 'Jory', 'Maud', 'Osric', 'Rowena', 'Wulf',
  'Agnes', 'Baldwin', 'Clemence', 'Dunstan', 'Emma', 'Fulk', 'Gunnora', 'Hamon', 'Joan', 'Leofric', 'Mabel', 'Nigel',
  'Odo', 'Petronilla', 'Ralf', 'Sibyl', 'Thurstan', 'Wenna',
] as const;
const FEMALE = new Set<string>([
  'Alys', 'Cecily', 'Hild', 'Isolde', 'Maud', 'Rowena', 'Agnes', 'Clemence', 'Emma', 'Gunnora', 'Joan', 'Mabel',
  'Petronilla', 'Sibyl', 'Wenna', 'Eda', 'Beatrix', 'Margery', 'Avice', 'Elena', 'Ida', 'Lettice', 'Olive', 'Rose',
]);
const MORE_FEMALE = ['Eda', 'Beatrix', 'Margery', 'Avice', 'Elena', 'Ida', 'Lettice', 'Olive', 'Rose'] as const;
const MORE_MALE = ['Aylwin', 'Bennet', 'Colin', 'Drogo', 'Everard', 'Gilbert', 'Hugh', 'Ivo', 'Piers', 'Roger', 'Simon', 'Walter'] as const;
const ALL_GIVEN: readonly string[] = [...GIVEN_NAMES, ...MORE_FEMALE, ...MORE_MALE];

export function sexOfName(given: string): Sex {
  return FEMALE.has(given) ? 'female' : 'male';
}
const FAMILY_NAMES = [
  'Thatcher', 'Miller', 'Cooper', 'Fletcher', 'Ward', 'Brook', 'Hayward', 'Fowler', 'Mason', 'Carter', 'Fisher',
  'Shepherd', 'Turner', 'Webb', 'Baker', 'Dyer', 'Forester', 'Reeve', 'Smith', 'Tanner',
] as const;

const SKILL_KEYS: ReadonlyArray<keyof Skills> = ['foraging', 'woodcutting', 'mining', 'scouting', 'building', 'farming', 'crafting'];

export function idleAction(tick: number): CurrentAction {
  return {
    kind: 'idle',
    phase: 'done',
    taskId: null,
    category: null,
    buildingId: null,
    targetX: 0,
    targetY: 0,
    phaseTicks: 0,
    score: 0,
    startedTick: tick,
    label: 'Settling in',
  };
}

/** Unique names: given names are drawn without replacement (Fisher–Yates), so no two settlers share one. */
function uniqueNames(rng: Rng, count: number): string[] {
  const given = [...GIVEN_NAMES] as string[];
  for (let i = given.length - 1; i > 0; i--) {
    const j = rng.int(0, i + 1);
    [given[i], given[j]] = [given[j] as string, given[i] as string];
  }
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const first = given[i % given.length] as string;
    const suffix = i >= given.length ? ` ${Math.floor(i / given.length) + 1}` : '';
    names.push(`${first} ${rng.pick(FAMILY_NAMES)}${suffix}`);
  }
  return names;
}

export interface SettlerParams {
  settlementId: number;
  homeId: number | null;
  /** Where they arrive (the hall's door). */
  origin: TilePoint;
  nextId: () => number;
  count?: number;
  /** Current tick (for birth dates). */
  tick?: number;
}

/** Creates the founding settlers with individual attributes. */
export function generateSettlers(rng: Rng, params: SettlerParams): Citizen[] {
  const count = params.count ?? SETTLERS.COUNT;
  const names = uniqueNames(rng, count);
  const settlers: Citizen[] = [];

  for (let n = 0; n < count; n++) {
    const skills: Skills = { foraging: 0, woodcutting: 0, mining: 0, scouting: 0, building: 0, farming: 0, crafting: 0, learning: 0.1 };
    for (const key of SKILL_KEYS) skills[key] = round2(rng.range(SETTLERS.SKILL_MIN, SETTLERS.SKILL_MAX));
    const specialty = SKILL_KEYS[n % SKILL_KEYS.length] as keyof Skills; // spread specialties evenly
    skills[specialty] = round2(Math.min(1, skills[specialty] + SETTLERS.SPECIALTY_BONUS));
    const name = names[n] ?? `Settler ${n + 1}`;
    const age = rng.int(POPULATION.FOUNDER_AGE_MIN, POPULATION.FOUNDER_AGE_MAX + 1);
    const now = params.tick ?? 0;

    // Arrive scattered a little around the door.
    const x = params.origin.x + 0.5 + rng.range(-1.5, 1.5);
    const y = params.origin.y + 0.5 + rng.range(0, 1.5);
    settlers.push({
      id: params.nextId(),
      name,
      sex: sexOfName(name.split(' ')[0] ?? ''),
      birthTick: Math.round(now - age * TICKS_PER_AGE_YEAR - rng.range(0, TICKS_PER_AGE_YEAR)),
      age,
      settlementId: params.settlementId,
      householdId: null,
      homeId: params.homeId,
      motherId: null,
      fatherId: null,
      partnerId: null,
      hunger: round2(rng.range(0, SETTLERS.START_HUNGER_MAX)),
      thirst: round2(rng.range(0, 20)),
      energy: round2(rng.range(SETTLERS.START_ENERGY_MIN, 100)),
      warmth: 100,
      shelter: 75,
      social: round2(rng.range(60, 80)),
      health: 100,
      happiness: round2(rng.range(55, 70)),
      sickTicks: 0,
      supplies: 0,
      expedition: null,
      journey: null,
      shipmentId: null,
      speed: round2(rng.range(SETTLERS.SPEED_MIN, SETTLERS.SPEED_MAX)),
      skills,
      occupation: Occupation.Settler,
      activity: Activity.Idle,
      inventory: { good: null, amount: 0, capacity: SETTLERS.CARRY_CAPACITY, forBuilding: null },
      x,
      y,
      prevX: x,
      prevY: y,
      action: idleAction(0),
      path: null,
      // Stagger first decisions so twelve settlers don't all think on tick 1.
      nextReassessTick: n,
      lastDecision: null,
      stats: { trips: 0, gathered: { food: 0, wood: 0, stone: 0, tools: 0, firewood: 0 }, mealsEaten: 0, tilesExplored: 0, switches: 0, built: 0, delivered: 0, game: 0, gameSeason: 0, gameThisSeason: 0, herded: 0 },
    });
  }
  return settlers;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * One newcomer joining an existing settlement: a given name nobody there has
 * yet (while any remain) and a random specialty.
 */
export function generateNewcomer(
  rng: Rng,
  params: Omit<SettlerParams, 'count'>,
  takenNames: readonly string[],
  options: { sex?: Sex; family?: string } = {},
): Citizen {
  const [base] = generateSettlers(rng, { ...params, count: 1 });
  if (!base) throw new Error('Failed to generate newcomer');
  const given = pickGivenName(rng, takenNames, options.sex);
  const name = given ? `${given} ${options.family ?? rng.pick(FAMILY_NAMES)}` : base.name;
  const specialty = rng.pick(SKILL_KEYS);
  const skills = { ...base.skills, learning: base.skills.learning ?? 0.1, [specialty]: round2(Math.min(1, base.skills[specialty] + SETTLERS.SPECIALTY_BONUS)) };
  return { ...base, name, sex: sexOfName(given ?? base.name.split(' ')[0] ?? ''), skills };
}

/** A given name of the requested sex that nobody in `takenNames` has, if any are left. */
function pickGivenName(rng: Rng, takenNames: readonly string[], sex?: Sex): string | null {
  const used = new Set(takenNames.map((n) => n.split(' ')[0]));
  const pool = ALL_GIVEN.filter((g) => !used.has(g) && (sex === undefined || sexOfName(g) === sex));
  if (pool.length > 0) return rng.pick(pool);
  const any = ALL_GIVEN.filter((g) => sex === undefined || sexOfName(g) === sex);
  return any.length > 0 ? rng.pick(any) : null;
}

export function randomFamilyName(rng: Rng): string {
  return rng.pick(FAMILY_NAMES);
}

/** A newborn: low skills, slower, living with their mother's household. */
export function generateChild(
  rng: Rng,
  params: { id: number; mother: Citizen; father: Citizen | null; family: string; tick: number; takenNames: readonly string[] },
): Citizen {
  const sex: Sex = rng.next() < 0.5 ? 'female' : 'male';
  const given = pickGivenName(rng, params.takenNames, sex) ?? 'Child';
  const skills: Skills = { foraging: 0, woodcutting: 0, mining: 0, scouting: 0, building: 0, farming: 0, crafting: 0, learning: 0.1 };
  for (const key of SKILL_KEYS) skills[key] = round2(rng.range(0.05, 0.2));
  const m = params.mother;
  return {
    id: params.id,
    name: `${given} ${params.family}`,
    sex,
    birthTick: params.tick,
    age: 0,
    settlementId: m.settlementId,
    householdId: m.householdId,
    homeId: m.homeId,
    motherId: m.id,
    fatherId: params.father?.id ?? null,
    partnerId: null,
    hunger: 10,
    thirst: 10,
    energy: 90,
    warmth: Math.max(60, m.warmth),
    shelter: m.shelter,
    social: 80,
    health: 100,
    happiness: 70,
    sickTicks: 0,
    supplies: 0,
    expedition: null,
    journey: null,
      shipmentId: null,
    speed: round2(rng.range(SETTLERS.SPEED_MIN, SETTLERS.SPEED_MAX)),
    skills,
    occupation: Occupation.Settler,
    activity: Activity.Idle,
    inventory: { good: null, amount: 0, capacity: SETTLERS.CARRY_CAPACITY, forBuilding: null },
    x: m.x,
    y: m.y,
    prevX: m.x,
    prevY: m.y,
    action: idleAction(params.tick),
    path: null,
    nextReassessTick: params.tick,
    lastDecision: null,
    stats: { trips: 0, gathered: { food: 0, wood: 0, stone: 0, tools: 0, firewood: 0 }, mealsEaten: 0, tilesExplored: 0, switches: 0, built: 0, delivered: 0, game: 0, gameSeason: 0, gameThisSeason: 0, herded: 0 },
  };
}
