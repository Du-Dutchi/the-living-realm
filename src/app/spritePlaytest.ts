import { Simulation, Terrain } from '../engine';
import { BUILDING_DEFS, BuildingStage, BuildingType, createBuilding, findAccessTile, stampFootprint, type BuildingRotation } from '../engine/buildings';
import { TIME } from '../engine/config/balance';

/** A playable mixed-age settlement on the existing map, with standard simulation rules. */
export function createSpritePlaytest(timer?: () => number): Simulation {
  const sim = new Simulation({ seed: 'greenvale', difficulty: 'gentle', autoBuild: false, ...(timer && { timer }) });
  sim.runTicks(TIME.TICKS_PER_DAY / 2);
  const { state } = sim;
  const { world, occupancy } = state;
  const hall = state.buildings[0];
  if (!hall?.access) throw Error('The graphics settlement needs a founding hall.');
  const origin = { x: hall.x + 1, y: hall.y + 1 };
  const tile = (x: number, y: number) => y * world.width + x;
  const walkable = (x: number, y: number) => x >= 0 && x < world.width && y >= 0 && y < world.height && Number.isFinite(world.moveCost[tile(x, y)]);
  const builds: readonly { type: BuildingType; dx: number; dy: number; age: number; rotation: BuildingRotation; construction?: boolean }[] = [
    { type: BuildingType.Ranch, dx: 7, dy: 5, age: 4, rotation: 1 },
    { type: BuildingType.Farm, dx: -6, dy: -3, age: 1, rotation: 1 },
    { type: BuildingType.Market, dx: 4, dy: -4, age: 2, rotation: 0 },
    { type: BuildingType.Warehouse, dx: -5, dy: 5, age: 3, rotation: 1 },
    { type: BuildingType.House, dx: -4, dy: 1, age: 1, rotation: 0 },
    { type: BuildingType.House, dx: 1, dy: 4, age: 2, rotation: 0 },
    { type: BuildingType.House, dx: 4, dy: -1, age: 3, rotation: 0 },
    { type: BuildingType.House, dx: 1, dy: -4, age: 5, rotation: 0 },
    { type: BuildingType.House, dx: 4, dy: 4, age: 5, rotation: 1, construction: true },
    { type: BuildingType.LumberCamp, dx: -5, dy: -5, age: 1, rotation: 3 },
    { type: BuildingType.Quarry, dx: 1, dy: -7, age: 3, rotation: 2 },
    { type: BuildingType.Granary, dx: -3, dy: 4, age: 2, rotation: 0 },
    { type: BuildingType.Workshop, dx: 5, dy: 0, age: 3, rotation: 1 },
    { type: BuildingType.Scriptorium, dx: 4, dy: 7, age: 5, rotation: 3 },
    { type: BuildingType.Well, dx: -2, dy: 1, age: 3, rotation: 2 },
    { type: BuildingType.Fence, dx: 5, dy: -5, age: 1, rotation: 0 },
    { type: BuildingType.Gate, dx: 6, dy: -5, age: 1, rotation: 0 },
    { type: BuildingType.Wall, dx: 7, dy: -5, age: 3, rotation: 0 },
    { type: BuildingType.Tower, dx: 8, dy: -5, age: 3, rotation: 2 },
  ];
  state.progress.age = 5;
  for (let i = 0; i < 5; i++) state.progress.ageTicks[i] = 0;
  state.progress.version++;
  for (const target of builds) {
    const candidates: { x: number; y: number; score: number }[] = [];
    for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
      candidates.push({ x: origin.x + dx, y: origin.y + dy, score: (dx - target.dx) ** 2 + (dy - target.dy) ** 2 });
    }
    candidates.sort((a, b) => a.score - b.score);
    let placed = false;
    const underConstruction = target.construction === true;
    for (const centre of candidates) {
      const building = createBuilding({ id: state.nextEntityId, type: target.type, settlementId: hall.settlementId,
        centre, stage: underConstruction ? BuildingStage.Constructing : BuildingStage.Operating, rotation: target.rotation,
        level: target.age, tick: sim.clock.tick, priority: 0, reason: 'Graphics playtest' });
      let fits = true;
      for (let y = building.y; y < building.y + building.height; y++) for (let x = building.x; x < building.x + building.width; x++) {
        const i = tile(x, y);
        const t = world.terrain[i];
        if (!walkable(x, y) || occupancy[i] || (t !== Terrain.Grassland && t !== Terrain.FertileSoil)
          || sim.getTileVisibility(i) !== 'visible' || state.buildings.some(b => b.access?.x === x && b.access.y === y)) fits = false;
      }
      if (!fits) continue;
      building.access = findAccessTile(building, walkable, occupancy, world.width);
      if (!building.access) continue;
      stampFootprint(occupancy, world.width, world.height, building);
      if (building.construction) {
        Object.assign(building.construction.delivered, building.construction.required);
        building.construction.work = building.construction.workRequired * .56;
      }
      state.nextEntityId++;
      state.buildings.push(building);
      placed = true;
      break;
    }
    if (!placed) throw Error(`The graphics settlement has no open site for the ${BUILDING_DEFS[target.type].name}.`);
  }
  const cutter = state.citizens.find(c => c.sex === 'male' && c.age >= 16 && c.occupation === 'woodcutter')
    ?? state.citizens.find(c => c.sex === 'male' && c.age >= 16);
  if (cutter) cutter.occupation = 'woodcutter';
  sim.pause();
  return sim;
}
