import type Phaser from 'phaser';
import { ALL_ACTIVITIES, type Citizen } from '../../engine';
import { citizenOutfit, outfitColour, outfitSheet, type CitizenOutfit } from '../art/iso/clothing';
import { FIG_H, FIG_OX, FIG_OY, FIG_RES, FIG_W, figureFrameName, isoPoseFrames, paintFigureSheet } from '../art/iso/figures';
import { FIGURE_HEIGHT, facingOf, figureDetail, hatFor, paintedFacing, strideFrame, type CargoGood } from '../art/iso/rig';
import { pilotAnimationPhase, type PilotAtlas } from '../art/sprites/pilotAtlas';
import { COLOURS } from '../palette';
import type { Projection } from '../projection';
import { renderStats } from '../renderStats';
import type { DeepReadonly, WorldView } from '../view/WorldView';
import { CITIZEN_H, CITIZEN_W, FRAME_ORDER, createCitizenSheets, frameName } from '../tiles/citizens';
import { ICON_SIZE, createActivityIconsCanvas } from '../tiles/tileset';
import { HAIRS, SKINS, appearanceOf, fieldSpot, isIndoors, poseFor, poseFrame, strikeFrame, type Pose } from '../visual/rules';

const GOOD_COLOURS: Record<string, number> = { food: 0xc0394a, wood: 0x8a5a2a, stone: 0xb5b0a8, firewood: 0x9a6a34, tools: 0x6e6660, remains: 0x983f4b };

interface StrikePose {
  readonly frame: number;
  readonly target: { readonly x: number; readonly y: number };
}
/** Activity bubbles appear at this zoom and closer (and always for the observed citizen). */
const ICON_ZOOM = 2.2;
/** An adult stands about 30 world px in the dimetric view. */
const ISO_FIGURE_SCALE = 0.82;

/** The dimetric figure's layers, bottom to top. */
interface IsoLayers {
  gear: Phaser.GameObjects.Image;
  skin: Phaser.GameObjects.Image;
  cloth: Phaser.GameObjects.Image;
  trim: Phaser.GameObjects.Image;
  cargo: Phaser.GameObjects.Image;
  hair: Phaser.GameObjects.Image;
  hat: Phaser.GameObjects.Image;
}

interface CitizenSprite {
  /** Classic view: body, hair and a cargo square (null in the dimetric view). */
  body: Phaser.GameObjects.Image | null;
  hair: Phaser.GameObjects.Image | null;
  cargo: Phaser.GameObjects.Rectangle | null;
  /** Dimetric view: the layered figure (null in the classic view). */
  iso: IsoLayers | null;
  /** Dimetric: the occupational hat, if any. */
  hat: string | null;
  outfit: CitizenOutfit | null;
  tradeTunic: number;
  icon: Phaser.GameObjects.Image;
  /** Body and hair rows in the classic sheets (from the citizen's appearance). */
  bodyRow: number;
  hairRow: number;
  /** Classic: faces left? Kept while standing still. */
  left: boolean;
  /** Dimetric: facing 0..7 (S, SE, E, NE, N, NW, W, SW), kept while standing still. */
  facing: number;
  /** Dimetric: distance walked (tiles); it drives the stride, so feet don't slide. */
  walked: number;
  lastTx: number;
  lastTy: number;
  /** Stagger so neighbours don't animate in lockstep. */
  phase: number;
  occupation: string;
  visible: boolean;
  /** Dimetric: the frame, mirroring, size and layers last shown, and the depth last set. */
  look: string;
  depth: number;
  pilot?: { body: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image };
}

/**
 * Draws citizens (read-only) as animated figures: walking, carrying what
 * they actually hold, chopping, mining, farming, gathering, building,
 * eating, studying, resting and more. They face the way they move or the
 * work in front of them, dress by trade, and show an activity bubble when
 * zoomed in. The observed citizen also gets a highlight and their
 * remaining path.
 *
 * - Classic view: 16 px sprites, mirrored for left.
 * - Dimetric view (graphics Phase 06): layered figures from
 *   `art/iso/figures.ts`, in 8 facings, tinted per citizen. They are sorted
 *   among the buildings, stride by distance walked, and simplify when far
 *   away.
 */
export class CitizenRenderer {
  private readonly sprites = new Map<number, CitizenSprite>();
  /** Sprites of citizens who died or left, kept for reuse instead of destroyed. */
  private readonly pool: CitizenSprite[] = [];
  /** Citizens drawn last frame (in view), for the debug overlay. */
  drawn = 0;
  private readonly selection: Phaser.GameObjects.Graphics;
  private readonly sheets: ReturnType<typeof createCitizenSheets> | null = null;
  private readonly isoView: boolean;
  private pilotDrawn = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly simulation: WorldView,
    private readonly projection: Projection,
    /** Dimetric: the depth a figure at a point must exceed to stand in front of nearby buildings. */
    private readonly frontDepthAt: ((tx: number, ty: number) => number) | null = null,
    private readonly pilot: PilotAtlas | null = null,
  ) {
    this.isoView = projection.id === 'dimetric';
    const { canvas, offsets } = createActivityIconsCanvas(ALL_ACTIVITIES);
    const texture = scene.textures.addCanvas('activity-icons', canvas);
    if (!texture) throw new Error('Failed to create activity icons');
    for (const [activity, x] of offsets) texture.add(activity, 0, x, 0, ICON_SIZE, ICON_SIZE);

    if (this.isoView) {
      // The base layers now; long hair, hats and loads when someone first needs them.
      for (const id of ['gear', 'skin', 'cloth', 'hair-short', 'cargo-food']) this.sheet(id);
    } else {
      this.sheets = createCitizenSheets();
      this.registerSheet('citizen-bodies', this.sheets.bodies);
      this.registerSheet('citizen-hair', this.sheets.hair);
    }
    this.selection = scene.add.graphics().setDepth(9);
  }

  /** Texture key of a dimetric figure sheet, painted and uploaded on first use. */
  private sheet(id: string): string {
    const key = `figure-${id}`;
    if (this.scene.textures.exists(key)) return key;
    const t0 = performance.now();
    const sheet = paintFigureSheet(id);
    const tex = this.scene.textures.addCanvas(key, sheet.canvas);
    if (!tex) throw new Error(`Failed to create ${key}`);
    for (const [name, [x, y]] of sheet.frames) tex.add(name, 0, x, y, sheet.frameW, sheet.frameH);
    renderStats.figurePaintMs += Math.round(performance.now() - t0);
    renderStats.figureSheets++;
    return key;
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
    const t = this.tilePointOf(c, alpha);
    return this.projection.tileToWorld(t.x, t.y);
  }

  /** Where a citizen is drawn in tile space: a farmer at work is out among the crops rather than at the field's door. */
  private tilePointOf(c: DeepReadonly<Citizen>, alpha: number, aheadMs = 0): { x: number; y: number } {
    const x = c.prevX + (c.x - c.prevX) * alpha;
    const y = c.prevY + (c.y - c.prevY) * alpha;
    if (c.activity !== 'farming' || c.action.phase !== 'working' || c.action.buildingId === null) return { x, y };
    const farm = this.simulation.state.buildings.find((b) => b.id === c.action.buildingId);
    return farm && farm.type === 'farm' ? fieldSpot(farm, c.id, this.scene.time.now + aheadMs) : { x, y };
  }

  update(selectedId: number | null): void {
    const t0 = performance.now();
    const alpha = this.simulation.clock.alpha;
    const now = this.scene.time.now;
    const cam = this.scene.cameras.main;
    const zoom = cam.zoom;
    // Only citizens in (or just outside) the view are posed and drawn.
    const view = cam.worldView;
    const margin = this.isoView ? 48 : 24;
    const x0 = view.x - margin;
    const y0 = view.y - margin;
    const x1 = view.right + margin;
    const y1 = view.bottom + margin;
    const alive = new Set<number>();
    let drawn = 0;
    this.pilotDrawn = 0;
    // Far away the dimetric figures drop hair and hats and hold work poses still.
    const detail = figureDetail(FIGURE_HEIGHT * ISO_FIGURE_SCALE * zoom);
    const iconsByZoom = zoom * (this.isoView ? 2.75 : 1) >= ICON_ZOOM;

    const mapWidth = this.simulation.state.world.width;
    // The doors of finished buildings: someone eating, sleeping or working inside is out of sight.
    const doors = new Set<number>();
    for (const b of this.simulation.state.buildings) {
      if (b.access && (b.stage === 'complete' || b.stage === 'operating')) doors.add(b.access.y * mapWidth + b.access.x);
    }
    for (const c of this.simulation.state.citizens) {
      alive.add(c.id);
      const { x: px, y: py } = this.projection.tileToWorld(c.x, c.y);
      // Out of view, or in the fog (which hides what goes on in it), unless the player follows this citizen.
      const outOfView = px < x0 || px > x1 || py < y0 || py > y1 || this.simulation.getTileVisibility(Math.floor(c.y) * mapWidth + Math.floor(c.x)) !== 'visible';
      const moving = Math.abs(c.x - c.prevX) + Math.abs(c.y - c.prevY) > 1e-4;
      const inside = isIndoors({ activity: c.activity, phase: c.action.phase }, moving, doors.has(Math.floor(c.y) * mapWidth + Math.floor(c.x)));
      if ((outOfView && c.id !== selectedId) || inside) {
        const off = this.sprites.get(c.id);
        if (off?.visible) this.hide(off);
        continue;
      }
      drawn++;
      const sprite = this.sprites.get(c.id) ?? this.create(c);
      if (sprite.occupation !== c.occupation) this.dress(c, sprite);
      sprite.visible = true;
      const cargo: CargoGood | null = c.action.salvage?.pickedAt != null ? 'remains' : c.inventory.amount > 0 ? c.inventory.good : null;
      const attack = c.activity === 'defending' ? this.simulation.state.redOnes.fighters.get(c.id)?.attack : undefined;
      const frame = attack ? strikeFrame(attack.tick, attack.releaseAt, this.simulation.clock.tick + alpha) : null;
      const strike = attack && frame !== null && !moving ? { frame, target: attack.target } : null;
      const pose = strike && attack ? attack.style : poseFor({ activity: c.activity, phase: c.action.phase, carrying: cargo !== null, sick: c.sickTicks > 0 }, moving);
      const showIcon = iconsByZoom || c.id === selectedId;
      if (sprite.iso) this.poseIso(c, sprite, sprite.iso, pose, moving, cargo, alpha, now, detail, showIcon, strike);
      else this.poseClassic(c, sprite, pose, cargo, alpha, now, showIcon, strike);
    }

    // Citizens who are gone return their sprites to the pool.
    for (const [id, sprite] of this.sprites) {
      if (alive.has(id)) continue;
      this.hide(sprite);
      this.pool.push(sprite);
      this.sprites.delete(id);
    }
    this.drawn = drawn;
    renderStats.renderedCitizens = this.pilotDrawn;

    this.drawSelection(selectedId, alpha);
    renderStats.citizenMs = performance.now() - t0;
  }

  private poseClassic(c: DeepReadonly<Citizen>, sprite: CitizenSprite, pose: Pose, good: CargoGood | null, alpha: number, now: number, showIcon: boolean, strike: StrikePose | null): void {
    const body = sprite.body as Phaser.GameObjects.Image;
    const hair = sprite.hair as Phaser.GameObjects.Image;
    const cargo = sprite.cargo as Phaser.GameObjects.Rectangle;
    body.setVisible(true);
    hair.setVisible(true);
    const { x, y } = this.positionOf(c, alpha);
    const dx = c.activity === 'farming' && c.action.phase === 'working' ? this.tilePointOf(c, alpha, 400).x - this.tilePointOf(c, alpha).x : c.x - c.prevX;
    if (strike) sprite.left = strike.target.x < c.x;
    else if (Math.abs(dx) > 1e-4) sprite.left = dx < 0;
    const frame = frameName(pose, strike?.frame ?? poseFrame(pose, now, sprite.phase));
    const scale = c.age < 16 ? 0.75 : 1;
    // Feet a little below the citizen's point, so the figure stands on its tile.
    body.setPosition(x, y + 4).setFrame(`${sprite.bodyRow}:${frame}`).setFlipX(sprite.left).setScale(scale);
    hair.setPosition(x, y + 4).setFrame(`${sprite.hairRow}:${frame}`).setFlipX(sprite.left).setScale(scale);
    cargo.setVisible(good !== null && pose === 'carry').setPosition(x + (sprite.left ? 2 : -2), y - 4 * scale);
    if (good) cargo.setFillStyle(GOOD_COLOURS[good] ?? 0xffffff);
    sprite.icon.setVisible(showIcon);
    if (showIcon) sprite.icon.setPosition(x, y + 4 - (CITIZEN_H + 6) * scale).setFrame(c.activity);
  }

  private poseIso(
    c: DeepReadonly<Citizen>,
    sprite: CitizenSprite,
    layers: IsoLayers,
    pose: Pose,
    moving: boolean,
    cargo: CargoGood | null,
    alpha: number,
    now: number,
    detail: 'full' | 'simple',
    showIcon: boolean,
    strike: StrikePose | null,
  ): void {
    const { x: tx, y: ty } = this.tilePointOf(c, alpha);
    // Stride by the ground actually covered (a jump of 2+ tiles is a teleport, not a step).
    const step = Math.hypot(tx - sprite.lastTx, ty - sprite.lastTy);
    if (step < 2) sprite.walked += step;
    sprite.lastTx = tx;
    sprite.lastTy = ty;
    // Face the way they walk; at work, face the work's tile when it is beside them.
    if (strike) sprite.facing = facingOf(strike.target.x - tx, strike.target.y - ty);
    else if (moving) sprite.facing = facingOf(c.x - c.prevX, c.y - c.prevY);
    else if (c.activity === 'farming' && c.action.phase === 'working') {
      // Working along the row: face the way the hoe is moving.
      const ahead = this.tilePointOf(c, alpha, 400);
      if (Math.abs(ahead.x - tx) > 1e-3) sprite.facing = facingOf(ahead.x - tx, 0);
    } else if (c.action.targetX >= 0 && c.action.phase === 'working') {
      const fx = c.action.targetX + 0.5 - tx;
      const fy = c.action.targetY + 0.5 - ty;
      if (fx * fx + fy * fy > 0.12) sprite.facing = facingOf(fx, fy);
    }
    const frames = isoPoseFrames(pose);
    const f = strike?.frame ?? (pose === 'walk' || pose === 'carry' ? strideFrame(sprite.walked + sprite.phase * 0.36, frames) : detail === 'simple' ? 0 : poseFrame(pose, now, sprite.phase));
    const { column, flip } = paintedFacing(sprite.facing);
    const name = figureFrameName(column, pose, f);
    const { x, y } = this.projection.tileToWorld(tx, ty);
    const age = c.age < 16 ? 0.75 : 1;
    const scale = (age * ISO_FIGURE_SCALE) / FIG_RES;
    const good = pose === 'carry' ? cargo : null;
    const full = detail === 'full';
    const militia = c.activity === 'defending' || this.simulation.state.redOnes.fighters.get(c.id)?.partyId != null;
    const pilot = this.pilot;
    const frame = pilot && c.occupation === 'woodcutter' && c.age >= 16 && c.sex === 'male' && !militia
      && (pose !== 'carry' || good === 'wood' || good === 'firewood')
      ? pilot.actor(pose, sprite.facing, pilotAnimationPhase(pose, now, sprite.walked, sprite.phase)) : null;
    if (frame && pilot) {
      if (!sprite.pilot) {
        sprite.pilot = {
          body: this.scene.add.image(x, y, '__DEFAULT').setVisible(false),
          shadow: this.scene.add.image(x, y, '__DEFAULT').setDepth(1.91).setVisible(false),
        };
      }
      const { body, shadow } = sprite.pilot;
      if (pilot.apply(body, frame)) {
        for (const image of Object.values(layers)) image.setVisible(false);
        sprite.look = '';
        this.sortIso(sprite, layers, tx, ty, c.id);
        body.setPosition(x, y).setDepth(sprite.depth).setVisible(true);
        shadow.setPosition(x, y).setVisible(pilot.apply(shadow, pilot.citizenShadow));
        sprite.icon.setVisible(showIcon);
        if (showIcon) sprite.icon.setPosition(x, y - 39).setFrame(c.activity).setScale(2);
        this.pilotDrawn++;
        return;
      }
    }
    sprite.pilot?.body.setVisible(false);
    sprite.pilot?.shadow.setVisible(false);
    const outfit = citizenOutfit(c, militia);
    if (outfit !== sprite.outfit) {
      sprite.outfit = outfit;
      sprite.look = '';
      layers.cloth.setTexture(this.sheet(outfitSheet(outfit)), name).setTint(tintOf(outfitColour(outfit, sprite.tradeTunic), 1.16));
      if (outfit === 'apron') layers.trim.setTexture(this.sheet('trim-apron'), name);
    }
    const showHat = full && sprite.hat !== null && !militia;
    // Frames, mirroring, scale and which layers show change far less often than positions: only touch them on change.
    const look = `${name}|${flip ? 1 : 0}|${age}|${good ?? ''}|${full ? sprite.hat ?? 1 : 0}`;
    const all = [layers.gear, layers.skin, layers.cloth, layers.trim, layers.cargo, layers.hair, layers.hat];
    if (look !== sprite.look) {
      sprite.look = look;
      const on = [true, true, true, outfit === 'apron', good !== null, full, showHat];
      if (good) layers.cargo.setTexture(this.sheet(`cargo-${good}`), name);
      all.forEach((img, k) => {
        if (!on[k]) {
          if (img.visible) img.setVisible(false);
          return;
        }
        if (img !== layers.cargo) img.setFrame(name);
        img.setVisible(true).setScale(scale).setFlipX(flip);
      });
    }
    for (const img of all) if (img.visible) img.setPosition(x, y);
    this.sortIso(sprite, layers, tx, ty, c.id);
    sprite.icon.setVisible(showIcon);
    if (showIcon) sprite.icon.setPosition(x, y - (FIGURE_HEIGHT + 10) * ISO_FIGURE_SCALE * age).setFrame(c.activity).setScale(2);
  }

  /** Dimetric draw order: by x + y like buildings, but always in front of a building whose walls the figure stands before. */
  private sortIso(sprite: CitizenSprite, layers: IsoLayers, tx: number, ty: number, id: number): void {
    let depth = 2 + (tx + ty) * 0.01 + id * 1e-8;
    const front = this.frontDepthAt?.(tx, ty) ?? 0;
    if (depth <= front) depth = front + 1e-6 + id * 1e-9;
    if (depth === sprite.depth) return;
    sprite.depth = depth;
    layers.gear.setDepth(depth);
    layers.skin.setDepth(depth + 1e-10);
    layers.cloth.setDepth(depth + 2e-10);
    layers.trim.setDepth(depth + 3e-10);
    layers.cargo.setDepth(depth + 4e-10);
    layers.hair.setDepth(depth + 5e-10);
    layers.hat.setDepth(depth + 6e-10);
    sprite.icon.setDepth(24);
  }

  /** Citizen nearest to a world-pixel point within `radius` pixels, if any. */
  pick(worldX: number, worldY: number, radius: number): number | null {
    const alpha = this.simulation.clock.alpha;
    let best: number | null = null;
    let bestD = radius * radius;
    // The figure stands above its point: accept clicks on the legs, body, head and the bubble.
    const heights = this.isoView ? [2, 10, 19, 28] : [0, 6, 18];
    for (const c of this.simulation.state.citizens) {
      const p = this.positionOf(c, alpha);
      for (const h of heights) {
        const d = (p.x - worldX) ** 2 + (p.y - h - worldY) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c.id;
        }
      }
    }
    return best;
  }

  private hide(sprite: CitizenSprite): void {
    sprite.visible = false;
    sprite.look = '';
    sprite.body?.setVisible(false);
    sprite.hair?.setVisible(false);
    sprite.cargo?.setVisible(false);
    if (sprite.iso) for (const img of Object.values(sprite.iso)) img.setVisible(false);
    sprite.pilot?.body.setVisible(false);
    sprite.pilot?.shadow.setVisible(false);
    sprite.icon.setVisible(false);
  }

  private create(c: DeepReadonly<Citizen>): CitizenSprite {
    const reused = this.pool.pop();
    if (reused) {
      reused.left = (c.id & 1) === 1;
      reused.facing = (c.id * 3) % 8;
      reused.phase = ((c.id * 37) % 100) / 100;
      reused.walked = 0;
      reused.lastTx = c.x;
      reused.lastTy = c.y;
      reused.look = '';
      reused.depth = -1;
      this.dress(c, reused);
      this.sprites.set(c.id, reused);
      return reused;
    }
    const icon = this.scene.add.image(0, 0, 'activity-icons', 'idle').setDepth(12).setVisible(false);
    const sprite: CitizenSprite = {
      body: null,
      hair: null,
      cargo: null,
      iso: null,
      hat: null,
      outfit: null,
      tradeTunic: 0,
      icon,
      bodyRow: 0,
      hairRow: 0,
      left: (c.id & 1) === 1,
      facing: (c.id * 3) % 8,
      walked: 0,
      lastTx: c.x,
      lastTy: c.y,
      phase: ((c.id * 37) % 100) / 100,
      occupation: '',
      visible: true,
      look: '',
      depth: -1,
    };
    if (this.isoView) {
      const layer = (key: string, pose: Pose = 'idle'): Phaser.GameObjects.Image =>
        this.scene.add
          .image(0, 0, key, figureFrameName(0, pose, 0))
          .setOrigin(FIG_OX / FIG_W, FIG_OY / FIG_H)
          .setVisible(false);
      sprite.iso = {
        gear: layer('figure-gear'),
        skin: layer('figure-skin'),
        cloth: layer('figure-cloth'),
        trim: layer('figure-cloth'),
        cargo: layer('figure-cargo-food', 'carry'),
        hair: layer('figure-hair-short'),
        hat: layer('figure-hair-short'),
      };
    } else {
      sprite.body = this.scene.add.image(0, 0, 'citizen-bodies', `0:${frameName('idle', 0)}`).setOrigin(0.5, 1).setDepth(10);
      sprite.hair = this.scene.add.image(0, 0, 'citizen-hair', `0:${frameName('idle', 0)}`).setOrigin(0.5, 1).setDepth(10.1);
      sprite.cargo = this.scene.add.rectangle(0, 0, 3, 3, 0xffffff).setStrokeStyle(1, COLOURS.citizenOutline).setDepth(11);
    }
    this.dress(c, sprite);
    this.sprites.set(c.id, sprite);
    return sprite;
  }

  private dress(c: DeepReadonly<Citizen>, sprite: CitizenSprite): void {
    const look = appearanceOf(c);
    sprite.occupation = c.occupation;
    if (sprite.iso) {
      sprite.look = ''; // textures may change: re-apply frames
      sprite.outfit = null;
      sprite.tradeTunic = look.tunic;
      // Grey layers are tinted; the tint is the lit colour, so the palette is brightened a little.
      sprite.iso.skin.setTint(tintOf(SKINS[look.skin] ?? '#f0d2a8', 1.04));
      sprite.iso.hair.setTexture(this.sheet(look.longHair ? 'hair-long' : 'hair-short')).setTint(tintOf(HAIRS[look.hair] ?? '#3a2412', 1.3));
      const hat = hatFor(c.occupation);
      sprite.hat = hat?.kind ?? null;
      if (hat) sprite.iso.hat.setTexture(this.sheet(`hat-${hat.kind}`)).setTint(hat.colour);
      return;
    }
    if (!this.sheets) return;
    sprite.bodyRow = this.sheets.bodyRow(look.tunic, look.skin);
    sprite.hairRow = this.sheets.hairRow(look.hair, look.longHair);
  }

  private drawSelection(selectedId: number | null, alpha: number): void {
    const g = this.selection;
    g.clear();
    const c = this.simulation.state.citizens.find((x) => x.id === selectedId);
    if (!c) return;
    const { x, y } = this.positionOf(c, alpha);
    const { width } = this.simulation.state.world;
    const k = this.isoView ? 2.75 : 1;

    // Remaining path.
    if (c.path && c.path.index < c.path.tiles.length) {
      g.lineStyle(this.isoView ? 2 : 1, 0xffd34a, 0.8);
      g.beginPath();
      g.moveTo(x, y);
      for (let n = c.path.index; n < c.path.tiles.length; n++) {
        const t = c.path.tiles[n] as number;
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
    if (this.isoView) {
      g.lineStyle(3, 0xffd34a, 1);
      g.strokeEllipse(x, y + 1, 26, 13);
    } else {
      g.lineStyle(1.5, 0xffd34a, 1);
      g.strokeEllipse(x, y + 3, 12, 6);
    }
  }
}

/** A '#rrggbb' colour as a Phaser tint, scaled by `f`. */
function tintOf(hex: string, f: number): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(v * f)));
  return (ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255);
}
