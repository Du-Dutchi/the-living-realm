import { SETTLERS } from '../config/balance';
import type { Rng } from '../core/rng';
import type { TilePoint } from '../world/WorldMap';
import { Activity, Occupation, type Citizen, type CurrentAction, type Skills } from './types';

const GIVEN_NAMES = [
  'Alys', 'Bertram', 'Cecily', 'Edric', 'Godwin', 'Hild', 'Isolde', 'Jory', 'Maud', 'Osric', 'Rowena', 'Wulf',
  'Agnes', 'Baldwin', 'Clemence', 'Dunstan', 'Emma', 'Fulk', 'Gunnora', 'Hamon', 'Joan', 'Leofric', 'Mabel', 'Nigel',
  'Odo', 'Petronilla', 'Ralf', 'Sibyl', 'Thurstan', 'Wenna',
] as const;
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
  const given = [...GIVEN_NAMES];
  for (let i = given.length - 1; i > 0; i--) {
    const j = rng.int(0, i + 1);
    [given[i], given[j]] = [given[j] as (typeof GIVEN_NAMES)[number], given[i] as (typeof GIVEN_NAMES)[number]];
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
}

/** Creates the founding settlers with individual attributes. */
export function generateSettlers(rng: Rng, params: SettlerParams): Citizen[] {
  const count = params.count ?? SETTLERS.COUNT;
  const names = uniqueNames(rng, count);
  const settlers: Citizen[] = [];

  for (let n = 0; n < count; n++) {
    const skills: Skills = { foraging: 0, woodcutting: 0, mining: 0, scouting: 0, building: 0, farming: 0, crafting: 0 };
    for (const key of SKILL_KEYS) skills[key] = round2(rng.range(SETTLERS.SKILL_MIN, SETTLERS.SKILL_MAX));
    const specialty = SKILL_KEYS[n % SKILL_KEYS.length] as keyof Skills; // spread specialties evenly
    skills[specialty] = round2(Math.min(1, skills[specialty] + SETTLERS.SPECIALTY_BONUS));

    // Arrive scattered a little around the door.
    const x = params.origin.x + 0.5 + rng.range(-1.5, 1.5);
    const y = params.origin.y + 0.5 + rng.range(0, 1.5);
    settlers.push({
      id: params.nextId(),
      name: names[n] ?? `Settler ${n + 1}`,
      age: rng.int(SETTLERS.AGE_MIN, SETTLERS.AGE_MAX + 1),
      settlementId: params.settlementId,
      homeId: params.homeId,
      hunger: round2(rng.range(0, SETTLERS.START_HUNGER_MAX)),
      energy: round2(rng.range(SETTLERS.START_ENERGY_MIN, 100)),
      health: 100,
      happiness: round2(rng.range(55, 70)),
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
      stats: { trips: 0, gathered: { food: 0, wood: 0, stone: 0, tools: 0 }, mealsEaten: 0, tilesExplored: 0, switches: 0, built: 0, delivered: 0 },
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
export function generateNewcomer(rng: Rng, params: Omit<SettlerParams, 'count'>, takenNames: readonly string[]): Citizen {
  const [base] = generateSettlers(rng, { ...params, count: 1 });
  if (!base) throw new Error('Failed to generate newcomer');
  const usedGiven = new Set(takenNames.map((n) => n.split(' ')[0]));
  const free = GIVEN_NAMES.filter((g) => !usedGiven.has(g));
  const name = free.length > 0 ? `${rng.pick(free)} ${rng.pick(FAMILY_NAMES)}` : base.name;
  const specialty = rng.pick(SKILL_KEYS);
  const skills = { ...base.skills, [specialty]: round2(Math.min(1, base.skills[specialty] + SETTLERS.SPECIALTY_BONUS)) };
  return { ...base, name, skills };
}
