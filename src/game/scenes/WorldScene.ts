import Phaser from 'phaser';
import { buildingCentre, type Simulation } from '../../engine';
import { useGameStore } from '../../state/gameStore';
import { CameraController, DEFAULT_CAMERA_SETTINGS } from '../camera/CameraController';
import type { CameraBridge } from '../CameraBridge';
import { COLOURS, TILE_SIZE } from '../palette';
import { SUITABILITY } from '../../engine/config/balance';
import { suitabilityColour } from '../suitabilityColours';
import {
  FOG_MEMORY_INDEX,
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
/** Fog states as drawn: hidden, remembered, in sight. */
const FOG_HIDDEN = 0;
const FOG_MEMORY = 1;
const FOG_CLEAR = 2;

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
  /**
   * The map as the settlement remembers it. Terrain, resources and paths are
   * only refreshed while a tile is in sight, so explored land out of sight
   * shows how it last looked.
   */
  private shownTerrain: Uint8Array | null = null;
  private shownResource: Uint8Array | null = null;
  private shownFog: Uint8Array | null = null;
  private shownPaths: Uint8Array | null = null;
  /** Position in the simulation's tile change log. */
  private changeCursor = 0;
  private sinceMapSync = 0;
  /** Settlement suitability overlay (canvas texture, one pixel per tile). */
  private suitabilityTexture: Phaser.Textures.CanvasTexture | null = null;
  private suitabilityImage: Phaser.GameObjects.Image | null = null;
  private sinceSuitability = Number.POSITIVE_INFINITY;
  /** Settlement name labels by settlement id, and markers for expedition sites and the proposed site. */
  private readonly labels = new Map<number, Phaser.GameObjects.Text>();
  private markers: Phaser.GameObjects.Graphics | null = null;
  private sinceLabels = Number.POSITIVE_INFINITY;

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
    this.createSuitabilityOverlay();
    this.markers = this.add.graphics().setDepth(21);
    this.syncSettlementLabels();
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
    this.updateSuitabilityOverlay(deltaMs);
    this.sinceLabels += deltaMs;
    if (this.sinceLabels >= 500) {
      this.sinceLabels = 0;
      this.syncSettlementLabels();
    }
    this.buildings?.update();
    this.updateSeasonTint(deltaMs);
    this.citizens?.update(useGameStore.getState().selectedCitizenId);
  }

  // ── Map ────────────────────────────────────────────────────────────────

  /** Terrain, footpath, resource-overlay and fog tilemaps. Phaser culls off-screen tiles. */
  private createMapLayers(): void {
    const { world, roads } = this.simulation.state;
    this.changeCursor = this.simulation.tileChangesSince(0).cursor;
    const shownFog = new Uint8Array(world.width * world.height);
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
        const fog = this.fogStateAt(i);
        shownFog[i] = fog;
        fogRow.push(fogTileIndex(fog));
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
    this.shownFog = shownFog;
    this.shownPaths = new Uint8Array(roads.level);
  }

  private fogStateAt(i: number): number {
    const v = this.simulation.getTileVisibility(i);
    return v === 'visible' ? FOG_CLEAR : v === 'explored' ? FOG_MEMORY : FOG_HIDDEN;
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

  /**
   * Applies the tiles the simulation reports as changed since the last sync
   * (sight gained or lost, harvests, clearing, footpaths) - never a whole-map
   * scan, except after the change log overflows.
   */
  private syncMapLayers(): void {
    const changes = this.simulation.tileChangesSince(this.changeCursor);
    this.changeCursor = changes.cursor;
    if (changes.overflow) {
      const total = this.simulation.state.world.width * this.simulation.state.world.height;
      for (let i = 0; i < total; i++) this.refreshTile(i);
      return;
    }
    for (const i of changes.indices) this.refreshTile(i);
  }

  private refreshTile(i: number): void {
    const { world, roads } = this.simulation.state;
    const shownTerrain = this.shownTerrain;
    const shownResource = this.shownResource;
    const shownFog = this.shownFog;
    const shownPaths = this.shownPaths;
    if (!shownTerrain || !shownResource || !shownFog || !shownPaths) return;
    const x = i % world.width;
    const y = (i - x) / world.width;

    const fog = this.fogStateAt(i);
    if (fog !== shownFog[i]) {
      shownFog[i] = fog;
      const index = fogTileIndex(fog);
      if (index < 0) this.fogLayer?.removeTileAt(x, y);
      else this.fogLayer?.putTileAt(index, x, y);
    }
    // Only what is in sight now updates the remembered map.
    if (fog !== FOG_CLEAR) return;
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
  }

  // -- Suitability overlay --------------------------------------------------

  private createSuitabilityOverlay(): void {
    const { world } = this.simulation.state;
    if (this.textures.exists('suitability')) this.textures.remove('suitability');
    const texture = this.textures.createCanvas('suitability', world.width, world.height);
    if (!texture) return;
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.suitabilityTexture = texture;
    this.suitabilityImage = this.add
      .image(0, 0, 'suitability')
      .setOrigin(0, 0)
      .setScale(TILE_SIZE)
      .setDepth(26)
      .setVisible(false);
  }

  /** Shows or hides the overlay; while shown, repaints it every few seconds from explored land only. */
  private updateSuitabilityOverlay(deltaMs: number): void {
    const image = this.suitabilityImage;
    const texture = this.suitabilityTexture;
    if (!image || !texture) return;
    const on = useGameStore.getState().suitabilityOverlay;
    if (!on) {
      if (image.visible) image.setVisible(false);
      this.sinceSuitability = Number.POSITIVE_INFINITY;
      return;
    }
    if (!image.visible) image.setVisible(true);
    this.sinceSuitability += deltaMs;
    if (this.sinceSuitability < SUITABILITY.REFRESH_MS) return;
    this.sinceSuitability = 0;

    const scores = this.simulation.getSuitability();
    const ctx = texture.getContext();
    const img = ctx.createImageData(texture.width, texture.height);
    const data = img.data;
    for (let i = 0; i < scores.length; i++) {
      const c = suitabilityColour(scores[i] as number);
      if (!c) continue;
      const o = i * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = c[3];
    }
    ctx.putImageData(img, 0, 0);
    texture.refresh();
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

  /**
   * Keeps a name label over every settlement (an expedition's over its chosen
   * site), and marks expedition sites and the site the player is considering.
   */
  private syncSettlementLabels(): void {
    const { settlements, buildings, expansion } = this.simulation.state;
    const seen = new Set<number>();
    for (const s of settlements) {
      seen.add(s.id);
      const hall = buildings.find((b) => b.id === s.storageBuildingId);
      const x = hall ? (hall.x + hall.width / 2) * TILE_SIZE : (s.center.x + 0.5) * TILE_SIZE;
      const top = hall ? hall.y * TILE_SIZE : (s.center.y - 1) * TILE_SIZE;
      const text = s.status === 'expedition' ? `${s.name} (settlers on the way)` : s.name;
      let label = this.labels.get(s.id);
      if (!label) {
        label = this.add
          .text(x, top - 7, text, {
            fontFamily: 'ui-monospace, Consolas, monospace',
            fontSize: '11px',
            color: COLOURS.label,
            stroke: '#1a120a',
            strokeThickness: 3,
          })
          .setOrigin(0.5, 1)
          .setResolution(2)
          .setDepth(20);
        this.labels.set(s.id, label);
      }
      if (label.text !== text) label.setText(text);
      label.setPosition(x, top - 7);
      label.setAlpha(s.status === 'expedition' ? 0.75 : 1);
    }
    for (const [id, label] of this.labels) {
      if (seen.has(id)) continue;
      label.destroy();
      this.labels.delete(id);
    }
    const g = this.markers;
    if (!g) return;
    g.clear();
    // Expedition sites: a dashed outline of the hall to come.
    for (const c of expansion.colonies) this.drawSiteMarker(g, c.site.x, c.site.y, 0xe8b64a);
    const proposal = useGameStore.getState().proposal;
    if (proposal) this.drawSiteMarker(g, proposal.x, proposal.y, 0xf2f2f2);
  }

  private drawSiteMarker(g: Phaser.GameObjects.Graphics, tx: number, ty: number, colour: number): void {
    const x = (tx - 1) * TILE_SIZE;
    const y = (ty - 1) * TILE_SIZE;
    const size = 3 * TILE_SIZE;
    g.lineStyle(2, colour, 0.9);
    const dash = 4;
    for (let d = 0; d < size; d += dash * 2) {
      const len = Math.min(dash, size - d);
      g.lineBetween(x + d, y, x + d + len, y);
      g.lineBetween(x + d, y + size, x + d + len, y + size);
      g.lineBetween(x, y + d, x, y + d + len);
      g.lineBetween(x + size, y + d, x + size, y + d + len);
    }
    g.fillStyle(colour, 0.9);
    g.fillRect(x + size / 2 - 1, y - 10, 2, 10);
    g.fillTriangle(x + size / 2 + 1, y - 10, x + size / 2 + 8, y - 7, x + size / 2 + 1, y - 4);
  }

  // ── Camera & input ─────────────────────────────────────────────────────

  /** The hall of the settlement being viewed (the capital by default). */
  private homePoint(): { x: number; y: number } {
    const { settlements, buildings } = this.simulation.state;
    const viewed = useGameStore.getState().viewedSettlementId;
    const settlement = settlements.find((s) => s.id === viewed && s.status === 'established') ?? settlements[0];
    const hall = buildings.find((b) => b.id === settlement?.storageBuildingId) ?? buildings[0];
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
      const store = useGameStore.getState();
      if (store.designating) {
        // Choosing where a new settlement should go: the council judges the spot.
        const { world } = this.simulation.state;
        const tx = Math.floor(p.x / TILE_SIZE);
        const ty = Math.floor(p.y / TILE_SIZE);
        if (tx >= 0 && ty >= 0 && tx < world.width && ty < world.height) store.setProposal({ x: tx, y: ty });
        this.sinceLabels = Number.POSITIVE_INFINITY;
        return;
      }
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

function fogTileIndex(fog: number): number {
  return fog === FOG_HIDDEN ? FOG_TILE_INDEX : fog === FOG_MEMORY ? FOG_MEMORY_INDEX : -1;
}
