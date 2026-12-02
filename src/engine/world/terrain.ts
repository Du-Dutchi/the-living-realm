export const Terrain = {
  DeepWater: 0,
  ShallowWater: 1,
  Sand: 2,
  Grassland: 3,
  Forest: 4,
  Hills: 5,
  Mountain: 6,
} as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

export interface TerrainInfo {
  readonly name: string;
  readonly walkable: boolean;
  /** Relative cost to cross; used by future pathfinding. */
  readonly moveCost: number;
  /** Whether the AI may plan buildings on it. */
  readonly buildable: boolean;
}

export const TERRAIN_INFO: Readonly<Record<Terrain, TerrainInfo>> = {
  [Terrain.DeepWater]: { name: 'Deep water', walkable: false, moveCost: Infinity, buildable: false },
  [Terrain.ShallowWater]: { name: 'Shallows', walkable: false, moveCost: Infinity, buildable: false },
  [Terrain.Sand]: { name: 'Sand', walkable: true, moveCost: 1.3, buildable: true },
  [Terrain.Grassland]: { name: 'Grassland', walkable: true, moveCost: 1, buildable: true },
  [Terrain.Forest]: { name: 'Forest', walkable: true, moveCost: 1.6, buildable: false },
  [Terrain.Hills]: { name: 'Hills', walkable: true, moveCost: 2, buildable: true },
  [Terrain.Mountain]: { name: 'Mountain', walkable: false, moveCost: Infinity, buildable: false },
};
