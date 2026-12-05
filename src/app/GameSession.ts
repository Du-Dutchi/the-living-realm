import { createContext, useContext } from 'react';
import { Simulation, type BuildingType, type CommandResult, type PathGrade, type CharterId, type DifficultyId, type EmergencyId, type EmergencyResult, type ExpansionEvaluation, type PolicyId, type PresetId, type ProclaimResult, type SimSpeed } from '../engine';
import { useGameStore } from '../state/gameStore';
import { CameraBridge } from '../game/CameraBridge';
import { SimulationDriver } from './SimulationDriver';
import type { BuildingRotation } from '../engine';

/**
 * One running game: the simulation, its driver and the command surface the UI
 * is allowed to use. Created once, outside React, so StrictMode double-mounts
 * and component re-renders can never create a second simulation.
 */
export interface GameSession {
  readonly simulation: Simulation;
  /** UI ↔ renderer camera channel (minimap, home button). */
  readonly camera: CameraBridge;
  togglePause(): void;
  setSpeed(speed: SimSpeed): void;
  /** Government policy — how the player steers what citizens do. */
  setPolicy(id: PolicyId, value: number): void;
  applyPolicyPreset(id: PresetId): void;
  /** A settlement's own value for one policy (null: follow the realm again). */
  setSettlementPolicy(settlementId: number, id: PolicyId, value: number | null): void;
  clearSettlementPolicies(settlementId: number): void;
  /** Approve an expedition to found a settlement near (x, y); null id if a requirement is unmet. */
  approveExpansion(x: number, y: number): { evaluation: ExpansionEvaluation; settlementId: number | null };
  /** Order a building centred on (x, y): it joins its settlement's build queue. */
  orderBuilding(type: BuildingType, x: number, y: number, rotation?: BuildingRotation): CommandResult;
  /** Cancel an unfinished building (delivered materials go back into store). */
  cancelBuilding(id: number): CommandResult;
  /** Order a path along a stroke of tiles; cancel a path order. */
  orderPath(tiles: ReadonlyArray<{ x: number; y: number }>, grade: PathGrade): CommandResult;
  cancelPathOrder(id: number): CommandResult;
  /** Pull down a finished building (part of its materials come back). */
  demolishBuilding(id: number): CommandResult;
  /** Order a finished building upgraded to the next age's style (it joins the build queue). */
  orderUpgrade(id: number): CommandResult;
  /** Move an unfinished building in its settlement's build queue. */
  moveInBuildQueue(id: number, to: 'up' | 'down' | 'first'): CommandResult;
  /** Order or revoke a temporary emergency measure in a settlement. */
  enactEmergency(settlementId: number, id: EmergencyId): EmergencyResult;
  revokeEmergency(settlementId: number, id: EmergencyId): EmergencyResult;
  setDifficulty(d: DifficultyId): void;
  /** Proclaim the next historical age with one of its two charters. */
  proclaimAge(charterId: CharterId): ProclaimResult;
  raiseRaid(settlementId?: number): number | null;
  disbandRaid(id: number): void;
  /** Look at a settlement: panels show its figures and the camera goes there. */
  viewSettlement(id: number): void;
  /** Step to the next (+1) or previous (−1) settlement. */
  cycleSettlement(step: 1 | -1): void;
  /** Silence an advisor's concern for a few days. */
  dismissAdvice(id: string): void;
  dispose(): void;
}

/** A new game from a seed and difficulty, or a session around an already built (loaded) simulation. */
export type SessionSource = { seed: number | string; difficulty?: DifficultyId } | { simulation: Simulation };

/** The host's millisecond clock, so the debug overlay can show what each system costs. */
const timer = (): number => performance.now();

export function createGameSession(source: SessionSource): GameSession {
  const simulation = 'simulation' in source ? source.simulation : new Simulation({ seed: source.seed, difficulty: source.difficulty ?? 'standard', timer });
  const store = useGameStore.getState();
  const driver = new SimulationDriver(simulation, store.setSnapshot, () => useGameStore.getState().viewedSettlementId);

  let overloadTimer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribers = [
    useGameStore.subscribe((next, prev) => {
      if (next.raidOrder && next.raidOrder !== prev.raidOrder) {
        simulation.orderRaids(next.raidOrder.ids, next.raidOrder.tile);
      }
    }),
    simulation.events.on('control', () => driver.publishNow()),
    simulation.events.on('policyChanged', () => driver.publishNow()),
    simulation.events.on('citizenDied', ({ id }) => {
      if (useGameStore.getState().selectedCitizenId === id) store.selectCitizen(null);
    }),
    simulation.events.on('overload', () => {
      store.setOverloaded(true);
      clearTimeout(overloadTimer);
      overloadTimer = setTimeout(() => store.setOverloaded(false), 2000);
    }),
  ];

  driver.start();
  const camera = new CameraBridge();
  const viewSettlement = (id: number): void => {
    const summary = simulation.getSettlements().find((s) => s.id === id);
    if (!summary) return;
    useGameStore.getState().setViewedSettlement(id);
    camera.focusTile(summary.focus.x, summary.focus.y);
    driver.publishNow();
  };

  return {
    simulation,
    camera,
    togglePause: () => simulation.togglePause(),
    setSpeed: (speed) => simulation.setSpeed(speed),
    setPolicy: (id, value) => simulation.setPolicy(id, value),
    applyPolicyPreset: (id) => simulation.applyPolicyPreset(id),
    setSettlementPolicy: (sid, id, value) => simulation.setSettlementPolicy(sid, id, value),
    clearSettlementPolicies: (sid) => simulation.clearSettlementPolicies(sid),
    approveExpansion: (x, y) => {
      const result = simulation.approveExpansion(x, y);
      driver.publishNow();
      return result;
    },
    orderBuilding: (type, x, y, rotation) => {
      const result = simulation.orderBuilding(type, x, y, rotation);
      driver.publishNow();
      return result;
    },
    cancelBuilding: (id) => {
      const result = simulation.cancelBuilding(id);
      driver.publishNow();
      return result;
    },
    demolishBuilding: (id) => {
      const result = simulation.demolishBuilding(id);
      driver.publishNow();
      return result;
    },
    orderUpgrade: (id) => {
      const result = simulation.orderUpgrade(id);
      driver.publishNow();
      return result;
    },
    orderPath: (tiles, grade) => {
      const result = simulation.orderPath(tiles, grade);
      driver.publishNow();
      return result;
    },
    cancelPathOrder: (id) => {
      const result = simulation.cancelPathOrder(id);
      driver.publishNow();
      return result;
    },
    moveInBuildQueue: (id, to) => {
      const result = simulation.moveInBuildQueue(id, to);
      driver.publishNow();
      return result;
    },
    enactEmergency: (sid, id) => {
      const result = simulation.enactEmergency(sid, id);
      driver.publishNow();
      return result;
    },
    revokeEmergency: (sid, id) => {
      const result = simulation.revokeEmergency(sid, id);
      driver.publishNow();
      return result;
    },
    setDifficulty: (d) => {
      simulation.setDifficulty(d);
      driver.publishNow();
    },
    proclaimAge: (charterId) => {
      const result = simulation.proclaimAge(charterId);
      driver.publishNow();
      return result;
    },
    raiseRaid: (settlementId) => {
      const id = simulation.raiseRaid(settlementId);
      driver.publishNow();
      return id;
    },
    disbandRaid: (id) => {
      simulation.disbandRaid(id);
      driver.publishNow();
    },
    viewSettlement: (id) => viewSettlement(id),
    cycleSettlement: (step) => {
      const list = simulation.state.settlements;
      if (list.length < 2) return;
      const current = useGameStore.getState().viewedSettlementId ?? list[0]?.id;
      const at = Math.max(0, list.findIndex((s) => s.id === current));
      const next = list[(at + step + list.length) % list.length];
      if (next) viewSettlement(next.id);
    },
    dismissAdvice: (id) => {
      simulation.dismissAdvice(id);
      driver.publishNow();
    },
    dispose: () => {
      driver.stop();
      camera.dispose();
      clearTimeout(overloadTimer);
      unsubscribers.forEach((off) => off());
      simulation.dispose();
    },
  };
}

export const GameSessionContext = createContext<GameSession | null>(null);

export function useGameSession(): GameSession {
  const session = useContext(GameSessionContext);
  if (!session) throw new Error('useGameSession must be used inside <GameSessionContext.Provider>');
  return session;
}
