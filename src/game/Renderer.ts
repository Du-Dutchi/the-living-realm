/**
 * Renderers: how the realm is drawn, behind one interface, so the view can
 * be swapped (top-down today, 2:1 dimetric in graphics Phase 02) or switched
 * off entirely, without touching the simulation or the UI.
 *
 * A renderer gets a read-only WorldView (never the Simulation) and the
 * camera bridge; it draws, handles the camera and reports hover and clicks
 * through the stores like before. It must never change simulation state.
 */
import type Phaser from 'phaser';
import type { CameraBridge } from './CameraBridge';
import { createPhaserGame } from './createGame';
import { DIMETRIC, ORTHO, type Projection } from './projection';
import type { WorldScene } from './scenes/WorldScene';
import type { WorldView } from './view/WorldView';

export const RENDERER_IDS = ['ortho', 'iso', 'none'] as const;
export type RendererId = (typeof RENDERER_IDS)[number];

export interface PickResult {
  readonly tile: { readonly x: number; readonly y: number } | null;
  readonly citizenId: number | null;
}

export interface Renderer {
  readonly id: RendererId;
  /** How tiles map to the screen (null when nothing is drawn). */
  readonly projection: Projection | null;
  readonly capabilities: { readonly draws: boolean; readonly picking: boolean };
  mount(container: HTMLElement): void;
  destroy(): void;
  /** What lies under a point of the renderer's canvas. */
  pick(screenX: number, screenY: number): PickResult;
}

/**
 * Phaser map renderer for a projection: top-down 16 px tiles ('ortho', the
 * classic view) or 2:1 dimetric 128 × 64 tiles ('iso', graphics Phase 02+).
 */
export class PhaserMapRenderer implements Renderer {
  readonly capabilities = { draws: true, picking: true } as const;
  private game: Phaser.Game | null = null;

  constructor(
    readonly id: 'ortho' | 'iso',
    readonly projection: Projection,
    private readonly view: WorldView,
    private readonly bridge: CameraBridge,
  ) {}

  mount(container: HTMLElement): void {
    this.game = createPhaserGame(container, this.view, this.bridge, this.projection);
  }

  destroy(): void {
    this.game?.destroy(true);
    this.game = null;
  }

  pick(screenX: number, screenY: number): PickResult {
    const scene = this.game?.scene.getScene('world') as WorldScene | undefined;
    return scene?.pickScreen ? scene.pickScreen(screenX, screenY) : { tile: null, citizenId: null };
  }
}

/** Draws nothing: the simulation and the panels run without a map (testing, profiling). */
export class NullRenderer implements Renderer {
  readonly id = 'none' as const;
  readonly projection = null;
  readonly capabilities = { draws: false, picking: false } as const;
  private note: HTMLElement | null = null;

  mount(container: HTMLElement): void {
    const note = document.createElement('div');
    note.className = 'renderer-off';
    note.textContent = 'Map rendering is off (renderer=none). The realm keeps running; panels and the minimap still work.';
    container.append(note);
    this.note = note;
  }

  destroy(): void {
    this.note?.remove();
    this.note = null;
  }

  pick(): PickResult {
    return { tile: null, citizenId: null };
  }
}

export function isRendererId(v: unknown): v is RendererId {
  return typeof v === 'string' && (RENDERER_IDS as readonly string[]).includes(v);
}

export function createRenderer(id: RendererId, view: WorldView, bridge: CameraBridge): Renderer {
  if (id === 'none') return new NullRenderer();
  return id === 'iso' ? new PhaserMapRenderer('iso', DIMETRIC, view, bridge) : new PhaserMapRenderer('ortho', ORTHO, view, bridge);
}
