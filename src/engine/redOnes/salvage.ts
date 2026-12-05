import type { Citizen } from '../citizens/types';
import { CORRUPTION } from '../config/redOnes';
import type { SimulationState, TickContext } from '../core/types';

/** Piles from other victims may be visible but yield no Red One material. */
export interface RemainsPile {
  since: number;
  units: number;
  claimedBy: number | null;
  retryAt?: number;
}

export function leaveRemains(state: SimulationState, index: number, tick: number, units = 0): void {
  const pile = state.redOnes.remains.get(index);
  if (pile) {
    pile.units += units;
    pile.since = Math.max(pile.since, tick);
  } else state.redOnes.remains.set(index, { since: tick, units, claimedBy: null });
}

/** Find a safe, visible pile within a working trip of this town's store. */
export function findSalvage(ctx: TickContext, citizen: Citizen, store: { x: number; y: number }): number | undefined {
  const { state, tick, services } = ctx;
  const { width, moveCost } = state.world;
  const { remains, reds, vines } = state.redOnes;
  let nearest: number | undefined;
  let best = Infinity;
  for (const [index, pile] of remains) {
    if (pile.units === 0 || pile.claimedBy !== null || (pile.retryAt ?? 0) > tick ||
      !services.visibility.isVisible(index) || state.occupancy[index] !== 0 || !Number.isFinite(moveCost[index]) ||
      vines.get(index)?.stage === 'thick') continue;
    const x = index % width;
    const y = Math.floor(index / width);
    const fromStore = Math.hypot(store.x - x, store.y - y);
    if (fromStore > CORRUPTION.REMAINS_COLLECTION_RADIUS ||
      reds.some((red) => Math.hypot(red.x - x - 0.5, red.y - y - 0.5) < CORRUPTION.DEFENCE_SIGHT)) continue;
    const trip = Math.hypot(citizen.x - x - 0.5, citizen.y - y - 0.5) + fromStore;
    if (trip >= best) continue;
    best = trip;
    nearest = index;
  }
  return nearest;
}

/** Release a claim or place carried remains on the ground after an interruption. */
export function releaseSalvage(state: SimulationState, citizen: Citizen, tick?: number): void {
  const load = citizen.action.salvage;
  if (!load) return;
  const pile = state.redOnes.remains.get(load.pile);
  if (pile?.claimedBy === citizen.id) pile.claimedBy = null;
  if (load.pickedAt !== null) {
    const here = Math.floor(citizen.y) * state.world.width + Math.floor(citizen.x);
    leaveRemains(state, here, tick ?? load.pickedAt, 1);
  }
  delete citizen.action.salvage;
}
