/**
 * Policies module — the government.
 *
 * The player sets strategic emphasis with 0–100 sliders. Slider values are
 * normalised into relative priorities (normalise.ts), converted into utility
 * multipliers, and eased over time into the *effective* multipliers that the
 * citizen AI and task planner read. Policies never assign individuals and
 * never touch survival needs.
 */
import { unlockedFeatures } from '../progress';
import type { SimSystem, TickContext } from '../core/types';
import { clampPolicyValue, easeTowards, normalisePolicies, sharesToMultipliers } from './normalise';
import {
  IMPLEMENTED_FEATURES,
  LABOUR_POLICY,
  POLICY_DEFS,
  POLICY_IDS,
  isPolicyAvailable,
  type Feature,
  type LabourCategory,
  type PolicyDef,
  type PolicyId,
} from './registry';

export * from './registry';
export { clampPolicyValue, easeTowards, normalisePolicies, sharesToMultipliers } from './normalise';

export interface PolicyState {
  /** Slider positions, 0..100, for every policy (including unavailable ones). */
  values: Record<PolicyId, number>;
  /** Multipliers the AI uses now; they ease towards the target over time. */
  effective: Record<PolicyId, number>;
  /** Preset the current values match, if any. */
  presetId: PresetId | null;
}

// ── Presets ──────────────────────────────────────────────────────────────

export const PresetId = {
  Survival: 'survival',
  Balanced: 'balanced',
  EconomicGrowth: 'economic_growth',
  Expansion: 'expansion',
  Security: 'security',
} as const;
export type PresetId = (typeof PresetId)[keyof typeof PresetId];

export interface PolicyPreset {
  readonly id: PresetId;
  readonly name: string;
  readonly description: string;
  readonly values: Readonly<Record<PolicyId, number>>;
}

export const POLICY_PRESETS: readonly PolicyPreset[] = [
  {
    id: PresetId.Survival,
    name: 'Survival',
    description: 'Everything into food and the bare essentials.',
    values: { food_production: 90, resource_gathering: 35, housing_construction: 25, trade: 10, industry: 10, defence: 20, infrastructure: 10, exploration: 15, research: 15, taxation: 15 },
  },
  {
    id: PresetId.Balanced,
    name: 'Balanced development',
    description: 'Even emphasis across the realm.',
    values: { food_production: 50, resource_gathering: 50, housing_construction: 50, trade: 50, industry: 50, defence: 50, infrastructure: 50, exploration: 50, research: 50, taxation: 30 },
  },
  {
    id: PresetId.EconomicGrowth,
    name: 'Economic growth',
    description: 'Materials, trade and roads; food kept adequate.',
    values: { food_production: 45, resource_gathering: 75, housing_construction: 50, trade: 80, industry: 70, defence: 15, infrastructure: 60, exploration: 40, research: 35, taxation: 35 },
  },
  {
    id: PresetId.Expansion,
    name: 'Expansion',
    description: 'Build, explore and push outwards.',
    values: { food_production: 55, resource_gathering: 70, housing_construction: 85, trade: 30, industry: 35, defence: 30, infrastructure: 70, exploration: 85, research: 30, taxation: 25 },
  },
  {
    id: PresetId.Security,
    name: 'Security',
    description: 'Watchmen and stores against hard times.',
    values: { food_production: 60, resource_gathering: 40, housing_construction: 40, trade: 20, industry: 30, defence: 90, infrastructure: 35, exploration: 25, research: 25, taxation: 40 },
  },
];

export function getPreset(id: PresetId): PolicyPreset {
  const preset = POLICY_PRESETS.find((p) => p.id === id);
  if (!preset) throw new Error(`Unknown preset: ${id}`);
  return preset;
}

export function isPresetId(value: string): value is PresetId {
  return POLICY_PRESETS.some((p) => p.id === value);
}

function matchPreset(values: Readonly<Record<PolicyId, number>>): PresetId | null {
  const match = POLICY_PRESETS.find((p) => POLICY_IDS.every((id) => p.values[id] === values[id]));
  return match?.id ?? null;
}

// ── State & commands ─────────────────────────────────────────────────────

/** Labour policies in force (rate policies such as Taxation never take a share). */
export function availabilityOf(features: ReadonlySet<Feature> = IMPLEMENTED_FEATURES): (id: PolicyId) => boolean {
  const available = new Set(POLICY_DEFS.filter((d) => d.kind !== 'rate' && isPolicyAvailable(d, features)).map((d) => d.id));
  return (id) => available.has(id);
}

/** Rate policies: their multiplier is simply value / 50 (1.0 at the midpoint). */
const RATE_POLICIES = POLICY_DEFS.filter((d) => d.kind === 'rate');

/** Relative priorities (0..1) from the current slider values. */
export function policyShares(values: Readonly<Record<PolicyId, number>>, features?: ReadonlySet<Feature>): Record<PolicyId, number> {
  return normalisePolicies(values, availabilityOf(features));
}

/** Target multipliers implied by the slider values (before easing). */
export function targetMultipliers(values: Readonly<Record<PolicyId, number>>, features?: ReadonlySet<Feature>): Record<PolicyId, number> {
  const isAvailable = availabilityOf(features);
  const count = POLICY_IDS.filter(isAvailable).length;
  const out = sharesToMultipliers(normalisePolicies(values, isAvailable), count);
  for (const d of RATE_POLICIES) out[d.id] = isPolicyAvailable(d, features) ? clampPolicyValue(values[d.id]) / 50 : 0;
  return out;
}

/** A rate policy as a fraction 0..1 of its maximum (eased like every policy). */
export function policyRate(state: PolicyState, id: PolicyId): number {
  return Math.max(0, Math.min(1, state.effective[id] / 2));
}

export function createPolicyState(): PolicyState {
  const values = Object.fromEntries(POLICY_DEFS.map((d) => [d.id, d.defaultValue])) as Record<PolicyId, number>;
  return { values, effective: targetMultipliers(values), presetId: matchPreset(values) };
}

/** Moves one slider. Takes effect gradually via the PolicySystem. */
export function setPolicyValue(state: PolicyState, id: PolicyId, value: number): void {
  state.values[id] = clampPolicyValue(value);
  state.presetId = matchPreset(state.values);
}

export function applyPreset(state: PolicyState, id: PresetId): void {
  const preset = getPreset(id);
  for (const pid of POLICY_IDS) state.values[pid] = clampPolicyValue(preset.values[pid]);
  state.presetId = id;
}

/** Effective multiplier for a kind of labour (what the AI uses). */
export function labourWeight(state: PolicyState, category: LabourCategory): number {
  return state.effective[LABOUR_POLICY[category]];
}

// ── Settlement level ─────────────────────────────────────────────────────

/** A settlement's starting policy: the realm's, fully adopted. */
export function createLocalPolicy(realm: PolicyState): PolicyState {
  return { values: { ...realm.values }, effective: targetMultipliers(realm.values), presetId: realm.presetId };
}

/** Recomputes a settlement's values from the realm's and its overrides. */
export function syncLocalPolicy(realm: PolicyState, local: PolicyState, overrides: Partial<Record<PolicyId, number>>): void {
  let overridden = false;
  for (const id of POLICY_IDS) {
    const o = overrides[id];
    if (o !== undefined) overridden = true;
    local.values[id] = o ?? realm.values[id];
  }
  local.presetId = overridden ? matchPreset(local.values) : realm.presetId;
}

/**
 * The policy in force at a settlement (realm values with its overrides),
 * which the AI, task planner and settlement planner read. Falls back to the
 * realm's for an unknown id.
 */
export function policyOf(
  state: { readonly policies: PolicyState; readonly settlements: ReadonlyArray<{ readonly id: number; readonly policy: PolicyState }> },
  settlementId: number,
): PolicyState {
  for (const s of state.settlements) if (s.id === settlementId) return s.policy;
  return state.policies;
}

/** Sets (or, with null, clears) a settlement's override of one realm policy. */
export function setPolicyOverride(
  realm: PolicyState,
  settlement: { readonly policy: PolicyState; readonly policyOverrides: Partial<Record<PolicyId, number>> },
  id: PolicyId,
  value: number | null,
): void {
  if (value === null) delete settlement.policyOverrides[id];
  else settlement.policyOverrides[id] = clampPolicyValue(value);
  syncLocalPolicy(realm, settlement.policy, settlement.policyOverrides);
}

/**
 * Eases effective weights towards the slider targets every tick: the realm's
 * (for reports) and each settlement's (what its people act on).
 */
export class PolicySystem implements SimSystem {
  readonly id = 'policies.easing';

  update({ state }: TickContext): void {
    const features = unlockedFeatures(state);
    easeTowards(state.policies.effective, targetMultipliers(state.policies.values, features));
    for (const s of state.settlements) {
      syncLocalPolicy(state.policies, s.policy, s.policyOverrides);
      easeTowards(s.policy.effective, targetMultipliers(s.policy.values, features));
    }
  }
}

// ── View ─────────────────────────────────────────────────────────────────

export interface PolicyEntryView {
  readonly id: PolicyId;
  readonly name: string;
  readonly description: string;
  readonly whenHigh: string;
  readonly whenLow: string;
  readonly available: boolean;
  /** Why it's unavailable, if it is. */
  readonly unavailableReason: string | null;
  readonly value: number;
  /** Normalised relative priority, 0..1 (0 for a rate policy). */
  readonly share: number;
  /** 'rate' policies are a level (e.g. a tax rate), not a share of attention. */
  readonly kind: 'labour' | 'rate';
  /** Multiplier the AI is using right now (eases towards target). */
  readonly effective: number;
  readonly target: number;
}

const FEATURE_NAMES: Readonly<Record<Feature, string>> = {
  food_gathering: 'food gathering',
  resource_gathering: 'resource gathering',
  construction: 'construction',
  trade: 'trade',
  military: 'militia',
  roads: 'roads',
  exploration: 'exploration',
  industry: 'industry',
  research: 'research',
  taxation: 'currency',
  bridges: 'bridges',
};

/**
 * The policy panel's entries. `features` are the realm's unlocked features;
 * `unlockedBy` names the technology that unlocks a feature, for the reason
 * shown on a policy that is not available yet.
 */
export function describePolicyEntries(
  state: PolicyState,
  features: ReadonlySet<Feature> = IMPLEMENTED_FEATURES,
  unlockedBy: (f: Feature) => string | null = () => null,
  defs: readonly PolicyDef[] = POLICY_DEFS,
): PolicyEntryView[] {
  const shares = policyShares(state.values, features);
  const targets = targetMultipliers(state.values, features);
  return defs.map((d) => {
    const available = isPolicyAvailable(d, features);
    const source = available ? null : unlockedBy(d.requires);
    return {
      id: d.id,
      name: d.name,
      description: d.description,
      whenHigh: d.whenHigh,
      whenLow: d.whenLow,
      available,
      unavailableReason: available
        ? null
        : !IMPLEMENTED_FEATURES.has(d.requires)
          ? `Requires ${FEATURE_NAMES[d.requires]} — not yet in the game (planned)`
          : `Unlocked by researching ${source ?? FEATURE_NAMES[d.requires]}`,
      value: state.values[d.id],
      share: shares[d.id],
      kind: d.kind ?? 'labour',
      effective: Math.round(state.effective[d.id] * 100) / 100,
      target: Math.round(targets[d.id] * 100) / 100,
    };
  });
}
