/**
 * Climate module: the repeating year and what it does to the settlement.
 *
 * - Temperature follows the seasons (blended smoothly across season
 *   boundaries) with a daily cycle: nights are colder than days.
 * - Seasonal multipliers for movement (spring mud, winter snow), hunger,
 *   thirst, wild-food yields and regrowth, and farm yields (economy).
 * - ClimateSystem, once a day:
 *     · wild food regrows (not in winter);
 *     · stored food spoils (less in granaries, little in winter);
 *     · every occupied home burns firewood for heat and cooking; the share of
 *       the need that could be met becomes the settlement's `heating` level,
 *       which decides how well citizens warm up at home. When firewood runs
 *       short, unreserved timber (above FUEL.WOOD_RESERVE) is burnt instead.
 */
import { BUILDING_DEFS, isOperational } from '../buildings';
import { CLIMATE, FOOD, FUEL, TIME } from '../config/balance';
import { tickToCalendar } from '../core/calendar';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { ResourceType } from '../resources';
import { availableGood } from '../economy';
import { consumeGoods, type Settlement } from '../settlements';
import { modifiers } from '../progress';
import { hazardEffects } from '../hazards/effects';

const SEASON_COUNT = 4;

export function seasonOf(tick: number): number {
  return tickToCalendar(tick).seasonIndex;
}

/** Look up a per-season table. */
export function bySeason<T>(table: readonly T[], tick: number): T {
  return table[seasonOf(tick)] as T;
}

/**
 * Air temperature (°C) at a tick: season means blended across the year
 * (each season's value holds at its midpoint) plus a daily swing that is
 * coldest at midnight and warmest at midday.
 */
export function temperatureAt(tick: number): number {
  const cal = tickToCalendar(tick);
  const seasonPos = cal.seasonIndex + (cal.day - 1 + cal.dayProgress) / TIME.DAYS_PER_SEASON - 0.5;
  const from = Math.floor(seasonPos);
  const t = seasonPos - from;
  const a = CLIMATE.SEASON_TEMPERATURE[((from % SEASON_COUNT) + SEASON_COUNT) % SEASON_COUNT] as number;
  const b = CLIMATE.SEASON_TEMPERATURE[(((from + 1) % SEASON_COUNT) + SEASON_COUNT) % SEASON_COUNT] as number;
  const mean = a + (b - a) * t;
  return mean - CLIMATE.DAILY_SWING * Math.cos(2 * Math.PI * cal.dayProgress);
}

/** Degrees below comfort right now (0 when mild). */
export function coldness(tick: number): number {
  return Math.max(0, CLIMATE.COMFORT_TEMPERATURE - temperatureAt(tick));
}

// ── Daily effects ─────────────────────────────────────────────────────────

/** Regrows every wild-food bush by the season's rate, up to its maximum. Returns units grown. */
export function regrowWildFood(state: SimulationState, tick: number): number {
  const rate = bySeason(CLIMATE.WILD_FOOD_REGROWTH, tick);
  if (rate <= 0) return 0;
  const { world } = state;
  let grown = 0;
  let changed = false;
  for (let i = 0; i < world.resource.length; i++) {
    if (world.resource[i] !== ResourceType.WildFood) continue;
    const amount = world.resourceAmount[i] as number;
    if (amount >= CLIMATE.WILD_FOOD_MAX) continue;
    const next = Math.min(CLIMATE.WILD_FOOD_MAX, amount + rate);
    grown += next - amount;
    if (amount === 0) changed = true;
    world.resourceAmount[i] = next;
  }
  if (changed) state.mapRevision++;
  return grown;
}

/** Food capacity of operating granaries (the part of the stores kept dry). */
export function granaryCapacity(state: SimulationState, settlementId: number): number {
  let cap = 0;
  for (const b of state.buildings) {
    if (b.settlementId === settlementId && b.type === 'granary' && isOperational(b)) cap += BUILDING_DEFS[b.type].storage.food ?? 0;
  }
  return cap;
}

/** Today's spoilage for a settlement (not yet applied). */
export function foodSpoilage(state: SimulationState, settlement: Settlement, tick: number): number {
  const stock = settlement.stockpile.food;
  if (stock <= 0) return 0;
  const protectedFood = Math.min(stock, granaryCapacity(state, settlement.id)) * FOOD.GRANARY_PROTECTION;
  return (stock - protectedFood) * bySeason(FOOD.SPOILAGE_PER_DAY, tick) * Math.max(0, 1 + modifiers(state).spoilage);
}

/** Homes (houses or the hall) with at least one resident. */
export function occupiedDwellings(state: SimulationState, settlementId: number): number {
  const homes = new Set<number>();
  for (const c of state.citizens) if (c.settlementId === settlementId && c.homeId !== null) homes.add(c.homeId);
  return homes.size;
}

/** Firewood the settlement burns per day in this season. */
export function dailyFuelNeed(state: SimulationState, settlementId: number, tick: number): number {
  return occupiedDwellings(state, settlementId) * bySeason(FUEL.PER_HOME_PER_DAY, tick) * Math.max(0.2, 1 + modifiers(state).fuelUse) * hazardEffects(state, settlementId).fuelUse;
}

export class ClimateSystem implements SimSystem {
  readonly id = 'climate.daily';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % TIME.TICKS_PER_DAY !== 1) return;
    regrowWildFood(state, tick);
    for (const s of state.settlements) {
      // Spoilage.
      const spoiled = foodSpoilage(state, s, tick);
      if (spoiled > 0) {
        const taken = consumeGoods(s, 'food', spoiled);
        s.ledger.spoiled.food += taken;
      }
      // Heating and cooking fuel: firewood first; if it runs short, homes burn
      // timber that isn't set aside for construction.
      const need = dailyFuelNeed(state, s.id, tick);
      let burnt = need > 0 ? consumeGoods(s, 'firewood', need) : 0;
      if (burnt < need) {
        const spareWood = Math.max(0, availableGood(state, s.id, 'wood') - FUEL.WOOD_RESERVE);
        burnt += consumeGoods(s, 'wood', Math.min(spareWood, need - burnt));
      }
      s.heating = need > 0 ? burnt / need : 1;
    }
  }
}
