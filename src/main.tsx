import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './app/Root';
import { useAppStore } from './state/appStore';
import './ui/styles.css';
import './ui/hud.css';
import './ui/menu/menu.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

// `?seed=` skips the menu and founds a realm on that seed.
const initialSeed = new URLSearchParams(window.location.search).get('seed')?.trim() || null;

if (import.meta.env.DEV) {
  // Development only: the audio engine and the game actions, for checking from the console.
  void import('./audio/AudioEngine').then(({ audio }) => ((window as unknown as { __audio?: typeof audio }).__audio = audio));
  void Promise.all([import('./app/gameActions'), import('./persistence')]).then(([actions, saves]) => {
    (window as unknown as { __game?: unknown }).__game = { ...actions, ...saves };
  });
  // Development only: the active renderer (picking) and the state digest (render-independence checks).
  void Promise.all([import('./game/PhaserGame'), import('./engine/persistence'), import('./game/renderStats')]).then(([game, persistence, stats]) => {
    (window as unknown as { __render?: unknown }).__render = { active: game.activeRenderer, digest: persistence.stateDigest, stats: stats.renderStats };
  });
}

createRoot(rootElement).render(
  <StrictMode>
    <Root initialSeed={initialSeed} />
  </StrictMode>,
);

import.meta.hot?.dispose(() => useAppStore.getState().session?.dispose());
