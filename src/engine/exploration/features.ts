/**
 * Geographical features and their discovery.
 *
 * At the start of a game the world is analysed once into features — fertile
 * valleys, forests, rivers, lakes, coastlines, mineral deposits, mountain
 * passes and potential settlement sites — each a set of tiles with a size, a
 * centre and a generated name. Lookup maps give each tile's feature(s).
 *
 * As tiles are explored, each feature counts how many of its tiles have been
 * seen; once enough are, it is discovered. Discoveries made by citizens close
 * to home are shared at once; discoveries made by a scout far afield stay with
 * the scout until they return home (and are lost if the scout is).
 */
import { DISCOVERY } from '../config/balance';
import { formatCalendar, tickToCalendar } from '../core/calendar';
import type { SimulationState } from '../core/types';
import { ResourceType } from '../resources';
import { TERRAIN_INFO, Terrain, isForest } from '../world/terrain';
import type { TilePoint, WorldMap } from '../world/WorldMap';
import { SuitabilityModel } from './suitability';

export type FeatureKind =
  | 'fertile_valley'
  | 'forest'
  | 'river'
  | 'lake'
  | 'coastline'
  | 'mineral'
  | 'mountain_pass'
  | 'settlement_site';

export const FEATURE_LABELS: Readonly<Record<FeatureKind, string>> = {
  fertile_valley: 'Fertile valley',
  forest: 'Forest',
  river: 'River',
  lake: 'Lake',
  coastline: 'Coastline',
  mineral: 'Mineral deposit',
  mountain_pass: 'Mountain pass',
  settlement_site: 'Potential settlement site',
};

export interface FeatureComponent {
  readonly id: number;
  readonly kind: FeatureKind;
  readonly name: string;
  readonly size: number;
  /** A member tile near the middle (where the map points). */
  readonly centre: TilePoint;
  /** Tiles that must be seen to discover it. */
  readonly threshold: number;
  /** Extra detail: the mineral ('stone' | 'iron'), or a site's score. */
  readonly detail: string;
}

/** Static feature analysis (derived from the world; not saved). */
export interface FeatureIndex {
  readonly components: readonly FeatureComponent[];
  /** Per tile: terrain feature (valley, forest, river, lake, coast) id, or −1. */
  readonly terrainMap: Int32Array;
  readonly mineralMap: Int32Array;
  readonly passMap: Int32Array;
  readonly siteMap: Int32Array;
}

export interface Discovery {
  readonly id: number;
  readonly componentId: number;
  readonly kind: FeatureKind;
  readonly name: string;
  readonly location: TilePoint;
  readonly size: number;
  readonly detail: string;
  readonly tick: number;
  /** Who found it (null: known from the founders' survey or a building's lookout). */
  readonly by: string | null;
  readonly byId: number | null;
  /** Shared with the settlement (false while a scout still carries the news). */
  shared: boolean;
  sharedTick: number | null;
}

export interface DiscoveryState {
  /** Per component: tiles seen. */
  readonly seen: Uint16Array;
  /** Per component: 0 unknown, 1 found (pending or shared). */
  readonly found: Uint8Array;
  readonly list: Discovery[];
  nextId: number;
}

export function createDiscoveryState(index: FeatureIndex): DiscoveryState {
  return { seen: new Uint16Array(index.components.length), found: new Uint8Array(index.components.length), list: [], nextId: 1 };
}

// ── Names ──────────────────────────────────────────────────────────────────

const ROOTS = ['Ash', 'Elm', 'Oak', 'Thorn', 'Hazel', 'Wolf', 'Raven', 'Hart', 'Bram', 'Wil', 'Alder', 'Fern', 'Heron', 'Brock', 'Kestrel', 'Rowan', 'Sedge', 'Moss', 'Lark', 'Otter'] as const;
const COLOURS = ['Silver', 'Grey', 'Black', 'Red', 'White', 'Green', 'Golden', 'Blue'] as const;
const ROCK = ['Crag', 'Tor', 'Scar', 'Edge', 'Knoll'] as const;
const WATER = ['River', 'Water', 'Brook', 'Run'] as const;
const SHORE = ['Shore', 'Strand', 'Sands', 'Cliffs'] as const;
const WOOD = ['wood', ' Forest', ' Holt', 'hurst'] as const;

function hash(n: number, seed: number): number {
  let h = Math.imul(n ^ seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

const QUALIFIERS = ['Upper', 'Lower', 'Little', 'Great', 'Old', 'High', 'Long', 'North', 'South', 'East', 'West', 'Far'] as const;

function nameFor(kind: FeatureKind, id: number, seed: number, detail: string): string {
  const h = hash(id + 1, seed);
  const root = ROOTS[h % ROOTS.length] as string;
  const colour = COLOURS[(h >>> 8) % COLOURS.length] as string;
  const pick = <T,>(list: readonly T[], shift: number): T => list[(h >>> shift) % list.length] as T;
  switch (kind) {
    case 'fertile_valley':
      return `${root} Vale`;
    case 'forest':
      return `${root}${pick(WOOD, 12)}`;
    case 'river':
      return (h >>> 20) % 2 === 0 ? `the ${colour} ${pick(WATER, 14)}` : `the ${root} ${pick(WATER, 14)}`;
    case 'lake':
      return `${root} Mere`;
    case 'coastline':
      return `the ${colour} ${pick(SHORE, 12)}`;
    case 'mineral':
      return detail === 'iron' ? `${root} Ironstone` : (h >>> 20) % 2 === 0 ? `${colour}stone ${pick(ROCK, 12)}` : `${root} ${pick(ROCK, 12)}`;
    case 'mountain_pass':
      return `${root} Pass`;
    case 'settlement_site':
      return `${root} Field`;
  }
}

// ── Analysis ───────────────────────────────────────────────────────────────

/** Labels 4- or 8-connected components of tiles matching `member`. */
function label(world: WorldMap, member: (i: number) => boolean, eight = false): { labels: Int32Array; sizes: number[] } {
  const { width, height } = world;
  const labels = new Int32Array(width * height).fill(-1);
  const sizes: number[] = [];
  const queue = new Int32Array(width * height);
  const dirs = eight
    ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
    : [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let start = 0; start < width * height; start++) {
    if (labels[start] !== -1 || !member(start)) continue;
    const id = sizes.length;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    labels[start] = id;
    while (head < tail) {
      const i = queue[head++] as number;
      const x = i % width;
      const y = (i - x) / width;
      for (const [dx, dy] of dirs as Array<[number, number]>) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (labels[j] !== -1 || !member(j)) continue;
        labels[j] = id;
        queue[tail++] = j;
      }
    }
    sizes.push(tail);
  }
  return { labels, sizes };
}

export function buildFeatureIndex(world: WorldMap, home: TilePoint): FeatureIndex {
  const { width, height, terrain, resource } = world;
  const size = width * height;
  const components: FeatureComponent[] = [];
  const terrainMap = new Int32Array(size).fill(-1);
  const mineralMap = new Int32Array(size).fill(-1);
  const passMap = new Int32Array(size).fill(-1);
  const siteMap = new Int32Array(size).fill(-1);
  const t = (i: number): Terrain => terrain[i] as Terrain;

  /** Turns raw labels into components (dropping small ones) and fills `map`. */
  const usedNames = new Set<string>();
  const uniqueName = (kind: FeatureKind, id: number, detail: string): string => {
    for (let k = 0; k < 12; k++) {
      const name = nameFor(kind, id + k * 1009, world.seed, detail);
      if (!usedNames.has(name)) {
        usedNames.add(name);
        return name;
      }
    }
    // Then the same names with a qualifier: Upper Hazel Vale, the Little Black Brook.
    for (const q of QUALIFIERS) {
      for (let k = 0; k < 12; k++) {
        const base = nameFor(kind, id + k * 1009, world.seed, detail);
        const name = base.startsWith('the ') ? `the ${q} ${base.slice(4)}` : `${q} ${base}`;
        if (!usedNames.has(name)) {
          usedNames.add(name);
          return name;
        }
      }
    }
    const fallback = `${nameFor(kind, id, world.seed, detail)} ${usedNames.size}`;
    usedNames.add(fallback);
    return fallback;
  };
  const add = (kind: FeatureKind, labels: Int32Array, sizes: number[], map: Int32Array, detailOf?: (i: number) => string): void => {
    const min = DISCOVERY.MIN_SIZE[kind];
    const idFor = new Int32Array(sizes.length).fill(-1);
    const sumX = new Float64Array(sizes.length);
    const sumY = new Float64Array(sizes.length);
    const first = new Int32Array(sizes.length).fill(-1);
    for (let i = 0; i < size; i++) {
      const l = labels[i] as number;
      if (l < 0 || (sizes[l] as number) < min) continue;
      sumX[l] = (sumX[l] as number) + (i % width);
      sumY[l] = (sumY[l] as number) + Math.floor(i / width);
      if (first[l] === -1) first[l] = i;
    }
    // Nearest member to the centroid.
    const best = new Int32Array(sizes.length).fill(-1);
    const bestD = new Float64Array(sizes.length).fill(Infinity);
    for (let i = 0; i < size; i++) {
      const l = labels[i] as number;
      if (l < 0 || (sizes[l] as number) < min) continue;
      const n = sizes[l] as number;
      const d = (i % width - (sumX[l] as number) / n) ** 2 + (Math.floor(i / width) - (sumY[l] as number) / n) ** 2;
      if (d < (bestD[l] as number)) {
        bestD[l] = d;
        best[l] = i;
      }
    }
    for (let l = 0; l < sizes.length; l++) {
      const n = sizes[l] as number;
      if (n < min) continue;
      const id = components.length;
      idFor[l] = id;
      const c = best[l] as number;
      const detail = detailOf ? detailOf(first[l] as number) : '';
      components.push({
        id,
        kind,
        name: uniqueName(kind, id, detail),
        size: n,
        centre: { x: c % width, y: Math.floor(c / width) },
        threshold: Math.max(1, Math.min(DISCOVERY.SEEN_TILES[kind], Math.ceil(n * DISCOVERY.SEEN_SHARE))),
        detail,
      });
    }
    for (let i = 0; i < size; i++) {
      const l = labels[i] as number;
      if (l >= 0 && idFor[l] !== -1) map[i] = idFor[l] as number;
    }
  };

  const valley = label(world, (i) => t(i) === Terrain.FertileSoil);
  add('fertile_valley', valley.labels, valley.sizes, terrainMap);
  const forest = label(world, (i) => isForest(t(i)));
  add('forest', forest.labels, forest.sizes, terrainMap);
  const river = label(world, (i) => t(i) === Terrain.River);
  add('river', river.labels, river.sizes, terrainMap);
  const lake = label(world, (i) => t(i) === Terrain.Lake);
  add('lake', lake.labels, lake.sizes, terrainMap);

  // Coastline: shallow water, split into stretches by coarse chunk.
  const chunk = DISCOVERY.COAST_CHUNK;
  const chunksX = Math.ceil(width / chunk);
  const coastLabels = new Int32Array(size).fill(-1);
  const coastSizes = new Array<number>(chunksX * Math.ceil(height / chunk)).fill(0);
  for (let i = 0; i < size; i++) {
    if (t(i) !== Terrain.ShallowWater) continue;
    const l = Math.floor(Math.floor(i / width) / chunk) * chunksX + Math.floor((i % width) / chunk);
    coastLabels[i] = l;
    coastSizes[l] = (coastSizes[l] as number) + 1;
  }
  add('coastline', coastLabels, coastSizes, terrainMap);

  const minerals = label(world, (i) => resource[i] === ResourceType.Stone || resource[i] === ResourceType.Iron, true);
  add('mineral', minerals.labels, minerals.sizes, mineralMap, (i) => (resource[i] === ResourceType.Iron ? 'iron' : 'stone'));

  // Mountain passes: walkable land squeezed between mountains on opposite sides.
  const mountain = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height && t(y * width + x) === Terrain.Mountain;
  const isPass = (i: number): boolean => {
    const info = TERRAIN_INFO[t(i)];
    if (!info.walkable || info.isWater) return false;
    const x = i % width;
    const y = Math.floor(i / width);
    const near = (dx: number, dy: number): boolean => mountain(x + dx, y + dy) || mountain(x + 2 * dx, y + 2 * dy);
    return (near(1, 0) && near(-1, 0)) || (near(0, 1) && near(0, -1));
  };
  const passes = label(world, isPass, true);
  add('mountain_pass', passes.labels, passes.sizes, passMap);

  // Potential settlement sites: the best-scoring spots, well apart, away from home.
  const model = new SuitabilityModel(world, null);
  const candidates: Array<{ i: number; score: number }> = [];
  for (let y = 8; y < height - 8; y += 4) {
    for (let x = 8; x < width - 8; x += 4) {
      const b = model.explain(x, y);
      if (b && b.score >= DISCOVERY.SITE_MIN_SCORE) candidates.push({ i: y * width + x, score: b.score });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.i - b.i);
  const chosen: Array<{ i: number; score: number }> = [];
  const far = (i: number, p: TilePoint): boolean => Math.hypot((i % width) - p.x, Math.floor(i / width) - p.y) >= DISCOVERY.SITE_SPACING;
  for (const c of candidates) {
    if (chosen.length >= DISCOVERY.SITE_COUNT) break;
    if (!far(c.i, home)) continue;
    if (chosen.some((o) => !far(c.i, { x: o.i % width, y: Math.floor(o.i / width) }))) continue;
    chosen.push(c);
  }
  const siteLabels = new Int32Array(size).fill(-1);
  const siteSizes = chosen.map(() => 1);
  chosen.forEach((c, n) => (siteLabels[c.i] = n));
  add('settlement_site', siteLabels, siteSizes, siteMap, (i) => `${chosen.find((c) => c.i === i)?.score ?? 0}`);

  return { components, terrainMap, mineralMap, passMap, siteMap };
}

// ── Discovery ──────────────────────────────────────────────────────────────

/** Who saw a tile, as the discovery logic needs to know. */
export interface Witness {
  /** Citizen id, or null for a building or the founders' survey. */
  readonly citizenId: number | null;
  readonly name: string | null;
  /** True if the news must wait until they get home (a scout far afield). */
  readonly away: boolean;
}

/**
 * Notes that tile `i` was explored; discovers any feature that has now been
 * seen enough. Returns new discoveries.
 */
export function noteExplored(state: SimulationState, index: FeatureIndex, i: number, tick: number, witness: Witness): Discovery[] {
  const d = state.discoveries;
  const found: Discovery[] = [];
  for (const map of [index.terrainMap, index.mineralMap, index.passMap, index.siteMap]) {
    const id = map[i] as number;
    if (id < 0) continue;
    d.seen[id] = (d.seen[id] as number) + 1;
    const comp = index.components[id];
    if (!comp || d.found[id] === 1 || (d.seen[id] as number) < comp.threshold) continue;
    d.found[id] = 1;
    const discovery: Discovery = {
      id: d.nextId++,
      componentId: id,
      kind: comp.kind,
      name: comp.name,
      location: comp.centre,
      size: comp.size,
      detail: comp.detail,
      tick,
      by: witness.name,
      byId: witness.citizenId,
      shared: !witness.away,
      sharedTick: witness.away ? null : tick,
    };
    d.list.push(discovery);
    found.push(discovery);
  }
  return found;
}

/** A scout came home: everything they found is now known to all. Returns what was shared. */
export function shareDiscoveries(state: SimulationState, citizenId: number, tick: number): Discovery[] {
  const shared: Discovery[] = [];
  for (const x of state.discoveries.list) {
    if (x.byId === citizenId && !x.shared) {
      x.shared = true;
      x.sharedTick = tick;
      shared.push(x);
    }
  }
  return shared;
}

/** A scout died far from home: their unshared discoveries are lost and can be found again. */
export function loseDiscoveries(state: SimulationState, index: FeatureIndex, citizenId: number): Discovery[] {
  const d = state.discoveries;
  const lost = d.list.filter((x) => x.byId === citizenId && !x.shared);
  for (const x of lost) {
    d.found[x.componentId] = 0;
    const comp = index.components[x.componentId];
    // One more sighting will rediscover it.
    if (comp) d.seen[x.componentId] = Math.max(0, comp.threshold - 1);
  }
  const keep = d.list.filter((x) => !lost.includes(x));
  d.list.length = 0;
  d.list.push(...keep);
  return lost;
}

/** One line describing a discovery, for the chronicle and the map panel. */
export function describeDiscovery(x: Discovery): string {
  switch (x.kind) {
    case 'fertile_valley':
      return `${x.size} tiles of rich soil — good farmland.`;
    case 'forest':
      return `${x.size} tiles of woodland — timber and firewood.`;
    case 'river':
      return 'Fresh water, and fertile banks.';
    case 'lake':
      return `A lake of ${x.size} tiles: fresh water.`;
    case 'coastline':
      return 'The edge of the sea.';
    case 'mineral':
      return x.detail === 'iron' ? `Iron ore (${x.size} deposits) — for a later age.` : `Stone outcrops (${x.size} deposits) for building.`;
    case 'mountain_pass':
      return 'A way through the mountains.';
    case 'settlement_site':
      return `A promising place for a new settlement (suitability ${x.detail}/100). Plan a settlement there from the Settlements panel (L).`;
  }
}

export function discoveryDate(x: Discovery): string {
  return formatCalendar(tickToCalendar(x.tick));
}

