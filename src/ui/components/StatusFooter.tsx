import { useGameStore } from '../../state/gameStore';
import { useGameSession } from '../../app/GameSession';

export function StatusFooter() {
  const seed = useGameStore((s) => s.snapshot?.seed);
  const paused = useGameStore((s) => s.snapshot?.paused ?? false);
  useGameStore((s) => s.snapshot?.tick);
  const selected = useGameStore((s) => s.selectedRaids);
  const { simulation, camera } = useGameSession();
  const { redOnes, world } = simulation.state;
  const scar = redOnes.scar;
  const count = redOnes.parties.filter((party) => selected.includes(party.id)).length;

  return (
    <>
      {paused && <div className="paused-banner">Paused</div>}
      <footer className="status-footer panel">
        <span>{count ? `${count} selected · Right-click to move or attack · Left-drag to select · Middle-drag to pan` : 'B build · WASD pan · Scroll to zoom · Space pause · Esc close / menu'}</span>
        {scar && (scar.seen ? (
          <button type="button" className="btn btn--small" onClick={() => camera.focusTile(scar.tile % world.width, Math.floor(scar.tile / world.width))}>Locate Scar</button>
        ) : <span>A Scar has opened</span>)}
        {seed !== undefined && (
          <span className="seed" title="Reload with ?seed=… to revisit this world">
            Seed {seed}
          </span>
        )}
      </footer>
    </>
  );
}
