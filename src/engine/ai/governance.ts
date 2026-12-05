/**
 * Governance report: what the policy panel shows.
 *
 * - Current workforce: what each citizen is doing right now, by policy area.
 * - Projected workforce: what each citizen's utility AI would pick if the
 *   slider targets were already fully in effect (uses the real scoring, so
 *   the projection can't drift from actual behaviour).
 * - Settlement statistics and consequence warnings.
 */
import { featureSource, unlockedFeatures } from '../progress';
import type { Citizen } from '../citizens/types';
import { NEEDS, POLICY, TIME } from '../config/balance';
import { housingStatus, settlementCapacity, waterCapacity } from '../economy';
import type { SimulationState, TickContext } from '../core/types';
import {
  LABOUR_POLICY,
  POLICY_IDS,
  PolicyId,
  describePolicyEntries,
  policyShares,
  targetMultipliers,
  type PolicyEntryView,
  type PresetId,
  policyOf,
} from '../policies';
import { emptyStockpile, type Stockpile } from '../resources';
import { evaluateOptions, type CandidateOption } from './index';

/** Where a citizen's time goes: a policy area, their own needs, or nothing. */
export type WorkforceBucket = PolicyId | 'personal_needs' | 'idle';

export const WORKFORCE_BUCKET_LABELS: Readonly<Record<WorkforceBucket, string>> = {
  food_production: 'Food production',
  resource_gathering: 'Resource gathering',
  housing_construction: 'Housing & construction',
  trade: 'Trade',
  industry: 'Industrial development',
  taxation: 'Taxation',
  defence: 'Defence',
  infrastructure: 'Infrastructure',
  exploration: 'Exploration',
  research: 'Research',
  personal_needs: 'Eating & resting',
  idle: 'Idle',
};

export type Workforce = Record<WorkforceBucket, number>;

export interface PolicyWarning {
  readonly severity: 'info' | 'warning' | 'danger';
  readonly message: string;
}

export interface SettlementStats {
  readonly population: number;
  readonly stockpile: Readonly<Stockpile>;
  /** Days the stored food would feed everyone at the current population. */
  readonly foodDays: number;
  readonly yesterday: { readonly produced: Readonly<Stockpile>; readonly consumed: Readonly<Stockpile> } | null;
  readonly averageHunger: number;
  readonly averageEnergy: number;
  readonly averageHappiness: number;
  readonly explored: number;
  /** Citizens living in houses / in the communal hall. */
  readonly housed: number;
  readonly unhoused: number;
  /** People the water supply supports. */
  readonly water: number;
  readonly storageCapacity: Readonly<Stockpile>;
}

export interface GovernanceReport {
  /** Settlement the report describes. */
  readonly settlementId: number;
  readonly settlementName: string;
  /** Local overrides of realm policies at this settlement. */
  readonly overrides: Partial<Record<PolicyId, number>>;
  /** The realm's own slider values (what an inherited policy follows). */
  readonly realmValues: Record<PolicyId, number>;
  readonly realmPresetId: PresetId | null;
  readonly policies: readonly PolicyEntryView[];
  readonly presetId: PresetId | null;
  /** 0..1: how far effective weights have caught up with the sliders. */
  readonly adoption: number;
  readonly workforce: { readonly current: Workforce; readonly projected: Workforce };
  readonly stats: SettlementStats;
  readonly warnings: readonly PolicyWarning[];
}

function emptyWorkforce(): Workforce {
  const w = { personal_needs: 0, idle: 0 } as Workforce;
  for (const id of POLICY_IDS) w[id] = 0;
  return w;
}

/** Bucket for what a citizen is doing now. */
export function currentBucket(c: Citizen): WorkforceBucket {
  const a = c.action;
  if (a.phase === 'done') return 'idle';
  switch (a.kind) {
    case 'work':
    case 'haul':
    case 'build':
    case 'operate':
    case 'roadwork':
    case 'hunt':
    case 'collect':
      return a.category ? LABOUR_POLICY[a.category] : 'idle';
    case 'salvage':
      return LABOUR_POLICY.wood;
    case 'explore':
      return LABOUR_POLICY.exploration;
    case 'trade':
      return LABOUR_POLICY.trade;
    case 'journey':
    case 'eat':
    case 'forage_eat':
    case 'drink':
    case 'rest':
      return 'personal_needs';
    case 'idle':
      return 'idle';
  }
}

function optionBucket(o: CandidateOption): WorkforceBucket {
  switch (o.plan.kind) {
    case 'work':
    case 'haul':
    case 'build':
    case 'operate':
    case 'roadwork':
    case 'hunt':
    case 'collect':
      return o.plan.category ? LABOUR_POLICY[o.plan.category] : 'idle';
    case 'salvage':
      return LABOUR_POLICY.wood;
    case 'explore':
      return LABOUR_POLICY.exploration;
    case 'trade':
      return LABOUR_POLICY.trade;
    case 'journey':
    case 'eat':
    case 'forage_eat':
    case 'drink':
    case 'rest':
      return 'personal_needs';
    case 'idle':
      return 'idle';
  }
}

/**
 * Projected distribution once the slider targets are fully in effect: each
 * citizen's best option under the target weights. Survival needs that are
 * critical today stay in "personal needs"; mild needs are compared normally.
 */
export function projectWorkforce(ctx: TickContext, settlementId: number = ctx.state.settlements[0]?.id ?? -1): Workforce {
  const targets = targetMultipliers(policyOf(ctx.state, settlementId).values, unlockedFeatures(ctx.state));
  const weightOf = (category: keyof typeof LABOUR_POLICY): number => targets[LABOUR_POLICY[category]];
  const projected = emptyWorkforce();
  for (const c of ctx.state.citizens) {
    if (c.settlementId !== settlementId) continue;
    const best = evaluateOptions(c, ctx, { weightOf })[0];
    projected[best ? optionBucket(best) : 'idle']++;
  }
  return projected;
}

export function currentWorkforce(state: SimulationState, settlementId: number = state.settlements[0]?.id ?? -1): Workforce {
  const current = emptyWorkforce();
  for (const c of state.citizens) if (c.settlementId === settlementId) current[currentBucket(c)]++;
  return current;
}

/** Food one citizen eats per day at the current hunger rate. */
export const FOOD_PER_CITIZEN_PER_DAY = (NEEDS.HUNGER_PER_TICK * TIME.TICKS_PER_DAY) / NEEDS.FOOD_SATIATION;

export function settlementStats(
  state: SimulationState,
  explored: number,
  analysis?: TickContext['services']['analysis'],
  settlementId: number = state.settlements[0]?.id ?? -1,
): SettlementStats {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const people = state.citizens.filter((c) => c.settlementId === settlementId);
  const pop = people.length;
  const avg = (f: (c: Citizen) => number): number => (pop === 0 ? 0 : people.reduce((n, c) => n + f(c), 0) / pop);
  const food = settlement?.stockpile.food ?? 0;
  return {
    population: pop,
    stockpile: settlement ? { ...settlement.stockpile } : emptyStockpile(),
    foodDays: pop === 0 ? Infinity : food / (pop * FOOD_PER_CITIZEN_PER_DAY),
    yesterday: settlement?.ledger.yesterday
      ? { produced: { ...settlement.ledger.yesterday.produced }, consumed: { ...settlement.ledger.yesterday.consumed } }
      : null,
    averageHunger: avg((c) => c.hunger),
    averageEnergy: avg((c) => c.energy),
    averageHappiness: avg((c) => c.happiness),
    explored,
    housed: settlement ? housingStatus(state, settlement.id).housed : 0,
    unhoused: settlement ? housingStatus(state, settlement.id).unhoused : 0,
    water: settlement && analysis ? waterCapacity(state, settlement.id, analysis) : Infinity,
    storageCapacity: settlement ? settlementCapacity(state, settlement.id) : emptyStockpile(),
  };
}

/** Consequences the panel should surface, most severe first. */
export function policyWarnings(
  state: SimulationState,
  stats: SettlementStats,
  workforce: { current: Workforce; projected: Workforce },
  adoption: number,
  settlementId: number = state.settlements[0]?.id ?? -1,
): PolicyWarning[] {
  const warnings: PolicyWarning[] = [];
  const shares = policyShares(policyOf(state, settlementId).values, unlockedFeatures(state));
  const pop = Math.max(1, stats.population);

  if (stats.foodDays < POLICY.FOOD_WARNING_DAYS) {
    warnings.push({
      severity: stats.foodDays < 1 ? 'danger' : 'warning',
      message: `Food stores will last about ${stats.foodDays.toFixed(1)} days. Raise food production or expect hunger.`,
    });
  }
  if (stats.averageHunger > 60) warnings.push({ severity: 'danger', message: 'Citizens are going hungry.' });
  if (shares[PolicyId.FoodProduction] < POLICY.NEGLECT_SHARE) {
    warnings.push({ severity: 'warning', message: 'Food production is neglected; shortages will follow as stores are eaten.' });
  }
  if (shares[PolicyId.ResourceGathering] < POLICY.NEGLECT_SHARE) {
    warnings.push({ severity: 'warning', message: 'Little timber or stone is being gathered, and the frontier stays unexplored.' });
  }
  if (shares[PolicyId.HousingConstruction] < POLICY.NEGLECT_SHARE) {
    warnings.push({ severity: 'warning', message: 'Construction is neglected: few or no new buildings will go up, and repairs stall.' });
  }
  if (stats.population > stats.water) {
    warnings.push({
      severity: 'warning',
      message: `Water supports ${stats.water} of ${stats.population} citizens. Wells are needed (Infrastructure).`,
    });
  }
  if (stats.unhoused > 0 && stats.housed > 0 && shares[PolicyId.HousingConstruction] < POLICY.NEGLECT_SHARE) {
    warnings.push({ severity: 'info', message: `${stats.unhoused} citizens still sleep in the communal hall.` });
  }
  for (const good of ['food', 'wood', 'stone'] as const) {
    const cap = stats.storageCapacity[good];
    if (cap > 0 && stats.stockpile[good] >= cap * 0.95) {
      warnings.push({ severity: 'info', message: `${good[0]?.toUpperCase()}${good.slice(1)} stores are full; more is wasted until storage is built.` });
    }
  }
  if (workforce.projected.idle / pop > 0.4) {
    warnings.push({
      severity: 'info',
      message: 'Many hands will be idle: stores meet current priorities. Shift emphasis to put them to work.',
    });
  }
  if (adoption < 0.95) {
    warnings.push({
      severity: 'info',
      message: `Policy change taking effect gradually (${Math.round(adoption * 100)} %). Citizens finish current work first.`,
    });
  }
  const order = { danger: 0, warning: 1, info: 2 } as const;
  return warnings.sort((a, b) => order[a.severity] - order[b.severity]);
}

/** 0..1 — how close effective multipliers are to their targets. */
export function policyAdoption(state: SimulationState, settlementId: number = state.settlements[0]?.id ?? -1): number {
  const policy = policyOf(state, settlementId);
  const targets = targetMultipliers(policy.values, unlockedFeatures(state));
  let gap = 0;
  let span = 0;
  for (const id of POLICY_IDS) {
    gap += Math.abs(targets[id] - policy.effective[id]);
    span += Math.max(targets[id], policy.effective[id]);
  }
  return span === 0 ? 1 : Math.max(0, 1 - gap / span);
}

export function buildGovernanceReport(ctx: TickContext, explored: number, settlementId: number = ctx.state.settlements[0]?.id ?? -1): GovernanceReport {
  const { state } = ctx;
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const policy = policyOf(state, settlementId);
  const workforce = { current: currentWorkforce(state, settlementId), projected: projectWorkforce(ctx, settlementId) };
  const stats = settlementStats(state, explored, ctx.services.analysis, settlementId);
  const adoption = policyAdoption(state, settlementId);
  return {
    settlementId,
    settlementName: settlement?.name ?? '',
    overrides: { ...(settlement?.policyOverrides ?? {}) },
    realmValues: { ...state.policies.values },
    realmPresetId: state.policies.presetId,
    policies: describePolicyEntries(policy, unlockedFeatures(state), (f) => featureSource(f)),
    presetId: policy.presetId,
    adoption,
    workforce,
    stats,
    warnings: policyWarnings(state, stats, workforce, adoption, settlementId),
  };
}
