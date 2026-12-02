/**
 * Policy registry: the data that defines every government policy.
 *
 * Policies are data, not code. Adding a policy for a later historical age is
 * a new entry in POLICY_DEFS (plus, if it should drive labour, an entry in
 * LABOUR_POLICY). A policy only takes effect once the gameplay feature it
 * `requires` is listed in IMPLEMENTED_FEATURES; until then it is shown as
 * unavailable and excluded from normalisation.
 */

export const HistoricalAge = {
  Founding: 'founding',
  // Future: Feudal, Guild, Renaissance …
} as const;
export type HistoricalAge = (typeof HistoricalAge)[keyof typeof HistoricalAge];

/** Gameplay systems a policy can depend on. */
export const Feature = {
  FoodGathering: 'food_gathering',
  ResourceGathering: 'resource_gathering',
  Construction: 'construction',
  Trade: 'trade',
  Military: 'military',
  Roads: 'roads',
  Exploration: 'exploration',
} as const;
export type Feature = (typeof Feature)[keyof typeof Feature];

/** Systems that exist today. Flip a feature on here when its system ships. */
export const IMPLEMENTED_FEATURES: ReadonlySet<Feature> = new Set<Feature>([
  Feature.FoodGathering,
  Feature.ResourceGathering,
  Feature.Construction,
  Feature.Exploration,
]);

export const PolicyId = {
  FoodProduction: 'food_production',
  ResourceGathering: 'resource_gathering',
  HousingConstruction: 'housing_construction',
  Commerce: 'commerce',
  Defence: 'defence',
  Infrastructure: 'infrastructure',
  Exploration: 'exploration',
} as const;
export type PolicyId = (typeof PolicyId)[keyof typeof PolicyId];

export interface PolicyDef {
  readonly id: PolicyId;
  readonly name: string;
  readonly description: string;
  /** What tends to happen when this policy is emphasised. */
  readonly whenHigh: string;
  /** What tends to happen when it is neglected. */
  readonly whenLow: string;
  /** Age in which the policy becomes part of government. */
  readonly age: HistoricalAge;
  /** Gameplay system it needs to have any effect. */
  readonly requires: Feature;
  readonly defaultValue: number;
}

export const POLICY_DEFS: readonly PolicyDef[] = [
  {
    id: PolicyId.FoodProduction,
    name: 'Food production',
    description: 'Foraging and farming; granaries to keep the harvest. Fishing and hunting later.',
    whenHigh: 'More foragers and farmers, new farms and granaries; a fuller larder at the cost of timber and stone.',
    whenLow: 'Stores dwindle; hunger spreads, then sickness and starvation.',
    age: HistoricalAge.Founding,
    requires: Feature.FoodGathering,
    defaultValue: 50,
  },
  {
    id: PolicyId.ResourceGathering,
    name: 'Resource gathering',
    description: 'Felling timber, gathering stone and firewood, and the camps, quarries and workshops behind them.',
    whenHigh: 'Wood, stone, firewood and tools pile up; lumber camps and quarries go up; food work slows.',
    whenLow: 'Little timber or stone for future building, and a thin woodpile.',
    age: HistoricalAge.Founding,
    requires: Feature.ResourceGathering,
    defaultValue: 50,
  },
  {
    id: PolicyId.HousingConstruction,
    name: 'Housing & construction',
    description: 'Planning and raising homes and stores, and hauling and building for every project.',
    whenHigh: 'More projects at once and more builders: the settlement grows quickly, consuming wood, stone and labour.',
    whenLow: 'Few or no new buildings; overcrowding, full stores and a settlement that cannot grow.',
    age: HistoricalAge.Founding,
    requires: Feature.Construction,
    defaultValue: 50,
  },
  {
    id: PolicyId.Commerce,
    name: 'Commerce',
    description: 'Markets, traders and exchange between settlements.',
    whenHigh: 'Wealth and variety of goods, but labour drawn from production.',
    whenLow: 'Each settlement must make everything it needs.',
    age: HistoricalAge.Founding,
    requires: Feature.Trade,
    defaultValue: 50,
  },
  {
    id: PolicyId.Defence,
    name: 'Defence',
    description: 'Watchmen, palisades and readiness against bandits.',
    whenHigh: 'Safer citizens and fewer losses to raids; fewer hands for work.',
    whenLow: 'Banditry and raids go unchecked.',
    age: HistoricalAge.Founding,
    requires: Feature.Military,
    defaultValue: 50,
  },
  {
    id: PolicyId.Infrastructure,
    name: 'Infrastructure',
    description: 'Wells today; roads, bridges and drainage later. Footpaths form on their own.',
    whenHigh: 'Wells are dug early and kept in repair; heavy demand for stone.',
    whenLow: 'Water runs short as the settlement grows; citizens grow unhappy.',
    age: HistoricalAge.Founding,
    requires: Feature.Construction,
    defaultValue: 50,
  },
  {
    id: PolicyId.Exploration,
    name: 'Exploration',
    description: 'Scouting expeditions into the unknown: charting land, finding resources, rivers and places to settle.',
    whenHigh: 'More scouts sent further: new forests, stone and fertile valleys found sooner; fewer hands at home.',
    whenLow: 'The map stays small; scarce resources may lie undiscovered just beyond the horizon.',
    age: HistoricalAge.Founding,
    requires: Feature.Exploration,
    defaultValue: 50,
  },
];

export const POLICY_IDS: readonly PolicyId[] = POLICY_DEFS.map((d) => d.id);

/** Labour the AI can perform, and which policy steers it. */
export const LABOUR_POLICY = {
  food: PolicyId.FoodProduction,
  wood: PolicyId.ResourceGathering,
  stone: PolicyId.ResourceGathering,
  /** Gathering fuel for heating and cooking. */
  firewood: PolicyId.ResourceGathering,
  /** Scouting expeditions. */
  exploration: PolicyId.Exploration,
  /** Hauling materials to, and building, houses, stores, farms and camps. */
  construction: PolicyId.HousingConstruction,
  /** Hauling to and building wells (roads and bridges later). */
  infrastructure: PolicyId.Infrastructure,
  /** Working the fields. */
  farming: PolicyId.FoodProduction,
  /** Workshop crafting. */
  crafting: PolicyId.ResourceGathering,
} as const satisfies Record<string, PolicyId>;
export type LabourCategory = keyof typeof LABOUR_POLICY;

export function getPolicyDef(id: PolicyId, defs: readonly PolicyDef[] = POLICY_DEFS): PolicyDef {
  const def = defs.find((d) => d.id === id);
  if (!def) throw new Error(`Unknown policy: ${id}`);
  return def;
}

export function isPolicyId(value: string): value is PolicyId {
  return (POLICY_IDS as readonly string[]).includes(value);
}

/** A policy is available when its system exists (and, later, its age is reached). */
export function isPolicyAvailable(def: PolicyDef, features: ReadonlySet<Feature> = IMPLEMENTED_FEATURES): boolean {
  return features.has(def.requires);
}
