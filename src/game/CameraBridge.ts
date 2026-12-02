import { EventBus } from '../engine';

/** Visible area in tile coordinates. */
export interface ViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CameraBridgeEvents {
  /** Renderer → UI: the visible area changed (fires at most once per frame). */
  view: ViewRect;
  /** UI → renderer: glide the camera to centre on a tile. */
  focus: { tileX: number; tileY: number };
  /** UI → renderer: glide back to the founding settlement at the default zoom. */
  home: undefined;
}

/**
 * Decoupled channel between the React UI (minimap, buttons, hotkeys) and the
 * Phaser camera. Neither side imports the other; both talk to this bridge.
 * High-frequency view updates bypass React state entirely.
 */
export class CameraBridge {
  private readonly bus = new EventBus<CameraBridgeEvents>();
  private lastView: ViewRect | null = null;

  get view(): ViewRect | null {
    return this.lastView;
  }

  publishView(view: ViewRect): void {
    const last = this.lastView;
    if (last && last.x === view.x && last.y === view.y && last.width === view.width && last.height === view.height) return;
    this.lastView = view;
    this.bus.emit('view', view);
  }

  onView(listener: (view: ViewRect) => void): () => void {
    return this.bus.on('view', listener);
  }

  focusTile(tileX: number, tileY: number): void {
    this.bus.emit('focus', { tileX, tileY });
  }

  onFocus(listener: (target: { tileX: number; tileY: number }) => void): () => void {
    return this.bus.on('focus', listener);
  }

  returnHome(): void {
    this.bus.emit('home', undefined);
  }

  onHome(listener: () => void): () => void {
    return this.bus.on('home', listener);
  }

  dispose(): void {
    this.bus.clear();
  }
}
