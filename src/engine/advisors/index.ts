/**
 * Government advisors: a rule-based council that watches the settlement and
 * explains what is going wrong — and why — with a recommendation the player
 * can act on through policy.
 *
 * Each rule looks at the current state and either raises a concern or stays
 * silent. To avoid nagging:
 *   · rules use hysteresis (a concern raised at one threshold is only
 *     withdrawn at a safer one, `active` tells the rule which applies);
 *   · a withdrawn concern can't be raised again for ADVISORS.COOLDOWN_DAYS;
 *   · the player can dismiss a concern, silencing it for ADVISORS.SNOOZE_DAYS;
 *   · concerns are reviewed every ADVISORS.INTERVAL_TICKS, not every tick,
 *     and the panel shows only the most severe few.
 */
import { AGES, readyForNextAge, requirementStatus, unlockedFeatures } from '../progress';
import { EMERGENCY_DEFS, HAZARD, HAZARD_DEFS, HAZARD_IDS, emergencyBlocked, type EmergencyId, type HazardCategory, type HazardId } from '../hazards';
import { BUILDING_DEFS } from '../buildings';
import { dailyFuelNeed, occupiedDwellings } from '../climate';
import { ADVISORS, CLIMATE, EXPANSION, FUEL, HUNTING, PRODUCTION, TASKS, TIME } from '../config/balance';
import { ALL_SPECIES, gameNear, SPECIES_NAMES } from '../wildlife';
import { exploredFraction } from '../exploration';
import { ResourceType } from '../resources';
import { tickToCalendar } from '../core/calendar';
import type { SimServices, SimSystem, SimulationState, TickContext, WorldAnalysis } from '../core/types';
import {
  availableGood,
  emptyHouses,
  isFamilyHousehold,
  isHouse,
  settlementCapacity,
  waterCapacity,
} from '../economy';
import { POLICY_DEFS, policyShares, type PolicyId } from '../policies';
import { birthConditions } from '../population';
import { dailyFoodNeed, type SettlementMetrics } from '../wellbeing/metrics';

export type AdvisorRole = 'steward' | 'reeve' | 'master_builder' | 'physician' | 'chancellor';

export const ADVISOR_INFO: Readonly<Record<AdvisorRole, { name: string; remit: string }>> = {
  steward: { name: 'Steward', remit: 'Food, stores and fuel' },
  reeve: { name: 'Reeve', remit: 'Households, housing and the people' },
  master_builder: { name: 'Master Builder', remit: 'Construction, materials and storage' },
  physician: { name: 'Physician', remit: 'Health, water and warmth' },
  chancellor: { name: 'Chancellor', remit: 'Policy, work and stability' },
};

export type AdviceSeverity = 'info' | 'warning' | 'critical';

export interface Advice {
  /** Concern id: the rule id for the capital, `rule@settlement` for other settlements. */
  readonly id: string;
  /** The rule that raised it. */
  readonly ruleId: string;
  /** Settlement it concerns. */
  readonly settlementId: number;
  readonly settlementName: string;
  readonly advisor: AdvisorRole;
  readonly severity: AdviceSeverity;
  readonly title: string;
  /** Why it is happening, with the numbers behind it. */
  readonly why: string;
  /** What the council could do about it. */
  readonly recommendation: string;
  /** Policy the recommendation points at, if any (the panel links to it). */
  readonly policy: PolicyId | null;
  /** Emergency measure the recommendation points at, if any (the Hazards panel links to it). */
  readonly emergency?: EmergencyId;
  /** When the concern was first raised (this time round). */
  readonly since: number;
}

export interface AdvisorState {
  active: Advice[];
  /** Rule id → tick before which it may not be raised again. */
  readonly cooldownUntil: Record<string, number>;
  /** Rule id → tick until which the player has silenced it. */
  readonly snoozedUntil: Record<string, number>;
}

export function createAdvisorState(): AdvisorState {
  return { active: [], cooldownUntil: {}, snoozedUntil: {} };
}

/** Everything the rules read, computed once per review. */
export interface AdvisorInputs {
  readonly state: SimulationState;
  readonly analysis: WorldAnalysis;
  readonly tick: number;
  readonly settlementId: number;
  readonly m: SettlementMetrics;
  readonly season: number;
  /** Days left in the current season. */
  readonly daysLeftInSeason: number;
  readonly shares: Record<PolicyId, number>;
  /** Share of the realm explored. */
  readonly exploredShare: number;
}

type Concern = Omit<Advice, 'id' | 'ruleId' | 'settlementId' | 'settlementName' | 'since'>;

interface Rule {
  readonly id: string;
  check(i: AdvisorInputs, active: boolean): Concern | null;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const n0 = (v: number): string => `${Math.round(v)}`;

function policyName(id: PolicyId): string {
  return POLICY_DEFS.find((d) => d.id === id)?.name ?? id;
}

function shareText(i: AdvisorInputs, id: PolicyId): string {
  return `${policyName(id)} currently holds ${pct(i.shares[id])} of the council's priorities`;
}

/** Food produced / consumed / spoiled yesterday. */
function yesterdayFood(i: AdvisorInputs): { produced: number; eaten: number; spoiled: number } {
  const y = i.state.settlements.find((s) => s.id === i.settlementId)?.ledger.yesterday;
  return { produced: y?.produced.food ?? 0, eaten: (y?.consumed.food ?? 0) - (y?.spoiled.food ?? 0), spoiled: y?.spoiled.food ?? 0 };
}

/** " Game is near: …" when huntable animals keep within reach of the settlement, else "". */
function gameHint(i: AdvisorInputs): string {
  const s = i.state.settlements.find((x) => x.id === i.settlementId);
  if (!s) return '';
  const near = gameNear(i.state, s.center.x, s.center.y, HUNTING.ADVICE_RADIUS);
  const parts = ALL_SPECIES.filter((sp) => near[sp] > 0).map((sp) => `${near[sp]} ${SPECIES_NAMES[sp]}${sp === 'rabbit' && near[sp] > 1 ? 's' : ''}`);
  if (parts.length === 0) return '';
  return ` Game is near (${parts.join(', ')} within ${HUNTING.ADVICE_RADIUS} tiles): with Food production high, hunters will bring it in.`;
}

const DAYS_PER_SEASON = TIME.DAYS_PER_SEASON;

// ── Rules ──────────────────────────────────────────────────────────────────

const RULES: readonly Rule[] = [
  {
    // Stores won't last until spring.
    id: 'food-winter',
    check(i, active) {
      if (i.season === 3) return null; // during winter the immediate-food rule takes over
      const s = i.state.settlements.find((x) => x.id === i.settlementId);
      if (!s) return null;
      const need = dailyFoodNeed(i.state, i.settlementId);
      const history = s.metrics.history.slice(-ADVISORS.FORECAST_DAYS);
      if (history.length < 3) return null; // too early to forecast
      const produced = history.reduce((n, h) => n + h.foodProduced, 0) / history.length;
      const daysBeforeWinter = i.daysLeftInSeason + (2 - i.season) * DAYS_PER_SEASON;
      const winterNeed = need * DAYS_PER_SEASON * (CLIMATE.SEASON_HUNGER[3] as number);
      const winterHarvest = produced * (PRODUCTION.FARM_SEASON[3] as number) * DAYS_PER_SEASON;
      const atWinter = s.stockpile.food + (produced - need) * daysBeforeWinter;
      const atSpring = atWinter + winterHarvest - winterNeed;
      // Hysteresis: raised when a few days short, withdrawn with a few days to spare.
      if (atSpring >= (active ? need * 3 : -need * 2)) return null;
      const runsOut = atWinter <= 0 ? 'before winter even begins' : `around day ${Math.max(1, Math.min(10, Math.ceil(atWinter / Math.max(0.1, (winterNeed - winterHarvest) / DAYS_PER_SEASON))))} of winter`;
      return {
        advisor: 'steward',
        severity: i.season === 2 ? 'critical' : 'warning',
        title: 'Food reserves may not last through winter',
        why:
          `The stores hold ${n0(s.stockpile.food)} food. The fields and foragers have brought in about ${n0(produced)} a day lately, against ${n0(need)} eaten, ` +
          `and winter fields yield only a quarter of the summer crop while wild food stops regrowing. ` +
          `At this pace the stores run out ${runsOut}, about ${n0(Math.max(0, -atSpring) / Math.max(1, need))} days short of spring.`,
        recommendation:
          `Raise Food production so more hands work the fields and forage before the frost (${shareText(i, 'food_production')}). ` +
          `More farms (B, the build catalog) and a granary to keep the harvest from spoiling would help too.` +
          gameHint(i),
        policy: 'food_production',
      };
    },
  },
  {
    // Running out now.
    id: 'food-now',
    check(i, active) {
      const days = i.m.foodDays;
      if (days >= (active ? 5 : 3)) return null;
      const need = dailyFoodNeed(i.state, i.settlementId);
      const { produced, spoiled } = yesterdayFood(i);
      return {
        advisor: 'steward',
        severity: days < 1 ? 'critical' : 'warning',
        title: days < 1 ? 'The food stores are empty' : `Food for only ${days.toFixed(1)} days`,
        why:
          `${i.m.population} people eat about ${n0(need)} food a day; yesterday the fields and foragers brought in ${n0(produced)}` +
          (spoiled > 1 ? ` and ${n0(spoiled)} spoiled in store` : '') +
          `. ${i.season === 3 ? 'In winter the fields are nearly fallow.' : 'Production is not keeping up with consumption.'}`,
        recommendation: `Make food the council's first priority until the stores recover (${shareText(i, 'food_production')}).` + gameHint(i),
        policy: 'food_production',
      };
    },
  },
  {
    // Firewood for the winter.
    id: 'firewood',
    check(i, active) {
      const s = i.state.settlements.find((x) => x.id === i.settlementId);
      if (!s) return null;
      const homes = occupiedDwellings(i.state, i.settlementId);
      if (i.season === 3 || i.m.warmth < 0.9) {
        if (i.m.warmth >= (active ? 0.95 : 0.8)) return null;
        return {
          advisor: 'physician',
          severity: i.m.warmth < 0.5 ? 'critical' : 'warning',
          title: 'Homes are going cold',
          why:
            `${homes} homes need ${n0(dailyFuelNeed(i.state, i.settlementId, i.tick))} firewood a day, but only ${pct(i.m.warmth)} of it was there to burn. ` +
            `Cold people lose health, fall ill and are slower to warm up by an empty hearth.`,
          recommendation: `Raise Resource gathering so woodcutters collect firewood (${shareText(i, 'resource_gathering')}).`,
          policy: 'resource_gathering',
        };
      }
      if (i.season !== 2) return null;
      const winterNeed = homes * (FUEL.PER_HOME_PER_DAY[3] as number) * DAYS_PER_SEASON;
      const have = s.stockpile.firewood + Math.max(0, availableGood(i.state, i.settlementId, 'wood') - FUEL.WOOD_RESERVE);
      if (have >= winterNeed * (active ? 0.9 : 0.6)) return null;
      return {
        advisor: 'steward',
        severity: 'warning',
        title: 'Not enough firewood laid in for winter',
        why:
          `In winter each of the ${homes} homes burns about ${FUEL.PER_HOME_PER_DAY[3]} firewood a day — ${n0(winterNeed)} for the season — ` +
          `but the woodpile and spare timber hold ${n0(have)}.`,
        recommendation: `Raise Resource gathering this autumn so the woodpile is full before the frost (${shareText(i, 'resource_gathering')}).`,
        policy: 'resource_gathering',
      };
    },
  },
  {
    // Housing near its limit.
    id: 'housing',
    check(i, active) {
      const households = i.state.households.filter((h) => h.settlementId === i.settlementId);
      const inHall = households.filter((h) => !isHouse(i.state.buildings.find((b) => b.id === h.homeId)));
      const families = inHall.filter((h) => isFamilyHousehold(i.state, h)).length;
      const empty = emptyHouses(i.state, i.settlementId).length;
      const underway = i.state.buildings.filter((b) => b.settlementId === i.settlementId && b.type === 'house' && b.stage !== 'operating').length;
      const pressure = inHall.length - empty - underway;
      if (active ? inHall.length === 0 : pressure <= 0 || inHall.length < 2) return null;
      const people = inHall.reduce((n, h) => n + h.memberIds.length, 0);
      return {
        advisor: 'reeve',
        severity: families > 0 ? 'warning' : 'info',
        title: 'Housing capacity is approaching its limit',
        why:
          `${inHall.length} households (${people} people${families > 0 ? `, including ${families} families` : ''}) shelter in the communal hall, ` +
          `with ${underway} houses under way and ${empty} standing empty. ` +
          `Families in the hall cannot have children, newcomers only come to a free house, and a crowded hall spreads illness.`,
        recommendation:
          `Order more houses from the build catalog (B), and raise Housing & construction so more hands raise them (${shareText(i, 'housing_construction')}). Keep timber and stone coming.`,
        policy: 'housing_construction',
      };
    },
  },
  {
    // Construction starved of timber or stone.
    id: 'materials',
    check(i, active) {
      const waiting = i.state.buildings.filter(
        (b) => b.settlementId === i.settlementId && b.stage === 'planned' && i.tick - b.plannedTick > (active ? 0 : TIME.TICKS_PER_DAY / 2),
      );
      if (waiting.length === 0) return null;
      const wood = waiting.reduce((n, b) => n + (b.construction?.required.wood ?? 0), 0);
      const stone = waiting.reduce((n, b) => n + (b.construction?.required.stone ?? 0), 0);
      const freeWood = availableGood(i.state, i.settlementId, 'wood');
      const freeStone = availableGood(i.state, i.settlementId, 'stone');
      const shortWood = wood > freeWood;
      const shortStone = stone > freeStone;
      if (!shortWood && !shortStone) return null;
      const y = i.state.settlements.find((s) => s.id === i.settlementId)?.ledger.yesterday;
      const material = shortWood && shortStone ? 'Timber and stone' : shortWood ? 'Timber' : 'Stone';
      const camp = shortWood ? 'lumber_camp' : 'quarry';
      const hasBase = i.state.buildings.some((b) => b.settlementId === i.settlementId && b.type === camp && b.stage === 'operating');
      return {
        advisor: 'master_builder',
        severity: waiting.length >= 2 ? 'warning' : 'info',
        title: `${material} production cannot meet construction demand`,
        why:
          `${waiting.length} planned ${waiting.length === 1 ? 'project waits' : 'projects wait'} for materials ` +
          `(${waiting.map((b) => BUILDING_DEFS[b.type].name.toLowerCase()).join(', ')}): they need ${n0(wood)} timber and ${n0(stone)} stone, ` +
          `but only ${n0(freeWood)} timber and ${n0(freeStone)} stone are free in store. ` +
          `Yesterday's gatherers brought in ${n0(y?.produced.wood ?? 0)} timber and ${n0(y?.produced.stone ?? 0)} stone. ` +
          `Building never starts until the whole bill is in store.`,
        recommendation:
          `Raise Resource gathering (${shareText(i, 'resource_gathering')}).` +
          (hasBase ? '' : ` A ${BUILDING_DEFS[camp].name.toLowerCase()} near the source would shorten every trip.`),
        policy: 'resource_gathering',
      };
    },
  },
  {
    // Poor health is holding growth back.
    id: 'health',
    check(i, active) {
      if (i.m.publicHealth >= (active ? 0.85 : 0.75)) return null;
      const causes: string[] = [];
      const water = waterCapacity(i.state, i.settlementId, i.analysis);
      if (water < i.m.population) causes.push(`water for only ${water} of ${i.m.population} people`);
      if (i.m.inHall > 12) causes.push(`${i.m.inHall} people crowded into the communal hall`);
      if (i.m.warmth < 0.9) causes.push(`cold homes (${pct(i.m.warmth)} of the firewood needed)`);
      if (i.m.foodDays < 3) causes.push('hunger');
      const sick = i.m.sick;
      return {
        advisor: 'physician',
        severity: i.m.publicHealth < 0.55 ? 'critical' : 'warning',
        title: 'Population growth is slowing due to poor health',
        why:
          `Public health stands at ${pct(i.m.publicHealth)} with ${sick} ${sick === 1 ? 'person' : 'people'} sick. ` +
          (causes.length > 0 ? `The main causes: ${causes.join(', ')}. ` : 'Illness is spreading among the old and the young. ') +
          `Fewer children are born to unwell parents (birth conditions ${pct(birthConditions(i.state, i.settlementId))}).`,
        recommendation:
          water < i.m.population
            ? `Build a well near the homes (B), and raise Infrastructure so it is dug sooner (${shareText(i, 'infrastructure')}).`
            : i.m.warmth < 0.9
              ? `Raise Resource gathering for firewood (${shareText(i, 'resource_gathering')}).`
              : `Order more houses (B) to end the crowding, and raise Housing & construction to get them built (${shareText(i, 'housing_construction')}).`,
        policy: water < i.m.population ? 'infrastructure' : i.m.warmth < 0.9 ? 'resource_gathering' : 'housing_construction',
      };
    },
  },
  {
    id: 'water',
    check(i, active) {
      if (i.m.waterCoverage >= (active ? 1 : 0.9)) return null;
      const water = waterCapacity(i.state, i.settlementId, i.analysis);
      return {
        advisor: 'physician',
        severity: i.m.waterCoverage < 0.7 ? 'critical' : 'warning',
        title: 'Water is running short',
        why: `The river and wells serve about ${water} people; ${i.m.population} live here. Short water makes people unhappy and raises the risk of illness.`,
        recommendation: `Build a well near the homes (B, the build catalog), and raise Infrastructure so it is dug sooner (${shareText(i, 'infrastructure')}).`,
        policy: 'infrastructure',
      };
    },
  },
  {
    // Suggest more agriculture when food is insecure and under-prioritised.
    id: 'agri-priority',
    check(i, active) {
      const share = i.shares.food_production;
      if (i.m.foodSecurity >= (active ? 0.6 : 0.45) || share >= 0.3) return null;
      return {
        advisor: 'chancellor',
        severity: 'info',
        title: 'Increasing agricultural priority may improve food security',
        why:
          `Food security is ${pct(i.m.foodSecurity)} (${i.m.foodDays} days of stores), yet ${shareText(i, 'food_production')}. ` +
          `Citizens choose work by these priorities, so the fields are short of hands.`,
        recommendation: 'Move Food production up relative to the other policies.',
        policy: 'food_production',
      };
    },
  },
  {
    id: 'storage',
    check(i, active) {
      const s = i.state.settlements.find((x) => x.id === i.settlementId);
      if (!s) return null;
      const cap = settlementCapacity(i.state, i.settlementId);
      const full = (['food', 'wood', 'stone', 'firewood'] as const).filter((g) => cap[g] > 0 && s.stockpile[g] >= cap[g] * (active ? 0.85 : 0.95));
      if (full.length === 0) return null;
      return {
        advisor: 'master_builder',
        severity: 'info',
        title: `Stores are full: ${full.join(', ')}`,
        why: `Storage holds ${full.map((g) => `${n0(s.stockpile[g])}/${cap[g]} ${g}`).join(', ')}. Anything more is wasted, and gatherers of those goods stand idle.`,
        recommendation: `Build a ${full.includes('food') ? 'granary' : 'warehouse'} (B, the build catalog); Housing & construction decides how soon it is raised (${shareText(i, 'housing_construction')}).`,
        policy: 'housing_construction',
      };
    },
  },
  {
    id: 'idle',
    check(i, active) {
      if (i.m.employment >= (active ? 0.75 : 0.6)) return null;
      return {
        advisor: 'chancellor',
        severity: 'info',
        title: 'Many hands stand idle',
        why: `Only ${pct(i.m.employment)} of working time went into useful work yesterday: the stores meet today's priorities, so people find nothing worth doing.`,
        recommendation: 'Shift emphasis towards what the settlement still lacks — construction, or stockpiling for winter.',
        policy: null,
      };
    },
  },
  {
    id: 'stability',
    check(i, active) {
      if (i.m.stability >= (active ? 55 : 45)) return null;
      const parts: Array<[string, number]> = [
        ['food security', i.m.foodSecurity],
        ['housing', i.m.housingAvailability],
        ['public health', i.m.publicHealth],
        ['happiness', i.m.happiness],
        ['warmth', i.m.warmth],
        ['water', i.m.waterCoverage],
      ];
      parts.sort((a, b) => a[1] - b[1]);
      const weakest = parts.slice(0, 2).map(([k, v]) => `${k} (${pct(v)})`);
      return {
        advisor: 'chancellor',
        severity: i.m.stability < 30 ? 'critical' : 'warning',
        title: 'The settlement is unsettled',
        why: `Stability has fallen to ${n0(i.m.stability)}, dragged down most by ${weakest.join(' and ')}. Below 55 no newcomers come; below 30 families start to leave.`,
        recommendation: 'Address the weakest of these first; the other advisors explain each.',
        policy: null,
      };
    },
  },
  {
    id: 'dependents',
    check(i, active) {
      const dependents = i.m.children + i.m.elders;
      const workers = i.m.adults;
      if (workers === 0 || dependents / workers < (active ? 0.6 : 0.8)) return null;
      return {
        advisor: 'reeve',
        severity: 'info',
        title: 'Many mouths, few hands',
        why: `${i.m.children} children and ${i.m.elders} elders depend on ${workers} working adults. Children don't work and elders work slowly, so each adult must provide for more.`,
        recommendation: 'Keep food production high until the children come of age.',
        policy: 'food_production',
      };
    },
  },
];

/** Known (explored) resource tiles of a type within the work radius of the hall. */
function knownNearby(i: AdvisorInputs, type: ResourceType): number {
  const { world, explored } = i.state;
  const hall = i.state.buildings.find((b) => b.id === i.state.settlements.find((s) => s.id === i.settlementId)?.storageBuildingId)?.access;
  if (!hall) return 0;
  const r = TASKS.WORK_RADIUS;
  let n = 0;
  for (let y = Math.max(0, hall.y - r); y <= Math.min(world.height - 1, hall.y + r); y++) {
    for (let x = Math.max(0, hall.x - r); x <= Math.min(world.width - 1, hall.x + r); x++) {
      if ((x - hall.x) ** 2 + (y - hall.y) ** 2 > r * r) continue;
      const t = y * world.width + x;
      if (explored[t] === 1 && world.resource[t] === type && (world.resourceAmount[t] as number) > 0) n++;
    }
  }
  return n;
}

const EXPLORATION_RULES: readonly Rule[] = [
  {
    // Building needs a material nobody has found nearby.
    id: 'explore-materials',
    check(i) {
      const waiting = i.state.buildings.filter((b) => b.settlementId === i.settlementId && b.stage === 'planned');
      // Plans the planner would not even make, for want of a material nobody knows where to find.
      const held = (i.state.planning.local[i.settlementId]?.needs ?? []).map((n) => n.blocked ?? '');
      const needStone = held.includes('No stone in store or known nearby') || waiting.some((b) => (b.construction?.required.stone ?? 0) > availableGood(i.state, i.settlementId, 'stone'));
      const needWood = held.includes('No timber in store or known nearby') || waiting.some((b) => (b.construction?.required.wood ?? 0) > availableGood(i.state, i.settlementId, 'wood'));
      const noStone = needStone && knownNearby(i, ResourceType.Stone) === 0;
      const noTimber = needWood && knownNearby(i, ResourceType.Timber) === 0;
      if (!noStone && !noTimber) return null;
      const what = noStone && noTimber ? 'stone or timber' : noStone ? 'stone' : 'timber';
      return {
        advisor: 'master_builder',
        severity: 'warning',
        title: `No ${what} is known within reach`,
        why:
          `Planned buildings need ${what}, but none has been found within ${TASKS.WORK_RADIUS} tiles of the hall — gatherers only work land the settlement knows ` +
          `(${pct(i.exploredShare)} of the realm charted so far).`,
        recommendation: `Raise Exploration so scouts search further afield (${shareText(i, 'exploration')}).`,
        policy: 'exploration',
      };
    },
  },
  {
    // The council wants farms but there's no fertile land known nearby.
    id: 'explore-farmland',
    check(i) {
      const blocked = (i.state.planning.local[i.settlementId]?.needs ?? []).find((n) => n.type === 'farm' && n.blocked === 'No suitable site found nearby');
      if (!blocked) return null;
      return {
        advisor: 'steward',
        severity: 'warning',
        title: 'No fertile land is known for new farms',
        why: `The settlement needs more farms (${blocked.reason}), but no fertile, open ground is known close enough to the hall to plough.`,
        recommendation: `Raise Exploration: scouts may find a fertile valley within reach (${shareText(i, 'exploration')}).`,
        policy: 'exploration',
      };
    },
  },
  {
    // A promising place for a new settlement has just been reported.
    id: 'explore-site',
    check(i, active) {
      const window = (active ? 4 : 3) * TIME.TICKS_PER_DAY;
      const site = [...i.state.discoveries.list]
        .reverse()
        .find((d) => d.kind === 'settlement_site' && d.shared && i.tick - (d.sharedTick ?? d.tick) < window);
      if (!site) return null;
      return {
        advisor: 'chancellor',
        severity: 'info',
        title: `A promising site for a new settlement: ${site.name}`,
        why:
          `Scouts report good ground, water and land around ${site.location.x}, ${site.location.y} (suitability ${site.detail}/100). ` +
          `The Suitability overlay (V) shows how the known land compares.`,
        recommendation: 'Plan a settlement there from the map or the Settlements panel when the realm is ready, or keep exploring for better places.',
        policy: 'exploration',
      };
    },
  },
  {
    // Exploration ignored while most of the region is still unknown.
    id: 'explore-neglected',
    check(i, active) {
      const share = i.shares.exploration;
      const known = i.exploredShare;
      if (i.tick < 10 * TIME.TICKS_PER_DAY || share >= (active ? 0.1 : 0.06) || known > 0.08) return null;
      return {
        advisor: 'chancellor',
        severity: 'info',
        title: 'The land beyond the settlement is unknown',
        why: `Only ${pct(known)} of the realm has been charted and ${shareText(i, 'exploration')}, so no scouts go out. Forests, stone, fertile valleys and better sites may lie just beyond sight.`,
        recommendation: 'Give Exploration some priority so scouts chart the surroundings.',
        policy: 'exploration',
      };
    },
  },
];

const SEVERITY_ORDER: Readonly<Record<AdviceSeverity, number>> = { critical: 0, warning: 1, info: 2 };

/** Exploration concerns that are the realm's, raised for the capital only. */
/** Expansion: when a settlement could found another, and expeditions in trouble. */
const EXPANSION_RULES: readonly Rule[] = [
  {
    id: 'expansion-ready',
    check(i, active) {
      if (i.state.expansion.colonies.length > 0 || i.tick < i.state.expansion.cooldownUntil) return null;
      const E = EXPANSION;
      const crowded = i.m.population >= E.MIN_POPULATION + (active ? 2 : 6);
      if (!crowded || i.m.stability < E.MIN_STABILITY || i.m.foodDays < 10 || i.season === 3) return null;
      const s = i.state.settlements.find((x) => x.id === i.settlementId);
      const sites = i.state.discoveries.list.filter((d) => d.kind === 'settlement_site' && d.shared).length;
      return {
        advisor: 'chancellor',
        severity: 'info',
        title: 'The realm could found a new settlement',
        why:
          `${s?.name ?? 'The settlement'} has ${i.m.population} people, ${Math.round(i.m.foodDays)} days of food and stability ${Math.round(i.m.stability)}. ` +
          (sites > 0 ? `Scouts know ${sites} promising site${sites === 1 ? '' : 's'}.` : 'No promising site is known yet.'),
        recommendation:
          sites > 0 ? 'Open the Settlements panel and plan a new settlement on good, charted land.' : 'Raise Exploration to find a good site, then plan a settlement there.',
        policy: sites > 0 ? null : 'exploration',
      };
    },
  },
  {
    id: 'expedition-hungry',
    check(i) {
      for (const colony of i.state.expansion.colonies) {
        if (colony.fromSettlementId !== i.settlementId) continue;
        const s = i.state.settlements.find((x) => x.id === colony.settlementId);
        if (!s) continue;
        const people = i.state.citizens.filter((c) => c.settlementId === s.id).length;
        if (people === 0 || s.stockpile.food >= people * 3) continue;
        return {
          advisor: 'steward',
          severity: 'warning',
          title: `The settlers bound for ${s.name} are short of food`,
          why: `${people} settlers have ${Math.floor(s.stockpile.food)} food left. Hunger on the road weakens them before the hall is raised.`,
          recommendation: 'Nothing can be sent after them now; their survival depends on reaching the site and foraging there.',
          policy: null,
        };
      }
      return null;
    },
  },
];

/** Civilisation progress: raised for the capital only (it speaks for the realm). */
const PROGRESS_RULES: readonly Rule[] = [
  {
    id: 'age-ready',
    check(i) {
      if (i.settlementId !== i.state.settlements[0]?.id) return null;
      const next = readyForNextAge(i.state);
      if (!next) return null;
      const [a, b] = next.charters.map((id) => id.replace(/_/g, ' '));
      return {
        advisor: 'chancellor',
        severity: 'info',
        title: `The realm is ready to proclaim the ${next.name}`,
        why: `Every requirement of the ${next.name} is met: ${next.focus.toLowerCase()}.`,
        recommendation: `Open the Technology panel (T), proclaim the new age and choose its charter${a && b ? ` (${a} or ${b})` : ''}.`,
        policy: null,
      };
    },
  },
  {
    id: 'age-knowledge',
    check(i) {
      if (i.settlementId !== i.state.settlements[0]?.id) return null;
      const next = AGES[i.state.progress.age];
      if (!next) return null;
      const status = requirementStatus(i.state, next);
      const unmet = status.filter((r) => !r.met);
      // Only when learning is what holds the realm back.
      if (unmet.length === 0 || !unmet.every((r) => r.kind === 'knowledge' || r.kind === 'technologies')) return null;
      if (i.shares.research >= 0.12) return null;
      return {
        advisor: 'chancellor',
        severity: 'info',
        title: `Only learning stands between us and the ${next.name}`,
        why: `${unmet.map((r) => `${r.label} ${r.progress}`).join('; ')}. ${shareText(i, 'research' as PolicyId)}.`,
        recommendation: 'Raise the Research priority so more people study at the hall and scriptoria.',
        policy: 'research',
      };
    },
  },
];

/** Who speaks for each hazard. */
const HAZARD_ADVISOR: Readonly<Record<HazardId, AdvisorRole>> = {
  drought: 'steward',
  flood: 'master_builder',
  wildfire: 'master_builder',
  severe_winter: 'steward',
  crop_failure: 'steward',
  resource_depletion: 'master_builder',
  disease: 'physician',
  famine: 'steward',
  overcrowding: 'reeve',
  poor_sanitation: 'physician',
  unemployment: 'reeve',
  poverty: 'reeve',
  civil_unrest: 'chancellor',
  excessive_taxation: 'chancellor',
  banditry: 'chancellor',
  trade_disruption: 'chancellor',
  corruption: 'chancellor',
  regional_dissatisfaction: 'chancellor',
};

const CATEGORY_POLICY: Readonly<Partial<Record<HazardId, PolicyId>>> = {
  famine: 'food_production',
  crop_failure: 'food_production',
  overcrowding: 'housing_construction',
  excessive_taxation: 'taxation',
  unemployment: 'resource_gathering',
  resource_depletion: 'exploration',
};

/** First remedy that can be ordered now and is not already in force. */
function remedyFor(i: AdvisorInputs, hazard: HazardId): EmergencyId | null {
  for (const id of HAZARD_DEFS[hazard].remedies) if (emergencyBlocked(i.state, i.settlementId, id, i.tick) === null) return id;
  return null;
}

/** One rule per hazard: an event under way, or a risk at warning level (with its causes). */
const HAZARD_RULES: readonly Rule[] = HAZARD_IDS.map((hazard): Rule => ({
  id: `hazard-${hazard}`,
  check(i) {
    const def = HAZARD_DEFS[hazard];
    const h = i.state.hazards;
    const ev = h.active.find((e) => e.settlementId === i.settlementId && e.hazard === hazard);
    const remedy = remedyFor(i, hazard);
    const remedyText = remedy ? ` Consider ${EMERGENCY_DEFS[remedy].name.toLowerCase()}: ${EMERGENCY_DEFS[remedy].gains.toLowerCase()}` : '';
    const policy = CATEGORY_POLICY[hazard] ?? null;
    if (ev) {
      const days = Math.max(0, Math.ceil((ev.endTick - i.tick) / TIME.TICKS_PER_DAY));
      return {
        advisor: HAZARD_ADVISOR[hazard],
        severity: ev.severity >= 0.6 ? 'critical' : 'warning',
        title: `${def.name} under way`,
        why: `${def.description} ${ev.note} Severity ${pct(ev.severity)}${def.kind === 'disaster' ? `, about ${days} more days` : ', until its causes are dealt with'}.`,
        recommendation: `${def.advice}${remedyText}`,
        policy,
        ...(remedy ? { emergency: remedy } : {}),
      };
    }
    const r = h.risks[i.settlementId]?.[hazard];
    if (!r || r.level < HAZARD.WARN) return null;
    const causes = r.factors.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l, v]) => `${l.toLowerCase()} (+${Math.round(v * 100)})`);
    const urgent = r.level >= 0.55;
    return {
      advisor: HAZARD_ADVISOR[hazard],
      severity: urgent ? 'warning' : 'info',
      title: `Risk of ${def.name.toLowerCase()}: ${pct(r.level)}`,
      why: `Causes: ${causes.join(', ')}.`,
      recommendation: `${def.advice}${urgent ? remedyText : ''}`,
      policy,
      ...(urgent && remedy ? { emergency: remedy } : {}),
    };
  },
}));

/** Hazard category of a rule, for the UI (null = not a hazard rule). */
export function hazardCategoryOfRule(ruleId: string): HazardCategory | null {
  const id = ruleId.startsWith('hazard-') ? (ruleId.slice(7) as HazardId) : null;
  return id && id in HAZARD_DEFS ? HAZARD_DEFS[id].category : null;
}

export const ADVISOR_RULE_IDS: readonly string[] = [...RULES, ...EXPLORATION_RULES, ...EXPANSION_RULES, ...PROGRESS_RULES, ...HAZARD_RULES].map((r) => r.id);

const REALM_RULES: ReadonlySet<string> = new Set(['explore-site', 'explore-neglected']);

/** Concern id: the bare rule id for the capital (the first settlement), `rule@id` elsewhere. */
export function adviceId(ruleId: string, settlementId: number, capitalId: number | undefined): string {
  return settlementId === capitalId ? ruleId : `${ruleId}@${settlementId}`;
}

/** Runs every rule once for every established settlement and updates the council's concerns. */
export function reviewAdvice(state: SimulationState, services: Pick<SimServices, 'analysis' | 'regions'>, tick: number): void {
  const analysis = services.analysis;
  const established = state.settlements.filter((x) => x.status === 'established');
  const capitalId = state.settlements[0]?.id;
  const many = established.length > 1;
  const cal = tickToCalendar(tick);
  const exploredShare = exploredFraction(services.regions, state.explored.length);
  const a = state.advisors;
  const previous = new Map(a.active.map((x) => [x.id, x]));
  const next: Advice[] = [];
  for (const settlement of established) {
    const m = settlement.metrics.latest;
    if (!m) continue;
    const inputs: AdvisorInputs = {
      state,
      analysis,
      tick,
      settlementId: settlement.id,
      m,
      season: cal.seasonIndex,
      daysLeftInSeason: TIME.DAYS_PER_SEASON - cal.day + (1 - cal.dayProgress),
      shares: policyShares(settlement.policy.values, unlockedFeatures(state)),
      exploredShare,
    };
    for (const rule of [...RULES, ...EXPLORATION_RULES, ...EXPANSION_RULES, ...PROGRESS_RULES, ...HAZARD_RULES]) {
      if (REALM_RULES.has(rule.id) && settlement.id !== capitalId) continue;
      const id = adviceId(rule.id, settlement.id, capitalId);
      const was = previous.get(id);
      const silenced = (a.snoozedUntil[id] ?? -1) > tick || (!was && (a.cooldownUntil[id] ?? -1) > tick);
      const concern = silenced ? null : rule.check(inputs, was !== undefined);
      if (concern) {
        const title = many && !REALM_RULES.has(rule.id) ? `${settlement.name}: ${concern.title}` : concern.title;
        next.push({ ...concern, title, id, ruleId: rule.id, settlementId: settlement.id, settlementName: settlement.name, since: was?.since ?? tick });
      } else if (was) {
        a.cooldownUntil[id] = tick + ADVISORS.COOLDOWN_DAYS[was.severity] * TIME.TICKS_PER_DAY;
      }
    }
  }
  next.sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity] || x.since - y.since);
  a.active = next;
}

/** The player dismisses a concern: silenced for ADVISORS.SNOOZE_DAYS. */
export function dismissAdvice(state: SimulationState, id: string, tick: number): void {
  state.advisors.snoozedUntil[id] = tick + ADVISORS.SNOOZE_DAYS * TIME.TICKS_PER_DAY;
  state.advisors.active = state.advisors.active.filter((x) => x.id !== id);
}

export class AdvisorSystem implements SimSystem {
  readonly id = 'advisors.council';

  update(ctx: TickContext): void {
    if (ctx.tick % ADVISORS.INTERVAL_TICKS !== 3) return;
    reviewAdvice(ctx.state, ctx.services, ctx.tick);
  }
}

