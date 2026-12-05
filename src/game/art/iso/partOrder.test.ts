import { expect, it } from 'vitest';
import { BUILDING_ROTATIONS, turnFootprintPoint } from '../../../engine/buildings';
import { backToFront } from './partOrder';

it('places the cottage wing and woodpile behind the roof when they turn away from the camera', () => {
  const main = { x0: 0.35, y0: 0.3, x1: 1.45, y1: 1.65 };
  const wing = { x0: 1.45, y0: 0.75, x1: 1.8, y1: 1.5 };
  const logs = { x0: 0.41, y0: 1.76, x1: 1.04, y1: 1.94 };

  for (const rotation of BUILDING_ROTATIONS) {
    const order = backToFront([main, wing, logs], ({ x0, y0, x1, y1 }) => {
      const a = turnFootprintPoint(x0, y0, 2, 2, rotation);
      const b = turnFootprintPoint(x1, y1, 2, 2, rotation);
      return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
    });

    expect(order.indexOf(main) < order.indexOf(wing)).toBe(rotation < 2);
    expect(order.indexOf(main) < order.indexOf(logs)).toBe(rotation === 0 || rotation === 3);
  }
});
