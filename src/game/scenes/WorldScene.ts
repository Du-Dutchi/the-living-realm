import Phaser from 'phaser';
import { buildingCentre, type Simulation } from '../../engine';
import { useGameStore } from '../../state/gameStore';
import { CameraController, DEFAULT_CAMERA_SETTINGS } from '../camera/CameraController';
import type { CameraBridge } from '../CameraBridge';
import { COLOURS, TILE_SIZE } from '../palette';
import {
  FOG_TILE_INDEX,
  TILE_MARGIN,
  TILE_SPACING,
  createTilesetCanvas,
  overlayTileIndex,
  pathTileIndex,
  terrainTileIndex,
  tileHash,
} from '../tiles/tileset';
import { BuildingRenderer } from './BuildingRenderer';
import { CitizenRenderer } from './CitizenRenderer';

type PanKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

/** How often (ms) the map layers re-sync with world changes. */
const MAP_SYNC_INTERVAL_MS = 250;
/** Seasonal map tint: spring, summer, autumn, winter. */
const SEASON_TINTS = [
  { colour: 0xffffff, alpha: 0 },
  { colour: 0xfff0a0, alpha: 0.05 },
  { colour: 0xff9a3a, alpha: 0.09 },
  { colour: 0xe8f0ff, alpha: 0.3 },
] as const;
/** Screen-pixel radius for clicking a citizen. */
const PICK_RADIUS_PX = 12;
/** A press that moves less than this is a click, not a drag. */
const CLICK_SLOP_PX = 5;

/**
 * Renders the simulation. Strictly read-only: it never mutates simulation
 * state and never advances the clock (the SimulationDriver does that).
 * Clicking a citizen only selects it for observation.
 */
export class WorldScene extends Phaser.Scene {
  private keys: PanKeys | null = null;
  private cameraController: CameraController | null = null;
  private citizens: CitizenRenderer | null = null;
  private seasonTint: Phaser.GameObjects.Rectangle | null = null;
  private tintAlpha = 0;
  private buildings: BuildingRenderer | null = null;
  private readonly unsubscribers: Array<() => void> = [];
  private hoveredIndex = -1;

  private terrainLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  private overlayLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  private pathLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  private fogLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  /** Renderer-side copies used to diff against the world on change. */
  private shownTerrain: Uint8Array | null = null;
  private shownResource: Uint8Array | null = null;
  private shownExplored: Uint8Array | null = null;
  private shownPaths: Uint8Array | null = null;
  private shownRevision = -1;
  private sinceMapSync = 0;

  constructor(
    private readonly simulation: Simulation,
    private readonly cameraBridge: CameraBridge,
  ) {
    super('world');
  }

  create(): void {
    this.textures.addCanvas('tileset', createTilesetCanvas());
    this.createMapLayers();
    this.buildings = new BuildingRenderer(this, this.simulation);
    this.buildings.update();
    const { world } = this.simulation.state;
    this.seasonTint = this.add
      .rectangle(0, 0, world.width * TILE_SIZE, world.height * TILE_SIZE, 0xffffff, 0)
      .setOrigin(0, 0)
      .setDepth(25);
    this.drawSettlementLabels();
    this.citizens = new CitizenRenderer(this, this.simulation);
    this.citizens.update(null);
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

    this.sinceMapSync += deltaMs;
    if (this.sinceMapSync >= MAP_SYNC_INTERVAL_MS) {
      this.sinceMapSync = 0;
      this.syncMapLayers();
    }
    this.buildings?.update();
    this.updateSeasonTint(deltaMs);
    this.citizens?.update(useGameStore.getState().selectedCitizenId);
  }

  // ── Map ────────────────────────────────────────────────────────────────

  /** Terrain, footpath, resource-overlay and fog tilemaps. Phaser culls off-screen tiles. */
  private createMapLayers(): void {
    const { world, explored, roads } = this.simulation.state;
    const terrainData: number[][] = [];
    const pathData: number[][] = [];
    const overlayData: number[][] = [];
    const fogData: number[][] = [];
    for (let y = 0; y < world.height; y++) {
      const terrainRow: number[] = [];
      const pathRow: number[] = [];
      const overlayRow: number[] = [];
      const fogRow: number[] = [];
      for (let x = 0; x < world.width; x++) {
        const i = y * world.width + x;
        terrainRow.push(this.terrainIndexAt(i, x, y));
        pathRow.push(pathTileIndex(roads.level[i] ?? 0, tileHash(x, y) >>> 4));
        overlayRow.push(this.overlayIndexAt(i, x, y));
        fogRow.push(explored[i] === 1 ? -1 : FOG_TILE_INDEX);
      }
      terrainData.push(terrainRow);
      pathData.push(pathRow);
      overlayData.push(overlayRow);
      fogData.push(fogRow);
    }
    this.terrainLayer = this.makeLayer(terrainData, 0);
    this.pathLayer = this.makeLayer(pathData, 0.5);
    this.overlayLayer = this.makeLayer(overlayData, 1);
    this.fogLayer = this.makeLayer(fogData, 30);
    this.shownTerrain = new Uint8Array(world.terrain);
    this.shownResource = new Uint8Array(world.resource);
    this.shownExplored = new Uint8Array(explored);
    this.shownPaths = new Uint8Array(roads.level);
    this.shownRevision = this.simulation.state.mapRevision;
  }

  private makeLayer(data: number[][], depth: number): Phaser.Tilemaps.TilemapLayer {
    const map = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    const tiles = map.addTilesetImage('tileset', 'tileset', TILE_SIZE, TILE_SIZE, TILE_MARGIN, TILE_SPACING);
    if (!tiles) throw new Error('Failed to create tileset');
    const layer = map.createLayer(0, tiles, 0, 0);
    if (!layer) throw new Error('Failed to create tilemap layer');
    return layer.setDepth(depth);
  }

  private terrainIndexAt(i: number, x: number, y: number): number {
    return terrainTileIndex(this.simulation.state.world.terrain[i] ?? 0, tileHash(x, y));
  }

  private overlayIndexAt(i: number, x: number, y: number): number {
    return overlayTileIndex(this.simulation.state.world.resource[i] ?? 0, tileHash(x, y) >>> 2);
  }

  /** Applies harvested/cleared tiles, footpaths and newly explored land. Only diffs when the world changed. */
  private syncMapLayers(): void {
    const { world, explored, roads, mapRevision } = this.simulation.state;
    if (mapRevision === this.shownRevision) return;
    this.shownRevision = mapRevision;
    const shownTerrain = this.shownTerrain;
    const shownResource = this.shownResource;
    const shownExplored = this.shownExplored;
    const shownPaths = this.shownPaths;
    if (!shownTerrain || !shownResource || !shownExplored || !shownPaths) return;

    for (let i = 0; i < world.terrain.length; i++) {
      const x = i % world.width;
      const y = (i - x) / world.width;
      if (world.terrain[i] !== shownTerrain[i]) {
        shownTerrain[i] = world.terrain[i] as number;
        this.terrainLayer?.putTileAt(this.terrainIndexAt(i, x, y), x, y);
      }
      if (world.resource[i] !== shownResource[i]) {
        shownResource[i] = world.resource[i] as number;
        const index = this.overlayIndexAt(i, x, y);
        if (index < 0) this.overlayLayer?.removeTileAt(x, y);
        else this.overlayLayer?.putTileAt(index, x, y);
      }
      if (roads.level[i] !== shownPaths[i]) {
        shownPaths[i] = roads.level[i] as number;
        const index = pathTileIndex(shownPaths[i] as number, tileHash(x, y) >>> 4);
        if (index < 0) this.pathLayer?.removeTileAt(x, y);
        else this.pathLayer?.putTileAt(index, x, y);
      }
      if (explored[i] !== shownExplored[i]) {
        shownExplored[i] = explored[i] as number;
        this.fogLayer?.removeTileAt(x, y);
      }
    }
  }

  /** Eases a whole-map tint towards the season's: spring none, summer warm, autumn amber, winter snow. */
  private updateSeasonTint(deltaMs: number): void {
    const tint = this.seasonTint;
    if (!tint) return;
    const season = useGameStore.getState().snapshot?.calendar.seasonIndex ?? 0;
    const target = SEASON_TINTS[season] ?? SEASON_TINTS[0];
    if (!target) return;
    this.tintAlpha += (target.alpha - this.tintAlpha) * Math.min(1, deltaMs / 2000);
    tint.setFillStyle(target.colour, this.tintAlpha);
  }

  private drawSettlementLabels(): void {
    for (const s of this.simulation.state.settlements) {
      const hall = this.simulation.state.buildings.find((b) => b.settlementId === s.id);
      const top = hall ? hall.y * TILE_SIZE : s.center.y * TILE_SIZE;
      this.add
        .text((s.center.x + 0.5) * TILE_SIZE, top - 7, s.name, {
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
    // Click (not drag) selects the citizen under the cursor for observation, or clears selection.
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const controller = this.cameraController;
      if (!controller || !this.citizens || pointer.getDistance() > CLICK_SLOP_PX) return;
      const p = controller.screenToWorld(pointer.x, pointer.y);
      const radius = PICK_RADIUS_PX / Math.max(0.5, this.cameras.main.zoom);
      useGameStore.getState().selectCitizen(this.citizens.pick(p.x, p.y, radius));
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
