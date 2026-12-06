import { expect, it } from 'vitest';
import { redOneVariant } from './corruption';
import { RED_FIRST_STRIKE_FRAME, RED_FRAMES, RED_IDLE_FRAME, RED_ONE_ART, RED_ONE_VARIANTS, RED_WALK_FRAMES, redOneFacing, redOneFrame } from './redOne';

it('points the humanoid along all eight projected movement directions', () => {
  const steps = [[0, 1], [2, 1], [1, 0], [2, -1], [0, -1], [-2, -1], [-1, 0], [-2, 1]] as const;
  expect(steps.map(([x, y]) => redOneFacing(x, y))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
});

it('cycles walking by distance and shows the strike on the damage tick', () => {
  const gait = Array.from({ length: RED_WALK_FRAMES }, (_, i) => redOneFrame((i + 0.2) * 0.78 / RED_WALK_FRAMES, true, 0, Infinity, true));
  expect(gait).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(redOneFrame(0.79, true, 50, Infinity, true)).toBe(0);
  expect(redOneFrame(0, false, 0, 0, true)).toBe(RED_FIRST_STRIKE_FRAME);
  expect(redOneFrame(0, true, 15, 3.9, true)).toBe(RED_FRAMES - 1);
  expect(redOneFrame(0, false, 0, 4, true)).toBe(RED_IDLE_FRAME);
  expect(redOneFrame(0, false, 3, Infinity, true)).toBe(RED_IDLE_FRAME + 1);
  expect(redOneFrame(0, true, 3, Infinity, false)).toBe(RED_IDLE_FRAME);
  expect(redOneFrame(0, false, 3, 2.5, false)).toBe(RED_FIRST_STRIKE_FRAME);
});

it('chooses all three silhouettes consistently from saved IDs', () => {
  const ids = Array.from({ length: 100 }, (_, index) => index + 17);
  const variants = ids.map(redOneVariant);
  expect(new Set(variants)).toEqual(new Set(RED_ONE_VARIANTS));
  expect(ids.reverse().map(redOneVariant).reverse()).toEqual(variants);
  expect(RED_ONE_ART.raker.height).toBeLessThan(RED_ONE_ART.spineback.height);
  expect(RED_ONE_ART.brute.height).toBeGreaterThan(RED_ONE_ART.spineback.height);
  expect(RED_ONE_ART.brute.width).toBeGreaterThan(RED_ONE_ART.spineback.width);
});
