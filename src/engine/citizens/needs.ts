/**
 * Personal needs, every tick:
 *
 *   hunger   rises (faster in winter; children slower)               → eat
 *   thirst   rises (faster in summer; children slower)               → drink
 *   energy   drains with effort                                      → rest
 *   warmth   drains outdoors below comfort temperature; a heated
 *            home restores it (heating = firewood the settlement burnt) → warm up
 *   shelter  drifts towards what the home offers (house > hall > none)
 *   social   decays; recovers near other people and at gatherings     → socialise
 *   health   suffers from starvation, dehydration, cold, exhaustion and
 *            illness; recovers when needs are met
 *   sickness daily chance, raised by water shortage, crowding, cold,
 *            hunger and age; passes after a few days (faster in bed)
 *   happiness drifts towards a target set by all of the above
 *
 * Deaths go through population's `removeCitizen`.
 */
import { HOUSING, NEEDS, WELLBEING, CLIMATE, POPULATION, TAX, TIME } from '../config/balance';
import { policyOf, policyRate, PolicyId, Feature } from '../policies';
import { featureUnlocked, modifiers } from '../progress';
import { hazardEffects } from '../hazards/effects';
import { bySeason, coldness } from '../climate';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import type { Building } from '../buildings';
import { housingStatus, isHouse, waterCapacity } from '../economy';
import { removeCitizen } from '../population';
import { stageOf } from '../wellbeing/metrics';
import { Activity, type Citizen, type DeathCause } from './types';

const clamp = (v: number, min = 0, max = 100): number => (v < min ? min : v > max ? max : v);

const WORK_ACTIVITIES: ReadonlySet<Activity> = new Set<Activity>([
  Activity.GatheringFood,
  Activity.ChoppingWood,
  Activity.GatheringStone,
  Activity.CollectingFirewood,
  Activity.Constructing,
  Activity.Farming,
  Activity.Crafting,
  Activity.Studying,
]);

function energyDrain(c: Citizen): number {
  if (WORK_ACTIVITIES.has(c.activity)) return NEEDS.ENERGY_DRAIN_WORK;
  switch (c.activity) {
    case Activity.Walking:
    case Activity.Exploring:
    case Activity.Carrying:
    case Activity.Playing:
      return NEEDS.ENERGY_DRAIN_WALK;
    case Activity.Resting:
    case Activity.Sick:
      return 0; // restoration handled by the resting action
    default:
      return NEEDS.ENERGY_DRAIN_IDLE;
  }
}

/** Indoors at home (or by the hall fire) right now? */
function isIndoors(c: Citizen): boolean {
  const p = c.action.phase;
  return p === 'resting' || p === 'warming';
}

/** Settlement conditions that colour everyone's mood and health. */
export interface MoodContext {
  /** 0 (enough water) … 1 (none for anyone). */
  readonly waterShortage: number;
  /** 0..1 firewood need met. */
  readonly heating: number;
  /** Communal hall residents beyond its beds. */
  readonly hallCrowded: boolean;
  /** Tax rate in force (0..TAX.MAX_RATE). */
  readonly taxRate?: number;
  /** Extra tax rate tolerated before people grumble (technologies, charters). */
  readonly taxTolerance?: number;
  /** Flat happiness from charters and technologies. */
  readonly bonus?: number;
  /** Extra happiness of living in a house of one’s own (better housing). */
  readonly homeComfort?: number;
  /** Hazards and emergency measures (Phase 12). */
  readonly hardship?: number;
  readonly measures?: number;
  readonly sickness?: number;
  readonly sickRecovery?: number;
  readonly extraCold?: number;
  readonly hunger?: number;
}

const CALM: MoodContext = { waterShortage: 0, heating: 1, hallCrowded: false };

/** Named contributions to a citizen's happiness target (base 70); exported so the UI can explain moods. */
export function happinessFactors(c: Citizen, housed = false, mood: MoodContext = CALM): Array<readonly [string, number]> {
  return [
    ['Hunger', -Math.max(0, c.hunger - 50) * 0.6],
    ['Thirst', -Math.max(0, c.thirst - 50) * 0.6],
    ['Tiredness', -Math.max(0, 40 - c.energy) * 0.5],
    ['Cold', -Math.max(0, 40 - c.warmth) * 0.5],
    ['Poor shelter', -(100 - c.shelter) * 0.12],
    ['Loneliness', -Math.max(0, 50 - c.social) * 0.4],
    ['Ill health', -(100 - c.health) * 0.3 - (c.sickTicks > 0 ? 8 : 0)],
    ['A trade', c.occupation !== 'settler' ? 5 : 0],
    ['A home of their own', housed ? HOUSING.HOUSE_HAPPINESS + (mood.homeComfort ?? 0) : 0],
    ['Water shortage', -mood.waterShortage * HOUSING.WATER_SHORTAGE_HAPPINESS],
    ['Taxes', -Math.max(0, (mood.taxRate ?? 0) - TAX.TOLERATED_RATE - (mood.taxTolerance ?? 0)) * TAX.HAPPINESS_PER_RATE],
    ['Laws and customs', mood.bonus ?? 0],
    ['Hard times', mood.hardship ?? 0],
    ['Emergency measures', mood.measures ?? 0],
  ];
}

export const HAPPINESS_BASE = 70;

/** Tax rate in force at a settlement (as trade/taxRate; kept here to avoid an import cycle). */
function taxRateAt(state: SimulationState, settlementId: number): number {
  if (!featureUnlocked(state, Feature.Taxation)) return 0;
  return policyRate(policyOf(state, settlementId), PolicyId.Taxation) * TAX.MAX_RATE;
}

export function happinessTarget(c: Citizen, housed = false, mood: MoodContext = CALM): number {
  return clamp(happinessFactors(c, housed, mood).reduce((n, [, v]) => n + v, HAPPINESS_BASE));
}

/** Mood context for a settlement (as the NeedsSystem computes it). */
export function moodFor(state: SimulationState, settlementId: number, analysis: { freshWaterDistance: Uint16Array }, hallCrowded = false): MoodContext {
  const pop = state.citizens.filter((c) => c.settlementId === settlementId).length;
  const water = waterCapacity(state, settlementId, analysis as Parameters<typeof waterCapacity>[2]);
  const s = state.settlements.find((x) => x.id === settlementId);
  return { waterShortage: Math.min(1, (pop === 0 ? 0 : Math.max(0, pop - water) / pop) + hazardEffects(state, settlementId).water), heating: s?.heating ?? 1, hallCrowded, taxRate: taxRateAt(state, settlementId), ...progressMood(state), ...hazardMood(state, settlementId) };
}

/** The parts of the mood that come from hazards and emergency measures. */
function hazardMood(state: SimulationState, settlementId: number): Partial<MoodContext> {
  const e = hazardEffects(state, settlementId);
  return { hardship: e.happinessEvents, measures: e.happinessMeasures, sickness: e.sickness, sickRecovery: e.sickRecovery, extraCold: e.cold, hunger: e.hunger };
}

/** The parts of the mood that come from technologies and charters. */
function progressMood(state: SimulationState): Pick<MoodContext, 'taxTolerance' | 'bonus' | 'homeComfort'> {
  const m = modifiers(state);
  return { taxTolerance: m.taxTolerance, bonus: m.happiness, homeComfort: m.homeComfort };
}

function shelterTarget(state: SimulationState, c: Citizen, mood: MoodContext): number {
  const home = state.buildings.find((b) => b.id === c.homeId);
  if (!home) return WELLBEING.SHELTER_NONE;
  if (isHouse(home)) return WELLBEING.SHELTER_HOUSE;
  return mood.hallCrowded ? WELLBEING.SHELTER_HALL_CROWDED : WELLBEING.SHELTER_HALL;
}

/** Daily chance of falling ill. */
export function sicknessChance(c: Citizen, mood: MoodContext, crowded: boolean): number {
  const r = WELLBEING.SICK_RISK;
  const stage = stageOf(c);
  const risk =
    1 +
    r.waterShortage * mood.waterShortage +
    (crowded ? r.crowding : 0) +
    (c.warmth < 30 ? r.cold : 0) +
    (c.hunger > 60 ? r.hungry : 0) +
    (stage === 'elder' ? r.elder : 0) +
    (stage === 'child' ? r.child : 0);
  return WELLBEING.SICK_BASE_CHANCE * risk * (mood.sickness ?? 1);
}

/** Marks citizens who have someone nearby (spatial buckets, refreshed every SOCIAL_CHECK ticks). */
function companyMap(state: SimulationState): Set<number> {
  const cell = WELLBEING.SOCIAL_RADIUS;
  const buckets = new Map<number, number[]>();
  const key = (x: number, y: number): number => Math.floor(y / cell) * 4096 + Math.floor(x / cell);
  for (const c of state.citizens) {
    const k = key(c.x, c.y);
    const list = buckets.get(k);
    if (list) list.push(c.id);
    else buckets.set(k, [c.id]);
  }
  const company = new Set<number>();
  for (const c of state.citizens) {
    const cx = Math.floor(c.x / cell);
    const cy = Math.floor(c.y / cell);
    let n = 0;
    for (let dy = -1; dy <= 1 && n < 2; dy++) for (let dx = -1; dx <= 1 && n < 2; dx++) n += buckets.get((cy + dy) * 4096 + cx + dx)?.length ?? 0;
    if (n >= 2) company.add(c.id);
  }
  return company;
}

const SOCIAL_CHECK = 10;

/** What the needs system carries from tick to tick. In the state (and saves), because it changes outcomes. */
export interface WellbeingState {
  /** Citizens with someone nearby, as of the last social check. */
  company: number[];
  /** Settlement → its hall was over its beds at the last check. */
  readonly hallCrowded: Record<number, boolean>;
}

export function createWellbeingState(): WellbeingState {
  return { company: [], hallCrowded: {} };
}

/** A lookup set for the company list, built once per list. */
const companySets = new WeakMap<readonly number[], ReadonlySet<number>>();
function companySet(list: readonly number[]): ReadonlySet<number> {
  let set = companySets.get(list);
  if (!set) {
    set = new Set(list);
    companySets.set(list, set);
  }
  return set;
}

/** A step of at most `max` towards a gap (never overshooting it). */
function towards(gap: number, max: number): number {
  return Math.max(-max, Math.min(max, gap));
}

export class NeedsSystem implements SimSystem {
  readonly id = 'citizens.needs';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    const moods = new Map<number, MoodContext>();
    // One pass for head counts and one map for homes, instead of a search per settlement and per citizen.
    const popOf = new Map<number, number>();
    for (const c of state.citizens) popOf.set(c.settlementId, (popOf.get(c.settlementId) ?? 0) + 1);
    const buildingById = new Map<number, Building>();
    for (const b of state.buildings) buildingById.set(b.id, b);
    for (const s of state.settlements) {
      const pop = popOf.get(s.id) ?? 0;
      const water = waterCapacity(state, s.id, ctx.services.analysis);
      moods.set(s.id, {
        waterShortage: Math.min(1, (pop === 0 ? 0 : Math.max(0, pop - water) / pop) + hazardEffects(state, s.id).water),
        heating: s.heating,
        hallCrowded: tick % TIME.TICKS_PER_DAY === 2 || tick % 50 === 0 ? housingStatus(state, s.id).hallOvercrowding > 0 : (state.wellbeing.hallCrowded[s.id] ?? false),
        taxRate: taxRateAt(state, s.id),
        ...progressMood(state),
        ...hazardMood(state, s.id),
      });
      state.wellbeing.hallCrowded[s.id] = moods.get(s.id)?.hallCrowded ?? false;
    }
    if (tick % SOCIAL_CHECK === 0) state.wellbeing.company = [...companyMap(state)];
    const company = companySet(state.wellbeing.company);

    const coldNow = coldness(tick);
    const hungerRate = NEEDS.HUNGER_PER_TICK * bySeason(CLIMATE.SEASON_HUNGER, tick);
    const thirstRate = WELLBEING.THIRST_PER_TICK * bySeason(CLIMATE.SEASON_THIRST, tick);
    const dailyCheck = tick % TIME.TICKS_PER_DAY === 2;

    for (const c of [...state.citizens]) {
      const mood = moods.get(c.settlementId) ?? CALM;
      const cold = coldNow + (mood.extraCold ?? 0);
      const child = stageOf(c) === 'child';
      const rate = child ? POPULATION.CHILD_NEED_RATE : 1;
      c.hunger = clamp(c.hunger + hungerRate * rate * (mood.hunger ?? 1));
      c.thirst = clamp(c.thirst + thirstRate * rate);
      c.energy = clamp(c.energy - energyDrain(c));

      // Warmth.
      const home = c.homeId === null ? undefined : buildingById.get(c.homeId);
      // Moods and shelter drift slowly: each citizen recomputes their targets every MOOD_UPDATE_TICKS
      // (staggered by id) and moves that many ticks' drift at once.
      const moodTurn = (tick + c.id) % NEEDS.MOOD_UPDATE_TICKS === 0;
      if (isIndoors(c) && home) {
        const lossIndoors = cold * WELLBEING.WARMTH_LOSS_PER_DEGREE * WELLBEING.UNHEATED_SHELTER_FACTOR * (1 - mood.heating);
        c.warmth = clamp(c.warmth + WELLBEING.WARMING_PER_TICK * mood.heating - lossIndoors);
      } else if (cold > 0) {
        const exertion = WORK_ACTIVITIES.has(c.activity) ? WELLBEING.WORKING_WARMTH_FACTOR : 1;
        c.warmth = clamp(c.warmth - cold * WELLBEING.WARMTH_LOSS_PER_DEGREE * exertion);
      } else {
        c.warmth = clamp(c.warmth + WELLBEING.MILD_WARMING_PER_TICK);
      }

      // Shelter and social.
      if (moodTurn) c.shelter = clamp(c.shelter + towards(shelterTarget(state, c, mood) - c.shelter, WELLBEING.SHELTER_DRIFT * NEEDS.MOOD_UPDATE_TICKS));
      const busy = WORK_ACTIVITIES.has(c.activity) || c.activity === Activity.Exploring;
      if (c.action.phase === 'socialising') {
        c.social = clamp(c.social + WELLBEING.SOCIAL_GAIN_GATHERING * (company.has(c.id) ? 2 : 1));
      } else if (!busy && company.has(c.id)) {
        c.social = clamp(c.social + WELLBEING.SOCIAL_GAIN_NEAR_OTHERS);
      } else {
        c.social = clamp(c.social - WELLBEING.SOCIAL_DECAY);
      }

      // Sickness.
      if (c.sickTicks > 0) {
        c.sickTicks = Math.max(0, c.sickTicks - (c.action.phase === 'resting' ? 2 : 1) * (mood.sickRecovery ?? 1));
      } else if (dailyCheck) {
        const crowded = !home || (!isHouse(home) && mood.hallCrowded);
        if (ctx.rng.next() < sicknessChance(c, mood, crowded)) {
          c.sickTicks = ctx.rng.int(WELLBEING.SICK_DAYS_MIN, WELLBEING.SICK_DAYS_MAX + 1) * TIME.TICKS_PER_DAY;
        }
      }

      // Health.
      let cause: DeathCause | null = null;
      if (c.thirst >= 100) {
        c.health -= WELLBEING.DEHYDRATION_DAMAGE;
        cause = 'dehydration';
      }
      if (c.hunger >= 100) {
        c.health -= NEEDS.STARVATION_DAMAGE;
        cause ??= 'starvation';
      }
      if (c.warmth <= 0) {
        c.health -= WELLBEING.HYPOTHERMIA_DAMAGE;
        cause ??= 'cold';
      }
      if (c.sickTicks > 0) {
        c.health -= WELLBEING.SICK_DAMAGE * (c.action.phase === 'resting' ? 0.5 : 1);
        cause ??= 'illness';
      }
      if (c.energy <= 0) {
        c.health -= NEEDS.EXHAUSTION_DAMAGE;
        cause ??= 'exhaustion';
      }
      if (cause === null && c.hunger < 60 && c.thirst < 60 && c.energy > 20 && c.warmth > 30) c.health += NEEDS.HEALTH_REGEN;
      c.health = clamp(c.health);

      if (moodTurn) {
        const target = happinessTarget(c, isHouse(home), mood);
        c.happiness = clamp(c.happiness + towards(target - c.happiness, NEEDS.HAPPINESS_DRIFT * NEEDS.MOOD_UPDATE_TICKS));
      }

      if (c.health <= 0) removeCitizen(ctx, c, { died: cause ?? 'illness' });
    }
  }

}
