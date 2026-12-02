import { useEffect, useRef } from 'react';
import type { Simulation } from '../engine';
import { createPhaserGame } from './createGame';

/** React host for the Phaser canvas. Owns the Phaser.Game lifecycle only. */
export function PhaserGame({ simulation }: { simulation: Simulation }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const game = createPhaserGame(container, simulation);
    return () => game.destroy(true);
  }, [simulation]);

  return <div ref={containerRef} className="game-canvas" aria-label="Realm map" />;
}
