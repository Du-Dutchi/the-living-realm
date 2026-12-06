/**
 * Civilisation chronicle: the settlement's history, in order.
 *
 * Entries come from two places:
 *   · simulation events, recorded as they happen (buildings completed, births,
 *     deaths, arrivals and departures), via `recordEvent`;
 *   · the daily ChronicleSystem, which notices things no single event marks:
 *     the turn of the seasons, population milestones, anniversaries, the start
 *     and end of shortages, swings in stability, and policy changes (coalesced
 *     into one entry per day so dragging a slider doesn't flood the log).
 *
 * Every entry has a severity used by the chronicle filters:
 *   positive (achievements, growth), info (routine), warning, critical.
 * Shortages are recorded on entering and on recovering only (with
 * hysteresis), never every day they persist.
 */
import { BUILDING_DEFS, buildingCentre, type BuildingType } from '../buildings';
import type { DeathCause } from '../citizens/types';
import { CHRONICLE, TIME } from '../config/balance';
import { formatCalendar, tickToCalendar } from '../core/calendar';
import type { SimEvents, SimSystem, SimulationState, TickContext } from '../core/types';
import { POLICY_DEFS, type PolicyId } from '../policies';
import type { TilePoint } from '../world/WorldMap';

export type ChronicleSeverity = 'positive' | 'info' | 'warning' | 'critical';

export type ChronicleCategory =
  | 'founding'
  | 'building'
  | 'birth'
  | 'death'
  | 'migration'
  | 'population'
  | 'shortage'
  | 'season'
  | 'achievement'
  | 'policy'
  | 'discovery'
  | 'expedition'
  | 'expansion'
  | 'trade'
  | 'knowledge'
  | 'hazard'
  | 'history';

export interface ChronicleEntry {
  readonly id: number;
  readonly tick: number;
  readonly category: ChronicleCategory;
  readonly severity: ChronicleSeverity;
  readonly title: string;
  readonly detail: string;
  /** Where it happened, if anywhere in particular. */
  readonly location: TilePoint | null;
}

/** Conditions the chronicle tracks so it records only their start and end. */
export type ChronicleFlag = 'famine' | 'foodLow' | 'cold' | 'thirst' | 'homeless' | 'unstable';

export interface ChronicleState {
  readonly entries: ChronicleEntry[];
  nextId: number;
  /** Conditions currently in force, per settlement id. */
  readonly flags: Record<number, Partial<Record<ChronicleFlag, boolean>>>;
  /** Each settlement's policy overrides at the start of the day (to coalesce changes). */
  readonly overrideBaseline: Record<number, string>;
  /** Population milestones already reached. */
  readonly milestones: number[];
  /** Building types completed at least once. */
  readonly firstBuilt: Partial<Record<BuildingType, boolean>>;
  /** Policy values at the start of the day (to coalesce changes). */
  policyBaseline: Record<PolicyId, number> | null;
  /** Last recorded season index (−1 before the first). */
  lastSeason: number;
}

export function createChronicleState(): ChronicleState {
  return { entries: [], nextId: 1, flags: {}, overrideBaseline: {}, milestones: [], firstBuilt: {}, policyBaseline: null, lastSeason: -1 };
}

export function chronicle(
  state: SimulationState,
  tick: number,
  entry: { category: ChronicleCategory; severity: ChronicleSeverity; title: string; detail?: string; location?: TilePoint | null },
): ChronicleEntry {
  const c = state.chronicle;
  const e: ChronicleEntry = {
    id: c.nextId++,
    tick,
    category: entry.category,
    severity: entry.severity,
    title: entry.title,
    detail: entry.detail ?? '',
    location: entry.location ?? null,
  };
  c.entries.push(e);
  if (c.entries.length > CHRONICLE.MAX_ENTRIES) c.entries.splice(0, c.entries.length - CHRONICLE.MAX_ENTRIES);
  return e;
}

const CAUSE_TEXT: Readonly<Record<DeathCause, string>> = {
  starvation: 'starved',
  dehydration: 'died of thirst',
  cold: 'froze to death',
  illness: 'died of illness',
  exhaustion: 'died of exhaustion',
  'old age': 'died peacefully of old age',
  disaster: 'was killed in a disaster',
  'red ones': 'was killed by the Red Ones',
  'red bugs': 'was killed by a Red Bug',
};

/** Records a simulation event in the chronicle (called by the Simulation for each event). */
export function recordEvent<K extends keyof SimEvents>(state: SimulationState, tick: number, event: K, payload: SimEvents[K]): void {
  switch (event) {
    case 'buildingCompleted': {
      const p = payload as SimEvents['buildingCompleted'];
      const b = state.buildings.find((x) => x.id === p.id);
      const def = BUILDING_DEFS[p.type];
      const first = !state.chronicle.firstBuilt[p.type];
      state.chronicle.firstBuilt[p.type] = true;
      chronicle(state, tick, {
        category: first ? 'achievement' : 'building',
        severity: 'positive',
        title: first ? `The first ${def.name.toLowerCase()} stands` : `A ${def.name.toLowerCase()} was completed`,
        detail: b?.reason ? `Built because: ${b.reason}.` : def.description,
        location: b ? buildingCentre(b) : null,
      });
      return;
    }
    case 'citizenBorn': {
      const p = payload as SimEvents['citizenBorn'];
      const mother = state.citizens.find((c) => c.id === p.motherId);
      chronicle(state, tick, {
        category: 'birth',
        severity: 'positive',
        title: `${p.name.split(' ')[0]} was born`,
        detail: mother ? `A child for ${mother.name}.` : '',
      });
      return;
    }
    case 'citizenDied': {
      const p = payload as SimEvents['citizenDied'];
      const natural = p.cause === 'old age';
      chronicle(state, tick, {
        category: 'death',
        severity: natural ? 'info' : 'critical',
        title: `${p.name} ${CAUSE_TEXT[p.cause]}`,
        detail: natural || p.cause === 'red ones' || p.cause === 'red bugs' ? 'Mourned by the settlement.' : `A death from ${p.cause} that better provision might have prevented.`,
      });
      return;
    }
    case 'citizenArrived': {
      const p = payload as SimEvents['citizenArrived'];
      const home = state.settlements.find((x) => x.id === state.citizens.find((c) => c.id === p.id)?.settlementId);
      const where = state.settlements.length > 1 && home ? `in ${home.name}` : 'here';
      chronicle(state, tick, { category: 'migration', severity: 'positive', title: `${p.name} settled ${where}`, detail: 'Drawn by a free home and full stores.', location: home?.center ?? null });
      return;
    }
    case 'citizenLeft': {
      const p = payload as SimEvents['citizenLeft'];
      chronicle(state, tick, { category: 'migration', severity: 'warning', title: `${p.name} left the settlement`, detail: 'Hardship drove them away.' });
      return;
    }
    default:
      return;
  }
}

/** Records the founding (once, at the start). */
export function recordFounding(state: SimulationState): void {
  const s = state.settlements[0];
  if (!s) return;
  chronicle(state, 0, {
    category: 'founding',
    severity: 'positive',
    title: `${s.name} was founded`,
    detail: `${state.citizens.length} settlers raised a communal hall ${state.startSite.criteria.freshWaterDistance} tiles from fresh water, amid ${state.startSite.criteria.fertileTiles} tiles of good soil and ${state.startSite.criteria.timberTiles} of woodland.`,
    location: s.center,
  });
  state.chronicle.policyBaseline = { ...state.policies.values };
}

const SEASON_TEXT = [
  { title: 'Spring arrives', detail: 'Mud on the paths; the fields can be worked again.' },
  { title: 'Summer arrives', detail: 'Long days and thirsty work; the crops ripen.' },
  { title: 'Autumn arrives', detail: 'The best harvest of the year. Time to fill the granary and the woodpile.' },
  { title: 'Winter arrives', detail: 'Cold, snow and fallow fields. The settlement lives on its stores and its firewood.' },
] as const;

/** Sets a tracked condition; returns 'started' / 'ended' when it changes. */
function track(state: SimulationState, settlementId: number, flag: ChronicleFlag, on: boolean, off: boolean): 'started' | 'ended' | null {
  const flags = (state.chronicle.flags[settlementId] ??= {});
  if (!flags[flag] && on) {
    flags[flag] = true;
    return 'started';
  }
  if (flags[flag] && off) {
    flags[flag] = false;
    return 'ended';
  }
  return null;
}

/** Daily: seasons, milestones, anniversaries, shortages, stability, policy changes. */
export class ChronicleSystem implements SimSystem {
  readonly id = 'chronicle.daily';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % TIME.TICKS_PER_DAY !== 0 || tick === 0) return;
    const s = state.settlements[0];
    if (!s) return;
    const established = state.settlements.filter((x) => x.status === 'established');
    const many = established.length > 1;
    const realmName = many ? 'The realm' : s.name;
    const cal = tickToCalendar(tick);
    const c = state.chronicle;
    const sum = (good: 'food' | 'firewood'): number => established.reduce((n, x) => n + x.stockpile[good], 0);

    // Seasons.
    if (cal.seasonIndex !== c.lastSeason) {
      c.lastSeason = cal.seasonIndex;
      const text = SEASON_TEXT[cal.seasonIndex] ?? SEASON_TEXT[0];
      const stores = `Stores: ${Math.floor(sum('food'))} food, ${Math.floor(sum('firewood'))} firewood${many ? ` across ${established.length} settlements` : ''}.`;
      chronicle(state, tick, { category: 'season', severity: 'info', title: `${text.title} (${formatCalendar(cal)})`, detail: `${text.detail} ${stores}` });
      if (cal.seasonIndex === 0 && cal.year > 1) {
        chronicle(state, tick, {
          category: 'achievement',
          severity: 'positive',
          title: `${cal.year - 1} ${cal.year - 1 === 1 ? 'year' : 'years'} since the founding`,
          detail: many ? `${state.citizens.length} people now live in ${established.length} settlements.` : `${state.citizens.length} people now call ${s.name} home.`,
        });
      }
    }

    // Population milestones.
    const pop = state.citizens.length;
    for (const milestone of CHRONICLE.POPULATION_MILESTONES) {
      if (pop >= milestone && !c.milestones.includes(milestone)) {
        c.milestones.push(milestone);
        chronicle(state, tick, {
          category: 'population',
          severity: 'positive',
          title: `${realmName} reaches ${milestone} people`,
          detail: many ? `Across ${established.map((x) => x.name).join(', ')}.` : (() => {
            const m = s.metrics.latest;
            return m ? `${m.children} children, ${m.adults} adults, ${m.elders} elders in ${m.households} households.` : '';
          })(),
        });
      }
    }

    // Shortages: recorded per settlement when they begin and when they end.
    for (const here of established) {
      const m = here.metrics.latest;
      if (!m) continue;
      const sid = here.id;
      const at = many ? `${here.name}: ` : '';
      const where = here.center;
      const famine = track(state, sid, 'famine', m.foodDays < 1, m.foodDays > 3);
      if (famine === 'started') {
        chronicle(state, tick, { category: 'shortage', severity: 'critical', title: `${at}Famine: the stores are empty`, location: where, detail: `Food for less than a day. People forage what they can.` });
      } else if (famine === 'ended') {
        chronicle(state, tick, { category: 'shortage', severity: 'positive', title: `${at}The famine is over`, location: where, detail: `Stores hold ${m.foodDays} days of food again.` });
      }
      const low = track(state, sid, 'foodLow', m.foodDays < CHRONICLE.FOOD_LOW_DAYS && !c.flags[sid]?.famine, m.foodDays > CHRONICLE.FOOD_LOW_DAYS * 2);
      if (low === 'started') {
        chronicle(state, tick, { category: 'shortage', severity: 'warning', title: `${at}Food is running low`, location: where, detail: `Only ${m.foodDays} days of food in store.` });
      }
      const cold = track(state, sid, 'cold', m.warmth < 0.5, m.warmth > 0.9);
      if (cold === 'started') {
        chronicle(state, tick, {
          category: 'shortage',
          severity: 'critical',
          title: `${at}Hearths are going cold`, location: where,
          detail: `Only ${Math.round(m.warmth * 100)}% of the firewood the homes need was there to burn.`,
        });
      } else if (cold === 'ended') {
        chronicle(state, tick, { category: 'shortage', severity: 'positive', title: `${at}The hearths are warm again`, location: where, detail: 'Firewood stores meet the homes’ needs.' });
      }
      const thirst = track(state, sid, 'thirst', m.waterCoverage < 0.8, m.waterCoverage >= 1);
      if (thirst === 'started') {
        chronicle(state, tick, { category: 'shortage', severity: 'warning', title: `${at}Water is short`, location: where, detail: `Wells and springs serve ${Math.round(m.waterCoverage * 100)}% of the people.` });
      } else if (thirst === 'ended') {
        chronicle(state, tick, { category: 'shortage', severity: 'positive', title: `${at}Enough water for all`, location: where, detail: 'New wells meet the settlement’s needs.' });
      }
      const unstable = track(state, sid, 'unstable', m.stability < 40, m.stability > 55);
      if (unstable === 'started') {
        chronicle(state, tick, { category: 'history', severity: 'critical', title: `${at}A time of troubles`, location: where, detail: `Stability has fallen to ${Math.round(m.stability)}. Families may leave.` });
      } else if (unstable === 'ended') {
        chronicle(state, tick, { category: 'history', severity: 'positive', title: `${at}Order restored`, location: where, detail: `Stability has recovered to ${Math.round(m.stability)}.` });
      }
    }

    // Policy changes, coalesced over the day.
    const values = state.policies.values;
    const baseline = c.policyBaseline;
    if (baseline) {
      const changes = POLICY_DEFS.filter((d) => baseline[d.id] !== values[d.id]).map(
        (d) => `${d.name} ${baseline[d.id]} → ${values[d.id]}`,
      );
      if (changes.length > 0) {
        const preset = state.policies.presetId;
        chronicle(state, tick, {
          category: 'policy',
          severity: 'info',
          title: preset ? `The council adopts the ${preset.replace('_', ' ')} programme` : 'The council changes its priorities',
          detail: changes.join(' · '),
        });
      }
    }
    c.policyBaseline = { ...values };

    // Local overrides, coalesced likewise.
    for (const here of state.settlements) {
      const now = JSON.stringify(here.policyOverrides);
      const before = c.overrideBaseline[here.id];
      if (before !== undefined && before !== now) {
        const was = JSON.parse(before) as Partial<Record<string, number>>;
        const changes = POLICY_DEFS.filter((d) => was[d.id] !== here.policyOverrides[d.id]).map((d) => {
          const v = here.policyOverrides[d.id];
          return v === undefined ? `${d.name} follows the realm again` : `${d.name} ${v}`;
        });
        chronicle(state, tick, {
          category: 'policy',
          severity: 'info',
          title: `${here.name} sets its own priorities`,
          detail: changes.join(' · '),
          location: here.center,
        });
      }
      c.overrideBaseline[here.id] = now;
    }
  }
}
