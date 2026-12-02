import { useEffect, useRef } from 'react';
import type { Simulation } from '../engine';
import type { CameraBridge } from './CameraBridge';
import { createPhaserGame } from './createGame';

/** React host for the Phaser canvas. Owns the Phaser.Game lifecycle only. */
export function PhaserGame({ simulation, cameraBridge }: { simulation: Simulation; cameraBridge: CameraBridge }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const game = createPhaserGame(container, simulation, cameraBridge);
    return () => game.destroy(true);
  }, [simulation, cameraBridge]);

  return <div ref={containerRef} className="game-canvas" aria-label="Realm map" />;
}
