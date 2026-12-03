/**
 * WorldView: the read-only face of the simulation that renderers see.
 *
 * Zero-copy (it reads the live state, so there is no per-frame cloning), but
 * typed deeply read-only: a renderer that tries to change the simulation does
 * not compile. Renderers take a WorldView, never a Simulation, so drawing can
 * never alter what happens in the realm (graphics Phase 01).
 */
import type { SimulationState, Simulation } from '../../engine';
import type { TileVisibility } from '../../engine/exploration';

/** Deeply read-only: objects, arrays, maps, sets and typed arrays (no index writes). */
export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends ArrayBufferView
    ? Readonly<T>
    : T extends ReadonlyMap<infer K, infer V>
      ? ReadonlyMap<DeepReadonly<K>, DeepReadonly<V>>
      : T extends ReadonlySet<infer V>
        ? ReadonlySet<DeepReadonly<V>>
        : T extends readonly (infer R)[]
          ? ReadonlyArray<DeepReadonly<R>>
          : T extends object
            ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
            : T;

export interface WorldView {
  /** The simulation state, read-only. */
  readonly state: DeepReadonly<SimulationState>;
  /** Current tick and progress (0..1) towards the next, for interpolation. */
  readonly clock: { readonly tick: number; readonly alpha: number };
  getTileVisibility(index: number): TileVisibility;
  tileChangesSince(cursor: number): { readonly indices: readonly number[]; readonly cursor: number; readonly overflow: boolean };
  getSuitability(): Readonly<Uint8Array>;
  getRouteOverlay(): ReturnType<Simulation['getRouteOverlay']>;
}

/** A WorldView over a running simulation. */
export function createWorldView(sim: Simulation): WorldView {
  return {
    get state() {
      return sim.state as DeepReadonly<SimulationState>;
    },
    clock: {
      get tick() {
        return sim.clock.tick;
      },
      get alpha() {
        return sim.clock.alpha;
      },
    },
    getTileVisibility: (i) => sim.getTileVisibility(i),
    tileChangesSince: (cursor) => sim.tileChangesSince(cursor),
    getSuitability: () => sim.getSuitability(),
    getRouteOverlay: () => sim.getRouteOverlay(),
  };
}
