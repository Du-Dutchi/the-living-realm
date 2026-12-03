import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, BuildingType } from '../../engine';
import { BUILDING_ASSETS, STAGES, SUN_SHADOW_PER_PX, buildingAsset, convexHull, stageFor, variantFor } from './registry';

describe('building asset registry', () => {
  it('has an entry for every building the simulation can build, on its exact footprint', () => {
    for (const type of Object.values(BuildingType)) {
      const a = buildingAsset(type);
      expect(a.footprint).toEqual({ w: BUILDING_DEFS[type].width, h: BUILDING_DEFS[type].height });
      expect(a.status).not.toBe('missing');
      expect(a.stages).toEqual(STAGES);
      expect(a.tiers).toEqual([0, 1, 2]);
      expect(a.rise).toBeGreaterThan(0);
      expect(a.shadow).not.toBeNull();
      expect(a.licence).toMatch(/Original/);
    }
  });

  it('marks the structures it has no art for', () => {
    const missing = BUILDING_ASSETS.filter((a) => a.status !== 'procedural').map((a) => `${a.building}:${a.status}`);
    expect(missing).toEqual(['tower:missing', 'bridge:placeholder']);
  });

  it('gives each building a stable variant and three distinct cottages', () => {
    const seen = new Set<number>();
    for (let id = 1; id < 60; id++) {
      const v = variantFor(BuildingType.House, id);
      expect(v).toBe(variantFor(BuildingType.House, id));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(3);
      seen.add(v);
      expect(variantFor(BuildingType.CommunalHall, id)).toBe(0);
    }
    expect(seen.size).toBe(3);
  });

  it('shows construction as frame, walls, roof, then complete', () => {
    expect([0, 0.2, 0.35, 0.6, 0.7, 0.99, 1].map(stageFor)).toEqual(['frame', 'frame', 'walls', 'walls', 'roof', 'roof', 'complete']);
  });

  it('casts shadows from the convex hull of each volume', () => {
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ]);
    expect(hull).toHaveLength(4);
  });

  it('casts shadows along the same sun as the Blender pipeline', () => {
    // realm_pipeline.py: SUN_TRAVEL = Blender (1, 0.5, -1.118); tile y runs along -Y; 1 unit of height = 78.38 px.
    const unit = 78.38;
    expect(SUN_SHADOW_PER_PX.x * unit * 1.118).toBeCloseTo(1, 6);
    expect(SUN_SHADOW_PER_PX.y * unit * 1.118).toBeCloseTo(-0.5, 6);
    // On screen the shadow falls to the right (light from the upper left).
    const sx = (SUN_SHADOW_PER_PX.x - SUN_SHADOW_PER_PX.y) * 64;
    const sy = (SUN_SHADOW_PER_PX.x + SUN_SHADOW_PER_PX.y) * 32;
    expect(sx).toBeGreaterThan(0);
    expect(Math.abs(sy)).toBeLessThan(sx);
  });
});
