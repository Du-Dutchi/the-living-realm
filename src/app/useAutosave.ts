import { useEffect } from 'react';
import { TIME } from '../engine/config/balance';
import { useSettingsStore } from '../state/settingsStore';
import { autosaveCurrent } from './gameActions';
import type { GameSession } from './GameSession';

/**
 * Autosaves every N in-game days (Settings; 0 = off), and when the tab is
 * hidden (the player may close it). Saving runs between frames; the slots
 * rotate so an autosave never overwrites the player's own saves.
 */
export function useAutosave(session: GameSession): void {
  const days = useSettingsStore((s) => s.autosaveDays);
  useEffect(() => {
    let lastDay = Math.floor(session.simulation.clock.tick / TIME.TICKS_PER_DAY);
    let saving = false;
    const save = (): void => {
      if (saving) return;
      saving = true;
      void autosaveCurrent().finally(() => {
        saving = false;
      });
    };
    const timer = window.setInterval(() => {
      if (days <= 0) return;
      const day = Math.floor(session.simulation.clock.tick / TIME.TICKS_PER_DAY);
      if (day - lastDay >= days) {
        lastDay = day;
        save();
      }
    }, 1000);
    const onHidden = (): void => {
      if (document.hidden && days > 0 && session.simulation.clock.tick > 0) save();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [session, days]);
}
