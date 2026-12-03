/**
 * Civilisation progress: knowledge, research and the historical ages.
 *
 * Knowledge comes from scholars (study shifts at the communal hall and at
 * scriptoria) and from learning by doing (a little for every good the realm
 * makes). It goes into one technology at a time. Which one follows the
 * council's priorities: each technology belongs to a field (agriculture,
 * industry, commerce, civic life, engineering, learning) whose policy weight
 * counts for it, against its cost. The player never picks a technology
 * directly; they govern, and the scholars follow.
 *
 * Technologies and the charters chosen at each age's proclamation add up to
 * a set of modifiers (`modifiers(state)`) that the systems they affect read,
 * and to the features, buildings and road levels the realm has unlocked.
 *
 * Ages are proclaimed by the player once every requirement is met.
 */
import { BUILDING_DEFS, type BuildingType } from '../buildings';
import { chronicle } from '../chronicle';
import { dailyFoodNeed } from '../wellbeing/metrics';
import {
  AGES,
  CHARTERS,
  NO_MODIFIERS,
  RESEARCH,
  TECHNOLOGIES,
  TECH_CATEGORY_NAMES,
  type AgeDef,
  type AgeId,
  type AgeRequirement,
  type CharterDef,
  type CharterId,
  type Modifiers,
  type TechCategory,
  type TechDef,
  type TechId,
} from '../config/progress';
import { TIME } from '../config/balance';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { roadCensus } from '../infrastructure';
import { Feature, IMPLEMENTED_FEATURES, PolicyId, getPolicyDef, type Feature as FeatureT } from '../policies/registry';

export * from '../config/progress';

const DAY = TIME.TICKS_PER_DAY;

export interface ResearchProject {
  readonly techId: TechId;
  /** Knowledge put into it so far. */
  points: number;
  readonly startedTick: number;
}

export interface ProgressState {
  /** Current age (1–5). */
  age: number;
  readonly researched: TechId[];
  research: ResearchProject | null;
  /** Knowledge gathered since the founding. */
  knowledge: number;
  /** Knowledge gathered today (folded into `daily` at the day's end). */
  today: number;
  /** Smoothed knowledge per day. */
  daily: number;
  /** Charters chosen at each proclamation. */
  readonly charters: CharterId[];
  /** When each age began (index = age − 1). */
  readonly ageTicks: number[];
  /** Whether the council has already announced that the next age can be proclaimed. */
  announcedReady: boolean;
  /** Bumped whenever unlocks or modifiers change (memo key). */
  version: number;
}

const TECH_BY_ID = new Map<TechId, TechDef>(TECHNOLOGIES.map((t) => [t.id, t]));

export function techDef(id: TechId): TechDef {
  const t = TECH_BY_ID.get(id);
  if (!t) throw new Error(`Unknown technology: ${id}`);
  return t;
}

export function ageDef(n: number): AgeDef {
  return AGES[Math.max(0, Math.min(AGES.length - 1, n - 1))] as AgeDef;
}

export function ageNumber(id: AgeId): number {
  return AGES.findIndex((a) => a.id === id) + 1;
}

/**
 * A fresh realm in the first age, or (for scenarios and tests) one that
 * starts later with every implemented technology of the earlier ages known.
 */
export function createProgressState(startAge = 1): ProgressState {
  const age = Math.max(1, Math.min(AGES.length, Math.round(startAge)));
  const researched = TECHNOLOGIES.filter((t) => !t.planned && ageNumber(t.age) < age).map((t) => t.id);
  return { age, researched, research: null, knowledge: 0, today: 0, daily: 0, charters: [], ageTicks: [0], announcedReady: false, version: 1 };
}

// ── Unlocks and modifiers ────────────────────────────────────────────────

interface Derived {
  readonly version: number;
  readonly modifiers: Modifiers;
  readonly features: ReadonlySet<FeatureT>;
  readonly buildings: ReadonlySet<BuildingType>;
  readonly roadLevel: number;
}

const derivedCache = new WeakMap<ProgressState, Derived>();

/** Features every realm has from the founding. */
const BASE_FEATURES: readonly FeatureT[] = [Feature.FoodGathering, Feature.ResourceGathering, Feature.Construction, Feature.Exploration, Feature.Roads, Feature.Research];

/** Buildings some technology unlocks (all others are known from the founding). */
const TECH_BUILDINGS = new Set<BuildingType>(TECHNOLOGIES.flatMap((t) => t.buildings ?? []));

function derive(p: ProgressState): Derived {
  const cached = derivedCache.get(p);
  if (cached && cached.version === p.version) return cached;
  const mods: Record<keyof Modifiers, number> = { ...NO_MODIFIERS };
  const features = new Set<FeatureT>(BASE_FEATURES);
  const buildings = new Set<BuildingType>((Object.keys(BUILDING_DEFS) as BuildingType[]).filter((b) => !TECH_BUILDINGS.has(b)));
  let roadLevel: number = RESEARCH.BASE_ROAD_LEVEL;
  const add = (effects: Partial<Modifiers> | undefined): void => {
    if (!effects) return;
    for (const [k, v] of Object.entries(effects) as Array<[keyof Modifiers, number]>) mods[k] += v;
  };
  for (const id of p.researched) {
    const t = techDef(id);
    add(t.effects);
    for (const f of t.features ?? []) features.add(f);
    for (const b of t.buildings ?? []) buildings.add(b);
    if (t.roadLevel !== undefined) roadLevel = Math.max(roadLevel, t.roadLevel);
  }
  for (const id of p.charters) add(CHARTERS.find((c) => c.id === id)?.effects);
  for (const f of [...features]) if (!IMPLEMENTED_FEATURES.has(f)) features.delete(f);
  const d: Derived = { version: p.version, modifiers: mods, features, buildings, roadLevel };
  derivedCache.set(p, d);
  return d;
}

/** Sum of every known technology's and chosen charter's effects. */
export function modifiers(state: SimulationState): Modifiers {
  return derive(state.progress).modifiers;
}

/** Features the realm has unlocked (and the game implements): what policies may act on. */
export function unlockedFeatures(state: SimulationState): ReadonlySet<FeatureT> {
  return derive(state.progress).features;
}

export function featureUnlocked(state: SimulationState, f: FeatureT): boolean {
  return derive(state.progress).features.has(f);
}

/** Whether planners may build this type yet. */
export function buildingUnlocked(state: SimulationState, type: BuildingType): boolean {
  return derive(state.progress).buildings.has(type);
}

/** Highest road level road works may build (2 dirt road, 3 improved, 4 paved). */
export function maxRoadLevel(state: SimulationState): number {
  return derive(state.progress).roadLevel;
}

/** Most settlements the realm can govern now. */
export function maxSettlements(state: SimulationState): number {
  return ageDef(state.progress.age).maxSettlements + modifiers(state).settlements;
}

/** Name of the technology that unlocks a feature (for "unlocked by …" notes). */
export function featureSource(f: FeatureT): string | null {
  const t = TECHNOLOGIES.find((x) => x.features?.includes(f));
  return t ? `${t.name} (${AGES[ageNumber(t.age) - 1]?.name ?? t.age})` : null;
}

export function knows(state: SimulationState, id: TechId): boolean {
  return state.progress.researched.includes(id);
}

// ── Research ─────────────────────────────────────────────────────────────

/** Policy whose weight steers research in each field. */
const FIELD_POLICY: Readonly<Record<TechCategory, readonly PolicyId[]>> = {
  agriculture: [PolicyId.FoodProduction],
  industry: [PolicyId.Industry, PolicyId.ResourceGathering],
  commerce: [PolicyId.Trade, PolicyId.Taxation, PolicyId.ResourceGathering],
  civic: [PolicyId.HousingConstruction],
  engineering: [PolicyId.Infrastructure],
  learning: [PolicyId.Research],
};

/** The council's interest in a field: the first of its policies the realm has, as an AI weight. */
export function fieldWeight(state: SimulationState, field: TechCategory): number {
  const features = unlockedFeatures(state);
  for (const id of FIELD_POLICY[field]) {
    if (features.has(getPolicyDef(id).requires)) return Math.max(0.05, state.policies.effective[id]);
  }
  return 0.5;
}

export type TechState = 'researched' | 'researching' | 'available' | 'locked' | 'planned';

export function techState(state: SimulationState, t: TechDef): TechState {
  const p = state.progress;
  if (p.researched.includes(t.id)) return 'researched';
  if (t.planned) return 'planned';
  if (p.research?.techId === t.id) return 'researching';
  if (ageNumber(t.age) > p.age) return 'locked';
  if (!t.requires.every((r) => p.researched.includes(r))) return 'locked';
  return 'available';
}

/** Technologies the scholars could take up now. */
export function researchable(state: SimulationState): TechDef[] {
  return TECHNOLOGIES.filter((t) => {
    const s = techState(state, t);
    return s === 'available' || s === 'researching';
  });
}

/** How much the council's priorities favour a technology (higher first). */
export function researchScore(state: SimulationState, t: TechDef): number {
  return fieldWeight(state, t.category) / t.cost ** RESEARCH.COST_EXPONENT;
}

/** The technology the scholars take up next (by policy weight against cost), or null. */
export function chooseResearch(state: SimulationState): TechDef | null {
  let best: TechDef | null = null;
  let bestScore = -Infinity;
  for (const t of researchable(state)) {
    const score = researchScore(state, t);
    if (score > bestScore + 1e-9) {
      best = t;
      bestScore = score;
    }
  }
  return best;
}

function startResearch(state: SimulationState, tick: number): void {
  const p = state.progress;
  if (p.research) return;
  const next = chooseResearch(state);
  if (next) p.research = { techId: next.id, points: 0, startedTick: tick };
}

/** Knowledge from scholars or experience: counted, and put into the current research. */
export function gainKnowledge(state: SimulationState, amount: number, tick: number): void {
  if (amount <= 0) return;
  const p = state.progress;
  p.knowledge += amount;
  p.today += amount;
  startResearch(state, tick);
  let left = amount;
  while (left > 0 && p.research) {
    const t = techDef(p.research.techId);
    const need = t.cost - p.research.points;
    if (left < need) {
      p.research.points += left;
      return;
    }
    left -= need;
    completeResearch(state, t, tick);
    startResearch(state, tick);
  }
}

/** Knowledge from a scholar's shift, with the realm's learning modifier. */
export function studyYield(state: SimulationState, base: number): number {
  return base * Math.max(0.1, 1 + modifiers(state).knowledge);
}

function completeResearch(state: SimulationState, t: TechDef, tick: number): void {
  const p = state.progress;
  p.research = null;
  if (!p.researched.includes(t.id)) p.researched.push(t.id);
  p.version++;
  const capital = state.settlements[0];
  chronicle(state, tick, {
    category: 'knowledge',
    severity: 'positive',
    title: `The scholars master ${t.name.toLowerCase()}`,
    detail: t.benefit,
    location: capital?.center ?? null,
  });
}

// ── Ages ─────────────────────────────────────────────────────────────────

export interface RequirementStatus {
  readonly label: string;
  readonly kind: AgeRequirement['kind'];
  readonly current: number;
  readonly target: number;
  readonly met: boolean;
  /** "34 / 60". */
  readonly progress: string;
}

/** Measures of the whole realm the age requirements read. */
export function realmMeasures(state: SimulationState): {
  population: number;
  foodDays: number;
  output: number;
  stability: number;
  settlements: number;
} {
  let food = 0;
  let need = 0;
  let output = 0;
  let weighted = 0;
  let people = 0;
  let settlements = 0;
  for (const s of state.settlements) {
    if (s.status !== 'established') continue;
    settlements++;
    food += s.stockpile.food;
    need += dailyFoodNeed(state, s.id);
    const y = s.ledger.yesterday?.produced;
    if (y) output += y.food + y.wood + y.stone + y.firewood + y.tools * 3;
    const latest = s.metrics.latest;
    if (latest) {
      weighted += latest.stability * latest.population;
      people += latest.population;
    }
  }
  return {
    population: state.citizens.length,
    foodDays: need > 0 ? food / need : 0,
    output,
    stability: people > 0 ? weighted / people : 0,
    settlements,
  };
}

const fmt = (v: number): string => (v >= 100 ? Math.round(v).toLocaleString('en-GB') : `${Math.round(v * 10) / 10}`);

/** The road census scans the whole map: keep it until the map changes (paths bump `mapRevision`). */
const censusCache = new WeakMap<object, { readonly revision: number; readonly census: ReturnType<typeof roadCensus> }>();
function cachedCensus(state: SimulationState): ReturnType<typeof roadCensus> {
  const hit = censusCache.get(state.roads);
  if (hit && hit.revision === state.mapRevision) return hit.census;
  const census = roadCensus(state.roads);
  censusCache.set(state.roads, { revision: state.mapRevision, census });
  return census;
}

export function requirementStatus(state: SimulationState, age: AgeDef): RequirementStatus[] {
  const m = realmMeasures(state);
  const p = state.progress;
  const current = ageDef(p.age);
  const census = age.requirements.some((r) => r.kind === 'infrastructure') ? cachedCensus(state) : null;
  return age.requirements.map((r) => {
    let value: number;
    switch (r.kind) {
      case 'population':
        value = m.population;
        break;
      case 'food_days':
        value = m.foodDays;
        break;
      case 'output':
        value = m.output;
        break;
      case 'stability':
        value = m.stability;
        break;
      case 'knowledge':
        value = p.knowledge;
        break;
      case 'technologies':
        value = p.researched.filter((id) => techDef(id).age === (AGES[age.number - 2] ?? current).id).length;
        break;
      case 'infrastructure':
        value = (census?.levels ?? []).slice(r.level ?? 1).reduce((a, b) => a + b, 0);
        break;
      case 'settlements':
        value = m.settlements;
        break;
    }
    return { label: r.label, kind: r.kind, current: Math.round(value * 10) / 10, target: r.target, met: value >= r.target, progress: `${fmt(value)} / ${fmt(r.target)}` };
  });
}

/** The next age, if every requirement is met. */
export function readyForNextAge(state: SimulationState): AgeDef | null {
  const next = AGES[state.progress.age];
  if (!next) return null;
  return requirementStatus(state, next).every((r) => r.met) ? next : null;
}

export type ProclaimResult = { readonly ok: true; readonly age: AgeDef } | { readonly ok: false; readonly reason: string };

/** The player proclaims the next age, choosing one of its charters. */
export function proclaimAge(state: SimulationState, charterId: CharterId, tick: number): ProclaimResult {
  const p = state.progress;
  const next = AGES[p.age];
  if (!next) return { ok: false, reason: 'The realm is in its final age.' };
  const unmet = requirementStatus(state, next).filter((r) => !r.met);
  if (unmet.length > 0) return { ok: false, reason: `Not yet: ${unmet.map((r) => r.label.toLowerCase()).join(', ')}.` };
  if (!next.charters.includes(charterId)) return { ok: false, reason: `Choose one of the ${next.name}'s charters.` };
  const charter = CHARTERS.find((c) => c.id === charterId) as CharterDef;
  p.age = next.number;
  p.charters.push(charterId);
  p.ageTicks[next.number - 1] = tick;
  p.announcedReady = false;
  p.version++;
  const capital = state.settlements[0];
  chronicle(state, tick, {
    category: 'history',
    severity: 'positive',
    title: `The ${next.name} is proclaimed`,
    detail: `${next.focus}. The realm adopts the charter of ${charter.name.toLowerCase()}: ${charter.gains}; ${charter.costs}.`,
    location: capital?.center ?? null,
  });
  return { ok: true, age: next };
}

/**
 * Daily: learning by doing, the smoothed knowledge rate, choosing research
 * when idle, and telling the council when the next age can be proclaimed.
 */
export class ProgressSystem implements SimSystem {
  readonly id = 'progress.research';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % DAY !== 90) return;
    const p = state.progress;
    // Learning by doing: a little from everything the realm made yesterday.
    let made = 0;
    for (const s of state.settlements) {
      const y = s.ledger.yesterday?.produced;
      if (y) made += y.food + y.wood + y.stone + y.firewood + y.tools * 3;
    }
    gainKnowledge(state, studyYield(state, made * RESEARCH.LEARNING_BY_DOING), tick);
    p.daily = Math.round((p.daily + (p.today - p.daily) / RESEARCH.EMA_DAYS) * 100) / 100;
    p.today = 0;
    startResearch(state, tick);
    const next = readyForNextAge(state);
    if (next && !p.announcedReady) {
      p.announcedReady = true;
      chronicle(state, tick, {
        category: 'history',
        severity: 'positive',
        title: `The realm is ready for the ${next.name}`,
        detail: `Every requirement is met. Proclaim it from the Technology panel and choose its charter.`,
        location: state.settlements[0]?.center ?? null,
      });
    } else if (!next) p.announcedReady = false;
  }
}

// ── Reports ──────────────────────────────────────────────────────────────

export interface TechView {
  readonly id: TechId;
  readonly name: string;
  readonly age: AgeId;
  readonly ageNumber: number;
  readonly ageName: string;
  readonly category: TechCategory;
  readonly categoryName: string;
  readonly cost: number;
  readonly points: number;
  readonly state: TechState;
  readonly requires: ReadonlyArray<{ readonly id: TechId; readonly name: string; readonly known: boolean }>;
  readonly benefit: string;
  readonly planned: string | null;
  /** Why it can't be researched yet. */
  readonly lockedBecause: string | null;
  /** Rank among what the scholars could research (1 = their next choice). */
  readonly priority: number | null;
}

export interface AgeView {
  readonly number: number;
  readonly numeral: string;
  readonly id: AgeId;
  readonly name: string;
  readonly focus: string;
  readonly description: string;
  readonly status: 'past' | 'current' | 'next' | 'future';
  readonly requirements: readonly RequirementStatus[];
  readonly unlocks: ReadonlyArray<{ readonly name: string; readonly tech: string | null; readonly known: boolean; readonly planned: string | null }>;
  readonly charters: ReadonlyArray<{ readonly id: CharterId; readonly name: string; readonly description: string; readonly gains: string; readonly costs: string; readonly chosen: boolean }>;
  readonly maxSettlements: number;
}

export interface ProgressReport {
  readonly age: AgeView;
  readonly next: AgeView | null;
  readonly ready: boolean;
  readonly ages: readonly AgeView[];
  readonly knowledge: number;
  readonly knowledgePerDay: number;
  readonly research: { readonly tech: TechView; readonly points: number; readonly cost: number; readonly etaDays: number | null } | null;
  readonly techs: readonly TechView[];
  readonly fields: ReadonlyArray<{ readonly id: TechCategory; readonly name: string; readonly weight: number }>;
  readonly modifiers: Modifiers;
  readonly charters: ReadonlyArray<{ readonly name: string; readonly age: string; readonly gains: string; readonly costs: string }>;
  readonly settlements: { readonly count: number; readonly max: number };
  readonly maxRoadLevel: number;
}

export function buildProgressReport(state: SimulationState): ProgressReport {
  const p = state.progress;
  const ranked = researchable(state)
    .filter((t) => techState(state, t) === 'available')
    .sort((a, b) => researchScore(state, b) - researchScore(state, a));
  const techs: TechView[] = TECHNOLOGIES.map((t) => {
    const st = techState(state, t);
    const missing = t.requires.filter((r) => !p.researched.includes(r));
    const lockedBecause =
      st !== 'locked'
        ? null
        : ageNumber(t.age) > p.age
          ? `Needs the ${AGES[ageNumber(t.age) - 1]?.name}`
          : `Needs ${missing.map((r) => techDef(r).name).join(' and ')}`;
    const rank = ranked.findIndex((x) => x.id === t.id);
    return {
      id: t.id,
      name: t.name,
      age: t.age,
      ageNumber: ageNumber(t.age),
      ageName: AGES[ageNumber(t.age) - 1]?.name ?? t.age,
      category: t.category,
      categoryName: TECH_CATEGORY_NAMES[t.category],
      cost: t.cost,
      points: p.research?.techId === t.id ? Math.floor(p.research.points) : st === 'researched' ? t.cost : 0,
      state: st,
      requires: t.requires.map((r) => ({ id: r, name: techDef(r).name, known: p.researched.includes(r) })),
      benefit: t.benefit,
      planned: t.planned ?? null,
      lockedBecause,
      priority: rank >= 0 ? rank + 1 : null,
    };
  });
  const ages = AGES.map((a): AgeView => {
    const status = a.number < p.age ? 'past' : a.number === p.age ? 'current' : a.number === p.age + 1 ? 'next' : 'future';
    return {
      number: a.number,
      numeral: a.numeral,
      id: a.id,
      name: a.name,
      focus: a.focus,
      description: a.description,
      status,
      requirements: status === 'next' || status === 'future' ? requirementStatus(state, a) : [],
      unlocks: a.unlocks.map((u) => ({
        name: u.name,
        tech: u.tech ? techDef(u.tech).name : null,
        known: u.tech ? p.researched.includes(u.tech) : a.number <= p.age,
        planned: u.planned ?? null,
      })),
      charters: a.charters.map((id) => {
        const c = CHARTERS.find((x) => x.id === id) as CharterDef;
        return { id, name: c.name, description: c.description, gains: c.gains, costs: c.costs, chosen: p.charters.includes(id) };
      }),
      maxSettlements: a.maxSettlements,
    };
  });
  const current = ages[p.age - 1] as AgeView;
  const next = ages[p.age] ?? null;
  const researchTech = p.research ? techs.find((t) => t.id === p.research?.techId) : undefined;
  const rate = p.daily;
  return {
    age: current,
    next,
    ready: next !== null && next.requirements.every((r) => r.met),
    ages,
    knowledge: Math.floor(p.knowledge),
    knowledgePerDay: Math.round(rate * 10) / 10,
    research:
      researchTech && p.research
        ? {
            tech: researchTech,
            points: Math.floor(p.research.points),
            cost: researchTech.cost,
            etaDays: rate > 0.05 ? Math.ceil((researchTech.cost - p.research.points) / rate) : null,
          }
        : null,
    techs,
    fields: (Object.keys(TECH_CATEGORY_NAMES) as TechCategory[]).map((id) => ({ id, name: TECH_CATEGORY_NAMES[id], weight: Math.round(fieldWeight(state, id) * 100) / 100 })),
    modifiers: modifiers(state),
    charters: p.charters.map((id) => {
      const c = CHARTERS.find((x) => x.id === id) as CharterDef;
      return { name: c.name, age: AGES[ageNumber(c.age) - 1]?.name ?? c.age, gains: c.gains, costs: c.costs };
    }),
    settlements: { count: state.settlements.length, max: maxSettlements(state) },
    maxRoadLevel: maxRoadLevel(state),
  };
}
