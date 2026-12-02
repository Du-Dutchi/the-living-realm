import { createContext, useContext } from 'react';
import { Simulation, type PolicyId, type PresetId, type SimSpeed } from '../engine';
import { useGameStore } from '../state/gameStore';
import { CameraBridge } from '../game/CameraBridge';
import { SimulationDriver } from './SimulationDriver';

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
  /** Government policy — the player's only lever over what citizens do. */
  setPolicy(id: PolicyId, value: number): void;
  applyPolicyPreset(id: PresetId): void;
  /** Silence an advisor's concern for a few days. */
  dismissAdvice(id: string): void;
  dispose(): void;
}

export function createGameSession(seed: number | string): GameSession {
  const simulation = new Simulation({ seed });
  const store = useGameStore.getState();
  const driver = new SimulationDriver(simulation, store.setSnapshot);

  let overloadTimer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribers = [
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

  return {
    simulation,
    camera,
    togglePause: () => simulation.togglePause(),
    setSpeed: (speed) => simulation.setSpeed(speed),
    setPolicy: (id, value) => simulation.setPolicy(id, value),
    applyPolicyPreset: (id) => simulation.applyPolicyPreset(id),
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

/** Seed from `?seed=` in the URL, else a fresh random one. */
export function resolveSeed(search: string = window.location.search): string {
  const fromUrl = new URLSearchParams(search).get('seed')?.trim();
  if (fromUrl) return fromUrl;
  return String(Math.floor(Math.random() * 0xffffffff));
}

export const GameSessionContext = createContext<GameSession | null>(null);

export function useGameSession(): GameSession {
  const session = useContext(GameSessionContext);
  if (!session) throw new Error('useGameSession must be used inside <GameSessionContext.Provider>');
  return session;
}
