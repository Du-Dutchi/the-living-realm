import { useEffect, useRef, useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import { quitToMenu, saveCurrent } from '../../app/gameActions';
import { createSave } from '../../engine/persistence';
import { GAME_VERSION, download, exportFileName } from '../../persistence';
import { useAppStore } from '../../state/appStore';
import { useGameStore } from '../../state/gameStore';
import { SaveList } from './SaveList';
import { SettingsForm } from './SettingsForm';
import { Tutorial } from './Tutorial';

type Tab = 'main' | 'save' | 'load' | 'settings' | 'tutorial';

/** The in-game menu (Esc): save, load, export, settings, how to play, quit. The game pauses while it is open. */
export function GameMenu() {
  const open = useGameStore((s) => s.gameMenuOpen);
  const setOpen = useGameStore((s) => s.setGameMenu);
  const session = useGameSession();
  const slot = useAppStore((s) => s.slot);
  const [tab, setTab] = useState<Tab>('main');
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const wasPaused = useRef(false);

  // Pause while the menu is open; restore the previous state when it closes.
  useEffect(() => {
    if (!open) return;
    wasPaused.current = session.simulation.clock.paused;
    if (!wasPaused.current) session.togglePause();
    setTab('main');
    setMessage(null);
    return () => {
      if (!wasPaused.current && session.simulation.clock.paused) session.togglePause();
    };
  }, [open, session]);

  if (!open) return null;
  const summary = session.simulation.getSaveSummary();

  const doSave = async (name: string | undefined, asNew: boolean): Promise<void> => {
    setBusy(true);
    try {
      const meta = await saveCurrent(name, asNew);
      setMessage({ text: `Saved as "${meta.name}".`, ok: true });
      setTab('main');
    } catch (e) {
      setMessage({ text: `Could not save: ${e instanceof Error ? e.message : String(e)}`, ok: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="game-menu-backdrop" role="dialog" aria-label="Game menu">
      <div className="game-menu panel">
        <header className="game-menu__head">
          <h2>{tab === 'main' ? 'Paused' : { save: 'Save game', load: 'Load game', settings: 'Settings', tutorial: 'How to play' }[tab]}</h2>
          <button type="button" className="btn btn--small" onClick={() => setOpen(false)} aria-label="Resume" title="Resume (Esc)">
            ✕
          </button>
        </header>
        {message && <p className={message.ok ? 'menu-ok' : 'menu-error'}>{message.text}</p>}
        {tab === 'main' && (
          <nav className="main-menu__buttons">
            <button type="button" className="btn menu-primary" onClick={() => setOpen(false)}>
              Resume
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => (slot ? void doSave(undefined, false) : setTab('save'))}>
              {slot ? `Save ("${slot.name}")` : 'Save…'}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setTab('save')}>
              Save as…
            </button>
            <button type="button" className="btn" onClick={() => setTab('load')}>
              Load game
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const file = createSave(session.simulation, GAME_VERSION, new Date().toISOString());
                download(new Blob([JSON.stringify(file)], { type: 'application/json' }), exportFileName(`${summary.settlement} ${summary.season} Y${summary.year}`));
              }}
            >
              Export to a file
            </button>
            <button type="button" className="btn" onClick={() => setTab('settings')}>
              Settings
            </button>
            <button type="button" className="btn" onClick={() => setTab('tutorial')}>
              How to play
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void quitToMenu(true)}>
              Quit to main menu
            </button>
            <p className="dim small">Quitting autosaves first.</p>
          </nav>
        )}
        {tab === 'save' && (
          <form
            className="menu-form"
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('name') ?? '');
              void doSave(name, true);
            }}
          >
            <label className="menu-row menu-row--wide">
              <span>Name</span>
              <input name="name" defaultValue={`${summary.settlement}, ${summary.season} Y${summary.year}`} maxLength={60} autoFocus />
              <span />
            </label>
            <button type="submit" className="btn menu-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save in a new slot'}
            </button>
          </form>
        )}
        {tab === 'load' && <SaveList onLoaded={() => setOpen(false)} />}
        {tab === 'settings' && <SettingsForm />}
        {tab === 'tutorial' && <Tutorial />}
        {tab !== 'main' && (
          <button type="button" className="btn btn--small btn--quiet" onClick={() => setTab('main')}>
            ‹ Back
          </button>
        )}
      </div>
    </div>
  );
}
