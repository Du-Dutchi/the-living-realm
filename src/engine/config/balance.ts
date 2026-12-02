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

/**
 * World generation. Elevation-based thresholds are expressed as quantiles so
 * every seed gets a similar land/water/highland balance regardless of how the
 * noise happens to fall.
 */
export const WORLD = {
  WIDTH: 256,
  HEIGHT: 256,

  // Elevation shape
  /** Tiles per base-noise unit: larger = broader continents. */
  ELEVATION_SCALE: 80,
  ELEVATION_OCTAVES: 6,
  /** Domain warp bends coastlines and ranges so they don't look grid-aligned. */
  WARP_SCALE: 100,
  WARP_STRENGTH: 30,
  /** Ridged noise adds mountain ranges in already-high ground. */
  RIDGE_SCALE: 56,
  RIDGE_WEIGHT: 0.3,
  /**
   * Elevation removed towards the map border; creates an organic coastline.
   * (A fixed steep rim over the outer 5% also guarantees the border is sea.)
   */
  EDGE_FALLOFF: 0.5,
  /** Normalised distance from centre (0..1) where the falloff begins. */
  EDGE_FALLOFF_START: 0.6,

  // Elevation bands (quantiles)
  /** Fraction of all tiles below sea level (ocean + inland basins). */
  SEA_LEVEL_QUANTILE: 0.3,
  /** Land-elevation quantile above which terrain becomes hills. */
  HILL_QUANTILE: 0.82,
  /** Land-elevation quantile above which terrain becomes mountains. */
  MOUNTAIN_QUANTILE: 0.94,

  // Coast
  /** Normalised elevation above sea level that still counts as beach. */
  BEACH_BAND: 0.02,
  BEACH_MAX_DISTANCE: 2,
  SHALLOW_WATER_MAX_DISTANCE: 3,

  // Hydrology
  /** Upstream catchment (rain-weighted tiles) needed to form a river. */
  RIVER_FLOW_THRESHOLD: 260,
  /** Minimum filled-depression depth (normalised elevation) to form a lake. */
  LAKE_MIN_DEPTH: 0.015,
  LAKE_MIN_SIZE: 10,

  // Climate & vegetation
  MOISTURE_SCALE: 60,
  FOREST_SCALE: 24,
  FOREST_THRESHOLD: 0.53,
  DENSE_FOREST_THRESHOLD: 0.63,
  FERTILE_THRESHOLD: 0.46,
  /** Tiles from fresh water over which moisture/fertility bonuses fade. */
  FRESH_WATER_INFLUENCE: 10,
  /** Slope (normalised elevation per tile) treated as "too steep". */
  SLOPE_REFERENCE: 0.02,
} as const;

/** Natural resource placement and starting quantities. */
export const RESOURCE_GEN = {
  STONE_SCALE: 7,
  STONE_THRESHOLD: 0.64,
  IRON_SCALE: 6,
  IRON_THRESHOLD: 0.64,
  /** Iron only appears on hills within this many tiles of a mountain. */
  IRON_MAX_MOUNTAIN_DISTANCE: 4,
  /** Stone may appear on flat land this close to mountains. */
  STONE_FOOTHILL_DISTANCE: 2,
  WILD_FOOD_SCALE: 5,
  WILD_FOOD_THRESHOLD: 0.69,
  WILD_FOOD_MIN_MOISTURE: 0.4,
  WILD_FOOD_MAX_FOREST_DISTANCE: 3,

  TIMBER_PER_FOREST_TILE: 200,
  TIMBER_PER_DENSE_FOREST_TILE: 400,
  STONE_PER_DEPOSIT: 600,
  IRON_PER_DEPOSIT: 300,
  WILD_FOOD_PER_TILE: 80,
} as const;

/** Founding-site requirements and scoring weights. */
export const START_SITE = {
  /** Candidate tiles are sampled on this grid step. */
  SAMPLE_STEP: 2,
  /** Keep the founding site away from the map border. */
  EDGE_MARGIN: 24,
  MIN_HALL_SUITABILITY: 60,

  // Hard requirements (relaxed automatically if no site qualifies)
  FRESH_WATER_MIN_DISTANCE: 2,
  FRESH_WATER_MAX_DISTANCE: 8,
  STONE_MAX_DISTANCE: 24,
  FERTILE_RADIUS: 10,
  FERTILE_MIN_TILES: 15,
  TIMBER_RADIUS: 12,
  TIMBER_MIN_TILES: 20,
  SPACE_RADIUS: 6,
  SPACE_MIN_TILES: 90,

  // Soft-score saturation points
  FERTILE_GOOD_TILES: 70,
  TIMBER_GOOD_TILES: 140,

  WEIGHTS: {
    water: 0.25,
    fertile: 0.2,
    timber: 0.15,
    stone: 0.1,
    flatness: 0.1,
    space: 0.15,
    centrality: 0.05,
  },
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
