import { useEffect, useRef, useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import { renderStats } from '../../game/renderStats';
import { useGameStore } from '../../state/gameStore';

interface Reading {
  fps: number;
  tickMs: number;
  worstTickMs: number;
  ticksPerSecond: number;
  speed: number;
  paused: boolean;
  citizens: number;
  idle: number;
  drawn: number;
  buildings: number;
  buildingsDrawn: number;
  tasks: number;
  reserved: number;
  pathSearchesPerSecond: number;
  pathHitRate: number;
  pathDeferred: number;
  pathUnreachable: number;
  pathCached: number;
  particles: number;
  heapMb: number | null;
  systems: ReadonlyArray<{ id: string; ms: number }>;
}

const SAMPLE_MS = 500;

/** Developer overlay (F3): simulation cost, frame rate, entities, tasks and pathfinding. */
export function DebugOverlay() {
  const open = useGameStore((s) => s.debugOpen);
  const session = useGameSession();
  const [r, setR] = useState<Reading | null>(null);
  const last = useRef<{ t: number; tick: number; searches: number; hits: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const sample = (): void => {
      const sim = session.simulation;
      const now = performance.now();
      const paths = sim.services.paths;
      const prev = last.current;
      const dt = prev ? (now - prev.t) / 1000 : 0;
      const searches = paths.stats.searches - (prev?.searches ?? paths.stats.searches);
      const hits = paths.stats.cacheHits - (prev?.hits ?? paths.stats.cacheHits);
      last.current = { t: now, tick: sim.clock.tick, searches: paths.stats.searches, hits: paths.stats.cacheHits };
      const perf = sim.getPerfStats();
      const tasks = sim.state.board.tasks;
      const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      setR({
        fps: renderStats.fps,
        tickMs: perf.tickMs,
        worstTickMs: perf.worstTickMs,
        ticksPerSecond: prev && dt > 0 ? (sim.clock.tick - prev.tick) / dt : 0,
        speed: sim.clock.speed,
        paused: sim.clock.paused,
        citizens: sim.state.citizens.length,
        idle: sim.state.citizens.filter((c) => c.activity === 'idle').length,
        drawn: renderStats.citizensDrawn,
        buildings: sim.state.buildings.length,
        buildingsDrawn: renderStats.buildingsDrawn,
        tasks: tasks.length,
        reserved: tasks.filter((t) => t.reservedBy !== null).length,
        pathSearchesPerSecond: dt > 0 ? searches / dt : 0,
        pathHitRate: searches + hits > 0 ? hits / (searches + hits) : 0,
        pathDeferred: paths.stats.deferred,
        pathUnreachable: paths.stats.unreachable,
        pathCached: paths.cached,
        particles: renderStats.particles,
        heapMb: memory ? memory.usedJSHeapSize / 1048576 : null,
        systems: perf.systems.slice(0, 6),
      });
    };
    sample();
    const t = window.setInterval(sample, SAMPLE_MS);
    return () => window.clearInterval(t);
  }, [open, session]);

  if (!open || !r) return null;
  const budget = 1000 / (10 * Math.max(1, r.speed));
  const warn = (bad: boolean): string => (bad ? 'debug__bad' : '');
  return (
    <aside className="debug panel" aria-label="Debug overlay">
      <div className="debug__title">Debug (F3)</div>
      <dl>
        <dt>Frame rate</dt>
        <dd className={warn(r.fps < 30)}>{r.fps.toFixed(0)} fps</dd>
        <dt>Tick</dt>
        <dd className={warn(r.tickMs > budget)}>
          {r.tickMs.toFixed(2)} ms <span className="dim">(worst {r.worstTickMs.toFixed(1)}, budget {budget.toFixed(0)} at {r.speed}x)</span>
        </dd>
        <dt>Ticks/s</dt>
        <dd className={warn(!r.paused && r.ticksPerSecond < 10 * r.speed * 0.9)}>
          {r.paused ? 'paused' : `${r.ticksPerSecond.toFixed(0)} (target ${10 * r.speed})`}
        </dd>
        <dt>Citizens</dt>
        <dd>
          {r.citizens} · {r.idle} idle · {r.drawn} drawn
        </dd>
        <dt>Buildings</dt>
        <dd>
          {r.buildings} · {r.buildingsDrawn} drawn
        </dd>
        <dt>Tasks</dt>
        <dd>
          {r.tasks} queued · {r.reserved} taken
        </dd>
        <dt>Paths</dt>
        <dd>
          {r.pathSearchesPerSecond.toFixed(1)}/s · {Math.round(r.pathHitRate * 100)}% cached · {r.pathCached} held · {r.pathDeferred} deferred · {r.pathUnreachable} unreachable
        </dd>
        <dt>Particles</dt>
        <dd>{r.particles}</dd>
        {r.heapMb !== null && (
          <>
            <dt>Memory</dt>
            <dd>{r.heapMb.toFixed(0)} MB</dd>
          </>
        )}
      </dl>
      <div className="debug__systems">
        {r.systems.map((s) => (
          <div key={s.id}>
            <span>{s.id}</span>
            <span>{s.ms.toFixed(3)} ms</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
