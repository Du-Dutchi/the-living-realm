import { useEffect, useState } from 'react';
import '@fontsource/grenze-gotisch/latin-600.css';
import { loadSlot, startFirstScarPlaytest, startNewGame, startSpritePlaytest } from '../../app/gameActions';
import { DIFFICULTIES, DIFFICULTY_IDS, type DifficultyId } from '../../engine';
import { GAME_VERSION, latestSave, type SlotMeta } from '../../persistence';
import { useAppStore } from '../../state/appStore';
import { Credits } from './Credits';
import { SaveList } from './SaveList';
import { SettingsForm } from './SettingsForm';
import { Tutorial } from './Tutorial';

type Screen = 'home' | 'new' | 'playtest' | 'load' | 'settings' | 'tutorial' | 'credits';

const TITLES: Readonly<Record<Exclude<Screen, 'home'>, string>> = {
  new: 'New game',
  playtest: 'The First Scar',
  load: 'Load game',
  settings: 'Settings',
  tutorial: 'How to play',
  credits: 'Credits',
};

function randomSeed(): string {
  return String(Math.floor(Math.random() * 0xffffffff));
}

function NewGameForm() {
  const [seed, setSeed] = useState(randomSeed);
  const [difficulty, setDifficulty] = useState<DifficultyId>('standard');
  return (
    <form
      className="menu-form"
      onSubmit={(e) => {
        e.preventDefault();
        startNewGame(seed, difficulty);
      }}
    >
      <label className="menu-row menu-row--wide">
        <span>World seed</span>
        <input value={seed} onChange={(e) => setSeed(e.target.value)} maxLength={40} aria-label="World seed" spellCheck={false} />
        <button type="button" className="btn btn--small" onClick={() => setSeed(randomSeed())} title="A new random world">
          🎲
        </button>
      </label>
      <p className="dim small">The same seed always makes the same world. Any word or number works.</p>
      <fieldset className="difficulty-pick">
        <legend>Difficulty</legend>
        {DIFFICULTY_IDS.map((id) => (
          <label key={id} className={`difficulty-pick__item ${difficulty === id ? 'is-active' : ''}`}>
            <input type="radio" name="difficulty" value={id} checked={difficulty === id} onChange={() => setDifficulty(id)} />
            <strong>{DIFFICULTIES[id].name}</strong>
            <span className="dim small">{DIFFICULTIES[id].description}</span>
          </label>
        ))}
      </fieldset>
      <button type="submit" className="btn menu-primary">
        Found the realm
      </button>
    </form>
  );
}

/** Title screen: continue, new game, load, settings, tutorial, credits. */
export function MainMenu() {
  const [screen, setScreen] = useState<Screen>('home');
  const [latest, setLatest] = useState<SlotMeta | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const notice = useAppStore((s) => s.notice);
  useEffect(() => {
    if (screen !== 'home') return;
    latestSave()
      .then(setLatest)
      .catch(() => setLatest(null));
  }, [screen]);

  const continueGame = async (): Promise<void> => {
    if (!latest) return;
    setError(null);
    try {
      const note = await loadSlot(latest);
      if (note) useAppStore.getState().setNotice({ text: note, tone: 'warning' });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="main-menu">
      <div className="main-menu__card panel">
        <header className="main-menu__title">
          <h1>Beware The Red Ones</h1>
          <p className="dim">Your fight for survival</p>
        </header>
        {notice && <p className={`menu-notice menu-notice--${notice.tone}`}>{notice.text}</p>}
        {screen === 'home' ? (
          <nav className="main-menu__buttons" aria-label="Main menu">
            <button type="button" className="btn menu-primary" disabled={!latest} onClick={() => void continueGame()} title={latest ? `Continue "${latest.name}"` : 'No saved game yet'}>
              Continue
              {latest && <span className="small dim"> {latest.name}</span>}
            </button>
            <button type="button" className="btn" onClick={() => setScreen('new')}>
              New game
            </button>
            <button type="button" className="btn" onClick={() => { setError(null); setScreen('playtest'); }}>
              Playtest · The First Scar
            </button>
            <button type="button" className="btn" onClick={() => {
              try {
                startSpritePlaytest();
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : String(cause));
              }
            }}>
              Playtest · Blender graphics
            </button>
            <button type="button" className="btn" onClick={() => setScreen('load')}>
              Load game
            </button>
            <button type="button" className="btn" onClick={() => setScreen('settings')}>
              Settings
            </button>
            <button type="button" className="btn" onClick={() => setScreen('tutorial')}>
              How to play
            </button>
            <button type="button" className="btn" onClick={() => setScreen('credits')}>
              Credits
            </button>
            {error && <p className="menu-error">{error}</p>}
          </nav>
        ) : (
          <section className="main-menu__screen">
            <h2>{TITLES[screen]}</h2>
            {screen === 'new' && <NewGameForm />}
            {screen === 'playtest' && (
              <div className="menu-form">
                <p>Seal the Scar outside Wilton. Red Ones roam the land, and four-legged Red Bugs guard the vines.</p>
                <ol>
                  <li>Use the Scar sighting in the Chronicle to find it. The game starts paused.</li>
                  <li>Build a tower from the Defense tab to protect Wilton. Raise a Raid Party from the Settlement panel.</li>
                  <li>Select the party and right-click clear ground within weapon range of the Scar. Unpause and the raid will attack from its new position.</li>
                </ol>
                <button type="button" className="btn menu-primary" onClick={() => {
                  try {
                    startFirstScarPlaytest();
                  } catch (cause) {
                    setError(cause instanceof Error ? cause.message : String(cause));
                  }
                }}>
                  Begin playtest
                </button>
                {error && <p className="menu-error" role="alert">{error}</p>}
              </div>
            )}
            {screen === 'load' && <SaveList />}
            {screen === 'settings' && <SettingsForm />}
            {screen === 'tutorial' && <Tutorial />}
            {screen === 'credits' && <Credits />}
            <button type="button" className="btn btn--small btn--quiet main-menu__back" onClick={() => setScreen('home')}>
              ‹ Back
            </button>
          </section>
        )}
        <footer className="dim small main-menu__footer">v{GAME_VERSION} · saves are stored locally. Export a copy from Load game.</footer>
      </div>
    </div>
  );
}
