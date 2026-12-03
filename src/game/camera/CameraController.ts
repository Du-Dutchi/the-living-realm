import type Phaser from 'phaser';

export interface CameraSettings {
  /** World size in pixels. */
  worldWidth: number;
  worldHeight: number;
  /** Top-left of the world in pixels (0 for top-down; negative x for a dimetric diamond). */
  worldX?: number;
  worldY?: number;
  defaultZoom: number;
  maxZoom: number;
  /** Lowest zoom never goes below this even if the whole map would fit. */
  absoluteMinZoom: number;
  /** Screen pixels per second for keyboard panning. */
  keyPanSpeed: number;
  /** Exponential smoothing rate (1/s). Higher = snappier. */
  smoothing: number;
  /** Multiplicative zoom change per wheel notch. */
  wheelZoomStep: number;
}

export const DEFAULT_CAMERA_SETTINGS: Omit<CameraSettings, 'worldWidth' | 'worldHeight'> = {
  defaultZoom: 1,
  maxZoom: 4,
  absoluteMinZoom: 0.15,
  keyPanSpeed: 900,
  smoothing: 12,
  wheelZoomStep: 1.2,
};

interface ZoomAnchor {
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
}

/**
 * Smooth RTS-style camera. Tracks a *target* centre and zoom and eases the
 * real camera towards them each frame. Clamps to map bounds manually (Phaser's
 * own bounds fight with smoothed zooming).
 *
 * - Drag: moves immediately (1:1 with the cursor feels best).
 * - Keys, minimap focus, "home": move the target; the camera glides.
 * - Wheel: changes target zoom, keeping the world point under the cursor fixed.
 */
export class CameraController {
  private centreX: number;
  private centreY: number;
  private zoom: number;
  private targetX: number;
  private targetY: number;
  private targetZoom: number;
  private anchor: ZoomAnchor | null = null;

  constructor(
    private readonly cam: Phaser.Cameras.Scene2D.Camera,
    private readonly settings: CameraSettings,
    start: { x: number; y: number },
  ) {
    this.centreX = this.targetX = start.x;
    this.centreY = this.targetY = start.y;
    this.zoom = this.targetZoom = settings.defaultZoom;
    this.apply();
  }

  get minZoom(): number {
    const fit = Math.min(this.cam.width / this.settings.worldWidth, this.cam.height / this.settings.worldHeight);
    return Math.max(this.settings.absoluteMinZoom, fit);
  }

  /** Visible world rectangle in pixels. */
  get worldView(): { x: number; y: number; width: number; height: number } {
    const w = this.cam.width / this.zoom;
    const h = this.cam.height / this.zoom;
    return { x: this.centreX - w / 2, y: this.centreY - h / 2, width: w, height: h };
  }

  screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    return {
      x: this.centreX + (screenX - this.cam.width / 2) / this.zoom,
      y: this.centreY + (screenY - this.cam.height / 2) / this.zoom,
    };
  }

  dragBy(screenDx: number, screenDy: number): void {
    this.anchor = null;
    this.centreX -= screenDx / this.zoom;
    this.centreY -= screenDy / this.zoom;
    this.clampCentre();
    this.targetX = this.centreX;
    this.targetY = this.centreY;
  }

  /** Keyboard input: direction components in -1..1. */
  pan(dirX: number, dirY: number, deltaMs: number): void {
    if (dirX === 0 && dirY === 0) return;
    this.anchor = null;
    const step = (this.settings.keyPanSpeed * deltaMs) / 1000 / this.zoom;
    this.targetX += dirX * step;
    this.targetY += dirY * step;
    this.clampTarget();
  }

  zoomAt(screenX: number, screenY: number, wheelDeltaY: number): void {
    const factor = wheelDeltaY > 0 ? 1 / this.settings.wheelZoomStep : this.settings.wheelZoomStep;
    this.targetZoom = clamp(this.targetZoom * factor, this.minZoom, this.settings.maxZoom);
    const world = this.screenToWorld(screenX, screenY);
    this.anchor = { screenX, screenY, worldX: world.x, worldY: world.y };
  }

  /** Glide to centre on a world point, optionally changing zoom. */
  glideTo(worldX: number, worldY: number, zoom?: number): void {
    this.anchor = null;
    this.targetX = worldX;
    this.targetY = worldY;
    if (zoom !== undefined) this.targetZoom = clamp(zoom, this.minZoom, this.settings.maxZoom);
    this.clampTarget();
  }

  update(deltaMs: number): void {
    const t = 1 - Math.exp((-this.settings.smoothing * deltaMs) / 1000);
    this.targetZoom = clamp(this.targetZoom, this.minZoom, this.settings.maxZoom);
    this.zoom += (this.targetZoom - this.zoom) * t;
    if (Math.abs(this.targetZoom - this.zoom) < 1e-4) this.zoom = this.targetZoom;

    if (this.anchor) {
      // Keep the anchored world point under the cursor while zoom eases.
      const a = this.anchor;
      this.centreX = a.worldX - (a.screenX - this.cam.width / 2) / this.zoom;
      this.centreY = a.worldY - (a.screenY - this.cam.height / 2) / this.zoom;
      this.clampCentre();
      this.targetX = this.centreX;
      this.targetY = this.centreY;
      if (this.zoom === this.targetZoom) this.anchor = null;
    } else {
      this.clampTarget();
      this.centreX += (this.targetX - this.centreX) * t;
      this.centreY += (this.targetY - this.centreY) * t;
      this.clampCentre();
    }
    this.apply();
  }

  private apply(): void {
    this.cam.setZoom(this.zoom);
    this.cam.centerOn(this.centreX, this.centreY);
  }

  private clampAxis(value: number, viewSize: number, worldSize: number, origin = 0): number {
    const half = viewSize / 2;
    if (worldSize <= viewSize) return origin + worldSize / 2;
    return clamp(value, origin + half, origin + worldSize - half);
  }

  private clampCentre(): void {
    this.centreX = this.clampAxis(this.centreX, this.cam.width / this.zoom, this.settings.worldWidth, this.settings.worldX);
    this.centreY = this.clampAxis(this.centreY, this.cam.height / this.zoom, this.settings.worldHeight, this.settings.worldY);
  }

  private clampTarget(): void {
    this.targetX = this.clampAxis(this.targetX, this.cam.width / this.targetZoom, this.settings.worldWidth, this.settings.worldX);
    this.targetY = this.clampAxis(this.targetY, this.cam.height / this.targetZoom, this.settings.worldHeight, this.settings.worldY);
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
