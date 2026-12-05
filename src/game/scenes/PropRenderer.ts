import Phaser from 'phaser';
import { tickToCalendar } from '../../engine';
import { PROP_CELL_H, PROP_CELL_W, PROP_FOOT_X, PROP_FOOT_Y, PROP_RES, paintPropAtlas, propFrameName } from '../art/iso/props';
import { isPropless, isWater, propsFor, type Prop } from '../art/iso/scatter';
import type { Projection } from '../projection';
import { renderStats } from '../renderStats';
import { tileHash } from '../tiles/tileset';
import type { WorldView } from '../view/WorldView';

/** The map as the player last saw it (the remembered map under fog), owned by WorldScene. */
export interface ShownMap {
  readonly terrain: Uint8Array;
  readonly resource: Uint8Array;
  /** 0 never seen, 1 remembered, 2 in sight. */
  readonly fog: Uint8Array;
  /** Non-zero where a road or footpath is shown. */
  readonly paths: Uint8Array;
}

/** Props appear from this zoom up, and go below `LOD_OUT` (hysteresis, so they do not flicker at the threshold). */
export const PROP_LOD_IN = 0.34;
export const PROP_LOD_OUT = 0.3;
/** How often (ms) props in view are re-checked against harvesting and the season. */
const REFRESH_MS = 400;
/** Trees stand a little taller than the atlas cell, so a grove reads over a building's eaves. */
const TREE_SCALE = 1.35;
/**
 * A typical full deposit (engine `balance.ts`): what a tile "remaining" is
 * measured against when it was already worked before the player first saw it.
 */
const NOMINAL = { timber: 200, dense: 400, stone: 600, iron: 300, food: 80 } as const;

/** Props left out below the highest quality level. */
const GROUND_COVER: ReadonlySet<string> = new Set(['tuft', 'flowers', 'stone', 'reeds', 'fern']);

const FOREST = 5;
const DENSE_FOREST = 6;

interface Placed {
  key: string;
  images: Phaser.GameObjects.Image[];
}

/**
 * The trees, stumps, bushes, boulders and ground cover of the dimetric map
 * (graphics Phase 07). Purely decorative: what stands where follows the
 * remembered map and each tile's remaining resources, and nothing here is
 * read by the simulation. Props are pooled images, built only for tiles in
 * view at close zoom; far out, the tileset's painted trees stand in.
 */
export class PropRenderer {
  /** True while props are shown (close zoom); WorldScene swaps forest tiles and hides resource overlays to match. */
  near = false;
  /** Grass tufts, flowers, stones and reeds (the highest quality level only). */
  groundCover = true;
  /** Images in use last refresh. */
  drawn = 0;
  private readonly placed = new Map<number, Placed>();
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private season = -1;
  private coverShown = true;
  private since = Number.POSITIVE_INFINITY;
  private range = '';
  /** The most each tile has held while in sight (the denominator for "remaining"). */
  private readonly full: Uint16Array;
  /** Remaining fraction when last in sight (what the remembered map shows). */
  private readonly remembered: Float32Array;
  /** Tiles that were forest when the map was made: once cleared they keep their stumps. */
  private readonly wasForest: Uint8Array;
  private readonly occupied: Uint8Array;
  private occupiedFor = -1;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sim: WorldView,
    private readonly projection: Projection,
    private readonly shown: () => ShownMap | null,
    private readonly onNearChange: (near: boolean) => void,
  ) {
    const { world } = sim.state;
    const n = world.width * world.height;
    this.full = new Uint16Array(n);
    this.remembered = new Float32Array(n).fill(1);
    this.wasForest = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const t = world.terrain[i];
      if (t === FOREST || t === DENSE_FOREST) this.wasForest[i] = 1;
    }
    this.occupied = new Uint8Array(n);
  }

  /** Re-checks the props in view; `dirty` forces a rebuild (tiles changed). */
  update(deltaMs: number, dirty: boolean): void {
    const zoom = this.scene.cameras.main.zoom;
    const near = this.near ? zoom >= PROP_LOD_OUT : zoom >= PROP_LOD_IN;
    if (near !== this.near) {
      this.near = near;
      if (!near) this.releaseAll();
      this.range = '';
      this.onNearChange(near);
    }
    if (!near) {
      this.drawn = 0;
      return;
    }
    if (this.groundCover !== this.coverShown) {
      this.coverShown = this.groundCover;
      dirty = true;
    }
    const season = tickToCalendar(this.sim.clock.tick).seasonIndex;
    if (season !== this.season) {
      this.useSeason(season);
      dirty = true;
    }
    const { world } = this.sim.state;
    const r = this.projection.tilesInView(this.scene.cameras.main.worldView, world.width, world.height);
    // A tile's tallest prop reaches about a tile above its diamond, so look one row further down the screen.
    const x0 = Math.max(0, r.x0 - 1);
    const y0 = Math.max(0, r.y0 - 1);
    const x1 = Math.min(world.width - 1, r.x1 + 2);
    const y1 = Math.min(world.height - 1, r.y1 + 2);
    const range = `${x0},${y0},${x1},${y1}`;
    this.since += deltaMs;
    if (!dirty && range === this.range && this.since < REFRESH_MS) return;
    this.since = 0;
    const started = performance.now();
    this.rebuild(x0, y0, x1, y1, range !== this.range);
    this.range = range;
    renderStats.propMs = performance.now() - started;
    renderStats.props = this.drawn;
  }

  private useSeason(season: number): void {
    this.season = season;
    const key = `props-${season}`;
    if (!this.scene.textures.exists(key)) {
      const atlas = paintPropAtlas(season);
      const tex = this.scene.textures.addCanvas(key, atlas.canvas);
      if (tex) for (const [name, [x, y]] of atlas.frames) tex.add(name, 0, x, y, atlas.cellW, atlas.cellH);
    }
    // Every placed prop is re-keyed to the new atlas on the next rebuild.
    for (const p of this.placed.values()) p.key = '';
  }

  private markOccupied(): void {
    const { buildings, world } = this.sim.state;
    if (buildings.length === this.occupiedFor) return;
    this.occupiedFor = buildings.length;
    this.occupied.fill(0);
    for (const b of buildings) {
      for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) if (x >= 0 && y >= 0 && x < world.width && y < world.height) this.occupied[y * world.width + x] = 1;
    }
  }

  private rebuild(x0: number, y0: number, x1: number, y1: number, moved: boolean): void {
    const shown = this.shown();
    if (!shown) return;
    const { world } = this.sim.state;
    const w = world.width;
    this.markOccupied();
    if (moved) {
      for (const [i, p] of this.placed) {
        const x = i % w;
        const y = (i - x) / w;
        if (x < x0 || x > x1 || y < y0 || y > y1) this.release(i, p);
      }
    }
    let drawn = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * w + x;
        const key = this.keyFor(i, x, y, shown);
        const had = this.placed.get(i);
        if (had && had.key === key) {
          drawn += had.images.length;
          continue;
        }
        if (had) this.release(i, had);
        if (key === '') continue;
        const all = propsFor(this.factsFor(i, x, y, shown), tileHash(x, y));
        const props = this.coverShown ? all : all.filter((p) => !GROUND_COVER.has(p.kind));
        const images = props.map((p) => this.place(x, y, p));
        if (images.length > 0) this.placed.set(i, { key, images });
        drawn += images.length;
      }
    }
    this.drawn = drawn;
  }

  /** What decides a tile's props, as a string ('' for none). */
  private keyFor(i: number, x: number, y: number, shown: ShownMap): string {
    if (shown.fog[i] === 0 || this.occupied[i] === 1) return '';
    const terrain = shown.terrain[i] as number;
    if (isPropless(terrain)) return '';
    if (shown.fog[i] === 2) this.remembered[i] = this.fraction(i, terrain, shown.resource[i] as number);
    const remaining = this.remembered[i] as number;
    const bucket = Math.round(remaining * 12);
    return `${this.season}|${this.coverShown ? 1 : 0}|${terrain}|${shown.resource[i]}|${bucket}|${this.wasForest[i]}|${shown.paths[i] ? 1 : 0}|${this.nearWater(x, y, shown) ? 1 : 0}`;
  }

  private factsFor(i: number, x: number, y: number, shown: ShownMap): Parameters<typeof propsFor>[0] {
    const terrain = shown.terrain[i] as number;
    const forest = terrain === FOREST || terrain === DENSE_FOREST;
    return {
      terrain,
      resource: shown.resource[i] as number,
      remaining: this.remembered[i] as number,
      cleared: this.wasForest[i] === 1 && !forest,
      nearWater: this.nearWater(x, y, shown),
      path: shown.paths[i] !== 0,
    };
  }

  /** Remaining over the most the tile has held (or a typical full deposit, if more). */
  private fraction(i: number, terrain: number, resource: number): number {
    const amount = this.sim.state.world.resourceAmount[i] ?? 0;
    if (amount > (this.full[i] as number)) this.full[i] = amount;
    const nominal = resource === 1 ? (terrain === DENSE_FOREST ? NOMINAL.dense : NOMINAL.timber) : resource === 2 ? NOMINAL.stone : resource === 3 ? NOMINAL.iron : resource === 4 ? NOMINAL.food : 1;
    return Math.min(1, amount / Math.max(nominal, this.full[i] as number, 1));
  }

  private nearWater(x: number, y: number, shown: ShownMap): boolean {
    const { width, height } = this.sim.state.world;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx >= 0 && ty >= 0 && tx < width && ty < height && isWater(shown.terrain[ty * width + tx] as number)) return true;
    }
    return false;
  }

  private place(x: number, y: number, p: Prop): Phaser.GameObjects.Image {
    const at = this.projection.tileToWorld(x + p.u, y + p.v);
    const img = this.pool.pop() ?? this.scene.add.image(0, 0, `props-${this.season}`).setOrigin(PROP_FOOT_X / PROP_CELL_W, PROP_FOOT_Y / PROP_CELL_H);
    const tree = p.kind === 'broadleaf' || p.kind === 'conifer';
    img
      .setTexture(`props-${this.season}`, propFrameName(p.kind, p.variant))
      .setPosition(at.x, at.y)
      .setScale(((tree ? TREE_SCALE : 1) * p.scale) / PROP_RES)
      .setDepth(2 + (x + p.u + y + p.v) * 0.01)
      .setVisible(true);
    return img;
  }

  private release(i: number, p: Placed): void {
    for (const img of p.images) {
      img.setVisible(false);
      this.pool.push(img);
    }
    this.placed.delete(i);
  }

  private releaseAll(): void {
    for (const [i, p] of [...this.placed]) this.release(i, p);
    this.drawn = 0;
    renderStats.props = 0;
  }

  destroy(): void {
    this.releaseAll();
    for (const img of this.pool) img.destroy();
    this.pool.length = 0;
  }
}
