import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, BuildingType } from '../../../engine';
import { spriteManifestUrl } from './loader';
import { MANIFEST_VERSION, spriteKey, validateManifest, type ImageFacts, type SpriteEntry } from './manifest';
import { decodePng } from './png';

const FIXTURE = join(process.cwd(), 'public/assets/sprites/fixture');
const inflate = (d: Uint8Array) => new Uint8Array(inflateSync(d));
const footprints = Object.fromEntries(Object.values(BuildingType).map((t) => [t, { w: BUILDING_DEFS[t].width, h: BUILDING_DEFS[t].height }]));

function readFacts(dir: string) {
  return (file: string): ImageFacts | null => {
    const p = join(dir, file);
    return existsSync(p) ? decodePng(new Uint8Array(readFileSync(p)), inflate) : null;
  };
}

/** An RGBA image of w×h with a filled rectangle; `colour` is [r, g, b, a]. */
function image(w: number, h: number, colour: [number, number, number, number], inset = 2): ImageFacts {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = inset; y < h - inset; y++) for (let x = inset; x < w - inset; x++) rgba.set(colour, (y * w + x) * 4);
  return { width: w, height: h, hasAlpha: true, rgba };
}

function entry(over: Partial<SpriteEntry> = {}): SpriteEntry {
  return {
    id: 'building.house',
    building: 'house',
    variant: 0,
    tier: 0,
    stage: 'complete',
    look: 'green',
    file: 'a.png',
    width: 20,
    height: 20,
    anchor: { x: 10, y: 4 },
    scale: 0.5,
    footprint: { w: 2, h: 2 },
    shadow: { file: 'a.shadow.png', width: 20, height: 20, anchor: { x: 10, y: 4 }, alpha: 0.32 },
    provenance: { source: 'test', author: 'test', licence: 'CC0-1.0', tool: 'test', created: '2026-12-04' },
    ...over,
  };
}

const goodFacts = (file: string): ImageFacts | null => (file.endsWith('.shadow.png') ? image(20, 20, [0, 0, 0, 120]) : image(20, 20, [180, 150, 110, 255]));
const problems = (m: unknown, facts = goodFacts) => validateManifest(m, facts, footprints).map((i) => i.problem);

describe('sprite manifest', () => {
  it('keys sprites by building, variant, tier, stage and look', () => {
    expect(spriteKey('house', 1, 2, 'roof', 'snow')).toBe('house|1|2|roof|snow');
  });

  it('accepts the pipeline fixture against the simulation footprints', () => {
    const manifest = JSON.parse(readFileSync(join(FIXTURE, 'manifest.json'), 'utf8'));
    expect(manifest.version).toBe(MANIFEST_VERSION);
    expect(manifest.sprites).toHaveLength(4);
    expect(validateManifest(manifest, readFacts(FIXTURE), footprints)).toEqual([]);
    // The fixture must say what it is, so it is never mistaken for rendered art.
    for (const s of manifest.sprites) expect(s.provenance.source).toMatch(/NOT a Blender render/);
  });

  it('accepts a well-formed synthetic manifest', () => {
    expect(problems({ version: 1, sprites: [entry()] })).toEqual([]);
  });

  it('rejects structural problems', () => {
    expect(problems(null)[0]).toMatch(/not a JSON object/);
    expect(problems({ version: 2, sprites: [] })[0]).toMatch(/version/);
    expect(problems({ version: 1 })[0]).toMatch(/no sprites array/);
    expect(problems({ version: 1, sprites: [entry(), entry()] })).toContain('duplicate entry');
    expect(problems({ version: 1, sprites: [entry({ stage: 'ruin' as SpriteEntry['stage'] })] }).join()).toMatch(/unknown stage/);
    expect(problems({ version: 1, sprites: [entry({ tier: 3 })] }).join()).toMatch(/tier 0–2/);
    expect(problems({ version: 1, sprites: [entry({ scale: 2 })] }).join()).toMatch(/scale/);
  });

  it('rejects footprints and buildings the simulation does not have', () => {
    expect(problems({ version: 1, sprites: [entry({ footprint: { w: 3, h: 2 } })] }).join()).toMatch(/differs from the simulation/);
    expect(problems({ version: 1, sprites: [entry({ building: 'castle' })] }).join()).toMatch(/no building "castle"/);
  });

  it('requires complete provenance with a known licence', () => {
    const p = entry().provenance;
    expect(problems({ version: 1, sprites: [entry({ provenance: { ...p, licence: 'unknown' } })] }).join()).toMatch(/provenance/);
    expect(problems({ version: 1, sprites: [entry({ provenance: { ...p, author: '' } })] }).join()).toMatch(/provenance/);
  });

  it('checks the images: presence, size, alpha, anchor, clipping, fringes and shadows', () => {
    const v = (facts: (f: string) => ImageFacts | null, over: Partial<SpriteEntry> = {}) => problems({ version: 1, sprites: [entry(over)] }, facts).join(' | ');
    expect(v(() => null)).toMatch(/missing or unreadable/);
    expect(v((f) => (f === 'a.png' ? image(24, 20, [180, 150, 110, 255]) : goodFacts(f)))).toMatch(/does not match/);
    expect(v((f) => (f === 'a.png' ? { width: 20, height: 20, hasAlpha: false } : goodFacts(f)))).toMatch(/no alpha/);
    expect(v(goodFacts, { anchor: { x: 30, y: 4 } })).toMatch(/anchor/);
    expect(v((f) => (f === 'a.png' ? image(20, 20, [180, 150, 110, 255], 0) : goodFacts(f)))).toMatch(/touch the image border/);
    expect(v((f) => (f === 'a.png' ? image(20, 20, [0, 0, 0, 0]) : goodFacts(f)))).toMatch(/no opaque pixels/);
    expect(v((f) => (f === 'a.png' ? image(20, 20, [4, 4, 4, 128]) : goodFacts(f)))).toMatch(/straight \(unpremultiplied\) alpha/);
    expect(v((f) => (f === 'a.shadow.png' ? image(20, 20, [200, 200, 200, 120]) : goodFacts(f)))).toMatch(/dark only/);
  });
});

describe('PNG decoder', () => {
  it('decodes the fixture images with their alpha', () => {
    const facts = readFacts(FIXTURE)('house_v0_t0_complete_green.png');
    expect(facts?.hasAlpha).toBe(true);
    expect(facts?.rgba?.length).toBe((facts?.width ?? 0) * (facts?.height ?? 0) * 4);
  });

  it('decodes every row filter to the same pixels', () => {
    // A 3×2 RGBA image, encoded with each filter type in turn.
    const px = [
      [10, 20, 30, 255, 40, 50, 60, 128, 70, 80, 90, 0],
      [15, 25, 35, 255, 200, 210, 220, 255, 5, 6, 7, 64],
    ];
    const enc = (filter: number) => {
      const rows: number[] = [];
      for (let y = 0; y < 2; y++) {
        rows.push(filter);
        const row = px[y] as number[];
        const up = y > 0 ? (px[y - 1] as number[]) : [];
        for (let x = 0; x < 12; x++) {
          const a = x >= 4 ? (row[x - 4] as number) : 0;
          const b = up[x] ?? 0;
          const c = x >= 4 ? (up[x - 4] ?? 0) : 0;
          const pa = Math.abs(b - c);
          const pb = Math.abs(a - c);
          const pc = Math.abs(a + b - 2 * c);
          const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter] as number;
          rows.push(((row[x] as number) - pred) & 255);
        }
      }
      const chunk = (type: string, data: Uint8Array) => {
        const out = new Uint8Array(12 + data.length);
        new DataView(out.buffer).setUint32(0, data.length);
        for (let k = 0; k < 4; k++) out[4 + k] = type.charCodeAt(k);
        out.set(data, 8);
        return out; // CRC is not checked by the decoder
      };
      const ihdr = new Uint8Array(13);
      new DataView(ihdr.buffer).setUint32(0, 3);
      new DataView(ihdr.buffer).setUint32(4, 2);
      ihdr[8] = 8;
      ihdr[9] = 6;
      const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(deflateSync(new Uint8Array(rows)))), chunk('IEND', new Uint8Array(0))];
      const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let o = 0;
      for (const p of parts) {
        all.set(p, o);
        o += p.length;
      }
      return all;
    };
    for (let f = 0; f <= 4; f++) expect(Array.from(decodePng(enc(f), inflate)?.rgba ?? [])).toEqual([...(px[0] as number[]), ...(px[1] as number[])]);
  });

  it('rejects non-PNG data', () => {
    expect(decodePng(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), inflate)).toBeNull();
  });
});

describe('sprite manifest location', () => {
  it('defaults to the shipped manifest, picks a named set, and can be turned off', () => {
    expect(spriteManifestUrl('', '/')).toBe('/assets/sprites/manifest.json');
    expect(spriteManifestUrl('?renderer=iso&sprites=fixture', '/realm/')).toBe('/realm/assets/sprites/fixture/manifest.json');
    expect(spriteManifestUrl('?sprites=off', '/')).toBeNull();
    // Path tricks fall back to the default manifest.
    expect(spriteManifestUrl('?sprites=../../etc', '/')).toBe('/assets/sprites/manifest.json');
  });
});
