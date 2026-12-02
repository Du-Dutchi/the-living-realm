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
  depositing: 'Depositing into storage',
  eating: 'Eating',
  resting: 'Resting',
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
} as const;
export type Occupation = (typeof Occupation)[keyof typeof Occupation];

export const OCCUPATION_LABELS: Readonly<Record<Occupation, string>> = {
  settler: 'Settler',
  forager: 'Forager',
  woodcutter: 'Woodcutter',
  stone_gatherer: 'Stone gatherer',
  scout: 'Scout',
};

export const OCCUPATION_FOR_CATEGORY: Readonly<Record<GatherCategory | 'exploration', Occupation>> = {
  food: Occupation.Forager,
  wood: Occupation.Woodcutter,
  stone: Occupation.StoneGatherer,
  exploration: Occupation.Scout,
};

/** 0..1 proficiency. Improves slowly with practice. */
export interface Skills {
  foraging: number;
  woodcutting: number;
  mining: number;
  scouting: number;
}

export const SKILL_FOR_CATEGORY: Readonly<Record<GatherCategory, keyof Skills>> = {
  food: 'foraging',
  wood: 'woodcutting',
  stone: 'mining',
};

export interface Inventory {
  good: Good | null;
  amount: number;
  readonly capacity: number;
}

export type ActionKind = 'work' | 'eat' | 'forage_eat' | 'rest' | 'explore' | 'idle';

/**
 * Stages of an action. Travel stages follow `path`; timed stages count
 * `phaseTicks` up to a target.
 */
export type ActionPhase =
  | 'to_target'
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
  /** Board task held (work only). */
  taskId: number | null;
  readonly category: GatherCategory | null;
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
