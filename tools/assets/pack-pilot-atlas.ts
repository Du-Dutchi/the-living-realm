/** Deterministic PNG packer for the Blender pilot. Node's built-in zlib handles PNG compression. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { packAtlasGroup, projectedShadow, readFrame, type AtlasPage, type PackedFrame, type Point, type SourceFrame } from './atlasPacking.ts';

interface Capture {
  id: string;
  kind: 'house' | 'woodcutter';
  file: string;
  anchor: Point;
  scale: number;
  family?: string;
  stage?: string;
  rotation?: number;
  shadow?: string;
  shadowOutline?: [number, number][];
  lights?: { windows: Point[]; chimneys: Point[] };
  pose?: string;
  direction?: number;
  index?: number;
}

function contactShadow(): SourceFrame {
  const width = 42;
  const height = 20;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const radius = Math.hypot((x - 20) / 18, (y - 10) / 8.5);
    rgba[(y * width + x) * 4 + 3] = Math.round(141 * Math.max(0, 1 - radius ** 2) ** 2);
  }
  return { id: 'woodcutter-contact', width, height, rgba, anchor: { x: 13, y: 10 }, scale: 0.5 };
}

const [houseDir, personDir, out] = process.argv.slice(2);
if (!houseDir || !personDir || !out) throw Error('Pass the house export folder, the woodcutter export folder, and an atlas output folder');
mkdirSync(out, { recursive: true });
const frames: Record<string, PackedFrame> = Object.create(null);
const pages: AtlasPage[] = [];
const houses: Record<string, { body: string; shadow: string; lights?: Capture['lights'] }> = Object.create(null);
const clips: Record<string, string[]> = Object.create(null);
const sourceGroups: SourceFrame[][] = [[], []];
const versions = new Set<string>();
for (const folder of [houseDir, personDir]) {
  const source = JSON.parse(readFileSync(join(folder, 'frames.json'), 'utf8')) as { generator: string; frames: Capture[] };
  versions.add(source.generator);
  for (const c of source.frames) {
    const group = sourceGroups[c.kind === 'house' ? 0 : 1]!;
    group.push(readFrame(c.id, join(folder, c.file), c.anchor, c.scale));
    if (c.kind === 'house') {
      const shadow = `${c.id}-shadow`;
      if (c.shadowOutline) group.push(projectedShadow(shadow, c.shadowOutline, c.anchor, c.scale));
      else if (c.shadow) group.push(readFrame(shadow, join(folder, c.shadow), c.anchor, c.scale, true));
      else throw Error(`Missing shadow for ${c.id}`);
      houses[`${c.family}:${c.stage}:${c.rotation}`] = { body: c.id, shadow, lights: c.lights };
    } else {
      const list = clips[`${c.pose}:${c.direction}`] ??= [];
      if (list.length !== c.index) throw Error(`Unexpected frame order for ${c.id}`);
      list.push(c.id);
    }
  }
}
sourceGroups[1]!.push(contactShadow());
if (Object.keys(houses).length !== 64 || Object.keys(clips).length !== 32) throw Error('Incomplete building rotation or citizen direction coverage');

for (const [i, group] of sourceGroups.entries()) {
  const packed = packAtlasGroup(group, out, i === 0 ? 'houses' : 'citizens', pages.length);
  Object.assign(frames, packed.frames);
  pages.push(...packed.pages);
}

writeFileSync(join(out, 'pilot.json'), JSON.stringify({ version: 2, id: 'blender-pilot', generator: [...versions].join(', '),
  provenance: { author: 'The Living Realm project', licence: 'Project-owned original', source: 'tools/blender/render_pilot.py' },
  pages, frames, houses, clips, citizenShadow: 'woodcutter-contact' }, null, 2) + '\n');
const mib = pages.reduce((n, page) => n + page.width * page.height * 4, 0) / 2 ** 20;
console.log(`${Object.keys(frames).length} atlas frames in ${pages.length} pages, ${mib.toFixed(1)} MiB decoded RGBA`);
