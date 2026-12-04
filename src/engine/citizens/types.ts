import type { LabourCategory } from '../policies/registry';
import type { GatherCategory, Good } from '../resources';

/** What a citizen is visibly doing right now (drives the status icon). */
export const Activity = {
  Idle: 'idle',
  Walking: 'walking',
  Exploring: 'exploring',
  GatheringFood: 'gathering_food',
  Hunting: 'hunting',
  Herding: 'herding',
  Butchering: 'butchering',
  ChoppingWood: 'chopping_wood',
  GatheringStone: 'gathering_stone',
  Carrying: 'carrying',
  Depositing: 'depositing',
  Eating: 'eating',
  Resting: 'resting',
  Constructing: 'constructing',
  Farming: 'farming',
  Crafting: 'crafting',
  Studying: 'studying',
  CollectingFirewood: 'collecting_firewood',
  Drinking: 'drinking',
  Warming: 'warming',
  Socialising: 'socialising',
  Playing: 'playing',
  Sick: 'sick',
} as const;
export type Activity = (typeof Activity)[keyof typeof Activity];
export const ALL_ACTIVITIES = Object.values(Activity) as readonly Activity[];

export const ACTIVITY_LABELS: Readonly<Record<Activity, string>> = {
  idle: 'Idle',
  walking: 'Walking',
  exploring: 'Exploring',
  gathering_food: 'Gathering wild food',
  hunting: 'Hunting',
  herding: 'Herding livestock to the ranch',
  butchering: 'Butchering at the ranch',
  chopping_wood: 'Chopping trees',
  gathering_stone: 'Gathering stone',
  carrying: 'Transporting goods',
  depositing: 'Loading or unloading goods',
  eating: 'Eating',
  resting: 'Resting',
  constructing: 'Constructing',
  farming: 'Tending the fields',
  crafting: 'Crafting tools',
  studying: 'Studying',
  collecting_firewood: 'Collecting firewood',
  drinking: 'Drinking',
  warming: 'Warming by the fire',
  socialising: 'Socialising',
  playing: 'Playing',
  sick: 'Sick in bed',
};

export const WORK_ACTIVITY: Readonly<Record<GatherCategory, Activity>> = {
  food: Activity.GatheringFood,
  wood: Activity.ChoppingWood,
  stone: Activity.GatheringStone,
  firewood: Activity.CollectingFirewood,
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
  Merchant: 'merchant',
  Scholar: 'scholar',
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
  merchant: 'Merchant',
  scholar: 'Scholar',
};

export const OCCUPATION_FOR_CATEGORY: Readonly<Record<LabourCategory, Occupation>> = {
  food: Occupation.Forager,
  wood: Occupation.Woodcutter,
  stone: Occupation.StoneGatherer,
  firewood: Occupation.Woodcutter,
  exploration: Occupation.Scout,
  construction: Occupation.Builder,
  infrastructure: Occupation.Builder,
  farming: Occupation.Farmer,
  crafting: Occupation.Craftsman,
  trade: Occupation.Merchant,
  research: Occupation.Scholar,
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
  /** Study: scholars work faster with it. Everyone starts with a little; it grows only by studying. */
  learning: number;
}

export const SKILL_FOR_CATEGORY: Readonly<Record<GatherCategory, keyof Skills>> = {
  food: 'foraging',
  wood: 'woodcutting',
  stone: 'mining',
  firewood: 'woodcutting',
};

/** Skill used for each kind of labour (hauling uses none). */
export const SKILL_FOR_LABOUR: Readonly<Record<LabourCategory, keyof Skills>> = {
  food: 'foraging',
  wood: 'woodcutting',
  stone: 'mining',
  firewood: 'woodcutting',
  exploration: 'scouting',
  construction: 'building',
  infrastructure: 'building',
  farming: 'farming',
  crafting: 'crafting',
  /** Merchants know the roads as scouts do. */
  trade: 'scouting',
  research: 'learning',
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
export type ActionKind =
  | 'work'
  | 'haul'
  | 'build'
  | 'operate'
  | 'eat'
  | 'forage_eat'
  | 'drink'
  | 'warm'
  | 'socialise'
  | 'rest'
  | 'explore'
  | 'journey'
  | 'trade'
  | 'roadwork'
  | 'hunt'
  | 'collect'
  | 'idle';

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
  | 'drinking'
  | 'warming'
  | 'socialising'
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
  /** A hunt's quarry and how many throws have missed. */
  hunt?: { readonly animalId: number; attempts: number };
  /** Livestock being collected, and the ranch it goes to. */
  collect?: { readonly animalId: number; readonly ranchId: number };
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
  /** Game taken: in all, and in the season numbered `gameSeason` (seasons since the start). */
  game: number;
  gameSeason: number;
  gameThisSeason: number;
  /** Livestock brought to a ranch. */
  herded: number;
}

export type Sex = 'female' | 'male';

/** A scout's expedition in progress. */
export interface Expedition {
  readonly regionId: number;
  readonly startedTick: number;
  /** Survey legs completed. */
  legs: number;
  /** Heading home (news is shared on arrival). */
  returning: boolean;
  /** Why they turned back, for the chronicle. */
  returnReason: string | null;
  /** Draughts left in the waterskin. */
  water: number;
  /** Resting in camp. */
  camping: boolean;
  /** Tiles charted on this expedition. */
  charted: number;
}
/** A journey to another settlement: founding a new one, or moving house. */
export interface Journey {
  readonly kind: 'colonise' | 'migrate';
  readonly fromSettlementId: number;
  readonly toSettlementId: number;
  readonly startedTick: number;
  /** Resting in camp for the night. */
  camping: boolean;
  /** Draughts left in the waterskin. */
  water: number;
  /** Last tile index checked for hazards. */
  lastTile: number;
}

export type LifeStage = 'child' | 'adult' | 'elder';

export const LIFE_STAGE_LABELS: Readonly<Record<LifeStage, string>> = { child: 'Child', adult: 'Adult', elder: 'Elder' };

/** Why someone died. */
export type DeathCause = 'starvation' | 'dehydration' | 'cold' | 'illness' | 'exhaustion' | 'old age' | 'disaster';

export interface Citizen {
  readonly id: number;
  /** Given name + family name (changes on marriage). */
  name: string;
  readonly sex: Sex;
  /** Tick of birth (negative for founders born before the settlement). */
  readonly birthTick: number;
  /** Age in years (updated daily from birthTick; see POPULATION.AGE_YEARS_PER_YEAR). */
  age: number;
  /** Settlement the citizen belongs to (changes when they found or move to another). */
  settlementId: number;
  /** Household the citizen belongs to. */
  householdId: number | null;
  /** Building the citizen lives and rests in (shared by the household), or null if homeless. */
  homeId: number | null;
  readonly motherId: number | null;
  readonly fatherId: number | null;
  /** Spouse, if married. */
  partnerId: number | null;

  // Needs (see NEEDS and WELLBEING in balance.ts)
  /** 0 = full … 100 = starving. */
  hunger: number;
  /** 0 = quenched … 100 = parched. */
  thirst: number;
  /** 100 = rested … 0 = exhausted. */
  energy: number;
  /** 100 = warm … 0 = freezing. */
  warmth: number;
  /** 100 = well housed … 0 = sleeping rough. */
  shelter: number;
  /** 100 = content … 0 = lonely. */
  social: number;
  health: number;
  happiness: number;
  /** Ticks of illness left (0 = healthy). */
  sickTicks: number;
  /** Food rations carried on an expedition. */
  supplies: number;
  /** The scouting expedition the citizen is on, if any. */
  expedition: Expedition | null;
  /** Travelling to found or join another settlement. */
  journey: Journey | null;
  /** The trade shipment this citizen is carting, as its merchant (see trade/). */
  shipmentId: number | null;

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
