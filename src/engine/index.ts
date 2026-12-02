/** Public surface of the simulation engine. Hosts import from here only. */
export { Simulation, type SimulationOptions } from './core/Simulation';
export { SIM_SPEEDS, isSimSpeed, type SimSpeed } from './core/SimulationClock';
export { tickToCalendar, formatCalendar, type CalendarDate } from './core/calendar';
export type { SimSnapshot, SimulationState, SimEvents } from './core/types';
export { Terrain, TERRAIN_INFO } from './world/terrain';
export type { WorldMap, TilePoint } from './world/WorldMap';
export type { Citizen } from './citizens';
export type { Settlement } from './settlements';
