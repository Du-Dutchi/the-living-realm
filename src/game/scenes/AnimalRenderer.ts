import type Phaser from 'phaser';
import type { Animal } from '../../engine';
import { ANIMAL_CELL_H, ANIMAL_CELL_W, ANIMAL_FOOT_X, ANIMAL_FOOT_Y, animalFrameName, paintAnimalAtlas, type AnimalPose } from '../art/iso/animals';
import type { Projection } from '../projection';
import { renderStats } from '../renderStats';
import { isoDepth } from './BuildingRenderer';
import type { DeepReadonly, WorldView } from '../view/WorldView';

/** Canvas pixels per world unit of the painted atlas: dimetric (sharp at close zoom) and classic (16 px tiles). */
const ISO_RES = 2;
const CLASSIC_RES = 0.42;
/** Dimetric animals stand at the same scale as the figures. */
const ISO_SCALE = 0.75;
/** How high a bird on the wing flies above the ground (world px). */
const FLIGHT_HEIGHT = { iso: 34, classic: 9 } as const;

interface AnimalSprite {
  readonly image: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Ellipse;
  left: boolean;
}

/**
 * The deer, rabbits, boar, sheep, goats and wildfowl of the map (presentation only: the
 * engine's wildlife system moves them). Like citizens, an animal is drawn
 * only on a tile in sight: the fog hides what moves in it.
 */
export class AnimalRenderer {
  drawn = 0;
  private readonly sprites = new Map<number, AnimalSprite>();
  private readonly pool: AnimalSprite[] = [];
  private readonly key: string;
  private readonly iso: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly sim: WorldView,
    private readonly projection: Projection,
    private readonly frontDepthAt: ((tx: number, ty: number) => number) | null,
  ) {
    this.iso = projection.id === 'dimetric';
    const res = this.iso ? ISO_RES : CLASSIC_RES;
    this.key = `animals-${res}`;
    if (!scene.textures.exists(this.key)) {
      const atlas = paintAnimalAtlas(res);
      const tex = scene.textures.addCanvas(this.key, atlas.canvas);
      if (tex) for (const [name, [x, y]] of atlas.frames) tex.add(name, 0, x, y, atlas.cellW, atlas.cellH);
    }
  }

  update(): void {
    const t0 = performance.now();
    const alpha = this.sim.clock.alpha;
    const now = this.scene.time.now;
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const margin = this.iso ? 64 : 24;
    const { width } = this.sim.state.world;
    const alive = new Set<number>();
    const scale = this.iso ? ISO_SCALE / ISO_RES : 1;
    let drawn = 0;
    for (const a of this.sim.state.wildlife.animals) {
      const tx = a.prevX + (a.x - a.prevX) * alpha;
      const ty = a.prevY + (a.y - a.prevY) * alpha;
      const at = this.projection.tileToWorld(tx, ty);
      const off = at.x < view.x - margin || at.x > view.right + margin || at.y < view.y - margin || at.y > view.bottom + margin;
      if (off || this.sim.getTileVisibility(Math.floor(a.y) * width + Math.floor(a.x)) !== 'visible') continue;
      alive.add(a.id);
      drawn++;
      const sprite = this.sprites.get(a.id) ?? this.create(a.id);
      // Facing: by movement across the screen, kept while standing still.
      const dx = this.iso ? a.x - a.prevX - (a.y - a.prevY) : a.x - a.prevX;
      if (Math.abs(dx) > 1e-4) sprite.left = dx < 0;
      const pose = poseOf(a);
      const frame = Math.floor(now / frameMs(pose) + a.id * 0.37) % 2;
      const flying = pose === 'fly';
      const lift = flying ? FLIGHT_HEIGHT[this.iso ? 'iso' : 'classic'] : 0;
      let depth = this.iso ? 2 + (tx + ty) * 0.01 + a.id * 1e-8 : 9.8;
      const front = this.frontDepthAt?.(Math.floor(tx), Math.floor(ty)) ?? 0;
      if (this.iso && depth <= front) depth = front + 1e-6;
      // Penned animals stand inside the ranch's footprint, which is one image sorted by its front corner.
      if (this.iso && a.mode === 'penned' && a.penId !== null) {
        const pen = this.sim.state.buildings.find((x) => x.id === a.penId);
        if (pen) depth = Math.max(depth, isoDepth(pen.x + pen.y + pen.width + pen.height - 1) + pen.id * 1e-7 + 1e-6 + a.id * 1e-9);
      }
      if (flying) depth = 19 + a.id * 1e-8;
      sprite.image
        .setTexture(this.key, animalFrameName(a.species, pose, frame))
        .setPosition(at.x, at.y - lift)
        .setScale(scale)
        .setFlipX(sprite.left)
        .setDepth(depth)
        .setVisible(true);
      sprite.shadow
        .setPosition(at.x, at.y)
        .setSize((this.iso ? 10 : 4) * (flying ? 1 : 0), this.iso ? 4 : 1.6)
        .setDepth(this.iso ? 2 + (tx + ty) * 0.01 : 9.7)
        .setVisible(flying);
    }
    for (const [id, sprite] of this.sprites) {
      if (alive.has(id)) continue;
      sprite.image.setVisible(false);
      sprite.shadow.setVisible(false);
      this.pool.push(sprite);
      this.sprites.delete(id);
    }
    this.drawn = drawn;
    renderStats.animals = drawn;
    renderStats.animalMs = performance.now() - t0;
  }

  private create(id: number): AnimalSprite {
    const sprite =
      this.pool.pop() ??
      ({
        image: this.scene.add.image(0, 0, this.key).setOrigin(ANIMAL_FOOT_X / ANIMAL_CELL_W, ANIMAL_FOOT_Y / ANIMAL_CELL_H),
        shadow: this.scene.add.ellipse(0, 0, 10, 4, 0x140f0a, 0.22),
        left: false,
      } satisfies AnimalSprite);
    this.sprites.set(id, sprite);
    return sprite;
  }

  destroy(): void {
    for (const s of [...this.sprites.values(), ...this.pool]) {
      s.image.destroy();
      s.shadow.destroy();
    }
    this.sprites.clear();
    this.pool.length = 0;
  }
}

function poseOf(a: DeepReadonly<Animal>): AnimalPose {
  if (a.species === 'bird') return a.mode === 'fly' ? 'fly' : 'perch';
  if (a.mode === 'flee') return 'run';
  if (a.mode === 'walk') return 'walk';
  return 'graze';
}

function frameMs(pose: AnimalPose): number {
  switch (pose) {
    case 'run':
      return 110;
    case 'walk':
      return 260;
    case 'fly':
      return 150;
    case 'perch':
      return 900;
    default:
      return 1100;
  }
}
