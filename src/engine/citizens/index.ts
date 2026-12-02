/**
 * Citizens module.
 *
 * Owns citizen entities: identity, position, needs, skills, inventory and
 * household. Citizens are NEVER directly controlled by the player — behaviour
 * comes from the utility AI (src/engine/ai) weighted by policies.
 *
 * Phase 1: placeholder wanderers only, so the world visibly moves and the
 * speed controls can be observed. Movement ignores pathfinding (straight
 * lines between walkable tiles) — to be replaced by the AI + task system.
 */
import { PLACEHOLDER_CITIZENS, TIME } from '../config/balance';
import type { Rng } from '../core/rng';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import type { Settlement } from '../settlements';
import { Terrain } from '../world/terrain';
import { inBounds, isWalkable, terrainAt } from '../world/WorldMap';

/** Placeholder target filter: dry, walkable and not inside a building. */
function isOpenGround(state: SimulationState, x: number, y: number): boolean {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (!inBounds(state.world, tx, ty) || !isWalkable(state.world, tx, ty)) return false;
  if (terrainAt(state.world, tx, ty) === Terrain.River) return false;
  return state.occupancy[ty * state.world.width + tx] === 0;
}

export interface Citizen {
  readonly id: number;
  readonly name: string;
  readonly homeSettlementId: number;
  /** Continuous tile-space position (tile centre = n + 0.5). */
  x: number;
  y: number;
  /** Position at the start of the current tick, for render interpolation. */
  prevX: number;
  prevY: number;
  targetX: number;
  targetY: number;
  idleTicks: number;
}

const GIVEN_NAMES = ['Alys', 'Bertram', 'Cecily', 'Edric', 'Godwin', 'Hild', 'Isolde', 'Jory', 'Maud', 'Osric', 'Rowena', 'Wulf'] as const;

function pickWanderTarget(state: SimulationState, settlement: Settlement, rng: Rng): { x: number; y: number } {
  const r = PLACEHOLDER_CITIZENS.WANDER_RADIUS;
  for (let attempt = 0; attempt < 12; attempt++) {
    const x = settlement.center.x + rng.int(-r, r + 1) + 0.5;
    const y = settlement.center.y + rng.int(-r, r + 1) + 0.5;
    if (isOpenGround(state, x, y)) return { x, y };
  }
  // Just outside the hall's south door.
  return { x: settlement.center.x + 0.5, y: settlement.center.y + 2.5 };
}

export function spawnPlaceholderCitizens(state: SimulationState, settlement: Settlement, rng: Rng): void {
  for (let i = 0; i < PLACEHOLDER_CITIZENS.COUNT; i++) {
    const start = pickWanderTarget(state, settlement, rng);
    const target = pickWanderTarget(state, settlement, rng);
    state.citizens.push({
      id: state.nextEntityId++,
      name: rng.pick(GIVEN_NAMES),
      homeSettlementId: settlement.id,
      x: start.x,
      y: start.y,
      prevX: start.x,
      prevY: start.y,
      targetX: target.x,
      targetY: target.y,
      idleTicks: 0,
    });
  }
}

/** Placeholder behaviour: wander near home, pause, repeat. */
export class PlaceholderWanderSystem implements SimSystem {
  readonly id = 'citizens.placeholder-wander';
  private readonly stepPerTick = PLACEHOLDER_CITIZENS.SPEED_TILES_PER_SECOND / TIME.TICKS_PER_SECOND;

  update({ state, rng }: TickContext): void {
    for (const c of state.citizens) {
      c.prevX = c.x;
      c.prevY = c.y;

      if (c.idleTicks > 0) {
        c.idleTicks -= 1;
        continue;
      }

      const dx = c.targetX - c.x;
      const dy = c.targetY - c.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= this.stepPerTick) {
        c.x = c.targetX;
        c.y = c.targetY;
        const home = state.settlements.find((s) => s.id === c.homeSettlementId);
        if (home) {
          const next = pickWanderTarget(state, home, rng);
          c.targetX = next.x;
          c.targetY = next.y;
        }
        c.idleTicks = rng.int(PLACEHOLDER_CITIZENS.IDLE_TICKS_MIN, PLACEHOLDER_CITIZENS.IDLE_TICKS_MAX + 1);
      } else {
        c.x += (dx / dist) * this.stepPerTick;
        c.y += (dy / dist) * this.stepPerTick;
      }
    }
  }
}
