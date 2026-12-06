/** Updates hunger, thirst, rest and stress, and derives health and happiness. */
import { HOUSING, NEEDS, WELLBEING, STRESS, CLIMATE, POPULATION, TAX, TIME } from '../config/balance';
import { policyOf, policyRate, PolicyId, Feature } from '../policies';
import { featureUnlocked, modifiers } from '../progress';
import { hazardEffects } from '../hazards/effects';
import { bySeason, coldness } from '../climate';
import { CORRUPTION } from '../config/redOnes';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import type { Building } from '../buildings';
import { housingStatus, isHouse, waterCapacity } from '../economy';
import { removeCitizen } from '../population';
import { stageOf } from '../wellbeing/metrics';
import { Activity, type Citizen, type DeathCause } from './types';

const clamp = (v: number, min = 0, max = 100): number => (v < min ? min : v > max ? max : v);

const WORK_ACTIVITIES: ReadonlySet<Activity> = new Set<Activity>([
  Activity.GatheringFood,
  Activity.GatheringRemains,
  Activity.ChoppingWood,
  Activity.GatheringStone,
  Activity.CollectingFirewood,
  Activity.Constructing,
  Activity.Farming,
  Activity.Crafting,
  Activity.Studying,
]);

function energyDrain(c: Citizen): number {
  if (c.activity === Activity.Defending || WORK_ACTIVITIES.has(c.activity)) return NEEDS.ENERGY_DRAIN_WORK;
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
    ['Stress', -Math.max(0, c.stress - STRESS.HAPPINESS_THRESHOLD) * STRESS.HAPPINESS_PENALTY],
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

/** Daily chance of falling ill. */
export function sicknessChance(c: Citizen, mood: MoodContext, crowded: boolean, needsActive = true): number {
  const r = WELLBEING.SICK_RISK;
  const stage = stageOf(c);
  const risk =
    1 +
    r.waterShortage * mood.waterShortage +
    (crowded ? r.crowding : 0) +
    (needsActive && c.stress >= STRESS.ILLNESS_THRESHOLD ? r.stress : 0) +
    (needsActive && c.hunger > 60 ? r.hungry : 0) +
    (stage === 'elder' ? r.elder : 0) +
    (stage === 'child' ? r.child : 0);
  return WELLBEING.SICK_BASE_CHANCE * risk * (mood.sickness ?? 1);
}

/** Cached hall crowding, checked for illness. */
export interface WellbeingState {
  readonly hallCrowded: Record<number, boolean>;
}

export function createWellbeingState(): WellbeingState {
  return { hallCrowded: {} };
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
    const coldNow = coldness(tick);
    const hungerRate = NEEDS.HUNGER_PER_TICK * bySeason(CLIMATE.SEASON_HUNGER, tick);
    const thirstRate = WELLBEING.THIRST_PER_TICK * bySeason(CLIMATE.SEASON_THIRST, tick);
    const dailyCheck = tick % TIME.TICKS_PER_DAY === 2;

    for (const c of [...state.citizens]) {
      const mood = moods.get(c.settlementId) ?? CALM;
      const onRaid = (state.redOnes.fighters.get(c.id)?.partyId ?? null) !== null;
      const home = c.homeId === null ? undefined : buildingById.get(c.homeId);
      const housed = isHouse(home);
      if (!onRaid) {
        const rate = stageOf(c) === 'child' ? POPULATION.CHILD_NEED_RATE : 1;
        c.hunger = clamp(c.hunger + hungerRate * rate * (mood.hunger ?? 1));
        c.thirst = clamp(c.thirst + thirstRate * rate);
        c.energy = clamp(c.energy - energyDrain(c));

        const resting = c.action.phase === 'resting' || c.expedition?.camping;
        const cold = coldNow + (mood.extraCold ?? 0);
        const exposure = resting && home ? 1 - mood.heating : 1;
        const coldPressure = Math.min(STRESS.MAX_COLD, Math.max(0, cold) * exposure * STRESS.COLD_PER_DEGREE);
        const tile = Math.floor(c.y) * state.world.width + Math.floor(c.x);
        const nearby = (enemy: { x: number; y: number }): boolean =>
          (enemy.x - c.x) ** 2 + (enemy.y - c.y) ** 2 < CORRUPTION.DEFENCE_SIGHT ** 2;
        const { vines, reds, bugs } = state.redOnes;
        const threatened = vines.get(tile)?.stage === 'thick' || reds.some(nearby) || bugs.some(nearby);
        const housing = housed ? 0 : home ? (mood.hallCrowded ? STRESS.CROWDED_HALL : STRESS.HALL) : STRESS.HOMELESS;
        const pressure = housing + coldPressure + Math.max(0, -(mood.hardship ?? 0)) + (threatened ? STRESS.DANGER : 0);
        const targetStress = clamp(resting ? pressure * STRESS.REST_PRESSURE_FACTOR : pressure);
        const rateOfChange = targetStress > c.stress ? (threatened ? STRESS.DANGER_RISE : STRESS.RISE)
          : resting ? STRESS.REST_RECOVERY : STRESS.RECOVERY;
        c.stress += towards(targetStress - c.stress, rateOfChange);
      }

      // Sickness.
      if (c.sickTicks > 0) {
        c.sickTicks = Math.max(0, c.sickTicks - (c.action.phase === 'resting' ? 2 : 1) * (mood.sickRecovery ?? 1));
      } else if (dailyCheck) {
        const crowded = !home || (!isHouse(home) && mood.hallCrowded);
        if (ctx.rng.next() < sicknessChance(c, mood, crowded, !onRaid)) {
          c.sickTicks = ctx.rng.int(WELLBEING.SICK_DAYS_MIN, WELLBEING.SICK_DAYS_MAX + 1) * TIME.TICKS_PER_DAY;
        }
      }

      // Health.
      let cause: DeathCause | null = null;
      if (!onRaid && c.thirst >= 100) {
        c.health -= WELLBEING.DEHYDRATION_DAMAGE;
        cause = 'dehydration';
      }
      if (!onRaid && c.hunger >= 100) {
        c.health -= NEEDS.STARVATION_DAMAGE;
        cause ??= 'starvation';
      }
      if (c.sickTicks > 0) {
        c.health -= WELLBEING.SICK_DAMAGE * (c.action.phase === 'resting' ? 0.5 : 1);
        cause ??= 'illness';
      }
      if (!onRaid && c.energy <= 0) {
        c.health -= NEEDS.EXHAUSTION_DAMAGE;
        cause ??= 'exhaustion';
      }
      const canHeal = onRaid || (c.hunger < 60 && c.thirst < 60 && c.energy > 20 && c.stress < STRESS.ILLNESS_THRESHOLD);
      if (cause === null && canHeal) c.health += NEEDS.HEALTH_REGEN;
      c.health = clamp(c.health);

      if (!onRaid && (tick + c.id) % NEEDS.MOOD_UPDATE_TICKS === 0) {
        const target = happinessTarget(c, housed, mood);
        c.happiness = clamp(c.happiness + towards(target - c.happiness, NEEDS.HAPPINESS_DRIFT * NEEDS.MOOD_UPDATE_TICKS));
      }

      if (c.health <= 0) removeCitizen(ctx, c, { died: cause ?? 'illness' });
    }
  }

}
