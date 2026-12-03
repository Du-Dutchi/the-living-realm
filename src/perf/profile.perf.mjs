// CPU profile of the simulation at a given population (npm run perf -- -t profile).
// Writes a .cpuprofile and prints the costliest engine functions by self time.
import { it } from 'vitest';
import { Session } from 'node:inspector/promises';
import { writeFileSync } from 'node:fs';
import { Simulation } from '../engine/core/Simulation';
import { addSettlers } from '../engine/scenarios';

const SIZE = 800;

it(`profile ${SIZE} citizens`, async () => {
  const sim = new Simulation({ autoBuild: true, seed: 'perf-a', difficulty: 'peaceful' });
  sim.runTicks(200);
  const s = sim.state.settlements[0];
  addSettlers(sim.state, s.id, SIZE - sim.state.citizens.length, sim.state.seed, sim.clock.tick);
  sim.runTicks(200);
  const session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.setSamplingInterval', { interval: 100 });
  await session.post('Profiler.start');
  sim.runTicks(600);
  const { profile } = await session.post('Profiler.stop');
  session.disconnect();
  writeFileSync('realm.cpuprofile', JSON.stringify(profile));
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  let total = 0;
  for (const id of profile.samples) {
    const n = byId.get(id);
    const cf = n.callFrame;
    if (cf.functionName === '(idle)' || cf.functionName === '(program)') continue;
    total++;
    const key = `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-2).join('/').split('?')[0]}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + 1);
  }
  console.log([...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${((v / total) * 100).toFixed(1)}% ${k}`).join('\n'));
});
