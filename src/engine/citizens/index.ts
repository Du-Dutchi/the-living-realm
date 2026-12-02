/**
 * Citizens module.
 *
 * Citizen entities (identity, needs, skills, inventory, home, position), the
 * founding-settler generator, needs simulation and action execution.
 * Citizens are NEVER directly controlled by the player — behaviour comes from
 * the utility AI (src/engine/ai) weighted by policies.
 */
import { BUILDING_DEFS } from '../config/buildings';
import type { SimulationState } from '../core/types';
import { GOOD_NAMES } from '../resources';
import { getTask } from '../tasks';
import { ACTIVITY_LABELS, OCCUPATION_LABELS, type Citizen, type DecisionRecord, type Skills } from './types';

export * from './types';
export { generateSettlers, idleAction } from './generate';
export { NeedsSystem } from './needs';
export { CitizenActionSystem } from './actions';

/** Plain, copy-safe description of a citizen for the inspector UI. */
export interface CitizenView {
  readonly id: number;
  readonly name: string;
  readonly age: number;
  readonly occupation: string;
  readonly activity: string;
  readonly activityKey: string;
  readonly hunger: number;
  readonly energy: number;
  readonly health: number;
  readonly happiness: number;
  readonly speed: number;
  readonly skills: Readonly<Skills>;
  readonly inventory: string;
  readonly home: string;
  readonly location: { readonly x: number; readonly y: number };
  readonly task: {
    readonly label: string;
    readonly phase: string;
    readonly taskId: number | null;
    readonly reserved: boolean;
    readonly target: { readonly x: number; readonly y: number } | null;
    readonly stepsRemaining: number;
  };
  readonly decision: DecisionRecord | null;
  /** Ticks until the AI may reconsider, or null while committed to a work trip. */
  readonly nextReassessIn: number | null;
  readonly stats: {
    readonly trips: number;
    readonly mealsEaten: number;
    readonly tilesExplored: number;
    readonly switches: number;
    readonly gathered: string;
    /** Construction work points contributed. */
    readonly built: number;
    /** Material units carried to building sites. */
    readonly delivered: number;
  };
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

export function describeCitizen(state: SimulationState, c: Citizen, tick: number): CitizenView {
  const home = state.buildings.find((b) => b.id === c.homeId);
  const task = getTask(state.board, c.action.taskId);
  const gathered = (Object.keys(c.stats.gathered) as Array<keyof typeof c.stats.gathered>)
    .filter((g) => c.stats.gathered[g] > 0)
    .map((g) => `${c.stats.gathered[g]} ${GOOD_NAMES[g].toLowerCase()}`)
    .join(', ');
  const hasTarget = c.action.phase !== 'done' && c.action.targetX >= 0;
  return {
    id: c.id,
    name: c.name,
    age: c.age,
    occupation: OCCUPATION_LABELS[c.occupation],
    activity: ACTIVITY_LABELS[c.activity],
    activityKey: c.activity,
    hunger: r1(c.hunger),
    energy: r1(c.energy),
    health: r1(c.health),
    happiness: r1(c.happiness),
    speed: c.speed,
    skills: { ...c.skills },
    inventory: c.inventory.good ? `${c.inventory.amount}/${c.inventory.capacity} ${GOOD_NAMES[c.inventory.good].toLowerCase()}` : 'Empty',
    home: home ? `${BUILDING_DEFS[home.type].name} (${home.access?.x ?? home.x}, ${home.access?.y ?? home.y})` : 'Homeless',
    location: { x: Math.floor(c.x), y: Math.floor(c.y) },
    task: {
      label: c.action.phase === 'done' ? 'Deciding…' : c.action.label,
      phase: c.action.phase.replace('_', ' '),
      taskId: c.action.taskId,
      reserved: task?.reservedBy === c.id,
      target: hasTarget ? { x: c.action.targetX, y: c.action.targetY } : null,
      stepsRemaining: c.path ? c.path.tiles.length - c.path.index : 0,
    },
    decision: c.lastDecision,
    nextReassessIn:
      ['work', 'haul', 'build', 'operate'].includes(c.action.kind) && c.action.phase !== 'done'
        ? null
        : Math.max(0, c.nextReassessTick - tick),
    stats: {
      trips: c.stats.trips,
      mealsEaten: c.stats.mealsEaten,
      tilesExplored: c.stats.tilesExplored,
      switches: c.stats.switches,
      gathered: gathered || 'nothing yet',
      built: Math.round(c.stats.built),
      delivered: c.stats.delivered,
    },
  };
}
