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
  Settlement: 'settlement',
  Agricultural: 'agricultural',
  Commercial: 'commercial',
  Kingdom: 'kingdom',
  Imperial: 'imperial',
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
  Industry: 'industry',
  /** Scholars and technologies. */
  Research: 'research',
  /** Coin, treasuries and taxes. */
  Taxation: 'taxation',
  /** Bridges over fords. */
  Bridges: 'bridges',
} as const;
export type Feature = (typeof Feature)[keyof typeof Feature];

/**
 * Systems that exist today. Flip a feature on here when its system ships.
 * Whether a realm has *unlocked* one is a matter of technology
 * (`progress.unlockedFeatures`).
 */
export const IMPLEMENTED_FEATURES: ReadonlySet<Feature> = new Set<Feature>([
  Feature.FoodGathering,
  Feature.ResourceGathering,
  Feature.Construction,
  Feature.Exploration,
  Feature.Trade,
  Feature.Roads,
  Feature.Industry,
  Feature.Research,
  Feature.Taxation,
  Feature.Bridges,
]);

export const PolicyId = {
  FoodProduction: 'food_production',
  ResourceGathering: 'resource_gathering',
  HousingConstruction: 'housing_construction',
  Trade: 'trade',
  Industry: 'industry',
  Defence: 'defence',
  Infrastructure: 'infrastructure',
  Exploration: 'exploration',
  Research: 'research',
  Taxation: 'taxation',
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
  /**
   * 'labour' (default): competes for the settlement's attention and is
   * normalised against the others. 'rate': a level in its own right (a tax
   * rate), outside the normalisation.
   */
  readonly kind?: 'labour' | 'rate';
}

export const POLICY_DEFS: readonly PolicyDef[] = [
  {
    id: PolicyId.FoodProduction,
    name: 'Food production',
    description: 'Foraging and farming; granaries to keep the harvest. Fishing and hunting later.',
    whenHigh: 'More foragers and farmers, new farms and granaries; a fuller larder at the cost of timber and stone.',
    whenLow: 'Stores dwindle; hunger spreads, then sickness and starvation.',
    age: HistoricalAge.Settlement,
    requires: Feature.FoodGathering,
    defaultValue: 50,
  },
  {
    id: PolicyId.ResourceGathering,
    name: 'Resource gathering',
    description: 'Felling timber, gathering stone and firewood, and the camps, quarries and workshops behind them.',
    whenHigh: 'Wood, stone, firewood and tools pile up; lumber camps and quarries go up; food work slows.',
    whenLow: 'Little timber or stone for future building, and a thin woodpile.',
    age: HistoricalAge.Settlement,
    requires: Feature.ResourceGathering,
    defaultValue: 50,
  },
  {
    id: PolicyId.HousingConstruction,
    name: 'Housing & construction',
    description: 'Planning and raising homes and stores, and hauling and building for every project.',
    whenHigh: 'More projects at once and more builders: the settlement grows quickly, consuming wood, stone and labour.',
    whenLow: 'Few or no new buildings; overcrowding, full stores and a settlement that cannot grow.',
    age: HistoricalAge.Settlement,
    requires: Feature.Construction,
    defaultValue: 50,
  },
  {
    id: PolicyId.Trade,
    name: 'Trade',
    description: 'Markets, merchants and carts carrying surpluses to settlements that lack them.',
    whenHigh: 'More merchants and carts; surpluses sold sooner (less kept back); markets built early; fewer hands at home.',
    whenLow: 'Each settlement must make everything it needs; shortages stay local.',
    age: HistoricalAge.Commercial,
    requires: Feature.Trade,
    defaultValue: 50,
  },
  {
    id: PolicyId.Industry,
    name: 'Industrial development',
    description: 'Workshops and crafting: turning timber and stone into tools, the goods that trade best.',
    whenHigh: 'More workshops and craftsmen; tools for every hand and for export; heavy use of timber and stone.',
    whenLow: 'Few tools: all work is slower and the settlement must buy what it cannot make.',
    age: HistoricalAge.Agricultural,
    requires: Feature.Industry,
    defaultValue: 50,
  },
  {
    id: PolicyId.Defence,
    name: 'Defence',
    description: 'Watchmen, palisades and readiness against bandits.',
    whenHigh: 'Safer citizens and fewer losses to raids; fewer hands for work.',
    whenLow: 'Banditry and raids go unchecked.',
    age: HistoricalAge.Kingdom,
    requires: Feature.Military,
    defaultValue: 50,
  },
  {
    id: PolicyId.Infrastructure,
    name: 'Infrastructure',
    description: 'Wells, roads and bridges. Footpaths form on their own; road gangs turn busy ways and trade routes into dirt, improved and paved roads, and bridge busy fords.',
    whenHigh: 'Wells, roads and bridges early: faster travel and trade, but heavy demand for stone, timber and coin.',
    whenLow: 'Water runs short as the settlement grows; carts ford rivers and crawl along footpaths.',
    age: HistoricalAge.Settlement,
    requires: Feature.Construction,
    defaultValue: 50,
  },
  {
    id: PolicyId.Exploration,
    name: 'Exploration',
    description: 'Scouting expeditions into the unknown: charting land, finding resources, rivers and places to settle.',
    whenHigh: 'More scouts sent further: new forests, stone and fertile valleys found sooner; fewer hands at home.',
    whenLow: 'The map stays small; scarce resources may lie undiscovered just beyond the horizon.',
    age: HistoricalAge.Settlement,
    requires: Feature.Exploration,
    defaultValue: 50,
  },
  {
    id: PolicyId.Research,
    name: 'Research',
    description: 'Scholars at the communal hall and scriptoria study, record and experiment. Which technology they pursue follows the council’s other priorities.',
    whenHigh: 'More scholars: technologies and the next age come sooner; fewer hands in the fields and woods.',
    whenLow: 'Learning only by doing: the realm stays in its age for a long time.',
    age: HistoricalAge.Settlement,
    requires: Feature.Research,
    defaultValue: 50,
  },
  {
    id: PolicyId.Taxation,
    name: 'Taxation',
    description: "The share of each day's production taken in coin for the treasury. A rate, not a labour priority.",
    whenHigh: 'A full treasury for imports, roads and bridges; citizens resent heavy taxes.',
    whenLow: 'Contented citizens, but no coin to buy what the settlement lacks or to pave its roads.',
    age: HistoricalAge.Commercial,
    requires: Feature.Taxation,
    defaultValue: 30,
    kind: 'rate',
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
  /** Hauling to and building wells, road works and bridges. */
  infrastructure: PolicyId.Infrastructure,
  /** Working the fields. */
  farming: PolicyId.FoodProduction,
  /** Workshop crafting. */
  crafting: PolicyId.Industry,
  /** Merchants carting goods between settlements. */
  trade: PolicyId.Trade,
  /** Scholars studying at the hall and scriptoria. */
  research: PolicyId.Research,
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

/** A policy is available when its system exists and the realm has unlocked it (pass the realm's unlocked features). */
export function isPolicyAvailable(def: PolicyDef, features: ReadonlySet<Feature> = IMPLEMENTED_FEATURES): boolean {
  return features.has(def.requires);
}
