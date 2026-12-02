import { useEffect } from 'react';
import { SIM_SPEEDS } from '../engine';
import type { GameSession } from '../app/GameSession';

/** Global hotkeys: Space toggles pause, 1–4 select speed, H / Home returns to the settlement. */
export function useKeyboardShortcuts(session: GameSession): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        session.togglePause();
        return;
      }
      if (e.code === 'KeyH' || e.code === 'Home') {
        session.camera.returnHome();
        return;
      }
      const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
      const speed = digit ? SIM_SPEEDS[Number(digit) - 1] : undefined;
      if (speed !== undefined) session.setSpeed(speed);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session]);
}
