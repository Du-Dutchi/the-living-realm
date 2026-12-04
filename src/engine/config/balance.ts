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
  STARTING_STOCKPILE: { food: 40, wood: 0, stone: 0, tools: 0, firewood: 10 },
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
  /** Happiness and shelter targets are recomputed every this many ticks per citizen (staggered), moving that many ticks' drift at once. */
  MOOD_UPDATE_TICKS: 5,
  /** Walking speed multiplier when exhausted / carrying. */
  EXHAUSTED_SPEED: 0.7,
  CARRYING_SPEED: 0.85,
} as const;

/** Gathering work. Durations are at skill 0.5; skill scales speed 0.6×–1.4×. */
export const WORK = {
  WORK_TICKS: { food: 40, wood: 60, stone: 80, firewood: 40 },
  /** Units harvested per trip. */
  YIELD: { food: 6, wood: 8, stone: 6, firewood: 8 },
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
  MAX_OPEN: { food: 6, wood: 6, stone: 4, firewood: 6 },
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
  /**
   * When several needs are critical at once, the deadliest and quickest to
   * fix goes first: drink, eat, warm up, rest (added to the override).
   */
  SURVIVAL_RANK: { drink: 1.5, eat: 1, forage_eat: 1, warm: 0.5, rest: 0 },
  WORK_BASE: 0.9,
  /** Demand never falls below this (surplus goods still attract a little work). */
  DEMAND_FLOOR: 0.02,
  /** Trips projected to end beyond these need levels are discouraged… */
  STAMINA_HUNGER_LIMIT: 65,
  /** Thirst can be quenched at any riverbank on the way, so its limit is looser. */
  STAMINA_THIRST_LIMIT: 90,
  STAMINA_ENERGY_LIMIT: 30,
  /** …down to this multiplier. */
  STAMINA_FLOOR: 0.1,
  IDLE_SCORE: 0.05,
  OCCUPATION_BONUS: 1.15,
  /** Distance (tiles, round trip) at which the distance factor halves. */
  DISTANCE_HALF: 20,
  /** Task urgency grows with time unclaimed, up to +MAX. */
  URGENCY_GROWTH_TICKS: 4000,
  URGENCY_MAX_BONUS: 0.5,
  IDLE_TICKS: 40,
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
/** The player's build orders (planning/placement.ts). */
/** Paths the player orders from the build catalog (planning/paths.ts). Speed per grade: FOOTPATHS.COST_FACTOR. */
export const PATHS = {
  /** Timber per tile for a wooden path. */
  WOOD_PER_TILE: 2,
  /** Stone per tile for a stone path. */
  STONE_PER_TILE: 2,
  /** Labour per tile, by grade (dirt, wooden, stone). */
  WORK_PER_TILE: { 2: 20, 3: 30, 4: 45 } as Readonly<Record<2 | 3 | 4, number>>,
  /** A long stroke is split into stretches of this many tiles, each with its own gang. */
  STRETCH_TILES: 12,
  /** How often waiting orders look for their materials. */
  CHECK_INTERVAL_TICKS: 10,
} as const;

export const PLACEMENT = {
  /** Tiles from a settlement's hall within which the player may place its buildings. */
  RADIUS: 30,
  /** Share of a finished building's cost recovered when it is pulled down. */
  DEMOLISH_REFUND: 0.5,
  /** Labour to pull a finished building down, as a share of its build work. */
  DEMOLISH_WORK_SHARE: 0.25,
} as const;

/**
 * Building levels and upgrades. A building's level (1–5) is the age it was
 * finished in or last upgraded to; reaching an age changes nothing until the
 * player orders an upgrade, which citizens build like any project.
 */
export const UPGRADES = {
  MAX_LEVEL: 5,
  /** Each upgrade costs this share of the building's cost (rounded up). */
  COST_SHARE: 0.6,
  /** From this level an upgrade also takes stone: STONE_SHARE of the building's wood cost (at least 2). */
  STONE_FROM_LEVEL: 3,
  STONE_SHARE: 0.3,
  /** Labour, as a share of the building's build work. */
  WORK_SHARE: 0.5,
  /** Output while builders are on site. */
  RATE_WHILE_UPGRADING: 0.5,
  /** House beds by level. */
  HOUSE_BEDS: [4, 5, 6, 6, 7],
  /** Storage added per level above 1, as a share of level-1 storage. */
  STORAGE_PER_LEVEL: { warehouse: 0.5, granary: 0.5, communal_hall: 0.25 } as Readonly<Record<string, number>>,
  /** Output (yield, rate or knowledge) added per level above 1. */
  RATE_PER_LEVEL: { farm: 0.1, workshop: 0.15, lumber_camp: 0.1, quarry: 0.1, scriptorium: 0.15 } as Readonly<Record<string, number>>,
  /** People served added per level above 1. */
  WATER_PER_LEVEL: { well: 4 } as Readonly<Record<string, number>>,
} as const;

export const PLANNING = {
  /** How often the planner reassesses development needs. */
  INTERVAL_TICKS: 100,
  /** Candidate sites are searched within this many tiles of the communal hall. */
  SEARCH_RADIUS: 22,
  /** Beyond SEARCH_GROWTH_FROM citizens, one more tile per SEARCH_GROWTH_PER, up to SEARCH_GROWTH_MAX (towns spread outwards). */
  SEARCH_GROWTH_FROM: 40,
  SEARCH_GROWTH_PER: 4,
  SEARCH_GROWTH_MAX: 12,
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
    /** Orderly rows and mirrored pairs (`symmetryOf`): weighted as heavily as resources, so layouts stay tidy. */
    symmetry: 0.25,
  },
  /** Buildings within this many tiles count for alignment and mirroring. */
  SYMMETRY_RADIUS: 16,
  /** Most farms the planner joins field to field (matches PRODUCTION.FARM_GROUP_SIZE). */
  FARM_GROUP_MAX: 4,
  /** Tiles over which the cluster (affinity) bonus fades. */
  CLUSTER_FALLOFF: 6,
  /** Distance (tiles) to the hall at which the distance score halves. */
  DISTANCE_HALF: 10,
  /** Citizens one farm is expected to feed (drives farm demand). */
  FARM_FEEDS: 5,
  /** A gather base (lumber camp / quarry) is wanted once population reaches this. */
  GATHER_BASE_MIN_POP: 8,
  /** Resource amount within a camp's radius considered "plenty". */
  CAMP_RESOURCE_SATURATION: 3000,
  /** Storage fill fraction at which more storage is wanted. */
  STORAGE_PRESSURE: 0.7,
  /** Empty houses the planner likes to keep for newcomers and new couples. */
  SPARE_HOUSES: 1,
  /** Homes should be within this many tiles of a well or riverbank. */
  WELL_REACH: 12,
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
  FARM_SEASON: [0.8, 1.2, 1.4, 0.25],
  /** Farm yield = def.yield × (FERTILITY_BASE + average footprint fertility). */
  FARM_FERTILITY_BASE: 0.5,
  /**
   * Farms whose fields touch edge to edge form a group. A group of exactly
   * FARM_GROUP_SIZE shares ploughs, hedges and labour: each farm yields
   * FARM_GROUP_BONUS more. Every farm beyond that crowds the land: each yields
   * FARM_CROWDING_PENALTY less per extra farm, down to FARM_CROWDING_FLOOR.
   * A path or a free tile between fields keeps farms apart.
   */
  FARM_GROUP_SIZE: 4,
  FARM_GROUP_BONUS: 0.1,
  FARM_CROWDING_PENALTY: 0.08,
  FARM_CROWDING_FLOOR: 0.6,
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
  MIN_DAYS_BETWEEN: 5,
  MIN_FOOD_DAYS: 5,
  MIN_HAPPINESS: 45,
  /** Settlement stability (0–100) newcomers require. */
  MIN_STABILITY: 55,
  /** Share of the fuel need that must be met (nobody moves into a cold settlement). */
  MIN_HEATING: 0.7,
  /** Chance a newcomer household is a couple rather than a single adult. */
  COUPLE_CHANCE: 0.4,
  /** Hard safety cap; real limits come from food, housing, water and land. */
  MAX_POPULATION: 150,
} as const;

/**
 * Life course. Lifespans are compressed: a citizen ages AGE_YEARS_PER_YEAR
 * years for every calendar year (40 days), so generations turn over within a
 * playable session (a child grows up in about 160 days).
 */
export const POPULATION = {
  AGE_YEARS_PER_YEAR: 4,
  /** Life stages by age. */
  ADULT_AGE: 16,
  ELDER_AGE: 55,
  /** Marriage, child-bearing and leaving home. */
  MARRY_MIN_AGE: 18,
  FERTILE_MIN_AGE: 18,
  FERTILE_MAX_AGE: 42,
  /** Daily chance two unattached adults of a settlement pair up. */
  MARRIAGE_CHANCE_PER_DAY: 0.08,
  /** Daily chance of a birth for a couple when conditions are perfect. */
  BIRTH_CHANCE_PER_DAY: 0.08,
  /** Days a mother waits after a birth before another. */
  BIRTH_COOLDOWN_DAYS: 30,
  /** Natural death: daily hazard = OLD_AGE_HAZARD × e^((age − OLD_AGE_START) / OLD_AGE_SCALE), elders only. */
  OLD_AGE_START: 62,
  OLD_AGE_SCALE: 5,
  OLD_AGE_HAZARD: 0.004,
  /** Life-stage modifiers. */
  CHILD_NEED_RATE: 0.65,
  ELDER_WORK_SPEED: 0.75,
  /** Elders still work, but prefer rest: work scores are scaled by this. */
  ELDER_WORK_INCLINATION: 0.6,
  CHILD_SPEED: 0.8,
  ELDER_SPEED: 0.85,
  /** Founders' age range (adults). */
  FOUNDER_AGE_MIN: 18,
  FOUNDER_AGE_MAX: 44,
} as const;

/** Leaving: households abandon a failing settlement. */
export const EMIGRATION = {
  /** Below this stability, households may leave… */
  STABILITY_THRESHOLD: 30,
  /** …each with this daily chance (scaled by how far below). */
  CHANCE_PER_DAY: 0.08,
  /** Grace period after founding before anyone gives up. */
  GRACE_DAYS: 10,
} as const;

/**
 * Climate. Temperatures in °C; a daily cycle makes nights colder. Seasons
 * are indexed spring, summer, autumn, winter.
 */
export const CLIMATE = {
  SEASON_TEMPERATURE: [11, 21, 9, -3],
  /** ± this much over the day (coldest at night). */
  DAILY_SWING: 4,
  /** Comfortable temperature: below it, warmth drains outdoors. */
  COMFORT_TEMPERATURE: 14,
  /** Walking speed: spring mud, winter snow. */
  SEASON_MOVE: [0.92, 1, 1, 0.8],
  /** Hunger and thirst rate multipliers by season. */
  SEASON_HUNGER: [1, 1, 1, 1.2],
  SEASON_THIRST: [1, 1.3, 1, 0.8],
  /** Wild food regrowth per day per bush (units), by season; winter: none. */
  WILD_FOOD_REGROWTH: [3, 2, 1, 0],
  WILD_FOOD_MAX: 80,
  /** Wild food harvests yield less in winter (stores of nuts and roots only). */
  WILD_FOOD_YIELD: [1, 1, 1.2, 0.5],
} as const;

/** Thirst, warmth, shelter, social needs and sickness (hunger, energy and health are in NEEDS). Rates per tick. */
export const WELLBEING = {
  // Thirst: 0 = quenched … 100 = parched.
  THIRST_PER_TICK: 0.22,
  DRINK_MIN_THIRST: 35,
  CRITICAL_THIRST: 85,
  DRINK_TICKS: 8,
  DEHYDRATION_DAMAGE: 0.15,
  // Warmth: 100 = warm … 0 = freezing.
  /** Warmth lost per tick per °C below comfort, outdoors. */
  WARMTH_LOSS_PER_DEGREE: 0.008,
  /** Exertion keeps workers warmer. */
  WORKING_WARMTH_FACTOR: 0.7,
  /** Indoors without a fire: loss is cut to this fraction. */
  UNHEATED_SHELTER_FACTOR: 0.35,
  /** Warming by a fire at home, per tick (scaled by how well homes are heated). */
  WARMING_PER_TICK: 0.9,
  /** Recovery outdoors when it is mild. */
  MILD_WARMING_PER_TICK: 0.05,
  WARM_MIN_WARMTH: 35,
  WARM_ENOUGH: 90,
  CRITICAL_WARMTH: 12,
  /** Below this share of firewood need met, a freezing citizen gets no survival priority to go home and warm up. */
  MIN_HEATING_TO_SHELTER: 0.05,
  HYPOTHERMIA_DAMAGE: 0.06,
  // Shelter: how well housed (drifts towards a target set by the home).
  SHELTER_HOUSE: 100,
  SHELTER_HALL: 75,
  SHELTER_HALL_CROWDED: 45,
  SHELTER_NONE: 10,
  SHELTER_DRIFT: 0.1,
  /** Resting without a home restores energy at this fraction. */
  ROUGH_SLEEP_REST: 0.6,
  // Social satisfaction: 100 = content … 0 = lonely.
  SOCIAL_DECAY: 0.05,
  /** Gain per tick while near others and not busy working. */
  SOCIAL_GAIN_NEAR_OTHERS: 0.04,
  /** Gain per tick while socialising at the hall (×2 with company). */
  SOCIAL_GAIN_GATHERING: 0.3,
  SOCIAL_RADIUS: 3,
  SOCIALISE_MIN_NEED: 45,
  SOCIALISE_TICKS: 50,
  // Sickness.
  /** Daily chance of falling ill, before risk factors. */
  SICK_BASE_CHANCE: 0.004,
  SICK_DAYS_MIN: 2,
  SICK_DAYS_MAX: 5,
  SICK_DAMAGE: 0.025,
  /** Sick citizens work at this speed and prefer rest. */
  SICK_WORK_SPEED: 0.6,
  /** Risk multipliers (added to 1). */
  SICK_RISK: { waterShortage: 3, crowding: 2, cold: 2, hungry: 1, elder: 1.5, child: 1 },
} as const;

/** Firewood: heating and cooking fuel burnt daily by every occupied home. */
export const FUEL = {
  /** Firewood per occupied dwelling per day: spring, summer, autumn, winter. */
  PER_HOME_PER_DAY: [1, 0.3, 1.5, 4],
  /** Days of fuel the settlement wants in store, by season (autumn: stock up for winter). */
  TARGET_DAYS: [4, 6, 14, 8],
  /** Timber kept back from the fire when firewood runs out (for building). */
  WOOD_RESERVE: 20,
  /** Firewood gathering scores × (1 + this × the share of heating need unmet), so freezing homes get fuel first. */
  UNHEATED_BOOST: 3,
} as const;

/** Food: stock targets, spoilage and winter stockpiling. */
export const FOOD = {
  /** Days of food the settlement wants in store, by season (autumn: stock up for winter). */
  TARGET_DAYS: [6, 9, 16, 10],
  /** Fraction of stored food that spoils per day, by season. */
  SPOILAGE_PER_DAY: [0.015, 0.025, 0.015, 0.004],
  /** Granaries protect this fraction of the food they can hold. */
  GRANARY_PROTECTION: 0.8,
} as const;

/** Settlement metrics and stability. */
export const METRICS = {
  /** Days of history kept for charts. */
  HISTORY_DAYS: 200,
  /** Stability = weighted sum of these 0..1 scores × 100. */
  STABILITY_WEIGHTS: { food: 0.25, housing: 0.15, health: 0.2, happiness: 0.2, warmth: 0.1, water: 0.1 },
  /** Food security counts as full at this many days of stores. */
  FOOD_SECURE_DAYS: 10,
  /** Goods weights for productivity (units per working-age citizen per day). */
  PRODUCTIVITY_WEIGHTS: { food: 1, wood: 1, stone: 1.2, tools: 3, firewood: 0.8 },
} as const;

/**
 * Organic paths. Every step a citizen takes adds traffic to the tile; traffic
 * decays daily. Busy tiles become footpaths, which are cheaper to walk, so
 * routes reinforce themselves. Dirt, improved and paved roads are upgrades
 * built by road gangs (ROADS), on top of the same layer.
 */
export const FOOTPATHS = {
  UPDATE_INTERVAL_TICKS: 50,
  /** Fraction of traffic that survives one day. */
  DAILY_RETENTION: 0.85,
  /** Traffic at which a tile becomes a footpath… */
  FOOTPATH_AT: 10,
  /** …and below which an unused footpath grows over again. */
  FOOTPATH_FADE_BELOW: 4,
  /** Movement cost multiplier per level: none, footpath, dirt road, improved road, paved road. */
  COST_FACTOR: [1, 0.8, 0.65, 0.55, 0.45],
} as const;

/** Civilisation chronicle. */
export const CHRONICLE = {
  /** Oldest entries are dropped beyond this. */
  MAX_ENTRIES: 600,
  POPULATION_MILESTONES: [20, 25, 50, 75, 100, 150],
  /** "Food is running low" below this many days (ends above twice this). */
  FOOD_LOW_DAYS: 3,
} as const;

/** Government advisors. */
export const ADVISORS = {
  /** How often conditions are reviewed. */
  INTERVAL_TICKS: 50,
  /** Once a concern is resolved, it isn't raised again for this long (by severity). */
  COOLDOWN_DAYS: { info: 8, warning: 3, critical: 1 },
  /** Food forecasts use the average harvest over this many days. */
  FORECAST_DAYS: 5,
  /** "Dismiss" silences a concern for this long. */
  SNOOZE_DAYS: 5,
  /** At most this many concerns are presented at once (most severe first). */
  MAX_SHOWN: 5,
} as const;

/**
 * Visibility and exploration. Tiles are unexplored, explored (remembered) or
 * visible now (inside some citizen's or building's sight).
 */
export const EXPLORATION = {
  /** Sight radius (tiles) of citizens going about their work, and of scouts on an expedition. */
  CITIZEN_SIGHT: 4,
  SCOUT_SIGHT: 7,
  /** Sight radius of operating buildings (the hall is on a rise with a lookout). */
  HALL_SIGHT: 9,
  BUILDING_SIGHT: 5,
  /** The founders surveyed this radius around the hall before settling. */
  FOUNDING_SURVEY_RADIUS: 24,
  /** Regions (square chunks) the expedition planner reasons about. */
  REGION_SIZE: 16,
  EXPEDITION_PLANNER_INTERVAL: 100,
  /** Expeditions at once = round(EXPEDITIONS_PER_WEIGHT × exploration weight), 0 at weight ≈ 0. */
  EXPEDITIONS_PER_WEIGHT: 2,
  MAX_EXPEDITIONS: 3,
  /** A settlement spares one scout per this many people (at least one). */
  POP_PER_SCOUT: 10,
  /** Furthest a region's frontier may lie from the hall (supplies run out beyond). */
  MAX_RANGE: 80,
  /** Rations a scout takes from the stores (food units). */
  RATIONS: 4,
  /** Draughts in a scout's waterskin (refilled at any river or lake). */
  WATERSKIN: 3,
  /** Scouts only set out this fit (energy at least, hunger and thirst at most). */
  DEPART_MIN_ENERGY: 60,
  DEPART_MAX_HUNGER: 40,
  DEPART_MAX_THIRST: 50,
  /** Scouts camp (rest where they are) below this energy, until rested to CAMP_UNTIL. */
  CAMP_ENERGY: 30,
  CAMP_UNTIL: 85,
  /** A return is chronicled only if the scout found something or charted this many tiles. */
  CHRONICLE_CHARTED: 200,
  /** A scout eats a ration in the field once this hungry. */
  RATION_HUNGER: 45,
  /** Surveying legs per expedition (each to the edge of the unknown). */
  SURVEY_LEGS: 6,
  /** Turn for home after this long away. */
  MAX_EXPEDITION_DAYS: 3,
  /** Turn for home when out of rations and hungrier than this, or when any of these is reached. */
  RETURN_HUNGER: 55,
  RETURN_THIRST: 80,
  RETURN_WARMTH: 40,
  RETURN_HEALTH: 70,
  /** Scouts drink from any river or lake beside them once this thirsty. */
  FIELD_DRINK_THIRST: 40,
  /** A region that proved unreachable is not targeted again for this long. */
  REGION_COOLDOWN_TICKS: 1600,
  /** No expeditions set out in winter (cold, short days). */
  WINTER_EXPEDITIONS: false,
  /** Region danger: share of known impassable or river tiles that halves its appeal. */
  DANGER_HALF: 0.35,
  /** Citizens within this many tiles of home share what they saw straight away. */
  SHARE_RADIUS: 4,
} as const;

/** Geographical features and when they count as discovered. */
export const DISCOVERY = {
  /** Minimum component sizes (tiles) to count as a feature at all. */
  MIN_SIZE: { fertile_valley: 12, forest: 40, river: 10, lake: 10, coastline: 8, mineral: 4, mountain_pass: 1, settlement_site: 1 },
  /** Tiles that must be seen (or this share of the feature, whichever is smaller). */
  SEEN_TILES: { fertile_valley: 12, forest: 25, river: 3, lake: 4, coastline: 4, mineral: 1, mountain_pass: 1, settlement_site: 1 },
  SEEN_SHARE: 0.3,
  /** Coastline is split into stretches this many tiles across. */
  COAST_CHUNK: 32,
  /** Potential settlement sites: best candidates at least this far from each other and from the hall. */
  SITE_SPACING: 30,
  SITE_COUNT: 12,
  /** A site must score at least this (0–100) to be proposed. */
  SITE_MIN_SCORE: 62,
} as const;

/** Settlement suitability overlay (computed only from explored land). */
export const SUITABILITY = {
  /** Neighbourhood radii (tiles) for the counts. */
  FERTILE_RADIUS: 8,
  TIMBER_RADIUS: 10,
  WATER_RADIUS: 8,
  STONE_RADIUS: 16,
  /** Counts at which each factor saturates. */
  FERTILE_GOOD: 50,
  TIMBER_GOOD: 90,
  STONE_GOOD: 3,
  /** Weights (sum to 1). */
  WEIGHTS: { ground: 0.25, fertile: 0.25, water: 0.25, timber: 0.15, stone: 0.1 },
  /** Recompute at most this often while the overlay is shown (ms of real time, UI side). */
  REFRESH_MS: 1500,
} as const;

/**
 * Founding new settlements (expansion/index.ts). An expedition is a real
 * undertaking: the home settlement must be able to spare people, food,
 * timber and stone and stay stable, and the land must be known.
 */
export const EXPANSION = {
  /** Home settlement size before it can send settlers, and how many must stay. */
  MIN_POPULATION: 22,
  MIN_REMAINING: 15,
  /** Settlers sent (whole households, so up to COLONISTS + 2), and the least acceptable. */
  COLONISTS: 7,
  MIN_COLONISTS: 5,
  MIN_COLONIST_ADULTS: 3,
  /** Least health of anyone chosen. */
  MIN_HEALTH: 60,
  /** Stores carried: food for the road and the first days, timber and stone for the hall and first houses. */
  SUPPLIES: { food: 70, wood: 90, stone: 30, firewood: 15, tools: 4 },
  /** Share of the home treasury the settlers take with them. */
  COIN_SHARE: 0.2,
  /** Days of the home settlement's own food that must remain after the expedition's share. */
  RESERVE_FOOD_DAYS: 6,
  MIN_STABILITY: 55,
  /** Operating houses at home (and nobody crowded into the hall). */
  MIN_HOUSES: 4,
  /** Radius around the site that must be charted, and the share of it. */
  SURVEY_RADIUS: 8,
  SURVEY_SHARE: 0.7,
  MIN_SUITABILITY: 50,
  /** Known timber and stone tiles the new settlement could work (within TASKS.WORK_RADIUS of the site). */
  MIN_LOCAL_TIMBER: 20,
  MIN_LOCAL_STONE: 4,
  /** How far from the designated point the council may place the hall. */
  SITE_SEARCH_RADIUS: 8,
  /** Least distance between settlement centres. */
  MIN_SPACING: 24,
  /** Longest walkable route (tiles). */
  MAX_ROUTE_TILES: 140,
  /** Average walking speed for travel estimates (tiles per second). */
  AVERAGE_SPEED: 1.1,
  /** Draughts in each settler's waterskin. */
  WATER_PER_COLONIST: 3,
  /** Person-ticks of labour at the site to raise the hall (≈ 7 people for most of a day). */
  HALL_WORK: 900,
  /** Chance per river tile forded of an injury, and of losing part of the stores. */
  FORD_INJURY_CHANCE: 0.04,
  FORD_LOSS_CHANCE: 0.02,
  FORD_LOSS_SHARE: 0.12,
  /** Chance per hills/dense-forest tile of a fall. */
  ROUGH_INJURY_CHANCE: 0.004,
  INJURY: 18,
  /** Extra warmth lost per tick on the road in winter cold (no hearth). */
  WINTER_EXPEDITIONS: false,
  MAX_CONCURRENT: 1,
  /** Days before the council will send another expedition after one is lost. */
  LOSS_COOLDOWN_DAYS: 20,
  /** Radius surveyed when the hall is raised. */
  FOUNDING_SURVEY_RADIUS: 12,
  /** Give up walking after this many days and settle where they stand. */
  MAX_JOURNEY_DAYS: 12,
} as const;

/** Households moving between settlements (expansion/index.ts migrate). */
export const MIGRATION = {
  INTERVAL_DAYS: 2,
  /** Tick within the day the check runs. */
  TICK_OFFSET: 120,
  /** Least improvement in prospects (0..1) worth the move. */
  MIN_GAIN: 0.15,
  MAX_DISTANCE: 140,
  /** Food rations each migrant takes. */
  RATIONS: 2,
  /** Days before another household makes the same move. */
  COOLDOWN_DAYS: 4,
  /** A settlement never drops below this by emigration. */
  MIN_LEFT: 8,
  /** Days after founding before anyone leaves a new settlement. */
  SETTLING_DAYS: 20,
  /** Days a household that moved stays before it would move again. */
  STAY_DAYS: 40,
  /** Days of food that count as fully secure. */
  FOOD_GOOD_DAYS: 10,
  WEIGHTS: { employment: 0.3, housing: 0.25, food: 0.25, life: 0.2 },
} as const;

/**
 * The regional economy (trade/). Goods stay in a settlement's stores until a
 * merchant physically carts them along a route; gold is coin held in each
 * settlement's treasury and moves only in a merchant's purse.
 */
export const TRADE = {
  /** Coin in the founders' chest. New settlements start with none. */
  STARTING_GOLD: 40,
  /** Reference prices (gold per unit) when stock is exactly at its target. */
  BASE_PRICE: { food: 1, wood: 1, stone: 1.5, tools: 6, firewood: 0.6 },
  /** price = base × (target / stock) ^ ELASTICITY, clamped to [MIN, MAX] × base. */
  PRICE_ELASTICITY: 0.6,
  PRICE_MIN: 0.35,
  PRICE_MAX: 3,
  /** Stock above target × SURPLUS_KEEP is surplus (fewer kept back under a high Trade policy). */
  SURPLUS_KEEP: 1.4,
  /** Stock below target × SHORTAGE_BELOW is a shortage. */
  SHORTAGE_BELOW: 0.9,
  /** Shown as "wanted": stock up to target × BUY_UP_TO. */
  BUY_UP_TO: 1.15,
  /** A market never buys beyond target × MAX_STOCK_OF_TARGET, however cheap. */
  MAX_STOCK_OF_TARGET: 2,
  /** Work demand (0..1.2 scale, as AI demand) for a good another market would buy at a profit: production for export. */
  EXPORT_DEMAND: 0.6,
  /** Daily smoothing of production, consumption and import averages. */
  EMA_DAYS: 6,
  /** Smallest load worth sending. */
  MIN_LOAD: 5,
  /** Units one cart carries. */
  CART_CAPACITY: 40,
  /** Timber to build a cart (at the market). */
  CART_WOOD: 12,
  /** A cart wears out after this many round trips. */
  CART_LIFE_TRIPS: 10,
  /** Carts each market keeps (scaled by the Trade policy). */
  CARTS_PER_MARKET: 2,
  /** Ox-carts are slower than walking. */
  CART_SPEED: 0.85,
  /** Merchants per this many citizens (scaled by the Trade policy). */
  CITIZENS_PER_MERCHANT: 12,
  /** Cost of a merchant's days on the road, in gold per day (wages and fodder). */
  DAILY_HAUL_COST: 1.2,
  /** Least profit per unit worth the trip. */
  MIN_UNIT_MARGIN: 0.08,
  /** Share of each sale kept by the buying town's market as dues. */
  MARKET_TOLL: 0.05,
  /** Days after importing a good during which a settlement will not re-export it (no circular trade). */
  IMPORT_LOCK_DAYS: 10,
  /** Food rations per expected day of the round trip. */
  RATIONS_PER_DAY: 1.3,
  /** Routes longer than this (tiles) are not worth a merchant's while. */
  MAX_ROUTE_TILES: 260,
  /** Days between route surveys (roads and bridges change travel times). */
  SURVEY_DAYS: 4,
  /** Tick within the day trade decisions are made. */
  TICK_OFFSET: 30,
  /** Merchants turn home after this long on the road. */
  MAX_TRIP_DAYS: 20,
  /** Per unbridged river crossing, per spring day: chance the ford floods and closes the route. */
  FLOOD_CHANCE_PER_FORD: 0.03,
  FLOOD_DAYS: [3, 7] as readonly [number, number],
  /** Per ford crossed: chance a cart loses part of its load to the river. */
  FORD_LOSS_CHANCE: 0.06,
  FORD_LOSS_SHARE: 0.25,
  /** Share of consumption met by imports at which a settlement counts as dependent on a route. */
  DEPENDENCY_SHARE: 0.25,
  /** A market wants at least this many citizens. */
  MARKET_MIN_POP: 8,
  /** Daily upkeep of each market (gold). */
  MARKET_UPKEEP: 0.5,
} as const;

/** Taxation: coin raised from each day's production (the Taxation policy sets the rate). */
export const TAX = {
  /** Rate at slider 100; the slider scales linearly. */
  MAX_RATE: 0.4,
  /** Share of the value of production that changes hands for coin (and so can be taxed). */
  MONETISED_SHARE: 0.5,
  /** Rates up to this are borne without complaint. */
  TOLERATED_RATE: 0.12,
  /** Happiness lost per unit of rate above the tolerated rate (0.4 → −20 at the maximum). */
  HAPPINESS_PER_RATE: 70,
} as const;

/**
 * Built roads and bridges (infrastructure/roadworks.ts). Busy ways, and those
 * that carry trade, are improved in stages by road gangs, using local
 * materials and coin from the treasury.
 */
export const ROADS = {
  /** Tiles from the hall a settlement maintains. */
  REACH: 45,
  /** Upgrade score (traffic + trade) needed for each level, at an even Infrastructure policy. */
  DIRT_AT: 28,
  IMPROVED_AT: 55,
  PAVED_AT: 95,
  /** Trade units per day on a route count this much towards a tile's score. */
  TRADE_WEIGHT: 2.5,
  /** Tiles per project. */
  SEGMENT_TILES: 12,
  /** Labour per tile, materials per tile and coin per tile, by level reached. */
  WORK_PER_TILE: { 2: 30, 3: 50, 4: 80 } as Readonly<Record<2 | 3 | 4, number>>,
  STONE_PER_TILE: { 2: 0, 3: 1, 4: 3 } as Readonly<Record<2 | 3 | 4, number>>,
  WOOD_PER_TILE: { 2: 0, 3: 1, 4: 0 } as Readonly<Record<2 | 3 | 4, number>>,
  GOLD_PER_TILE: { 2: 0, 3: 0.5, 4: 1.5 } as Readonly<Record<2 | 3 | 4, number>>,
  /** Stores kept back from road building. */
  RESERVE: { wood: 30, stone: 15 },
  /** Workers per road project. */
  CREW: 2,
  /** A river tile with this much foot traffic is worth bridging (lower with a high Infrastructure policy). */
  BRIDGE_TRAFFIC_AT: 18,
  /** Or a crossing on a trade route carrying this many units per day. */
  BRIDGE_TRADE_AT: 4,
  /** Widest river a bridge will span. */
  BRIDGE_MAX_SPAN: 4,
  BRIDGE_WOOD_PER_TILE: 18,
  BRIDGE_STONE_PER_TILE: 6,
  BRIDGE_GOLD_PER_TILE: 4,
  BRIDGE_WORK_PER_TILE: 160,
  /** Movement cost multiplier on a bridged river tile (river 4 → 1). */
  BRIDGE_COST_FACTOR: 0.25,
  /** Days between planning rounds. */
  PLAN_INTERVAL_DAYS: 1,
  /** Tick within the day road planning runs. */
  TICK_OFFSET: 70,
} as const;

/**
 * Wild animals (see engine/wildlife). Speeds are tiles per second; radii in
 * tiles. Terrain codes follow `Terrain` (3 grassland, 4 fertile soil,
 * 5 forest, 6 dense forest, 7 hills). Populations regrow only out of the
 * realm's sight.
 *
 * Per species:
 * - `class`: 'game' is hunted; 'livestock' (sheep, goats) is collected into
 *   ranches later and never hunted.
 * - `walk` / `flee`: speeds; `herd`: animals per herd (min, max);
 * - `food`: food a carcass yields; `fleeRadius`: bolts when people come this close;
 * - `hit`: a hunter's base chance to hit;
 * - `tilesPerHerd`: habitat tiles per herd (density), `maxHerds`: herds at most;
 * - `roam`: wanders this far from the herd's home; `graze`: ticks between moves;
 * - `regrowChance`: chance per regrowth check that a missing herd returns (spawn rate).
 */
export const WILDLIFE = {
  SPECIES: {
    deer: { class: 'game', habitat: [5, 6, 3], walk: 0.6, flee: 2.6, herd: [2, 4], food: 9, fleeRadius: 3.5, hit: 0.45, chase: 700, tilesPerHerd: 420, maxHerds: 14, roam: 7, graze: [40, 160], regrowChance: 0.6 },
    rabbit: { class: 'game', habitat: [3, 4, 5], walk: 0.8, flee: 3.4, herd: [3, 6], food: 3, fleeRadius: 3, hit: 0.3, chase: 300, tilesPerHerd: 380, maxHerds: 12, roam: 4, graze: [30, 110], regrowChance: 1 },
    boar: { class: 'game', habitat: [6, 5], walk: 0.45, flee: 2.1, herd: [1, 3], food: 10, fleeRadius: 2.5, hit: 0.5, chase: 600, tilesPerHerd: 520, maxHerds: 10, roam: 6, graze: [60, 200], regrowChance: 0.45 },
    bird: { class: 'game', habitat: [], walk: 2.8, flee: 3.6, herd: [3, 6], food: 4, fleeRadius: 2.5, hit: 0.35, chase: 300, tilesPerHerd: 160, maxHerds: 14, roam: 7, graze: [40, 160], regrowChance: 0.8 },
    sheep: { class: 'livestock', habitat: [3, 7], walk: 0.4, flee: 1.6, herd: [4, 7], food: 8, fleeRadius: 1.5, hit: 0.6, chase: 0, tilesPerHerd: 900, maxHerds: 6, roam: 5, graze: [80, 240], regrowChance: 0.3 },
    goat: { class: 'livestock', habitat: [7], walk: 0.5, flee: 2.0, herd: [2, 5], food: 6, fleeRadius: 2, hit: 0.6, chase: 0, tilesPerHerd: 260, maxHerds: 10, roam: 6, graze: [50, 180], regrowChance: 0.3 },
  },
  /** Most animals alive at once (all species). */
  MAX_ANIMALS: 300,
  /** A new herd keeps at least this far from every other herd of its kind (no local crowding). */
  HERD_SPACING: 12,
  /** People-near-animal checks use buckets of this many tiles a side. */
  GRID_CELL: 8,
  /** A blocked animal looks for a detour point at these turns (radians) off its heading… */
  STEER_ANGLES: [0.6, -0.6, 1.2, -1.2, 1.9, -1.9],
  /** …this many tiles away, nearest first; it gives up and grazes only when every way is blocked. */
  DETOUR_REACH: [2, 3.5, 5],
  /** Detours a walk may take before the animal gives it up and grazes. */
  MAX_DETOURS: 3,
  /** Ticks between regrowth checks, and herds that may appear per check. */
  REGROW_INTERVAL_TICKS: 200,
  REGROW_HERDS_PER_CHECK: 2,
  /** New herds appear at least this far from every settlement hall. */
  SPAWN_MIN_HALL_DISTANCE: 11,
  /** This share of new land herds is placed within NEAR_REALM_RADIUS tiles of a hall (still out of sight), so a realm has game within a hunter's reach. */
  NEAR_REALM_SHARE: 0.5,
  NEAR_REALM_RADIUS: 35,
  /** Ticks an animal keeps running once startled. */
  FLEE_TICKS: 30,
  /** Animals look around for people every this many ticks (staggered). */
  WATCH_INTERVAL_TICKS: 4,
  /** Birds: tiles flown per leg, ticks perched, and the share of perches by the water. */
  BIRD_LEG_TILES: 18,
  PERCH_TICKS: [120, 420],
  SHORE_PREFERENCE: 0.75,
  /** Herds move their home now and then (ticks). */
  HOME_DRIFT_TICKS: 2400,
} as const;

/** Citizens hunting game for food (see citizens/actions.ts hunt). */
/** Ranches: collecting wild sheep and goats, and slaughtering them when food runs short (see config/buildings.ts for the building). */
export const RANCH = {
  /** Head of livestock a ranch holds, by level (1–5). Levels arrive with building upgrades; until then every ranch is level 1. */
  CAPACITY_BY_LEVEL: [6, 9, 12, 14, 16],
  /** Wild livestock on explored ground within this many tiles of a citizen can be collected. */
  SEEK_RADIUS: 20,
  /** Collecting can wait (unlike game): this share of the AI's longest-wait urgency. */
  COLLECT_URGENCY: 0.6,
  /** × the collect score: a whole animal on the hoof is worth a long walk (like game, it beats a basket of berries). */
  COLLECT_FACTOR: 1.5,
  /** A led animal keeps this far (tiles) behind its handler. */
  LEAD_DISTANCE: 0.9,
  /** A collection not finished in this many ticks is given up (the animal goes free). */
  MAX_TICKS: 1500,
  /** Slaughter when the settlement has fewer than this many days of food (× the Food production weight, 0.5–1.5). */
  SLAUGHTER_BELOW_DAYS: 4,
  /** × the butchering score: the job exists only when food is short, so it outranks routine work. */
  BUTCHER_FACTOR: 2,
  /** Kept back as breeding stock unless food is critical (HUNTING.CRITICAL_FOOD_DAYS). */
  KEEP: 2,
  /** The planner suggests a ranch once this many wild sheep and goats graze within PLAN_RADIUS of the settlement (and it has PLAN_MIN_POP people). */
  PLAN_MIN_LIVESTOCK: 3,
  PLAN_RADIUS: 25,
  PLAN_MIN_POP: 8,
} as const;

export const HUNTING = {
  /** An animal on explored ground within this many tiles of a citizen can be hunted (hunters know where game keeps). */
  SEEK_RADIUS: 20,
  /** A hunter creeps up: animals bolt only when the hunter is this close (instead of their usual flee radius). */
  STALK_RADIUS: 2,
  /** A spear can be thrown from this far (tiles). */
  STRIKE_RANGE: 2.6,
  /** Ticks to take aim before each throw. */
  AIM_TICKS: 12,
  /** Throws before giving up. The longest chase is per species (`WILDLIFE.SPECIES[s].chase`, ticks). */
  MAX_ATTEMPTS: 3,
  /** The hunter re-reads the quarry's position every this many ticks while chasing. */
  RETARGET_TICKS: 10,
  /** …and changes course only once it has moved more than this many tiles from where they were heading. */
  RETARGET_TILES: 2,
  /** Within this many tiles, in the open, the hunter creeps straight at the quarry instead of finding a path. */
  DIRECT_RANGE: 8,
  /** Skill (foraging) adds this much to the chance to hit. */
  SKILL_HIT_BONUS: 0.35,
  /** Fresh meat is worth a little more than berries to the AI (×). */
  SCORE_FACTOR: 1.3,
  /** Nominal work ticks used for the stamina estimate. */
  WORK_TICKS: 60,
  /** Game matters most to a young realm (× the hunt score, by age I–V); farms carry the load later. */
  AGE_FACTOR: [1.2, 1.0, 0.8, 0.6, 0.5],
  /**
   * Over-hunting guard. A herd's last animal is spared unless food is critical
   * (fewer than CRITICAL_FOOD_DAYS of stores); otherwise the hunt score is
   * × clamp((herd size − 1) ÷ PLENTY_HERD, PLENTY_FLOOR, 1), so hunters move on from thin herds.
   */
  CRITICAL_FOOD_DAYS: 2,
  PLENTY_HERD: 3,
  PLENTY_FLOOR: 0.3,
  /** The Food advisor mentions game within this many tiles of the settlement centre. */
  ADVICE_RADIUS: 20,
} as const;
