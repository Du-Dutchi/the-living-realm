import { expect, it } from 'vitest';
import { TIME } from '../engine/config/balance';
import { createSave, loadSave } from '../engine/persistence';
import { reachableFrom } from '../engine/planning/sites';
import { NEIGHBOURS_4 } from '../engine/world/grid';
import { createFirstScarPlaytest } from './firstScarPlaytest';

it('starts with a visible Scar that a raid can seal after saving and loading', () => {
  const start = createFirstScarPlaytest();
  const scar = start.state.redOnes.scar!;
  const width = start.state.world.width;
  const target = { x: scar.tile % width, y: Math.floor(scar.tile / width) };
  expect(start.clock.paused).toBe(true);
  expect(start.state.planning.autoBuild).toBe(false);
  expect(start.getCorruptionAt(target.x, target.y)).toBe('Scar');
  expect(start.getChronicle().some(entry => entry.title === 'The Scar has been sighted' && entry.location?.x === target.x)).toBe(true);

  const sim = loadSave(createSave(start, 'First Scar', '2026-12-05T00:00:00Z'));
  // Buildings reestablish their sight on the next ten-tick lookout update.
  sim.runTicks(10);
  expect(sim.getCorruptionAt(target.x, target.y)).toBe('Scar');
  const id = sim.raiseRaid();
  expect(id).not.toBeNull();
  expect(sim.state.redOnes.bugs).toHaveLength(1);
  const hall = sim.state.buildings[0]!.access!;
  const accessible = reachableFrom(sim.state, hall, 16);
  const approach = NEIGHBOURS_4.map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
    .filter(({ x, y }) => accessible[y * width + x] && sim.state.occupancy[y * width + x] === 0)
    .sort((a, b) => Math.hypot(a.x - hall.x, a.y - hall.y) - Math.hypot(b.x - hall.x, b.y - hall.y))[0]!;
  sim.orderRaids([id!], approach);
  expect(sim.state.redOnes.parties[0]?.order?.kind).toBe('move');
  sim.runTicks(2 * TIME.TICKS_PER_DAY);
  expect(sim.state.redOnes.scar).toBeNull();
  expect(sim.getChronicle().some(entry => entry.title === 'The Scar was sealed')).toBe(true);
});
