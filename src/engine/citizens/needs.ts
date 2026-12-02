/**
 * Personal needs: hunger rises, energy drains with effort, health suffers
 * from starvation or exhaustion and recovers when needs are met. Happiness
 * drifts towards a target set by how well needs are met.
 */
import { NEEDS } from '../config/balance';
import type { SimSystem, TickContext } from '../core/types';
import { releaseAllFor } from '../tasks';
import { Activity, type Citizen } from './types';

const clamp = (v: number, min = 0, max = 100): number => (v < min ? min : v > max ? max : v);

function energyDrain(c: Citizen): number {
  switch (c.activity) {
    case Activity.GatheringFood:
    case Activity.ChoppingWood:
    case Activity.GatheringStone:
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

export function happinessTarget(c: Citizen): number {
  return clamp(
    70 -
      Math.max(0, c.hunger - 50) * 0.6 -
      Math.max(0, 40 - c.energy) * 0.5 -
      (100 - c.health) * 0.3 +
      (c.occupation !== 'settler' ? 5 : 0),
  );
}

export class NeedsSystem implements SimSystem {
  readonly id = 'citizens.needs';

  update(ctx: TickContext): void {
    const { state } = ctx;
    for (let k = state.citizens.length - 1; k >= 0; k--) {
      const c = state.citizens[k] as Citizen;
      c.hunger = clamp(c.hunger + NEEDS.HUNGER_PER_TICK);
      c.energy = clamp(c.energy - energyDrain(c));

      if (c.hunger >= 100) c.health -= NEEDS.STARVATION_DAMAGE;
      else if (c.energy <= 0) c.health -= NEEDS.EXHAUSTION_DAMAGE;
      else if (c.hunger < 60 && c.energy > 20) c.health += NEEDS.HEALTH_REGEN;
      c.health = clamp(c.health);

      c.happiness = clamp(c.happiness + Math.sign(happinessTarget(c) - c.happiness) * NEEDS.HAPPINESS_DRIFT);

      if (c.health <= 0) {
        releaseAllFor(state.board, c.id);
        state.citizens.splice(k, 1);
        ctx.emit('citizenDied', { id: c.id, name: c.name, cause: c.hunger >= 100 ? 'starvation' : 'exhaustion' });
      }
    }
  }
}
