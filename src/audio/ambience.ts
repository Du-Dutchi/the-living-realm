/**
 * Ambience as data (pure, testable): what the camera can see becomes the
 * loudness of each environmental sound. Only tiles in sight count, so the
 * soundscape never gives away unexplored or unseen land.
 */
import type { VisualWeather } from '../game/visual/rules';

/** What the camera shows right now (counted over visible tiles only). */
export interface SceneSummary {
  /** Visible tiles in view. */
  readonly tiles: number;
  readonly river: number;
  readonly water: number;
  readonly forest: number;
  /** Citizens walking in view. */
  readonly walkers: number;
  /** Buildings under construction or repair in view. */
  readonly construction: number;
  /** Operating markets in view. */
  readonly markets: number;
  readonly zoom: number;
  /** 1 = full day, 0 = deep night. */
  readonly daylight: number;
  readonly season: number;
  readonly weather: VisualWeather;
}

export interface AmbienceLevels {
  readonly birds: number;
  readonly river: number;
  readonly wind: number;
  readonly rain: number;
  readonly construction: number;
  readonly footsteps: number;
  readonly market: number;
}

export const SILENCE: AmbienceLevels = { birds: 0, river: 0, wind: 0, rain: 0, construction: 0, footsteps: 0, market: 0 };

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const BIRD_SEASON = [1, 0.8, 0.45, 0.1] as const;
const WIND_SEASON = [0.12, 0.08, 0.3, 0.45] as const;

/** Loudness (0..1) of each ambient sound for a scene. */
export function ambienceLevels(s: SceneSummary): AmbienceLevels {
  if (s.tiles <= 0) return { ...SILENCE, wind: 0.15 };
  const near = clamp((s.zoom - 0.6) / 1.4);
  const season = ((s.season % 4) + 4) % 4;
  const wet = s.weather.kind === 'rain' ? s.weather.intensity : 0;
  const snow = s.weather.kind === 'snow' ? s.weather.intensity : 0;
  const green = clamp(s.forest / s.tiles + 0.25);
  return {
    birds: clamp(s.daylight * (BIRD_SEASON[season] ?? 0.5) * green * (1 - 0.7 * wet) * (0.5 + 0.5 * near)),
    river: clamp(((s.river * 4 + s.water) / s.tiles) * 4) * (0.4 + 0.6 * near),
    wind: clamp((WIND_SEASON[season] ?? 0.15) + (1 - near) * 0.15 + snow * 0.3 + wet * 0.1),
    rain: clamp(wet),
    construction: clamp(s.construction / 3) * near,
    footsteps: clamp(s.walkers / 8) * clamp((s.zoom - 1.4) / 1.2),
    market: clamp(s.markets) * near * clamp(s.daylight * 1.5),
  };
}
