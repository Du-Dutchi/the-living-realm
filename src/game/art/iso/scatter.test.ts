import { describe, expect, it } from 'vitest';
import { PATH_CLEARANCE, PROP_VARIANTS, TREES_PER_TILE, isPropless, propsFor, type TileFacts } from './scatter';

const FOREST = 5;
const DENSE = 6;
const GRASS = 3;
const HILLS = 7;
const TIMBER = 1;
const STONE = 2;
const FOOD = 4;

const tile = (over: Partial<TileFacts>): TileFacts => ({ terrain: GRASS, resource: 0, remaining: 1, cleared: false, nearWater: false, path: false, ...over });
const trees = (props: ReturnType<typeof propsFor>) => props.filter((p) => p.kind === 'broadleaf' || p.kind === 'conifer');
const stumps = (props: ReturnType<typeof propsFor>) => props.filter((p) => p.kind === 'stump');

describe('prop scatter', () => {
  it('is deterministic per tile hash', () => {
    const facts = tile({ terrain: FOREST, resource: TIMBER });
    expect(propsFor(facts, 1234)).toEqual(propsFor(facts, 1234));
    expect(propsFor(facts, 1234)).not.toEqual(propsFor(facts, 4321));
  });

  it('fills a forest tile with trees, more in dense forest', () => {
    for (let h = 0; h < 50; h++) {
      expect(trees(propsFor(tile({ terrain: FOREST, resource: TIMBER }), h))).toHaveLength(TREES_PER_TILE.forest);
      expect(trees(propsFor(tile({ terrain: DENSE, resource: TIMBER }), h))).toHaveLength(TREES_PER_TILE.dense);
    }
  });

  it('turns felled trees into stumps in place, never moving the ones left standing', () => {
    for (let h = 0; h < 50; h++) {
      const full = propsFor(tile({ terrain: DENSE, resource: TIMBER, remaining: 1 }), h);
      const half = propsFor(tile({ terrain: DENSE, resource: TIMBER, remaining: 0.5 }), h);
      expect(trees(half)).toHaveLength(TREES_PER_TILE.dense / 2);
      expect(stumps(half)).toHaveLength(TREES_PER_TILE.dense / 2);
      const spots = new Set(full.filter((p) => p.kind !== 'bush').map((p) => `${p.u},${p.v}`));
      for (const p of [...trees(half), ...stumps(half)]) expect(spots.has(`${p.u},${p.v}`)).toBe(true);
    }
  });

  it('keeps at least one tree while any timber remains, and only stumps once cleared', () => {
    expect(trees(propsFor(tile({ terrain: FOREST, resource: TIMBER, remaining: 0.01 }), 7)).length).toBeGreaterThanOrEqual(1);
    const cleared = propsFor(tile({ terrain: GRASS, cleared: true }), 7);
    expect(trees(cleared)).toHaveLength(0);
    expect(stumps(cleared)).toHaveLength(TREES_PER_TILE.forest);
  });

  it('strips berry bushes bare when picked clean', () => {
    const ripe = propsFor(tile({ resource: FOOD, remaining: 0.8 }), 3);
    const picked = propsFor(tile({ resource: FOOD, remaining: 0 }), 3);
    expect(ripe.every((p) => p.kind === 'berrybush')).toBe(true);
    expect(picked.every((p) => p.kind === 'bush')).toBe(true);
    expect(picked).toHaveLength(ripe.length);
  });

  it('shrinks a quarried deposit to rubble', () => {
    const boulders = (r: number) => propsFor(tile({ terrain: HILLS, resource: STONE, remaining: r }), 9).filter((p) => p.kind === 'boulder');
    expect(boulders(1)).toHaveLength(3);
    expect(boulders(0.3)).toHaveLength(1);
    expect(propsFor(tile({ terrain: HILLS, resource: STONE, remaining: 0.3 }), 9).some((p) => p.kind === 'stone')).toBe(true);
  });

  it('keeps the middle of a road or footpath clear', () => {
    for (let h = 0; h < 200; h++) {
      for (const p of propsFor(tile({ terrain: FOREST, resource: TIMBER, path: true }), h)) {
        expect(Math.abs(p.u - 0.5) + Math.abs(p.v - 0.5)).toBeGreaterThan(PATH_CLEARANCE);
      }
    }
  });

  it('puts nothing on water or rock faces and stays inside the tile, back to front', () => {
    for (const t of [0, 1, 8, 9, 10]) expect(isPropless(t)).toBe(true);
    for (let h = 0; h < 100; h++) {
      const props = propsFor(tile({ terrain: h % 2 ? DENSE : GRASS, resource: h % 2 ? TIMBER : 0, nearWater: true }), h);
      for (const p of props) {
        expect(p.u).toBeGreaterThanOrEqual(0);
        expect(p.u).toBeLessThanOrEqual(1);
        expect(p.v).toBeGreaterThanOrEqual(0);
        expect(p.v).toBeLessThanOrEqual(1);
        expect(p.variant).toBeLessThan(PROP_VARIANTS[p.kind]);
      }
      for (let k = 1; k < props.length; k++) expect((props[k] as { u: number; v: number }).u + (props[k] as { v: number }).v).toBeGreaterThanOrEqual((props[k - 1] as { u: number }).u + (props[k - 1] as { v: number }).v);
    }
  });
});
