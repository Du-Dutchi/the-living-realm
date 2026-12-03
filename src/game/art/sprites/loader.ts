/**
 * Finds the pre-rendered sprite manifest for this session (graphics Phase 05).
 *
 * - default: `assets/sprites/manifest.json` (ships empty until rendered art lands);
 * - `?sprites=<set>`: `assets/sprites/<set>/manifest.json` (e.g. a pipeline test set);
 * - `?sprites=off`: procedural art only.
 *
 * A missing or invalid manifest is not an error: the procedural art is used.
 */
import { MANIFEST_VERSION, type SpriteEntry } from './manifest';

export function spriteManifestUrl(search: string, base: string): string | null {
  const set = new URLSearchParams(search).get('sprites');
  if (set === 'off') return null;
  if (set && /^[a-z0-9_-]+$/i.test(set)) return `${base}assets/sprites/${set}/manifest.json`;
  return `${base}assets/sprites/manifest.json`;
}

export interface LoadedManifest {
  /** Directory the files are relative to (ends with '/'). */
  readonly dir: string;
  readonly sprites: readonly SpriteEntry[];
}

export async function fetchSpriteManifest(url: string): Promise<LoadedManifest | null> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    const json = (await res.json()) as { version?: number; sprites?: SpriteEntry[] };
    if (json.version !== MANIFEST_VERSION || !Array.isArray(json.sprites)) return null;
    return { dir: url.slice(0, url.lastIndexOf('/') + 1), sprites: json.sprites };
  } catch {
    return null;
  }
}
