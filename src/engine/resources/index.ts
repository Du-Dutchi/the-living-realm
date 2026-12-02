/**
 * Resources module.
 *
 * Resource definitions and the natural resource layer of the world. Every
 * resource physically exists on a tile with a finite amount; harvesting will
 * deplete it and some resources (timber, wild food) will regrow.
 *
 * Goods (food, wood, stone, tools) are what citizens carry and storage holds.
 * Still to come: finer goods (logs, planks, food types) and regrowth.
 */

export const ResourceType = {
  None: 0,
  Timber: 1,
  Stone: 2,
  Iron: 3,
  WildFood: 4,
} as const;
export type ResourceType = (typeof ResourceType)[keyof typeof ResourceType];

export interface ResourceInfo {
  readonly name: string;
  /** Mined deposits block construction on their tile. */
  readonly isDeposit: boolean;
  /** Regrows naturally once harvesting exists. */
  readonly renewable: boolean;
}

/** Portable goods: what citizens carry and what storage holds. */
export const Good = {
  Food: 'food',
  Wood: 'wood',
  Stone: 'stone',
  /** Crafted in workshops; speeds up all physical work. */
  Tools: 'tools',
  /** Burnt in homes for heat and cooking; gathered from woodland. */
  Firewood: 'firewood',
} as const;
export type Good = (typeof Good)[keyof typeof Good];
export const ALL_GOODS: readonly Good[] = [Good.Food, Good.Wood, Good.Stone, Good.Tools, Good.Firewood];

export const GOOD_NAMES: Readonly<Record<Good, string>> = {
  food: 'Food',
  wood: 'Wood',
  stone: 'Stone',
  tools: 'Tools',
  firewood: 'Firewood',
};

export type Stockpile = Record<Good, number>;

export function emptyStockpile(): Stockpile {
  return { food: 0, wood: 0, stone: 0, tools: 0, firewood: 0 };
}

/** A partial bill of goods (construction cost, upkeep, storage capacity). */
export type GoodAmounts = Partial<Readonly<Record<Good, number>>>;

/** Gathering categories map a world resource to the good it yields. */
export type GatherCategory = 'food' | 'wood' | 'stone' | 'firewood';
export const GATHER_CATEGORIES: readonly GatherCategory[] = ['food', 'wood', 'stone', 'firewood'];

export const RESOURCE_FOR_CATEGORY: Readonly<Record<GatherCategory, ResourceType>> = {
  food: ResourceType.WildFood,
  wood: ResourceType.Timber,
  stone: ResourceType.Stone,
  /** Deadwood and branches from woodland (thins the timber). */
  firewood: ResourceType.Timber,
};

export const RESOURCE_INFO: Readonly<Record<ResourceType, ResourceInfo>> = {
  [ResourceType.None]: { name: 'None', isDeposit: false, renewable: false },
  [ResourceType.Timber]: { name: 'Timber', isDeposit: false, renewable: true },
  [ResourceType.Stone]: { name: 'Stone deposit', isDeposit: true, renewable: false },
  [ResourceType.Iron]: { name: 'Iron deposit', isDeposit: true, renewable: false },
  [ResourceType.WildFood]: { name: 'Wild food (berries & game)', isDeposit: false, renewable: true },
};
