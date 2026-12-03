import Phaser from 'phaser';
import { BUILDING_DEFS, BuildingType, Terrain, tickToCalendar, type Building } from '../../engine';
import type { LightAnchors } from '../art/iso/buildings';
import { variantFor } from '../art/registry';
import { AUTUMN_LEAVES } from '../palette';
import type { Projection } from '../projection';
import type { DeepReadonly, WorldView } from '../view/WorldView';
import { PARTICLE_FRAMES, createCampfireSheet, lightAnchorsOf, createGlowCanvas, createParticleSheet } from '../tiles/buildings';
import { lightingAt, visualWeather, type Lighting, type VisualWeather } from '../visual/rules';

/** How often (ms) the lists of chimneys, windows and fires are rebuilt. */
const SOURCES_MS = 1000;
const SMOKE_MS = 380;
const WEATHER_MS = 90;
const LEAVES_MS = 260;
const FIRE_FRAME_MS = 130;
/** Most weather particles alive at once (performance guard). */
const MAX_WEATHER = 420;

interface Point {
  readonly x: number;
  readonly y: number;
  /** Dimetric fires sort among buildings and figures. */
  readonly depth?: number;
}

const leafTints = AUTUMN_LEAVES.map((c) => parseInt(c.slice(1), 16));

/** Dimetric world px per top-down world px for effects (a dimetric tile is 128 px across, a top-down one 16). */
const ISO_FX = 4;

/** Effect levels: 'full' everything; 'standard' fewer particles; 'reduced' light only, no particles. */
export type EffectsLevel = 'full' | 'standard' | 'reduced';

/**
 * Atmosphere, drawn over the map and never touching the simulation:
 * day and night (a night shade with lit windows and firelight), smoke from
 * chimneys and forges, a campfire before every communal hall, falling
 * leaves in autumn and petals in spring, and rain or snow. Only what is in
 * sight is lit or smokes, so nothing gives away unseen land. 'Reduced'
 * effects drop the particles but keep the light.
 */
export class EnvironmentRenderer {
  private readonly night: Phaser.GameObjects.Rectangle;
  private readonly smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly leaves: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly rain: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly snow: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly glows: Phaser.GameObjects.Image[] = [];
  private readonly fires: Phaser.GameObjects.Image[] = [];
  private chimneys: Point[] = [];
  private windows: Point[] = [];
  private firePoints: Point[] = [];
  private forest: Point[] = [];
  private sinceSources = Number.POSITIVE_INFINITY;
  private sinceSmoke = 0;
  private sinceWeather = 0;
  private sinceLeaves = 0;
  private sinceFire = 0;
  private fireFrame = 0;
  private shade = 0;
  /** What the light and weather are right now (read by the scene for the soundscape). */
  lighting: Lighting = { darkness: 0, tint: 0, glow: 0 };
  weather: VisualWeather = { kind: 'clear', intensity: 0 };
  level: EffectsLevel = 'full';
  /** Scale of effects in world px (top-down 1). */
  private readonly k: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly simulation: WorldView,
    private readonly projection: Projection,
    /** Dimetric: where a building's art puts its windows and chimneys (from the building renderer). */
    private readonly lightsOf: ((b: DeepReadonly<Building>) => LightAnchors | null) | null = null,
  ) {
    const k = projection.id === 'dimetric' ? ISO_FX : 1;
    this.k = k;
    const fx = scene.textures.addCanvas('fx-particles', createParticleSheet());
    PARTICLE_FRAMES.forEach((name, k) => fx?.add(name, 0, k * 4, 0, 4, 4));
    scene.textures.addCanvas('fx-glow', createGlowCanvas());
    const fire = scene.textures.addCanvas('fx-campfire', createCampfireSheet());
    for (let f = 0; f < 3; f++) fire?.add(`fire-${f}`, 0, f * 12, 0, 12, 12);

    const { world } = simulation.state;
    const bounds = projection.worldBounds(world.width, world.height);
    this.night = scene.add
      .rectangle(bounds.x, bounds.y, bounds.width, bounds.height, 0x0c1430, 0)
      .setOrigin(0, 0)
      .setDepth(20);

    const base = { emitting: false } as const;
    this.smoke = scene.add
      .particles(0, 0, 'fx-particles', {
        ...base,
        frame: 'smoke',
        lifespan: 2600 * (k > 1 ? 1.4 : 1),
        speedX: { min: 1 * k, max: 5 * k },
        speedY: { min: -10 * k, max: -5 * k },
        scale: { start: 0.6 * k, end: 1.8 * k * (k > 1 ? 1.3 : 1) },
        alpha: { start: k > 1 ? 0.38 : 0.5, end: 0 },
      })
      .setDepth(13);
    this.leaves = scene.add
      .particles(0, 0, 'fx-particles', {
        ...base,
        frame: 'leaf',
        lifespan: 4200,
        speedX: { min: 5 * k, max: 14 * k },
        speedY: { min: 5 * k, max: 11 * k },
        scale: k > 1 ? 2.2 : 1,
        alpha: { start: 1, end: 0.2 },
        tint: leafTints,
      })
      .setDepth(14);
    this.rain = scene.add
      .particles(0, 0, 'fx-particles', {
        ...base,
        frame: 'rain',
        lifespan: 520,
        speedX: { min: 25 * k, max: 35 * k },
        speedY: { min: 170 * k, max: 210 * k },
        scaleY: k > 1 ? 3 : 1,
        scaleX: k > 1 ? 1.6 : 1,
        alpha: { start: 0.65, end: 0.35 },
        maxAliveParticles: MAX_WEATHER,
      })
      .setDepth(19);
    this.snow = scene.add
      .particles(0, 0, 'fx-particles', {
        ...base,
        frame: 'snow',
        lifespan: 4200,
        speedX: { min: -7 * k, max: 7 * k },
        speedY: { min: 9 * k, max: 17 * k },
        scale: k > 1 ? 2.4 : 1,
        alpha: { start: 0.95, end: 0.3 },
        maxAliveParticles: MAX_WEATHER,
      })
      .setDepth(19);
  }

  /** Particles alive across all emitters (debug overlay). */
  get particles(): number {
    return this.smoke.getAliveParticleCount() + this.leaves.getAliveParticleCount() + this.rain.getAliveParticleCount() + this.snow.getAliveParticleCount();
  }

  update(deltaMs: number): void {
    const sim = this.simulation;
    const cal = tickToCalendar(sim.clock.tick);
    this.lighting = lightingAt(cal.dayProgress, cal.seasonIndex);
    const h = sim.state.hazards;
    const drought = h.active.some((e) => e.hazard === 'drought');
    const flood = h.active.some((e) => e.hazard === 'flood');
    const day = Math.floor(sim.clock.tick / 200);
    this.weather = visualWeather(day, cal.seasonIndex, sim.state.seed, { drought, flood, wet: h.weather.wet });

    // Night shade eases in and out; rain dims the day a little.
    const target = Math.max(this.lighting.darkness, this.weather.kind === 'rain' ? 0.12 * this.weather.intensity : 0);
    this.shade += (target - this.shade) * Math.min(1, deltaMs / 600);
    // A transparent full-map rectangle still costs a full-screen blend: hide it by day.
    this.night.setVisible(this.shade > 0.004).setFillStyle(this.lighting.tint, this.shade);

    this.sinceSources += deltaMs;
    if (this.sinceSources >= SOURCES_MS) {
      this.sinceSources = 0;
      this.collectSources();
    }
    this.updateLights(deltaMs);
    if (this.level === 'reduced') return;
    const sparse = this.level === 'standard' ? 0.5 : 1;

    const view = this.scene.cameras.main.worldView;
    this.sinceSmoke += deltaMs;
    if (this.sinceSmoke >= SMOKE_MS) {
      this.sinceSmoke = 0;
      const cold = cal.seasonIndex === 3 || cal.seasonIndex === 2 ? 1 : 0;
      for (const p of this.chimneys) {
        if (!view.contains(p.x, p.y)) continue;
        if (Math.random() < (0.55 + 0.35 * cold + 0.2 * this.lighting.glow) * sparse) this.smoke.emitParticleAt(p.x + (Math.random() - 0.5) * this.k, p.y, 1);
      }
    }
    this.sinceLeaves += deltaMs;
    if (this.sinceLeaves >= LEAVES_MS && (cal.seasonIndex === 2 || cal.seasonIndex === 0)) {
      this.sinceLeaves = 0;
      this.leaves.setEmitterFrame(cal.seasonIndex === 2 ? 'leaf' : 'petal');
      const inView = this.forest.filter((p) => view.contains(p.x, p.y));
      for (let k = 0; k < Math.min(4, inView.length); k++) {
        const p = inView[Math.floor(Math.random() * inView.length)];
        if (p && Math.random() < (cal.seasonIndex === 2 ? 0.8 : 0.35)) this.leaves.emitParticleAt(p.x, p.y, 1);
      }
    }
    this.sinceWeather += deltaMs;
    if (this.sinceWeather >= WEATHER_MS && this.weather.kind !== 'clear') {
      this.sinceWeather = 0;
      const emitter = this.weather.kind === 'rain' ? this.rain : this.snow;
      const area = (view.width * view.height) / (this.projection.tileWidth * this.projection.tileHeight);
      const count = Math.min(40 * sparse, Math.ceil(area * 0.012 * sparse * this.weather.intensity * (this.weather.kind === 'rain' ? 1 : 0.35)));
      for (let k = 0; k < count; k++) {
        emitter.emitParticleAt(view.x - 40 * this.k + Math.random() * (view.width + 40 * this.k), view.y - 20 * this.k + Math.random() * view.height, 1);
      }
    }
  }

  /** Rebuilds the chimneys, lit windows, hall fires and nearby woods from what is in sight. */
  private collectSources(): void {
    const sim = this.simulation;
    const { buildings, settlements, world } = sim.state;
    const visible = (tx: number, ty: number): boolean => sim.getTileVisibility(ty * world.width + tx) === 'visible';
    this.chimneys = [];
    this.windows = [];
    this.firePoints = [];
    // Top-down: anchors drawn on the 16 px art. Dimetric: anchors recorded while the building art was painted.
    const iso = this.projection.id === 'dimetric';
    for (const b of buildings) {
      if (b.stage !== 'operating' || b.condition <= 0 || !visible(b.x, b.y)) continue;
      if (iso) {
        const lights = this.lightsOf?.(b);
        if (!lights) continue;
        this.chimneys.push(...lights.chimneys);
        this.windows.push(...lights.windows);
        continue;
      }
      const { x: ox, y: oy } = this.projection.tileToWorld(b.x, b.y);
      const anchors = lightAnchorsOf(b.type, variantFor(b.type, b.id));
      for (const [cx, cy] of anchors.chimneys) this.chimneys.push({ x: ox + cx, y: oy + cy });
      for (const [wx, wy] of anchors.windows) this.windows.push({ x: ox + wx, y: oy + wy });
    }
    for (const s of settlements) {
      const hall = buildings.find((b) => b.id === s.storageBuildingId);
      if (!hall || hall.type !== BuildingType.CommunalHall || !visible(hall.x, hall.y)) continue;
      const def = BUILDING_DEFS[hall.type];
      if (iso) {
        // Before the hall's door (its south-west face), a little out into the yard.
        const tx = hall.x + def.width * 0.5;
        const ty = hall.y + def.height + 0.6;
        const at = this.projection.tileToWorld(tx, ty);
        this.firePoints.push({ x: at.x, y: at.y, depth: 2 + (tx + ty) * 0.01 });
      } else {
        const corner = this.projection.tileToWorld(hall.x + def.width, hall.y + def.height);
        this.firePoints.push({ x: corner.x + 6, y: corner.y - 2 });
      }
    }
    // Woods in sight near the camera (for leaves); sampled sparsely.
    const view = this.scene.cameras.main.worldView;
    const { x0, y0, x1, y1 } = this.projection.tilesInView(view, world.width, world.height);
    const stride = Math.max(1, Math.round(Math.sqrt(((x1 - x0) * (y1 - y0)) / 900)));
    this.forest = [];
    for (let y = y0; y <= y1; y += stride) {
      for (let x = x0; x <= x1; x += stride) {
        const t = world.terrain[y * world.width + x];
        if ((t === Terrain.Forest || t === Terrain.DenseForest) && visible(x, y)) {
          const p = this.projection.tileToWorld(x, y);
          this.forest.push(iso ? { x: p.x, y: p.y - 40 } : { x: p.x + 6, y: p.y + 2 });
        }
      }
    }
  }

  /** Window light and campfires: pooled images, brighter as night falls. */
  private updateLights(deltaMs: number): void {
    const glow = this.lighting.glow;
    this.sinceFire += deltaMs;
    if (this.sinceFire >= FIRE_FRAME_MS) {
      this.sinceFire = 0;
      this.fireFrame = (this.fireFrame + 1) % 3;
    }
    const flicker = 0.85 + Math.random() * 0.15;
    const pool = (list: Phaser.GameObjects.Image[], n: number, make: () => Phaser.GameObjects.Image): void => {
      while (list.length < n) list.push(make());
      for (let k = n; k < list.length; k++) list[k]?.setVisible(false);
    };
    pool(this.glows, glow > 0.02 ? this.windows.length + this.firePoints.length : 0, () =>
      this.scene.add.image(0, 0, 'fx-glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(20.5),
    );
    const k = this.k;
    const iso = k > 1;
    if (glow > 0.02) {
      // Dimetric windows are anchored at the pane's centre; a small warm pool spills from each.
      this.windows.forEach((p, n) =>
        this.glows[n]?.setVisible(true).setPosition(iso ? p.x : p.x + 1, iso ? p.y : p.y + 1).setScale(iso ? 0.55 : 0.45).setAlpha(glow * (iso ? 0.7 : 0.8) * flicker),
      );
      this.firePoints.forEach((p, n) =>
        this.glows[this.windows.length + n]?.setVisible(true).setPosition(p.x, p.y - 4 * k).setScale(1.6 * (iso ? 3 : 1)).setAlpha(glow * 0.9 * flicker),
      );
    }
    pool(this.fires, this.firePoints.length, () => this.scene.add.image(0, 0, 'fx-campfire', 'fire-0').setDepth(8));
    this.firePoints.forEach((p, n) =>
      this.fires[n]
        ?.setVisible(true)
        .setPosition(p.x, iso ? p.y : p.y - 4)
        .setOrigin(0.5, iso ? 0.85 : 0.5)
        .setScale(iso ? 3.2 : 1)
        .setDepth(p.depth ?? 8)
        .setFrame(`fire-${this.fireFrame}`),
    );
  }
}
