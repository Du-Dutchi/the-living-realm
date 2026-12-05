/**
 * Pre-rendered sprite manifest (graphics Phase 05): the contract between
 * the Blender pipeline (tools/blender) and the game. Each entry is one
 * sprite of one building look: which building, variant, age tier,
 * construction stage and look (crop / snow), its image and separate
 * shadow, where the footprint's north corner (the anchor) lies, the scale
 * to draw it at, and where it came from.
 *
 * Pure and dependency-free: used by the game's loader, the validator CLI
 * (`node tools/assets/validate-sprites.ts`, Node's type stripping) and the
 * tests. Keep imports out of this file.
 */

export const MANIFEST_VERSION = 1;

export interface SpriteImage {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  /** The footprint's north corner (tile x0, y0 at ground level), in image pixels. */
  readonly anchor: { readonly x: number; readonly y: number };
}

export interface SpriteEntry extends SpriteImage {
  /** Registry id, e.g. "building.house". */
  readonly id: string;
  /** Simulation building type, e.g. "house". */
  readonly building: string;
  readonly variant: number;
  readonly tier: number;
  /** Clockwise quarter turns from the default view. Omit for unrotated art. */
  readonly rotation?: 0 | 1 | 2 | 3;
  readonly stage: 'frame' | 'walls' | 'roof' | 'complete';
  /** 'green' for the ordinary look; farms use crop stages; 'snow' is winter. */
  readonly look: string;
  /** Draw scale: rendered pixels → world pixels (renders are made at 1 / scale). */
  readonly scale: number;
  readonly footprint: { readonly w: number; readonly h: number };
  readonly shadow: (SpriteImage & { readonly alpha: number }) | null;
  readonly provenance: {
    readonly source: string;
    readonly author: string;
    readonly licence: string;
    readonly tool: string;
    readonly created: string;
  };
}

export interface SpriteManifest {
  readonly version: number;
  readonly generator?: string;
  readonly sprites: readonly SpriteEntry[];
}

/** Decoded image facts the validator needs (from a PNG decoder). */
export interface ImageFacts {
  readonly width: number;
  readonly height: number;
  readonly hasAlpha: boolean;
  /** RGBA bytes, row-major; optional (header-only checks without it). */
  readonly rgba?: Uint8Array;
}

export interface ValidationIssue {
  readonly sprite: string;
  readonly problem: string;
}

/** The key the game looks sprites up by. */
export function spriteKey(building: string, variant: number, tier: number, stage: string, look: string, rotation = 0): string {
  return `${building}|${variant}|${tier}|${stage}|${look}${rotation ? `|r${rotation}` : ''}`;
}

const STAGES = ['frame', 'walls', 'roof', 'complete'];

function checkImage(name: string, img: SpriteImage, facts: ImageFacts | null, issues: ValidationIssue[], shadow: boolean): void {
  if (!facts) {
    issues.push({ sprite: name, problem: `missing or unreadable image ${img.file}` });
    return;
  }
  if (facts.width !== img.width || facts.height !== img.height) issues.push({ sprite: name, problem: `size ${facts.width}×${facts.height} does not match the manifest's ${img.width}×${img.height}` });
  if (!facts.hasAlpha) issues.push({ sprite: name, problem: 'image has no alpha channel (export RGBA with a transparent background)' });
  if (img.anchor.x < 0 || img.anchor.y < 0 || img.anchor.x > img.width || img.anchor.y > img.height) issues.push({ sprite: name, problem: `anchor (${img.anchor.x}, ${img.anchor.y}) lies outside the image` });
  const px = facts.rgba;
  if (!px || !facts.hasAlpha) return;
  const { width: w, height: h } = facts;
  let border = 0;
  for (let x = 0; x < w; x++) border += (px[x * 4 + 3] as number) + (px[((h - 1) * w + x) * 4 + 3] as number);
  for (let y = 0; y < h; y++) border += (px[y * w * 4 + 3] as number) + (px[(y * w + w - 1) * 4 + 3] as number);
  if (border > 0) issues.push({ sprite: name, problem: 'pixels touch the image border (clipped render? add padding)' });
  let opaque = 0;
  let edge = 0;
  let blackEdge = 0;
  let bright = 0;
  for (let i = 0; i < w * h; i++) {
    const a = px[i * 4 + 3] as number;
    const r = px[i * 4] as number;
    const g = px[i * 4 + 1] as number;
    const b = px[i * 4 + 2] as number;
    if (a === 255) opaque++;
    if (a > 0 && Math.max(r, g, b) > 72) bright++;
    if (a > 0 && a < 255) {
      edge++;
      if (r < 16 && g < 16 && b < 16) blackEdge++;
    }
  }
  if (shadow) {
    if (bright > 0) issues.push({ sprite: name, problem: `shadow has ${bright} light pixels (a shadow pass must be dark only)` });
    return;
  }
  if (opaque === 0) issues.push({ sprite: name, problem: 'no opaque pixels (empty render?)' });
  // A dark fringe around a light object means alpha was not straight (premultiplied, or matted on black).
  if (edge > 50 && blackEdge / edge > 0.5) issues.push({ sprite: name, problem: 'semi-transparent edge pixels are black: export straight (unpremultiplied) alpha' });
}

/**
 * Checks a manifest and its images. `facts(file)` returns decoded image
 * facts or null; `footprints` (optional) are the simulation's, by building.
 */
export function validateManifest(
  manifest: unknown,
  facts: (file: string) => ImageFacts | null,
  footprints?: Readonly<Record<string, { readonly w: number; readonly h: number }>>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const m = manifest as Partial<SpriteManifest> | null;
  if (!m || typeof m !== 'object') return [{ sprite: '(manifest)', problem: 'not a JSON object' }];
  if (m.version !== MANIFEST_VERSION) issues.push({ sprite: '(manifest)', problem: `version ${String(m.version)} is not ${MANIFEST_VERSION}` });
  if (!Array.isArray(m.sprites)) return [...issues, { sprite: '(manifest)', problem: 'no sprites array' }];
  const seen = new Set<string>();
  for (const s of m.sprites) {
    const rotation = s.rotation ?? 0;
    const name = `${s.id ?? '?'} v${s.variant} t${s.tier} ${s.stage} ${s.look}${rotation ? ` r${rotation}` : ''}`;
    const key = spriteKey(s.building, s.variant, s.tier, s.stage, s.look, rotation);
    if (seen.has(key)) issues.push({ sprite: name, problem: 'duplicate entry' });
    seen.add(key);
    if (!s.id || !s.building) issues.push({ sprite: name, problem: 'id and building are required' });
    if (!STAGES.includes(s.stage)) issues.push({ sprite: name, problem: `unknown stage ${String(s.stage)}` });
    if (!Number.isInteger(s.variant) || s.variant < 0 || !Number.isInteger(s.tier) || s.tier < 0 || s.tier > 2) issues.push({ sprite: name, problem: 'variant must be an integer ≥ 0 and tier 0–2' });
    if (!Number.isInteger(rotation) || rotation < 0 || rotation > 3) issues.push({ sprite: name, problem: 'rotation must be a quarter turn from 0 to 3' });
    if (!(s.scale > 0 && s.scale <= 1)) issues.push({ sprite: name, problem: `scale ${s.scale} must be in (0, 1]` });
    if (!s.footprint || !Number.isInteger(s.footprint.w) || !Number.isInteger(s.footprint.h) || s.footprint.w < 1 || s.footprint.h < 1) issues.push({ sprite: name, problem: 'footprint must be whole tiles' });
    const fp = footprints?.[s.building];
    if (footprints && !fp) issues.push({ sprite: name, problem: `the simulation has no building "${s.building}"` });
    if (fp && s.footprint) {
      const [w, h] = rotation % 2 === 1 ? [fp.h, fp.w] : [fp.w, fp.h];
      if (w !== s.footprint.w || h !== s.footprint.h) issues.push({ sprite: name, problem: `footprint ${s.footprint.w}×${s.footprint.h} differs from the simulation's ${w}×${h}` });
    }
    const p = s.provenance;
    if (!p || !p.source || !p.author || !p.licence || !p.tool || !p.created || /unknown/i.test(p.licence)) issues.push({ sprite: name, problem: 'provenance (source, author, licence, tool, created) must be complete and the licence known' });
    checkImage(name, s, facts(s.file), issues, false);
    if (s.shadow) {
      checkImage(`${name} (shadow)`, s.shadow, facts(s.shadow.file), issues, true);
      if (!(s.shadow.alpha > 0 && s.shadow.alpha <= 1)) issues.push({ sprite: name, problem: 'shadow alpha must be in (0, 1]' });
    }
  }
  return issues;
}
