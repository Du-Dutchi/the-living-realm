import Phaser from 'phaser';
import { Terrain, buildingCentre, tickToCalendar } from '../../engine';
import type { Projection } from '../projection';
import { extendStroke } from '../projection/pathStroke';
import type { WorldView } from '../view/WorldView';
import { audio } from '../../audio/AudioEngine';
import { ambienceLevels } from '../../audio/ambience';
import { useSettingsStore } from '../../state/settingsStore';
import { useGameStore } from '../../state/gameStore';
import { CameraController, DEFAULT_CAMERA_SETTINGS } from '../camera/CameraController';
import type { CameraBridge, ViewQuad } from '../CameraBridge';
import { COLOURS } from '../palette';
import { SUITABILITY } from '../../engine/config/balance';
import { SUITABILITY_BANDS, SUITABILITY_UNKNOWN, suitabilityColour } from '../suitabilityColours';
import { ISO_WATER_FRAMES, createIsoSuitabilityCanvas, createIsoTilesetCanvas, createIsoWaterCanvas, fogFringeIndex, forestGroundIndex, isoShoreTileIndex, isoWaterTileIndex } from '../tiles/isoTiles';
import { shoreIndexAt, surfaceVariant } from '../tiles/isoSurface';
import { EDGE_DIRS, fringeAt } from '../tiles/transitions';
import {
  FOG_MEMORY_INDEX,
  FOG_TILE_INDEX,
  TILE_MARGIN,
  TILE_FRAMES,
  TILE_SPACING,
  createTilesetCanvas,
  overlayTileIndex,
  roadTileIndex,
  terrainTileIndex,
  tileHash,
} from '../tiles/tileset';
import { BuildingRenderer } from './BuildingRenderer';
import { AnimalRenderer } from './AnimalRenderer';
import { CitizenRenderer } from './CitizenRenderer';
import { RedOnesRenderer } from './RedOnesRenderer';
import { EnvironmentRenderer } from './EnvironmentRenderer';
import { PropRenderer } from './PropRenderer';
import { renderStats } from '../renderStats';
import { PilotAtlas } from '../art/sprites/pilotAtlas';
import { BuildingAtlas } from '../art/sprites/buildingAtlas';

type PanKeys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

/** How often (ms) the map layers re-sync with world changes. */
const MAP_SYNC_INTERVAL_MS = 250;
/** A faint seasonal wash over the seasonal tiles (warm summer light, cool winter air). */
const SEASON_TINTS = [
  { colour: 0xffffff, alpha: 0 },
  { colour: 0xfff0a0, alpha: 0.04 },
  { colour: 0xff9a3a, alpha: 0.04 },
  { colour: 0xc8d8ff, alpha: 0.06 },
] as const;
/** Milliseconds per frame of tile animation (water, trees). */
const TILE_FRAME_MS = 280;
const WATER_FRAME_MS = 112;
/** How often (ms) the soundscape is re-read from the view. */
const SOUND_MS = 500;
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
  private animals: AnimalRenderer | null = null;
  private seasonTint: Phaser.GameObjects.Rectangle | null = null;
  private tintAlpha = 0;
  private buildings: BuildingRenderer | null = null;
  private environment: EnvironmentRenderer | null = null;
  /** Dimetric trees, stumps, rocks and ground cover at close zoom. */
  private props: PropRenderer | null = null;
  private propsDirty = false;
  /** Classic tileset frames, painted on first use. */
  private readonly tileFrames = new Map<number, HTMLCanvasElement[]>();
  /** Small water frames for the current isometric season, painted as needed. */
  private readonly waterFrames = new Map<number, HTMLCanvasElement>();
  private tileTexture: Phaser.Textures.CanvasTexture | null = null;
  private waterTexture: Phaser.Textures.CanvasTexture | null = null;
  private tileSeason = -1;
  private tileFrame = 0;
  private sinceTileFrame = 0;
  private sinceSound = 0;
  private readonly unsubscribers: Array<() => void> = [];
  private hoveredIndex = -1;

  private terrainLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  private overlayLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  private pathLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  private pathCorners: Phaser.GameObjects.Graphics | null = null;
  private pathCornersKey = '';
  private fogLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  /** Dimetric soft fog edges: over land not hidden, towards hidden land (0), and over land in sight, towards remembered land (1). */
  private fogEdgeLayers: Phaser.Tilemaps.TilemapLayer[] = [];
  /** Dimetric only: one layer per diamond edge (NE, SE, SW, NW) of terrain fringes. */
  private edgeLayers: Phaser.Tilemaps.TilemapLayer[] = [];
  private waterLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  private shoreLayer: Phaser.Tilemaps.TilemapLayer | null = null;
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
  /** The building being placed (green or red footprint) and the selected building's outline. */
  private ghost: Phaser.GameObjects.Graphics | null = null;
  private ghostKey = '';
  /** A path stroke is being dragged. */
  private painting = false;
  /** Merchants' carts (always shown) and the trade-route overlay (X). */
  private carts: Phaser.GameObjects.Graphics | null = null;
  private routes: Phaser.GameObjects.Graphics | null = null;
  private readonly routeLabels = new Map<number, Phaser.GameObjects.Text>();
  private sinceRoutes = Number.POSITIVE_INFINITY;
  private routesShown = false;
  private sinceLabels = Number.POSITIVE_INFINITY;
  /** Dimetric suitability overlay: a tilemap of colour-band diamonds, and the band shown per tile. */
  private suitabilityLayer: Phaser.Tilemaps.TilemapLayer | null = null;
  private shownBands: Int8Array | null = null;

  constructor(
    private readonly simulation: WorldView,
    private readonly cameraBridge: CameraBridge,
    private readonly projection: Projection,
  ) {
    super('world');
  }

  private corruption: RedOnesRenderer | null = null;
  private raidBox: Phaser.GameObjects.Graphics | null = null;
  private raidStart: { x: number; y: number } | null = null;
  private rightStart: { x: number; y: number } | null = null;

  private get iso(): boolean {
    return this.projection.id === 'dimetric';
  }

  create(): void {
    this.createTileset();
    if (this.iso) {
      // Ground-coloured underlay: whatever sub-pixel gaps remain between diamonds when zoomed far out show ground, not the void.
      const { world } = this.simulation.state;
      const corners = this.projection.footprintCorners(0, 0, world.width, world.height);
      this.add.graphics().setDepth(-1).fillStyle(0x3e4a2c, 1).fillPoints(corners as unknown as Phaser.Math.Vector2[], true);
    }
    this.createMapLayers();
    if (this.iso) this.pathCorners = this.add.graphics().setDepth(0.51);
    if (this.iso) {
      this.props = new PropRenderer(
        this,
        this.simulation,
        this.projection,
        () => (this.shownTerrain && this.shownResource && this.shownFog && this.shownPaths ? { terrain: this.shownTerrain, resource: this.shownResource, fog: this.shownFog, paths: this.shownPaths } : null),
        (near) => this.onPropsNear(near),
      );
    }
    const buildPack = new URLSearchParams(window.location.search).get('sprites');
    const pilot = this.iso && buildPack === null && useGameStore.getState().spritePilot !== null
      ? new PilotAtlas(this, () => useGameStore.getState().spritePilot === 'baked') : null;
    const buildingAtlas = this.iso && buildPack === null
      ? new BuildingAtlas(this, () => useGameStore.getState().spritePilot !== 'current') : null;
    this.buildings = new BuildingRenderer(this, this.simulation, this.projection, buildingAtlas);
    this.buildings.update();
    const { world } = this.simulation.state;
    const bounds = this.projection.worldBounds(world.width, world.height);
    this.seasonTint = this.add
      .rectangle(bounds.x, bounds.y, bounds.width, bounds.height, 0xffffff, 0)
      .setOrigin(0, 0)
      .setDepth(25);
    this.createSuitabilityOverlay();
    this.markers = this.add.graphics().setDepth(21);
    // Above the fog (30), so a placement reads clearly over remembered land too.
    this.ghost = this.add.graphics().setDepth(31);
    this.carts = this.add.graphics().setDepth(9.5);
    this.routes = this.add.graphics().setDepth(22);
    this.syncSettlementLabels();
    this.environment = new EnvironmentRenderer(this, this.simulation, this.projection, this.iso ? (b) => this.buildings?.lightsOf(b) ?? null : null);
    const buildings = this.buildings;
    this.citizens = new CitizenRenderer(this, this.simulation, this.projection, this.iso ? (tx, ty) => buildings.frontDepthAt(tx, ty) : null, pilot);
    this.citizens.update(null);
    this.corruption = new RedOnesRenderer(this, this.simulation, this.projection, this.citizens,
      (x, y) => buildings.frontDepthAt(x, y), (tower) => buildings.brazierOf(tower));
    this.raidBox = this.add.graphics().setDepth(32);
    this.animals = new AnimalRenderer(this, this.simulation, this.projection, this.iso ? (tx, ty) => buildings.frontDepthAt(tx, ty) : null);
    this.setUpCamera();
    this.setUpInput();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribers.forEach((off) => off());
      this.props?.destroy();
      this.animals?.destroy();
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
      this.drawPathCorners();
    }
    this.updateSuitabilityOverlay(deltaMs);
    this.sinceLabels += deltaMs;
    if (this.sinceLabels >= 500) {
      this.sinceLabels = 0;
      this.syncSettlementLabels();
    }
    this.buildings?.update(deltaMs);
    if (this.props) this.props.groundCover = useSettingsStore.getState().effects === 'full';
    this.props?.update(deltaMs, this.propsDirty);
    this.propsDirty = false;
    this.drawCarts();
    this.drawPlacement();
    this.updateRouteOverlay(deltaMs);
    this.updateSeasonTint(deltaMs);
    this.animateTiles(deltaMs);
    if (this.environment) {
      this.environment.level = useSettingsStore.getState().effects;
      this.environment.update(deltaMs);
    }
    this.animals?.update();
    this.citizens?.update(useGameStore.getState().selectedCitizenId);
    this.corruption?.update(this.cameras.main.worldView, useGameStore.getState().selectedRaids, useSettingsStore.getState().effects !== 'reduced');
    renderStats.fps = this.game.loop.actualFps;
    renderStats.citizensDrawn = this.citizens?.drawn ?? 0;
    renderStats.buildingsDrawn = this.buildings?.drawn ?? 0;
    renderStats.particles = this.environment?.particles ?? 0;
    this.sinceSound += deltaMs;
    if (this.sinceSound >= SOUND_MS) {
      this.sinceSound = 0;
      this.updateSoundscape();
    }
  }

  // ── Tiles through the seasons ──────────────────────────────────────────

  private framesFor(season: number): HTMLCanvasElement[] {
    let frames = this.tileFrames.get(season);
    if (!frames) {
      frames = Array.from({ length: TILE_FRAMES }, (_, f) => createTilesetCanvas(season, f));
      this.tileFrames.set(season, frames);
    }
    return frames;
  }

  private createTileset(): void {
    const season = tickToCalendar(this.simulation.clock.tick).seasonIndex;
    const first = this.iso ? createIsoTilesetCanvas(season) : this.framesFor(season)[0] as HTMLCanvasElement;
    const texture = this.textures.createCanvas('tileset', first.width, first.height);
    if (!texture) throw new Error('Failed to create tileset');
    this.tileTexture = texture;
    this.tileSeason = season;
    this.copyTileArt(texture, first);
    if (this.iso) {
      const water = createIsoWaterCanvas(season, 0);
      this.waterTexture = this.textures.createCanvas('iso-water', water.width, water.height);
      this.waterFrames.set(0, water);
      this.copyTileArt(this.waterTexture, water);
    }
  }

  private copyTileArt(texture: Phaser.Textures.CanvasTexture | null, frame: HTMLCanvasElement | undefined): void {
    if (!texture || !frame) return;
    const ctx = texture.getContext();
    ctx.clearRect(0, 0, texture.width, texture.height);
    ctx.drawImage(frame, 0, 0);
    texture.refresh();
  }

  /** Iso water animates on its own texture. Classic art keeps its shared animation. */
  private animateTiles(deltaMs: number): void {
    const season = tickToCalendar(this.simulation.clock.tick).seasonIndex;
    this.sinceTileFrame += deltaMs;
    const reduced = useSettingsStore.getState().effects === 'reduced';
    const interval = this.iso ? WATER_FRAME_MS : TILE_FRAME_MS;
    const advance = !reduced && this.sinceTileFrame >= interval;
    const seasonChanged = season !== this.tileSeason;
    if (!advance && !seasonChanged) return;
    if (advance) {
      this.sinceTileFrame %= interval;
      this.tileFrame = (this.tileFrame + 1) % (this.iso ? ISO_WATER_FRAMES : TILE_FRAMES);
    }
    this.tileSeason = season;
    if (!this.iso) {
      this.copyTileArt(this.tileTexture, this.framesFor(season)[this.tileFrame]);
      return;
    }
    if (seasonChanged) {
      this.waterFrames.clear();
      this.copyTileArt(this.tileTexture, createIsoTilesetCanvas(season));
    }
    let water = this.waterFrames.get(this.tileFrame);
    if (!water) {
      water = createIsoWaterCanvas(season, this.tileFrame);
      this.waterFrames.set(this.tileFrame, water);
    }
    this.copyTileArt(this.waterTexture, water);
  }

  // ── Soundscape ─────────────────────────────────────────────────────────

  /** Reads what is in sight in the view and hands the mix and the moment to the audio engine. */
  private updateSoundscape(): void {
    const env = this.environment;
    if (!env || !audio.started) return;
    const sim = this.simulation;
    const { world, citizens, buildings } = sim.state;
    const cam = this.cameras.main;
    const view = cam.worldView;
    const { x0, y0, x1, y1 } = this.projection.tilesInView(view, world.width, world.height);
    const stride = Math.max(1, Math.round(Math.sqrt(((x1 - x0 + 1) * (y1 - y0 + 1)) / 2500)));
    let tiles = 0;
    let river = 0;
    let water = 0;
    let forest = 0;
    for (let y = y0; y <= y1; y += stride) {
      for (let x = x0; x <= x1; x += stride) {
        const i = y * world.width + x;
        if (sim.getTileVisibility(i) !== 'visible') continue;
        tiles++;
        const t = world.terrain[i];
        if (t === Terrain.River) river++;
        else if (t === Terrain.Lake || t === Terrain.ShallowWater || t === Terrain.DeepWater) water++;
        else if (t === Terrain.Forest || t === Terrain.DenseForest) forest++;
      }
    }
    const inView = (tx: number, ty: number): boolean => {
      const p = this.projection.tileToWorld(tx, ty);
      return view.contains(p.x, p.y);
    };
    let walkers = 0;
    for (const c of citizens) if ((c.x !== c.prevX || c.y !== c.prevY) && inView(c.x, c.y)) walkers++;
    let construction = 0;
    let markets = 0;
    for (const b of buildings) {
      if (!inView(b.x, b.y) || sim.getTileVisibility(b.y * world.width + b.x) !== 'visible') continue;
      if (b.stage === 'constructing' || b.construction?.kind === 'repair') construction++;
      else if (b.type === 'market' && b.stage === 'operating') markets++;
    }
    const season = tickToCalendar(sim.clock.tick).seasonIndex;
    audio.setMoment(season, env.lighting.glow);
    audio.setAmbience(
      ambienceLevels({ tiles, river, water, forest, walkers, construction, markets, zoom: cam.zoom, daylight: 1 - env.lighting.glow, season, weather: env.weather }),
    );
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
        pathRow.push(roadTileIndex(roads.level[i] ?? 0, roads.bridge[i] === 1, tileHash(x, y) >>> 4));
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
    if (this.iso) {
      const terrain = world.terrain;
      const at = this.terrainReader(terrain);
      const waterData: number[][] = [];
      const shoreData: number[][] = [];
      for (let y = 0; y < world.height; y++) {
        const waterRow: number[] = [];
        const shoreRow: number[] = [];
        for (let x = 0; x < world.width; x++) {
          waterRow.push(isoWaterTileIndex(at(x, y), surfaceVariant(x, y)));
          shoreRow.push(isoShoreTileIndex(shoreIndexAt(at, x, y)));
        }
        waterData.push(waterRow);
        shoreData.push(shoreRow);
      }
      this.waterLayer = this.makeLayer(waterData, 0.02, 'iso-water');
      this.shoreLayer = this.makeLayer(shoreData, 0.35);
      this.edgeLayers = EDGE_DIRS.map((_, dir) => {
        const data: number[][] = [];
        for (let y = 0; y < world.height; y++) {
          const row: number[] = [];
          for (let x = 0; x < world.width; x++) row.push(this.edgeIndexAt(at, x, y, dir));
          data.push(row);
        }
        return this.makeLayer(data, 0.1 + dir * 0.05);
      });
    }
    this.pathLayer = this.makeLayer(pathData, 0.5);
    this.overlayLayer = this.makeLayer(overlayData, 1);
    this.fogLayer = this.makeLayer(fogData, 30);
    if (this.iso) {
      this.fogEdgeLayers = ([0, 1] as const).map((kind) => {
        const data: number[][] = [];
        for (let y = 0; y < world.height; y++) {
          const row: number[] = [];
          for (let x = 0; x < world.width; x++) row.push(this.fogEdgeIndexAt(shownFog, kind, x, y));
          data.push(row);
        }
        return this.makeLayer(data, kind === 0 ? 30.2 : 30.1);
      });
    }
    this.shownTerrain = new Uint8Array(world.terrain);
    this.shownResource = new Uint8Array(world.resource);
    this.shownFog = shownFog;
    this.shownPaths = new Uint8Array(roads.level.length);
    for (let i = 0; i < roads.level.length; i++) this.shownPaths[i] = shownRoad(roads.level[i] as number, roads.bridge[i] as number);
  }

  /** The soft fog edge for a tile from the fog as shown: which sides border land more hidden than this tile. */
  private fogEdgeIndexAt(fog: ArrayLike<number>, kind: 0 | 1, x: number, y: number): number {
    const { width, height } = this.simulation.state.world;
    const own = fog[y * width + x] as number;
    // Kind 0 falls on land that is not hidden; kind 1 on land in sight.
    if (kind === 0 ? own === FOG_HIDDEN : own !== FOG_CLEAR) return -1;
    const darker = kind === 0 ? FOG_HIDDEN : FOG_MEMORY;
    let mask = 0;
    [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ].forEach(([dx, dy], side) => {
      const tx = x + (dx as number);
      const ty = y + (dy as number);
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) return;
      if (fog[ty * width + tx] === darker) mask |= 1 << side;
    });
    return fogFringeIndex(kind, mask);
  }

  /** Re-picks the soft fog edges of a tile whose fog changed and of its four neighbours. */
  private refreshFogEdges(x: number, y: number): void {
    const fog = this.shownFog;
    if (!fog || this.fogEdgeLayers.length === 0) return;
    const { width, height } = this.simulation.state.world;
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
      this.fogEdgeLayers.forEach((layer, kind) => {
        const index = this.fogEdgeIndexAt(fog, kind as 0 | 1, tx, ty);
        if (index < 0) layer.removeTileAt(tx, ty);
        else layer.putTileAt(index, tx, ty);
      });
    }
  }

  private fogStateAt(i: number): number {
    const v = this.simulation.getTileVisibility(i);
    return v === 'visible' ? FOG_CLEAR : v === 'explored' ? FOG_MEMORY : FOG_HIDDEN;
  }

  private makeLayer(data: number[][], depth: number, key = 'tileset'): Phaser.Tilemaps.TilemapLayer {
    if (this.iso) return this.makeIsoLayer(data, depth, key);
    // Square tilemaps match the ortho projection.
    const size = this.projection.tileWidth;
    const map = this.make.tilemap({ data, tileWidth: size, tileHeight: size });
    const tiles = map.addTilesetImage('tileset', 'tileset', size, size, TILE_MARGIN, TILE_SPACING);
    if (!tiles) throw new Error('Failed to create tileset');
    const layer = map.createLayer(0, tiles, 0, 0);
    if (!layer) throw new Error('Failed to create tilemap layer');
    return layer.setDepth(depth);
  }

  /**
   * A 2:1 isometric tilemap layer. Phaser's tilemap factory only builds
   * orthogonal maps from arrays, so the parsed map is switched to isometric
   * before the Tilemap is made (it picks its conversions from the orientation)
   * and every tile re-places itself. Phaser puts a tile image's top-left at
   * ((x − y)·W/2, (x + y)·H/2); the layer sits W/2 to the left so each
   * diamond's north corner lands on the projection's tileToWorld(x, y).
   */
  private makeIsoLayer(data: number[][], depth: number, key: string): Phaser.Tilemaps.TilemapLayer {
    const { tileWidth: W, tileHeight: H } = this.projection;
    const iso = Phaser.Tilemaps.Orientation.ISOMETRIC;
    const mapData = Phaser.Tilemaps.Parsers.Parse2DArray(key, data, W, H, false);
    mapData.orientation = iso;
    for (const layerData of mapData.layers as Phaser.Tilemaps.LayerData[]) {
      layerData.orientation = iso;
      for (const row of layerData.data) for (const tile of row) tile.updatePixelXY();
    }
    const map = new Phaser.Tilemaps.Tilemap(this, mapData);
    const tiles = map.addTilesetImage(key, key, W, H, TILE_MARGIN, TILE_SPACING);
    if (!tiles) throw new Error('Failed to create tileset');
    const layer = map.createLayer(0, tiles, -W / 2, 0);
    if (!layer) throw new Error('Failed to create tilemap layer');
    return layer.setDepth(depth);
  }

  private terrainReader(terrain: ArrayLike<number>): (x: number, y: number) => number {
    const { width, height } = this.simulation.state.world;
    return (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? -1 : (terrain[y * width + x] as number));
  }

  /** The fringe tile (or −1) along edge `dir` of tile (x, y), from the terrain as shown. */
  private edgeIndexAt(at: (x: number, y: number) => number, x: number, y: number, dir: number): number {
    return fringeAt(at, x, y, dir, tileHash(x, y) >>> 5);
  }

  /** Re-picks the fringes of a tile whose terrain changed and of the eight around it (edges and corners face it). */
  private refreshEdges(x: number, y: number): void {
    const shown = this.shownTerrain;
    if (!shown || this.edgeLayers.length === 0) return;
    const at = this.terrainReader(shown);
    for (let ty = y - 1; ty <= y + 1; ty++) {
      for (let tx = x - 1; tx <= x + 1; tx++) {
        if (at(tx, ty) < 0) continue;
        this.setLayerTile(this.shoreLayer, isoShoreTileIndex(shoreIndexAt(at, tx, ty)), tx, ty);
        this.edgeLayers.forEach((layer, dir) => this.setLayerTile(layer, this.edgeIndexAt(at, tx, ty, dir), tx, ty));
      }
    }
  }

  private setLayerTile(layer: Phaser.Tilemaps.TilemapLayer | null, index: number, x: number, y: number): void {
    if (index < 0) layer?.removeTileAt(x, y);
    else layer?.putTileAt(index, x, y);
  }

  private terrainIndexAt(i: number, x: number, y: number): number {
    return this.terrainTile(this.simulation.state.world.terrain[i] ?? 0, x, y);
  }

  /** A terrain's tile; at close dimetric zoom, forests show a bare floor because tree props stand on it. */
  private terrainTile(terrain: number, x: number, y: number): number {
    const variant = this.iso ? surfaceVariant(x, y) : tileHash(x, y);
    if (this.iso && isoWaterTileIndex(terrain, variant) >= 0) return -1;
    if (this.props?.near) {
      const floor = forestGroundIndex(terrain, variant);
      if (floor >= 0) return floor;
    }
    return terrainTileIndex(terrain, variant);
  }

  /** Props came or went with the zoom: swap forest tiles between painted trees and bare floors, and resource overlays for props. */
  private onPropsNear(near: boolean): void {
    this.overlayLayer?.setVisible(!near);
    const shown = this.shownTerrain;
    const layer = this.terrainLayer;
    if (!shown || !layer) return;
    const { width } = this.simulation.state.world;
    for (let i = 0; i < shown.length; i++) {
      const t = shown[i] as number;
      if (t !== Terrain.Forest && t !== Terrain.DenseForest) continue;
      const x = i % width;
      const y = (i - x) / width;
      layer.putTileAt(this.terrainTile(t, x, y), x, y);
    }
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
      this.propsDirty = true;
      return;
    }
    for (const i of changes.indices) this.refreshTile(i);
    if (changes.indices.length > 0) this.propsDirty = true;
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
      this.refreshFogEdges(x, y);
    }
    // Only what is in sight now updates the remembered map.
    if (fog !== FOG_CLEAR) return;
    if (world.terrain[i] !== shownTerrain[i]) {
      shownTerrain[i] = world.terrain[i] as number;
      this.setLayerTile(this.terrainLayer, this.terrainIndexAt(i, x, y), x, y);
      if (this.iso) this.setLayerTile(this.waterLayer, isoWaterTileIndex(shownTerrain[i] as number, surfaceVariant(x, y)), x, y);
      this.refreshEdges(x, y);
    }
    if (world.resource[i] !== shownResource[i]) {
      shownResource[i] = world.resource[i] as number;
      const index = this.overlayIndexAt(i, x, y);
      if (index < 0) this.overlayLayer?.removeTileAt(x, y);
      else this.overlayLayer?.putTileAt(index, x, y);
    }
    const road = shownRoad(roads.level[i] as number, roads.bridge[i] as number);
    if (road !== shownPaths[i]) {
      shownPaths[i] = road;
      this.pathCornersKey = '';
      const index = roadTileIndex(roads.level[i] as number, roads.bridge[i] === 1, tileHash(x, y) >>> 4);
      if (index < 0) this.pathLayer?.removeTileAt(x, y);
      else this.pathLayer?.putTileAt(index, x, y);
    }
  }

  // -- Suitability overlay --------------------------------------------------

  private createSuitabilityOverlay(): void {
    const { world } = this.simulation.state;
    if (this.iso) {
      if (this.textures.exists('suitability-iso')) this.textures.remove('suitability-iso');
      this.textures.addCanvas('suitability-iso', createIsoSuitabilityCanvas(SUITABILITY_BANDS.map((b) => b.rgba)));
      const empty: number[][] = Array.from({ length: world.height }, () => new Array<number>(world.width).fill(-1));
      this.suitabilityLayer = this.makeLayer(empty, 26, 'suitability-iso').setVisible(false);
      this.shownBands = new Int8Array(world.width * world.height).fill(-1);
      return;
    }
    if (this.textures.exists('suitability')) this.textures.remove('suitability');
    const texture = this.textures.createCanvas('suitability', world.width, world.height);
    if (!texture) return;
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.suitabilityTexture = texture;
    this.suitabilityImage = this.add
      .image(0, 0, 'suitability')
      .setOrigin(0, 0)
      .setScale(this.projection.tileWidth)
      .setDepth(26)
      .setVisible(false);
  }

  /** Shows or hides the overlay; while shown, repaints it every few seconds from explored land only. */
  private updateSuitabilityOverlay(deltaMs: number): void {
    if (this.iso) {
      this.updateIsoSuitability(deltaMs);
      return;
    }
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

  /** Dimetric: one band diamond per explored tile; only tiles whose band changed are touched. */
  private updateIsoSuitability(deltaMs: number): void {
    const layer = this.suitabilityLayer;
    const shown = this.shownBands;
    if (!layer || !shown) return;
    const on = useGameStore.getState().suitabilityOverlay;
    if (!on) {
      if (layer.visible) layer.setVisible(false);
      this.sinceSuitability = Number.POSITIVE_INFINITY;
      return;
    }
    if (!layer.visible) layer.setVisible(true);
    this.sinceSuitability += deltaMs;
    if (this.sinceSuitability < SUITABILITY.REFRESH_MS) return;
    this.sinceSuitability = 0;
    const width = this.simulation.state.world.width;
    const scores = this.simulation.getSuitability();
    for (let i = 0; i < scores.length; i++) {
      const score = scores[i] as number;
      const band = score === SUITABILITY_UNKNOWN ? -1 : SUITABILITY_BANDS.findIndex((b) => score >= b.min);
      if (band === shown[i]) continue;
      shown[i] = band;
      const x = i % width;
      const y = (i - x) / width;
      if (band < 0) layer.removeTileAt(x, y);
      else layer.putTileAt(band, x, y);
    }
  }

  // -- Trade ------------------------------------------------------------------

  /** A small cart under every merchant on the road, loaded or empty. */
  private drawCarts(): void {
    const g = this.carts;
    if (!g) return;
    g.clear();
    const { citizens, trade } = this.simulation.state;
    if (trade.shipments.length === 0) return;
    for (const sh of trade.shipments) {
      const c = citizens.find((x) => x.id === sh.merchantId);
      if (!c) continue;
      // The fog hides what goes on in it.
      if (this.simulation.getTileVisibility(Math.floor(c.y) * this.simulation.state.world.width + Math.floor(c.x)) !== 'visible') continue;
      const at = this.projection.tileToWorld(c.x, c.y);
      const k = this.iso ? 2.75 : 1;
      const x = at.x;
      const y = at.y + 3 * k;
      let load = 0;
      for (const v of Object.values(sh.cargo)) load += v;
      g.fillStyle(0x6b4a2b, 1);
      g.fillRect(x - 6 * k, y - 3 * k, 12 * k, 5 * k);
      g.lineStyle(k, 0x2a1a0e, 1);
      g.strokeRect(x - 6 * k, y - 3 * k, 12 * k, 5 * k);
      if (load > 0) {
        g.fillStyle(sh.phase === 'outbound' ? 0xe0c070 : 0x9fd08a, 1);
        g.fillRect(x - 5 * k, y - 6 * k, 10 * k, 3 * k);
      }
      g.fillStyle(0x2a1a0e, 1);
      g.fillCircle(x - 4 * k, y + 3 * k, 2 * k);
      g.fillCircle(x + 4 * k, y + 3 * k, 2 * k);
    }
  }

  /** Trade routes drawn by volume, with the goods carried each way (toggle X). */
  private updateRouteOverlay(deltaMs: number): void {
    const g = this.routes;
    if (!g) return;
    const on = useGameStore.getState().tradeOverlay;
    if (!on) {
      if (this.routesShown) {
        g.clear();
        for (const label of this.routeLabels.values()) label.destroy();
        this.routeLabels.clear();
        this.routesShown = false;
        this.sinceRoutes = Number.POSITIVE_INFINITY;
      }
      return;
    }
    this.sinceRoutes += deltaMs;
    if (this.routesShown && this.sinceRoutes < 1000) return;
    this.sinceRoutes = 0;
    this.routesShown = true;
    g.clear();
    const { width } = this.simulation.state.world;
    const overlay = this.simulation.getRouteOverlay();
    const seen = new Set<number>();
    for (const r of overlay) {
      if (r.tiles.length < 2) continue;
      seen.add(r.id);
      const volume = r.dailyAB + r.dailyBA;
      const thickness = Math.min(9, 2 + volume * 0.8);
      const colour = !r.open ? 0xd05a4a : volume > 0.05 ? 0xf2c14e : 0xb8b0a0;
      const alpha = r.open ? 0.85 : 0.7;
      // Dark casing then the coloured line, so routes read over any terrain.
      for (const [w, c, a] of [[thickness + 2, 0x1a120a, 0.6], [thickness, colour, alpha]] as const) {
        g.lineStyle(w, c, a);
        g.beginPath();
        for (let k = 0; k < r.tiles.length; k++) {
          const t = r.tiles[k] as number;
          const { x: px2, y: py2 } = this.projection.tileToWorld((t % width) + 0.5, Math.floor(t / width) + 0.5);
          if (k === 0) g.moveTo(px2, py2);
          else g.lineTo(px2, py2);
        }
        g.strokePath();
      }
      const mid = r.tiles[Math.floor(r.tiles.length / 2)] as number;
      const { x: mx, y: my } = this.projection.tileToWorld((mid % width) + 0.5, Math.floor(mid / width) + 0.5);
      const goods = (list: readonly string[]): string => (list.length > 0 ? list.slice(0, 3).join(', ') : '—');
      const text = r.open
        ? `${r.a.name} → ${r.b.name}: ${goods(r.goodsAB)} (${r.dailyAB.toFixed(1)}/d)\n${r.b.name} → ${r.a.name}: ${goods(r.goodsBA)} (${r.dailyBA.toFixed(1)}/d)\nEfficiency ${Math.round(r.efficiency * 100)}%`
        : `${r.a.name} ↔ ${r.b.name}: closed${r.reason ? ` (${r.reason})` : ''}`;
      let label = this.routeLabels.get(r.id);
      if (!label) {
        label = this.add
          .text(mx, my, text, {
            fontFamily: 'ui-monospace, Consolas, monospace',
            fontSize: '10px',
            color: '#f6e7c1',
            backgroundColor: 'rgba(26,18,10,0.78)',
            padding: { x: 4, y: 2 },
          })
          .setOrigin(0.5, 0.5)
          .setResolution(2)
          .setDepth(23);
        this.routeLabels.set(r.id, label);
      }
      if (label.text !== text) label.setText(text);
      label.setPosition(mx, my);
    }
    for (const [id, label] of this.routeLabels) {
      if (seen.has(id)) continue;
      label.destroy();
      this.routeLabels.delete(id);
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
    tint.setVisible(this.tintAlpha > 0.004).setFillStyle(target.colour, this.tintAlpha);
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
      const x = hall ? this.projection.tileToWorld(hall.x + hall.width / 2, hall.y).x : this.projection.tileToWorld(s.center.x + 0.5, s.center.y).x;
      const top = hall ? this.projection.tileToWorld(hall.x, hall.y).y : this.projection.tileToWorld(s.center.x, s.center.y - 1).y;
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
    if (this.iso) {
      const pts = this.projection.footprintCorners(tx - 1, ty - 1, 3, 3);
      g.lineStyle(4, colour, 0.9);
      g.strokePoints(pts as unknown as Phaser.Math.Vector2[], true);
      const top = this.projection.tileToWorld(tx + 0.5, ty + 0.5);
      g.fillStyle(colour, 0.9);
      g.fillRect(top.x - 2, top.y - 56, 4, 56);
      g.fillTriangle(top.x + 2, top.y - 56, top.x + 26, top.y - 46, top.x + 2, top.y - 36);
      return;
    }
    const box = this.projection.footprintBounds(tx - 1, ty - 1, 3, 3);
    const x = box.x;
    const y = box.y;
    const size = box.width;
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

  /** Join diagonal road tiles where their inset textures meet at a corner. */
  private drawPathCorners(): void {
    const g = this.pathCorners;
    const roads = this.shownPaths;
    if (!g || !roads) return;
    const { width, height } = this.simulation.state.world;
    const cam = this.cameras.main;
    const range = this.projection.tilesInView(cam.worldView, width, height);
    const canSee = cam.zoom >= 0.15;
    const key = canSee ? `${range.x0},${range.y0},${range.x1},${range.y1}` : 'zoomed-out';
    if (this.pathCornersKey === key) return;
    this.pathCornersKey = key;
    g.clear();
    if (!canSee) return;

    const colours = [0, 0, 0x9b7e54, 0x9a6a3c, 0x8e8a84] as const;
    const isPath = (n: number | undefined): n is 2 | 3 | 4 => n === 2 || n === 3 || n === 4;
    for (let y = range.y0; y <= Math.min(range.y1, height - 2); y++) {
      for (let x = range.x0; x <= range.x1; x++) {
        const i = y * width + x;
        const level = roads[i];
        if (!isPath(level)) continue;
        for (const step of [-1, 1]) {
          if (x + step < 0 || x + step >= width) continue;
          const next = roads[i + width + step];
          if (!isPath(next) || isPath(roads[i + step]) || isPath(roads[i + width])) continue;
          const from = this.projection.tileToWorld(x + 0.5 + step * 0.33, y + 0.83);
          const to = this.projection.tileToWorld(x + 0.5 + step * 0.67, y + 1.17);
          g.lineStyle(step === 1 ? 17 : 8, colours[level < next ? level : next]);
          g.lineBetween(from.x, from.y, to.x, to.y);
        }
      }
    }
  }

  // ── Building placement ─────────────────────────────────────────────────

  /**
   * The footprint of the building being placed, green where it may go and
   * red where it may not (the reason shows in the placement hint), with its
   * door; and a gold outline round the selected building.
   */
  private drawPlacement(): void {
    const g = this.ghost;
    if (!g) return;
    const ui = useGameStore.getState();
    const check = ui.placing ? ui.placementCheck : null;
    const guide = ui.buildOpen && ui.diagonalGrid ? ui.hoveredTile : null;
    const selected = ui.selectedBuildingId === null ? undefined : this.simulation.state.buildings.find((b) => b.id === ui.selectedBuildingId);
    const paths = ui.pathing ? ui.pathCheck : null;
    const pathKey = paths ? paths.tiles.map((t, k) => `${t.x},${t.y}${paths.reasons[k] === null ? '' : '!'}`).join(';') : '-';
    const key = `${check ? `${check.type}:${check.rotation}:${check.x}:${check.y}:${check.ok}:${check.access?.x}:${check.access?.y}` : '-'}|${selected ? `${selected.id}:${selected.stage}` : '-'}|${pathKey}|${guide ? `${guide.x}:${guide.y}` : '-'}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    g.clear();
    this.buildings?.previewPlacement(check);
    const line = this.iso ? 3 : 1.5;
    if (guide) {
      const { world } = this.simulation.state;
      const minX = Math.max(0, guide.x - 4);
      const minY = Math.max(0, guide.y - 4);
      const maxX = Math.min(world.width, guide.x + 5);
      const maxY = Math.min(world.height, guide.y + 5);
      for (let y = minY; y < maxY; y++) {
        for (let x = minX; x < maxX; x++) {
          const pts = this.projection.footprintCorners(x, y, 1, 1);
          g.lineStyle(line * 0.65, 0xffe1a0, 0.45);
          g.strokePoints(pts as unknown as Phaser.Math.Vector2[], true);
          g.lineStyle(line * 0.55, 0x97dcd7, 0.38);
          g.lineBetween(pts[0].x, pts[0].y, pts[2].x, pts[2].y);
          g.lineBetween(pts[1].x, pts[1].y, pts[3].x, pts[3].y);
        }
      }
    }
    if (selected) {
      const pts = this.projection.footprintCorners(selected.x, selected.y, selected.width, selected.height);
      g.lineStyle(line + 1, 0xf2c14e, 0.95);
      g.strokePoints(pts as unknown as Phaser.Math.Vector2[], true);
    }
    if (paths) {
      // The path stroke: each tile green where the path may go, red where it may not.
      paths.tiles.forEach((t, k) => {
        const colour = paths.reasons[k] === null ? 0x7fd36a : 0xe0574a;
        const tile = this.projection.footprintCorners(t.x, t.y, 1, 1);
        g.fillStyle(colour, 0.4);
        g.fillPoints(tile as unknown as Phaser.Math.Vector2[], true);
        g.lineStyle(line * 0.7, colour, 0.9);
        g.strokePoints(tile as unknown as Phaser.Math.Vector2[], true);
      });
    }
    if (!check) return;
    const colour = check.ok ? 0x7fd36a : 0xe0574a;
    const pts = this.projection.footprintCorners(check.x, check.y, check.width, check.height);
    g.fillStyle(colour, 0.32);
    g.fillPoints(pts as unknown as Phaser.Math.Vector2[], true);
    g.lineStyle(line, colour, 0.95);
    g.strokePoints(pts as unknown as Phaser.Math.Vector2[], true);
    if (check.access) {
      const door = this.projection.footprintCorners(check.access.x, check.access.y, 1, 1);
      g.lineStyle(line, 0xf2f2f2, 0.9);
      g.strokePoints(door as unknown as Phaser.Math.Vector2[], true);
    }
  }

  /** The building whose footprint covers a tile (planned ones too), if any. */
  private buildingAt(tx: number, ty: number): number | null {
    for (const b of this.simulation.state.buildings) {
      if (tx >= b.x && tx < b.x + b.width && ty >= b.y && ty < b.y + b.height) return b.id;
    }
    return null;
  }

  // ── Camera & input ─────────────────────────────────────────────────────

  /** The hall of the settlement being viewed (the capital by default). */
  private homePoint(): { x: number; y: number } {
    const { settlements, buildings } = this.simulation.state;
    const viewed = useGameStore.getState().viewedSettlementId;
    const settlement = settlements.find((s) => s.id === viewed && s.status === 'established') ?? settlements[0];
    const hall = buildings.find((b) => b.id === settlement?.storageBuildingId) ?? buildings[0];
    const centre = hall ? buildingCentre(hall) : this.simulation.state.startSite.location;
    return this.projection.tileToWorld(centre.x + 0.5, centre.y + 0.5);
  }

  private setUpCamera(): void {
    const { world } = this.simulation.state;
    const cam = this.cameras.main;
    cam.setBackgroundColor(COLOURS.background);
    cam.setRoundPixels(!this.iso);
    this.cameraController = new CameraController(
      cam,
      (() => {
        const b = this.projection.worldBounds(world.width, world.height);
        return { ...this.cameraSettings(), worldX: b.x, worldY: b.y, worldWidth: b.width, worldHeight: b.height };
      })(),
      this.homePoint(),
    );

    this.unsubscribers.push(
      this.cameraBridge.onHome(() => {
        const home = this.homePoint();
        this.cameraController?.glideTo(home.x, home.y, this.cameraSettings().defaultZoom);
      }),
      this.cameraBridge.onFocus(({ tileX, tileY }) => {
        const p = this.projection.tileToWorld(tileX + 0.5, tileY + 0.5);
        this.cameraController?.glideTo(p.x, p.y);
      }),
    );
  }

  /** Zoom limits for the projection: dimetric tiles are 8× wider, so it starts and stays further out. */
  private cameraSettings(): typeof DEFAULT_CAMERA_SETTINGS {
    if (!this.iso) return DEFAULT_CAMERA_SETTINGS;
    return { ...DEFAULT_CAMERA_SETTINGS, defaultZoom: 0.5, maxZoom: 2, absoluteMinZoom: 0.03, keyPanSpeed: 900 };
  }

  /** The map tile under a screen point, or null off the map. */
  private tileUnder(pointer: Phaser.Input.Pointer): { x: number; y: number } | null {
    const controller = this.cameraController;
    if (!controller) return null;
    const { world } = this.simulation.state;
    const p = controller.screenToWorld(pointer.x, pointer.y);
    const t = this.projection.tileAt(p.x, p.y);
    return t.x >= 0 && t.y >= 0 && t.x < world.width && t.y < world.height ? t : null;
  }

  private setUpInput(): void {
    // Laying paths: a left-button drag paints a stroke of tiles instead of moving the map.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const store = useGameStore.getState();
      if (pointer.button === 2) this.rightStart = { x: pointer.x, y: pointer.y };
      if (pointer.button === 0 && !store.pathing && !store.placing && !store.designating && this.simulation.state.redOnes.parties.length) {
        this.raidStart = this.cameraController?.screenToWorld(pointer.x, pointer.y) ?? null;
      }
      if (!store.pathing || pointer.button !== 0) return;
      const t = this.tileUnder(pointer);
      this.painting = t !== null;
      store.setPathStroke(t ? [t] : []);
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      const controller = this.cameraController;
      if (!controller) return;
      if (this.painting && pointer.leftButtonDown()) {
        const t = this.tileUnder(pointer);
        const store = useGameStore.getState();
        if (t) store.setPathStroke(extendStroke(store.pathStroke, t, store.diagonalGrid));
      } else if (this.raidStart && pointer.leftButtonDown()) {
        if (pointer.getDistance() > CLICK_SLOP_PX) {
          const end = controller.screenToWorld(pointer.x, pointer.y);
          const box = this.raidBounds(this.raidStart, end);
          this.raidBox?.clear().fillStyle(0xffd878, 0.16).fillRectShape(box)
            .lineStyle(1 / this.cameras.main.zoom, 0xffdf9a).strokeRectShape(box);
        }
      } else if (pointer.isDown) controller.dragBy(pointer.x - pointer.prevPosition.x, pointer.y - pointer.prevPosition.y);
      this.updateHover(pointer);
    });
    // Click (not drag) selects the citizen under the cursor for observation, or clears selection.
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const controller = this.cameraController;
      const start = this.raidStart;
      this.raidStart = null;
      this.raidBox?.clear();
      const distance = pointer.button === 2 && this.rightStart
        ? Math.hypot(pointer.x - this.rightStart.x, pointer.y - this.rightStart.y)
        : pointer.getDistance();
      if (pointer.button === 2) this.rightStart = null;
      if (this.painting) {
        this.painting = false;
        const store = useGameStore.getState();
        if (store.pathing && store.pathStroke.length > 0) store.requestPath(store.pathStroke);
        return;
      }
      if (useGameStore.getState().pathing && pointer.button === 2 && distance <= CLICK_SLOP_PX) {
        useGameStore.getState().setPathing(null);
        return;
      }
      if (!controller || !this.citizens || pointer.button === 1) return;
      if (useGameStore.getState().pathing) return;
      const p = controller.screenToWorld(pointer.x, pointer.y);
      const store = useGameStore.getState();
      if (distance > CLICK_SLOP_PX) {
        if (!start || pointer.button !== 0) return;
        const box = this.raidBounds(start, p);
        const ids = new Set<number>();
        for (const c of this.simulation.state.citizens) {
          const party = this.simulation.state.redOnes.fighters.get(c.id)?.partyId;
          const pos = this.citizens.positionOf(c, this.simulation.clock.alpha);
          if (party != null && box.contains(pos.x, pos.y)) ids.add(party);
        }
        store.selectRaids([...ids]);
        return;
      }
      if (store.placing) {
        // Right click puts the building back; left click orders it (Shift keeps placing).
        if (pointer.button === 2) {
          store.setPlacing(null);
          return;
        }
        const { world } = this.simulation.state;
        const { x: tx, y: ty } = this.projection.tileAt(p.x, p.y);
        const shift = (pointer.event as MouseEvent | undefined)?.shiftKey ?? false;
        if (tx >= 0 && ty >= 0 && tx < world.width && ty < world.height) store.requestPlacement(tx, ty, shift);
        return;
      }
      if (store.designating) {
        // Choosing where a new settlement should go: the council judges the spot.
        const { world } = this.simulation.state;
        const { x: tx, y: ty } = this.projection.tileAt(p.x, p.y);
        if (tx >= 0 && ty >= 0 && tx < world.width && ty < world.height) store.setProposal({ x: tx, y: ty });
        this.sinceLabels = Number.POSITIVE_INFINITY;
        return;
      }
      if (pointer.button === 2) {
        if (store.selectedRaids.some((id) => this.simulation.state.redOnes.parties.some((party) => party.id === id))) {
          const tile = this.corruption?.pick(p.x, p.y) ?? this.tileUnder(pointer);
          if (tile) store.requestRaidOrder(tile);
          return;
        }
        // Right click on a building opens its menu at the cursor.
        const t = this.projection.tileAt(p.x, p.y);
        const id = this.buildingAt(t.x, t.y);
        const ev = pointer.event as MouseEvent | undefined;
        if (id !== null) store.openBuildingMenu(id, ev?.clientX ?? pointer.x, ev?.clientY ?? pointer.y);
        else store.closeBuildingMenu();
        return;
      }
      const radius = PICK_RADIUS_PX / Math.max(0.5, this.cameras.main.zoom);
      const citizen = this.citizens.pick(p.x, p.y, radius);
      if (citizen !== null) {
        const party = this.simulation.state.redOnes.fighters.get(citizen)?.partyId;
        if (party == null) store.selectCitizen(citizen);
        else store.selectRaids([party]);
        return;
      }
      // No one there: a building under the cursor is selected (its inspector offers cancel, demolish, queue order).
      const t = this.projection.tileAt(p.x, p.y);
      const building = this.buildingAt(t.x, t.y);
      store.selectCitizen(null);
      store.selectBuilding(building);
    });
    this.input.on('gameout', () => {
      this.raidStart = null;
      this.rightStart = null;
      this.raidBox?.clear();
      this.setHovered(-1);
    });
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

  private raidBounds(a: { x: number; y: number }, b: { x: number; y: number }): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }

  /** What lies under a screen point: the tile (if on the map) and the nearest citizen within reach. */
  pickScreen(screenX: number, screenY: number): { tile: { x: number; y: number } | null; citizenId: number | null } {
    const controller = this.cameraController;
    if (!controller || !this.citizens) return { tile: null, citizenId: null };
    const { world } = this.simulation.state;
    const p = controller.screenToWorld(screenX, screenY);
    const t = this.projection.tileAt(p.x, p.y);
    const inside = t.x >= 0 && t.y >= 0 && t.x < world.width && t.y < world.height;
    const radius = PICK_RADIUS_PX / Math.max(0.5, this.cameras.main.zoom);
    return { tile: inside ? t : null, citizenId: this.citizens.pick(p.x, p.y, radius) };
  }

  private updateHover(pointer: Phaser.Input.Pointer): void {
    const controller = this.cameraController;
    if (!controller) return;
    const { world } = this.simulation.state;
    const p = controller.screenToWorld(pointer.x, pointer.y);
    const { x: tx, y: ty } = this.projection.tileAt(p.x, p.y);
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
    // The view as four tile-space corners (a rectangle top-down, a diamond in dimetric),
    // rounded to 1/4 tile so tiny float jitter doesn't spam the minimap.
    const q = (n: number): number => Math.round(n * 4) / 4;
    const [a, b, c, d] = this.projection.viewQuad({ x: v.x, y: v.y, width: v.width, height: v.height });
    const r = (p: { x: number; y: number }): { x: number; y: number } => ({ x: q(p.x), y: q(p.y) });
    const quad: ViewQuad = [r(a), r(b), r(c), r(d)];
    this.cameraBridge.publishView(quad);
  }
}

function fogTileIndex(fog: number): number {
  return fog === FOG_HIDDEN ? FOG_TILE_INDEX : fog === FOG_MEMORY ? FOG_MEMORY_INDEX : -1;
}

/** What the path layer shows at a tile: road level, or 8 for a bridge. */
function shownRoad(level: number, bridge: number): number {
  return bridge === 1 ? 8 : level;
}
