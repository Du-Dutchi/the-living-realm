import { EventBus } from '../engine';

/** A tile-space point. */
export interface TileCorner {
  readonly x: number;
  readonly y: number;
}

/**
 * The visible area as four tile-space corners (top-left, top-right,
 * bottom-right, bottom-left of the screen). A rectangle in the top-down
 * view, a diamond in a dimetric one.
 */
export type ViewQuad = readonly [TileCorner, TileCorner, TileCorner, TileCorner];

/** Tile-space bounding box of a view quad. */
export function quadBounds(q: ViewQuad): { x: number; y: number; width: number; height: number } {
  const xs = q.map((c) => c.x);
  const ys = q.map((c) => c.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

interface CameraBridgeEvents {
  /** Renderer → UI: the visible area changed (fires at most once per frame). */
  view: ViewQuad;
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
  private lastView: ViewQuad | null = null;

  get view(): ViewQuad | null {
    return this.lastView;
  }

  publishView(view: ViewQuad): void {
    const last = this.lastView;
    if (last && last.every((c, k) => c.x === view[k]?.x && c.y === view[k]?.y)) return;
    this.lastView = view;
    this.bus.emit('view', view);
  }

  onView(listener: (view: ViewQuad) => void): () => void {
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
