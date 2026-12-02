/**
 * Personal needs: hunger rises, energy drains with effort, health suffers
 * from starvation or exhaustion and recovers when needs are met. Happiness
 * drifts towards a target set by how well needs are met, whether the citizen
 * has a proper home, and whether the settlement has enough water.
 */
import { HOUSING, NEEDS } from '../config/balance';
import { settleCargo } from '../construction';
import type { SimSystem, TickContext } from '../core/types';
import { isHouse, waterCapacity } from '../economy';
import { releaseAllFor } from '../tasks';
import { Activity, type Citizen } from './types';

const clamp = (v: number, min = 0, max = 100): number => (v < min ? min : v > max ? max : v);

function energyDrain(c: Citizen): number {
  switch (c.activity) {
    case Activity.GatheringFood:
    case Activity.ChoppingWood:
    case Activity.GatheringStone:
    case Activity.Constructing:
    case Activity.Farming:
    case Activity.Crafting:
      return NEEDS.ENERGY_DRAIN_WORK;
    case Activity.Walking:
    case Activity.Exploring:
    case Activity.Carrying:
      return NEEDS.ENERGY_DRAIN_WALK;
    case Activity.Resting:
      return 0; // restoration handled by the resting action
    default:
      return NEEDS.ENERGY_DRAIN_IDLE;
  }
}

/** Settlement conditions that colour everyone's mood. */
export interface MoodContext {
  /** 0 (enough water) … 1 (none for anyone). */
  readonly waterShortage: number;
}

export function happinessTarget(c: Citizen, housed = false, mood: MoodContext = { waterShortage: 0 }): number {
  return clamp(
    70 -
      Math.max(0, c.hunger - 50) * 0.6 -
      Math.max(0, 40 - c.energy) * 0.5 -
      (100 - c.health) * 0.3 +
      (c.occupation !== 'settler' ? 5 : 0) +
      (housed ? HOUSING.HOUSE_HAPPINESS : 0) -
      mood.waterShortage * HOUSING.WATER_SHORTAGE_HAPPINESS,
  );
}

export class NeedsSystem implements SimSystem {
  readonly id = 'citizens.needs';

  update(ctx: TickContext): void {
    const { state } = ctx;
    const moods = new Map<number, MoodContext>();
    for (const s of state.settlements) {
      const pop = state.citizens.filter((c) => c.settlementId === s.id).length;
      const water = waterCapacity(state, s.id, ctx.services.analysis);
      moods.set(s.id, { waterShortage: pop === 0 ? 0 : Math.max(0, pop - water) / pop });
    }
    for (let k = state.citizens.length - 1; k >= 0; k--) {
      const c = state.citizens[k] as Citizen;
      c.hunger = clamp(c.hunger + NEEDS.HUNGER_PER_TICK);
      c.energy = clamp(c.energy - energyDrain(c));

      if (c.hunger >= 100) c.health -= NEEDS.STARVATION_DAMAGE;
      else if (c.energy <= 0) c.health -= NEEDS.EXHAUSTION_DAMAGE;
      else if (c.hunger < 60 && c.energy > 20) c.health += NEEDS.HEALTH_REGEN;
      c.health = clamp(c.health);

      const housed = isHouse(state.buildings.find((b) => b.id === c.homeId));
      const target = happinessTarget(c, housed, moods.get(c.settlementId));
      c.happiness = clamp(c.happiness + Math.sign(target - c.happiness) * NEEDS.HAPPINESS_DRIFT);

      if (c.health <= 0) {
        settleCargo(state, c, 'lost');
        releaseAllFor(state.board, c.id);
        state.citizens.splice(k, 1);
        ctx.emit('citizenDied', { id: c.id, name: c.name, cause: c.hunger >= 100 ? 'starvation' : 'exhaustion' });
      }
    }
  }
}
