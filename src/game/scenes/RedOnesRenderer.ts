import type Phaser from 'phaser';
import type { Building, TilePoint } from '../../engine';
import type { DeepReadonly } from '../view/WorldView';
import { TOWER_BRAZIER_HEIGHT } from '../art/iso/buildings';
import type { Projection } from '../projection';
import type { WorldView } from '../view/WorldView';
import type { CitizenRenderer } from './CitizenRenderer';
import {
  corruptionHash, paintRedBugAtlas, paintRedOneAtlas, paintRootAtlas, paintScarAtlas, redOneVariant,
  REMAINS_FRAME, ROOT_CELL, ROOT_VARIANTS, SCAR_CELL, SCAR_FRAMES,
} from '../art/iso/corruption';
import { RED_CELL, RED_FACINGS, RED_FRAMES, RED_IDLE_FRAME, RED_ONE_ART, RED_STRIKE_FRAMES, redOneFacing, redOneFrame, type RedOneVariant } from '../art/iso/redOne';
import { RED_BUG_CELL, RED_BUG_SILHOUETTE } from '../art/iso/redBug';

interface EnemySprite {
  readonly image: Phaser.GameObjects.Image;
  readonly variant: RedOneVariant | null;
  position: TilePoint;
  previous: TilePoint;
  tick: number;
  facing: number;
  walked: number;
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const RED_TEXTURE = 'red-one-atlas';
const BUG_TEXTURE = 'red-bug-atlas';
const ROOT_TEXTURE = 'corruption-ground-atlas';
const SCAR_TEXTURE = 'scar-atlas';

function registerAtlas(scene: Phaser.Scene, key: string, paint: () => HTMLCanvasElement, width: number, height: number, columns: number, rows = 1): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.addCanvas(key, paint());
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      texture?.add(row * columns + column, 0, column * width, row * height, width, height);
    }
  }
}

export class RedOnesRenderer {
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly groundArt: Phaser.GameObjects.Blitter;
  private readonly figures: Phaser.GameObjects.Graphics;
  private readonly scarImage: Phaser.GameObjects.Image;
  private readonly enemySprites = new Map<number, EnemySprite>();
  private groundStamp = '';

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sim: WorldView,
    private readonly projection: Projection,
    private readonly citizens: CitizenRenderer,
    private readonly frontDepthAt: (tx: number, ty: number) => number,
    private readonly brazierOf: (tower: DeepReadonly<Building>) => TilePoint | null,
  ) {
    registerAtlas(scene, ROOT_TEXTURE, paintRootAtlas, ROOT_CELL.width, ROOT_CELL.height, REMAINS_FRAME + 1);
    registerAtlas(scene, SCAR_TEXTURE, paintScarAtlas, SCAR_CELL.width, SCAR_CELL.height, SCAR_FRAMES);
    this.groundArt = scene.add.blitter(0, 0, ROOT_TEXTURE).setDepth(1.45).setScale(this.groundScale);
    this.ground = scene.add.graphics().setDepth(1.5).setScale(this.scale);
    this.figures = scene.add.graphics().setDepth(12.5);
    this.figures.setScale(this.scale);
    this.scarImage = scene.add.image(0, 0, SCAR_TEXTURE, 0).setOrigin(SCAR_CELL.x / SCAR_CELL.width, SCAR_CELL.y / SCAR_CELL.height)
      .setDepth(1.9).setScale(this.iso ? 1.18 : 0.28).setVisible(false);
  }

  private get iso(): boolean {
    return this.projection.id === 'dimetric';
  }

  private get scale(): number {
    return this.iso ? 3 : 1;
  }

  private get groundScale(): number {
    return this.iso ? 1 : 0.2;
  }

  private at(x: number, y: number): TilePoint {
    const p = this.projection.tileToWorld(x, y);
    return { x: p.x / this.scale, y: p.y / this.scale };
  }

  update(view: Phaser.Geom.Rectangle, selected: readonly number[], animated: boolean): void {
    const { state, clock } = this.sim;
    const { world, redOnes } = state;
    const figures = this.figures.clear();
    const { x0, x1, y0, y1 } = this.projection.tilesInView(view, world.width, world.height);
    this.drawGround(x0, x1, y0, y1);
    const scar = redOnes.scar;
    this.scarImage.setVisible(false);
    if (scar) {
      const x = scar.tile % world.width;
      const y = Math.floor(scar.tile / world.width);
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && this.visible(x, y)) {
        const point = this.projection.tileToWorld(x + 0.5, y + 0.5);
        this.scarImage.setPosition(point.x, point.y).setFrame(animated ? clock.tick % SCAR_FRAMES : 0).setVisible(true);
      }
    }
    this.drawEnemies(x0, x1, y0, y1, animated);
    const now = clock.tick + clock.alpha;
    for (const tower of state.buildings) {
      if (tower.type !== 'tower' || tower.stage !== 'operating' || tower.condition <= 0 ||
        tower.x < x0 || tower.x > x1 || tower.y < y0 || tower.y > y1 || !this.visible(tower.x, tower.y)) continue;
      const point = this.at(tower.x + 0.5, tower.y + 0.5);
      const bakedBrazier = this.brazierOf(tower);
      const nozzleX = bakedBrazier ? bakedBrazier.x / this.scale : point.x;
      const roof = bakedBrazier ? bakedBrazier.y / this.scale : point.y - (this.iso ? TOWER_BRAZIER_HEIGHT / this.scale : 1);
      this.drawBrazier(nozzleX, roof, animated ? Math.sin(now * 1.9 + tower.id) : 0);
      const shot = redOnes.towerShots.get(tower.id);
      if (shot) {
        const enemy = shot.targetKind === 'bug' ? redOnes.bugs.find((bug) => bug.id === shot.targetId)
          : !shot.targetKind || shot.targetKind === 'red' ? redOnes.reds.find((red) => red.id === shot.targetId) : undefined;
        const target = enemy ?? shot.target;
        this.drawAttack(nozzleX, roof, { ...shot, target, style: 'shoot', flaming: true }, now, 2);
      }
    }
    for (const citizen of state.citizens) {
      const fighter = redOnes.fighters.get(citizen.id);
      if (!fighter || !this.visible(citizen.x, citizen.y)) continue;
      const point = this.citizens.positionOf(citizen, clock.alpha);
      const x = point.x / this.scale;
      const y = point.y / this.scale;
      if (fighter.partyId !== null) {
        const active = selected.includes(fighter.partyId);
        figures.lineStyle(active ? 2 : 1, active ? 0xffdf83 : 0xd68b4a).strokeEllipse(x, y + 4, 16, 7);
      }
      if (fighter.attack && citizen.activity === 'defending') this.drawAttack(x, y, fighter.attack, clock.tick + clock.alpha);
    }
  }

  private visible(x: number, y: number): boolean {
    const { world } = this.sim.state;
    return x >= 0 && x < world.width && y >= 0 && y < world.height &&
      this.sim.getTileVisibility(Math.floor(y) * world.width + Math.floor(x)) === 'visible';
  }

  private drawGround(x0: number, x1: number, y0: number, y1: number): void {
    const { world, redOnes } = this.sim.state;
    if (!redOnes.vines.size && !redOnes.remains.size) {
      if (this.groundStamp) {
        this.ground.clear();
        this.groundArt.clear();
        this.groundStamp = '';
      }
      return;
    }
    const stamp = [this.sim.clock.tick, x0, x1, y0, y1].join(':');
    if (stamp === this.groundStamp) return;
    this.groundStamp = stamp;
    this.ground.clear();
    this.groundArt.clear();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const tile = y * world.width + x;
        const vine = redOnes.vines.get(tile);
        const remains = redOnes.remains.has(tile);
        if ((!vine && !remains) || !this.visible(x, y)) continue;
        const centre = this.projection.tileToWorld(x + 0.5, y + 0.5);
        const stampX = centre.x / this.groundScale - ROOT_CELL.x;
        const stampY = centre.y / this.groundScale - ROOT_CELL.y;
        if (vine) {
          const variant = Math.floor(corruptionHash(tile) * ROOT_VARIANTS);
          const stage = vine.stage === 'thick' ? 2 : vine.stage === 'medium' ? 1 : 0;
          this.groundArt.create(stampX, stampY, stage * ROOT_VARIANTS + variant);
          this.drawRoots(x, y, tile, stage);
        }
        if (remains) this.groundArt.create(stampX, stampY, REMAINS_FRAME);
      }
    }
  }

  private drawRoots(x: number, y: number, tile: number, stage: number): void {
    const { world, redOnes } = this.sim.state;
    const skewX = (corruptionHash(tile) - 0.5) * 0.38;
    const skewY = (corruptionHash(tile + 863) - 0.5) * 0.38;
    const start = this.at(x + 0.5 + skewX, y + 0.5 + skewY);
    for (const [i, [dx, dy]] of NEIGHBOURS.entries()) {
      const otherTile = tile + dx + dy * world.width;
      // Both tiles share the edge's offset and decide together whether a
      // root crosses it. Unconnected arms end as tendrils inside the tile.
      const edgeSeed = Math.min(tile, otherTile) * 2 + Math.abs(dx);
      const connected = redOnes.vines.has(otherTile) && this.visible(x + dx, y + dy) && corruptionHash(edgeSeed) > 0.39;
      const detail = corruptionHash(tile + i * 71);
      if (!connected && detail < 0.23) continue;
      const reach = connected ? 0.5 : 0.16 + detail * 0.18;
      const slip = (corruptionHash(edgeSeed + 287) - 0.5) * 0.43;
      const tip = this.at(x + 0.5 + dx * reach + Math.abs(dy) * slip, y + 0.5 + dy * reach + Math.abs(dx) * slip);
      const curve = (detail - 0.5) * 0.57;
      const bend1 = this.at(x + 0.5 + dx * reach * 0.25 + dy * curve, y + 0.5 + dy * reach * 0.25 - dx * curve);
      const bend2 = this.at(x + 0.5 + dx * reach * 0.78 - dy * curve, y + 0.5 + dy * reach * 0.78 + dx * curve);
      const path = Array.from({ length: 7 }, (_, n) => {
        const t = n / 6;
        const u = 1 - t;
        return { x: u ** 3 * start.x + 3 * u ** 2 * t * bend1.x + 3 * u * t ** 2 * bend2.x + t ** 3 * tip.x,
          y: u ** 3 * start.y + 3 * u ** 2 * t * bend1.y + 3 * u * t ** 2 * bend2.y + t ** 3 * tip.y };
      });
      const width = 0.65 + detail * 0.45 + stage * (0.37 + detail * 0.85);
      for (const [size, colour, offset] of [[width + 0.9, 0x24131a, 0.45], [width, 0x66303a, 0], [width * 0.4, 0xa15951, -0.35]] as const) {
        this.ground.lineStyle(size, colour, 0.9).beginPath().moveTo(start.x, start.y + offset);
        for (const p of path.slice(1)) this.ground.lineTo(p.x, p.y + offset);
        this.ground.strokePath();
      }
      if (stage === 0) continue;
      const bud = path[3]!;
      const shoot = this.at(x + 0.5 + dx * 0.23 + dy * curve, y + 0.5 + dy * 0.23 - dx * curve);
      this.ground.lineStyle(1, 0x6d3840).lineBetween(bud.x, bud.y, shoot.x, shoot.y);
      this.ground.fillStyle(0x864c46).fillEllipse(shoot.x, shoot.y, 1.8, 1.15);
    }
  }

  private drawEnemies(x0: number, x1: number, y0: number, y1: number, animated: boolean): void {
    const { clock, state } = this.sim;
    const visibleIds = new Set<number>();
    for (const enemy of [...state.redOnes.reds, ...state.redOnes.bugs]) {
      const { x, y } = enemy;
      if (x < x0 - 1 || x >= x1 + 1 || y < y0 - 1 || y >= y1 + 1 || !this.visible(x, y)) continue;
      visibleIds.add(enemy.id);
      let sprite = this.enemySprites.get(enemy.id);
      if (!sprite) {
        const variant = 'moveTile' in enemy ? null : redOneVariant(enemy.id);
        const cell = variant ? RED_CELL : RED_BUG_CELL;
        const texture = variant ? `${RED_TEXTURE}-${variant}` : BUG_TEXTURE;
        registerAtlas(this.scene, texture, variant ? () => paintRedOneAtlas(variant) : paintRedBugAtlas, cell.width, cell.height, RED_FACINGS, RED_FRAMES);
        const image = this.scene.add.image(0, 0, texture, RED_IDLE_FRAME * RED_FACINGS)
          .setOrigin(cell.x / cell.width, cell.y / cell.height).setScale(this.iso ? 0.92 : 0.3);
        sprite = { image, variant, position: { x, y }, previous: { x, y }, tick: clock.tick, facing: 0, walked: 0 };
        this.enemySprites.set(enemy.id, sprite);
      }
      if (clock.tick !== sprite.tick) {
        sprite.walked += Math.hypot(sprite.position.x - sprite.previous.x, sprite.position.y - sprite.previous.y);
        sprite.previous = clock.tick - sprite.tick < 4 ? sprite.position : { x, y };
        sprite.position = { x, y };
        sprite.tick = clock.tick;
      }
      const now = clock.tick + clock.alpha;
      const elapsed = enemy.attack ? now - enemy.attack.tick : Infinity;
      const attack = elapsed >= 0 && elapsed < RED_STRIKE_FRAMES ? enemy.attack : undefined;
      const to = this.projection.tileToWorld(attack?.target.x ?? x, attack?.target.y ?? y);
      const from = this.projection.tileToWorld(attack ? x : sprite.previous.x, attack ? y : sprite.previous.y);
      const step = Math.hypot(x - sprite.previous.x, y - sprite.previous.y);
      const moving = step > 0.001;
      if (moving || attack) {
        sprite.facing = redOneFacing(to.x - from.x, to.y - from.y);
      }
      const tx = sprite.previous.x + (x - sprite.previous.x) * clock.alpha;
      const ty = sprite.previous.y + (y - sprite.previous.y) * clock.alpha;
      const point = this.projection.tileToWorld(tx, ty);
      const walked = sprite.walked + step * clock.alpha;
      const frame = redOneFrame(sprite.variant ? walked : walked * 1.6, moving, now + enemy.id, elapsed, animated);
      const depth = this.iso ? Math.max(2 + (tx + ty) * 0.01, this.frontDepthAt(tx, ty) + 1e-6) : 10.5;
      sprite.image.setFrame(frame * RED_FACINGS + sprite.facing).setPosition(point.x, point.y).setDepth(depth);
    }
    for (const [id, sprite] of this.enemySprites) {
      if (visibleIds.has(id)) continue;
      sprite.image.destroy();
      this.enemySprites.delete(id);
    }
  }

  /** Turn a click on the body above its feet into the occupied map tile. */
  pick(x: number, y: number): TilePoint | null {
    const range = this.iso ? 24 : 7;
    const { redOnes, world } = this.sim.state;
    let nearest = 1;
    let choice: TilePoint | null = null;
    for (const enemy of [...redOnes.reds, ...redOnes.bugs]) {
      const sprite = this.enemySprites.get(enemy.id);
      if (!sprite || !this.visible(enemy.x, enemy.y)) continue;
      const { image, variant } = sprite;
      const art = variant ? RED_ONE_ART[variant] : RED_BUG_SILHOUETTE;
      const height = range * 2.3 * art.height;
      const d = Math.hypot((image.x - x) / (range * art.width), (image.y - height * 0.48 - y) / (height * 0.56));
      if (d >= nearest) continue;
      nearest = d;
      choice = { x: Math.floor(enemy.x), y: Math.floor(enemy.y) };
    }
    const scar = redOnes.scar;
    if (choice || !scar || !this.scarImage.visible) return choice;
    const d = Math.hypot(this.scarImage.x - x, (this.scarImage.y - y) * 2);
    return d <= range * 1.2 ? { x: scar.tile % world.width, y: Math.floor(scar.tile / world.width) } : null;
  }

  private drawBrazier(x: number, y: number, flicker: number): void {
    const g = this.figures;
    g.fillStyle(0xf98d26, 0.11).fillCircle(x, y - 2, 8.2 + flicker);
    g.fillStyle(0xffb345, 0.2).fillCircle(x, y - 2, 5.2 + flicker * 0.5);
    g.fillStyle(0xec5825, 0.9).fillTriangle(x - 2.2, y, x + 2.2, y, x + flicker, y - 7 - flicker);
    g.fillStyle(0xffd570, 1).fillTriangle(x - 1.3, y - 0.4, x + 1.3, y - 0.4, x + flicker * 0.3, y - 4.4);
  }

  private drawAttack(x: number, y: number, attack: {
    target: TilePoint; releaseAt: number; impactAt: number; style: string; flaming: boolean;
  }, now: number, launchHeight = this.iso ? 6.7 : 4): void {
    if (attack.style === 'thrust' || now < attack.releaseAt || now > attack.impactAt) return;
    const target = this.at(attack.target.x, attack.target.y);
    const startY = y - launchHeight;
    const endY = target.y - (this.iso ? 4 : 2);
    const p = (now - attack.releaseAt) / Math.max(1, attack.impactAt - attack.releaseAt);
    const dx = target.x - x;
    const dy = endY - startY;
    const px = x + dx * p;
    const py = startY + dy * p - (attack.style === 'shoot' ? 7 : 2.5) * Math.sin(p * Math.PI);
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const shaft = attack.style === 'shoot' ? 5.4 : 3.8;
    if (attack.flaming) this.figures.fillStyle(0xf26625, 0.38).fillEllipse(px, py, 4.8, 3);
    this.figures.lineStyle(1.15, 0x654225).lineBetween(px - ux * shaft, py - uy * shaft, px, py);
    this.figures.lineStyle(0.9, attack.flaming ? 0xffc45b : 0xe1d3b5).lineBetween(px - ux * 1.7, py - uy * 1.7, px, py);
  }
}
