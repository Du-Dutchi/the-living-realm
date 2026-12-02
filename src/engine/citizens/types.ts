import type { LabourCategory } from '../policies/registry';
import type { GatherCategory, Good } from '../resources';

/** What a citizen is visibly doing right now (drives the status icon). */
export const Activity = {
  Idle: 'idle',
  Walking: 'walking',
  Exploring: 'exploring',
  GatheringFood: 'gathering_food',
  ChoppingWood: 'chopping_wood',
  GatheringStone: 'gathering_stone',
  Carrying: 'carrying',
  Depositing: 'depositing',
  Eating: 'eating',
  Resting: 'resting',
  Constructing: 'constructing',
  Farming: 'farming',
  Crafting: 'crafting',
} as const;
export type Activity = (typeof Activity)[keyof typeof Activity];
export const ALL_ACTIVITIES = Object.values(Activity) as readonly Activity[];

export const ACTIVITY_LABELS: Readonly<Record<Activity, string>> = {
  idle: 'Idle',
  walking: 'Walking',
  exploring: 'Exploring',
  gathering_food: 'Gathering wild food',
  chopping_wood: 'Chopping trees',
  gathering_stone: 'Gathering stone',
  carrying: 'Transporting goods',
  depositing: 'Loading or unloading goods',
  eating: 'Eating',
  resting: 'Resting',
  constructing: 'Constructing',
  farming: 'Tending the fields',
  crafting: 'Crafting tools',
};

export const WORK_ACTIVITY: Readonly<Record<GatherCategory, Activity>> = {
  food: Activity.GatheringFood,
  wood: Activity.ChoppingWood,
  stone: Activity.GatheringStone,
};

export const Occupation = {
  Settler: 'settler',
  Forager: 'forager',
  Woodcutter: 'woodcutter',
  StoneGatherer: 'stone_gatherer',
  Scout: 'scout',
  Builder: 'builder',
  Farmer: 'farmer',
  Craftsman: 'craftsman',
} as const;
export type Occupation = (typeof Occupation)[keyof typeof Occupation];

export const OCCUPATION_LABELS: Readonly<Record<Occupation, string>> = {
  settler: 'Settler',
  forager: 'Forager',
  woodcutter: 'Woodcutter',
  stone_gatherer: 'Stone gatherer',
  scout: 'Scout',
  builder: 'Builder',
  farmer: 'Farmer',
  craftsman: 'Craftsman',
};

export const OCCUPATION_FOR_CATEGORY: Readonly<Record<LabourCategory, Occupation>> = {
  food: Occupation.Forager,
  wood: Occupation.Woodcutter,
  stone: Occupation.StoneGatherer,
  exploration: Occupation.Scout,
  construction: Occupation.Builder,
  infrastructure: Occupation.Builder,
  farming: Occupation.Farmer,
  crafting: Occupation.Craftsman,
};

/** 0..1 proficiency. Improves slowly with practice. */
export interface Skills {
  foraging: number;
  woodcutting: number;
  mining: number;
  scouting: number;
  building: number;
  farming: number;
  crafting: number;
}

export const SKILL_FOR_CATEGORY: Readonly<Record<GatherCategory, keyof Skills>> = {
  food: 'foraging',
  wood: 'woodcutting',
  stone: 'mining',
};

/** Skill used for each kind of labour (hauling uses none). */
export const SKILL_FOR_LABOUR: Readonly<Record<LabourCategory, keyof Skills>> = {
  food: 'foraging',
  wood: 'woodcutting',
  stone: 'mining',
  exploration: 'scouting',
  construction: 'building',
  infrastructure: 'building',
  farming: 'farming',
  crafting: 'crafting',
};

export interface Inventory {
  good: Good | null;
  amount: number;
  readonly capacity: number;
  /** Construction site these goods are reserved for (hauling), else null. */
  forBuilding: number | null;
}

/**
 * work: gather a resource and carry it to storage.
 * haul: fetch reserved materials from storage and carry them to a site.
 * build: a shift of labour on a construction or repair site.
 * operate: a shift at a farm or workshop, then carry the output to storage.
 */
export type ActionKind = 'work' | 'haul' | 'build' | 'operate' | 'eat' | 'forage_eat' | 'rest' | 'explore' | 'idle';

/**
 * Stages of an action. Travel stages follow `path`; timed stages count
 * `phaseTicks` up to a target.
 */
export type ActionPhase =
  | 'to_pickup'
  | 'loading'
  | 'to_target'
  | 'unloading'
  | 'working'
  | 'to_storage'
  | 'depositing'
  | 'eating'
  | 'resting'
  | 'idling'
  | 'done';

export interface CurrentAction {
  readonly kind: ActionKind;
  phase: ActionPhase;
  /** Board task held (work, haul, build, operate). */
  taskId: number | null;
  readonly category: LabourCategory | null;
  /** Building involved (site, workplace or gather base), else null. */
  readonly buildingId: number | null;
  /** Destination tile of the current leg. */
  targetX: number;
  targetY: number;
  /** Ticks spent in the current timed phase. */
  phaseTicks: number;
  /** Utility score when chosen (used for commitment). */
  readonly score: number;
  readonly startedTick: number;
  /** Human-readable summary, e.g. "Chop trees at 120, 88". */
  readonly label: string;
}

export interface PathState {
  /** Tile indices still to walk, in order. */
  readonly tiles: readonly number[];
  /** Next waypoint index into `tiles`. */
  index: number;
}

/** One option the AI considered, with the factors that produced its score. */
export interface ScoredOption {
  readonly key: string;
  readonly label: string;
  readonly score: number;
  readonly factors: Readonly<Record<string, number>>;
}

/** Why the citizen is doing what it's doing. Kept for the inspector. */
export interface DecisionRecord {
  readonly tick: number;
  readonly chosen: string;
  readonly score: number;
  readonly reason: string;
  /** Top-scoring options, best first. */
  readonly options: readonly ScoredOption[];
}

export interface CitizenStats {
  trips: number;
  gathered: Record<Good, number>;
  mealsEaten: number;
  tilesExplored: number;
  /** Times the AI changed its mind mid-activity. */
  switches: number;
  /** Construction work points contributed. */
  built: number;
  /** Material units delivered to sites. */
  delivered: number;
}

export interface Citizen {
  readonly id: number;
  readonly name: string;
  readonly age: number;
  readonly settlementId: number;
  /** Building the citizen lives and rests in. */
  homeId: number | null;

  // Needs (see NEEDS in balance.ts)
  hunger: number;
  energy: number;
  health: number;
  happiness: number;

  /** Base walking speed, tiles per second. */
  readonly speed: number;
  readonly skills: Skills;
  occupation: Occupation;
  activity: Activity;
  inventory: Inventory;

  /** Continuous tile-space position (tile centre = n + 0.5). */
  x: number;
  y: number;
  prevX: number;
  prevY: number;

  action: CurrentAction;
  path: PathState | null;
  /** Tick at which an interruptible action may be reconsidered. */
  nextReassessTick: number;
  lastDecision: DecisionRecord | null;
  stats: CitizenStats;
}
