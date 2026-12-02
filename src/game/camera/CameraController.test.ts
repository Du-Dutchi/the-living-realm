import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { CameraController, DEFAULT_CAMERA_SETTINGS } from './CameraController';

/** Minimal stand-in for a Phaser camera: only what the controller touches. */
function fakeCamera(width = 800, height = 600) {
  const cam = {
    width,
    height,
    zoom: 1,
    cx: 0,
    cy: 0,
    setZoom(z: number) {
      cam.zoom = z;
      return cam;
    },
    centerOn(x: number, y: number) {
      cam.cx = x;
      cam.cy = y;
      return cam;
    },
  };
  return cam;
}

const WORLD_PX = 4096;
const make = (start = { x: 2048, y: 2048 }) => {
  const cam = fakeCamera();
  const controller = new CameraController(
    cam as unknown as Phaser.Cameras.Scene2D.Camera,
    { ...DEFAULT_CAMERA_SETTINGS, worldWidth: WORLD_PX, worldHeight: WORLD_PX },
    start,
  );
  return { cam, controller };
};
const settle = (c: CameraController) => {
  for (let i = 0; i < 300; i++) c.update(16);
};

describe('CameraController', () => {
  it('starts centred on the given point at the default zoom', () => {
    const { cam } = make();
    expect(cam.cx).toBe(2048);
    expect(cam.zoom).toBe(DEFAULT_CAMERA_SETTINGS.defaultZoom);
  });

  it('glides smoothly rather than jumping', () => {
    const { cam, controller } = make();
    controller.glideTo(3000, 2048);
    controller.update(16);
    expect(cam.cx).toBeGreaterThan(2048);
    expect(cam.cx).toBeLessThan(3000);
    settle(controller);
    expect(cam.cx).toBeCloseTo(3000, 0);
  });

  it('clamps the view inside the map bounds', () => {
    const { cam, controller } = make();
    controller.glideTo(-5000, 99999);
    settle(controller);
    expect(cam.cx).toBeCloseTo(400, 0); // half viewport width at zoom 1
    expect(cam.cy).toBeCloseTo(WORLD_PX - 300, 0);
    controller.dragBy(5000, 0);
    expect(cam.cx).toBeGreaterThanOrEqual(400);
  });

  it('keeps the world point under the cursor fixed while zooming', () => {
    const { controller } = make();
    const before = controller.screenToWorld(600, 200);
    controller.zoomAt(600, 200, -1);
    settle(controller);
    const after = controller.screenToWorld(600, 200);
    expect(after.x).toBeCloseTo(before.x, 1);
    expect(after.y).toBeCloseTo(before.y, 1);
  });

  it('limits zoom-out to roughly fitting the whole map', () => {
    const { cam, controller } = make();
    for (let i = 0; i < 40; i++) controller.zoomAt(400, 300, 1);
    settle(controller);
    expect(cam.zoom).toBeCloseTo(Math.max(DEFAULT_CAMERA_SETTINGS.absoluteMinZoom, 600 / WORLD_PX), 3);
  });

  it('pans with keyboard input scaled by zoom', () => {
    const { cam, controller } = make();
    controller.pan(1, 0, 1000);
    settle(controller);
    expect(cam.cx).toBeCloseTo(2048 + DEFAULT_CAMERA_SETTINGS.keyPanSpeed, 0);
  });
});
