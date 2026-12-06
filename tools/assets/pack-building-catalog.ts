/** Validate and pack the complete catalog. Each visual state streams independently at runtime. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { packAtlasGroup, projectedShadow, readFrame, type AtlasPage, type PackedFrame, type SourceFrame } from './atlasPacking.ts';

interface Capture {
  id: string;
  type: string;
  family: string;
  stage: string;
  look: string;
  rotation: number;
  file: string;
  anchor: { x: number; y: number };
  scale: number;
  shadowOutline: [number, number][];
  lights: Record<string, unknown>;
}

interface Captures {
  generator: string;
  type: string;
  footprint: [number, number];
  frames: Capture[];
}

const [root, out] = process.argv.slice(2);
if (!root || !out) throw Error('Pass a building render folder and an atlas output folder');
mkdirSync(out, { recursive: true });
const pages: AtlasPage[] = [];
const frames: Record<string, PackedFrame> = Object.create(null);
const looks: Record<string, { body: string; shadow: string; lights: Capture['lights'] }> = Object.create(null);
const footprints: Record<string, Captures['footprint']> = Object.create(null);
const generators = new Set<string>();
for (const job of readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
  const dir = join(root, job.name);
  const captures = JSON.parse(readFileSync(join(dir, 'frames.json'), 'utf8')) as Captures;
  if (!captures.frames.length) throw Error(`Empty building job ${job.name}`);
  footprints[captures.type] = captures.footprint;
  generators.add(captures.generator);
  const groups = new Map<string, SourceFrame[]>();
  for (const c of captures.frames) {
    if (c.type !== captures.type || !c.file.endsWith('.png')) throw Error(`Invalid catalog capture ${c.id}`);
    const key = `${c.type}:${c.family}:${c.stage}:${c.look}:${c.rotation}`;
    if (looks[key]) throw Error(`Duplicate catalog look ${key}`);
    const connected = c.type === 'fence' || c.type === 'gate' || c.type === 'wall';
    const usageGroup = connected ? `connections-${Math.floor(Number(c.look) / 4)}` : `${c.look}-r${c.rotation}`;
    const prefix = `${job.name}-${c.family}-${c.stage}-${usageGroup}`;
    const group = groups.get(prefix) ?? [];
    const shadow = `${c.id}-shadow`;
    group.push(readFrame(c.id, join(dir, c.file), c.anchor, c.scale), projectedShadow(shadow, c.shadowOutline, c.anchor, c.scale));
    looks[key] = { body: c.id, shadow, lights: c.lights };
    groups.set(prefix, group);
  }
  for (const [prefix, records] of groups) {
    const packed = packAtlasGroup(records, out, prefix);
    Object.assign(frames, packed.frames);
    pages.push(...packed.pages);
  }
}
writeFileSync(join(out, 'catalog.json'), JSON.stringify({
  version: 3, generator: [...generators].join(', '), provenance: 'Original art by The Living Realm project',
  footprints, pages, frames, looks,
}) + '\n');
const mib = pages.reduce((n, page) => n + page.width * page.height * 4, 0) / 2 ** 20;
console.log(`${Object.keys(footprints).length} building types, ${Object.keys(looks).length} looks, ${pages.length} pages, ${mib.toFixed(1)} MiB total decoded`);
