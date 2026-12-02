import Phaser from 'phaser';
import { BuildingType, buildingCentre, type Simulation } from '../../engine';
import { useGameStore } from '../../state/gameStore';
import { CameraController, DEFAULT_CAMERA_SETTINGS } from '../camera/CameraController';
import type { CameraBridge } from '../CameraBridge';
import { COLOURS, TILE_SIZE } from '../palette';
import {
  TILE_MARGIN,
  TILE_SPACING,
  createCommunalHallCanvas,
  createTilesetCanvas,
  overlayTileIndex,
  terrainTileIndex,
  tileHash,
} from '../tiles/tileset';

type PanKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

/**
 * Renders the simulation. Strictly read-only: it never mutates simulation
 * state and never advances the clock (the SimulationDriver does that).
 */
export class WorldScene extends Phaser.Scene {
  private readonly citizenSprites = new Map<number, Phaser.GameObjects.Rectangle>();
  private keys: PanKeys | null = null;
  private cameraController: CameraController | null = null;
  private readonly unsubscribers: Array<() => void> = [];
  private hoveredIndex = -1;

  constructor(
    private readonly simulation: Simulation,
    private readonly cameraBridge: CameraBridge,
  ) {
    super('world');
  }

  create(): void {
    this.createTextures();
    this.createTerrainLayers();
    this.drawBuildings();
    this.drawSettlementLabels();
    this.syncCitizens();
    this.setUpCamera();
    this.setUpInput();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribers.forEach((off) => off());
      useGameStore.getState().setHoveredTile(null);
    });
  }

  override update(_time: number, deltaMs: number): void {
    const controller = this.cameraController;
    if (!controller) return;
    if (this.keys) {
      const k = this.keys;
      const dx = (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0);
      const dy = (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0);
      controller.pan(dx, dy, deltaMs);
    }
    controller.update(deltaMs);
    this.publishView();
    this.syncCitizens();
  }

  // ── Map ────────────────────────────────────────────────────────────────

  private createTextures(): void {
    this.textures.addCanvas('tileset', createTilesetCanvas());
    this.textures.addCanvas('communal-hall', createCommunalHallCanvas());
  }

  /**
   * Two Phaser tilemaps: terrain, then a sparse resource overlay. Tilemaps
   * cull off-screen tiles, so this scales far better than one huge texture.
   */
  private createTerrainLayers(): void {
    const { world } = this.simulation.state;
    const terrainData: number[][] = [];
    const overlayData: number[][] = [];
    for (let y = 0; y < world.height; y++) {
      const terrainRow: number[] = [];
      const overlayRow: number[] = [];
      for (let x = 0; x < world.width; x++) {
        const i = y * world.width + x;
        const variant = tileHash(x, y);
        terrainRow.push(terrainTileIndex(world.terrain[i] ?? 0, variant));
        overlayRow.push(overlayTileIndex(world.resource[i] ?? 0, variant >>> 2));
      }
      terrainData.push(terrainRow);
      overlayData.push(overlayRow);
    }

    const makeLayer = (data: number[][], depth: number): void => {
      const map = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
      const tiles = map.addTilesetImage('tileset', 'tileset', TILE_SIZE, TILE_SIZE, TILE_MARGIN, TILE_SPACING);
      if (!tiles) throw new Error('Failed to create tileset');
      map.createLayer(0, tiles, 0, 0)?.setDepth(depth);
    };
    makeLayer(terrainData, 0);
    makeLayer(overlayData, 1);
  }

  private drawBuildings(): void {
    for (const b of this.simulation.state.buildings) {
      if (b.type === BuildingType.CommunalHall) {
        this.add.image(b.x * TILE_SIZE, b.y * TILE_SIZE, 'communal-hall').setOrigin(0, 0).setDepth(5);
      }
    }
  }

  private drawSettlementLabels(): void {
    for (const s of this.simulation.state.settlements) {
      const hall = this.simulation.state.buildings.find((b) => b.settlementId === s.id);
      const top = hall ? hall.y * TILE_SIZE : s.center.y * TILE_SIZE;
      this.add
        .text((s.center.x + 0.5) * TILE_SIZE, top - 2, s.name, {
          fontFamily: 'ui-monospace, Consolas, monospace',
          fontSize: '11px',
          color: COLOURS.label,
          stroke: '#1a120a',
          strokeThickness: 3,
        })
        .setOrigin(0.5, 1)
        .setResolution(2)
        .setDepth(20);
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

  // ── Camera & input ─────────────────────────────────────────────────────

  private homePoint(): { x: number; y: number } {
    const hall = this.simulation.state.buildings[0];
    const centre = hall ? buildingCentre(hall) : this.simulation.state.startSite.location;
    return { x: (centre.x + 0.5) * TILE_SIZE, y: (centre.y + 0.5) * TILE_SIZE };
  }

  private setUpCamera(): void {
    const { world } = this.simulation.state;
    const cam = this.cameras.main;
    cam.setBackgroundColor(COLOURS.background);
    cam.setRoundPixels(true);
    this.cameraController = new CameraController(
      cam,
      { ...DEFAULT_CAMERA_SETTINGS, worldWidth: world.width * TILE_SIZE, worldHeight: world.height * TILE_SIZE },
      this.homePoint(),
    );

    this.unsubscribers.push(
      this.cameraBridge.onHome(() => {
        const home = this.homePoint();
        this.cameraController?.glideTo(home.x, home.y, DEFAULT_CAMERA_SETTINGS.defaultZoom);
      }),
      this.cameraBridge.onFocus(({ tileX, tileY }) => {
        this.cameraController?.glideTo((tileX + 0.5) * TILE_SIZE, (tileY + 0.5) * TILE_SIZE);
      }),
    );
  }

  private setUpInput(): void {
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      const controller = this.cameraController;
      if (!controller) return;
      if (pointer.isDown) controller.dragBy(pointer.x - pointer.prevPosition.x, pointer.y - pointer.prevPosition.y);
      this.updateHover(pointer);
    });
    this.input.on('gameout', () => this.setHovered(-1));
    this.input.on('wheel', (pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
      this.cameraController?.zoomAt(pointer.x, pointer.y, dy);
    });

    const kb = this.input.keyboard;
    if (kb) {
      // enableCapture=false so Space/digits/H still reach the React shortcut handler.
      const keys = kb.addKeys({ up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', w: 'W', a: 'A', s: 'S', d: 'D' }, false);
      this.keys = keys as PanKeys;
    }
  }

  private updateHover(pointer: Phaser.Input.Pointer): void {
    const controller = this.cameraController;
    if (!controller) return;
    const { world } = this.simulation.state;
    const p = controller.screenToWorld(pointer.x, pointer.y);
    const tx = Math.floor(p.x / TILE_SIZE);
    const ty = Math.floor(p.y / TILE_SIZE);
    const inside = tx >= 0 && ty >= 0 && tx < world.width && ty < world.height;
    this.setHovered(inside ? ty * world.width + tx : -1);
  }

  private setHovered(index: number): void {
    if (index === this.hoveredIndex) return;
    this.hoveredIndex = index;
    const width = this.simulation.state.world.width;
    useGameStore.getState().setHoveredTile(index < 0 ? null : { x: index % width, y: Math.floor(index / width) });
  }

  private publishView(): void {
    const controller = this.cameraController;
    if (!controller) return;
    const v = controller.worldView;
    // Rounded to 1/4 tile so tiny float jitter doesn't spam the minimap.
    const q = (n: number): number => Math.round((n / TILE_SIZE) * 4) / 4;
    this.cameraBridge.publishView({ x: q(v.x), y: q(v.y), width: q(v.width), height: q(v.height) });
  }
}
