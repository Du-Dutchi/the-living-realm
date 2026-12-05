/**
 * Building asset registry (graphics Phase 04): what art exists for each
 * structure in the dimetric view, how it sits on its footprint, which
 * variants, ages and construction stages it has, how its shadow is cast,
 * and where it came from. Renderers ask the registry; they never hard-code
 * sprite geometry.
 *
 * Status:
 * - 'procedural': original art painted in code (this phase). To be replaced
 *   by rendered sprites from the Blender pipeline (Phase 05) one by one —
 *   only `source`, `status` and the painter change.
 * - 'placeholder': stand-in art that is known to need replacing.
 * - 'missing': no art yet; listed so the gap is explicit.
 */
import { BUILDING_DEFS, BuildingType, type BuildingRotation } from '../../engine';
import { orientedSize, turnFootprintPoint } from '../../engine/buildings';
import type { ArchitectureTier, CropStage } from '../visual/rules';
import { ISO_H, ISO_W } from '../tiles/isoTiles';
import { RES, makeAt, rng } from './iso/kit';
import { materialsFor, paintBuildingType, type LightAnchors, type Stage, type Volume } from './iso/buildings';

export type { Stage } from './iso/buildings';
export const STAGES: readonly Stage[] = ['frame', 'walls', 'roof', 'complete'];

export interface BuildingAsset {
  readonly id: string;
  readonly building: BuildingType | 'tower' | 'bridge';
  readonly name: string;
  /** Footprint in tiles (the simulation's, never changed for art). */
  readonly footprint: { readonly w: number; readonly h: number };
  /** Height reserved above the ground plane (world px at 1×). */
  readonly rise: number;
  readonly variants: number;
  readonly tiers: readonly ArchitectureTier[];
  readonly stages: readonly Stage[];
  /** Ground shadow drawn as a separate sprite under every building, from the art's solid volumes. */
  readonly shadow: { readonly alpha: number } | null;
  readonly status: 'procedural' | 'placeholder' | 'missing';
  readonly source: string;
  readonly licence: string;
  readonly notes?: string;
}

const ORIGINAL = 'Original, project-owned (painted in code; see ASSETS.md)';
const ALL_TIERS: readonly ArchitectureTier[] = [0, 1, 2];

function entry(building: BuildingType, name: string, rise: number, variants = 1, notes?: string): BuildingAsset {
  const def = BUILDING_DEFS[building];
  return {
    id: `building.${building}`,
    building,
    name,
    footprint: { w: def.width, h: def.height },
    rise,
    variants,
    tiers: ALL_TIERS,
    stages: STAGES,
    shadow: { alpha: 0.3 },
    status: 'procedural',
    source: 'src/game/art/iso/buildings.ts',
    licence: ORIGINAL,
    ...(notes ? { notes } : {}),
  };
}

export const BUILDING_ASSETS: readonly BuildingAsset[] = [
  entry(BuildingType.CommunalHall, 'Communal hall', 150, 1, 'Long hall with porch; thatch → tile → slate and stone with the age.'),
  entry(BuildingType.House, 'Cottage', 100, 3, 'Three variants: gabled, gabled with lean-to and log pile, hipped with garden.'),
  entry(BuildingType.Farm, 'Farm', 70, 2, 'Grain fields (stooked after harvest) or vegetable beds, both following the crop calendar (bare, ploughed, sprouts, green, golden, stubble, snow); small barn.'),
  entry(BuildingType.LumberCamp, 'Lumber camp', 70),
  entry(BuildingType.Quarry, 'Quarry', 90),
  entry(BuildingType.Warehouse, 'Warehouse', 100),
  entry(BuildingType.Well, 'Well', 80),
  entry(BuildingType.Granary, 'Granary', 100),
  entry(BuildingType.Workshop, 'Workshop', 100),
  entry(BuildingType.Market, 'Marketplace', 70),
  entry(BuildingType.Scriptorium, 'Scriptorium', 130),
  entry(BuildingType.Ranch, 'Ranch', 60, 1, 'Grazed paddock with a post-and-rail fence (gate at the door), plank shed, hay rack and trough; penned sheep and goats are drawn over it.'),
  entry(BuildingType.Fence, 'Fence', 34, 16),
  entry(BuildingType.Gate, 'Gate', 42, 16),
  entry(BuildingType.Wall, 'Stone wall', 52, 16),
  entry(BuildingType.Tower, 'Defensive tower', 92),
  {
    id: 'structure.bridge',
    building: 'bridge',
    name: 'Bridge',
    footprint: { w: 1, h: 1 },
    rise: 0,
    variants: 1,
    tiers: [],
    stages: [],
    shadow: null,
    status: 'placeholder',
    source: 'src/game/tiles/isoTiles.ts (paintBridge, a ground tile)',
    licence: ORIGINAL,
    notes: 'Bridges are road tiles; a raised deck sprite with rails is still to come.',
  },
];

const BY_TYPE = new Map<string, BuildingAsset>(BUILDING_ASSETS.map((a) => [a.building, a]));

export function buildingAsset(type: BuildingType): BuildingAsset {
  const a = BY_TYPE.get(type);
  if (!a) throw new Error(`No asset entry for ${type}`);
  return a;
}

/** Deterministic variant for a building (by id, so it never changes for that building). */
export function variantFor(type: BuildingType, id: number): number {
  const n = buildingAsset(type).variants;
  return n <= 1 ? 0 : ((id * 2654435761) >>> 0) % n;
}

/** Construction stage from labour done (0–1): frame, walls, roof, then complete. */
export function stageFor(labour: number): Stage {
  return labour >= 1 ? 'complete' : labour >= 0.7 ? 'roof' : labour >= 0.35 ? 'walls' : 'frame';
}

export interface PaintedArt {
  readonly canvas: HTMLCanvasElement;
  /** The footprint's north corner in canvas pixels. */
  readonly anchorX: number;
  readonly anchorY: number;
  /** Draw at this scale (art is painted at RES × world scale). */
  readonly scale: number;
  /** Height above the ground reserved for the art (world px). */
  readonly rise: number;
  /** Lit windows and chimney tops, in world px from the footprint's north corner. */
  readonly lights?: LightAnchors;
}

const PAD = 16;
const SHADOW_REACH = 2.2;

/**
 * The sun, shared with the Blender pipeline (tools/blender/realm_pipeline.py
 * SUN_TRAVEL): light from the screen's upper left, travelling along tile
 * (+1, -0.5) and 45 deg down (Blender (1, 0.5, -1.118)). A point h world px
 * up casts its shadow this many tiles away per world px of height
 * (1 unit of height = 78.38 px; ground travel per unit = |(1, 0.5)| / 1.118 = 1).
 */
export const SUN_SHADOW_PER_PX = { x: 1 / 1.118 / 78.38, y: -0.5 / 1.118 / 78.38 } as const;

function canvasFor(w: number, h: number, rise: number, extra = 0): { canvas: HTMLCanvasElement; anchorX: number; anchorY: number } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(((w + h + extra) * (ISO_W / 2) + PAD * 2) * RES);
  canvas.height = Math.ceil(((w + h + extra) * (ISO_H / 2) + rise + PAD * 2) * RES);
  return { canvas, anchorX: (h * (ISO_W / 2) + PAD) * RES, anchorY: (rise + PAD) * RES };
}

const volumeCache = new Map<string, readonly Volume[]>();

export interface BuildingLook {
  readonly tier: ArchitectureTier;
  readonly variant: number;
  readonly stage: Stage;
  /** Farms show the crop; 'snow' (winter) also puts snow on every roof. */
  readonly crop: CropStage;
  /** The level addition (an oven by a house, an inner pen in a ranch). */
  readonly extra?: boolean;
  readonly rotation?: BuildingRotation;
}

/** Paints a building's sprite (lazily; the renderer caches the texture). */
export function paintBuilding(type: BuildingType, look: BuildingLook): PaintedArt {
  const asset = buildingAsset(type);
  const { w, h } = asset.footprint;
  const rotation = look.rotation ?? 0;
  const size = orientedSize(w, h, rotation);
  const { canvas, anchorX, anchorY } = canvasFor(size.width, size.height, asset.rise);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const volumes: Volume[] = [];
  const lights: LightAnchors = { windows: [], chimneys: [] };
  const groundAt = makeAt(anchorX, anchorY);
  const point = (x: number, y: number) => turnFootprintPoint(x, y, w, h, rotation);
  paintBuildingType(
    {
      ctx, at: rotation ? (x, y, z) => { const p = point(x, y); return groundAt(p.x, p.y, z); } : groundAt,
      r: rng(type.length * 7919 + look.variant * 131 + look.tier * 17 + 3), mats: materialsFor(look.tier), stage: look.stage,
      tier: look.tier, snow: look.crop === 'snow', extra: look.extra === true, volumes, lights,
      ...(rotation ? { orientation: { rotation, point, groundAt } } : {}),
    },
    type,
    w,
    h,
    look.variant,
    look.crop,
  );
  // Shadows come from the base building, without the small addition.
  if (!look.extra) volumeCache.set(`${type}|${look.variant}|${look.stage}|${rotation}`, volumes);
  const toWorld = (q: { x: number; y: number }) => ({ x: (q.x - anchorX) / RES, y: (q.y - anchorY) / RES });
  return { canvas, anchorX, anchorY, scale: 1 / RES, rise: asset.rise, lights: { windows: lights.windows.map(toWorld), chimneys: lights.chimneys.map(toWorld) } };
}

/**
 * The ground shadow of a building: each solid volume swept away from the
 * light (upper left → shadows fall to the lower right) and softened. Drawn
 * as its own sprite under all buildings, so shadows never darken a
 * neighbouring roof and can be switched or restyled separately.
 */
export function paintBuildingShadow(type: BuildingType, variant: number, stage: Stage, rotation: BuildingRotation = 0): PaintedArt {
  const asset = buildingAsset(type);
  const { w, h } = asset.footprint;
  const key = `${type}|${variant}|${stage}|${rotation}`;
  if (!volumeCache.has(key)) paintBuilding(type, { tier: 0, variant, stage, crop: 'green', rotation });
  const volumes = volumeCache.get(key) ?? [];
  const size = orientedSize(w, h, rotation);
  const { canvas, anchorX, anchorY } = canvasFor(size.width, size.height, asset.rise, SHADOW_REACH);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const at = makeAt(anchorX, anchorY);
  ctx.filter = `blur(${1.5 * RES}px)`;
  ctx.fillStyle = '#000';
  for (const v of volumes) {
    const dx = v.h * SUN_SHADOW_PER_PX.x;
    const dy = v.h * SUN_SHADOW_PER_PX.y;
    const corners = [[v.x0, v.y0], [v.x1, v.y0], [v.x1, v.y1], [v.x0, v.y1]] as const;
    const points = corners.map(([x, y]) => turnFootprintPoint(x, y, w, h, rotation));
    const pts = points.flatMap(({ x, y }) => [at(x, y), at(x + dx, y + dy)]);
    const hull = convexHull(pts);
    ctx.beginPath();
    hull.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  }
  ctx.filter = 'none';
  return { canvas, anchorX, anchorY, scale: 1 / RES, rise: asset.rise };
}

/** Monotone chain convex hull. */
export function convexHull(points: ReadonlyArray<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Array<{ x: number; y: number }> = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Array<{ x: number; y: number }> = [];
  for (let k = pts.length - 1; k >= 0; k--) {
    const p = pts[k]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}
