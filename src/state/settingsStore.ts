import { create } from 'zustand';

/** Player preferences for presentation (not game state), kept in this browser. */
export interface Settings {
  /** 0..1 */
  musicVolume: number;
  /** 0..1: ambience and sound effects. */
  sfxVolume: number;
  muted: boolean;
  /** 'reduced' turns off weather particles, falling leaves and smoke for slower machines (and calmer eyes). */
  effects: 'full' | 'standard' | 'reduced';
  /** In-game days between autosaves (0 = off). */
  autosaveDays: number;
  setAutosaveDays: (days: number) => void;
  /** How the map is drawn ('ortho' classic top-down; 'iso' 2:1 isometric, in development; 'none' draws nothing). `?renderer=` overrides it. */
  renderer: 'ortho' | 'iso' | 'none';
  setRenderer: (r: 'ortho' | 'iso' | 'none') => void;
  setMusicVolume: (v: number) => void;
  setSfxVolume: (v: number) => void;
  setMuted: (m: boolean) => void;
  setEffects: (e: 'full' | 'standard' | 'reduced') => void;
  /** Interface size (the whole HUD scales; the map does not). */
  uiScale: number;
  setUiScale: (scale: number) => void;
}

const KEY = 'living-realm.settings';
type Saved = Pick<Settings, 'musicVolume' | 'sfxVolume' | 'muted' | 'effects' | 'autosaveDays' | 'renderer' | 'uiScale'>;
const DEFAULTS: Saved = { musicVolume: 0.5, sfxVolume: 0.6, muted: false, effects: 'full', autosaveDays: 5, renderer: 'iso', uiScale: 1 };
/** Interface sizes offered. */
export const UI_SCALES = [0.85, 1, 1.15, 1.3] as const;
/** Choices offered for the autosave interval. */
export const AUTOSAVE_CHOICES = [0, 2, 5, 10] as const;

function load(): Saved {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return DEFAULTS;
    const v = JSON.parse(raw) as Partial<Saved>;
    const unit = (x: unknown, d: number): number => (typeof x === 'number' && x >= 0 && x <= 1 ? x : d);
    return {
      musicVolume: unit(v.musicVolume, DEFAULTS.musicVolume),
      sfxVolume: unit(v.sfxVolume, DEFAULTS.sfxVolume),
      muted: typeof v.muted === 'boolean' ? v.muted : DEFAULTS.muted,
      effects: v.effects === 'reduced' || v.effects === 'standard' ? v.effects : 'full',
      autosaveDays: (AUTOSAVE_CHOICES as readonly number[]).includes(v.autosaveDays ?? -1) ? (v.autosaveDays as number) : DEFAULTS.autosaveDays,
      renderer: v.renderer === 'none' || v.renderer === 'iso' || v.renderer === 'ortho' ? v.renderer : DEFAULTS.renderer,
      uiScale: (UI_SCALES as readonly number[]).includes(v.uiScale ?? -1) ? (v.uiScale as number) : DEFAULTS.uiScale,
    };
  } catch {
    return DEFAULTS;
  }
}

function save(s: Saved): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage may be unavailable (private mode); preferences then last for the session.
  }
}

export const useSettingsStore = create<Settings>()((set, get) => {
  const update = (patch: Partial<Saved>): void => {
    set(patch);
    const { musicVolume, sfxVolume, muted, effects, autosaveDays, renderer, uiScale } = get();
    save({ musicVolume, sfxVolume, muted, effects, autosaveDays, renderer, uiScale });
  };
  return {
    ...load(),
    setMusicVolume: (musicVolume) => update({ musicVolume: Math.max(0, Math.min(1, musicVolume)) }),
    setSfxVolume: (sfxVolume) => update({ sfxVolume: Math.max(0, Math.min(1, sfxVolume)) }),
    setMuted: (muted) => update({ muted }),
    setEffects: (effects) => update({ effects }),
    setAutosaveDays: (autosaveDays) => update({ autosaveDays }),
    setRenderer: (renderer) => update({ renderer }),
    setUiScale: (uiScale) => update({ uiScale: (UI_SCALES as readonly number[]).includes(uiScale) ? uiScale : 1 }),
  };
});
