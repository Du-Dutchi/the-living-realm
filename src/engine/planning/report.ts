/**
 * Development report: what the settlement panel shows about planning,
 * construction and the buildings in use. Read-only and copy-safe.
 */
import {
  BUILDING_DEFS,
  STAGE_LABELS,
  buildingCentre,
  constructionProgress,
  isOperational,
  type BuildingStage,
  type BuildingType,
} from '../buildings';
import type { SimulationState, WorldAnalysis } from '../core/types';
import { housingStatus, reservedGoods, settlementCapacity, toolCoverage, waterCapacity } from '../economy';
import { countPathTiles } from '../infrastructure';
import { immigrationCheck } from '../population';
import { ALL_GOODS, type Stockpile } from '../resources';
import type { DevelopmentNeed, PlanningLogEntry } from './state';

export interface ProjectView {
  readonly id: number;
  readonly type: BuildingType;
  readonly name: string;
  readonly kind: 'build' | 'repair';
  readonly stage: BuildingStage;
  readonly stageLabel: string;
  readonly progress: number;
  /** "12/20 wood · 4/4 stone". */
  readonly materials: string;
  readonly work: string;
  readonly reason: string;
  readonly location: { readonly x: number; readonly y: number };
}

export interface BuildingCount {
  readonly type: BuildingType;
  readonly name: string;
  readonly operating: number;
  readonly underway: number;
  /** Lowest condition among operating ones. */
  readonly worstCondition: number;
}

export interface DevelopmentReport {
  readonly needs: readonly DevelopmentNeed[];
  readonly projectLimit: number;
  readonly projects: readonly ProjectView[];
  readonly buildings: readonly BuildingCount[];
  readonly capacity: Readonly<Stockpile>;
  readonly reserved: Readonly<Stockpile>;
  readonly housing: { readonly beds: number; readonly housed: number; readonly unhoused: number };
  readonly water: { readonly capacity: number; readonly population: number };
  readonly toolCoverage: number;
  readonly immigration: string;
  readonly footpathTiles: number;
  readonly log: readonly PlanningLogEntry[];
}

function materialsText(required: Stockpile, delivered: Stockpile): string {
  const parts = ALL_GOODS.filter((g) => required[g] > 0).map((g) => `${Math.floor(delivered[g])}/${required[g]} ${g}`);
  return parts.length > 0 ? parts.join(' · ') : 'none';
}

export function buildDevelopmentReport(
  state: SimulationState,
  analysis: WorldAnalysis,
  tick: number,
  settlementId: number = state.settlements[0]?.id ?? -1,
): DevelopmentReport {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const sid = settlement?.id ?? -1;
  const projects: ProjectView[] = [];
  const counts = new Map<BuildingType, { operating: number; underway: number; worst: number }>();

  for (const b of state.buildings) {
    if (b.settlementId !== sid) continue;
    const entry = counts.get(b.type) ?? { operating: 0, underway: 0, worst: 100 };
    if (b.stage === 'operating') {
      entry.operating++;
      entry.worst = Math.min(entry.worst, b.condition);
    } else {
      entry.underway++;
    }
    counts.set(b.type, entry);
    const job = b.construction;
    if (!job && b.stage === 'operating') continue;
    const centre = buildingCentre(b);
    projects.push({
      id: b.id,
      type: b.type,
      name: BUILDING_DEFS[b.type].name,
      kind: job?.kind ?? 'build',
      stage: b.stage,
      stageLabel: job?.kind === 'repair' ? `Repairs (condition ${Math.round(b.condition)}%)` : STAGE_LABELS[b.stage],
      progress: job ? constructionProgress(job) : 1,
      materials: job ? materialsText(job.required, job.delivered) : 'done',
      work: job ? `${Math.floor(job.work)}/${job.workRequired}` : 'done',
      reason: b.reason,
      location: centre,
    });
  }
  projects.sort((a, b) => (a.kind === b.kind ? a.id - b.id : a.kind === 'build' ? -1 : 1));

  const buildings: BuildingCount[] = [...counts.entries()]
    .map(([type, c]) => ({ type, name: BUILDING_DEFS[type].name, operating: c.operating, underway: c.underway, worstCondition: c.worst }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const housing = housingStatus(state, sid);
  const population = state.citizens.filter((c) => c.settlementId === sid).length;
  return {
    needs: (state.planning.local[sid]?.needs ?? []).map((n) => ({ ...n })),
    projectLimit: state.planning.local[sid]?.projectLimit ?? 0,
    projects,
    buildings,
    capacity: settlementCapacity(state, sid),
    reserved: reservedGoods(state, sid),
    housing: { beds: housing.houseBeds, housed: housing.housed, unhoused: housing.unhoused },
    water: { capacity: waterCapacity(state, sid, analysis), population },
    toolCoverage: toolCoverage(state, sid),
    immigration: immigrationCheck(state, sid, tick).reason,
    footpathTiles: countPathTiles(state.roads),
    log: state.planning.log.slice(0, 8),
  };
}

/** Is this building usable right now (for the inspector)? */
export function buildingStatusText(b: Parameters<typeof isOperational>[0]): string {
  if (b.stage !== 'operating') return STAGE_LABELS[b.stage];
  if (b.condition <= 0) return 'Derelict — needs repair';
  return b.construction ? `Operating · repairs under way (${Math.round(b.condition)}%)` : `Operating · condition ${Math.round(b.condition)}%`;
}
