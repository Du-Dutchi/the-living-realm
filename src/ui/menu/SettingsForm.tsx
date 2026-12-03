import { AUTOSAVE_CHOICES, useSettingsStore } from '../../state/settingsStore';
import { useGameStore } from '../../state/gameStore';

/** Sound, visual effects, autosave and the debug overlay. */
export function SettingsForm() {
  const s = useSettingsStore();
  const debugOpen = useGameStore((g) => g.debugOpen);
  const toggleDebug = useGameStore((g) => g.toggleDebug);
  return (
    <div className="menu-form">
      <label className="menu-row">
        <span>Music</span>
        <input type="range" min={0} max={100} value={Math.round(s.musicVolume * 100)} onChange={(e) => s.setMusicVolume(Number(e.target.value) / 100)} />
        <span className="dim">{Math.round(s.musicVolume * 100)}</span>
      </label>
      <label className="menu-row">
        <span>Sounds</span>
        <input type="range" min={0} max={100} value={Math.round(s.sfxVolume * 100)} onChange={(e) => s.setSfxVolume(Number(e.target.value) / 100)} />
        <span className="dim">{Math.round(s.sfxVolume * 100)}</span>
      </label>
      <label className="menu-check">
        <input type="checkbox" checked={s.muted} onChange={(e) => s.setMuted(e.target.checked)} /> Mute all sound
      </label>
      <label className="menu-check">
        <input type="checkbox" checked={s.effects === 'reduced'} onChange={(e) => s.setEffects(e.target.checked ? 'reduced' : 'full')} /> Reduced visual effects
        <span className="dim small"> (no weather, leaves, smoke or tile animation)</span>
      </label>
      <label className="menu-row">
        <span>Map view</span>
        <select value={s.renderer} onChange={(e) => s.setRenderer(e.target.value === 'iso' ? 'iso' : e.target.value === 'none' ? 'none' : 'ortho')}>
          <option value="ortho">Classic top-down</option>
          <option value="iso">Isometric (in development)</option>
        </select>
        <span />
      </label>
      <label className="menu-row">
        <span>Autosave</span>
        <select value={s.autosaveDays} onChange={(e) => s.setAutosaveDays(Number(e.target.value))}>
          {AUTOSAVE_CHOICES.map((d) => (
            <option key={d} value={d}>
              {d === 0 ? 'Off' : `Every ${d} days`}
            </option>
          ))}
        </select>
        <span />
      </label>
      <label className="menu-check">
        <input type="checkbox" checked={debugOpen} onChange={toggleDebug} /> Debug overlay <span className="dim small">(F3)</span>
      </label>
    </div>
  );
}
