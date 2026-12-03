/**
 * Hazards, events and emergency measures (Phase 12): every number that
 * decides how often things go wrong, how badly, and what the council can
 * do about it. Risks are computed from conditions (hazards/index.ts); this
 * file holds the tuning.
 */

export type HazardCategory = 'environmental' | 'population' | 'political';

export const HAZARD_IDS = [
  'drought',
  'flood',
  'wildfire',
  'severe_winter',
  'crop_failure',
  'resource_depletion',
  'disease',
  'famine',
  'overcrowding',
  'poor_sanitation',
  'unemployment',
  'poverty',
  'civil_unrest',
  'excessive_taxation',
  'banditry',
  'trade_disruption',
  'corruption',
  'regional_dissatisfaction',
] as const;
export type HazardId = (typeof HAZARD_IDS)[number];

export const EMERGENCY_IDS = [
  'food_rationing',
  'disaster_recovery',
  'medical_response',
  'emergency_construction',
  'evacuation',
  'trade_assistance',
  'increased_security',
] as const;
export type EmergencyId = (typeof EMERGENCY_IDS)[number];

export interface HazardDef {
  readonly id: HazardId;
  readonly name: string;
  readonly category: HazardCategory;
  /** What happens when it strikes (for the panel and chronicle). */
  readonly description: string;
  /**
   * 'disaster': runs its course (a set number of days).
   * 'condition': lasts while its causes do, and ends once the risk falls well below the warning level.
   */
  readonly kind: 'disaster' | 'condition';
  /** Days it lasts (disasters), or at most (conditions). */
  readonly days: readonly [number, number];
  /** Relative likelihood once the warning period has passed. */
  readonly chance: number;
  /** Seasons in which it can begin (0 spring … 3 winter); warnings may come earlier. */
  readonly seasons: readonly number[];
  /** Emergency measures that help (the advisor recommends the first). */
  readonly remedies: readonly EmergencyId[];
  /** What the council can do about the causes (advisor text). */
  readonly advice: string;
}

const ALL_SEASONS = [0, 1, 2, 3] as const;

export const HAZARD_DEFS: Readonly<Record<HazardId, HazardDef>> = {
  drought: {
    id: 'drought',
    name: 'Drought',
    category: 'environmental',
    kind: 'disaster',
    description: 'Rain fails: fields and wild food wither and wells run low.',
    days: [6, 12],
    chance: 1,
    seasons: [0, 1],
    remedies: ['food_rationing', 'trade_assistance'],
    advice: 'Keep woodland standing near the settlement, dig wells and lay in food before summer.',
  },
  flood: {
    id: 'flood',
    name: 'Flood',
    category: 'environmental',
    kind: 'disaster',
    description: 'The river bursts its banks: buildings near it are damaged, stores are soaked and fords close.',
    days: [3, 6],
    chance: 0.8,
    seasons: [0, 2],
    remedies: ['evacuation', 'disaster_recovery'],
    advice: 'Spare the woods upstream, build away from the river and order an evacuation when the water rises.',
  },
  wildfire: {
    id: 'wildfire',
    name: 'Wildfire',
    category: 'environmental',
    kind: 'disaster',
    description: 'Fire sweeps through nearby woodland, burning timber and damaging buildings in its path.',
    days: [2, 4],
    chance: 0.7,
    seasons: [0, 1, 2],
    remedies: ['evacuation', 'disaster_recovery'],
    advice: 'Dry summers and droughts make the woods a tinderbox; evacuate those nearby when the risk is high.',
  },
  severe_winter: {
    id: 'severe_winter',
    name: 'Severe winter',
    category: 'environmental',
    kind: 'disaster',
    description: 'A bitter cold spell: homes burn far more firewood and anyone without warmth suffers.',
    days: [6, 10],
    chance: 0.9,
    seasons: [3],
    remedies: ['emergency_construction', 'medical_response'],
    advice: 'Stock firewood (two weeks or more) and get everyone under a proper roof before winter.',
  },
  crop_failure: {
    id: 'crop_failure',
    name: 'Crop failure',
    category: 'environmental',
    kind: 'disaster',
    description: 'Blight and pests ruin the fields: harvests fall sharply until they pass.',
    days: [8, 15],
    chance: 1,
    seasons: [0, 1, 2],
    remedies: ['food_rationing', 'trade_assistance'],
    advice: 'Droughts and floods bring blight; crop rotation and fewer fields of one crop make it rarer.',
  },
  resource_depletion: {
    id: 'resource_depletion',
    name: 'Resource depletion',
    category: 'environmental',
    kind: 'condition',
    description: 'The near woods or quarries are worked out: what is left is thin and poor.',
    days: [10, 25],
    chance: 1.5,
    seasons: ALL_SEASONS,
    remedies: ['disaster_recovery'],
    advice: 'Explore for fresh timber and stone, and found settlements where they are plentiful.',
  },
  disease: {
    id: 'disease',
    name: 'Disease outbreak',
    category: 'population',
    kind: 'disaster',
    description: 'Sickness spreads from house to house: many fall ill at once and more catch it each day.',
    days: [8, 14],
    chance: 1,
    seasons: ALL_SEASONS,
    remedies: ['medical_response', 'emergency_construction'],
    advice: 'Crowding, too few wells, hunger and floodwater spread disease; houses and wells prevent it.',
  },
  famine: {
    id: 'famine',
    name: 'Famine',
    category: 'population',
    kind: 'condition',
    description: 'Stores run out: people go hungry, grow weak and despair, and families leave.',
    days: [5, 25],
    chance: 1.6,
    seasons: ALL_SEASONS,
    remedies: ['food_rationing', 'trade_assistance'],
    advice: 'Raise Food production, keep stores above a week, and ration before they are gone.',
  },
  overcrowding: {
    id: 'overcrowding',
    name: 'Overcrowding',
    category: 'population',
    kind: 'condition',
    description: 'Too many people packed into the hall: tempers fray and sickness spreads.',
    days: [5, 30],
    chance: 1.4,
    seasons: ALL_SEASONS,
    remedies: ['emergency_construction', 'medical_response'],
    advice: 'Raise Housing and construction so families get houses of their own.',
  },
  poor_sanitation: {
    id: 'poor_sanitation',
    name: 'Poor sanitation',
    category: 'population',
    kind: 'condition',
    description: 'Fouled water and crowded quarters: people sicken and grumble.',
    days: [5, 30],
    chance: 1.2,
    seasons: ALL_SEASONS,
    remedies: ['medical_response', 'emergency_construction'],
    advice: 'More wells, and fewer people sharing the hall.',
  },
  unemployment: {
    id: 'unemployment',
    name: 'Unemployment',
    category: 'population',
    kind: 'condition',
    description: 'Many have no useful work: idle hands, empty purses and discontent.',
    days: [5, 30],
    chance: 1.2,
    seasons: ALL_SEASONS,
    remedies: ['emergency_construction'],
    advice: 'Raise the priorities that create work (gathering, industry, construction) or found a new settlement.',
  },
  poverty: {
    id: 'poverty',
    name: 'Poverty',
    category: 'population',
    kind: 'condition',
    description: 'Work earns too little: people go without, fall ill more often and lose hope.',
    days: [5, 30],
    chance: 1,
    seasons: ALL_SEASONS,
    remedies: ['trade_assistance'],
    advice: 'Tools, workshops and lower taxes raise what each worker produces and keeps.',
  },
  civil_unrest: {
    id: 'civil_unrest',
    name: 'Civil unrest',
    category: 'political',
    kind: 'condition',
    description: 'Strikes and riots: work slows, a building is wrecked and taxes go unpaid.',
    days: [4, 20],
    chance: 1,
    seasons: ALL_SEASONS,
    remedies: ['increased_security'],
    advice: 'Unhappiness, hunger, idleness and heavy taxes breed unrest: deal with the causes.',
  },
  excessive_taxation: {
    id: 'excessive_taxation',
    name: 'Tax resistance',
    category: 'political',
    kind: 'condition',
    description: 'Taxes beyond what people accept: they hide their goods and resent the council.',
    days: [5, 30],
    chance: 1.4,
    seasons: ALL_SEASONS,
    remedies: ['increased_security'],
    advice: 'Lower the Taxation rate, or raise tax tolerance through technologies and charters.',
  },
  banditry: {
    id: 'banditry',
    name: 'Banditry',
    category: 'political',
    kind: 'disaster',
    description: 'Bandits raid stores and waylay carts: goods are stolen and a route is closed.',
    days: [6, 12],
    chance: 0.8,
    seasons: ALL_SEASONS,
    remedies: ['increased_security'],
    advice: 'Improve roads along trade routes, give the idle work and post guards when the risk is high.',
  },
  trade_disruption: {
    id: 'trade_disruption',
    name: 'Trade disruption',
    category: 'political',
    kind: 'disaster',
    description: 'A trade route is cut: imports stop until it reopens.',
    days: [4, 9],
    chance: 0.8,
    seasons: ALL_SEASONS,
    remedies: ['trade_assistance', 'food_rationing'],
    advice: 'Depend less on a single route: produce essentials at home or trade with several partners.',
  },
  corruption: {
    id: 'corruption',
    name: 'Corruption',
    category: 'political',
    kind: 'condition',
    description: 'Officials skim the treasury and taxes go astray.',
    days: [8, 30],
    chance: 0.9,
    seasons: ALL_SEASONS,
    remedies: ['increased_security'],
    advice: 'A realm larger than it can govern, far-off towns and fat treasuries invite corruption; bookkeeping and audits help.',
  },
  regional_dissatisfaction: {
    id: 'regional_dissatisfaction',
    name: 'Regional dissatisfaction',
    category: 'political',
    kind: 'condition',
    description: 'A distant settlement feels neglected: it grumbles, withholds taxes and loses people.',
    days: [8, 30],
    chance: 1,
    seasons: ALL_SEASONS,
    remedies: ['trade_assistance', 'increased_security'],
    advice: 'Close the gap with the capital: food, housing and local policies that suit the settlement.',
  },
};

// ── Emergency measures ────────────────────────────────────────────────────

/** Effects a hazard or a measure has on a settlement while it lasts. */
export interface HazardEffectsDef {
  /** Multipliers (1 = no change). */
  readonly farmYield?: number;
  readonly forageYield?: number;
  readonly gatherYield?: number;
  readonly workRate?: number;
  readonly buildSpeed?: number;
  readonly sickness?: number;
  readonly sickRecovery?: number;
  readonly fuelUse?: number;
  readonly hunger?: number;
  readonly taxIncome?: number;
  readonly emigration?: number;
  /** Food and firewood wanted at market (merchants bring more). */
  readonly importDemand?: number;
  /** Additions. */
  readonly happiness?: number;
  readonly water?: number;
  readonly cold?: number;
  /** Share of the treasury lost per day. */
  readonly leak?: number;
}

export interface EmergencyDef {
  readonly id: EmergencyId;
  readonly name: string;
  readonly description: string;
  /** Benefit and price in a line each, for the panel. */
  readonly gains: string;
  readonly costs: string;
  readonly days: number;
  /** Days before it can be enacted again after it ends. */
  readonly cooldownDays: number;
  readonly effects: HazardEffectsDef;
  /** Upkeep per day: fixed goods and gold, and goods per 10 people. */
  readonly upkeep: { readonly gold?: number; readonly wood?: number; readonly stone?: number; readonly foodPer10?: number; readonly firewoodPer10?: number };
  /** Risk taken off these hazards while it is in force. */
  readonly mitigates: Partial<Record<HazardId, number>>;
  /** 'trade' = needs a market and the Trade feature. */
  readonly requires?: 'trade';
}

export const EMERGENCY_DEFS: Readonly<Record<EmergencyId, EmergencyDef>> = {
  food_rationing: {
    id: 'food_rationing',
    name: 'Food rationing',
    description: 'Everyone eats to a fixed ration so the stores last longer.',
    gains: 'People eat 20 % less; famine risk falls.',
    costs: 'Unhappiness (−6) and weaker workers (−7 % work).',
    days: 10,
    cooldownDays: 3,
    effects: { hunger: 0.8, happiness: -6, workRate: 0.93 },
    upkeep: {},
    mitigates: { famine: 0.15 },
  },
  disaster_recovery: {
    id: 'disaster_recovery',
    name: 'Disaster recovery',
    description: 'Crews clear damage, shore up buildings and restore the fields.',
    gains: 'Damaged buildings regain condition daily, building is 30 % faster and disasters pass sooner.',
    costs: '3 timber, 1 stone and 3 gold a day; 5 % less other work.',
    days: 10,
    cooldownDays: 3,
    effects: { buildSpeed: 1.3, workRate: 0.95 },
    upkeep: { wood: 3, stone: 1, gold: 3 },
    mitigates: { resource_depletion: 0.1 },
  },
  medical_response: {
    id: 'medical_response',
    name: 'Medical response',
    description: 'Healers and carers isolate the sick and tend them.',
    gains: 'Half as many fall ill; the sick recover twice as fast; disease risk falls.',
    costs: '1 food and 1 firewood per 10 people and 2 gold a day; 5 % less work.',
    days: 10,
    cooldownDays: 3,
    effects: { sickness: 0.5, sickRecovery: 2, workRate: 0.95 },
    upkeep: { foodPer10: 1, firewoodPer10: 1, gold: 2 },
    mitigates: { disease: 0.25, poor_sanitation: 0.1 },
  },
  emergency_construction: {
    id: 'emergency_construction',
    name: 'Emergency construction',
    description: 'Every able hand builds: shelters, repairs and new houses first.',
    gains: 'Building and repairs 50 % faster; overcrowding risk falls.',
    costs: 'Long hours (−4 happiness), 2 timber wasted and 2 gold a day.',
    days: 10,
    cooldownDays: 3,
    effects: { buildSpeed: 1.5, happiness: -4 },
    upkeep: { wood: 2, gold: 2 },
    mitigates: { overcrowding: 0.15, unemployment: 0.15 },
  },
  evacuation: {
    id: 'evacuation',
    name: 'Evacuation',
    description: 'People leave the danger zones by the river and the woods until the danger passes.',
    gains: 'Floods and fires injure almost no one.',
    costs: 'Work falls by 40 % and people are unsettled (−5).',
    days: 5,
    cooldownDays: 3,
    effects: { workRate: 0.6, happiness: -5 },
    upkeep: {},
    mitigates: {},
  },
  trade_assistance: {
    id: 'trade_assistance',
    name: 'Trade assistance',
    description: 'The settlement pays premium prices for food and firewood brought in by merchants.',
    gains: 'Merchants bring half as much food and firewood again; famine and disruption risk fall.',
    costs: '4 gold a day, and the higher prices paid from the treasury.',
    days: 10,
    cooldownDays: 3,
    effects: { importDemand: 1.5 },
    upkeep: { gold: 4 },
    mitigates: { famine: 0.1, trade_disruption: 0.1, regional_dissatisfaction: 0.1, poverty: 0.05 },
    requires: 'trade',
  },
  increased_security: {
    id: 'increased_security',
    name: 'Increased security',
    description: 'Watchmen patrol the roads and stores; officials are audited.',
    gains: 'Banditry, unrest and corruption risk fall sharply; unrest does half the harm.',
    costs: 'Guards leave other work (−7 %), people feel watched (−3), 3 gold and 1 food per 10 people a day.',
    days: 10,
    cooldownDays: 3,
    effects: { workRate: 0.93, happiness: -3 },
    upkeep: { gold: 3, foodPer10: 1 },
    mitigates: { banditry: 0.35, civil_unrest: 0.25, corruption: 0.25, excessive_taxation: 0.1, regional_dissatisfaction: 0.1 },
  },
};

// ── Difficulty ────────────────────────────────────────────────────────────

export const DIFFICULTY_IDS = ['peaceful', 'gentle', 'standard', 'harsh'] as const;
export type DifficultyId = (typeof DIFFICULTY_IDS)[number];

export interface DifficultyDef {
  readonly id: DifficultyId;
  readonly name: string;
  readonly description: string;
  /** × chance of an event once warned (0 = none ever strike). */
  readonly frequency: number;
  /** × severity. */
  readonly severity: number;
  /** Days a risk must stay at warning level before anything can happen. */
  readonly warningDays: number;
  /** Recovery: events are shorter (÷) and cooldowns between them longer (×). */
  readonly recovery: number;
  /** Days at the start of a game with no events. */
  readonly graceDays: number;
  /** Days after an event ends before another can begin in that settlement. */
  readonly respiteDays: number;
  /** Most events under way at once in one settlement. */
  readonly maxActive: number;
}

export const DIFFICULTIES: Readonly<Record<DifficultyId, DifficultyDef>> = {
  peaceful: {
    id: 'peaceful',
    name: 'Peaceful',
    description: 'Risks are assessed and shown, but nothing ever strikes.',
    frequency: 0,
    severity: 0.5,
    warningDays: 99,
    recovery: 2,
    graceDays: 9999,
    respiteDays: 99,
    maxActive: 0,
  },
  gentle: {
    id: 'gentle',
    name: 'Gentle',
    description: 'Rare, milder events with long warnings and plenty of time to recover.',
    frequency: 0.5,
    severity: 0.7,
    warningDays: 6,
    recovery: 1.4,
    graceDays: 40,
    respiteDays: 10,
    maxActive: 2,
  },
  standard: {
    id: 'standard',
    name: 'Standard',
    description: 'Events follow from conditions, with fair warning.',
    frequency: 1,
    severity: 1,
    warningDays: 4,
    recovery: 1,
    graceDays: 25,
    respiteDays: 5,
    maxActive: 3,
  },
  harsh: {
    id: 'harsh',
    name: 'Harsh',
    description: 'Frequent, severe events with short warnings and little respite.',
    frequency: 1.7,
    severity: 1.3,
    warningDays: 2,
    recovery: 0.75,
    graceDays: 12,
    respiteDays: 2,
    maxActive: 4,
  },
};

export const HAZARD = {
  /** Risk at which the council is warned (and the warning clock starts). */
  WARN: 0.35,
  /** Risk above which the chronicle records a warning too. */
  CHRONICLE_WARN: 0.55,
  /** Daily chance at full risk, before the hazard's own chance and difficulty. */
  BASE_CHANCE: 0.1,
  /** Conditions end once the risk falls below WARN × this (after MIN_DAYS). */
  RESOLVE_FACTOR: 0.7,
  MIN_DAYS: 2,
  /** Days before the same hazard can strike the same settlement again (× recovery). */
  COOLDOWN_DAYS: 12,
  /** Radius (tiles) of the settlement's surroundings for woods, quarries and rivers. */
  RADIUS: 18,
  /** Tick of the day the hazards are assessed (after progress, before the books close). */
  TICK_OFFSET: 95,
  /** Daily health lost by people caught in a flood or fire zone (× severity) unless evacuated. */
  ZONE_DAMAGE: 6,
  /** How often (ticks) the idle share is sampled, and its smoothing per sample. */
  IDLE_SAMPLE_TICKS: 25,
  IDLE_SMOOTHING: 0.02,
  /** Condition regained per day by damaged buildings under Disaster recovery. */
  RECOVERY_REPAIR: 10,
} as const;
