/**
 * Historical ages, technologies and age charters (data).
 *
 * The realm advances through five ages. Advancing needs measurable
 * achievements (people, food security, output, stability, knowledge,
 * infrastructure, technologies, settlements), never just a payment. Each
 * age is proclaimed by the player, who then chooses one of two charters: a
 * lasting strategic direction for the age.
 *
 * Technologies are researched with knowledge that scholars produce. Their
 * effects are modifiers read by the systems they change. A technology whose
 * system is not yet in the game is marked `planned` with a note, is shown in
 * the tree, and cannot be researched: nothing pretends to work that does not.
 *
 * Keep BALANCE.md in sync when numbers change.
 */
import type { BuildingType } from './buildings';
import type { Feature } from '../policies/registry';

export type AgeId = 'settlement' | 'agricultural' | 'commercial' | 'kingdom' | 'imperial';
export const AGE_IDS: readonly AgeId[] = ['settlement', 'agricultural', 'commercial', 'kingdom', 'imperial'];

/** What an age requirement measures. */
export type AgeRequirementKind =
  /** Citizens across the realm. */
  | 'population'
  /** Days of food in store across the realm, at today's consumption. */
  | 'food_days'
  /** Goods produced across the realm yesterday (tools count three). */
  | 'output'
  /** Population-weighted stability. */
  | 'stability'
  /** Knowledge gathered since the founding. */
  | 'knowledge'
  /** Technologies of the current age researched. */
  | 'technologies'
  /** Path tiles at or above `level` (1 footpath … 4 paved road). */
  | 'infrastructure'
  /** Established settlements. */
  | 'settlements';

export interface AgeRequirement {
  readonly kind: AgeRequirementKind;
  readonly target: number;
  /** For 'infrastructure': the least road level that counts. */
  readonly level?: number;
  readonly label: string;
}

/** Something an age brings: a system, building or institution, implemented or planned. */
export interface AgeUnlock {
  readonly name: string;
  /** Technology that delivers it (null: arrives with the age itself). */
  readonly tech: TechId | null;
  /** Why it is not in the game yet, if it isn't. */
  readonly planned?: string;
}

export interface AgeDef {
  readonly id: AgeId;
  /** 1–5. */
  readonly number: number;
  readonly name: string;
  readonly numeral: string;
  readonly focus: string;
  readonly description: string;
  /** What it takes to proclaim this age (empty for the first). */
  readonly requirements: readonly AgeRequirement[];
  readonly unlocks: readonly AgeUnlock[];
  /** Most settlements the realm can govern in this age (charters and technologies add more). */
  readonly maxSettlements: number;
  /** The strategic choice made when the age is proclaimed. */
  readonly charters: readonly CharterId[];
}

export type TechCategory = 'agriculture' | 'industry' | 'commerce' | 'civic' | 'engineering' | 'learning';

export const TECH_CATEGORIES: readonly TechCategory[] = ['agriculture', 'industry', 'commerce', 'civic', 'engineering', 'learning'];

export const TECH_CATEGORY_NAMES: Readonly<Record<TechCategory, string>> = {
  agriculture: 'Agriculture',
  industry: 'Industry',
  commerce: 'Commerce',
  civic: 'Civic life',
  engineering: 'Engineering',
  learning: 'Learning',
};

/**
 * Modifiers technologies and charters apply (summed). Multipliers are
 * fractions (+0.2 = 20 % more); `taxTolerance` is a rate; `happiness` and
 * `homeComfort` are mood points; `settlements` and `range` are counts.
 */
export interface Modifiers {
  /** Food from farms. */
  readonly farmYield: number;
  /** Wild food from foraging. */
  readonly forageYield: number;
  /** Timber, stone and firewood from gathering. */
  readonly gatherYield: number;
  /** Tools from each workshop batch. */
  readonly craftOutput: number;
  /** Knowledge from scholars and learning by doing. */
  readonly knowledge: number;
  /** Construction labour. */
  readonly buildSpeed: number;
  /** Food spoiling in store (negative = less). */
  readonly spoilage: number;
  /** How fast skills improve with practice. */
  readonly skillGain: number;
  /** Firewood burned per home (negative = less). */
  readonly fuelUse: number;
  /** Mood points for people living in a house. */
  readonly homeComfort: number;
  /** Mood points for everyone. */
  readonly happiness: number;
  /** Tax rate tolerated before people resent it. */
  readonly taxTolerance: number;
  /** Market toll (negative = lower). */
  readonly tradeToll: number;
  /** Merchants allowed on the road. */
  readonly merchants: number;
  /** Materials and gold for road works (negative = cheaper). */
  readonly roadCost: number;
  /** Extra settlements the realm can govern. */
  readonly settlements: number;
  /** Extra tiles an expedition may travel. */
  readonly range: number;
}

export const NO_MODIFIERS: Modifiers = {
  farmYield: 0,
  forageYield: 0,
  gatherYield: 0,
  craftOutput: 0,
  knowledge: 0,
  buildSpeed: 0,
  spoilage: 0,
  skillGain: 0,
  fuelUse: 0,
  homeComfort: 0,
  happiness: 0,
  taxTolerance: 0,
  tradeToll: 0,
  merchants: 0,
  roadCost: 0,
  settlements: 0,
  range: 0,
};

export type TechId =
  | 'foraging_lore'
  | 'field_clearing'
  | 'stone_tools'
  | 'pottery'
  | 'oral_tradition'
  | 'hunting'
  | 'crop_rotation'
  | 'raised_granaries'
  | 'improved_tools'
  | 'timber_framing'
  | 'stone_walls'
  | 'specialisation'
  | 'writing'
  | 'bridge_building'
  | 'livestock'
  | 'milling'
  | 'coinage'
  | 'marketplace'
  | 'road_building'
  | 'guilds'
  | 'bookkeeping'
  | 'town_charters'
  | 'advanced_engineering'
  | 'regional_administration'
  | 'fortifications'
  | 'castles'
  | 'professional_guards'
  | 'hospitals'
  | 'schools'
  | 'advanced_manufacturing'
  | 'grand_infrastructure'
  | 'advanced_commerce'
  | 'imperial_governance'
  | 'universities'
  | 'cultural_institutions'
  | 'diplomacy';

export interface TechDef {
  readonly id: TechId;
  readonly name: string;
  readonly age: AgeId;
  readonly category: TechCategory;
  /** Knowledge needed. */
  readonly cost: number;
  readonly requires: readonly TechId[];
  /** What it does, in a sentence. */
  readonly benefit: string;
  readonly effects?: Partial<Modifiers>;
  /** Policies and systems it switches on. */
  readonly features?: readonly Feature[];
  /** Buildings it lets planners build. */
  readonly buildings?: readonly BuildingType[];
  /** Highest road level road works may reach once known. */
  readonly roadLevel?: number;
  /** Not in the game yet (shown, not researchable): why. */
  readonly planned?: string;
}

export const TECHNOLOGIES: readonly TechDef[] = [
  // ── Age I — Settlement ──────────────────────────────────────────────────
  { id: 'foraging_lore', name: 'Foraging lore', age: 'settlement', category: 'agriculture', cost: 30, requires: [], benefit: 'Gatherers know where berries, roots and nuts are: +20 % wild food.', effects: { forageYield: 0.2 } },
  { id: 'field_clearing', name: 'Field clearing', age: 'settlement', category: 'agriculture', cost: 40, requires: [], benefit: 'Stones cleared and stumps burned out of the fields: +10 % farm yields.', effects: { farmYield: 0.1 } },
  { id: 'stone_tools', name: 'Polished stone tools', age: 'settlement', category: 'industry', cost: 35, requires: [], benefit: 'Sharper axes and picks: +10 % timber, stone and firewood per trip.', effects: { gatherYield: 0.1 } },
  { id: 'pottery', name: 'Pottery', age: 'settlement', category: 'civic', cost: 35, requires: [], benefit: 'Sealed jars keep food: 25 % less spoils in store.', effects: { spoilage: -0.25 } },
  { id: 'oral_tradition', name: 'Oral tradition', age: 'settlement', category: 'learning', cost: 30, requires: [], benefit: 'Elders teach what they know: +20 % knowledge.', effects: { knowledge: 0.2 } },
  { id: 'hunting', name: 'Hunting', age: 'settlement', category: 'agriculture', cost: 40, requires: [], benefit: 'Hunting parties bring in meat and hides.', planned: 'Citizens hunt from the start without this technology; hides and better weapons are not in the game yet.' },

  // ── Age II — Agricultural ───────────────────────────────────────────────
  { id: 'crop_rotation', name: 'Crop rotation', age: 'agricultural', category: 'agriculture', cost: 80, requires: ['field_clearing'], benefit: 'Fields rest in turn and recover: +20 % farm yields.', effects: { farmYield: 0.2 } },
  { id: 'raised_granaries', name: 'Raised granaries', age: 'agricultural', category: 'agriculture', cost: 60, requires: ['pottery'], benefit: 'Granaries on stilts: dry, vermin-proof stores that protect most of the harvest from spoiling.', buildings: ['granary'] },
  { id: 'improved_tools', name: 'Improved tools', age: 'agricultural', category: 'industry', cost: 70, requires: ['stone_tools'], benefit: 'Workshops turn timber and stone into tools that speed every job by up to 25 %. Unlocks the Industry policy.', buildings: ['workshop'], features: ['industry'] },
  { id: 'timber_framing', name: 'Improved housing', age: 'agricultural', category: 'civic', cost: 70, requires: [], benefit: 'Timber-framed, daubed houses: 25 % less firewood per home and +4 happiness for those living in a house.', effects: { fuelUse: -0.25, homeComfort: 4 } },
  { id: 'stone_walls', name: 'Stone wall construction', age: 'agricultural', category: 'engineering', cost: 65, requires: ['stone_tools'], benefit: 'Build stone walls with 20 health per section.', buildings: ['wall'] },
  { id: 'specialisation', name: 'Specialised workers', age: 'agricultural', category: 'civic', cost: 80, requires: ['improved_tools'], benefit: 'People settle into trades and master them: skills improve 50 % faster.', effects: { skillGain: 0.5 } },
  { id: 'writing', name: 'Writing', age: 'agricultural', category: 'learning', cost: 60, requires: ['oral_tradition'], benefit: 'Scribes keep records: the planner can build a scriptorium for two more scholars.', buildings: ['scriptorium'] },
  { id: 'bridge_building', name: 'Bridge building', age: 'agricultural', category: 'engineering', cost: 70, requires: ['stone_tools'], benefit: 'Timber bridges over busy fords: dry crossings, faster journeys and no floods closing the way.', features: ['bridges'] },
  { id: 'livestock', name: 'Livestock', age: 'agricultural', category: 'agriculture', cost: 80, requires: ['field_clearing'], benefit: 'Herds for meat, milk, wool and manure.', planned: 'Ranches need no technology (citizens pen wild sheep and goats from the start); milk, wool, manure and breeding are not in the game yet.' },
  { id: 'milling', name: 'Mills', age: 'agricultural', category: 'agriculture', cost: 90, requires: ['crop_rotation'], benefit: 'Water and wind mills grind grain into flour for bread.', planned: 'Production chains (grain, flour, bread) are not in the game yet.' },

  // ── Age III — Commercial ────────────────────────────────────────────────
  { id: 'coinage', name: 'Currency', age: 'commercial', category: 'commerce', cost: 120, requires: ['writing'], benefit: 'Minted coin: settlements keep treasuries and the Taxation policy raises revenue.', features: ['taxation'] },
  { id: 'marketplace', name: 'Markets and merchants', age: 'commercial', category: 'commerce', cost: 150, requires: ['coinage'], benefit: 'Market squares, carts and merchants: settlements trade surpluses along routes. Unlocks the Trade policy.', buildings: ['market'], features: ['trade'] },
  { id: 'road_building', name: 'Improved roads', age: 'commercial', category: 'engineering', cost: 130, requires: ['bridge_building'], benefit: 'Gravelled, drained roads on busy ways: 45 % quicker than open ground.', roadLevel: 3 },
  { id: 'guilds', name: 'Advanced workshops', age: 'commercial', category: 'industry', cost: 140, requires: ['improved_tools', 'specialisation'], benefit: 'Guild masters and apprentices: +40 % tools from every workshop batch.', effects: { craftOutput: 0.4 } },
  { id: 'bookkeeping', name: 'Bookkeeping', age: 'commercial', category: 'commerce', cost: 110, requires: ['coinage'], benefit: 'Fair, written accounts: people tolerate 4 points more tax.', effects: { taxTolerance: 0.04 } },
  { id: 'town_charters', name: 'Settlement charters', age: 'commercial', category: 'civic', cost: 140, requires: ['writing'], benefit: 'Chartered towns: the realm can govern three more settlements, and expeditions may travel 60 tiles further.', effects: { settlements: 3, range: 60 } },

  // ── Age IV — Kingdom ────────────────────────────────────────────────────
  { id: 'advanced_engineering', name: 'Advanced engineering', age: 'kingdom', category: 'engineering', cost: 300, requires: ['road_building'], benefit: 'Cranes, mortar and surveyors: paved roads and 20 % faster construction.', roadLevel: 4, effects: { buildSpeed: 0.2 } },
  { id: 'regional_administration', name: 'Regional administration', age: 'kingdom', category: 'civic', cost: 300, requires: ['town_charters', 'bookkeeping'], benefit: 'Reeves and shires: four more settlements, and 3 points more tax tolerated.', effects: { settlements: 4, taxTolerance: 0.03 } },
  { id: 'fortifications', name: 'Fortifications', age: 'kingdom', category: 'engineering', cost: 250, requires: ['advanced_engineering'], benefit: 'Advanced gatehouses and larger fortifications.', planned: 'Advanced gatehouses and larger fortifications are planned.' },
  { id: 'castles', name: 'Castles', age: 'kingdom', category: 'engineering', cost: 350, requires: ['fortifications'], benefit: 'Stone keeps that anchor a region.', planned: 'Security and defence are not in the game yet.' },
  { id: 'professional_guards', name: 'Professional guards', age: 'kingdom', category: 'civic', cost: 250, requires: ['regional_administration'], benefit: 'Paid watchmen keep the peace; enables the Defence policy.', planned: 'Security and the Defence policy are not in the game yet.' },
  { id: 'hospitals', name: 'Hospitals', age: 'kingdom', category: 'civic', cost: 280, requires: ['writing'], benefit: 'Infirmaries where the sick recover faster.', planned: 'Healthcare buildings are not in the game yet.' },
  { id: 'schools', name: 'Schools', age: 'kingdom', category: 'learning', cost: 280, requires: ['writing'], benefit: 'Children learn letters and trades.', planned: 'Education is not in the game yet.' },

  // ── Age V — Imperial ────────────────────────────────────────────────────
  { id: 'advanced_manufacturing', name: 'Advanced manufacturing', age: 'imperial', category: 'industry', cost: 600, requires: ['guilds', 'advanced_engineering'], benefit: 'Water-powered hammers and division of labour: +60 % tools per batch and +15 % gathering.', effects: { craftOutput: 0.6, gatherYield: 0.15 } },
  { id: 'grand_infrastructure', name: 'Large-scale infrastructure', age: 'imperial', category: 'engineering', cost: 600, requires: ['advanced_engineering'], benefit: 'Organised public works: road works cost 40 % less and building is 10 % faster.', effects: { roadCost: -0.4, buildSpeed: 0.1 } },
  { id: 'advanced_commerce', name: 'Advanced commerce', age: 'imperial', category: 'commerce', cost: 600, requires: ['marketplace', 'regional_administration'], benefit: 'Letters of credit and trading houses: market tolls halved and 50 % more merchants on the road.', effects: { tradeToll: -0.5, merchants: 0.5 } },
  { id: 'imperial_governance', name: 'Advanced regional governance', age: 'imperial', category: 'civic', cost: 700, requires: ['regional_administration'], benefit: 'Provinces and governors: six more settlements and 4 points more tax tolerated.', effects: { settlements: 6, taxTolerance: 0.04 } },
  { id: 'universities', name: 'Universities', age: 'imperial', category: 'learning', cost: 650, requires: ['schools'], benefit: 'Colleges of scholars advance every field.', planned: 'Universities depend on schools, which are not in the game yet.' },
  { id: 'cultural_institutions', name: 'Cultural institutions', age: 'imperial', category: 'civic', cost: 550, requires: ['imperial_governance'], benefit: 'Theatres, festivals and patronage of the arts.', planned: 'Culture is not in the game yet.' },
  { id: 'diplomacy', name: 'Diplomacy', age: 'imperial', category: 'civic', cost: 550, requires: ['imperial_governance'], benefit: 'Envoys and treaties with other realms.', planned: 'There are no other realms yet.' },
];

export type CharterId =
  | 'open_fields'
  | 'craft_villages'
  | 'free_markets'
  | 'guild_charters'
  | 'crown_administration'
  | 'chartered_towns'
  | 'imperial_bureaucracy'
  | 'patronage_of_learning';

export interface CharterDef {
  readonly id: CharterId;
  readonly name: string;
  readonly age: AgeId;
  readonly description: string;
  /** The trade-off, plainly. */
  readonly gains: string;
  readonly costs: string;
  readonly effects: Partial<Modifiers>;
}

export const CHARTERS: readonly CharterDef[] = [
  {
    id: 'open_fields',
    name: 'Open fields',
    age: 'agricultural',
    description: 'Enclose the commons and plough them: the realm lives by its farms.',
    gains: '+15 % farm yields',
    costs: '−30 % wild food (the commons are under the plough)',
    effects: { farmYield: 0.15, forageYield: -0.3 },
  },
  {
    id: 'craft_villages',
    name: 'Craft villages',
    age: 'agricultural',
    description: 'Keep the commons and the woods; families hand their crafts down.',
    gains: '+10 % timber, stone and firewood; skills improve 30 % faster',
    costs: '−5 % farm yields',
    effects: { gatherYield: 0.1, skillGain: 0.3, farmYield: -0.05 },
  },
  {
    id: 'free_markets',
    name: 'Free markets',
    age: 'commercial',
    description: 'No tolls at the market gate and no limit on carts.',
    gains: 'no market tolls; 50 % more merchants on the road',
    costs: 'people tolerate 4 points less tax',
    effects: { tradeToll: -1, merchants: 0.5, taxTolerance: -0.04 },
  },
  {
    id: 'guild_charters',
    name: 'Guild charters',
    age: 'commercial',
    description: 'Guilds govern the crafts and keep their secrets in writing.',
    gains: '+30 % tools per batch; +15 % knowledge',
    costs: '30 % fewer merchants (guilds guard their markets)',
    effects: { craftOutput: 0.3, knowledge: 0.15, merchants: -0.3 },
  },
  {
    id: 'crown_administration',
    name: 'Crown administration',
    age: 'kingdom',
    description: 'Royal officers collect and judge in every settlement.',
    gains: 'people tolerate 6 points more tax',
    costs: '−2 happiness everywhere',
    effects: { taxTolerance: 0.06, happiness: -2 },
  },
  {
    id: 'chartered_towns',
    name: 'Chartered towns',
    age: 'kingdom',
    description: 'Towns govern themselves under royal charter.',
    gains: '+3 happiness; 10 % faster construction',
    costs: 'people tolerate 2 points less tax',
    effects: { happiness: 3, buildSpeed: 0.1, taxTolerance: -0.02 },
  },
  {
    id: 'imperial_bureaucracy',
    name: 'Imperial bureaucracy',
    age: 'imperial',
    description: 'A civil service that reaches every province.',
    gains: 'four more settlements; 5 points more tax tolerated',
    costs: '−10 % knowledge (scholars become clerks)',
    effects: { settlements: 4, taxTolerance: 0.05, knowledge: -0.1 },
  },
  {
    id: 'patronage_of_learning',
    name: 'Patronage of learning',
    age: 'imperial',
    description: 'The crown endows scholars, libraries and the arts.',
    gains: '+40 % knowledge; +2 happiness',
    costs: 'people tolerate 3 points less tax (patronage is paid for)',
    effects: { knowledge: 0.4, happiness: 2, taxTolerance: -0.03 },
  },
];

export const AGES: readonly AgeDef[] = [
  {
    id: 'settlement',
    number: 1,
    numeral: 'I',
    name: 'Settlement Age',
    focus: 'Survival and permanent settlement',
    description: 'A handful of families make a permanent home: shelter, food, water, firewood and a common store. Elders keep what is known.',
    requirements: [],
    unlocks: [
      { name: 'Gathering and foraging', tech: null },
      { name: 'Hunting', tech: 'hunting', planned: 'No wildlife yet' },
      { name: 'Basic farming', tech: null },
      { name: 'Wooden housing', tech: null },
      { name: 'Communal storage (hall and warehouses)', tech: null },
      { name: 'Wells', tech: null },
      { name: 'Timber, stone and firewood gathering', tech: null },
      { name: 'Footpaths and dirt roads', tech: null },
      { name: 'Fences, gates and defensive towers', tech: null },
      { name: 'Scholars at the communal hall', tech: null },
    ],
    maxSettlements: 2,
    charters: [],
  },
  {
    id: 'agricultural',
    number: 2,
    numeral: 'II',
    name: 'Agricultural Age',
    focus: 'Food security and population growth',
    description: 'Settled farming feeds more mouths. Tools, granaries, better houses and the first written records.',
    requirements: [
      { kind: 'population', target: 22, label: '22 people in the realm' },
      { kind: 'food_days', target: 6, label: '6 days of food in store' },
      { kind: 'stability', target: 55, label: 'Stability of 55' },
      { kind: 'knowledge', target: 100, label: '100 knowledge gathered' },
      { kind: 'technologies', target: 2, label: '2 Settlement Age technologies' },
      { kind: 'infrastructure', target: 15, level: 1, label: '15 tiles of footpath or better' },
    ],
    unlocks: [
      { name: 'Livestock', tech: 'livestock', planned: 'No animals yet' },
      { name: 'Crop rotation', tech: 'crop_rotation' },
      { name: 'Mills', tech: 'milling', planned: 'No production chains yet' },
      { name: 'Granaries', tech: 'raised_granaries' },
      { name: 'Improved tools (workshops)', tech: 'improved_tools' },
      { name: 'Improved housing', tech: 'timber_framing' },
      { name: 'Stone walls', tech: 'stone_walls' },
      { name: 'Specialised workers', tech: 'specialisation' },
      { name: 'Writing and the scriptorium', tech: 'writing' },
      { name: 'Bridges', tech: 'bridge_building' },
    ],
    maxSettlements: 3,
    charters: ['open_fields', 'craft_villages'],
  },
  {
    id: 'commercial',
    number: 3,
    numeral: 'III',
    name: 'Commercial Age',
    focus: 'Economic specialisation and regional expansion',
    description: 'Coin, markets and merchants tie settlements together; each does what its land does best and trades for the rest.',
    requirements: [
      { kind: 'population', target: 55, label: '55 people in the realm' },
      { kind: 'food_days', target: 8, label: '8 days of food in store' },
      { kind: 'output', target: 70, label: '70 goods produced a day' },
      { kind: 'stability', target: 60, label: 'Stability of 60' },
      { kind: 'knowledge', target: 450, label: '450 knowledge gathered' },
      { kind: 'technologies', target: 4, label: '4 Agricultural Age technologies' },
      { kind: 'infrastructure', target: 25, level: 2, label: '25 tiles of dirt road or better' },
    ],
    unlocks: [
      { name: 'Currency and treasuries', tech: 'coinage' },
      { name: 'Taxation', tech: 'coinage' },
      { name: 'Markets', tech: 'marketplace' },
      { name: 'Merchants and trade routes', tech: 'marketplace' },
      { name: 'Improved roads', tech: 'road_building' },
      { name: 'Advanced workshops', tech: 'guilds' },
      { name: 'Expanded settlement founding', tech: 'town_charters' },
    ],
    maxSettlements: 3,
    charters: ['free_markets', 'guild_charters'],
  },
  {
    id: 'kingdom',
    number: 4,
    numeral: 'IV',
    name: 'Kingdom Age',
    focus: 'Administration, security and public services',
    description: 'A kingdom governs its regions: administrators, engineers, and in time castles, guards, hospitals and schools.',
    requirements: [
      { kind: 'population', target: 120, label: '120 people in the realm' },
      { kind: 'food_days', target: 10, label: '10 days of food in store' },
      { kind: 'output', target: 180, label: '180 goods produced a day' },
      { kind: 'stability', target: 65, label: 'Stability of 65' },
      { kind: 'knowledge', target: 1500, label: '1,500 knowledge gathered' },
      { kind: 'technologies', target: 4, label: '4 Commercial Age technologies' },
      { kind: 'infrastructure', target: 30, level: 3, label: '30 tiles of improved road or better' },
      { kind: 'settlements', target: 3, label: '3 settlements' },
    ],
    unlocks: [
      { name: 'Castles', tech: 'castles', planned: 'No defence yet' },
      { name: 'Fortifications', tech: 'fortifications', planned: 'No defence yet' },
      { name: 'Professional guards', tech: 'professional_guards', planned: 'No security yet' },
      { name: 'Hospitals', tech: 'hospitals', planned: 'No healthcare buildings yet' },
      { name: 'Schools', tech: 'schools', planned: 'No education yet' },
      { name: 'Regional administration', tech: 'regional_administration' },
      { name: 'Advanced engineering and paved roads', tech: 'advanced_engineering' },
    ],
    maxSettlements: 5,
    charters: ['crown_administration', 'chartered_towns'],
  },
  {
    id: 'imperial',
    number: 5,
    numeral: 'V',
    name: 'Imperial Age',
    focus: 'Large-scale civilisation management',
    description: 'Provinces, manufacturing and great public works; a realm that runs on institutions rather than people.',
    requirements: [
      { kind: 'population', target: 250, label: '250 people in the realm' },
      { kind: 'food_days', target: 10, label: '10 days of food in store' },
      { kind: 'output', target: 400, label: '400 goods produced a day' },
      { kind: 'stability', target: 70, label: 'Stability of 70' },
      { kind: 'knowledge', target: 4000, label: '4,000 knowledge gathered' },
      { kind: 'technologies', target: 2, label: '2 Kingdom Age technologies' },
      { kind: 'infrastructure', target: 40, level: 4, label: '40 tiles of paved road' },
      { kind: 'settlements', target: 5, label: '5 settlements' },
    ],
    unlocks: [
      { name: 'Universities', tech: 'universities', planned: 'Needs schools' },
      { name: 'Advanced manufacturing', tech: 'advanced_manufacturing' },
      { name: 'Large-scale infrastructure', tech: 'grand_infrastructure' },
      { name: 'Advanced commerce', tech: 'advanced_commerce' },
      { name: 'Cultural institutions', tech: 'cultural_institutions', planned: 'No culture yet' },
      { name: 'Diplomacy', tech: 'diplomacy', planned: 'No other realms yet' },
      { name: 'Advanced regional governance', tech: 'imperial_governance' },
    ],
    maxSettlements: 8,
    charters: ['imperial_bureaucracy', 'patronage_of_learning'],
  },
];

/** Research and knowledge. */
export const RESEARCH = {
  /** Knowledge per good produced across the realm (learning by doing), per day. */
  LEARNING_BY_DOING: 0.02,
  /** Smoothing of the daily knowledge rate shown in reports. */
  EMA_DAYS: 5,
  /** AI demand for study while a technology is being researched / when nothing is left to research. */
  STUDY_DEMAND: 0.5,
  STUDY_DEMAND_IDLE: 0.08,
  /** Research choice: score = policy weight / cost ^ COST_EXPONENT. */
  COST_EXPONENT: 0.5,
  /** Highest road level known before any engineering (dirt road). */
  BASE_ROAD_LEVEL: 2,
} as const;
