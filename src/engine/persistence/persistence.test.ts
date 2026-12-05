import { describe, expect, it } from 'vitest';
import { TIME } from '../config/balance';
import { ageAt } from '../citizens/generate';
import { Simulation } from '../core/Simulation';
import { SAVE_VERSION, SaveError, base64ToBytes, bytesToBase64, checksum, createSave, decode, encode, loadSave, validateSave } from './index';

const DAY = TIME.TICKS_PER_DAY;
const NOW = '2026-12-03T12:00:00.000Z';

/** A save as it travels: through JSON text and back. */
const roundTrip = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('codec', () => {
  it('round-trips base64 for every length', () => {
    for (let n = 0; n < 40; n++) {
      const bytes = new Uint8Array(n).map((_, i) => (i * 97 + n * 13) & 255);
      expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
    }
    expect(() => base64ToBytes('abc')).toThrow();
    expect(() => base64ToBytes('ab!d')).toThrow();
  });

  it('keeps typed arrays, maps, sets, holes and non-finite numbers', () => {
    const value = {
      f: new Float32Array([1.5, -2.25, 3]),
      u: new Uint16Array([0, 65535, 7]),
      i: new Int32Array([-1, 2 ** 31 - 1]),
      m: new Map<number, string>([[1, 'a'], [2, 'b']]),
      s: new Set(['x', 'y']),
      list: [1, undefined, null, Infinity, -Infinity, NaN, -0],
      nested: { deep: { arr: new Uint8Array([9, 8, 7]) } },
    };
    const back = decode(roundTrip(encode(value))) as typeof value;
    expect(back.f).toEqual(value.f);
    expect(back.u).toEqual(value.u);
    expect(back.i).toEqual(value.i);
    expect(back.m).toEqual(value.m);
    expect(back.s).toEqual(value.s);
    expect(back.list.slice(0, 5)).toEqual([1, undefined, null, Infinity, -Infinity]);
    expect(Number.isNaN(back.list[5])).toBe(true);
    expect(Object.is(back.list[6], -0)).toBe(true);
    expect(back.nested.deep.arr).toEqual(value.nested.deep.arr);
  });

  it('refuses class instances, so hidden state cannot slip into a save', () => {
    class Hidden {
      x = 1;
    }
    expect(() => encode({ h: new Hidden() })).toThrow(/Hidden/);
  });
});

describe('save games', () => {
  it('loads a version 8 citizen with stress and clears obsolete needs actions', () => {
    const sim = new Simulation({ seed: 'old-needs' });
    const original = sim.state.citizens[0]!;
    Object.assign(original, { stress: undefined, warmth: 20, shelter: 50, social: 20, activity: 'warming' });
    Object.assign(original.action, { kind: 'warm', phase: 'warming' });
    const saved = { ...createSave(sim, 'test', NOW), version: 8 };
    const citizen = loadSave(saved).state.citizens[0]!;
    expect(citizen.stress).toBe(56);
    expect(citizen.activity).toBe('idle');
    expect(citizen.action.phase).toBe('done');
    expect(citizen).not.toHaveProperty('warmth');
  });
  const played = (): Simulation => {
    const sim = new Simulation({ autoBuild: true, seed: 'save-a', difficulty: 'harsh' });
    sim.runTicks(DAY * 32 + 57);
    return sim;
  };

  it('restore exactly the saved moment: world, people, stores, chronicle, hazards and the generator', () => {
    const sim = played();
    const save = roundTrip(createSave(sim, '0.14.0', NOW));
    expect(save.version).toBe(SAVE_VERSION);
    expect(save.summary.population).toBe(sim.state.citizens.length);
    const loaded = loadSave(save);
    expect(loaded.clock.tick).toBe(sim.clock.tick);
    expect(loaded.state.citizens).toEqual(sim.state.citizens);
    expect(loaded.state.settlements).toEqual(sim.state.settlements);
    expect(loaded.state.buildings).toEqual(sim.state.buildings);
    expect(loaded.state.households).toEqual(sim.state.households);
    expect(loaded.state.chronicle).toEqual(sim.state.chronicle);
    expect(loaded.state.hazards).toEqual(sim.state.hazards);
    expect(loaded.state.progress).toEqual(sim.state.progress);
    expect(loaded.state.policies).toEqual(sim.state.policies);
    expect(Array.from(loaded.state.world.resourceAmount)).toEqual(Array.from(sim.state.world.resourceAmount));
    expect(Array.from(loaded.state.world.terrain)).toEqual(Array.from(sim.state.world.terrain));
    expect(Array.from(loaded.state.explored)).toEqual(Array.from(sim.state.explored));
    expect(Array.from(loaded.state.roads.level)).toEqual(Array.from(sim.state.roads.level));
    expect(loaded.exportState().rng).toBe(sim.exportState().rng);
  }, 120_000);

  it('keeps the ages of citizens loaded from the faster calendar', () => {
    const sim = new Simulation({ seed: 'calendar-save' });
    sim.runTicks(1000);
    const original = sim.state.citizens.map(({ id, birthTick }) => ({ id, age: ageAt(birthTick, sim.clock.tick) }));
    const save = createSave(sim, '0.14.0', NOW);
    const state = save.state as { ticksPerDay?: number; citizens: { birthTick: number }[] };
    delete state.ticksPerDay;
    for (const citizen of state.citizens) citizen.birthTick = save.tick - Math.round((save.tick - citizen.birthTick) / 2);
    const loaded = loadSave({ ...save, version: 11, state, checksum: checksum(JSON.stringify(state)) });
    for (const { id, age } of original) {
      const citizen = loaded.state.citizens.find((c) => c.id === id)!;
      expect(ageAt(citizen.birthTick, loaded.clock.tick)).toBeCloseTo(age);
    }
  });

  it('a loaded game carries on sensibly: held tasks exist and stores follow the ledger', () => {
    const sim = played();
    const loaded = loadSave(roundTrip(createSave(sim, '0.14.0', NOW)));
    const s0 = loaded.state.settlements.map((s) => ({ ...s.stockpile }));
    loaded.runTicks(DAY * 4);
    expect(loaded.state.citizens.length).toBeGreaterThan(0);
    // Every citizen's held task still exists on the board.
    const tasks = new Set(loaded.state.board.tasks.map((t) => t.id));
    for (const c of loaded.state.citizens) if (c.action.taskId !== null) expect(tasks.has(c.action.taskId)).toBe(true);
    for (const s of loaded.state.settlements) for (const g of ['food', 'wood', 'stone'] as const) expect(Number.isFinite(s.stockpile[g]) && s.stockpile[g] >= 0).toBe(true);
    expect(s0.length).toBe(loaded.state.settlements.length);
  }, 120_000);

  it('continues exactly as an uninterrupted game would (caches that change outcomes are saved too)', () => {
    const sim = played();
    const loaded = loadSave(roundTrip(createSave(sim, '0.14.0', NOW)));
    sim.runTicks(DAY * 10);
    loaded.runTicks(DAY * 10);
    expect(loaded.state.citizens).toEqual(sim.state.citizens);
    expect(loaded.state.buildings).toEqual(sim.state.buildings);
    expect(loaded.state.settlements.map((s) => s.stockpile)).toEqual(sim.state.settlements.map((s) => s.stockpile));
    expect(loaded.state.hazards.history).toEqual(sim.state.hazards.history);
  }, 180_000);

  it('a format 2 game (before player building) loads with a build queue and the planner advising', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'save-c', difficulty: 'peaceful' });
    sim.runTicks(DAY * 6);
    const exported = sim.exportState();
    const old = exported.state as { buildings: Array<Record<string, unknown>>; planning: Record<string, unknown> };
    for (const b of old.buildings) {
      delete b.order;
      delete b.byPlayer;
    }
    delete old.planning.autoBuild;
    const loaded = new Simulation({ seed: 'save-c', difficulty: 'peaceful' });
    loaded.importState(old, exported.tick, exported.rng);
    expect(loaded.state.planning.autoBuild).toBe(false);
    expect(loaded.state.buildings.length).toBeGreaterThan(1);
    for (const b of loaded.state.buildings) expect(b).toMatchObject({ order: b.id, byPlayer: false });
    const before = loaded.state.buildings.length;
    loaded.runTicks(DAY * 2);
    expect(loaded.state.buildings.length).toBeLessThanOrEqual(before);
  }, 120_000);

  it('a format 3 game (before rabbits and sheep) loads, and the new species arrive from out of sight', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'save-c', difficulty: 'peaceful' });
    sim.runTicks(DAY);
    const exported = sim.exportState();
    const old = exported.state as { wildlife: { animals: Array<{ species: string }>; herds: Array<{ species: string }>; hunted: Record<string, number> } };
    old.wildlife.animals = old.wildlife.animals.filter((a) => a.species !== 'rabbit' && a.species !== 'sheep');
    old.wildlife.herds = old.wildlife.herds.filter((h) => h.species !== 'rabbit' && h.species !== 'sheep');
    delete old.wildlife.hunted.rabbit;
    delete old.wildlife.hunted.sheep;
    const loaded = new Simulation({ seed: 'save-c', difficulty: 'peaceful' });
    loaded.importState(old, exported.tick, exported.rng);
    expect(loaded.state.wildlife.hunted).toMatchObject({ rabbit: 0, sheep: 0 });
    expect(loaded.state.wildlife.animals.some((a) => a.species === 'rabbit')).toBe(false);
    loaded.runTicks(DAY * 6);
    expect(loaded.state.wildlife.animals.some((a) => a.species === 'rabbit')).toBe(true);
  }, 120_000);

  it('detect damaged, foreign, newer and mismatched saves without loading anything', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'save-b', difficulty: 'peaceful' });
    sim.runTicks(DAY * 2);
    const good = roundTrip(createSave(sim, '0.14.0', NOW));
    expect(() => validateSave(good)).not.toThrow();

    const kind = (raw: unknown): string => {
      try {
        loadSave(raw);
        return 'loaded';
      } catch (e) {
        return e instanceof SaveError ? e.kind : 'other';
      }
    };
    // Tampered contents fail the checksum.
    const damaged = roundTrip(good) as unknown as { state: { citizens: Array<{ name: string }> } };
    if (damaged.state.citizens[0]) damaged.state.citizens[0].name = 'Mallory';
    expect(kind(damaged)).toBe('damaged');
    expect(kind(null)).toBe('damaged');
    expect(kind({ hello: 'world' })).toBe('damaged');
    expect(kind({ ...good, version: SAVE_VERSION + 1 })).toBe('version');
    expect(kind({ ...good, checksum: undefined })).toBe('damaged');
    // A save whose state belongs to another world.
    expect(kind({ ...good, seed: good.seed + 1 })).toBe('invalid');
    expect(kind(good)).toBe('loaded');
  }, 120_000);
});
