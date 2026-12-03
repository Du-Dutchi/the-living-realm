/**
 * Scenario helpers for benchmarks, long-running tests and QA: grow a
 * settlement to a given size at once. Newcomers arrive exactly as immigrants
 * do (households in the communal hall, recorded as arrivals), with the
 * supplies a group that size would bring, so the ledger stays consistent.
 * Uses its own generator so a scenario never shifts the simulation's stream.
 */
import { generateNewcomer, randomFamilyName } from '../citizens/generate';
import { createRng } from '../core/rng';
import type { SimulationState } from '../core/types';
import { createHousehold, joinHousehold } from '../population/households';
import { depositGoods } from '../settlements';
import { recordArrival } from '../wellbeing/metrics';

/** Food, timber and stone each newcomer brings (days of food, building materials). */
export const SCENARIO_SUPPLIES = { food: 20, wood: 6, stone: 3 } as const;

/**
 * Adds `count` adults to a settlement in couples, housed in its hall, with
 * their supplies deposited through the ledger. Returns the number added.
 */
export function addSettlers(state: SimulationState, settlementId: number, count: number, seed: number, tick: number): number {
  const s = state.settlements.find((x) => x.id === settlementId);
  const hall = s ? state.buildings.find((b) => b.id === s.storageBuildingId) : undefined;
  if (!s || !hall?.access) return 0;
  const rng = createRng((seed ^ 0x51ed270b ^ (state.citizens.length * 7919)) >>> 0);
  const names = state.citizens.map((c) => c.name);
  let added = 0;
  while (added < count) {
    const family = randomFamilyName(rng);
    const household = createHousehold(state, settlementId, family, tick, hall.id);
    const members = Math.min(2, count - added);
    const pair = [];
    for (let k = 0; k < members; k++) {
      const c = generateNewcomer(
        rng,
        { settlementId, homeId: hall.id, origin: hall.access, nextId: () => state.nextEntityId++, tick },
        names,
        { sex: k === 0 ? 'female' : 'male', family },
      );
      c.nextReassessTick = tick + k;
      state.citizens.push(c);
      names.push(c.name);
      joinHousehold(state, c, household);
      recordArrival(s.metrics);
      pair.push(c);
      added++;
    }
    if (pair[0] && pair[1]) {
      pair[0].partnerId = pair[1].id;
      pair[1].partnerId = pair[0].id;
    }
  }
  depositGoods(s, 'food', SCENARIO_SUPPLIES.food * added);
  depositGoods(s, 'wood', SCENARIO_SUPPLIES.wood * added);
  depositGoods(s, 'stone', SCENARIO_SUPPLIES.stone * added);
  return added;
}
