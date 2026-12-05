import { describe, expect, it } from 'vitest';
import { Simulation } from '../core/Simulation';
import { TIME } from '../config/balance';
import { DAYS_PER_YEAR } from '../core/calendar';
import { CORRUPTION, TOWER } from '../config/redOnes';
import { BuildingType, isOpenGate, placeBuilding } from '../buildings';
import { createWorldGrid } from '../pathfinding';
import { checksum, createSave, loadSave } from '../persistence';
import { gainKnowledge } from '../progress';
import type { RedOne } from './index';
import { leaveRemains } from './salvage';

const start = (seed = 'riverlands') => new Simulation({ seed });
const point = (sim: Simulation, tile: number) => ({
  x: tile % sim.state.world.width,
  y: Math.floor(tile / sim.state.world.width),
});

function addDefence(sim: Simulation, type: BuildingType) {
  const { state } = sim;
  const hall = state.buildings[0]!;
  const centre = { x: hall.x + hall.width + 2, y: hall.y };
  const i = centre.y * state.world.width + centre.x;
  state.world.moveCost[i] = 1;
  const b = placeBuilding(state.occupancy, state.world.width, state.world.height, {
    id: state.nextEntityId++, type, settlementId: hall.settlementId, centre,
  });
  state.buildings.push(b);
  return b;
}

describe('Settlement defences', () => {
  it('unlocks stone walls through research and makes timber defences and towers available early', () => {
    const sim = new Simulation({ seed: 'riverlands', age: 2 });
    const unlocked = (type: BuildingType) => sim.getBuildCatalog().find((entry) => entry.type === type)?.unlocked;
    expect(unlocked(BuildingType.Fence)).toBe(true);
    expect(unlocked(BuildingType.Gate)).toBe(true);
    expect(unlocked(BuildingType.Tower)).toBe(true);
    expect(unlocked(BuildingType.Wall)).toBe(false);
    sim.state.progress.research = { techId: 'stone_walls', points: 64, startedTick: 0 };
    gainKnowledge(sim.state, 1, 1);
    expect(unlocked(BuildingType.Wall)).toBe(true);
  });

  it.each([
    { type: BuildingType.Fence, health: 10 },
    { type: BuildingType.Gate, health: 10 },
    { type: BuildingType.Wall, health: 20 },
    { type: BuildingType.Tower, health: 20 },
  ])('takes exactly $health Red One hits to destroy a $type', ({ type, health }) => {
    const sim = start();
    sim.state.citizens.length = 0;
    const building = addDefence(sim, type);
    const { state } = sim;
    const i = building.y * state.world.width + building.x;
    const friendly = createWorldGrid(state.world, state.occupancy, undefined, (id) => isOpenGate(state.buildings, id));
    expect(Number.isFinite(friendly.cost(i))).toBe(type === BuildingType.Gate);
    const red: RedOne = { id: 1000, x: building.x - 0.5, y: building.y + 0.5, health: 100, nextAttack: 1, route: null };
    state.redOnes.reds.push(red);
    for (let hit = 1; hit <= health; hit++) {
      red.nextAttack = sim.clock.tick + 1;
      sim.runTicks(1);
      expect(state.buildings.includes(building)).toBe(hit < health);
      expect(state.redOnes.buildingHits.get(building.id)).toBe(hit < health ? hit : undefined);
    }
    expect(state.occupancy[i]).toBe(0);
  });

  it('fires every 2.5 seconds, kills a full-health Red One in three arrows, and resumes the shot after loading', () => {
    const sim = start();
    sim.state.citizens.length = 0;
    const tower = addDefence(sim, BuildingType.Tower);
    const red: RedOne = { id: 1000, x: tower.x + TOWER.RANGE + 1.5, y: tower.y + 0.5, health: CORRUPTION.RED_HEALTH, nextAttack: Infinity, route: null };
    sim.state.redOnes.reds.push(red);
    sim.runTicks(1);
    expect(sim.state.redOnes.towerShots.size).toBe(0);
    red.x = tower.x + 2.5;
    red.route = null;
    sim.runTicks(1);
    const shot = sim.state.redOnes.towerShots.get(tower.id)!;
    expect(shot.targetId).toBe(red.id);
    expect(red.health).toBe(CORRUPTION.RED_HEALTH);
    const loaded = loadSave(createSave(sim, 'tower test', '2026-12-05T00:00:00Z'));
    expect(loaded.state.redOnes.towerShots.get(tower.id)).toEqual(shot);
    const interval = 2.5 * TIME.TICKS_PER_SECOND;
    for (const game of [sim, loaded]) {
      const { reds, remains, towerShots } = game.state.redOnes;
      const target = reds[0]!;
      for (let index = 0; index < 3; index++) {
        const releaseAt = shot.releaseAt + interval * index;
        game.runTicks(releaseAt - game.clock.tick);
        const arrow = towerShots.get(tower.id)!;
        expect(arrow.releaseAt).toBe(releaseAt);
        game.runTicks(arrow.impactAt - game.clock.tick);
        expect(target.health).toBe((2 - index) * 2);
        expect(reds.includes(target)).toBe(index < 2);
        if (index < 2) {
          game.runTicks(releaseAt + interval - game.clock.tick - 1);
          expect(towerShots.get(tower.id)).toBe(arrow);
        }
      }
      expect([...remains.values()].some((pile) => pile.units === 1)).toBe(true);
    }
  });
});

describe('Scars and Raid Parties', () => {
  it('opens a seeded Scar away from people, grows thick vines, and sends out Red Ones', () => {
    const sim = start();
    const duplicate = start();
    for (const run of [sim, duplicate]) {
      run.state.redOnes.openAt = 1;
      run.runTicks(1);
    }
    const threat = sim.state.redOnes;
    expect(threat.scar).toEqual(duplicate.state.redOnes.scar);
    const scar = threat.scar!;
    const p = point(sim, scar.tile);
    for (const c of sim.state.citizens) expect(Math.hypot(c.x - p.x - 0.5, c.y - p.y - 0.5)).toBeGreaterThan(12);
    expect(threat.vines.get(scar.tile)?.stage).toBe('light');
    sim.runTicks(2 * TIME.TICKS_PER_DAY);
    expect(threat.vines.size).toBe(1);
    expect(threat.vines.get(scar.tile)?.stage).toBe('light');
    expect(threat.reds).toHaveLength(1);
    sim.runTicks(2 * TIME.TICKS_PER_DAY);
    expect(threat.vines.get(scar.tile)?.stage).toBe('medium');
    expect(threat.vines.size).toBeGreaterThan(1);
    sim.runTicks(2.5 * TIME.TICKS_PER_DAY);
    expect(threat.vines.get(scar.tile)?.stage).toBe('thick');
  });

  it('slows pending growth in older saves while preserving existing vines and Scar spawns', () => {
    const sim = start();
    const threat = sim.state.redOnes;
    threat.openAt = 1;
    sim.runTicks(1);
    const scar = threat.scar!;
    scar.waveAt = 41;
    const vine = threat.vines.get(scar.tile)!;
    vine.stageAt = 101;

    const saved = createSave(sim, 'test', '2026-12-05T00:00:00Z');
    const state = saved.state as { redOnes: { vineGrowthTimeScale?: number } };
    delete state.redOnes.vineGrowthTimeScale;
    const loaded = loadSave({ ...saved, version: 10, state, checksum: checksum(JSON.stringify(state)) });
    expect(loaded.state.redOnes.scar).toMatchObject({ waveAt: 81, spawnAt: scar.spawnAt });
    expect(loaded.state.redOnes.vines.get(scar.tile)).toMatchObject({ stage: 'light', stageAt: 201, health: vine.health });
    const reloaded = loadSave(createSave(loaded, 'test', '2026-12-05T00:00:00Z'));
    expect(reloaded.state.redOnes).toEqual(loaded.state.redOnes);
  });

  it('rallies defenders in pairs, leaves remains, and releases them after the respite', () => {
    const sim = start();
    const [a, b] = sim.state.citizens;
    if (!a || !b) throw new Error('Expected two settlers');
    sim.state.citizens.splice(2);
    a.age = b.age = 25;
    b.x = a.x;
    b.y = a.y;
    const red: RedOne = { id: 1000, x: a.x, y: a.y, health: 5, nextAttack: 1000, route: null };
    sim.state.redOnes.reds.push(red);
    sim.runTicks(2);
    const threat = sim.state.redOnes;
    expect(threat.fighters.get(a.id)?.allyId).toBe(b.id);
    expect(threat.fighters.get(b.id)?.allyId).toBe(a.id);
    expect(red.health).toBe(5); // The fighters are winding up.
    sim.runTicks(26);
    expect(threat.reds).toHaveLength(0);
    expect(threat.remains.size).toBe(1);
    expect([...threat.remains.values()][0]?.units).toBe(1);
    expect(threat.fighters.size).toBe(2);
    sim.runTicks(5 * TIME.TICKS_PER_SECOND);
    expect(threat.fighters.size).toBe(0);
  });

  it('kills a citizen on the third strike and removes a building on the tenth', () => {
    const sim = start();
    sim.state.citizens.splice(1);
    const c = sim.state.citizens[0]!;
    c.age = 5;
    const red: RedOne = { id: 1000, x: c.x, y: c.y, health: 100, nextAttack: 1, route: null };
    sim.state.redOnes.reds.push(red);
    // Force consecutive attack windows so the strikes are independent of movement.
    for (let hit = 1; hit <= 3; hit++) {
      red.x = c.x;
      red.y = c.y;
      red.nextAttack = sim.clock.tick + 1;
      sim.runTicks(1);
      expect(sim.state.citizens.includes(c)).toBe(hit < 3);
    }
    expect(sim.state.redOnes.remains.size).toBe(1);

    const hall = sim.state.buildings[0]!;
    red.x = hall.access!.x + 0.5;
    red.y = hall.access!.y + 0.5;
    for (let hit = 1; hit <= 10; hit++) {
      red.nextAttack = sim.clock.tick + 1;
      sim.runTicks(1);
      expect(sim.state.buildings.includes(hall)).toBe(hit < 10);
    }
    expect(sim.state.occupancy).not.toContain(hall.id);
  });

  it('raises a quarter of the town, saves an active order, and disbands cleanly', () => {
    const sim = start();
    sim.runTicks(2);
    const hall = sim.state.buildings[0]!;
    const p = hall.access!;
    const i = p.y * sim.state.world.width + p.x;
    sim.state.redOnes.scar = { tile: i, health: 1, spawnAt: Infinity, waveAt: Infinity, seen: true };
    sim.state.redOnes.vines.set(i, { stageAt: Infinity, health: 2, stage: 'light' });
    const id = sim.raiseRaid()!;
    expect(sim.getRaidReport().members).toBe(Math.floor(sim.state.citizens.length / 4));
    expect(sim.raiseRaid()).toBeNull();
    sim.orderRaids([id], p);
    const saved = createSave(sim, 'test', '2026-12-05T00:00:00Z');
    const restored = loadSave(JSON.parse(JSON.stringify(saved)));
    expect(restored.state.redOnes).toEqual(sim.state.redOnes);
    for (const game of [sim, restored]) {
      game.runTicks(TIME.TICKS_PER_SECOND * 3);
      expect(game.state.redOnes.scar).toBeNull();
      expect(game.state.redOnes.vines.size).toBe(0);
      game.disbandRaid(id);
      expect(game.state.redOnes.fighters.size).toBe(0);
    }
  });

  it.each([[1, 12], [4, 6], [10, 3]])('retracts growth at double speed and waits %i-year pacing before the next Scar (%i days)', (year, respite) => {
    const sim = start();
    const { state } = sim;
    const threat = state.redOnes;
    const wave = CORRUPTION.WAVE_SECONDS * TIME.TICKS_PER_SECOND;
    sim.clock.restoreTick((year - 1) * DAYS_PER_YEAR * TIME.TICKS_PER_DAY + 3 * wave);
    threat.openAt = Infinity;
    sim.runTicks(2);
    const door = state.buildings[0]!.access!;
    const root = door.y * state.world.width + door.x;
    const tiles = [root, root + 1, root + 2];
    threat.scar = { tile: root, health: 1, spawnAt: Infinity, waveAt: Infinity, seen: true };
    for (const [offset, tile] of tiles.entries()) {
      threat.vines.set(tile, { stage: 'light', stageAt: Infinity, health: 2, grownAt: sim.clock.tick - (2 - offset) * wave });
    }
    const party = sim.raiseRaid()!;
    const leader = state.citizens.find((c) => c.id === threat.parties[0]?.members[0])!;
    leader.x = door.x + 0.5;
    leader.y = door.y + 0.5;
    sim.orderRaids([party], door);
    for (let i = 0; threat.scar && i < 20; i++) sim.runTicks(1);
    const sealedAt = sim.clock.tick;
    expect(threat.scar).toBeNull();
    expect(threat.openAt - sealedAt).toBe(respite * TIME.TICKS_PER_DAY);
    sim.runTicks(wave / 2 - 1);
    expect([...threat.vines.keys()]).toEqual(tiles);
    sim.runTicks(1);
    expect([...threat.vines.keys()]).toEqual(tiles.slice(0, 2));

    const loaded = loadSave(createSave(sim, 'retraction test', '2026-12-05T00:00:00Z'));
    loaded.runTicks(wave / 2);
    expect([...loaded.state.redOnes.vines.keys()]).toEqual([root]);
    loaded.runTicks(wave / 2);
    expect(loaded.state.redOnes.vines.size).toBe(0);
    expect(loaded.state.redOnes.retracting.size).toBe(0);
  });

  it('gives an existing version 1 save a grace period before its first Scar', () => {
    const sim = start();
    const saved = createSave(sim, 'test', '2026-12-05T00:00:00Z');
    const { redOnes: ignored, ...state } = saved.state as Record<string, unknown>;
    expect(ignored).toBeDefined();
    const loaded = loadSave({ ...saved, version: 1, state, checksum: checksum(JSON.stringify(state)) });
    expect(loaded.state.redOnes.scar).toBeNull();
    expect(loaded.state.redOnes.openAt).toBeGreaterThan(loaded.clock.tick);
  });

  it('keeps a raider on their move order through urgent needs and nearby enemies until disbanded', () => {
    const sim = start();
    const id = sim.raiseRaid()!;
    const party = sim.state.redOnes.parties.find((p) => p.id === id)!;
    const raider = sim.state.citizens.find((c) => c.id === party.members[0])!;
    const { state } = sim;
    const unevenNeeds = { hunger: 82, thirst: 94, energy: 4, stress: 76 };
    Object.assign(raider, unevenNeeds);
    const target = state.buildings[0]!.access!;
    const startX = [target.x - 1, target.x + 1].find((x) =>
      state.occupancy[target.y * state.world.width + x] === 0 && Number.isFinite(state.world.moveCost[target.y * state.world.width + x]))!;
    raider.x = startX + 0.5;
    raider.y = target.y + 0.5;
    state.redOnes.reds.push({ id: 1000, x: raider.x, y: raider.y, health: 100, nextAttack: Infinity, route: null });
    sim.orderRaids([id], target);
    expect(party.order?.kind).toBe('move');
    sim.runTicks(16);
    expect(raider).toMatchObject(unevenNeeds);
    expect(raider.x).toBeCloseTo(target.x + 0.5);
    expect(raider.action.kind).toBe('idle');
    expect(state.redOnes.fighters.get(raider.id)?.attack).toBeUndefined();

    state.redOnes.reds.length = 0;
    sim.disbandRaid(id);
    sim.runTicks(1);
    expect(raider.hunger).toBeGreaterThan(unevenNeeds.hunger);
    expect(raider.thirst).toBeGreaterThan(unevenNeeds.thirst);
    expect(raider.action.kind).toBe('drink');
  });

  it('kills a wild animal in one strike and leaves remains without counting a hunt', () => {
    const sim = start();
    const { state } = sim;
    const animal = state.wildlife.animals.find((a) => a.mode !== 'fly' &&
      Math.hypot(a.x - state.startSite.location.x, a.y - state.startSite.location.y) > 15)!;
    state.redOnes.reds.push({ id: 1000, x: animal.x, y: animal.y, health: 6, nextAttack: 1, route: null });
    const hunted = state.wildlife.hunted[animal.species];
    sim.runTicks(1);
    expect(state.wildlife.animals.includes(animal)).toBe(false);
    expect(state.wildlife.hunted[animal.species]).toBe(hunted);
    expect(state.redOnes.remains.size).toBe(1);
    expect([...state.redOnes.remains.values()][0]?.units).toBe(0);
  });

  it('makes a resident carry remains to the hall and preserves the stock in a save', () => {
    const sim = start();
    sim.runTicks(2);
    const { state } = sim;
    const door = state.buildings[0]!.access!;
    const index = [door.x - 1, door.x + 1].map((x) => door.y * state.world.width + x)
      .find((i) => state.occupancy[i] === 0 && Number.isFinite(state.world.moveCost[i]))!;
    leaveRemains(state, index, sim.clock.tick, 1);
    let carrying = false;
    for (let i = 0; i < TIME.TICKS_PER_DAY * 2 && sim.getRemainsStock() === 0; i++) {
      sim.runTicks(1);
      carrying ||= state.citizens.some((c) => c.action.salvage?.pickedAt != null);
    }
    expect(carrying).toBe(true);
    expect(state.redOnes.remains.has(index)).toBe(false);
    expect(sim.getRemainsStock()).toBe(1);
    expect(loadSave(createSave(sim, 'test', '2026-12-05T00:00:00Z')).getRemainsStock()).toBe(1);
  });

  it('converts old thin vines and preserves the appearance of old remains', () => {
    const sim = start();
    const { vines, remains } = sim.state.redOnes;
    (vines as unknown as Map<number, unknown>).set(6, { thickAt: 150, thick: false, health: 1 });
    (remains as unknown as Map<number, unknown>).set(6, 20);
    const saved = { ...createSave(sim, 'test', '2026-12-05T00:00:00Z'), version: 7 };
    const restored = loadSave(saved).state.redOnes;
    expect(restored.vines.get(6)).toMatchObject({ stage: 'light', health: 1 });
    expect(restored.remains.get(6)).toMatchObject({ since: 20, units: 0 });
  });
});
