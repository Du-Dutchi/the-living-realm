import { describe, expect, it } from 'vitest';
import { generateWorld } from '../world/WorldGenerator';
import { createRng, normaliseSeed } from './rng';
import { Simulation } from './Simulation';

describe('rng', () => {
  it('is deterministic per seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const seqA = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(seqA);
    expect(Array.from({ length: 5 }, () => c.next())).not.toEqual(seqA);
  });

  it('normalises text and numeric seeds', () => {
    expect(normaliseSeed('12345')).toBe(12345);
    expect(normaliseSeed('riverlands')).toBe(normaliseSeed('riverlands'));
    expect(normaliseSeed('riverlands')).not.toBe(normaliseSeed('highlands'));
  });
});

describe('world generation', () => {
  it('produces identical worlds for identical seeds', () => {
    const a = generateWorld({ seed: 7, width: 64, height: 64 });
    const b = generateWorld({ seed: 7, width: 64, height: 64 });
    expect(a.terrain).toEqual(b.terrain);
  });

  it('produces different worlds for different seeds', () => {
    const a = generateWorld({ seed: 7, width: 64, height: 64 });
    const b = generateWorld({ seed: 8, width: 64, height: 64 });
    expect(a.terrain).not.toEqual(b.terrain);
  });
});

describe('Simulation', () => {
  it('replays identically from the same seed', () => {
    const a = new Simulation({ autoBuild: true, seed: 'test-realm' });
    const b = new Simulation({ autoBuild: true, seed: 'test-realm' });
    for (let i = 0; i < 200; i++) {
      a.advance(16);
      b.advance(16);
    }
    expect(a.clock.tick).toBeGreaterThan(0);
    expect(a.state.citizens).toEqual(b.state.citizens);
    expect(a.getSnapshot().settlementName).toBe(b.getSnapshot().settlementName);
  });

  it('places a communal hall at the chosen start site', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'hall-test' });
    const { buildings, occupancy, startSite, settlements, citizens, world } = sim.state;
    expect(buildings).toHaveLength(1);
    const hall = buildings[0];
    expect(hall?.type).toBe('communal_hall');
    expect(hall?.x).toBe(startSite.location.x - 1);
    expect(hall?.y).toBe(startSite.location.y - 1);
    expect(settlements[0]?.center).toEqual(startSite.location);
    expect(occupancy.filter((id) => id === hall?.id).length).toBe(9);
    // Nobody starts inside the hall.
    for (const c of citizens) expect(occupancy[Math.floor(c.y) * world.width + Math.floor(c.x)]).toBe(0);
  });

  it('emits control events on pause and speed change', () => {
    const sim = new Simulation({ autoBuild: true, seed: 1 });
    const events: Array<{ paused: boolean; speed: number }> = [];
    sim.events.on('control', (e) => events.push(e));
    sim.pause();
    sim.setSpeed(5);
    expect(events).toEqual([
      { paused: true, speed: 1 },
      { paused: true, speed: 5 },
    ]);
  });
});
