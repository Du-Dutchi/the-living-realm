export const Terrain = {
  DeepWater: 0,
  ShallowWater: 1,
  Sand: 2,
  Grassland: 3,
  FertileSoil: 4,
  Forest: 5,
  DenseForest: 6,
  Hills: 7,
  Mountain: 8,
  River: 9,
  Lake: 10,
} as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

export const TERRAIN_COUNT = 11;
export const ALL_TERRAINS = Object.values(Terrain) as readonly Terrain[];

export interface TerrainInfo {
  readonly name: string;
  readonly walkable: boolean;
  /** Relative cost to cross (1 = open grass). Infinity = impassable. */
  readonly moveCost: number;
  /** Base building suitability 0..100 before slope/resource modifiers. */
  readonly baseSuitability: number;
  readonly isWater: boolean;
  readonly isFreshWater: boolean;
}

export const TERRAIN_INFO: Readonly<Record<Terrain, TerrainInfo>> = {
  [Terrain.DeepWater]: { name: 'Deep sea', walkable: false, moveCost: Infinity, baseSuitability: 0, isWater: true, isFreshWater: false },
  [Terrain.ShallowWater]: { name: 'Coastal shallows', walkable: false, moveCost: Infinity, baseSuitability: 0, isWater: true, isFreshWater: false },
  [Terrain.Sand]: { name: 'Sand', walkable: true, moveCost: 1.3, baseSuitability: 45, isWater: false, isFreshWater: false },
  [Terrain.Grassland]: { name: 'Grassland', walkable: true, moveCost: 1, baseSuitability: 100, isWater: false, isFreshWater: false },
  [Terrain.FertileSoil]: { name: 'Fertile soil', walkable: true, moveCost: 1, baseSuitability: 85, isWater: false, isFreshWater: false },
  [Terrain.Forest]: { name: 'Forest', walkable: true, moveCost: 1.6, baseSuitability: 0, isWater: false, isFreshWater: false },
  [Terrain.DenseForest]: { name: 'Dense forest', walkable: true, moveCost: 2.4, baseSuitability: 0, isWater: false, isFreshWater: false },
  [Terrain.Hills]: { name: 'Hills', walkable: true, moveCost: 2, baseSuitability: 40, isWater: false, isFreshWater: false },
  [Terrain.Mountain]: { name: 'Mountain', walkable: false, moveCost: Infinity, baseSuitability: 0, isWater: false, isFreshWater: false },
  // Rivers are fordable but slow until bridges exist.
  [Terrain.River]: { name: 'River', walkable: true, moveCost: 4, baseSuitability: 0, isWater: true, isFreshWater: true },
  [Terrain.Lake]: { name: 'Lake', walkable: false, moveCost: Infinity, baseSuitability: 0, isWater: true, isFreshWater: true },
};

export const isForest = (t: Terrain): boolean => t === Terrain.Forest || t === Terrain.DenseForest;
