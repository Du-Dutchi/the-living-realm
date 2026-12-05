import type { TilePoint } from '../../engine';

const MAX_STROKE = 240;

/** Fill gaps left by fast pointer movement with tile steps. */
export function extendStroke(stroke: readonly TilePoint[], to: TilePoint, diagonal: boolean): TilePoint[] {
  const out = [...stroke];
  const start = out.at(-1);
  if (!start) return [to];
  const seen = new Set(out.map(({ x, y }) => `${x},${y}`));
  let { x, y } = start;
  const dx = Math.abs(to.x - x);
  const dy = Math.abs(to.y - y);
  const stepX = Math.sign(to.x - x);
  const stepY = Math.sign(to.y - y);
  let error = dx - dy;

  while ((x !== to.x || y !== to.y) && out.length < MAX_STROKE) {
    if (diagonal) {
      // Bresenham steps can cross a corner, keeping the stroke on the cursor's line.
      const twice = 2 * error;
      if (twice > -dy) { x += stepX; error -= dy; }
      if (twice < dx) { y += stepY; error += dx; }
    } else if (Math.abs(to.x - x) >= Math.abs(to.y - y)) {
      x += stepX;
    } else {
      y += stepY;
    }
    const tile = `${x},${y}`;
    if (seen.has(tile)) continue;
    seen.add(tile);
    out.push({ x, y });
  }
  return out;
}
