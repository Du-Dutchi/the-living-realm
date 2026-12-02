import { describe, expect, it } from 'vitest';
import { generateWorld, findStartLocation } from '../world/WorldGenerator';
import { isWalkable } from '../world/WorldMap';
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

  it('always finds a walkable start location across many seeds', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const world = generateWorld({ seed });
      const start = findStartLocation(world);
      expect(isWalkable(world, start.x, start.y)).toBe(true);
    }
  });
});

describe('Simulation', () => {
  it('replays identically from the same seed', () => {
    const a = new Simulation({ seed: 'test-realm' });
    const b = new Simulation({ seed: 'test-realm' });
    for (let i = 0; i < 200; i++) {
      a.advance(16);
      b.advance(16);
    }
    expect(a.clock.tick).toBeGreaterThan(0);
    expect(a.state.citizens).toEqual(b.state.citizens);
    expect(a.getSnapshot().settlementName).toBe(b.getSnapshot().settlementName);
  });

  it('emits control events on pause and speed change', () => {
    const sim = new Simulation({ seed: 1 });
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
