import { SIM_SPEEDS } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';
import { SoundControls } from './SoundControls';

export function TimeControls() {
  const session = useGameSession();
  const paused = useGameStore((s) => s.snapshot?.paused ?? false);
  const speed = useGameStore((s) => s.snapshot?.speed ?? 1);
  const overloaded = useGameStore((s) => s.overloaded);
  const buildOpen = useGameStore((s) => s.buildOpen);
  const pilot = useGameStore((s) => s.spritePilot);

  return (
    <div className="time-controls panel" role="toolbar" aria-label="Simulation speed">
      <button
        type="button"
        className={`btn btn--build ${buildOpen ? 'is-active' : ''}`}
        aria-pressed={buildOpen}
        onClick={() => useGameStore.getState().setBuildOpen(!buildOpen)}
        title="Build catalog: order buildings and manage the build queue (B)"
      >
        ⚒ Build
      </button>
      <button
        type="button"
        className={`btn btn--play ${paused ? 'is-paused' : ''}`}
        onClick={session.togglePause}
        aria-label={paused ? 'Resume (Space)' : 'Pause (Space)'}
        title={paused ? 'Resume (Space)' : 'Pause (Space)'}
      >
        {paused ? '▶' : '❚❚'}
      </button>
      {SIM_SPEEDS.map((s, i) => (
        <button
          key={s}
          type="button"
          className={`btn ${speed === s ? 'is-active' : ''}`}
          aria-pressed={speed === s}
          onClick={() => session.setSpeed(s)}
          title={`${s}x speed (${i + 1})`}
        >
          {s}x
        </button>
      ))}
      <SoundControls />
      {pilot && <button type="button" className="btn" aria-label="Switch graphics for comparison" aria-pressed={pilot === 'baked'}
        onClick={() => useGameStore.getState().setSpritePilot(pilot === 'baked' ? 'current' : 'baked')}>
        Art · {pilot === 'baked' ? 'Blender' : 'Current'}
      </button>}
      <button type="button" className="btn" onClick={() => useGameStore.getState().setGameMenu(true)} title="Menu: save, load, settings (Esc)" aria-label="Game menu">
        ☰
      </button>
      {overloaded && (
        <span className="overload" title="The simulation is skipping ticks to keep up">
          ⚠ lagging
        </span>
      )}
    </div>
  );
}
