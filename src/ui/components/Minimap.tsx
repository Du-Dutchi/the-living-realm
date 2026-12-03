import { useEffect, useRef, type PointerEvent } from 'react';
import type { PathNetwork } from '../../engine/infrastructure';
import type { WorldMap } from '../../engine';
import { useGameStore } from '../../state/gameStore';
import { useGameSession } from '../../app/GameSession';
import { COLOURS, RESOURCE_MINIMAP_COLOURS, TERRAIN_COLOURS } from '../../game/palette';
import type { Simulation } from '../../engine';
import { SuitabilityToggle, TradeToggle } from './SuitabilityToggle';

const CORNER_SIZE = 192;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Explored land out of sight is shown at this brightness; unexplored land is black. */
const MEMORY_SHADE = 0.55;
const UNEXPLORED_RGB: [number, number, number] = [13, 15, 22];
/** Minimum ms between terrain repaints as the world changes. */
const REPAINT_INTERVAL_MS = 1000;

const PATH_RGB: [number, number, number] = [168, 136, 90];

/** What the minimap last saw of each tile: out-of-sight land keeps its remembered look. */
interface Remembered {
  terrain: Uint8Array;
  resource: Uint8Array;
  path: Uint8Array;
}

/**
 * One pixel per tile; repainted (throttled) as tiles change. Unexplored land is
 * black, explored land out of sight is dimmed and drawn as it was last seen,
 * and land in sight is drawn as it is.
 */
function paintTerrain(canvas: HTMLCanvasElement, sim: Simulation, world: WorldMap, roads: PathNetwork, memory: Remembered): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = ctx.createImageData(world.width, world.height);
  const terrainRgb = new Map<number, [number, number, number]>();
  const resourceRgb = new Map<number, [number, number, number]>();
  for (const [key, c] of Object.entries(TERRAIN_COLOURS)) terrainRgb.set(Number(key), hexToRgb(c.base));
  for (const [key, c] of Object.entries(RESOURCE_MINIMAP_COLOURS)) if (c) resourceRgb.set(Number(key), hexToRgb(c));

  for (let i = 0; i < world.width * world.height; i++) {
    const visibility = sim.getTileVisibility(i);
    if (visibility === 'unexplored') {
      image.data[i * 4] = UNEXPLORED_RGB[0];
      image.data[i * 4 + 1] = UNEXPLORED_RGB[1];
      image.data[i * 4 + 2] = UNEXPLORED_RGB[2];
      image.data[i * 4 + 3] = 255;
      continue;
    }
    if (visibility === 'visible') {
      memory.terrain[i] = world.terrain[i] as number;
      memory.resource[i] = world.resource[i] as number;
      memory.path[i] = roads.level[i] as number;
    }
    const rgb =
      (memory.path[i] ?? 0) > 0
        ? PATH_RGB
        : (resourceRgb.get(memory.resource[i] ?? 0) ?? terrainRgb.get(memory.terrain[i] ?? 0) ?? [0, 0, 0]);
    // Subtle relief shading so hills read on the minimap.
    const shade = (0.85 + 0.3 * (world.elevation[i] ?? 0.5)) * (visibility === 'visible' ? 1 : MEMORY_SHADE);
    image.data[i * 4] = Math.min(255, rgb[0] * shade);
    image.data[i * 4 + 1] = Math.min(255, rgb[1] * shade);
    image.data[i * 4 + 2] = Math.min(255, rgb[2] * shade);
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

export function Minimap({ size = CORNER_SIZE, embedded = false }: { size?: number; embedded?: boolean } = {}) {
  const DISPLAY_SIZE = size;
  const session = useGameSession();
  const { world, buildings, citizens, roads } = session.simulation.state;
  const memoryRef = useRef<Remembered | null>(null);
  memoryRef.current ??= {
    terrain: new Uint8Array(world.terrain),
    resource: new Uint8Array(world.resource),
    path: new Uint8Array(roads.level),
  };
  const terrainRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef(false);
  const mapRevision = useGameStore((s) => s.snapshot?.tileRevision ?? 0);
  const tick = useGameStore((s) => s.snapshot?.tick ?? 0);
  const lastPaint = useRef({ revision: -1, at: 0 });
  const redrawOverlay = useRef<() => void>(() => {});

  useEffect(() => {
    const now = performance.now();
    const last = lastPaint.current;
    if (last.revision === mapRevision || (last.revision >= 0 && now - last.at < REPAINT_INTERVAL_MS)) return;
    if (terrainRef.current && memoryRef.current) paintTerrain(terrainRef.current, session.simulation, world, roads, memoryRef.current);
    lastPaint.current = { revision: mapRevision, at: now };
  }, [session, world, roads, mapRevision, tick]);

  // Citizens move; refresh their dots with each snapshot.
  useEffect(() => redrawOverlay.current(), [tick]);

  // Viewport rectangle: redrawn straight from the camera bridge, no React re-render.
  useEffect(() => {
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const scale = DISPLAY_SIZE / Math.max(world.width, world.height);
    const draw = (): void => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Footprints: solid when operating, outlined while planned or being built.
      for (const b of buildings) {
        const x = b.x * scale;
        const y = b.y * scale;
        const w = Math.max(2, b.width * scale);
        const h = Math.max(2, b.height * scale);
        if (b.stage === 'operating') {
          ctx.fillStyle = b.type === 'communal_hall' ? COLOURS.minimapSettlement : '#e0b070';
          ctx.fillRect(x, y, w, h);
          ctx.strokeStyle = '#2a1d12';
          ctx.lineWidth = 1;
          ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
        } else {
          ctx.strokeStyle = '#fff4d6';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, w, h);
        }
      }
      ctx.fillStyle = '#fff4d6';
      for (const c of citizens) ctx.fillRect(c.x * scale - 1, c.y * scale - 1, 2, 2);
      const view = session.camera.view;
      if (view) {
        ctx.strokeStyle = COLOURS.minimapView;
        ctx.lineWidth = 1.5;
        // The view's four corners: a rectangle top-down, a diamond in a dimetric view.
        ctx.beginPath();
        view.forEach((c, k) => (k === 0 ? ctx.moveTo(c.x * scale, c.y * scale) : ctx.lineTo(c.x * scale, c.y * scale)));
        ctx.closePath();
        ctx.stroke();
      }
    };
    draw();
    redrawOverlay.current = draw;
    return session.camera.onView(draw);
  }, [session, world, buildings, citizens, DISPLAY_SIZE]);

  const focusFromPointer = (e: PointerEvent<HTMLCanvasElement>): void => {
    const rect = e.currentTarget.getBoundingClientRect();
    const tx = Math.floor(((e.clientX - rect.left) / rect.width) * world.width);
    const ty = Math.floor(((e.clientY - rect.top) / rect.height) * world.height);
    session.camera.focusTile(Math.max(0, Math.min(world.width - 1, tx)), Math.max(0, Math.min(world.height - 1, ty)));
  };

  return (
    <section className={embedded ? 'minimap minimap--embedded' : 'minimap panel'} aria-label="Minimap">
      {!embedded && (
        <div className="minimap__header">
          <span>Realm</span>
          <SuitabilityToggle compact />
          <TradeToggle compact />
          <button type="button" className="btn btn--small" onClick={() => session.camera.returnHome()} title="Return to settlement (H)">
            ⌂ Home
          </button>
        </div>
      )}
      <div className="minimap__frame" style={{ width: DISPLAY_SIZE, height: DISPLAY_SIZE }}>
        <canvas ref={terrainRef} width={world.width} height={world.height} className="minimap__terrain" />
        <canvas
          ref={overlayRef}
          width={DISPLAY_SIZE}
          height={DISPLAY_SIZE}
          className="minimap__overlay"
          onPointerDown={(e) => {
            draggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            focusFromPointer(e);
          }}
          onPointerMove={(e) => draggingRef.current && focusFromPointer(e)}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
        />
      </div>
    </section>
  );
}
