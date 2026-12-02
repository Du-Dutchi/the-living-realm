/**
 * Buildings module.
 *
 * Building definitions, placed building records and the tile occupancy grid.
 * Buildings are never placed by the player: today only the communal hall is
 * placed automatically at the founding site. Later phases add the autonomous
 * planner (site scoring by geography and need), construction sites, progress
 * and maintenance.
 */
import type { TilePoint } from '../world/WorldMap';

export const BuildingType = {
  CommunalHall: 'communal_hall',
} as const;
export type BuildingType = (typeof BuildingType)[keyof typeof BuildingType];

export interface BuildingDef {
  readonly type: BuildingType;
  readonly name: string;
  /** Footprint in tiles. Odd sizes centre cleanly on a tile. */
  readonly width: number;
  readonly height: number;
  readonly description: string;
  /** Goods can be deposited here. */
  readonly storage: boolean;
  /** Citizens can rest here. */
  readonly shelter: boolean;
}

export const BUILDING_DEFS: Readonly<Record<BuildingType, BuildingDef>> = {
  [BuildingType.CommunalHall]: {
    type: BuildingType.CommunalHall,
    name: 'Communal Hall',
    width: 3,
    height: 3,
    description: 'The heart of a young settlement: shared shelter, meeting place and first store.',
    storage: true,
    shelter: true,
  },
};

export interface Building {
  readonly id: number;
  readonly type: BuildingType;
  readonly settlementId: number;
  /** Top-left tile of the footprint. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly constructed: boolean;
  /** Walkable tile citizens stand on to use the building (its door). */
  access: TilePoint | null;
}

/** Tile under the centre of a building's footprint. */
export function buildingCentre(b: Building): TilePoint {
  return { x: b.x + Math.floor(b.width / 2), y: b.y + Math.floor(b.height / 2) };
}

/**
 * Creates a building centred on `centre` and stamps its id into the occupancy
 * grid. Throws if the footprint is out of bounds or already occupied.
 */
export function placeBuilding(
  occupancy: Int32Array,
  mapWidth: number,
  mapHeight: number,
  params: { id: number; type: BuildingType; settlementId: number; centre: TilePoint; constructed: boolean },
): Building {
  const def = BUILDING_DEFS[params.type];
  const x = params.centre.x - Math.floor(def.width / 2);
  const y = params.centre.y - Math.floor(def.height / 2);
  for (let ty = y; ty < y + def.height; ty++) {
    for (let tx = x; tx < x + def.width; tx++) {
      if (tx < 0 || ty < 0 || tx >= mapWidth || ty >= mapHeight) throw new Error(`${def.name} footprint out of bounds`);
      if (occupancy[ty * mapWidth + tx] !== 0) throw new Error(`${def.name} footprint overlaps another building`);
    }
  }
  for (let ty = y; ty < y + def.height; ty++) {
    for (let tx = x; tx < x + def.width; tx++) occupancy[ty * mapWidth + tx] = params.id;
  }
  return {
    id: params.id,
    type: params.type,
    settlementId: params.settlementId,
    x,
    y,
    width: def.width,
    height: def.height,
    constructed: params.constructed,
    access: null,
  };
}

/**
 * Picks the building's door: the walkable, unoccupied tile just below the
 * centre of its south wall if possible, else the first such tile around the
 * footprint (south, east, west, north). Null if it is completely enclosed.
 */
export function findAccessTile(
  b: Building,
  isWalkable: (x: number, y: number) => boolean,
  occupancy: Int32Array,
  mapWidth: number,
): TilePoint | null {
  const cx = b.x + Math.floor(b.width / 2);
  const cy = b.y + Math.floor(b.height / 2);
  const candidates: TilePoint[] = [{ x: cx, y: b.y + b.height }];
  for (let x = b.x - 1; x <= b.x + b.width; x++) candidates.push({ x, y: b.y + b.height });
  for (let y = b.y; y < b.y + b.height; y++) candidates.push({ x: b.x + b.width, y }, { x: b.x - 1, y });
  for (let x = b.x - 1; x <= b.x + b.width; x++) candidates.push({ x, y: b.y - 1 });
  // Prefer tiles nearest the centre line.
  candidates.sort((p, q) => Math.abs(p.x - cx) + Math.abs(p.y - cy) * 0.01 - (Math.abs(q.x - cx) + Math.abs(q.y - cy) * 0.01));
  for (const c of candidates) {
    if (isWalkable(c.x, c.y) && occupancy[c.y * mapWidth + c.x] === 0) return c;
  }
  return null;
}
