/**
 * Hazard state and the combined effects of events and emergency measures on
 * a settlement. Kept free of other engine imports so every system can read
 * `hazardEffects` without import cycles.
 */
import type { DifficultyId, EmergencyId, HazardEffectsDef, HazardId } from '../config/hazards';

export interface HazardEvent {
  readonly id: number;
  readonly hazard: HazardId;
  readonly settlementId: number;
  readonly severity: number;
  readonly startTick: number;
  endTick: number;
  /** Where it struck (floods and fires), for evacuation and the map. */
  readonly zone: { readonly x: number; readonly y: number; readonly r: number } | null;
  /** What happened at onset, in a sentence. */
  readonly note: string;
}

export interface RiskReading {
  /** 0..1. */
  level: number;
  /** Named contributions (negative = mitigation). */
  factors: Array<readonly [string, number]>;
  /** Tick the risk reached warning level (null = below it). */
  warnedSince: number | null;
  /** Whether the chronicle has recorded this warning. */
  chronicled: boolean;
}

export interface EmergencyOrder {
  readonly id: EmergencyId;
  readonly settlementId: number;
  readonly startTick: number;
  endTick: number;
}

export interface HazardHistoryEntry {
  readonly hazard: HazardId;
  readonly settlementId: number;
  readonly severity: number;
  readonly startTick: number;
  readonly endTick: number;
  readonly outcome: string;
}

export interface HazardEffects {
  farmYield: number;
  forageYield: number;
  gatherYield: number;
  workRate: number;
  buildSpeed: number;
  sickness: number;
  sickRecovery: number;
  fuelUse: number;
  hunger: number;
  taxIncome: number;
  emigration: number;
  importDemand: number;
  /** Happiness from events (hardship) and from emergency measures, kept apart for the mood breakdown. */
  happinessEvents: number;
  happinessMeasures: number;
  water: number;
  cold: number;
  leak: number;
}

export const NO_HAZARD_EFFECTS: Readonly<HazardEffects> = {
  farmYield: 1,
  forageYield: 1,
  gatherYield: 1,
  workRate: 1,
  buildSpeed: 1,
  sickness: 1,
  sickRecovery: 1,
  fuelUse: 1,
  hunger: 1,
  taxIncome: 1,
  emigration: 1,
  importDemand: 1,
  happinessEvents: 0,
  happinessMeasures: 0,
  water: 0,
  cold: 0,
  leak: 0,
};

export interface HazardState {
  difficulty: DifficultyId;
  /** Hazards draw from their own generator so they never shift the rest of the simulation. */
  rngState: number;
  readonly risks: Record<number, Partial<Record<HazardId, RiskReading>>>;
  active: HazardEvent[];
  readonly history: HazardHistoryEntry[];
  /** `${settlementId}:${hazard}` → tick before which it cannot strike again. */
  readonly cooldown: Record<string, number>;
  /** Settlement → tick before which no new event begins there. */
  readonly respiteUntil: Record<number, number>;
  emergencies: EmergencyOrder[];
  /** `${settlementId}:${emergency}` → tick before which it cannot be enacted again. */
  readonly emergencyCooldown: Record<string, number>;
  /** Woods and quarries around each settlement when it was first assessed. */
  readonly baseline: Record<number, { readonly forest: number; readonly timber: number; readonly stone: number }>;
  /** Combined effects per settlement (derived; rebuilt when events or measures change). */
  readonly effects: Record<number, HazardEffects>;
  /** Smoothed share of working-age people with nothing to do (sampled through the day). */
  readonly idle: Record<number, number>;
  /** Smoothed goods per worker per day. */
  readonly productivity: Record<number, number>;
  /** This year's weather, rolled each spring and announced: 0..~0.25 each. */
  weather: { year: number; dry: number; wet: number; cold: number };
  nextId: number;
  readonly totals: { events: number; readonly byHazard: Partial<Record<HazardId, number>> };
}

/** What events and emergency measures do to a settlement right now. */
export function hazardEffects(state: { readonly hazards: HazardState }, settlementId: number): Readonly<HazardEffects> {
  return state.hazards.effects[settlementId] ?? NO_HAZARD_EFFECTS;
}

/** Folds one set of effects into a running total. */
export function addEffects(into: HazardEffects, e: HazardEffectsDef, measure: boolean): void {
  into.farmYield *= e.farmYield ?? 1;
  into.forageYield *= e.forageYield ?? 1;
  into.gatherYield *= e.gatherYield ?? 1;
  into.workRate *= e.workRate ?? 1;
  into.buildSpeed *= e.buildSpeed ?? 1;
  into.sickness *= e.sickness ?? 1;
  into.sickRecovery *= e.sickRecovery ?? 1;
  into.fuelUse *= e.fuelUse ?? 1;
  into.hunger *= e.hunger ?? 1;
  into.taxIncome *= e.taxIncome ?? 1;
  into.emigration *= e.emigration ?? 1;
  into.importDemand *= e.importDemand ?? 1;
  if (measure) into.happinessMeasures += e.happiness ?? 0;
  else into.happinessEvents += e.happiness ?? 0;
  into.water += e.water ?? 0;
  into.cold += e.cold ?? 0;
  into.leak += e.leak ?? 0;
}
