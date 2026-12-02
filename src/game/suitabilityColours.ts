/**
 * Colour bands for the settlement suitability overlay, shared by the map
 * overlay and its legend so the two always agree. Scores are 0–100; 255
 * marks unexplored land, which is never coloured.
 */
export interface SuitabilityBand {
  readonly min: number;
  readonly label: string;
  readonly rgba: readonly [number, number, number, number];
}

/** Highest band first. */
export const SUITABILITY_BANDS: readonly SuitabilityBand[] = [
  { min: 80, label: 'Excellent', rgba: [40, 190, 70, 150] },
  { min: 65, label: 'Good', rgba: [140, 210, 60, 135] },
  { min: 50, label: 'Fair', rgba: [235, 210, 60, 120] },
  { min: 30, label: 'Poor', rgba: [235, 130, 40, 110] },
  { min: 1, label: 'Bad', rgba: [200, 50, 40, 100] },
  { min: 0, label: 'Unbuildable', rgba: [60, 20, 30, 70] },
];

export const SUITABILITY_UNKNOWN = 255;

export function suitabilityColour(score: number): readonly [number, number, number, number] | null {
  if (score === SUITABILITY_UNKNOWN) return null;
  for (const band of SUITABILITY_BANDS) if (score >= band.min) return band.rgba;
  return null;
}

export function suitabilityCss(band: SuitabilityBand): string {
  const [r, g, b] = band.rgba;
  return `rgb(${r}, ${g}, ${b})`;
}
