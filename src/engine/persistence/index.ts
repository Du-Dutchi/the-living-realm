/**
 * Save files (headless; the browser stores them, see src/persistence).
 *
 * A save holds the seed (the world's unchanging layers are regenerated from
 * it), the tick, the gameplay generator's state, and the whole simulation
 * state encoded losslessly (codec.ts), with a checksum. Loading rebuilds a
 * Simulation from the seed, then restores the state into it and rebuilds
 * its caches (paths, sight, explored regions). Saves carry a format version;
 * older versions are migrated, newer ones refused with a clear reason, and
 * damaged ones detected before anything is changed.
 */
import { Simulation, type SimulationOptions } from '../core/Simulation';
import type { DifficultyId } from '../config/hazards';
import { CodecError, checksum, decode, encode } from './codec';

export { CodecError, checksum, decode, encode, base64ToBytes, bytesToBase64 } from './codec';

export const SAVE_FORMAT = 'living-realm-save';
/** Bump when the saved shape changes, and add a migration from the previous version. */
export const SAVE_VERSION = 13;

/** Shown in save lists without loading the whole state. */
export interface SaveSummary {
  readonly settlement: string;
  readonly settlements: number;
  readonly population: number;
  readonly day: number;
  readonly year: number;
  readonly season: string;
  readonly age: number;
}

export interface SaveFile {
  readonly format: typeof SAVE_FORMAT;
  readonly version: number;
  readonly gameVersion: string;
  readonly savedAt: string;
  readonly seed: number;
  readonly tick: number;
  readonly rng: number;
  readonly difficulty: DifficultyId;
  readonly summary: SaveSummary;
  readonly checksum: string;
  /** Encoded SimulationState (see codec.ts). */
  readonly state: unknown;
}

export class SaveError extends Error {
  constructor(
    message: string,
    /** 'damaged' (unreadable or failed its checksum), 'version' (newer or unknown format), 'invalid' (readable but inconsistent). */
    readonly kind: 'damaged' | 'version' | 'invalid',
  ) {
    super(message);
  }
}

/**
 * Upgrades a save of `version` to `version + 1`.
 * 1 → 2: wildlife arrived. An older save has none, so the loaded game keeps
 * the herds and flocks of a new world from the same seed (Simulation.importState
 * leaves state the save lacks as built).
 * 2 → 3: the player orders buildings. Buildings gain a queue order (their id)
 * and an ordered-by-player flag (false); the planner switches to advice
 * (Simulation.importState fills these in).
 * 3 → 4: rabbits and wild sheep join the wildlife, and goats become livestock.
 * An older world has none of the new species at first: their herds arrive
 * from beyond the realm's sight at their regrowth rate. The hunting tally
 * gains zero counts for them (Simulation.importState).
 *
 * 4 → 5: ranches. Animals gain a handler and a pen (none, for an older
 * world), and citizens a tally of game taken (Simulation.importState).
 * 5 → 6: building levels. Each building gains its level, taken from the age
 * it was finished in (so it looks as before), and no upgrade order
 * (Simulation.importState).
 */
export const MIGRATIONS: Readonly<Record<number, (save: Record<string, unknown>) => Record<string, unknown>>> = {
  1: (save) => ({ ...save, version: 2 }),
  2: (save) => ({ ...save, version: 3 }),
  3: (save) => ({ ...save, version: 4 }),
  4: (save) => ({ ...save, version: 5 }),
  5: (save) => ({ ...save, version: 6 }),
  // Saves without corruption receive a grace period during Simulation.importState.
  6: (save) => ({ ...save, version: 7 }),
  7: (save) => ({ ...save, version: 8 }),
  8: (save) => ({ ...save, version: 9 }),
  // Older saves start with no tower shots in flight (restoreCorruption).
  9: (save) => ({ ...save, version: 10 }),
  // restoreCorruption rescales pending vine growth deadlines to the current pace.
  10: (save) => ({ ...save, version: 11 }),
  // Simulation.importState preserves citizen ages from the former 200-tick day.
  11: (save) => ({ ...save, version: 12 }),
  // Earlier saves begin with no recorded vine retraction (restoreCorruption).
  12: (save) => ({ ...save, version: 13 }),
};

/** Keys of the state that are rebuilt rather than saved. */
const TRANSIENT = new Set(['changes']);

/**
 * A fingerprint of the whole simulation (state, tick, generator position and
 * path cache): equal digests mean equal realms. Used to prove that drawing
 * the realm never changes it (graphics Phase 01) and for save checks.
 */
export function stateDigest(sim: Simulation): string {
  const exported = sim.exportState();
  return `${exported.tick}:${exported.rng}:${checksum(JSON.stringify(encode(exported.state, TRANSIENT)))}`;
}

/** Builds a save from a running simulation. The host supplies the game version and the time (the engine never reads the clock). */
export function createSave(sim: Simulation, gameVersion: string, savedAt: string): SaveFile {
  const exported = sim.exportState();
  const state = encode(exported.state, TRANSIENT);
  const sum = checksum(JSON.stringify(state));
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    gameVersion,
    savedAt,
    seed: exported.seed,
    tick: exported.tick,
    rng: exported.rng,
    difficulty: exported.difficulty,
    summary: sim.getSaveSummary(),
    checksum: sum,
    state,
  };
}

/** Checks a parsed save, migrating older versions. Throws SaveError; never returns a broken save. */
export function validateSave(raw: unknown): SaveFile {
  if (!raw || typeof raw !== 'object') throw new SaveError('This is not a save file.', 'damaged');
  let save = raw as Record<string, unknown>;
  if (save.format !== SAVE_FORMAT) throw new SaveError('This file has an unrecognized save format.', 'damaged');
  if (typeof save.version !== 'number' || !Number.isInteger(save.version) || save.version < 1) throw new SaveError('The save has no valid version.', 'damaged');
  if (save.version > SAVE_VERSION) throw new SaveError(`This save was made by a newer version of the game (save format ${save.version}; this game reads up to ${SAVE_VERSION}).`, 'version');
  while ((save.version as number) < SAVE_VERSION) {
    const step = MIGRATIONS[save.version as number];
    if (!step) throw new SaveError(`No way to upgrade a version ${String(save.version)} save.`, 'version');
    save = step(save);
  }
  for (const [k, t] of [
    ['seed', 'number'],
    ['tick', 'number'],
    ['rng', 'number'],
    ['checksum', 'string'],
    ['state', 'object'],
  ] as const) {
    if (typeof save[k] !== t || save[k] === null) throw new SaveError(`The save is missing its ${k}.`, 'damaged');
  }
  if ((save.tick as number) < 0 || !Number.isInteger(save.tick)) throw new SaveError('The save has an impossible date.', 'invalid');
  if (checksum(JSON.stringify(save.state)) !== save.checksum) throw new SaveError('The save is damaged: its contents do not match their checksum.', 'damaged');
  return save as unknown as SaveFile;
}

/** Rebuilds a simulation from a save. Throws SaveError if anything is wrong; the save is untouched. */
export function loadSave(raw: unknown, options: Omit<SimulationOptions, 'seed' | 'difficulty'> = {}): Simulation {
  const save = validateSave(raw);
  let state: unknown;
  try {
    state = decode(save.state);
  } catch (e) {
    throw new SaveError(`The save is damaged: ${e instanceof CodecError ? e.message : 'unreadable state'}.`, 'damaged');
  }
  const sim = new Simulation({ ...options, seed: save.seed, difficulty: save.difficulty ?? 'standard' });
  try {
    sim.importState(state, save.tick, save.rng);
  } catch (e) {
    sim.dispose();
    throw new SaveError(`The save does not fit its world: ${e instanceof Error ? e.message : String(e)}`, 'invalid');
  }
  return sim;
}
