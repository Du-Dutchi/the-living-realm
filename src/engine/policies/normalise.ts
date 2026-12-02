/**
 * Turning slider values into weights the AI can use.
 *
 *   share_i      = value_i / Σ value_j        (over available policies only)
 *   multiplier_i = share_i × N_available      (capped at MAX_MULTIPLIER)
 *
 * Shares always sum to 1 (unless every slider is 0), so raising one policy
 * necessarily lowers the relative priority of every other. The multiplier
 * rescales a share so that an even split gives 1.0 for every policy, which
 * keeps utility scores comparable however many policies exist in an age.
 */
import { POLICY } from '../config/balance';

export type PolicyValues<K extends string> = Readonly<Record<K, number>>;

export function clampPolicyValue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(POLICY.MAX_VALUE, Math.max(0, value)));
}

/**
 * Relative priority (0..1) of each policy. Unavailable policies get 0 and
 * take no share. If every available slider is 0, every share is 0.
 */
export function normalisePolicies<K extends string>(
  values: PolicyValues<K>,
  isAvailable: (id: K) => boolean,
): Record<K, number> {
  const ids = Object.keys(values) as K[];
  const shares = {} as Record<K, number>;
  let total = 0;
  for (const id of ids) if (isAvailable(id)) total += clampPolicyValue(values[id]);
  for (const id of ids) {
    shares[id] = isAvailable(id) && total > 0 ? clampPolicyValue(values[id]) / total : 0;
  }
  return shares;
}

/** Utility multiplier from shares: 1.0 for an even split, 0 when ignored. */
export function sharesToMultipliers<K extends string>(shares: Readonly<Record<K, number>>, availableCount: number): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const id of Object.keys(shares) as K[]) {
    out[id] = Math.min(POLICY.MAX_MULTIPLIER, shares[id] * Math.max(1, availableCount));
  }
  return out;
}

/**
 * Moves effective multipliers a step towards their targets (exponential
 * easing with time constant POLICY.ADJUST_TICKS). Policy changes therefore
 * shift behaviour over roughly a day instead of instantly.
 */
export function easeTowards<K extends string>(
  current: Record<K, number>,
  target: Readonly<Record<K, number>>,
  ticks = 1,
  timeConstant: number = POLICY.ADJUST_TICKS,
): void {
  const k = 1 - Math.exp(-ticks / timeConstant);
  for (const id of Object.keys(target) as K[]) {
    const next = current[id] + (target[id] - current[id]) * k;
    current[id] = Math.abs(target[id] - next) < 1e-4 ? target[id] : next;
  }
}
