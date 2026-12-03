import type Phaser from 'phaser';
import { ALL_ACTIVITIES, type Citizen } from '../../engine';
import { COLOURS } from '../palette';
import type { Projection } from '../projection';
import type { DeepReadonly, WorldView } from '../view/WorldView';
import { CITIZEN_H, CITIZEN_W, FRAME_ORDER, createCitizenSheets, frameName } from '../tiles/citizens';
import { ICON_SIZE, createActivityIconsCanvas } from '../tiles/tileset';
import { appearanceOf, poseFor, poseFrame } from '../visual/rules';

const GOOD_COLOURS: Record<string, number> = { food: 0xc0394a, wood: 0x8a5a2a, stone: 0xb5b0a8, firewood: 0x9a6a34, tools: 0x6e6660 };
/** Activity bubbles appear at this zoom and closer (and always for the observed citizen). */
const ICON_ZOOM = 2.2;

interface CitizenSprite {
  body: Phaser.GameObjects.Image;
  hair: Phaser.GameObjects.Image;
  cargo: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image;
  /** Body and hair rows in the sheets (from the citizen's appearance). */
  bodyRow: number;
  hairRow: number;
  /** Faces left? Kept while standing still. */
  left: boolean;
  /** Stagger so neighbours don't animate in lockstep. */
  phase: number;
  occupation: string;
}

/**
 * Draws citizens as small animated figures (read-only): walking, carrying,
 * chopping, mining, farming, gathering, building, eating, resting and more,
 * facing the way they move, dressed by trade, with what they carry and an
 * activity bubble when zoomed in. Plus a highlight and the remaining path
 * for the observed citizen.
 */
export class CitizenRenderer {
  private readonly sprites = new Map<number, CitizenSprite>();
  /** Sprites of citizens who died or left, kept for reuse instead of destroyed. */
  private readonly pool: CitizenSprite[] = [];
  /** Citizens drawn last frame (in view), for the debug overlay. */
  drawn = 0;
  private readonly selection: Phaser.GameObjects.Graphics;
  private readonly sheets: ReturnType<typeof createCitizenSheets>;

  /** Figure scale: 1 top-down; larger on the dimetric map's 128 × 64 tiles (placeholder art until graphics Phase 06). */
  private readonly figure: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly simulation: WorldView,
    private readonly projection: Projection,
    /** Dimetric: the depth a figure at a point must exceed to stand in front of nearby buildings. */
    private readonly frontDepthAt: ((tx: number, ty: number) => number) | null = null,
  ) {
    this.figure = projection.id === 'dimetric' ? 2.75 : 1;
    const { canvas, offsets } = createActivityIconsCanvas(ALL_ACTIVITIES);
    const texture = scene.textures.addCanvas('activity-icons', canvas);
    if (!texture) throw new Error('Failed to create activity icons');
    for (const [activity, x] of offsets) texture.add(activity, 0, x, 0, ICON_SIZE, ICON_SIZE);

    this.sheets = createCitizenSheets();
    this.registerSheet('citizen-bodies', this.sheets.bodies);
    this.registerSheet('citizen-hair', this.sheets.hair);
    this.selection = scene.add.graphics().setDepth(9);
  }

  /** Frames named `row:pose-frame` for every row of a sheet. */
  private registerSheet(key: string, canvas: HTMLCanvasElement): void {
    const texture = this.scene.textures.addCanvas(key, canvas);
    if (!texture) throw new Error(`Failed to create ${key}`);
    const rows = canvas.height / CITIZEN_H;
    for (let row = 0; row < rows; row++) {
      FRAME_ORDER.forEach(([pose, f], col) => texture.add(`${row}:${frameName(pose, f)}`, 0, col * CITIZEN_W, row * CITIZEN_H, CITIZEN_W, CITIZEN_H));
    }
  }

  /** Interpolated world-pixel position of a citizen (their tile-space point, projected). */
  positionOf(c: DeepReadonly<Citizen>, alpha: number): { x: number; y: number } {
    return this.projection.tileToWorld(c.prevX + (c.x - c.prevX) * alpha, c.prevY + (c.y - c.prevY) * alpha);
  }

  update(selectedId: number | null): void {
    const alpha = this.simulation.clock.alpha;
    const now = this.scene.time.now;
    const cam = this.scene.cameras.main;
    const zoom = cam.zoom;
    // Only citizens in (or just outside) the view are posed and drawn.
    const view = cam.worldView;
    const margin = 24 * this.figure;
    const x0 = view.x - margin;
    const y0 = view.y - margin;
    const x1 = view.right + margin;
    const y1 = view.bottom + margin;
    const alive = new Set<number>();
    let drawn = 0;

    for (const c of this.simulation.state.citizens) {
      alive.add(c.id);
      const { x: px, y: py } = this.projection.tileToWorld(c.x, c.y);
      if ((px < x0 || px > x1 || py < y0 || py > y1) && c.id !== selectedId) {
        const off = this.sprites.get(c.id);
        if (off?.body.visible) this.hide(off);
        continue;
      }
      drawn++;
      const sprite = this.sprites.get(c.id) ?? this.create(c);
      if (!sprite.body.visible) {
        sprite.body.setVisible(true);
        sprite.hair.setVisible(true);
      }
      if (sprite.occupation !== c.occupation) this.dress(c, sprite);
      const { x, y } = this.positionOf(c, alpha);
      const dx = c.x - c.prevX;
      const moving = Math.abs(dx) + Math.abs(c.y - c.prevY) > 1e-4;
      if (Math.abs(dx) > 1e-4) sprite.left = dx < 0;
      const carrying = c.inventory.good !== null && c.inventory.amount > 0;
      const pose = poseFor({ activity: c.activity, phase: c.action.phase, carrying, sick: c.sickTicks > 0 }, moving);
      const frame = frameName(pose, poseFrame(pose, now, sprite.phase));
      const k = this.figure;
      const scale = (c.age < 16 ? 0.75 : 1) * k;
      // Feet a little below the citizen's point, so the figure stands on its tile.
      const feet = k === 1 ? 4 : 2 * k;
      sprite.body.setPosition(x, y + feet).setFrame(`${sprite.bodyRow}:${frame}`).setFlipX(sprite.left).setScale(scale);
      sprite.hair.setPosition(x, y + feet).setFrame(`${sprite.hairRow}:${frame}`).setFlipX(sprite.left).setScale(scale);
      sprite.cargo.setVisible(carrying && pose === 'carry').setPosition(x + (sprite.left ? 2 : -2) * k, y - 4 * scale).setScale(k);
      if (carrying && c.inventory.good) sprite.cargo.setFillStyle(GOOD_COLOURS[c.inventory.good] ?? 0xffffff);
      if (k !== 1) this.sortIso(sprite, c.prevX + (c.x - c.prevX) * alpha, c.prevY + (c.y - c.prevY) * alpha, c.id);
      const showIcon = zoom * k >= ICON_ZOOM || c.id === selectedId;
      sprite.icon.setVisible(showIcon);
      if (showIcon) sprite.icon.setPosition(x, y + feet - (CITIZEN_H + 6) * scale).setFrame(c.activity).setScale(k);
    }

    // Citizens who are gone return their sprites to the pool.
    for (const [id, sprite] of this.sprites) {
      if (alive.has(id)) continue;
      this.hide(sprite);
      this.pool.push(sprite);
      this.sprites.delete(id);
    }
    this.drawn = drawn;

    this.drawSelection(selectedId, alpha);
  }

  /** Dimetric draw order: by x + y like buildings, but always in front of a building whose walls the figure stands before. */
  private sortIso(sprite: CitizenSprite, tx: number, ty: number, id: number): void {
    let depth = 2 + (tx + ty) * 0.01 + id * 1e-8;
    const front = this.frontDepthAt?.(tx, ty) ?? 0;
    if (depth <= front) depth = front + 1e-6 + id * 1e-9;
    sprite.body.setDepth(depth);
    sprite.hair.setDepth(depth + 2e-9);
    sprite.cargo.setDepth(depth + 4e-9);
    sprite.icon.setDepth(24);
  }

  /** Citizen nearest to a world-pixel point within `radius` pixels, if any. */
  pick(worldX: number, worldY: number, radius: number): number | null {
    const alpha = this.simulation.clock.alpha;
    let best: number | null = null;
    let bestD = radius * radius;
    for (const c of this.simulation.state.citizens) {
      const p = this.positionOf(c, alpha);
      // The figure stands above its point; accept clicks on the body and the bubble.
      const k = this.figure;
      const d = Math.min((p.x - worldX) ** 2 + (p.y - worldY) ** 2, (p.x - worldX) ** 2 + (p.y - 6 * k - worldY) ** 2, (p.x - worldX) ** 2 + (p.y - 18 * k - worldY) ** 2);
      if (d < bestD) {
        bestD = d;
        best = c.id;
      }
    }
    return best;
  }

  private hide(sprite: CitizenSprite): void {
    sprite.body.setVisible(false);
    sprite.hair.setVisible(false);
    sprite.cargo.setVisible(false);
    sprite.icon.setVisible(false);
  }

  private create(c: Citizen): CitizenSprite {
    const reused = this.pool.pop();
    if (reused) {
      reused.left = (c.id & 1) === 1;
      reused.phase = ((c.id * 37) % 100) / 100;
      reused.body.setVisible(true);
      reused.hair.setVisible(true);
      this.dress(c, reused);
      this.sprites.set(c.id, reused);
      return reused;
    }
    const body = this.scene.add.image(0, 0, 'citizen-bodies', `0:${frameName('idle', 0)}`).setOrigin(0.5, 1).setDepth(10);
    const hair = this.scene.add.image(0, 0, 'citizen-hair', `0:${frameName('idle', 0)}`).setOrigin(0.5, 1).setDepth(10.1);
    const cargo = this.scene.add.rectangle(0, 0, 3, 3, 0xffffff).setStrokeStyle(1, COLOURS.citizenOutline).setDepth(11);
    const icon = this.scene.add.image(0, 0, 'activity-icons', 'idle').setDepth(12);
    const sprite: CitizenSprite = { body, hair, cargo, icon, bodyRow: 0, hairRow: 0, left: (c.id & 1) === 1, phase: ((c.id * 37) % 100) / 100, occupation: '' };
    this.dress(c, sprite);
    this.sprites.set(c.id, sprite);
    return sprite;
  }

  private dress(c: Citizen, sprite: CitizenSprite): void {
    const look = appearanceOf(c);
    sprite.bodyRow = this.sheets.bodyRow(look.tunic, look.skin);
    sprite.hairRow = this.sheets.hairRow(look.hair, look.longHair);
    sprite.occupation = c.occupation;
  }

  private drawSelection(selectedId: number | null, alpha: number): void {
    const g = this.selection;
    g.clear();
    const c = this.simulation.state.citizens.find((x) => x.id === selectedId);
    if (!c) return;
    const { x, y } = this.positionOf(c, alpha);
    const { width } = this.simulation.state.world;
    const k = this.figure;

    // Remaining path.
    if (c.path && c.path.index < c.path.tiles.length) {
      g.lineStyle(1, 0xffd34a, 0.8);
      g.beginPath();
      g.moveTo(x, y);
      for (let k = c.path.index; k < c.path.tiles.length; k++) {
        const t = c.path.tiles[k] as number;
        const p = this.projection.tileToWorld((t % width) + 0.5, Math.floor(t / width) + 0.5);
        g.lineTo(p.x, p.y);
      }
      g.strokePath();
    }
    // Target marker.
    if (c.action.phase !== 'done' && c.action.targetX >= 0) {
      g.lineStyle(k, 0xffd34a, 1);
      if (k === 1) {
        const r = this.projection.footprintBounds(c.action.targetX, c.action.targetY, 1, 1);
        g.strokeRect(r.x + 1, r.y + 1, r.width - 2, r.height - 2);
      } else {
        g.strokePoints(this.projection.footprintCorners(c.action.targetX, c.action.targetY, 1, 1) as unknown as Phaser.Math.Vector2[], true);
      }
    }
    g.lineStyle(1.5 * k, 0xffd34a, 1);
    g.strokeEllipse(x, y + 3 * k, 12 * k, 6 * k);
  }
}
