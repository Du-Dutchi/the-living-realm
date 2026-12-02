import { describe, expect, it } from 'vitest';
import { SIM_SPEEDS, SimulationClock } from './SimulationClock';

const run = (clock: SimulationClock, totalMs: number, frameMs = 16) => {
  let ticks = 0;
  for (let t = 0; t < totalMs; t += frameMs) ticks += clock.advance(Math.min(frameMs, totalMs - t), () => {}).ticksRun;
  return ticks;
};

describe('SimulationClock', () => {
  it('runs 10 ticks per real second at 1x', () => {
    const clock = new SimulationClock({ ticksPerSecond: 10 });
    expect(run(clock, 1000, 50)).toBe(10);
    expect(clock.tick).toBe(10);
  });

  it.each(SIM_SPEEDS)('scales tick rate linearly at %ix', (speed) => {
    const clock = new SimulationClock({ ticksPerSecond: 10 });
    clock.setSpeed(speed);
    expect(run(clock, 1000, 50)).toBe(10 * speed);
  });

  it('runs no ticks while paused and resumes cleanly', () => {
    const clock = new SimulationClock({ ticksPerSecond: 10 });
    clock.pause();
    expect(run(clock, 1000, 50)).toBe(0);
    clock.resume();
    expect(run(clock, 500, 50)).toBe(5);
  });

  it('togglePause flips state', () => {
    const clock = new SimulationClock();
    clock.togglePause();
    expect(clock.paused).toBe(true);
    clock.togglePause();
    expect(clock.paused).toBe(false);
  });

  it('rejects unsupported speeds', () => {
    const clock = new SimulationClock();
    expect(() => clock.setSpeed(3)).toThrow();
    expect(clock.speed).toBe(1);
  });

  it('clamps huge frame deltas (e.g. returning from a background tab)', () => {
    const clock = new SimulationClock({ ticksPerSecond: 10, maxFrameDeltaMs: 250 });
    expect(clock.advance(60_000, () => {}).ticksRun).toBe(2);
  });

  it('caps ticks per advance and reports dropped time', () => {
    const clock = new SimulationClock({ ticksPerSecond: 100, maxFrameDeltaMs: 1000, maxTicksPerAdvance: 5 });
    const result = clock.advance(1000, () => {});
    expect(result.ticksRun).toBe(5);
    expect(result.droppedMs).toBeGreaterThan(0);
    expect(clock.alpha).toBeLessThan(1);
  });

  it('invokes onTick with sequential 1-based tick numbers', () => {
    const clock = new SimulationClock({ ticksPerSecond: 10 });
    const seen: number[] = [];
    clock.advance(250, (t) => seen.push(t));
    expect(seen).toEqual([1, 2]);
  });

  it('exposes interpolation alpha between ticks', () => {
    const clock = new SimulationClock({ ticksPerSecond: 10 });
    clock.advance(50, () => {});
    expect(clock.alpha).toBeCloseTo(0.5);
  });

  it('restore sets the tick and rejects invalid values', () => {
    const clock = new SimulationClock();
    clock.restore(1234);
    expect(clock.tick).toBe(1234);
    expect(() => clock.restore(-1)).toThrow();
  });
});
