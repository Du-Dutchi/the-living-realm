import { describe, expect, it } from 'vitest';
import { TIME } from '../../engine/config/balance';
import { Simulation } from '../../engine/core/Simulation';
import { stateDigest } from '../../engine/persistence';
import { createWorldView, type WorldView } from './WorldView';

const DAY = TIME.TICKS_PER_DAY;

/** Reads everything a renderer can see, the way a busy renderer would every frame. */
function readEverything(view: WorldView, cursor: { value: number }): number {
  let n = 0;
  const walk = (v: unknown, depth: number): void => {
    if (depth > 6 || v === null || typeof v !== 'object') {
      n++;
      return;
    }
    if (ArrayBuffer.isView(v)) {
      const a = v as unknown as ArrayLike<number>;
      for (let i = 0; i < a.length; i += 97) n += a[i] ?? 0;
      return;
    }
    for (const value of Object.values(v as Record<string, unknown>)) walk(value, depth + 1);
  };
  walk(view.state, 0);
  n += view.clock.tick + view.clock.alpha;
  const { world } = view.state;
  for (let i = 0; i < world.width * world.height; i += 211) n += view.getTileVisibility(i).length;
  const changes = view.tileChangesSince(cursor.value);
  cursor.value = changes.cursor;
  n += changes.indices.length;
  n += view.getSuitability()[0] ?? 0;
  n += view.getRouteOverlay().length;
  return n;
}

describe('rendering never changes the simulation (graphics Phase 01)', () => {
  it('the same seed gives the same realm whether or not a renderer reads it every tick', () => {
    const headless = new Simulation({ autoBuild: true, seed: 'render-check', difficulty: 'harsh' });
    const drawn = new Simulation({ autoBuild: true, seed: 'render-check', difficulty: 'harsh' });
    const view = createWorldView(drawn);
    const cursor = { value: 0 };
    let reads = 0;
    for (let d = 0; d < 12; d++) {
      headless.runTicks(DAY);
      for (let t = 0; t < DAY; t++) {
        drawn.runTicks(1);
        if (t % 5 === 0) reads += readEverything(view, cursor);
      }
      expect(stateDigest(drawn), `day ${d + 1}`).toBe(stateDigest(headless));
    }
    expect(reads).toBeGreaterThan(0);
  }, 300_000);

  it('the digest tells different realms apart', () => {
    const a = new Simulation({ autoBuild: true, seed: 'render-check' });
    const b = new Simulation({ autoBuild: true, seed: 'render-check' });
    a.runTicks(DAY);
    b.runTicks(DAY + 1);
    expect(stateDigest(a)).not.toBe(stateDigest(b));
  });
});
