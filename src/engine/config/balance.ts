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

/** Founding population and individual attribute ranges. */
export const SETTLERS = {
  COUNT: 12,
  AGE_MIN: 18,
  AGE_MAX: 48,
  /** Base walking speed on open grass, tiles per second. */
  SPEED_MIN: 1.6,
  SPEED_MAX: 2.2,
  /** Skill range (0..1) before the specialty bonus. */
  SKILL_MIN: 0.15,
  SKILL_MAX: 0.55,
  SPECIALTY_BONUS: 0.3,
  CARRY_CAPACITY: 10,
  START_HUNGER_MAX: 25,
  START_ENERGY_MIN: 70,
  STARTING_STOCKPILE: { food: 40, wood: 0, stone: 0, tools: 0 },
} as const;

/** Needs: hunger 0 = full … 100 = starving; energy 100 = rested … 0 = exhausted. Rates per tick. */
export const NEEDS = {
  HUNGER_PER_TICK: 0.15, // ≈30 per day; starving after ~3 days without food
  ENERGY_DRAIN_WORK: 0.2,
  ENERGY_DRAIN_WALK: 0.12,
  ENERGY_DRAIN_IDLE: 0.04,
  ENERGY_REST_PER_TICK: 1.2,
  /** Rest ends at this energy. */
  RESTED_ENERGY: 95,
  /** Survival overrides kick in at these levels. */
  CRITICAL_HUNGER: 80,
  CRITICAL_ENERGY: 15,
  /** Below this hunger a citizen has no wish to eat. */
  EAT_MIN_HUNGER: 30,
  /** Above this energy a citizen has no wish to rest. */
  REST_MAX_ENERGY: 70,
  /** Hunger removed per unit of food eaten. */
  FOOD_SATIATION: 30,
  /** Stop eating once hunger falls below this. */
  SATED_HUNGER: 10,
  EAT_TICKS_PER_UNIT: 10,
  STARVATION_DAMAGE: 0.1,
  EXHAUSTION_DAMAGE: 0.02,
  HEALTH_REGEN: 0.05,
  HAPPINESS_DRIFT: 0.02,
  /** Walking speed multiplier when exhausted / carrying. */
  EXHAUSTED_SPEED: 0.7,
  CARRYING_SPEED: 0.85,
} as const;

/** Gathering work. Durations are at skill 0.5; skill scales speed 0.6×–1.4×. */
export const WORK = {
  WORK_TICKS: { food: 40, wood: 60, stone: 80 },
  /** Units harvested per trip. */
  YIELD: { food: 6, wood: 8, stone: 6 },
  DEPOSIT_TICKS: 8,
  /** Skill gained per tick of work. */
  SKILL_GAIN_PER_TICK: 0.0004,
  /** Desired stock per citizen (food) or flat (wood/stone); drives demand. */
  FOOD_TARGET_PER_CITIZEN: 8,
  WOOD_TARGET: 60,
  STONE_TARGET: 40,
} as const;

/** Task board and planner. */
export const TASKS = {
  /** Planner refresh interval. */
  PLANNER_INTERVAL_TICKS: 20,
  /** Open gather tasks kept per category. */
  MAX_OPEN: { food: 6, wood: 6, stone: 4 },
  /** Only explored tiles within this many tiles of storage get tasks. */
  WORK_RADIUS: 32,
  /** A task that proved unreachable is skipped for this long. */
  UNREACHABLE_COOLDOWN_TICKS: 1200,
} as const;

/** Utility AI weights. Scores are unitless; the highest wins. */
export const AI = {
  /** Ticks between reassessments of an interruptible activity (+ up to JITTER). */
  REASSESS_INTERVAL_TICKS: 60,
  REASSESS_JITTER_TICKS: 20,
  /** The current activity's score is boosted by this fraction when reassessing. */
  COMMITMENT_BONUS: 0.3,
  /** Added to survival actions at critical need levels, so they always win. */
  SURVIVAL_OVERRIDE: 10,
  WORK_BASE: 0.9,
  /** Demand never falls below this (surplus goods still attract a little work). */
  DEMAND_FLOOR: 0.02,
  /** Trips projected to end beyond these need levels are discouraged… */
  STAMINA_HUNGER_LIMIT: 65,
  STAMINA_ENERGY_LIMIT: 30,
  /** …down to this multiplier. */
  STAMINA_FLOOR: 0.1,
  EXPLORE_BASE: 0.45,
  IDLE_SCORE: 0.05,
  OCCUPATION_BONUS: 1.15,
  /** Distance (tiles, round trip) at which the distance factor halves. */
  DISTANCE_HALF: 20,
  /** Task urgency grows with time unclaimed, up to +MAX. */
  URGENCY_GROWTH_TICKS: 4000,
  URGENCY_MAX_BONUS: 0.5,
  IDLE_TICKS: 40,
  /** Scouts beyond this many tiles from home lose interest. */
  EXPLORE_RADIUS: 48,
  EXPLORE_MIN_DISTANCE: 8,
  /** Tiles revealed around a citizen (and around a scout). */
  VISION_RADIUS: 4,
  SCOUT_VISION_RADIUS: 6,
  /** Tiles revealed around the hall at founding: the area the founders surveyed (matches START_SITE.STONE_MAX_DISTANCE). */
  STARTING_REVEAL_RADIUS: 24,
} as const;

/** Government policy engine. */
export const POLICY = {
  MAX_VALUE: 100,
  /** Even split ⇒ multiplier 1; a single dominant policy is capped here. */
  MAX_MULTIPLIER: 2.5,
  /**
   * Time constant (ticks) for effective weights to follow a change: ~63 %
   * after one day, ~95 % after three.
   */
  ADJUST_TICKS: 200,
  /** Planner keeps MAX_OPEN × multiplier tasks, within these bounds of MAX_OPEN. */
  PLANNER_MIN_SCALE: 0.5,
  PLANNER_MAX_SCALE: 2,
  /** Warn when stored food covers fewer days than this. */
  FOOD_WARNING_DAYS: 3,
  /** Warn when a policy's share falls below this. */
  NEGLECT_SHARE: 0.15,
} as const;

export const PATHFINDING = {
  /** A* searches allowed per tick; extra requests wait a tick (cache hits are free). */
  MAX_SEARCHES_PER_TICK: 4,
  /** Node expansion cap per search (unreachable targets fail fast). */
  MAX_EXPANSIONS: 40000,
  /** Cached paths (LRU). */
  CACHE_SIZE: 256,
  /** A cached route is recomputed after this long, so it can follow new footpaths. */
  CACHE_MAX_AGE_TICKS: 400,
} as const;

/**
 * Settlement planning (the autonomous development AI). Building definitions
 * themselves live in config/buildings.ts.
 */
export const PLANNING = {
  /** How often the planner reassesses development needs. */
  INTERVAL_TICKS: 100,
  /** Candidate sites are searched within this many tiles of the communal hall. */
  SEARCH_RADIUS: 22,
  /** Minimum priority (need × policy weight) worth acting on. */
  MIN_PRIORITY: 0.15,
  /**
   * Projects (planned or under construction) allowed at once:
   * round(BASE + PER_WEIGHT × construction weight), capped at MAX; none at weight ≈ 0.
   */
  PROJECTS_BASE: 1,
  PROJECTS_PER_WEIGHT: 1,
  PROJECTS_MAX: 4,
  /** Free tiles kept between unrelated buildings (lanes; organic spacing). */
  SITE_SPACING: 1,
  /** Small random term so near-equal sites don't always resolve the same way. */
  SITE_JITTER: 0.03,
  /** Site score weights (sum to 1). */
  SITE_WEIGHTS: {
    terrain: 0.15,
    resources: 0.25,
    cluster: 0.2,
    distance: 0.15,
    space: 0.1,
    risk: 0.05,
    infrastructure: 0.1,
  },
  /** Tiles over which the cluster (affinity) bonus fades. */
  CLUSTER_FALLOFF: 6,
  /** Distance (tiles) to the hall at which the distance score halves. */
  DISTANCE_HALF: 10,
  /** Citizens one farm is expected to feed (drives farm demand). */
  FARM_FEEDS: 6,
  /** A gather base (lumber camp / quarry) is wanted once population reaches this. */
  GATHER_BASE_MIN_POP: 8,
  /** Resource amount within a camp's radius considered "plenty". */
  CAMP_RESOURCE_SATURATION: 3000,
  /** Storage fill fraction at which more storage is wanted. */
  STORAGE_PRESSURE: 0.7,
  /** Spare house beds the planner likes to keep for newcomers. */
  SPARE_BEDS: 2,
} as const;

/** Construction sites and building upkeep. */
export const CONSTRUCTION = {
  /** Construction system refresh interval (reservations, task posting, completion). */
  INTERVAL_TICKS: 10,
  /** Haulers allowed per site at once. */
  HAULERS_PER_SITE: 3,
  LOAD_TICKS: 6,
  UNLOAD_TICKS: 6,
  /** Ticks a builder works before leaving (the site keeps their slot open for others). */
  BUILD_SHIFT_TICKS: 80,
  /** Work points per tick at building skill 0.5 (scaled 0.6×–1.4× by skill). */
  BUILD_RATE: 1,
  BUILD_SKILL_GAIN_PER_TICK: 0.0004,
  /** Utility "demand" for construction work: MIN at low project priority … MAX at high. */
  DEMAND_MIN: 0.6,
  DEMAND_MAX: 1.2,
  /** Building condition lost per day (100 = new). */
  DECAY_PER_DAY: 1.5,
  /** Repairs are scheduled below this condition. */
  REPAIR_BELOW: 60,
  /** Repair labour as a fraction of the original build work. */
  REPAIR_WORK_FRACTION: 0.2,
} as const;

/**
 * Farms, workshops and gather bases (per-building yields and shift lengths
 * are in config/buildings.ts).
 */
export const PRODUCTION = {
  /** Seasonal farm yield multipliers: spring, summer, autumn, winter. */
  FARM_SEASON: [1.0, 1.2, 1.3, 0.4],
  /** Farm yield = def.yield × (FERTILITY_BASE + average footprint fertility). */
  FARM_FERTILITY_BASE: 0.5,
  /** Work speed bonus at full tool coverage (one tool per citizen). */
  TOOL_SPEED_BONUS: 0.25,
  /** Fraction of tools worn out per day. */
  TOOL_WEAR_PER_DAY: 0.03,
  /** Tools per citizen the workshop aims for. */
  TOOLS_PER_CITIZEN: 1,
} as const;

/** Housing, water and arrivals. */
export const HOUSING = {
  /** Happiness bonus for living in a proper house rather than the hall. */
  HOUSE_HAPPINESS: 6,
  /** Happiness penalty at a total water shortage (scaled by the shortfall). */
  WATER_SHORTAGE_HAPPINESS: 12,
  /** People the founding site's natural fresh water supports. */
  NATURAL_WATER: 8,
  /** Natural water counts only if fresh water is within this many tiles of the hall. */
  NATURAL_WATER_DISTANCE: 10,
} as const;

export const IMMIGRATION = {
  /** Arrivals are considered once a day, at least this many days apart. */
  MIN_DAYS_BETWEEN: 2,
  MIN_FOOD_DAYS: 5,
  MIN_HAPPINESS: 45,
  MAX_POPULATION: 80,
} as const;

/**
 * Organic paths. Every step a citizen takes adds traffic to the tile; traffic
 * decays daily. Busy tiles become footpaths, which are cheaper to walk, so
 * routes reinforce themselves. Dirt roads and paved roads are later upgrades
 * (by the Infrastructure policy), built on top of the same layer.
 */
export const FOOTPATHS = {
  UPDATE_INTERVAL_TICKS: 50,
  /** Fraction of traffic that survives one day. */
  DAILY_RETENTION: 0.85,
  /** Traffic at which a tile becomes a footpath… */
  FOOTPATH_AT: 10,
  /** …and below which an unused footpath grows over again. */
  FOOTPATH_FADE_BELOW: 4,
  /** Movement cost multiplier per level: none, footpath, dirt road, paved road. */
  COST_FACTOR: [1, 0.8, 0.65, 0.5],
} as const;
