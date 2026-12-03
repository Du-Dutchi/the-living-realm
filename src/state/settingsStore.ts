import { create } from 'zustand';

/** Player preferences for presentation (not game state), kept in this browser. */
export interface Settings {
  /** 0..1 */
  musicVolume: number;
  /** 0..1: ambience and sound effects. */
  sfxVolume: number;
  muted: boolean;
  /** 'reduced' turns off weather particles, falling leaves and smoke for slower machines (and calmer eyes). */
  effects: 'full' | 'reduced';
  setMusicVolume: (v: number) => void;
  setSfxVolume: (v: number) => void;
  setMuted: (m: boolean) => void;
  setEffects: (e: 'full' | 'reduced') => void;
}

const KEY = 'living-realm.settings';
type Saved = Pick<Settings, 'musicVolume' | 'sfxVolume' | 'muted' | 'effects'>;
const DEFAULTS: Saved = { musicVolume: 0.5, sfxVolume: 0.6, muted: false, effects: 'full' };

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
      effects: v.effects === 'reduced' ? 'reduced' : 'full',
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
    const { musicVolume, sfxVolume, muted, effects } = get();
    save({ musicVolume, sfxVolume, muted, effects });
  };
  return {
    ...load(),
    setMusicVolume: (musicVolume) => update({ musicVolume: Math.max(0, Math.min(1, musicVolume)) }),
    setSfxVolume: (sfxVolume) => update({ sfxVolume: Math.max(0, Math.min(1, sfxVolume)) }),
    setMuted: (muted) => update({ muted }),
    setEffects: (effects) => update({ effects }),
  };
});
