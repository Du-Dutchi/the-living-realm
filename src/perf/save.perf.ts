import { describe, expect, it } from 'vitest';
import { TIME } from '../engine/config/balance';
import { Simulation } from '../engine/core/Simulation';
import { checksum, createSave, encode, loadSave } from '../engine/persistence';
import { addSettlers } from '../engine/scenarios';

const DAY = TIME.TICKS_PER_DAY;

/** How long saving and loading take, and how big saves are, as games grow. */
describe('save and load cost', () => {
  for (const [label, days, extra] of [
    ['day 10, 12 people', 10, 0],
    ['day 60, ~40 people', 60, 0],
    ['day 10, 400 people', 10, 388],
  ] as const) {
    it(label, () => {
      const sim = new Simulation({ autoBuild: true, seed: 'perf-save', difficulty: 'standard' });
      sim.runTicks(DAY);
      const s = sim.state.settlements[0];
      if (s && extra > 0) addSettlers(sim.state, s.id, extra, sim.state.seed, sim.clock.tick);
      sim.runTicks(DAY * (days - 1));
      const t0 = performance.now();
      const enc = encode(sim.exportState().state, new Set(['changes']));
      const t1 = performance.now();
      const json = JSON.stringify(enc);
      const t2 = performance.now();
      checksum(json);
      const t3 = performance.now();
      const save = createSave(sim, 'perf', 'now');
      const t4 = performance.now();
      const text = JSON.stringify(save);
      const t5 = performance.now();
      const loaded = loadSave(JSON.parse(text));
      const t6 = performance.now();
      console.log(
        `SAVE ${label}: encode ${(t1 - t0).toFixed(0)} ms · stringify ${(t2 - t1).toFixed(0)} ms · checksum ${(t3 - t2).toFixed(0)} ms · createSave ${(t4 - t3).toFixed(0)} ms · file stringify ${(t5 - t4).toFixed(0)} ms · ` +
          `load ${(t6 - t5).toFixed(0)} ms · ${(text.length / 1024).toFixed(0)} KB raw · chronicle ${sim.state.chronicle.entries.length} entries`,
      );
      expect(loaded.state.citizens.length).toBe(sim.state.citizens.length);
    });
  }
});
