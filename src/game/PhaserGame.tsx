import { useEffect, useMemo, useRef } from 'react';
import type { Simulation } from '../engine';
import { useSettingsStore } from '../state/settingsStore';
import { useGameStore } from '../state/gameStore';
import type { CameraBridge } from './CameraBridge';
import { createRenderer, isRendererId, type Renderer, type RendererId } from './Renderer';
import { createWorldView } from './view/WorldView';

/** `?renderer=` in the URL wins over the stored setting (for testing and comparisons). */
function chosenRenderer(stored: RendererId): RendererId {
  const fromUrl = new URLSearchParams(window.location.search).get('renderer');
  return isRendererId(fromUrl) ? fromUrl : stored;
}

/** Exposed in development so tests can ask what lies under a screen point. */
let current: Renderer | null = null;
export function activeRenderer(): Renderer | null {
  return current;
}

/** React host for the map: mounts the chosen renderer with a read-only view of the simulation. */
export function PhaserGame({ simulation, cameraBridge }: { simulation: Simulation; cameraBridge: CameraBridge }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stored = useSettingsStore((s) => s.renderer);
  const pilot = useGameStore((s) => s.spritePilot !== null);
  const id = pilot ? 'iso' : chosenRenderer(stored);
  const view = useMemo(() => createWorldView(simulation), [simulation]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const renderer = createRenderer(id, view, cameraBridge);
    renderer.mount(container);
    current = renderer;
    return () => {
      renderer.destroy();
      if (current === renderer) current = null;
    };
  }, [view, cameraBridge, id]);

  return <div ref={containerRef} className="game-canvas" aria-label="Realm map" data-renderer={id} />;
}
