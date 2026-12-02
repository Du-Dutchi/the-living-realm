import { Terrain } from '../engine';

/** 16-bit inspired placeholder palette. Real tilesets replace this later. */
export const TILE_SIZE = 16;

export interface TileColours {
  base: string;
  detail: string;
  accent: string;
}

export const TERRAIN_COLOURS: Readonly<Record<Terrain, TileColours>> = {
  [Terrain.DeepWater]: { base: '#1f3f6e', detail: '#26497d', accent: '#3a64a0' },
  [Terrain.ShallowWater]: { base: '#3270a8', detail: '#3d7db6', accent: '#7fb6dd' },
  [Terrain.Sand]: { base: '#d9c48a', detail: '#c9b277', accent: '#e8d7a3' },
  [Terrain.Grassland]: { base: '#6a9c3f', detail: '#5d8c36', accent: '#86b552' },
  [Terrain.Forest]: { base: '#3f6e2c', detail: '#2c5220', accent: '#56883a' },
  [Terrain.Hills]: { base: '#8a8a52', detail: '#767644', accent: '#a3a36a' },
  [Terrain.Mountain]: { base: '#77736e', detail: '#5e5a56', accent: '#d8d8d8' },
};

export const COLOURS = {
  background: '#10141c',
  keepWall: 0x8b6a45,
  keepRoof: 0xa8402e,
  keepShadow: 0x3a2a1a,
  citizenBody: 0xf0d2a8,
  citizenOutline: 0x2b1d12,
  label: '#fff4d6',
} as const;
