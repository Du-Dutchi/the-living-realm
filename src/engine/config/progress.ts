/**
 * Historical ages and technologies (data). Only the Age of Founding is
 * playable today; later ages and every technology are shown with their unlock
 * requirements so the player can see what lies ahead. Requirements that
 * depend on systems not yet in the game say so plainly.
 */
import type { BuildingType } from './buildings';

export interface AgeRequirement {
  readonly label: string;
  /** What is measured (evaluated by the engine), or 'system' for a feature not yet built. */
  readonly kind: 'population' | 'years' | 'building' | 'stability' | 'system';
  readonly target?: number;
  readonly building?: BuildingType;
}

export interface AgeDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly requirements: readonly AgeRequirement[];
}

export const AGES: readonly AgeDef[] = [
  {
    id: 'founding',
    name: 'Age of Founding',
    description: 'A handful of families carve a settlement from the wild: shelter, food, firewood and the first stores.',
    requirements: [],
  },
  {
    id: 'village',
    name: 'Age of Villages',
    description: 'Markets, mills and the first coin; settlements trade with one another and a reeve keeps the accounts.',
    requirements: [
      { label: 'Population of 60', kind: 'population', target: 60 },
      { label: 'Four years since the founding', kind: 'years', target: 4 },
      { label: 'A granary', kind: 'building', building: 'granary' },
      { label: 'A warehouse', kind: 'building', building: 'warehouse' },
      { label: 'A workshop', kind: 'building', building: 'workshop' },
      { label: 'Stability of 65', kind: 'stability', target: 65 },
      { label: 'Age advancement (arrives with the Technology system)', kind: 'system' },
    ],
  },
  {
    id: 'feudal',
    name: 'Feudal Age',
    description: 'Lords, manors and stone keeps; the realm organises around land, service and defence.',
    requirements: [
      { label: 'Age of Villages', kind: 'system' },
      { label: 'Population of 150', kind: 'population', target: 150 },
      { label: 'Defence and militia (not yet in the game)', kind: 'system' },
    ],
  },
];

export interface TechnologyDef {
  readonly id: string;
  readonly name: string;
  readonly age: string;
  readonly effect: string;
  readonly requires: string;
}

export const TECHNOLOGIES: readonly TechnologyDef[] = [
  { id: 'crop_rotation', name: 'Crop rotation', age: 'village', effect: 'Farms yield more and exhaust the soil less.', requires: 'Age of Villages · 4 farms' },
  { id: 'masonry', name: 'Masonry', age: 'village', effect: 'Stone houses: warmer, longer-lasting, more beds.', requires: 'Age of Villages · a quarry' },
  { id: 'smoking_salting', name: 'Smoking & salting', age: 'village', effect: 'Preserved food spoils far more slowly.', requires: 'Age of Villages · a granary' },
  { id: 'water_mill', name: 'Water mill', age: 'village', effect: 'Grain is milled into flour; bakers feed more mouths.', requires: 'Age of Villages · a farm beside a river' },
  { id: 'coinage', name: 'Coinage', age: 'village', effect: 'Gold, markets and trade between settlements (unlocks Commerce).', requires: 'Age of Villages · Trade system' },
  { id: 'iron_working', name: 'Iron working', age: 'feudal', effect: 'Iron tools and ploughs; mining the iron deposits.', requires: 'Feudal Age · a workshop near iron' },
  { id: 'heavy_plough', name: 'Heavy plough', age: 'feudal', effect: 'Clay soils can be farmed; farm output rises sharply.', requires: 'Feudal Age · Iron working' },
];
