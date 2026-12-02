import type Phaser from 'phaser';
import { ALL_ACTIVITIES, type Citizen, type Simulation } from '../../engine';
import { COLOURS, TILE_SIZE } from '../palette';
import { ICON_SIZE, createActivityIconsCanvas } from '../tiles/tileset';

const GOOD_COLOURS: Record<string, number> = { food: 0xc0394a, wood: 0x8a5a2a, stone: 0xb5b0a8 };

interface CitizenSprite {
  body: Phaser.GameObjects.Rectangle;
  cargo: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image;
}

/**
 * Draws citizens (body, carried goods, activity status icon) with tick
 * interpolation, plus a highlight ring and remaining path for the selected
 * citizen. Read-only with respect to the simulation.
 */
export class CitizenRenderer {
  private readonly sprites = new Map<number, CitizenSprite>();
  private readonly selection: Phaser.GameObjects.Graphics;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly simulation: Simulation,
  ) {
    const { canvas, offsets } = createActivityIconsCanvas(ALL_ACTIVITIES);
    const texture = scene.textures.addCanvas('activity-icons', canvas);
    if (!texture) throw new Error('Failed to create activity icons');
    for (const [activity, x] of offsets) texture.add(activity, 0, x, 0, ICON_SIZE, ICON_SIZE);
    this.selection = scene.add.graphics().setDepth(9);
  }

  /** Interpolated world-pixel position of a citizen. */
  static positionOf(c: Citizen, alpha: number): { x: number; y: number } {
    return {
      x: (c.prevX + (c.x - c.prevX) * alpha) * TILE_SIZE,
      y: (c.prevY + (c.y - c.prevY) * alpha) * TILE_SIZE,
    };
  }

  update(selectedId: number | null): void {
    const alpha = this.simulation.clock.alpha;
    const alive = new Set<number>();

    for (const c of this.simulation.state.citizens) {
      alive.add(c.id);
      const sprite = this.sprites.get(c.id) ?? this.create(c.id);
      const { x, y } = CitizenRenderer.positionOf(c, alpha);
      sprite.body.setPosition(x, y).setSize(c.age < 16 ? 4 : 5, c.age < 16 ? 5 : 7);
      sprite.icon.setPosition(x, y - 10).setFrame(c.activity);
      const carrying = c.inventory.good !== null && c.inventory.amount > 0;
      sprite.cargo.setVisible(carrying).setPosition(x + 3, y + 1);
      if (carrying && c.inventory.good) sprite.cargo.setFillStyle(GOOD_COLOURS[c.inventory.good] ?? 0xffffff);
    }

    // Remove sprites of citizens who are gone.
    for (const [id, sprite] of this.sprites) {
      if (alive.has(id)) continue;
      sprite.body.destroy();
      sprite.cargo.destroy();
      sprite.icon.destroy();
      this.sprites.delete(id);
    }

    this.drawSelection(selectedId, alpha);
  }

  /** Citizen nearest to a world-pixel point within `radius` pixels, if any. */
  pick(worldX: number, worldY: number, radius: number): number | null {
    const alpha = this.simulation.clock.alpha;
    let best: number | null = null;
    let bestD = radius * radius;
    for (const c of this.simulation.state.citizens) {
      const p = CitizenRenderer.positionOf(c, alpha);
      // Icon sits above the head: accept clicks on it too.
      const d = Math.min((p.x - worldX) ** 2 + (p.y - worldY) ** 2, (p.x - worldX) ** 2 + (p.y - 10 - worldY) ** 2);
      if (d < bestD) {
        bestD = d;
        best = c.id;
      }
    }
    return best;
  }

  private create(id: number): CitizenSprite {
    const body = this.scene.add.rectangle(0, 0, 5, 7, COLOURS.citizenBody).setStrokeStyle(1, COLOURS.citizenOutline).setDepth(10);
    const cargo = this.scene.add.rectangle(0, 0, 3, 3, 0xffffff).setStrokeStyle(1, COLOURS.citizenOutline).setDepth(11);
    const icon = this.scene.add.image(0, 0, 'activity-icons', 'idle').setDepth(12);
    const sprite = { body, cargo, icon };
    this.sprites.set(id, sprite);
    return sprite;
  }

  private drawSelection(selectedId: number | null, alpha: number): void {
    const g = this.selection;
    g.clear();
    const c = this.simulation.state.citizens.find((x) => x.id === selectedId);
    if (!c) return;
    const { x, y } = CitizenRenderer.positionOf(c, alpha);
    const { width } = this.simulation.state.world;

    // Remaining path.
    if (c.path && c.path.index < c.path.tiles.length) {
      g.lineStyle(1, 0xffd34a, 0.8);
      g.beginPath();
      g.moveTo(x, y);
      for (let k = c.path.index; k < c.path.tiles.length; k++) {
        const t = c.path.tiles[k] as number;
        g.lineTo(((t % width) + 0.5) * TILE_SIZE, (Math.floor(t / width) + 0.5) * TILE_SIZE);
      }
      g.strokePath();
    }
    // Target marker.
    if (c.action.phase !== 'done' && c.action.targetX >= 0) {
      g.lineStyle(1, 0xffd34a, 1);
      g.strokeRect(c.action.targetX * TILE_SIZE + 1, c.action.targetY * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }
    g.lineStyle(1.5, 0xffd34a, 1);
    g.strokeCircle(x, y, 7);
  }
}
