import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createGameSession, resolveSeed } from './app/GameSession';
import './ui/styles.css';
import './ui/hud.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

// The session (simulation + driver) lives outside React's lifecycle.
const session = createGameSession(resolveSeed());
// Development only: the session on window for inspection and fast-forwarding from the console.
if (import.meta.env.DEV) (window as unknown as { __realm?: typeof session }).__realm = session;
// Development only: the audio engine, for checking sound from the console.
if (import.meta.env.DEV) void import('./audio/AudioEngine').then(({ audio }) => ((window as unknown as { __audio?: typeof audio }).__audio = audio));

createRoot(rootElement).render(
  <StrictMode>
    <App session={session} />
  </StrictMode>,
);

import.meta.hot?.dispose(() => session.dispose());
