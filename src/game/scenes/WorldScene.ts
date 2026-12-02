import Phaser from 'phaser';
import { Terrain, type Simulation, type WorldMap } from '../../engine';
import { COLOURS, TERRAIN_COLOURS, TILE_SIZE } from '../palette';

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 4;
const KEY_PAN_SPEED = 600; // screen px per second

/**
 * Renders the simulation. Strictly read-only: it never mutates simulation
 * state and never advances the clock (the SimulationDriver does that).
 */
export class WorldScene extends Phaser.Scene {
  private readonly citizenSprites = new Map<number, Phaser.GameObjects.Rectangle>();
  private keys: Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key> | null = null;

  constructor(private readonly simulation: Simulation) {
    super('world');
  }

  create(): void {
    const { world } = this.simulation.state;
    this.createTerrainTexture(world);
    this.add.image(0, 0, 'terrain').setOrigin(0, 0);
    this.drawSettlements();
    this.syncCitizens();
    this.setUpCamera(world);
  }

  override update(_time: number, deltaMs: number): void {
    this.handleKeyboardPan(deltaMs);
    this.syncCitizens();
  }

  // ── Terrain ────────────────────────────────────────────────────────────

  private createTerrainTexture(world: WorldMap): void {
    const texture = this.textures.createCanvas('terrain', world.width * TILE_SIZE, world.height * TILE_SIZE);
    if (!texture) throw new Error('Failed to create terrain canvas texture');
    const ctx = texture.getContext();

    for (let ty = 0; ty < world.height; ty++) {
      for (let tx = 0; tx < world.width; tx++) {
        const terrain = (world.terrain[ty * world.width + tx] ?? Terrain.DeepWater) as Terrain;
        this.paintTile(ctx, tx * TILE_SIZE, ty * TILE_SIZE, terrain, tileHash(tx, ty));
      }
    }
    texture.refresh();
  }

  /** Cheap procedural pixel detail so the placeholder map reads as 16-bit. */
  private paintTile(ctx: CanvasRenderingContext2D, px: number, py: number, terrain: Terrain, hash: number): void {
    const c = TERRAIN_COLOURS[terrain];
    const T = TILE_SIZE;
    ctx.fillStyle = c.base;
    ctx.fillRect(px, py, T, T);

    // Scattered 2×2 speckles, positions derived from the tile hash.
    ctx.fillStyle = c.detail;
    for (let i = 0; i < 4; i++) {
      const h = (hash >>> (i * 8)) & 0xff;
      ctx.fillRect(px + (h & 0x0f) % (T - 2), py + (h >>> 4) % (T - 2), 2, 2);
    }

    ctx.fillStyle = c.accent;
    switch (terrain) {
      case Terrain.Forest: {
        // Two little conifers.
        for (const [ox, oy] of [[3, 3], [9, 8]] as const) {
          ctx.fillStyle = c.detail;
          ctx.fillRect(px + ox + 1, py + oy, 2, 1);
          ctx.fillRect(px + ox, py + oy + 1, 4, 2);
          ctx.fillRect(px + ox - 1, py + oy + 3, 6, 2);
          ctx.fillStyle = '#4a3420';
          ctx.fillRect(px + ox + 1, py + oy + 5, 2, 2);
        }
        break;
      }
      case Terrain.Mountain:
        ctx.fillStyle = c.detail;
        ctx.fillRect(px + 3, py + 8, 10, 6);
        ctx.fillRect(px + 5, py + 5, 6, 3);
        ctx.fillStyle = c.accent;
        ctx.fillRect(px + 7, py + 3, 2, 3);
        break;
      case Terrain.Hills:
        ctx.fillRect(px + 2, py + 9, 6, 2);
        ctx.fillRect(px + 9, py + 5, 5, 2);
        break;
      case Terrain.DeepWater:
      case Terrain.ShallowWater:
        if (hash & 1) ctx.fillRect(px + 4, py + 6, 4, 1);
        if (hash & 2) ctx.fillRect(px + 9, py + 11, 4, 1);
        break;
      case Terrain.Grassland:
        if ((hash & 7) === 0) {
          ctx.fillStyle = '#e8d870';
          ctx.fillRect(px + 6, py + 6, 1, 1); // the odd wildflower
        }
        break;
      case Terrain.Sand:
        break;
    }
  }

  // ── Entities ───────────────────────────────────────────────────────────

  private drawSettlements(): void {
    for (const s of this.simulation.state.settlements) {
      const cx = (s.center.x + 0.5) * TILE_SIZE;
      const cy = (s.center.y + 0.5) * TILE_SIZE;
      const g = this.add.graphics();
      // Placeholder keep: shadow, walls, roof, door.
      g.fillStyle(COLOURS.keepShadow, 0.5).fillRect(cx - 12, cy - 6, 28, 22);
      g.fillStyle(COLOURS.keepWall).fillRect(cx - 14, cy - 8, 28, 20);
      g.fillStyle(COLOURS.keepRoof).fillTriangle(cx - 17, cy - 8, cx + 17, cy - 8, cx, cy - 24);
      g.fillStyle(COLOURS.keepShadow).fillRect(cx - 3, cy + 3, 6, 9);
      this.add
        .text(cx, cy - 30, s.name, {
          fontFamily: 'ui-monospace, Consolas, monospace',
          fontSize: '11px',
          color: COLOURS.label,
          stroke: '#1a120a',
          strokeThickness: 3,
        })
        .setOrigin(0.5, 1)
        .setResolution(2);
    }
  }

  private syncCitizens(): void {
    const alpha = this.simulation.clock.alpha;
    for (const c of this.simulation.state.citizens) {
      let sprite = this.citizenSprites.get(c.id);
      if (!sprite) {
        sprite = this.add.rectangle(0, 0, 5, 7, COLOURS.citizenBody).setStrokeStyle(1, COLOURS.citizenOutline);
        sprite.setDepth(10);
        this.citizenSprites.set(c.id, sprite);
      }
      // Interpolate between the previous and current tick for smooth motion.
      const x = c.prevX + (c.x - c.prevX) * alpha;
      const y = c.prevY + (c.y - c.prevY) * alpha;
      sprite.setPosition(x * TILE_SIZE, y * TILE_SIZE);
    }
  }

  // ── Camera ─────────────────────────────────────────────────────────────

  private setUpCamera(world: WorldMap): void {
    const cam = this.cameras.main;
    cam.setBackgroundColor(COLOURS.background);
    cam.setBounds(0, 0, world.width * TILE_SIZE, world.height * TILE_SIZE);
    cam.setZoom(2);
    cam.setRoundPixels(true);
    const home = this.simulation.state.settlements[0];
    if (home) cam.centerOn((home.center.x + 0.5) * TILE_SIZE, (home.center.y + 0.5) * TILE_SIZE);

    // Drag to pan.
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown) return;
      cam.scrollX -= (pointer.x - pointer.prevPosition.x) / cam.zoom;
      cam.scrollY -= (pointer.y - pointer.prevPosition.y) / cam.zoom;
    });

    // Wheel zooms towards the cursor.
    this.input.on('wheel', (pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
      const oldZoom = cam.zoom;
      const newZoom = Phaser.Math.Clamp(oldZoom * (dy > 0 ? 0.85 : 1 / 0.85), MIN_ZOOM, MAX_ZOOM);
      if (newZoom === oldZoom) return;
      // Phaser zooms around the viewport centre; keep the world point under the cursor fixed.
      const offX = pointer.x - cam.width / 2;
      const offY = pointer.y - cam.height / 2;
      cam.scrollX += offX / oldZoom - offX / newZoom;
      cam.scrollY += offY / oldZoom - offY / newZoom;
      cam.setZoom(newZoom);
    });

    const kb = this.input.keyboard;
    if (kb) {
      // enableCapture=false so Space/digits still reach the React shortcut handler.
      const keys = kb.addKeys({ up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', w: 'W', a: 'A', s: 'S', d: 'D' }, false);
      this.keys = keys as NonNullable<typeof this.keys>;
    }
  }

  private handleKeyboardPan(deltaMs: number): void {
    if (!this.keys) return;
    const k = this.keys;
    const cam = this.cameras.main;
    const step = (KEY_PAN_SPEED * deltaMs) / 1000 / cam.zoom;
    if (k.left.isDown || k.a.isDown) cam.scrollX -= step;
    if (k.right.isDown || k.d.isDown) cam.scrollX += step;
    if (k.up.isDown || k.w.isDown) cam.scrollY -= step;
    if (k.down.isDown || k.s.isDown) cam.scrollY += step;
  }
}

function tileHash(x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}
