import { TIME } from '../config/balance';

/** The only speeds the player can choose. */
export const SIM_SPEEDS = [1, 2, 5, 10] as const;
export type SimSpeed = (typeof SIM_SPEEDS)[number];

export function isSimSpeed(value: number): value is SimSpeed {
  return (SIM_SPEEDS as readonly number[]).includes(value);
}

export interface ClockOptions {
  ticksPerSecond: number;
  maxFrameDeltaMs: number;
  maxTicksPerAdvance: number;
}

export interface AdvanceResult {
  ticksRun: number;
  /** Simulated milliseconds discarded because the tick cap was hit. */
  droppedMs: number;
}

const DEFAULT_OPTIONS: ClockOptions = {
  ticksPerSecond: TIME.TICKS_PER_SECOND,
  maxFrameDeltaMs: TIME.MAX_FRAME_DELTA_MS,
  maxTicksPerAdvance: TIME.MAX_TICKS_PER_ADVANCE,
};

/**
 * Fixed-timestep simulation clock.
 *
 * Real elapsed time is fed in via advance(); it is scaled by the current speed
 * and converted into a whole number of fixed-length ticks. The simulation
 * therefore behaves identically at every speed: 10x simply runs ten times as
 * many identical ticks per real second. Render code uses `alpha` to
 * interpolate between the last two ticks for smooth motion.
 */
export class SimulationClock {
  readonly tickDurationMs: number;
  private readonly options: ClockOptions;
  private accumulatorMs = 0;
  private currentTick = 0;
  private isPaused = false;
  private currentSpeed: SimSpeed = 1;

  constructor(options: Partial<ClockOptions> = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    if (this.options.ticksPerSecond <= 0) throw new Error('ticksPerSecond must be positive');
    this.tickDurationMs = 1000 / this.options.ticksPerSecond;
  }

  get tick(): number {
    return this.currentTick;
  }

  get paused(): boolean {
    return this.isPaused;
  }

  get speed(): SimSpeed {
    return this.currentSpeed;
  }

  /** Progress (0..1) from the last completed tick towards the next one. */
  get alpha(): number {
    return Math.min(1, this.accumulatorMs / this.tickDurationMs);
  }

  /**
   * Feed real elapsed time. Invokes `onTick` once per fixed tick that became
   * due, in order, with the number of the tick being simulated (1-based).
   */
  advance(realDeltaMs: number, onTick: (tick: number) => void): AdvanceResult {
    if (this.isPaused || !(realDeltaMs > 0)) return { ticksRun: 0, droppedMs: 0 };

    const clamped = Math.min(realDeltaMs, this.options.maxFrameDeltaMs);
    this.accumulatorMs += clamped * this.currentSpeed;

    let ticksRun = 0;
    while (this.accumulatorMs >= this.tickDurationMs && ticksRun < this.options.maxTicksPerAdvance) {
      this.accumulatorMs -= this.tickDurationMs;
      this.currentTick += 1;
      ticksRun += 1;
      onTick(this.currentTick);
    }

    let droppedMs = 0;
    if (this.accumulatorMs >= this.tickDurationMs) {
      // The machine can't keep up; drop whole ticks rather than snowballing.
      const remainder = this.accumulatorMs % this.tickDurationMs;
      droppedMs = this.accumulatorMs - remainder;
      this.accumulatorMs = remainder;
    }
    return { ticksRun, droppedMs };
  }

  /**
   * Run `count` ticks immediately, regardless of pause or real time. For
   * headless tests and fast-forwarding; leaves the accumulator untouched.
   */
  /** Sets the current tick (loading a save). Clears any partly elapsed tick. */
  restoreTick(tick: number): void {
    this.currentTick = Math.max(0, Math.floor(tick));
    this.accumulatorMs = 0;
  }

  stepTicks(count: number, onTick: (tick: number) => void): void {
    for (let i = 0; i < count; i++) {
      this.currentTick += 1;
      onTick(this.currentTick);
    }
  }

  pause(): void {
    this.isPaused = true;
  }

  resume(): void {
    this.isPaused = false;
  }

  togglePause(): void {
    this.isPaused = !this.isPaused;
  }

  setSpeed(speed: number): void {
    if (!isSimSpeed(speed)) throw new Error(`Unsupported simulation speed: ${speed}`);
    this.currentSpeed = speed;
  }

  /** Restore clock position, e.g. when loading a save game. */
  restore(tick: number): void {
    if (!Number.isInteger(tick) || tick < 0) throw new Error(`Invalid tick: ${tick}`);
    this.currentTick = tick;
    this.accumulatorMs = 0;
  }
}
