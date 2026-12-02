/**
 * Resources module.
 *
 * Resource definitions and the natural resource layer of the world. Every
 * resource physically exists on a tile with a finite amount; harvesting will
 * deplete it and some resources (timber, wild food) will regrow.
 *
 * Still to come: stockpiled goods (logs, planks, food types), harvesting,
 * depletion and regrowth.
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

export const RESOURCE_INFO: Readonly<Record<ResourceType, ResourceInfo>> = {
  [ResourceType.None]: { name: 'None', isDeposit: false, renewable: false },
  [ResourceType.Timber]: { name: 'Timber', isDeposit: false, renewable: true },
  [ResourceType.Stone]: { name: 'Stone deposit', isDeposit: true, renewable: false },
  [ResourceType.Iron]: { name: 'Iron deposit', isDeposit: true, renewable: false },
  [ResourceType.WildFood]: { name: 'Wild food (berries & game)', isDeposit: false, renewable: true },
};
