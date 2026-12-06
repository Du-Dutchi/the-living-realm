import { Simulation } from '../engine';
import { buildingCentre } from '../engine/buildings';
import { EXPLORATION, TIME } from '../engine/config/balance';
import { reachableFrom } from '../engine/planning/sites';
import { placeScar } from '../engine/redOnes';

/** A repeatable encounter for first-time testers using an ordinary, saveable realm. */
export function createFirstScarPlaytest(timer?: () => number): Simulation {
  const sim = new Simulation({ seed: 'riverlands', difficulty: 'gentle', autoBuild: true, ...(timer && { timer }) });
  sim.runTicks(8 * TIME.TICKS_PER_DAY);

  const { state } = sim;
  state.planning.autoBuild = false;
  const hall = state.buildings.find(building => building.id === state.settlements[0]?.storageBuildingId);
  if (!hall?.access) throw new Error('The playtest village has no accessible communal hall.');

  const radius = EXPLORATION.HALL_SIGHT;
  const lookout = buildingCentre(hall);
  const connected = reachableFrom(state, hall.access, radius + Math.max(hall.width, hall.height));
  const { width } = state.world;
  let site = -1;
  let bestDistance = 0;
  for (let tile = 0; tile < connected.length; tile++) {
    if (!connected[tile] || state.occupancy[tile] || sim.getTileVisibility(tile) !== 'visible') continue;
    const x = tile % width;
    const y = Math.floor(tile / width);
    const distance = Math.hypot(x - lookout.x, y - lookout.y);
    if (distance <= radius && distance > bestDistance) {
      site = tile;
      bestDistance = distance;
    }
  }
  if (site < 0) throw new Error('There is no visible ground for the playtest Scar.');

  placeScar(state, site, sim.clock.tick);
  // Let the playtest open with a guard already visible on the first vine.
  if (state.redOnes.scar) state.redOnes.scar.bugSpawnAt = sim.clock.tick + 1;
  sim.runTicks(1);
  sim.pause();
  return sim;
}
