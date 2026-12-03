import { describe, expect, it } from 'vitest';
import { TIME } from '../engine/config/balance';
import { Simulation } from '../engine/core/Simulation';
import { addSettlers } from '../engine/scenarios';

const DAY = TIME.TICKS_PER_DAY;
const SIZES = [12, 50, 100, 200, 400, 800];

/** Measures milliseconds per tick at growing population sizes, with the costliest systems. */
describe('simulation cost by population', () => {
  for (const size of SIZES) {
    it(`${size} citizens`, () => {
      const sim = new Simulation({ autoBuild: true, seed: 'perf-a', difficulty: 'peaceful', timer: () => performance.now() });
      sim.runTicks(DAY);
      const s = sim.state.settlements[0];
      if (!s) throw new Error('no settlement');
      addSettlers(sim.state, s.id, size - sim.state.citizens.length, sim.state.seed, sim.clock.tick);
      sim.runTicks(DAY * 5); // settle in: the planner builds for them, jobs appear
      const t0 = performance.now();
      const ticks = DAY * 3;
      sim.runTicks(ticks);
      const msPerTick = (performance.now() - t0) / ticks;
      const p = sim.getPerfStats();
      const top = p.systems.slice(0, 6).map((x) => `${x.id} ${x.ms.toFixed(3)}`).join(' · ');
      const paths = sim.services.paths.stats;
      console.log(
        `PERF ${size}: ${msPerTick.toFixed(3)} ms/tick (budget 100 ms at 1x, 10 ms at 10x) · worst ${p.worstTickMs.toFixed(1)} ms · ` +
          `citizens ${sim.state.citizens.length} · tasks ${sim.state.board.tasks.length} · paths ${paths.searches} searches, ${paths.cacheHits} hits, ${paths.deferred} deferred | ${top}`,
      );
      expect(msPerTick).toBeGreaterThan(0);
    });
  }
});
