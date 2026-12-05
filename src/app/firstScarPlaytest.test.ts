import { expect, it } from 'vitest';
import { TIME } from '../engine/config/balance';
import { createSave, loadSave } from '../engine/persistence';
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
  sim.orderRaids([id!], target);
  expect(sim.state.redOnes.parties[0]?.order?.kind).toBe('scar');
  sim.runTicks(TIME.TICKS_PER_DAY);
  expect(sim.state.redOnes.scar).toBeNull();
  expect(sim.getChronicle().some(entry => entry.title === 'The Scar was sealed')).toBe(true);
});
