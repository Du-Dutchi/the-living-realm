/** Public surface of the simulation engine. Hosts import from here only. */
export { Simulation, type CitizenSummary, type SettlementReport, type SimulationOptions, type TileDetails, type DiscoveryView, type ExpeditionView } from './core/Simulation';
export { SIM_SPEEDS, isSimSpeed, type SimSpeed } from './core/SimulationClock';
export { tickToCalendar, formatCalendar, type CalendarDate } from './core/calendar';
export type { SimSnapshot, SimulationState, SimEvents } from './core/types';
export { EventBus } from './core/EventBus';
export { Terrain, TERRAIN_INFO, TERRAIN_COUNT, ALL_TERRAINS } from './world/terrain';
export type { WorldMap, TilePoint, TileInfo } from './world/WorldMap';
export type { StartSite, StartSiteCriteria } from './world/StartSite';
export { ResourceType, RESOURCE_INFO, Good, ALL_GOODS, GOOD_NAMES, type Stockpile } from './resources';
export {
  ALL_BUILDING_TYPES,
  BUILDING_DEFS,
  BuildingStage,
  BuildingType,
  BUILDING_ROTATIONS,
  type BuildingRotation,
  STAGE_LABELS,
  buildingCentre,
  constructionProgress,
  type Building,
  type BuildingDef,
} from './buildings';
export { PathLevel, PATH_LEVEL_NAMES, type RoadWorksView } from './infrastructure';
export type {
  GoodEconomy,
  GoodStatus as TradeGoodStatus,
  RouteOverlay,
  RouteView,
  ShipmentView,
  TradeReport,
} from './trade';
export { FOOTPATHS, PATHS, TRADE, TAX, ROADS } from './config/balance';
export type { BuildingView, CatalogEntry, CommandResult, DevelopmentNeed, PathGrade, PathKind, PathOrderView, PlacementCheck, QueueEntry } from './planning';
export type { MetricsSample, SettlementMetrics } from './wellbeing/metrics';
export { ADVISOR_INFO, type Advice, type AdviceSeverity, type AdvisorRole } from './advisors';
export type { ChronicleCategory, ChronicleEntry, ChronicleSeverity } from './chronicle';
export type { GoodStatus, MoodFactor, StatusReport } from './reports';
export {
  AGES,
  CHARTERS,
  TECHNOLOGIES,
  TECH_CATEGORIES,
  TECH_CATEGORY_NAMES,
  type AgeId,
  type AgeView,
  type CharterId,
  type Modifiers,
  type ProclaimResult,
  type ProgressReport,
  type RequirementStatus,
  type TechCategory,
  type TechId,
  type TechState,
  type TechView,
} from './progress';
export { LIFE_STAGE_LABELS, type DeathCause, type LifeStage } from './citizens';
export type { BuildingCount, DevelopmentReport, ProjectView } from './planning/report';
export {
  Activity,
  ALL_ACTIVITIES,
  ACTIVITY_LABELS,
  type Citizen,
  type CitizenView,
  type DecisionRecord,
  type ScoredOption,
} from './citizens';
export {
  POLICY_DEFS,
  POLICY_IDS,
  POLICY_PRESETS,
  PolicyId,
  PresetId,
  HistoricalAge,
  Feature,
  IMPLEMENTED_FEATURES,
  type PolicyDef,
  type PolicyEntryView,
  type PolicyPreset,
} from './policies';
export {
  WORKFORCE_BUCKET_LABELS,
  type GovernanceReport,
  type PolicyWarning,
  type SettlementStats,
  type Workforce,
  type WorkforceBucket,
} from './ai/governance';
export type { Settlement } from './settlements';
export { EXPANSION, MIGRATION } from './config/balance';
export type { ColonyView, ExpansionEvaluation, ExpansionRequirement, SettlementSummary } from './expansion';
export type { SettlementBrief } from './core/types';
export {
  DIFFICULTIES,
  DIFFICULTY_IDS,
  EMERGENCY_DEFS,
  EMERGENCY_IDS,
  HAZARD,
  HAZARD_DEFS,
  HAZARD_IDS,
  type DifficultyId,
  type EmergencyId,
  type EmergencyResult,
  type EmergencyView,
  type HazardCategory,
  type HazardEventView,
  type HazardId,
  type HazardReport,
  type HazardRiskView,
} from './hazards';
export { ALL_SPECIES, SPECIES_NAMES, type Animal, type AnimalMode, type Species, type WildlifeState } from './wildlife';
