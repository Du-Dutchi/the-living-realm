import { useEffect, useState } from 'react';
import { audio } from '../../audio/AudioEngine';
import { UI_SCALES, useSettingsStore } from '../../state/settingsStore';

/**
 * Starts sound on the first click or key press (browsers block audio until
 * then) and keeps the audio engine in step with the player's settings.
 */
export function useAudioBootstrap(): void {
  const music = useSettingsStore((s) => s.musicVolume);
  const sfx = useSettingsStore((s) => s.sfxVolume);
  const muted = useSettingsStore((s) => s.muted);
  useEffect(() => {
    const unlock = (): void => {
      audio.start();
      const s = useSettingsStore.getState();
      audio.setVolumes(s.musicVolume, s.sfxVolume, s.muted);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
  useEffect(() => audio.setVolumes(music, sfx, muted), [music, sfx, muted]);
}

/** Music and sound-effect volumes, mute, and the visual effects level, in a small pop-over. */
export function SoundControls() {
  const [open, setOpen] = useState(false);
  const s = useSettingsStore();
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setPlaying(audio.nowPlaying);
    const t = window.setInterval(() => setPlaying(audio.nowPlaying), 1000);
    return () => window.clearInterval(t);
  }, [open]);

  return (
    <div className="sound">
      <button
        type="button"
        className={`btn ${s.muted ? '' : 'is-on'}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Sound and effects"
        title="Sound and effects"
      >
        {s.muted ? '🔇' : '♪'}
      </button>
      {open && (
        <div className="sound__panel panel" role="dialog" aria-label="Sound and effects">
          <label className="sound__row">
            <span>Music</span>
            <input type="range" min={0} max={100} value={Math.round(s.musicVolume * 100)} onChange={(e) => s.setMusicVolume(Number(e.target.value) / 100)} aria-label="Music volume" />
            <span className="dim">{Math.round(s.musicVolume * 100)}</span>
          </label>
          <label className="sound__row">
            <span>Sounds</span>
            <input type="range" min={0} max={100} value={Math.round(s.sfxVolume * 100)} onChange={(e) => s.setSfxVolume(Number(e.target.value) / 100)} aria-label="Sound effects volume" />
            <span className="dim">{Math.round(s.sfxVolume * 100)}</span>
          </label>
          <label className="sound__check">
            <input type="checkbox" checked={s.muted} onChange={(e) => s.setMuted(e.target.checked)} /> Mute all
          </label>
          <label className="sound__check">
            Interface size{' '}
            <select value={s.uiScale} onChange={(e) => s.setUiScale(Number(e.target.value))} aria-label="Interface size">
              {UI_SCALES.map((v) => (
                <option key={v} value={v}>
                  {Math.round(v * 100)}%
                </option>
              ))}
            </select>
          </label>
          <label className="sound__check">
            Visual quality{' '}
            <select value={s.effects} onChange={(e) => s.setEffects(e.target.value as 'full' | 'standard' | 'reduced')} aria-label="Visual quality">
              <option value="full">High: all effects and ground detail</option>
              <option value="standard">Standard: fewer particles, no ground cover</option>
              <option value="reduced">Low: light only, no particles</option>
            </select>
          </label>
          <p className="dim small">{audio.started ? `Now playing: ${playing ?? '—'}` : 'Sound starts with your first click.'}</p>
        </div>
      )}
    </div>
  );
}
