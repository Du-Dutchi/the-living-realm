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

createRoot(rootElement).render(
  <StrictMode>
    <App session={session} />
  </StrictMode>,
);

import.meta.hot?.dispose(() => session.dispose());
