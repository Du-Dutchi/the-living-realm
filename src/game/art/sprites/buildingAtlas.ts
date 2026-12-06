import type Phaser from 'phaser';
import { BUILDING_DEFS, BuildingType, type BuildingRotation } from '../../../engine';
import type { Stage } from '../registry';
import type { LightAnchors } from '../iso/buildings';
import type { CropStage } from '../../visual/rules';
import type { AtlasFrame } from './pilotAtlas';
import { pilotHouseFamily } from './pilotAtlas';

const ROOT = `${import.meta.env.BASE_URL}assets/sprites/buildings/`;
const PREFIX = 'blender-building-';
const BUDGET = 64 * 2 ** 20;
const LOAD_SLOTS = 3;
const MIN_IDLE_MS = 1500;

export interface BuildingFrame {
  readonly body: string;
  readonly shadow: string;
  readonly lights?: LightAnchors;
}

interface Page {
  readonly id: string;
  readonly file: string;
  readonly width: number;
  readonly height: number;
}

interface Catalog {
  readonly version: 3;
  readonly pages: readonly Page[];
  readonly frames: Readonly<Record<string, AtlasFrame>>;
  readonly looks: Readonly<Record<string, BuildingFrame>>;
}

interface Resident {
  readonly bytes: number;
  used: number;
}

export function buildingLookKey(type: BuildingType, age: number, stage: Stage, crop: CropStage, extra: boolean,
  rotation: BuildingRotation, variant: number): string {
  if (BUILDING_DEFS[type].defenceHealth && type !== BuildingType.Tower) return `${type}:utility:${stage}:${variant}:0`;
  if (type === BuildingType.Farm) {
    const look = stage === 'complete' ? `${crop}${variant % 2 ? '-vegetable' : ''}` : 'bare';
    return `${type}:utility:${stage}:${look}:${rotation}`;
  }
  const family = type === BuildingType.Tower ? 'utility' : pilotHouseFamily(age);
  const look = stage !== 'complete' ? 'normal' : crop === 'snow' ? (extra ? 'snow-extra' : 'snow') : extra ? 'extra' : 'normal';
  return `${type}:${family}:${stage}:${look}:${rotation}`;
}

function validFrame(frame: AtlasFrame, page: Page): boolean {
  return [frame.x, frame.y, frame.width, frame.height].every(Number.isInteger)
    && frame.x >= 0 && frame.y >= 0 && frame.width > 0 && frame.height > 0
    && frame.x + frame.width <= page.width && frame.y + frame.height <= page.height
    && Number.isFinite(frame.scale) && frame.scale > 0 && frame.scale <= 1 && !!frame.anchor
    && frame.anchor.x >= 0 && frame.anchor.x < frame.width && frame.anchor.y >= 0 && frame.anchor.y < frame.height;
}

/** Loads only visible looks and placement previews, under a decoded texture budget. */
export class BuildingAtlas {
  private catalog: Catalog | null = null;
  private readonly pages = new Map<string, Page>();
  private readonly frames = new Map<string, Map<string, AtlasFrame>>();
  private readonly resident = new Map<string, Resident>();
  private readonly failed = new Set<string>();
  private readonly loading = new Map<string, number>();
  private stopped = false;
  private bytes = 0;

  constructor(private readonly scene: Phaser.Scene, private readonly enabled: () => boolean) {
    scene.events.once('shutdown', () => {
      this.stopped = true;
      for (const id of this.resident.keys()) this.scene.textures.remove(PREFIX + id);
      this.resident.clear();
    });
    void this.readCatalog();
  }

  get residentBytes(): number { return this.bytes; }

  private async readCatalog(): Promise<void> {
    try {
      const response = await fetch(ROOT + 'catalog.json');
      if (!response.ok || this.stopped) return;
      const data = await response.json() as Catalog;
      if (data.version !== 3 || !Array.isArray(data.pages) || !data.looks || !data.frames || this.stopped) return;
      for (const page of data.pages) {
        if (!/^[a-z0-9-]+$/.test(page.id) || page.file !== `${page.id}.png`
          || !Number.isInteger(page.width) || !Number.isInteger(page.height)
          || page.width < 1 || page.height < 1 || page.width > 2048 || page.height > 2048
          || this.pages.has(page.id)) return;
        this.pages.set(page.id, page);
        this.frames.set(page.id, new Map());
      }
      for (const [name, frame] of Object.entries(data.frames)) {
        const page = frame && this.pages.get(frame.page);
        if (page && validFrame(frame, page)) this.frames.get(page.id)?.set(name, frame);
      }
      this.catalog = data;
    } catch {
      // The procedural render remains available offline or with an incomplete pack.
    }
  }

  look(type: BuildingType, age: number, stage: Stage, crop: CropStage, extra: boolean,
    rotation: BuildingRotation, variant: number): BuildingFrame | null {
    if (this.stopped || !this.enabled()) return null;
    const item = this.catalog?.looks[buildingLookKey(type, age, stage, crop, extra, rotation, variant)];
    if (!item) return null;
    const body = this.ensure(item.body);
    const shadow = this.ensure(item.shadow);
    return body && shadow ? item : null;
  }

  touchImage(image: Phaser.GameObjects.Image): void {
    const key = image.texture.key;
    if (!key.startsWith(PREFIX)) return;
    const resource = this.resident.get(key.slice(PREFIX.length));
    if (resource) resource.used = this.scene.time.now;
  }

  apply(image: Phaser.GameObjects.Image, name: string): boolean {
    const frame = this.catalog?.frames[name];
    const key = frame && PREFIX + frame.page;
    if (!frame || !key || !this.scene.textures.exists(key) || !this.scene.textures.get(key).has(name)) return false;
    if (image.texture.key !== key || image.frame.name !== name) image.setTexture(key, name);
    image.setOrigin(frame.anchor.x / frame.width, frame.anchor.y / frame.height).setScale(frame.scale);
    return true;
  }

  private ensure(name: string): boolean {
    const frame = this.catalog?.frames[name];
    if (!frame) return false;
    const page = this.pages.get(frame.page);
    if (!page || !this.frames.get(page.id)?.has(name)) return false;
    const resource = this.resident.get(page.id);
    if (resource) {
      resource.used = this.scene.time.now;
      return true;
    }
    if (this.loading.size < LOAD_SLOTS && !this.loading.has(page.id) && !this.failed.has(page.id)) {
      const bytes = page.width * page.height * 4;
      if (this.reserve(bytes)) {
        this.loading.set(page.id, bytes);
        void this.loadPage(page, bytes);
      }
    }
    return false;
  }

  private reserve(size: number): boolean {
    const pending = Array.from(this.loading.values()).reduce((sum, bytes) => sum + bytes, 0);
    if (this.bytes + pending + size <= BUDGET) return true;
    const cutoff = this.scene.time.now - MIN_IDLE_MS;
    for (const [id, resource] of this.resident) {
      if (resource.used >= cutoff) continue;
      this.scene.textures.remove(PREFIX + id);
      this.resident.delete(id);
      this.bytes -= resource.bytes;
      if (this.bytes + pending + size <= BUDGET) return true;
    }
    return false;
  }

  private async loadPage(page: Page, bytes: number): Promise<void> {
    try {
      const image = new Image();
      image.src = ROOT + page.file;
      await image.decode();
      if (this.stopped) return;
      if (image.naturalWidth !== page.width || image.naturalHeight !== page.height) throw Error('Unexpected atlas dimensions');
      const texture = this.scene.textures.addImage(PREFIX + page.id, image);
      if (!texture) throw Error('Unable to create building atlas texture');
      const frames = this.frames.get(page.id);
      if (frames) for (const [name, f] of frames) texture.add(name, 0, f.x, f.y, f.width, f.height);
      this.resident.set(page.id, { bytes, used: this.scene.time.now });
      this.bytes += bytes;
    } catch {
      this.failed.add(page.id);
    } finally {
      this.loading.delete(page.id);
    }
  }
}
