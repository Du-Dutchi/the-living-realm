/** Public surface of the simulation engine. Hosts import from here only. */
export { Simulation, type SimulationOptions } from './core/Simulation';
export { SIM_SPEEDS, isSimSpeed, type SimSpeed } from './core/SimulationClock';
export { tickToCalendar, formatCalendar, type CalendarDate } from './core/calendar';
export type { SimSnapshot, SimulationState, SimEvents } from './core/types';
export { EventBus } from './core/EventBus';
export { Terrain, TERRAIN_INFO, TERRAIN_COUNT, ALL_TERRAINS } from './world/terrain';
export type { WorldMap, TilePoint, TileInfo } from './world/WorldMap';
export type { StartSite, StartSiteCriteria } from './world/StartSite';
export { ResourceType, RESOURCE_INFO } from './resources';
export { BuildingType, BUILDING_DEFS, buildingCentre, type Building } from './buildings';
export type { Citizen } from './citizens';
export type { Settlement } from './settlements';
