import { useEffect, useRef } from 'react';
import { useAppStore } from '../state/appStore';
import { useAudioBootstrap } from '../ui/components/SoundControls';
import { MainMenu } from '../ui/menu/MainMenu';
import { App } from './App';
import { startNewGame } from './gameActions';

/**
 * The page: the main menu, or the game in progress. `?seed=` in the URL
 * starts a new game on that seed straight away (bookmarks, testing).
 */
export function Root({ initialSeed }: { initialSeed: string | null }) {
  const session = useAppStore((s) => s.session);
  const started = useRef(false);
  useAudioBootstrap();
  useEffect(() => {
    if (!initialSeed || started.current) return;
    started.current = true;
    startNewGame(initialSeed, 'standard');
  }, [initialSeed]);
  // Development only: the current session on window for inspection and fast-forwarding from the console.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __realm?: unknown }).__realm = session ?? undefined;
  }, [session]);
  return session ? <App session={session} /> : <MainMenu />;
}
