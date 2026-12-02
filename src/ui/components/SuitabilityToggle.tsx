import { SUITABILITY_BANDS, suitabilityCss } from '../../game/suitabilityColours';
import { useGameStore } from '../../state/gameStore';

/** Button that shows or hides the settlement suitability overlay (V). */
export function SuitabilityToggle({ compact = false }: { compact?: boolean }) {
  const on = useGameStore((s) => s.suitabilityOverlay);
  const toggle = useGameStore((s) => s.toggleSuitability);
  return (
    <button
      type="button"
      className={`btn btn--small ${on ? 'is-active' : ''}`}
      onClick={toggle}
      aria-pressed={on}
      title="Settlement suitability overlay: how good the known land is for a settlement (V)"
    >
      {compact ? 'Sites' : on ? 'Hide suitability overlay' : 'Show suitability overlay'}
    </button>
  );
}

/** Colour key for the overlay. */
export function SuitabilityLegend() {
  return (
    <ul className="legend">
      {SUITABILITY_BANDS.map((band) => (
        <li key={band.label}>
          <i style={{ background: suitabilityCss(band) }} /> {band.label}
          {band.min > 0 ? ` (${band.min}+)` : ''}
        </li>
      ))}
      <li>
        <i style={{ background: '#0d0f16' }} /> Unexplored (not rated)
      </li>
    </ul>
  );
}
