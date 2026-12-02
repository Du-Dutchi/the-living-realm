import { useGameStore } from '../../state/gameStore';

export function StatusFooter() {
  const seed = useGameStore((s) => s.snapshot?.seed);
  const paused = useGameStore((s) => s.snapshot?.paused ?? false);

  return (
    <>
      {paused && <div className="paused-banner">Paused</div>}
      <footer className="status-footer panel">
        <span>Drag / WASD to pan · Scroll to zoom · H to return home · Space to pause · 1–4 for speed</span>
        {seed !== undefined && (
          <span className="seed" title="Reload with ?seed=… to revisit this world">
            Seed {seed}
          </span>
        )}
      </footer>
    </>
  );
}
