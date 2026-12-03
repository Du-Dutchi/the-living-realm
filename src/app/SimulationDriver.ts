import type { Simulation, SimSnapshot } from '../engine';

/**
 * Drives the headless simulation from the browser's animation frame loop and
 * publishes throttled snapshots for the UI.
 *
 * Deliberately separate from Phaser: rendering is a passive observer of the
 * simulation. When the sim moves into a Web Worker, only this driver changes.
 */
export class SimulationDriver {
  private frameHandle: number | null = null;
  private lastFrameTime = 0;
  private lastPublishTime = 0;

  constructor(
    private readonly simulation: Simulation,
    private readonly publish: (snapshot: SimSnapshot) => void,
    /** The settlement the player is looking at (its figures fill the snapshot). */
    private readonly viewed: () => number | null = () => null,
    private readonly publishIntervalMs = 200,
  ) {}

  start(): void {
    if (this.frameHandle !== null) return;
    this.lastFrameTime = performance.now();
    this.publishNow();
    this.frameHandle = requestAnimationFrame(this.frame);
  }

  stop(): void {
    if (this.frameHandle !== null) cancelAnimationFrame(this.frameHandle);
    this.frameHandle = null;
  }

  /** Push a snapshot immediately (e.g. right after a control change). */
  publishNow(): void {
    this.lastPublishTime = performance.now();
    this.publish(this.simulation.getSnapshot(this.viewed() ?? undefined));
  }

  private readonly frame = (now: number): void => {
    const delta = now - this.lastFrameTime;
    this.lastFrameTime = now;
    this.simulation.advance(delta);
    if (now - this.lastPublishTime >= this.publishIntervalMs) this.publishNow();
    this.frameHandle = requestAnimationFrame(this.frame);
  };
}
