/**
 * Central balance and tuning constants for the simulation.
 *
 * Every gameplay number lives here (or in a sibling config file), never inline
 * in a system. Keep BALANCE.md in sync whenever a value changes.
 */

export const TIME = {
  /** Fixed simulation steps per real second at 1x speed. */
  TICKS_PER_SECOND: 10,
  /** Ticks in one in-game day (20 real seconds at 1x). */
  TICKS_PER_DAY: 200,
  /** Days in one season; four seasons make a year. */
  DAYS_PER_SEASON: 10,
  /** Real frame deltas above this are clamped (tab switches, debugger pauses). */
  MAX_FRAME_DELTA_MS: 250,
  /** Hard cap on ticks processed in a single advance() call (spiral-of-death guard). */
  MAX_TICKS_PER_ADVANCE: 30,
} as const;

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export type Season = (typeof SEASONS)[number];

export const WORLD = {
  WIDTH: 128,
  HEIGHT: 128,
  /** Noise sampling scale: larger = broader landforms. */
  ELEVATION_SCALE: 26,
  MOISTURE_SCALE: 18,
  /** How strongly elevation drops towards the map edge (creates coastline). */
  EDGE_FALLOFF: 0.6,
  ELEVATION_BIAS: 0.15,
} as const;

/** Placeholder wanderers used until the real citizen AI exists. */
export const PLACEHOLDER_CITIZENS = {
  COUNT: 8,
  SPEED_TILES_PER_SECOND: 1.2,
  WANDER_RADIUS: 7,
  /** Ticks a citizen idles after reaching a target, min/max. */
  IDLE_TICKS_MIN: 10,
  IDLE_TICKS_MAX: 40,
} as const;
