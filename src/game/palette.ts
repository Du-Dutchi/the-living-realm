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
