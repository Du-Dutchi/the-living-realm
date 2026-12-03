import { useGameStore } from '../../state/gameStore';

export function StatusFooter() {
  const seed = useGameStore((s) => s.snapshot?.seed);
  const paused = useGameStore((s) => s.snapshot?.paused ?? false);

  return (
    <>
      {paused && <div className="paused-banner">Paused</div>}
      <footer className="status-footer panel">
        <span>Click a citizen to observe, a building to manage it · B build · Panels: G O L P R E T Z M C · Esc close / menu · Drag/WASD pan · Scroll zoom · H home · [ ] settlements · N new settlement · V sites · X trade · U observe · Space pause · 1–4 speed · F3 debug</span>
        {seed !== undefined && (
          <span className="seed" title="Reload with ?seed=… to revisit this world">
            Seed {seed}
          </span>
        )}
      </footer>
    </>
  );
}
