export interface ModelBounds {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Order pieces after orienting them, so a wall hides fittings on its far side. */
export function backToFront<T>(parts: readonly T[], boundsOf: (part: T) => ModelBounds): T[] {
  const depth = (b: ModelBounds) => b.x0 + b.x1 + b.y0 + b.y1;
  const separated = (a: ModelBounds, b: ModelBounds) => a.x1 <= b.x0 || a.y1 <= b.y0;
  const behind = (a: ModelBounds, b: ModelBounds) => separated(a, b) && !separated(b, a);
  const pending = parts.map(part => ({ part, bounds: boundsOf(part) }))
    .sort((a, b) => depth(a.bounds) - depth(b.bounds));
  const ordered: T[] = [];
  while (pending.length > 0) {
    const next = pending.findIndex(candidate => !pending.some(other => other !== candidate && behind(other.bounds, candidate.bounds)));
    // Intersecting pieces can make a cycle. Resolve it by their ground-centre depth.
    const [entry] = pending.splice(Math.max(0, next), 1);
    ordered.push(entry!.part);
  }
  return ordered;
}
