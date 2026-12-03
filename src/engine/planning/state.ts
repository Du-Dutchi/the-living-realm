import type { BuildingType } from '../config/buildings';

/** One development need the planner identified. */
export interface DevelopmentNeed {
  readonly type: BuildingType;
  /** 0..~1.2 how pressing the need is, before policy. */
  readonly urgency: number;
  /** urgency × the policy weight behind this building — what the planner ranks by. */
  readonly priority: number;
  /** Human-readable cause, e.g. "4 citizens sleep in the communal hall". */
  readonly reason: string;
  /** Why it wasn't acted on this time, if it wasn't. */
  readonly blocked: string | null;
}

export interface PlanningLogEntry {
  readonly tick: number;
  readonly message: string;
}

/** The planner's memory (part of saved state). */
export interface PlanningState {
  /**
   * When true the planner places buildings itself (headless soaks, tests and
   * benchmarks). In the game it is false: the player orders every building
   * and the planner only advises.
   */
  autoBuild: boolean;
  /** Latest assessment, highest priority first. */
  needs: DevelopmentNeed[];
  lastAssessedTick: number;
  /** Projects allowed at once under the current construction policy. */
  projectLimit: number;
  /** Recent decisions, newest first. */
  readonly log: PlanningLogEntry[];
  /** Each settlement's latest assessment (needs and project limit above are the capital's). */
  readonly local: Record<number, { needs: DevelopmentNeed[]; projectLimit: number }>;
}

export const PLANNING_LOG_SIZE = 20;

export function createPlanningState(autoBuild = false): PlanningState {
  return { autoBuild, needs: [], lastAssessedTick: -1, projectLimit: 0, log: [], local: {} };
}

export function logPlanning(state: PlanningState, tick: number, message: string): void {
  state.log.unshift({ tick, message });
  if (state.log.length > PLANNING_LOG_SIZE) state.log.length = PLANNING_LOG_SIZE;
}
