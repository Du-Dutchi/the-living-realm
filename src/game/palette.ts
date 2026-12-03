import { ResourceType, Terrain } from '../engine';

/** 16-bit inspired placeholder palette. Real tilesets replace this later. */
export const TILE_SIZE = 16;

export interface TileColours {
  base: string;
  detail: string;
  accent: string;
}

export const TERRAIN_COLOURS: Readonly<Record<Terrain, TileColours>> = {
  [Terrain.DeepWater]: { base: '#1d3a66', detail: '#234475', accent: '#3a64a0' },
  [Terrain.ShallowWater]: { base: '#2f6ca4', detail: '#3878b0', accent: '#7fb6dd' },
  [Terrain.Sand]: { base: '#d9c48a', detail: '#c9b277', accent: '#e8d7a3' },
  [Terrain.Grassland]: { base: '#6a9c3f', detail: '#5d8c36', accent: '#86b552' },
  [Terrain.FertileSoil]: { base: '#5e8a34', detail: '#6b4f2c', accent: '#7fae45' },
  [Terrain.Forest]: { base: '#4a7a32', detail: '#2f5a22', accent: '#5f9440' },
  [Terrain.DenseForest]: { base: '#2c5220', detail: '#1d3b16', accent: '#3f6e2c' },
  [Terrain.Hills]: { base: '#8f8d56', detail: '#777546', accent: '#aaa86c' },
  [Terrain.Mountain]: { base: '#77736e', detail: '#5b5752', accent: '#e4e4e4' },
  [Terrain.River]: { base: '#3d86c6', detail: '#4a94d2', accent: '#a6d4f2' },
  [Terrain.Lake]: { base: '#356fae', detail: '#3c7bbb', accent: '#8cc1e6' },
};

/** Minimap colours for resource deposits (timber is shown by the forest itself). */
export const RESOURCE_MINIMAP_COLOURS: Partial<Record<ResourceType, string>> = {
  [ResourceType.Stone]: '#c8c4bc',
  [ResourceType.Iron]: '#b8643a',
  [ResourceType.WildFood]: '#c0394a',
};

export const COLOURS = {
  background: '#10141c',
  citizenBody: 0xf0d2a8,
  citizenOutline: 0x2b1d12,
  label: '#fff4d6',
  minimapView: '#fff4d6',
  minimapSettlement: '#ffd34a',
} as const;

/**
 * Seasonal terrain colours (spring, summer, autumn, winter). Summer is the
 * base palette; the others replace only what changes: fresh greens in
 * spring, gold and russet in autumn, snow in winter. Water darkens in winter.
 */
export const SEASONAL_TERRAIN: ReadonlyArray<Partial<Record<Terrain, TileColours>>> = [
  {
    [Terrain.Grassland]: { base: '#72a844', detail: '#62963a', accent: '#96c45a' },
    [Terrain.FertileSoil]: { base: '#64923a', detail: '#6b4f2c', accent: '#86b84c' },
    [Terrain.Forest]: { base: '#4e8034', detail: '#2f5a22', accent: '#6aa648' },
    [Terrain.DenseForest]: { base: '#2f5822', detail: '#1d3b16', accent: '#4a7c32' },
    [Terrain.Hills]: { base: '#8f9a56', detail: '#777546', accent: '#aab46c' },
  },
  {},
  {
    [Terrain.Grassland]: { base: '#8c9a48', detail: '#7a8a3e', accent: '#b0a854' },
    [Terrain.FertileSoil]: { base: '#8a8a42', detail: '#6b4f2c', accent: '#b09a4a' },
    [Terrain.Forest]: { base: '#6a7a34', detail: '#8a4a1c', accent: '#d8822e' },
    [Terrain.DenseForest]: { base: '#4a5a26', detail: '#7a3a18', accent: '#c0602a' },
    [Terrain.Hills]: { base: '#9a8e52', detail: '#7e7444', accent: '#b8a868' },
  },
  {
    [Terrain.Grassland]: { base: '#e6ecf0', detail: '#c8d4da', accent: '#9aa890' },
    [Terrain.FertileSoil]: { base: '#dde4e8', detail: '#8a7a62', accent: '#ffffff' },
    [Terrain.Forest]: { base: '#d8e0e6', detail: '#24442a', accent: '#2f5a34' },
    [Terrain.DenseForest]: { base: '#c8d2da', detail: '#1a3420', accent: '#24482c' },
    [Terrain.Hills]: { base: '#d0d6da', detail: '#aab2b8', accent: '#f2f6f8' },
    [Terrain.Sand]: { base: '#d8d4c4', detail: '#c4beac', accent: '#f0eee4' },
    [Terrain.DeepWater]: { base: '#1a3458', detail: '#20406a', accent: '#5a84b0' },
    [Terrain.ShallowWater]: { base: '#2a6094', detail: '#346ca0', accent: '#d0e4f2' },
    [Terrain.Lake]: { base: '#30649c', detail: '#386fa8', accent: '#e0ecf6' },
    [Terrain.River]: { base: '#3678b4', detail: '#4286c2', accent: '#c8e0f2' },
    [Terrain.Mountain]: { base: '#8a8682', detail: '#6e6a66', accent: '#ffffff' },
  },
];

/** Terrain colours for a season (0 spring … 3 winter). */
export function terrainColours(terrain: Terrain, season: number): TileColours {
  return SEASONAL_TERRAIN[((season % 4) + 4) % 4]?.[terrain] ?? TERRAIN_COLOURS[terrain];
}

/** Autumn leaves vary from tree to tree. */
export const AUTUMN_LEAVES = ['#d8822e', '#c0502a', '#e0b040', '#b8662a'] as const;
