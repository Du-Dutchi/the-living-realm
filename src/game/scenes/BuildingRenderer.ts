import type Phaser from 'phaser';
import { ALL_GOODS, BUILDING_DEFS, BuildingType, constructionProgress, tickToCalendar, type Building, type BuildingRotation, type PlacementCheck } from '../../engine';
import { NEIGHBOURS_4 } from '../../engine/world/grid';
import type { Projection } from '../projection';
import type { DeepReadonly, WorldView } from '../view/WorldView';
import { buildingTextureKey, createBuildingCanvas, createSkeletonCanvas } from '../tiles/buildings';
import { buildingAsset, paintBuilding, paintBuildingShadow, stageFor, variantFor, type PaintedArt, type Stage } from '../art/registry';
import type { LightAnchors } from '../art/iso/buildings';
import { spriteKey, type SpriteEntry } from '../art/sprites/manifest';
import { fetchSpriteManifest, spriteManifestUrl } from '../art/sprites/loader';
import { renderStats } from '../renderStats';
import type { BuildingAtlas, BuildingFrame } from '../art/sprites/buildingAtlas';
import { cropStage, levelAddition, tierForAge, type ArchitectureTier, type CropStage } from '../visual/rules';

/** Where a sprite's anchor lies and how to draw it (procedural canvases and rendered images alike). */
interface ArtGeometry {
  readonly anchorX: number;
  readonly anchorY: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly rise: number;
  readonly alpha?: number;
  readonly lights?: LightAnchors;
}

function geometryOf(art: PaintedArt): ArtGeometry {
  return { anchorX: art.anchorX, anchorY: art.anchorY, width: art.canvas.width, height: art.canvas.height, scale: art.scale, rise: art.rise, ...(art.lights ? { lights: art.lights } : {}) };
}

interface BuildingSprite {
  image: Phaser.GameObjects.Image;
  /** Top-down: the timber frame shown while the building rises. Dimetric: the building's separate ground shadow. */
  skeleton: Phaser.GameObjects.Image;
  /** Site markings, material piles, scaffolding and progress bar. */
  overlay: Phaser.GameObjects.Graphics;
  /** Last drawn state; redraw only when it changes. */
  key: string;
  /** What the stage wants shown (before culling to the camera). */
  wantImage: boolean;
  wantSkeleton: boolean;
  inView: boolean;
  bakedLook: BuildingFrame | null;
}

/** Buildings change slowly: re-read them this often (ms), not every frame. */
const REFRESH_MS = 200;

const PILE_COLOURS: Record<string, number> = { wood: 0x8a5a2a, stone: 0xb5b0a8, food: 0xc0394a, tools: 0x6e6660 };

/**
 * Draws every building through its life cycle (read-only):
 * - planned:        dashed survey outline;
 * - site reserved / supplying: staked, roped site with material piles growing as goods arrive;
 * - constructing:   the timber frame, with the finished building rising over it as work is done;
 * - operating:      the finished building in the style of the age it was finished in
 *                   (thatch → clay tiles → slate), farms in the season's crop stage,
 *                   darkened as it wears, crossed out when broken.
 * A progress bar shows overall progress (materials then labour) for any active job.
 */
export class BuildingRenderer {
  private readonly sprites = new Map<number, BuildingSprite>();
  private sinceRefresh = Number.POSITIVE_INFINITY;
  /** Buildings in view last refresh (debug overlay). */
  drawn = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly simulation: WorldView,
    private readonly projection: Projection,
    private readonly atlas: BuildingAtlas | null = null,
  ) {
    if (this.iso && !this.atlas) void this.loadRenderedSprites();
  }

  /** Pre-rendered sprites by building look (from the Blender pipeline's manifest), once loaded. */
  private rendered = new Map<string, SpriteEntry>();

  private async loadRenderedSprites(): Promise<void> {
    const url = spriteManifestUrl(window.location.search, import.meta.env.BASE_URL);
    const manifest = url ? await fetchSpriteManifest(url) : null;
    if (!manifest || manifest.sprites.length === 0 || !this.scene.sys.isActive()) return;
    const load = this.scene.load;
    for (const s of manifest.sprites) {
      const key = spriteKey(s.building, s.variant, s.tier, s.stage, s.look, s.rotation);
      load.image(`sprite-${key}`, manifest.dir + s.file);
      this.isoArt.set(`sprite-${key}`, { anchorX: s.anchor.x, anchorY: s.anchor.y, width: s.width, height: s.height, scale: s.scale, rise: buildingAsset(s.building as BuildingType).rise });
      if (s.shadow) {
        load.image(`sprite-shadow-${key}`, manifest.dir + s.shadow.file);
        this.isoArt.set(`sprite-shadow-${key}`, { anchorX: s.shadow.anchor.x, anchorY: s.shadow.anchor.y, width: s.shadow.width, height: s.shadow.height, scale: s.scale, rise: 0, alpha: s.shadow.alpha });
      }
    }
    load.once('complete', () => {
      for (const s of manifest.sprites) this.rendered.set(spriteKey(s.building, s.variant, s.tier, s.stage, s.look, s.rotation), s);
      // Redraw everything with the rendered art where it exists.
      for (const sprite of this.sprites.values()) sprite.key = '';
      this.sinceRefresh = Number.POSITIVE_INFINITY;
    });
    load.start();
  }

  /**
   * Dimetric only: for each tile just east or south of a building (in front
   * of its walls), the depth a figure standing there must exceed so it is
   * not hidden by that building. 0 where no building is near.
   */
  private fronts: Float32Array | null = null;

  private rebuildFronts(): void {
    const { world, buildings } = this.simulation.state;
    const W = world.width;
    const H = world.height;
    if (!this.fronts || this.fronts.length !== W * H) this.fronts = new Float32Array(W * H);
    const f = this.fronts;
    f.fill(0);
    for (const b of buildings) {
      const d = this.depthOf(b);
      const x0 = Math.max(0, b.x - 1);
      const y0 = Math.max(0, b.y - 1);
      const x1 = Math.min(W - 1, b.x + b.width + 3);
      const y1 = Math.min(H - 1, b.y + b.height + 3);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (x < b.x + b.width && y < b.y + b.height) continue;
          const i = y * W + x;
          if ((f[i] as number) < d) f[i] = d;
        }
      }
    }
  }

  /** Lowest depth for something standing at a tile-space point to show in front of nearby buildings (dimetric). */
  frontDepthAt(tx: number, ty: number): number {
    const f = this.fronts;
    if (!f) return 0;
    const W = this.simulation.state.world.width;
    const x = Math.floor(tx);
    const y = Math.floor(ty);
    if (x < 0 || y < 0 || x >= W) return 0;
    return f[y * W + x] ?? 0;
  }

  /** Dimetric art geometry (anchor, scale, rise) by texture key. */
  private readonly isoArt = new Map<string, ArtGeometry>();
  private preview: Phaser.GameObjects.Image | null = null;

  private get iso(): boolean {
    return this.projection.id === 'dimetric';
  }

  /** Dimetric construction stage shown for a building. */
  private isoStage(b: DeepReadonly<Building>): Stage {
    if (b.stage !== 'constructing' && b.stage !== 'complete') return 'complete';
    const job = b.construction;
    return job ? stageFor(Math.min(1, job.work / Math.max(1, job.workRequired))) : 'complete';
  }

  /** Dimetric sprite from the asset registry for a building's type, variant, age, stage and (farms) crop. */
  private variant(b: DeepReadonly<Building>): number {
    if (!BUILDING_DEFS[b.type].defenceHealth || b.type === BuildingType.Tower) return variantFor(b.type, b.id);
    const { buildings, occupancy, world } = this.simulation.state;
    let mask = 0;
    for (let i = 0; i < NEIGHBOURS_4.length; i++) {
      const [dx, dy] = NEIGHBOURS_4[i]!;
      const x = b.x + dx;
      const y = b.y + dy;
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
      const id = occupancy[y * world.width + x];
      if (id && buildings.some((other) => other.id === id && BUILDING_DEFS[other.type].defenceHealth)) mask |= 1 << i;
    }
    return mask || (b.rotation && b.rotation % 2 === 1 ? 12 : 3);
  }

  private isoTexture(b: DeepReadonly<Building>, tier: ArchitectureTier, crop: CropStage, extra: boolean): string {
    const variant = this.variant(b);
    const stage = this.isoStage(b);
    const look = b.type === BuildingType.Farm || crop === 'snow' ? crop : 'green';
    const rotation = this.modelRotation(b.type, b.rotation);
    return this.isoLook(b.type, tier, variant, stage, look, extra, rotation);
  }

  private modelRotation(type: BuildingType, rotation: BuildingRotation = 0): BuildingRotation {
    return BUILDING_DEFS[type].defenceHealth && type !== BuildingType.Tower ? 0 : rotation;
  }

  private isoLook(type: BuildingType, tier: ArchitectureTier, variant: number, stage: Stage, crop: CropStage, extra: boolean, rotation: BuildingRotation): string {
    const renderedKey = spriteKey(type, variant, tier, stage, crop, rotation);
    if (!extra && this.rendered.has(renderedKey) && this.scene.textures.exists(`sprite-${renderedKey}`)) return `sprite-${renderedKey}`;
    const key = `iso-${type}-${variant}-${tier}-${stage}-${crop}-r${rotation}${extra ? '-x' : ''}`;
    if (!this.scene.textures.exists(key)) {
      const art = paintBuilding(type, { tier, variant, stage, crop, extra, rotation });
      this.isoArt.set(key, geometryOf(art));
      this.scene.textures.addCanvas(key, art.canvas);
    }
    return key;
  }

  private isoShadowTexture(b: DeepReadonly<Building>, texture?: string): string {
    const variant = this.variant(b);
    const stage = this.isoStage(b);
    const rotation = this.modelRotation(b.type, b.rotation);
    const renderedKey = texture?.startsWith('sprite-') ? texture.slice('sprite-'.length) : null;
    if (renderedKey && this.rendered.get(renderedKey)?.shadow && this.scene.textures.exists(`sprite-shadow-${renderedKey}`)) return `sprite-shadow-${renderedKey}`;
    const key = `iso-shadow-${b.type}-${variant}-${stage}-r${rotation}`;
    if (!this.scene.textures.exists(key)) {
      const art = paintBuildingShadow(b.type, variant, stage, rotation);
      this.isoArt.set(key, geometryOf(art));
      this.scene.textures.addCanvas(key, art.canvas);
    }
    return key;
  }

  /**
   * Dimetric: the lit windows and chimney tops of the art a building shows now,
   * in world px (null before it is drawn, or for art without anchors).
   */
  lightsOf(b: DeepReadonly<Building>): LightAnchors | null {
    const sprite = this.sprites.get(b.id);
    const lights = sprite?.bakedLook?.lights ?? (sprite ? this.isoArt.get(sprite.image.texture.key)?.lights : undefined);
    if (!lights) return null;
    const at = this.projection.tileToWorld(b.x, b.y);
    const shift = (q: { x: number; y: number }) => ({ x: at.x + q.x, y: at.y + q.y });
    return { windows: lights.windows.map(shift), chimneys: lights.chimneys.map(shift) };
  }

  brazierOf(b: DeepReadonly<Building>): { x: number; y: number } | null {
    const point = this.sprites.get(b.id)?.bakedLook?.lights?.braziers?.[0];
    if (!point) return null;
    const at = this.projection.tileToWorld(b.x, b.y);
    return { x: at.x + point.x, y: at.y + point.y };
  }

  /** Places an iso sprite so its art anchor lands on the footprint's north corner. */
  private anchor(image: Phaser.GameObjects.Image): void {
    const art = this.isoArt.get(image.texture.key);
    if (!art) return;
    image.setOrigin(art.anchorX / art.width, art.anchorY / art.height).setScale(art.scale);
    if (art.alpha !== undefined) image.setAlpha(art.alpha);
  }

  /** The same art and orientation as a finished building, over the placement guide. */
  previewPlacement(check: PlacementCheck | null): void {
    if (!check) {
      this.preview?.setTexture('__DEFAULT').setVisible(false);
      return;
    }
    const { type, x, y, width, height, rotation } = check;
    const { progress, nextEntityId } = this.simulation.state;
    const tier = tierForAge(progress.age);
    const variant = BUILDING_DEFS[type].defenceHealth && type !== BuildingType.Tower
      ? (rotation % 2 === 1 ? 12 : 3)
      : variantFor(type, nextEntityId);
    const calendar = tickToCalendar(this.simulation.clock.tick);
    const seasonCrop = cropStage(calendar.seasonIndex, calendar.day);
    const crop = type === BuildingType.Farm || seasonCrop === 'snow' ? seasonCrop : 'green';
    const modelRotation = this.modelRotation(type, rotation);
    const baked = this.atlas?.look(type, progress.age, 'complete', crop, false, modelRotation, variant);
    this.preview ??= this.scene.add.image(0, 0, '__DEFAULT').setDepth(31.1);
    const at = this.iso ? this.projection.tileToWorld(x, y) : this.projection.tileToWorld(x + width / 2, y + height / 2);
    const rendered = baked && this.atlas?.apply(this.preview, baked.body);
    if (!rendered) {
      if (this.atlas) {
        this.preview.setTexture('__DEFAULT').setVisible(false);
        return;
      }
      this.preview.setTexture(this.iso ? this.isoLook(type, tier, variant, 'complete', crop, false, modelRotation)
        : this.texture(type, tier, crop, variant));
    }
    this.preview.setPosition(at.x, at.y).setVisible(true);
    if (this.iso) {
      if (!rendered) this.anchor(this.preview);
    } else this.preview.setOrigin(0.5).setAngle(rotation * 90);
    this.preview.setAlpha(check.ok ? 0.68 : 0.43);
    if (check.ok) this.preview.clearTint();
    else this.preview.setTint(0xe98779);
  }

  /** Texture for a type in a style (and crop stage), painted the first time it is needed. */
  private texture(type: BuildingType, tier: ArchitectureTier, crop?: CropStage, variant = 0, extra = false): string {
    const key = buildingTextureKey(type, tier, crop, variant, extra);
    if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, createBuildingCanvas(type, tier, crop ?? 'green', variant, extra));
    return key;
  }

  private skeletonTexture(type: BuildingType): string {
    const key = `skeleton-${type}`;
    if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, createSkeletonCanvas(type));
    return key;
  }

  /**
   * Draw order. Top-down: one layer above the ground. Dimetric: sorted by the
   * footprint's front (south) corner, x + y + w + h − 1, so nearer buildings
   * hide those behind; citizens use the same scale (see CitizenRenderer).
   */
  depthOf(b: DeepReadonly<Building>): number {
    if (!this.iso) return 5;
    return isoDepth(b.x + b.y + b.width + b.height - 1) + b.id * 1e-7;
  }

  update(deltaMs = Number.POSITIVE_INFINITY): void {
    this.sinceRefresh += deltaMs;
    if (this.sinceRefresh < REFRESH_MS) return;
    this.sinceRefresh = 0;
    const { buildings, progress } = this.simulation.state;
    const view = this.scene.cameras.main.worldView;
    let drawn = 0;
    const cal = tickToCalendar(this.simulation.clock.tick);
    const crop = cropStage(cal.seasonIndex, cal.day);
    const alive = new Set<number>();
    if (this.atlas) {
      if (this.preview?.visible) this.atlas.touchImage(this.preview);
      for (const sprite of this.sprites.values()) {
        if (!sprite.inView || !sprite.bakedLook) continue;
        this.atlas.touchImage(sprite.image);
        this.atlas.touchImage(sprite.skeleton);
      }
    }
    for (const b of buildings) {
      alive.add(b.id);
      const fb = this.projection.footprintBounds(b.x, b.y, b.width, b.height);
      const up = this.iso ? 200 : 8;
      const inView = view.x < fb.x + fb.width + 8 && view.right > fb.x - 8 && view.y < fb.y + fb.height + 8 && view.bottom > fb.y - up;
      const existing = this.sprites.get(b.id);
      if (!inView) {
        if (existing?.inView) {
          existing.inView = false;
          existing.image.setVisible(false);
          existing.skeleton.setVisible(false);
          existing.overlay.setVisible(false);
          if (existing.bakedLook) {
            // Offscreen buildings release references so unused pages can be evicted safely.
            existing.image.setTexture('__DEFAULT');
            existing.skeleton.setTexture('__DEFAULT');
            existing.bakedLook = null;
            existing.key = '';
          }
        }
        continue;
      }
      const sprite = existing ?? this.create(b);
      drawn++;
      // Finished buildings wear their level's style; unfinished ones follow the current age.
      const finished = b.stage === 'operating' || b.stage === 'complete';
      const age = finished ? b.level : progress.age;
      const tier = tierForAge(age);
      const extra = finished && levelAddition(b.type, b.level);
      const farm = b.type === BuildingType.Farm;
      const variant = this.variant(b);
      const drawable = finished || b.stage === 'constructing';
      const loadedLook = drawable ? this.atlas?.look(b.type, age, this.isoStage(b), crop, extra, this.modelRotation(b.type, b.rotation), variant) : null;
      const bakedLook = drawable ? loadedLook ?? sprite.bakedLook : null;
      const key = `${stateKey(b)}|${tier}|${variant}|${extra ? 'x' : ''}|${farm || (this.iso && crop === 'snow') ? crop : ''}|${bakedLook?.body ?? ''}`;
      if (key !== sprite.key) {
        sprite.key = key;
        if (this.iso) {
          sprite.bakedLook = bakedLook;
          if (bakedLook) this.atlas?.apply(sprite.image, bakedLook.body);
          else if (drawable && !this.atlas) {
            sprite.image.setTexture(this.isoTexture(b, tier, crop, extra));
            this.anchor(sprite.image);
          } else {
            sprite.image.setTexture('__DEFAULT');
            sprite.skeleton.setTexture('__DEFAULT');
          }
        } else sprite.image.setTexture(this.texture(b.type, tier, farm ? crop : undefined, variant, extra));
        this.redraw(b, sprite);
        sprite.wantImage = sprite.image.visible;
        sprite.wantSkeleton = sprite.skeleton.visible;
      }
      if (!sprite.inView) {
        sprite.inView = true;
        sprite.image.setVisible(sprite.wantImage);
        sprite.skeleton.setVisible(sprite.wantSkeleton);
        sprite.overlay.setVisible(true);
      }
    }
    this.drawn = drawn;
    if (this.iso) {
      this.rebuildFronts();
      this.atlas?.trim();
      let fromRenders = 0;
      for (const sprite of this.sprites.values()) if (sprite.image.visible && (sprite.bakedLook || sprite.image.texture.key.startsWith('sprite-'))) fromRenders++;
      renderStats.renderedSprites = fromRenders;
      renderStats.buildingAtlasMiB = (this.atlas?.residentBytes ?? 0) / 2 ** 20;
    }
    for (const [id, sprite] of this.sprites) {
      if (alive.has(id)) continue;
      sprite.image.destroy();
      sprite.skeleton.destroy();
      sprite.overlay.destroy();
      this.sprites.delete(id);
    }
  }

  private create(b: DeepReadonly<Building>): BuildingSprite {
    if (this.iso) return this.createIso(b);
    const rotation = b.rotation ?? 0;
    const at = this.projection.tileToWorld(b.x + (rotation ? b.width / 2 : 0), b.y + (rotation ? b.height / 2 : 0));
    const skeleton = this.scene.add
      .image(at.x, at.y, this.skeletonTexture(b.type))
      .setOrigin(0, 0)
      .setDepth(4.9)
      .setVisible(false);
    const image = this.scene.add.image(at.x, at.y, this.texture(b.type, 0)).setOrigin(0, 0).setDepth(5);
    if (rotation) {
      image.setOrigin(0.5).setAngle(rotation * 90);
      skeleton.setOrigin(0.5).setAngle(rotation * 90);
    }
    const overlay = this.scene.add.graphics().setDepth(6);
    const sprite: BuildingSprite = { image, skeleton, overlay, key: '', wantImage: true, wantSkeleton: false, inView: true, bakedLook: null };
    this.sprites.set(b.id, sprite);
    return sprite;
  }

  /** Dimetric: the art's anchor (the footprint's north corner) sits on the footprint's north corner. */
  private createIso(b: DeepReadonly<Building>): BuildingSprite {
    const at = this.projection.tileToWorld(b.x, b.y);
    const depth = this.depthOf(b);
    // Shadows lie on the ground under every building and figure (depth 1.9 < 2).
    const shadow = this.scene.add
      .image(at.x, at.y, '__DEFAULT')
      .setDepth(1.9)
      .setAlpha(buildingAsset(b.type).shadow?.alpha ?? 0.3)
      .setVisible(false);
    const image = this.scene.add.image(at.x, at.y, '__DEFAULT').setDepth(depth);
    const skeleton = shadow;
    const overlay = this.scene.add.graphics().setDepth(depth + 5e-8);
    const sprite: BuildingSprite = { image, skeleton, overlay, key: '', wantImage: true, wantSkeleton: false, inView: true, bakedLook: null };
    this.sprites.set(b.id, sprite);
    return sprite;
  }

  private redraw(b: DeepReadonly<Building>, sprite: BuildingSprite): void {
    if (this.iso) {
      this.redrawIso(b, sprite);
      return;
    }
    const { image, skeleton, overlay: g } = sprite;
    const { x, y, width: w, height: h } = this.projection.footprintBounds(b.x, b.y, b.width, b.height);
    const job = b.construction;
    g.clear();
    skeleton.setVisible(false);

    switch (b.stage) {
      case 'planned': {
        image.setVisible(false);
        // Survey: dashed outline.
        g.fillStyle(0xfff4d6, 0.9);
        for (let d = 0; d < w; d += 4) {
          g.fillRect(x + d, y, 2, 1);
          g.fillRect(x + d, y + h - 1, 2, 1);
        }
        for (let d = 0; d < h; d += 4) {
          g.fillRect(x, y + d, 1, 2);
          g.fillRect(x + w - 1, y + d, 1, 2);
        }
        return;
      }
      case 'site_reserved':
      case 'supplying': {
        image.setVisible(false);
        // Cleared ground, stakes at the corners and a rope between them.
        g.fillStyle(0x8f7a50, 0.55);
        g.fillRect(x + 1, y + 1, w - 2, h - 2);
        g.lineStyle(1, 0xd8c49a, 0.9);
        g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
        g.fillStyle(0x5a3a22, 1);
        for (const [sx, sy] of [
          [x, y],
          [x + w - 3, y],
          [x, y + h - 3],
          [x + w - 3, y + h - 3],
        ] as const) {
          g.fillRect(sx, sy, 3, 3);
        }
        if (job) this.drawPiles(g, x, y, w, h, job.required, job.delivered);
        break;
      }
      case 'constructing':
      case 'complete': {
        // The frame goes up first; the finished building rises over it with labour.
        const labour = job ? Math.min(1, job.work / Math.max(1, job.workRequired)) : 1;
        skeleton.setVisible(labour < 1);
        const fraction = Math.max(0, (labour - 0.15) / 0.85);
        const shown = Math.round(h * fraction);
        const revealed = Math.round(image.height * fraction);
        image.setVisible(shown > 0).setCrop(0, image.height - revealed, image.width, revealed).setAlpha(1).clearTint();
        // Light scaffolding poles while work goes on.
        g.lineStyle(1, 0xa8733a, 0.8);
        for (let d = 1; d < w; d += 9) g.lineBetween(x + d + 0.5, y + h - shown - 2, x + d + 0.5, y + h - 1);
        break;
      }
      case 'operating': {
        image.setVisible(true).setCrop().setAlpha(1);
        // Wear shows as darkening below half condition.
        const wear = Math.max(0, 50 - b.condition) / 50;
        if (wear > 0) {
          const v = Math.round(255 * (1 - 0.45 * wear));
          image.setTint((v << 16) | (v << 8) | v);
        } else {
          image.clearTint();
        }
        if (b.condition <= 0) {
          g.lineStyle(1, 0xc0394a, 0.9);
          g.lineBetween(x + 2, y + 2, x + w - 2, y + h - 2);
          g.lineBetween(x + w - 2, y + 2, x + 2, y + h - 2);
        }
        if (job?.kind === 'upgrade' || job?.kind === 'demolish') {
          // Scaffolding round the building while builders work on it; a
          // building being pulled down fades as it comes apart.
          if (job.kind === 'demolish') image.setAlpha(1 - 0.6 * constructionProgress(job));
          g.lineStyle(1, job.kind === 'upgrade' ? 0xa8733a : 0x8a7a6a, 0.9);
          for (let d = 1; d < w; d += 9) g.lineBetween(x + d + 0.5, y + 2, x + d + 0.5, y + h - 1);
          g.lineBetween(x + 1, y + h / 2, x + w - 1, y + h / 2);
        }
        break;
      }
    }

    if (job) this.drawProgressBar(g, x, y, w, constructionProgress(job), BAR_COLOURS[job.kind]);
  }

  /** The life cycle in dimetric: overlays follow the footprint's diamond. */
  private redrawIso(b: DeepReadonly<Building>, sprite: BuildingSprite): void {
    const { image, skeleton, overlay: g } = sprite;
    const corners = this.projection.footprintCorners(b.x, b.y, b.width, b.height);
    const [n, e, s, w] = corners;
    const job = b.construction;
    const art = this.isoArt.get(image.texture.key);
    const hasArt = !this.atlas || sprite.bakedLook !== null;
    const drawShadow = (): void => {
      if (this.atlas) {
        if (sprite.bakedLook && this.atlas.apply(skeleton, sprite.bakedLook.shadow)) skeleton.setVisible(true).setAlpha(0.48);
      } else {
        skeleton.setTexture(this.isoShadowTexture(b, image.texture.key)).setVisible(true).setAlpha(buildingAsset(b.type).shadow?.alpha ?? 0.3);
        this.anchor(skeleton);
      }
    };
    g.clear();
    skeleton.setVisible(false);
    const diamondPath = (inset: number): Phaser.Math.Vector2[] => {
      const cx = (n.x + s.x) / 2;
      const cy = (n.y + s.y) / 2;
      return corners.map((p) => ({ x: cx + (p.x - cx) * (1 - inset), y: cy + (p.y - cy) * (1 - inset) }) as Phaser.Math.Vector2);
    };

    switch (b.stage) {
      case 'planned':
        image.setVisible(false);
        g.lineStyle(2, 0xfff4d6, 0.9);
        g.strokePoints(diamondPath(0), true);
        return;
      case 'site_reserved':
      case 'supplying': {
        image.setVisible(false);
        g.fillStyle(0x8f7a50, 0.55);
        g.fillPoints(diamondPath(0.04), true);
        g.lineStyle(2, 0xd8c49a, 0.9);
        g.strokePoints(diamondPath(0.08), true);
        g.fillStyle(0x5a3a22, 1);
        for (const p of diamondPath(0.08)) g.fillRect(p.x - 2, p.y - 10, 4, 12);
        if (job) {
          // Piles along the front (south-west) edge.
          let k = 0;
          for (const good of ALL_GOODS) {
            const need = job.required[good] ?? 0;
            if (need <= 0) continue;
            const have = Math.min(need, job.delivered[good] ?? 0);
            const t = 0.2 + k * 0.2;
            if (t > 0.85) break;
            const px = w.x + (s.x - w.x) * t;
            const py = w.y + (s.y - w.y) * t - 10;
            const blocks = Math.ceil((have / need) * 6);
            g.fillStyle(0x2a1d12, 0.5);
            g.fillEllipse(px, py + 4, 26, 10);
            g.fillStyle(PILE_COLOURS[good] ?? 0xffffff, 1);
            for (let q = 0; q < blocks; q++) g.fillRect(px - 9 + (q % 3) * 6, py - (q >= 3 ? 5 : 0), 5, 5);
            k++;
          }
        }
        break;
      }
      case 'constructing':
      case 'complete': {
        // Frame, then walls, then the roof going on.
        image.setVisible(hasArt).setCrop().setAlpha(1).clearTint();
        drawShadow();
        if (this.isoStage(b) !== 'complete') {
          g.lineStyle(2, 0xa8733a, 0.8);
          const rise = Math.min(art?.rise ?? 60, 70);
          for (const p of [w, s]) g.lineBetween(p.x, p.y, p.x, p.y - rise * 0.6);
        }
        break;
      }
      case 'operating': {
        image.setVisible(hasArt).setCrop().setAlpha(1);
        drawShadow();
        const wear = Math.max(0, 50 - b.condition) / 50;
        if (wear > 0) {
          const v = Math.round(255 * (1 - 0.45 * wear));
          image.setTint((v << 16) | (v << 8) | v);
        } else {
          image.clearTint();
        }
        if (b.condition <= 0) {
          g.lineStyle(3, 0xc0394a, 0.9);
          g.lineBetween(n.x, n.y, s.x, s.y);
          g.lineBetween(w.x, w.y, e.x, e.y);
        }
        if (job?.kind === 'upgrade' || job?.kind === 'demolish') {
          // Scaffolding poles at the front corners with a ledger between them;
          // a building being pulled down fades as it comes apart.
          if (job.kind === 'demolish') image.setAlpha(1 - 0.6 * constructionProgress(job));
          const rise = Math.min(art?.rise ?? 60, 70) * 0.7;
          g.lineStyle(2, job.kind === 'upgrade' ? 0xa8733a : 0x8a7a6a, 0.9);
          for (const p of [w, s, e]) g.lineBetween(p.x, p.y, p.x, p.y - rise);
          g.lineBetween(w.x, w.y - rise * 0.55, s.x, s.y - rise * 0.55);
          g.lineBetween(s.x, s.y - rise * 0.55, e.x, e.y - rise * 0.55);
        }
        break;
      }
    }
    if (!hasArt && (b.stage === 'constructing' || b.stage === 'complete' || b.stage === 'operating')) {
      g.lineStyle(2, 0xd8c49a, 0.65);
      g.strokePoints(diamondPath(0.08), true);
    }
    if (job) {
      const barW = Math.max(48, (e.x - w.x) * 0.5);
      const top = n.y - (art?.rise ?? 60) - 6;
      g.fillStyle(0x1a120a, 0.85);
      g.fillRect(n.x - barW / 2 - 2, top - 2, barW + 4, 8);
      g.fillStyle(BAR_COLOURS[job.kind], 1);
      g.fillRect(n.x - barW / 2, top, Math.max(2, Math.round(barW * constructionProgress(job))), 4);
    }
  }

  /** Small piles of each material, filled as it arrives. */
  private drawPiles(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    required: Record<string, number>,
    delivered: Record<string, number>,
  ): void {
    let px = x + 4;
    const py = y + h - 6;
    for (const good of ALL_GOODS) {
      const need = required[good] ?? 0;
      if (need <= 0) continue;
      const have = Math.min(need, delivered[good] ?? 0);
      const blocks = Math.ceil((have / need) * 6);
      g.fillStyle(0x2a1d12, 0.5);
      g.fillRect(px - 1, py - 1, 8, 5);
      g.fillStyle(PILE_COLOURS[good] ?? 0xffffff, 1);
      for (let n = 0; n < blocks; n++) g.fillRect(px + (n % 3) * 2 + (n >= 3 ? 1 : 0), py + (n >= 3 ? -2 : 1), 2, 2);
      px += 10;
      if (px > x + w - 8) break;
    }
  }

  private drawProgressBar(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, progress: number, colour: number): void {
    const barW = Math.max(12, w - 4);
    const bx = x + (w - barW) / 2;
    const by = y - 4;
    g.fillStyle(0x1a120a, 0.85);
    g.fillRect(bx - 1, by - 1, barW + 2, 4);
    g.fillStyle(colour, 1);
    g.fillRect(bx, by, Math.max(1, Math.round(barW * progress)), 2);
  }
}

/** Progress bar colour by kind of work: building gold, repair blue, upgrade green, demolition red. */
const BAR_COLOURS: Readonly<Record<NonNullable<Building['construction']>['kind'], number>> = { build: 0xd4a645, repair: 0x3a6ea8, upgrade: 0x6aa84f, demolish: 0xc0394a };

/** Dimetric depth band for a sort key (tile x + y): above the ground layers (0–1), below markers (20+). */
export function isoDepth(key: number): number {
  return 2 + key * 0.01;
}

/** What determines the drawing: stage, progress in 2 % steps, materials, wear. */
function stateKey(b: DeepReadonly<Building>): string {
  const job = b.construction;
  const progress = job ? Math.round(constructionProgress(job) * 50) : -1;
  const materials = job ? ALL_GOODS.map((g) => Math.floor(job.delivered[g])).join('.') : '';
  return `${b.stage}|${job?.kind ?? ''}|${progress}|${materials}|${Math.round(b.condition / 5)}`;
}
