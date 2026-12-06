import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../state/appStore';
import { useAudioBootstrap } from '../ui/components/SoundControls';
import { MainMenu } from '../ui/menu/MainMenu';
import { TitleScreen } from '../ui/menu/TitleScreen';
import { App } from './App';
import { startNewGame } from './gameActions';

/**
 * The page: the title screen, main menu, or game in progress. `?seed=` in the URL
 * starts a new game on that seed straight away (bookmarks, testing).
 */
export function Root({ initialSeed }: { initialSeed: string | null }) {
  const session = useAppStore((s) => s.session);
  const started = useRef(false);
  const [titleDismissed, setTitleDismissed] = useState(false);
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
  if (session) return <App session={session} />;
  if (!initialSeed && !titleDismissed) return <TitleScreen onContinue={() => setTitleDismissed(true)} />;
  return <MainMenu />;
}
