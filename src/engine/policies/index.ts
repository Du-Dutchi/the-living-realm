/**
 * Policies module.
 *
 * The player's levers. Policies never command individuals: they only scale
 * the utility the AI assigns to categories of work. Survival needs are not
 * affected by policy at all.
 *
 * Today: labour priorities. Later: rationing, taxation, expansion stance.
 */

export const LABOUR_CATEGORIES = ['food', 'wood', 'stone', 'exploration'] as const;
export type LabourCategory = (typeof LABOUR_CATEGORIES)[number];

export const PRIORITY_LEVELS = [0, 1, 2, 3] as const;
export type Priority = (typeof PRIORITY_LEVELS)[number];

export const PRIORITY_LABELS: Readonly<Record<Priority, string>> = {
  0: 'Forbidden',
  1: 'Low',
  2: 'Normal',
  3: 'High',
};

/** Utility multiplier per priority level. 0 removes the work from consideration. */
export const PRIORITY_MULTIPLIER: Readonly<Record<Priority, number>> = {
  0: 0,
  1: 0.5,
  2: 1,
  3: 1.6,
};

export const LABOUR_LABELS: Readonly<Record<LabourCategory, string>> = {
  food: 'Food gathering',
  wood: 'Woodcutting',
  stone: 'Stone gathering',
  exploration: 'Exploration',
};

export interface Policies {
  labour: Record<LabourCategory, Priority>;
}

export function defaultPolicies(): Policies {
  return { labour: { food: 2, wood: 2, stone: 2, exploration: 2 } };
}

export function isPriority(value: number): value is Priority {
  return (PRIORITY_LEVELS as readonly number[]).includes(value);
}

export function isLabourCategory(value: string): value is LabourCategory {
  return (LABOUR_CATEGORIES as readonly string[]).includes(value);
}
