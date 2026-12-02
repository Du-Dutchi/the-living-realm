/**
 * Population module.
 *
 * Today: immigration. Once a day, if the settlement has a free bed in a
 * house, food to spare and reasonably content citizens, one newcomer arrives
 * at the communal hall and moves into the free bed. This closes the growth
 * loop the planner works with: houses → newcomers → more need for food,
 * water and storage → more building.
 *
 * Births, ageing, households and emigration arrive in a later phase.
 */
import { generateNewcomer } from '../citizens/generate';
import { IMMIGRATION, TIME } from '../config/balance';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { assignHousing, freeHouseBeds } from '../economy';
import { FOOD_PER_DAY } from '../planning/needs';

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
  if (freeHouseBeds(state, settlementId) <= 0) return { ok: false, reason: 'No free beds in houses' };
  const foodDays = settlement.stockpile.food / (people.length * FOOD_PER_DAY);
  if (foodDays < IMMIGRATION.MIN_FOOD_DAYS) return { ok: false, reason: 'Not enough food to attract newcomers' };
  const happiness = people.reduce((n, c) => n + c.happiness, 0) / people.length;
  if (happiness < IMMIGRATION.MIN_HAPPINESS) return { ok: false, reason: 'Citizens are too unhappy to attract newcomers' };
  const last = settlement.lastArrivalTick;
  if (last !== null && tick - last < IMMIGRATION.MIN_DAYS_BETWEEN * TIME.TICKS_PER_DAY) {
    return { ok: false, reason: 'A newcomer arrived recently' };
  }
  return { ok: true, reason: 'Newcomers are attracted by free homes and full stores' };
}

export class ImmigrationSystem implements SimSystem {
  readonly id = 'population.immigration';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % TIME.TICKS_PER_DAY !== TIME.TICKS_PER_DAY / 4) return;
    for (const settlement of state.settlements) {
      if (!immigrationCheck(state, settlement.id, tick).ok) continue;
      const hall = state.buildings.find((b) => b.id === settlement.storageBuildingId);
      if (!hall?.access) continue;
      const citizen = generateNewcomer(
        ctx.rng,
        { settlementId: settlement.id, homeId: hall.id, origin: hall.access, nextId: () => state.nextEntityId++ },
        state.citizens.map((c) => c.name),
      );
      citizen.nextReassessTick = tick;
      state.citizens.push(citizen);
      assignHousing(state, settlement.id);
      settlement.lastArrivalTick = tick;
      ctx.emit('citizenArrived', { id: citizen.id, name: citizen.name });
    }
  }
}
