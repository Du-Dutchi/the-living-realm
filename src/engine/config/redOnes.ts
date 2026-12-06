/** Relative to the original spread and maturation intervals. */
export const VINE_GROWTH_TIME_SCALE = 2;

export const CORRUPTION_ESCALATION = {
  YEARS_PER_TIER: 2,
  /** Added to the starting multiplier each tier. */
  INCREASE_PER_TIER: 0.25,
} as const;

export const CORRUPTION = {
  FIRST_SCAR_DAY: { peaceful: 36, gentle: 55, standard: 36, harsh: 18 },
  FIRST_SCAR_JITTER_DAYS: 6,
  FIND_RADIUS: 60,
  MIN_DISTANCE: 13,
  MAX_DISTANCE: 42,
  CANDIDATE_SAMPLES: 384,
  SEARCH_RETRY_DAYS: 2,
  SEALED_RESPITE_DAYS: 12,
  SCAR_HEALTH: 16,
  RED_HEALTH: 6,
  MAX_RED_ONES: 7,
  FIRST_SPAWN_DAYS: 1.5,
  SPAWN_DAYS: { peaceful: 2.75, gentle: 4, standard: 2.75, harsh: 1.6 },
  RED_ATTACK_SECONDS: 2,
  RED_REACH: 1.15,
  RED_SPEED: 1.05,
  CITIZEN_HITS: 3,
  BUILDING_HITS: 10,
  BUILDING_DAMAGE: 1,
  REMAINS_DAYS: 4,
  WAVE_SECONDS: 8 * VINE_GROWTH_TIME_SCALE,
  GROWTH_CHANCE: 0.55,
  RETRACTION_SPEED: 2,
  LIGHT_DAYS: 1.25 * VINE_GROWTH_TIME_SCALE,
  MEDIUM_DAYS: 1.75 * VINE_GROWTH_TIME_SCALE,
  THICK_DAMAGE_DAYS: 0.75,
  THIN_HEALTH: 2,
  MEDIUM_HEALTH: 3,
  THICK_HEALTH: 4,
  DEFENCE_SIGHT: 7,
  DEFENCE_CALM_SECONDS: 5,
  RALLY_REACH: 1.15,
  PARTNER_DISTANCE: 4,
  RALLY_SPEED: 1.5,
  FOLLOW_SPEED: 1.4,
  COMBAT_SPEED: 1.15,
  RAID_SHARE: 0.25,
  REPATH_SECONDS: 0.6,
  REMAINS_COLLECTION_RADIUS: 18,
  REMAINS_RETRY_SECONDS: 5,
  REMAINS_PRIORITY: 0.64,
} as const;

export const RED_BUG = {
  HEALTH: CORRUPTION.RED_HEALTH / 2,
  DAMAGE: 0.5,
  SPAWN_INTERVAL_SCALE: 0.5,
  MAX_COUNT: CORRUPTION.MAX_RED_ONES * 2,
  PATROL_SECONDS: 2,
} as const;

export const TOWER = {
  RANGE: 7,
  DAMAGE: 2,
  COOLDOWN_SECONDS: 2.5,
  FLIGHT_SECONDS: 0.5,
} as const;

export const RAID_WEAPONS = [
  { name: 'Spear', style: 'thrust', range: 1.35, damage: 1, cooldownSeconds: 1, windupTicks: 2 },
  { name: 'Bow', style: 'shoot', range: 4, damage: 1, cooldownSeconds: 1, windupTicks: 4 },
  { name: 'Crossbow', style: 'crossbow', range: 5, damage: 2, cooldownSeconds: 1.4, windupTicks: 3 },
  { name: 'Flaming crossbow', style: 'crossbow', range: 5.5, damage: 3, cooldownSeconds: 1.4, windupTicks: 3 },
] as const;
