import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_BUILDING_TYPES, BUILDING_DEFS, BUILDING_ROTATIONS, BuildingType } from '../../../engine/buildings';
import { CROP_STAGES, levelAddition } from '../../visual/rules';
import { buildingLookKey } from './buildingAtlas';

const root = 'public/assets/sprites/buildings/';
const catalog = JSON.parse(readFileSync(`${root}catalog.json`, 'utf8'));
const STAGES = ['frame', 'walls', 'roof', 'complete'] as const;

describe('Blender building catalog', () => {
  it('covers every buildable type, footprint, rotation, construction stage and seasonal selector', () => {
    const expected = new Set<string>();
    for (const type of ALL_BUILDING_TYPES) {
      const def = BUILDING_DEFS[type];
      expect(catalog.footprints[type]).toEqual([def.width, def.height]);
      const connected = !!def.defenceHealth && type !== BuildingType.Tower;
      for (const stage of STAGES) {
        if (connected) {
          for (let mask = 0; mask < 16; mask++) expected.add(buildingLookKey(type, 1, stage, 'green', false, 0, mask));
          continue;
        }
        for (const rotation of BUILDING_ROTATIONS) for (const age of [1, 2, 3, 4, 5]) {
          for (const crop of CROP_STAGES) {
            const extra = stage === 'complete' && levelAddition(type, age);
            expected.add(buildingLookKey(type, age, stage, crop, false, rotation, 0));
            if (type === BuildingType.Farm) expected.add(buildingLookKey(type, age, stage, crop, false, rotation, 1));
            if (extra) expected.add(buildingLookKey(type, age, stage, crop, true, rotation, 0));
          }
        }
      }
    }
    expect([...expected].filter(key => !catalog.looks[key])).toEqual([]);
  });

  it('packs body and shadow frames inside real atlas dimensions and provides a rooftop anchor', () => {
    const pages = new Map<string, { width: number; height: number }>();
    for (const page of catalog.pages) {
      const png = readFileSync(root + page.file);
      const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
      expect(header.getUint32(16)).toBe(page.width);
      expect(header.getUint32(20)).toBe(page.height);
      expect(Math.max(page.width, page.height)).toBeLessThanOrEqual(2048);
      expect(pages.has(page.id)).toBe(false);
      pages.set(page.id, page);
    }
    for (const item of Object.values(catalog.looks) as { body: string; shadow: string }[]) {
      for (const id of [item.body, item.shadow]) {
        const f = catalog.frames[id];
        const page = pages.get(f.page);
        if (!page || f.x < 0 || f.y < 0 || f.width <= 0 || f.height <= 0
          || f.x + f.width > page.width || f.y + f.height > page.height
          || f.anchor.x < 0 || f.anchor.y < 0 || f.anchor.x >= f.width || f.anchor.y >= f.height) {
          throw Error(`Invalid packed frame ${id}`);
        }
      }
    }
    for (const turn of BUILDING_ROTATIONS) {
      const key = buildingLookKey(BuildingType.Tower, 3, 'complete', 'green', false, turn, 0);
      const [brazier] = catalog.looks[key].lights.braziers;
      expect(Number.isFinite(brazier.x)).toBe(true);
      expect(brazier.y).toBeLessThan(0);
    }
  });
});
