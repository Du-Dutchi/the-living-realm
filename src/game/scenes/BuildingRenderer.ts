import type Phaser from 'phaser';
import { ALL_GOODS, BuildingType, constructionProgress, tickToCalendar, type Building } from '../../engine';
import type { Projection } from '../projection';
import type { DeepReadonly, WorldView } from '../view/WorldView';
import { buildingTextureKey, createBuildingCanvas, createSkeletonCanvas } from '../tiles/buildings';
import { cropStage, tierForBuilding, type ArchitectureTier, type CropStage } from '../visual/rules';

interface BuildingSprite {
  image: Phaser.GameObjects.Image;
  /** Timber frame shown while the building rises. */
  skeleton: Phaser.GameObjects.Image;
  /** Site markings, material piles, scaffolding and progress bar. */
  overlay: Phaser.GameObjects.Graphics;
  /** Last drawn state; redraw only when it changes. */
  key: string;
  /** What the stage wants shown (before culling to the camera). */
  wantImage: boolean;
  wantSkeleton: boolean;
  inView: boolean;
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
  ) {}

  /** Texture for a type in a style (and crop stage), painted the first time it is needed. */
  private texture(type: BuildingType, tier: ArchitectureTier, crop?: CropStage): string {
    const key = buildingTextureKey(type, tier, crop);
    if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, createBuildingCanvas(type, tier, crop ?? 'green'));
    return key;
  }

  private skeletonTexture(type: BuildingType): string {
    const key = `skeleton-${type}`;
    if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, createSkeletonCanvas(type));
    return key;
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
    for (const b of buildings) {
      alive.add(b.id);
      const sprite = this.sprites.get(b.id) ?? this.create(b);
      const tier = tierForBuilding(b.completedTick, progress.ageTicks, progress.age);
      const farm = b.type === BuildingType.Farm;
      const key = `${stateKey(b)}|${tier}|${farm ? crop : ''}`;
      // Camera culling: buildings off screen are hidden (their state is still tracked).
      const fb = this.projection.footprintBounds(b.x, b.y, b.width, b.height);
      const inView = view.x < fb.x + fb.width + 8 && view.right > fb.x - 8 && view.y < fb.y + fb.height + 8 && view.bottom > fb.y - 8;
      if (inView) drawn++;
      if (key !== sprite.key) {
        sprite.key = key;
        sprite.image.setTexture(this.texture(b.type, tier, farm ? crop : undefined));
        this.redraw(b, sprite);
        sprite.wantImage = sprite.image.visible;
        sprite.wantSkeleton = sprite.skeleton.visible;
        sprite.inView = true;
      }
      if (inView !== sprite.inView || !inView) {
        sprite.inView = inView;
        sprite.image.setVisible(inView && sprite.wantImage);
        sprite.skeleton.setVisible(inView && sprite.wantSkeleton);
        sprite.overlay.setVisible(inView);
      }
    }
    this.drawn = drawn;
    for (const [id, sprite] of this.sprites) {
      if (alive.has(id)) continue;
      sprite.image.destroy();
      sprite.skeleton.destroy();
      sprite.overlay.destroy();
      this.sprites.delete(id);
    }
  }

  private create(b: DeepReadonly<Building>): BuildingSprite {
    const at = this.projection.tileToWorld(b.x, b.y);
    const skeleton = this.scene.add
      .image(at.x, at.y, this.skeletonTexture(b.type))
      .setOrigin(0, 0)
      .setDepth(4.9)
      .setVisible(false);
    const image = this.scene.add.image(at.x, at.y, this.texture(b.type, 0)).setOrigin(0, 0).setDepth(5);
    const overlay = this.scene.add.graphics().setDepth(6);
    const sprite: BuildingSprite = { image, skeleton, overlay, key: '', wantImage: true, wantSkeleton: false, inView: true };
    this.sprites.set(b.id, sprite);
    return sprite;
  }

  private redraw(b: DeepReadonly<Building>, sprite: BuildingSprite): void {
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
        const shown = Math.round(h * Math.max(0, (labour - 0.15) / 0.85));
        image.setVisible(shown > 0).setCrop(0, h - shown, w, shown).setAlpha(1).clearTint();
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
        break;
      }
    }

    if (job) this.drawProgressBar(g, x, y, w, constructionProgress(job), job.kind === 'repair');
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

  private drawProgressBar(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, progress: number, repair: boolean): void {
    const barW = Math.max(12, w - 4);
    const bx = x + (w - barW) / 2;
    const by = y - 4;
    g.fillStyle(0x1a120a, 0.85);
    g.fillRect(bx - 1, by - 1, barW + 2, 4);
    g.fillStyle(repair ? 0x3a6ea8 : 0xd4a645, 1);
    g.fillRect(bx, by, Math.max(1, Math.round(barW * progress)), 2);
  }
}

/** What determines the drawing: stage, progress in 2 % steps, materials, wear. */
function stateKey(b: DeepReadonly<Building>): string {
  const job = b.construction;
  const progress = job ? Math.round(constructionProgress(job) * 50) : -1;
  const materials = job ? ALL_GOODS.map((g) => Math.floor(job.delivered[g])).join('.') : '';
  return `${b.stage}|${progress}|${materials}|${Math.round(b.condition / 5)}`;
}
