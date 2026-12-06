/**
 * Starting, loading, saving and leaving games: the one place the menus call.
 * A running game is replaced only once its successor is ready, so a failed
 * load never loses the game in progress.
 */
import type { DifficultyId } from '../engine';
import { SaveError, autosave, loadGame, saveGame, type SlotMeta } from '../persistence';
import { useAppStore } from '../state/appStore';
import { useGameStore } from '../state/gameStore';
import { createFirstScarPlaytest } from './firstScarPlaytest';
import { createSpritePlaytest } from './spritePlaytest';
import { createGameSession, type GameSession } from './GameSession';

const timer = (): number => performance.now();

function begin(session: GameSession, slot: { id: string; name: string } | null): void {
  const app = useAppStore.getState();
  app.session?.dispose();
  useGameStore.getState().resetForNewGame();
  app.setSlot(slot);
  app.setSession(session);
}

export function startNewGame(seed: string, difficulty: DifficultyId): void {
  begin(createGameSession({ seed: seed.trim() || String(Math.floor(Math.random() * 0xffffffff)), difficulty }), null);
}

export function startFirstScarPlaytest(): void {
  const simulation = createFirstScarPlaytest(timer);
  begin(createGameSession({ simulation }), null);
  useGameStore.getState().openPanel('chronicle');
}

export function startSpritePlaytest(): void {
  begin(createGameSession({ simulation: createSpritePlaytest(timer) }), null);
  useGameStore.getState().setSpritePilot('baked');
}

/** Loads a save; resolves to a message for the player when a backup had to be used. */
export async function loadSlot(meta: SlotMeta): Promise<string | null> {
  const { sim, recovered } = await loadGame(meta.id, { timer });
  begin(createGameSession({ simulation: sim }), meta.kind === 'manual' ? { id: meta.id, name: meta.name } : null);
  return recovered ? `"${meta.name}" was damaged; the previous version of that save was loaded instead.` : null;
}

/** Saves to the current slot, or to a new one with `name`. */
export async function saveCurrent(name?: string, asNew = false): Promise<SlotMeta> {
  const app = useAppStore.getState();
  const session = app.session;
  if (!session) throw new SaveError('There is no game to save.', 'invalid');
  const slot = asNew ? null : app.slot;
  const summary = session.simulation.getSaveSummary();
  const label = name ?? slot?.name ?? `${summary.settlement}, ${summary.season} Y${summary.year}`;
  const meta = await saveGame(session.simulation, slot ? { id: slot.id, name: label } : { name: label });
  app.setSlot({ id: meta.id, name: meta.name });
  return meta;
}

export async function autosaveCurrent(): Promise<SlotMeta | null> {
  const session = useAppStore.getState().session;
  if (!session) return null;
  try {
    return await autosave(session.simulation);
  } catch (e) {
    useAppStore.getState().setNotice({ text: `Autosave failed: ${e instanceof Error ? e.message : String(e)}`, tone: 'warning' });
    return null;
  }
}

/** Leaves the game for the main menu (autosaving first unless told not to). */
export async function quitToMenu(save = true): Promise<void> {
  const app = useAppStore.getState();
  if (save) await autosaveCurrent();
  app.session?.dispose();
  app.setSession(null);
  app.setSlot(null);
  useGameStore.getState().resetForNewGame();
}
