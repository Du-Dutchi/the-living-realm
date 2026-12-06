import type Phaser from 'phaser';
import type { Stage } from '../registry';
import type { LightAnchors } from '../iso/buildings';

const PREFIX = 'pilot-atlas-';
const POSES = new Set(['idle', 'walk', 'chop', 'carry']);

export interface AtlasFrame {
  readonly page: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly anchor: { readonly x: number; readonly y: number };
  readonly scale: number;
}

export interface HouseLook { readonly body: string; readonly shadow: string; readonly lights?: LightAnchors }
interface AtlasPage { readonly id: string; readonly file: string; readonly width: number; readonly height: number }
interface PilotManifest {
  readonly version: 2;
  readonly pages: readonly AtlasPage[];
  readonly frames: Readonly<Record<string, AtlasFrame>>;
  readonly houses: Readonly<Record<string, HouseLook>>;
  readonly clips: Readonly<Record<string, readonly string[]>>;
  readonly citizenShadow: string;
}

export function pilotHouseFamily(age: number): 'early' | 'feudal' | 'castle' | 'imperial' {
  return age >= 5 ? 'imperial' : age >= 3 ? 'castle' : age === 2 ? 'feudal' : 'early';
}

export function pilotAnimationPhase(pose: string, timeMs: number, distance: number, offset: number): number {
  if (pose === 'walk' || pose === 'carry') return (distance / 0.37 + offset) % 1;
  return (timeMs / (pose === 'chop' ? 860 : 1400) + offset) % 1;
}

function validFrame(f: AtlasFrame, pages: ReadonlyMap<string, AtlasPage>): boolean {
  const page = f && pages.get(f.page);
  return !!page && [f.x, f.y, f.width, f.height].every(Number.isInteger) && f.x >= 0 && f.y >= 0 && f.width > 0 && f.height > 0
    && f.x + f.width <= page.width && f.y + f.height <= page.height && Number.isFinite(f.scale) && f.scale > 0 && f.scale <= 1
    && !!f.anchor && f.anchor.x >= 0 && f.anchor.x < f.width && f.anchor.y >= 0 && f.anchor.y < f.height;
}

/** The pilot is optional. Invalid pages or missing looks leave their procedural fallback visible. */
export class PilotAtlas {
  private manifest: PilotManifest | null = null;
  private loaded = false;

  constructor(private readonly scene: Phaser.Scene, private readonly isEnabled: () => boolean) {
    void this.load();
  }

  get active(): boolean { return this.loaded && this.isEnabled(); }

  private async load(): Promise<void> {
    try {
      const dir = `${import.meta.env.BASE_URL}assets/sprites/blender-pilot/`;
      const res = await fetch(`${dir}pilot.json`);
      if (!res.ok) return;
      const data = await res.json() as Partial<PilotManifest>;
      if (data.version !== 2 || !data.frames || !data.houses || !data.clips || !data.citizenShadow
        || !Array.isArray(data.pages) || !this.scene.sys.isActive()) return;
      const pages = new Map(data.pages.map(page => [page.id, page]));
      if (pages.size > 12 || pages.size !== data.pages.length || !data.pages.every(p => /^[a-z0-9-]+$/.test(p.id)
        && /^[a-z0-9-]+\.png$/.test(p.file) && Number.isInteger(p.width) && Number.isInteger(p.height)
        && p.width > 0 && p.width <= 2048 && p.height > 0 && p.height <= 2048)) return;
      this.manifest = data as PilotManifest;
      const actorFrames = [...Object.values(data.clips).flat(), data.citizenShadow];
      const actorPages = new Set(actorFrames.map(name => data.frames?.[name]?.page));
      const artwork = data.pages.filter(page => actorPages.has(page.id));
      if (!artwork.length) return;
      for (const page of artwork) this.scene.load.image(PREFIX + page.id, `${dir}${page.file}`);
      this.scene.load.once('complete', () => {
        if (!this.scene.sys.isActive()) return;
        for (const [name, frame] of Object.entries(this.manifest?.frames ?? {})) {
          if (!validFrame(frame, pages)) continue;
          const key = PREFIX + frame.page;
          if (!this.scene.textures.exists(key)) continue;
          const texture = this.scene.textures.get(key);
          const size = texture.getSourceImage();
          const page = pages.get(frame.page);
          if (size.width === page?.width && size.height === page.height) texture.add(name, 0, frame.x, frame.y, frame.width, frame.height);
        }
        this.loaded = true;
      });
      this.scene.load.start();
    } catch {
      this.manifest = null;
    }
  }

  frame(id: string): AtlasFrame | null {
    const entry = this.manifest?.frames[id];
    const key = entry && PREFIX + entry.page;
    return entry && key && this.scene.textures.exists(key) && this.scene.textures.get(key).has(id) ? entry : null;
  }

  apply(image: Phaser.GameObjects.Image, id: string): boolean {
    const frame = this.frame(id);
    if (!frame) return false;
    if (image.texture.key !== PREFIX + frame.page || image.frame.name !== id) image.setTexture(PREFIX + frame.page, id);
    image.setOrigin(frame.anchor.x / frame.width, frame.anchor.y / frame.height).setScale(frame.scale);
    return true;
  }

  owns(image: Phaser.GameObjects.Image): boolean { return image.texture.key.startsWith(PREFIX); }

  house(age: number, stage: Stage, rotation: number): HouseLook | null {
    const look = this.manifest?.houses[`${pilotHouseFamily(age)}:${stage}:${rotation}`];
    return this.active && look && this.frame(look.body) && this.frame(look.shadow) ? look : null;
  }

  actor(pose: string, facing: number, phase: number): string | null {
    if (!this.active || !POSES.has(pose)) return null;
    const clip = this.manifest?.clips[`${pose}:${facing}`];
    if (!Array.isArray(clip) || !clip.length) return null;
    const id = clip[Math.floor(Math.min(0.99999, Math.max(0, phase)) * clip.length)];
    return id && this.frame(id) ? id : null;
  }

  get citizenShadow(): string { return this.manifest?.citizenShadow ?? ''; }
}
