/**
 * Building catalogue. Every building is data: footprint, cost, labour,
 * capacities, production, terrain needs and upkeep. The settlement planner,
 * construction system and production systems read these definitions; adding
 * a building for a later age is a new entry here (plus, if it produces
 * something new, a Production kind).
 *
 * Keep BALANCE.md in sync when numbers change.
 */
import { PolicyId } from '../policies/registry';
import type { GoodAmounts } from '../resources';
import { Terrain } from '../world/terrain';

export const BuildingType = {
  CommunalHall: 'communal_hall',
  House: 'house',
  Farm: 'farm',
  LumberCamp: 'lumber_camp',
  Quarry: 'quarry',
  Warehouse: 'warehouse',
  Well: 'well',
  Granary: 'granary',
  Workshop: 'workshop',
  Market: 'market',
  Scriptorium: 'scriptorium',
  Ranch: 'ranch',
  Fence: 'fence',
  Gate: 'gate',
  Wall: 'wall',
  Tower: 'tower',
} as const;
export type BuildingType = (typeof BuildingType)[keyof typeof BuildingType];
export const ALL_BUILDING_TYPES = Object.values(BuildingType) as readonly BuildingType[];

/** What a building does once it operates (beyond storage, housing and water). */
export type Production =
  /** Workers tend the fields; food scales with soil fertility and season. */
  | { readonly kind: 'farm'; readonly workTicks: number; readonly yield: number }
  /** A base for gatherers: tasks within `radius`, nearer drop-off, better yields. */
  | { readonly kind: 'gather_base'; readonly category: 'wood' | 'stone'; readonly radius: number; readonly yieldBonus: number }
  /** Workers turn inputs from storage into goods. */
  | {
      readonly kind: 'craft';
      readonly inputs: GoodAmounts;
      readonly output: 'tools';
      readonly amount: number;
      readonly workTicks: number;
    }
  /** Scholars study here: each shift of `workTicks` adds `knowledge` to the realm's research. */
  | { readonly kind: 'study'; readonly scholars: number; readonly knowledge: number; readonly workTicks: number }
  /** A pen for collected sheep and goats: a living larder, slaughtered (one animal a job) when food runs short. */
  | { readonly kind: 'ranch'; readonly capacity: number; readonly workTicks: number };

export interface TerrainRequirement {
  /** Every footprint tile must be one of these. */
  readonly allowed: readonly Terrain[];
  /** Minimum per-tile build suitability (0–100). */
  readonly minSuitability: number;
  /** Minimum average soil fertility over the footprint (farms). */
  readonly minFertility?: number;
  /** Minimum average moisture over the footprint (wells: groundwater). */
  readonly minMoisture?: number;
  /** Must have at least this much of a resource within `radius` (camps, quarries). */
  readonly nearResource?: { readonly category: 'wood' | 'stone'; readonly radius: number; readonly minAmount: number };
}

export interface BuildingDef {
  readonly type: BuildingType;
  readonly name: string;
  readonly description: string;
  /** Footprint in tiles. */
  readonly width: number;
  readonly height: number;

  // Construction
  /** Materials that must be reserved, then physically delivered, before building starts. */
  readonly cost: GoodAmounts;
  /** Labour (work points ≈ builder-ticks at average skill) to raise it. */
  readonly buildWork: number;
  /** Builders who can work the site at once. */
  readonly builders: number;
  /** Which labour policy steers its construction. */
  readonly labour: 'construction' | 'infrastructure';

  // Operation
  /** Citizens who can work here at once (0 = no jobs). */
  readonly workers: number;
  /** Storage capacity per good. */
  readonly storage: GoodAmounts;
  /** Beds. */
  readonly housing: number;
  /** People whose water needs it meets. */
  readonly water: number;
  readonly production: Production | null;

  // Planning
  readonly terrain: TerrainRequirement;
  /** Policy whose weight scales the planner's interest in this building. */
  readonly policy: PolicyId;
  /** Likes to stand near these (forms natural clusters). */
  readonly affinity: readonly BuildingType[];
  /** Keeps away from these (within a few tiles). */
  readonly avoid: readonly BuildingType[];
  /** False for buildings placed only at founding. */
  readonly plannable: boolean;

  // Upkeep
  /** Materials consumed by each repair. */
  readonly maintenance: GoodAmounts;
  readonly defenceHealth?: number;
}

const OPEN_GROUND = [Terrain.Grassland, Terrain.FertileSoil, Terrain.Sand] as const;

const DEFENCE_SITE = {
  width: 1, height: 1, builders: 1, labour: 'construction',
  workers: 0, storage: {}, housing: 0, water: 0, production: null,
  terrain: { allowed: [...OPEN_GROUND, Terrain.Hills], minSuitability: 0 },
  policy: PolicyId.HousingConstruction, affinity: [], avoid: [], plannable: true,
} as const;

export const BUILDING_DEFS: Readonly<Record<BuildingType, BuildingDef>> = {
  [BuildingType.Fence]: {
    ...DEFENCE_SITE, type: BuildingType.Fence, name: 'Fence',
    description: 'Connect timber sections to block Red Ones. Leave a gap for a gate.',
    cost: { wood: 3 }, buildWork: 30, maintenance: { wood: 1 }, defenceHealth: 10,
  },
  [BuildingType.Gate]: {
    ...DEFENCE_SITE, type: BuildingType.Gate, name: 'Gate',
    description: 'Citizens and raid parties can pass through. Red Ones must break it down.',
    cost: { wood: 6 }, buildWork: 50, maintenance: { wood: 2 }, defenceHealth: 10,
  },
  [BuildingType.Wall]: {
    ...DEFENCE_SITE, type: BuildingType.Wall, name: 'Stone Wall',
    description: 'A stone barrier unlocked by Stone wall construction research.',
    cost: { stone: 5 }, buildWork: 50, maintenance: { stone: 1 }, defenceHealth: 20,
  },
  [BuildingType.Tower]: {
    ...DEFENCE_SITE, type: BuildingType.Tower, name: 'Defensive Tower',
    description: 'Its rooftop brazier lights the arrows it fires at hostiles within sight and range.',
    cost: { wood: 20, stone: 10 }, buildWork: 180, maintenance: { wood: 2, stone: 1 }, defenceHealth: 20,
  },
  [BuildingType.CommunalHall]: {
    type: BuildingType.CommunalHall,
    name: 'Communal Hall',
    description: 'The heart of a young settlement: shared shelter, meeting place and first store.',
    width: 3,
    height: 3,
    cost: { wood: 60, stone: 20 },
    buildWork: 900,
    builders: 4,
    labour: 'construction',
    workers: 0,
    storage: { food: 200, wood: 150, stone: 150, tools: 40, firewood: 100 },
    housing: 12,
    water: 0,
    // Elders keep what is known: the first scholars study at the hall.
    production: { kind: 'study', scholars: 2, knowledge: 1.5, workTicks: 100 },
    terrain: { allowed: [...OPEN_GROUND], minSuitability: 60 },
    policy: PolicyId.HousingConstruction,
    affinity: [],
    avoid: [],
    plannable: false,
    maintenance: { wood: 6, stone: 2 },
  },
  [BuildingType.House]: {
    type: BuildingType.House,
    name: 'House',
    description: 'A timber-framed cottage for a household of four.',
    width: 2,
    height: 2,
    cost: { wood: 20, stone: 4 },
    buildWork: 240,
    builders: 2,
    labour: 'construction',
    workers: 0,
    storage: {},
    housing: 4,
    water: 0,
    production: null,
    terrain: { allowed: [...OPEN_GROUND, Terrain.Hills], minSuitability: 40 },
    policy: PolicyId.HousingConstruction,
    affinity: [BuildingType.CommunalHall, BuildingType.House, BuildingType.Well],
    avoid: [BuildingType.Quarry],
    plannable: true,
    maintenance: { wood: 3 },
  },
  [BuildingType.Farm]: {
    type: BuildingType.Farm,
    name: 'Farm',
    description: 'Ploughed strips and a field hut. Yields follow soil fertility and the season.',
    width: 4,
    height: 3,
    cost: { wood: 12 },
    buildWork: 160,
    builders: 2,
    labour: 'construction',
    workers: 2,
    storage: {},
    housing: 0,
    water: 0,
    production: { kind: 'farm', workTicks: 90, yield: 7 },
    // Ordinary grassland will do (its poorer soil yields about a fifth less); only the poorest is refused.
    terrain: { allowed: [Terrain.FertileSoil, Terrain.Grassland], minSuitability: 0, minFertility: 0.3 },
    policy: PolicyId.FoodProduction,
    affinity: [BuildingType.Farm, BuildingType.Granary, BuildingType.CommunalHall],
    avoid: [BuildingType.Quarry],
    plannable: true,
    maintenance: { wood: 2 },
  },
  [BuildingType.LumberCamp]: {
    type: BuildingType.LumberCamp,
    name: 'Lumber Camp',
    description: 'A woodcutters’ lean-to and log pile at the forest edge.',
    width: 2,
    height: 2,
    cost: { wood: 15 },
    buildWork: 150,
    builders: 2,
    labour: 'construction',
    workers: 3,
    storage: { wood: 60, firewood: 40 },
    housing: 0,
    water: 0,
    production: { kind: 'gather_base', category: 'wood', radius: 10, yieldBonus: 1.25 },
    terrain: {
      allowed: [...OPEN_GROUND, Terrain.Hills],
      minSuitability: 25,
      nearResource: { category: 'wood', radius: 8, minAmount: 800 },
    },
    policy: PolicyId.ResourceGathering,
    affinity: [BuildingType.Warehouse],
    avoid: [BuildingType.House],
    plannable: true,
    maintenance: { wood: 2 },
  },
  [BuildingType.Quarry]: {
    type: BuildingType.Quarry,
    name: 'Stone Quarry',
    description: 'Cutting tools, a sledge and a stone yard beside a rock outcrop.',
    width: 2,
    height: 2,
    cost: { wood: 18, stone: 4 },
    buildWork: 180,
    builders: 2,
    labour: 'construction',
    workers: 3,
    storage: { stone: 60 },
    housing: 0,
    water: 0,
    production: { kind: 'gather_base', category: 'stone', radius: 10, yieldBonus: 1.25 },
    terrain: {
      allowed: [...OPEN_GROUND, Terrain.Hills],
      minSuitability: 20,
      nearResource: { category: 'stone', radius: 8, minAmount: 300 },
    },
    policy: PolicyId.ResourceGathering,
    affinity: [BuildingType.Warehouse],
    avoid: [BuildingType.House, BuildingType.Farm],
    plannable: true,
    maintenance: { wood: 2 },
  },
  [BuildingType.Warehouse]: {
    type: BuildingType.Warehouse,
    name: 'Warehouse',
    description: 'A long shed for timber, stone, tools and firewood.',
    width: 3,
    height: 2,
    cost: { wood: 30, stone: 10 },
    buildWork: 300,
    builders: 3,
    labour: 'construction',
    workers: 0,
    storage: { wood: 250, stone: 250, tools: 80, firewood: 200 },
    housing: 0,
    water: 0,
    production: null,
    terrain: { allowed: [...OPEN_GROUND], minSuitability: 50 },
    policy: PolicyId.HousingConstruction,
    affinity: [BuildingType.CommunalHall, BuildingType.LumberCamp, BuildingType.Quarry, BuildingType.Workshop],
    avoid: [],
    plannable: true,
    maintenance: { wood: 4 },
  },
  [BuildingType.Well]: {
    type: BuildingType.Well,
    name: 'Well',
    description: 'A stone-lined shaft to the groundwater.',
    width: 1,
    height: 1,
    cost: { wood: 4, stone: 12 },
    buildWork: 120,
    builders: 1,
    labour: 'infrastructure',
    workers: 0,
    storage: {},
    housing: 0,
    water: 10,
    production: null,
    terrain: { allowed: [...OPEN_GROUND], minSuitability: 30, minMoisture: 0.3 },
    policy: PolicyId.Infrastructure,
    affinity: [BuildingType.House, BuildingType.CommunalHall],
    avoid: [],
    plannable: true,
    maintenance: { stone: 2 },
  },
  [BuildingType.Granary]: {
    type: BuildingType.Granary,
    name: 'Granary',
    description: 'A raised, ventilated store that keeps grain dry.',
    width: 2,
    height: 2,
    cost: { wood: 25, stone: 8 },
    buildWork: 260,
    builders: 2,
    labour: 'construction',
    workers: 0,
    storage: { food: 300 },
    housing: 0,
    water: 0,
    production: null,
    terrain: { allowed: [...OPEN_GROUND], minSuitability: 50 },
    policy: PolicyId.FoodProduction,
    affinity: [BuildingType.Farm, BuildingType.CommunalHall],
    avoid: [BuildingType.Quarry],
    plannable: true,
    maintenance: { wood: 3 },
  },
  [BuildingType.Workshop]: {
    type: BuildingType.Workshop,
    name: 'Workshop',
    description: 'A craftsman’s bench and forge, turning timber and stone into tools.',
    width: 2,
    height: 2,
    cost: { wood: 25, stone: 10 },
    buildWork: 280,
    builders: 2,
    labour: 'construction',
    workers: 2,
    storage: {},
    housing: 0,
    water: 0,
    production: { kind: 'craft', inputs: { wood: 3, stone: 1 }, output: 'tools', amount: 2, workTicks: 120 },
    terrain: { allowed: [...OPEN_GROUND], minSuitability: 50 },
    policy: PolicyId.Industry,
    affinity: [BuildingType.Warehouse, BuildingType.CommunalHall],
    avoid: [],
    plannable: true,
    maintenance: { wood: 3, stone: 1 },
  },
  [BuildingType.Market]: {
    type: BuildingType.Market,
    name: 'Market',
    description: 'Stalls, a weighing beam and a cart shed: where merchants load, sell and set out for other settlements.',
    width: 3,
    height: 2,
    cost: { wood: 30, stone: 10 },
    buildWork: 260,
    builders: 3,
    labour: 'construction',
    workers: 0,
    storage: {},
    housing: 0,
    water: 0,
    production: null,
    terrain: { allowed: [...OPEN_GROUND, Terrain.Hills], minSuitability: 35 },
    policy: PolicyId.Trade,
    affinity: [BuildingType.CommunalHall, BuildingType.Warehouse, BuildingType.Granary],
    avoid: [BuildingType.Quarry],
    plannable: true,
    maintenance: { wood: 3 },
  },
  [BuildingType.Scriptorium]: {
    type: BuildingType.Scriptorium,
    name: 'Scriptorium',
    description: 'Desks, ink and shelves of records: two scholars copy, compare and work out what the realm should learn next.',
    width: 2,
    height: 2,
    cost: { wood: 25, stone: 15 },
    buildWork: 300,
    builders: 2,
    labour: 'construction',
    workers: 0,
    storage: {},
    housing: 0,
    water: 0,
    production: { kind: 'study', scholars: 2, knowledge: 2.5, workTicks: 100 },
    terrain: { allowed: [...OPEN_GROUND], minSuitability: 50 },
    policy: PolicyId.Research,
    affinity: [BuildingType.CommunalHall],
    avoid: [BuildingType.Quarry, BuildingType.LumberCamp],
    plannable: true,
    maintenance: { wood: 2, stone: 1 },
  },
  [BuildingType.Ranch]: {
    type: BuildingType.Ranch,
    name: 'Ranch',
    description: 'A fenced pen and a shed where collected sheep and goats graze: food on the hoof, slaughtered when the stores run low.',
    width: 4,
    height: 4,
    cost: { wood: 25 },
    buildWork: 200,
    builders: 2,
    labour: 'construction',
    workers: 1,
    storage: {},
    housing: 0,
    water: 0,
    production: { kind: 'ranch', capacity: 6, workTicks: 60 },
    terrain: { allowed: [Terrain.Grassland, Terrain.FertileSoil, Terrain.Hills], minSuitability: 20 },
    policy: PolicyId.FoodProduction,
    affinity: [BuildingType.Farm, BuildingType.CommunalHall],
    avoid: [BuildingType.House, BuildingType.Quarry],
    plannable: true,
    maintenance: { wood: 2 },
  },
};

export function getBuildingDef(type: BuildingType): BuildingDef {
  return BUILDING_DEFS[type];
}
