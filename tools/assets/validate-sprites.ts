/**
 * Validates a sprite manifest and its PNGs (graphics Phase 05).
 *
 *   node tools/assets/validate-sprites.ts public/assets/sprites/manifest.json
 *
 * Checks the schema, sizes, alpha, anchors, borders (clipped renders),
 * dark fringes (premultiplied alpha), shadow passes and provenance.
 * Exits 1 on any problem. Runs on Node ≥ 23 (built-in TypeScript stripping).
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { validateManifest } from '../../src/game/art/sprites/manifest.ts';
import { decodePng } from '../../src/game/art/sprites/png.ts';

const path = process.argv[2] ?? 'public/assets/sprites/manifest.json';
const manifest = JSON.parse(readFileSync(path, 'utf8'));
const dir = dirname(path);
const issues = validateManifest(manifest, (file) => {
  const p = join(dir, file);
  return existsSync(p) ? decodePng(new Uint8Array(readFileSync(p)), (d) => new Uint8Array(inflateSync(d))) : null;
});
const count = Array.isArray(manifest.sprites) ? manifest.sprites.length : 0;
if (issues.length === 0) {
  console.log(`✓ ${path}: ${count} sprite(s) valid`);
} else {
  for (const i of issues) console.error(`✗ ${i.sprite}: ${i.problem}`);
  console.error(`${issues.length} problem(s) in ${path}`);
  process.exit(1);
}
