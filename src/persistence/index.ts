/**
 * Save games in the browser (IndexedDB via `idb`).
 *
 * Two stores: `slots` (small metadata, listed quickly) and `files` (the save
 * itself, gzip-compressed, plus the previous version of that slot). Saving
 * over a slot keeps the version it replaces, so a damaged save can be
 * recovered from the one before. Autosaves rotate through three slots.
 * Saves export to `.realm` files (gzip JSON) and import from them (plain
 * JSON is accepted too); every save is validated before it is stored or
 * loaded (see engine/persistence).
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import pkg from '../../package.json';
import { SaveError, createSave, loadSave, validateSave, type SaveFile, type SaveSummary } from '../engine/persistence';
import type { Simulation, SimulationOptions } from '../engine';

export const GAME_VERSION: string = pkg.version;
export const AUTOSAVE_SLOTS = 3;
const DB_NAME = 'living-realm';
const DB_VERSION = 1;

export interface SlotMeta {
  readonly id: string;
  readonly name: string;
  readonly kind: 'manual' | 'auto';
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly gameVersion: string;
  readonly saveVersion: number;
  readonly seed: number;
  readonly difficulty: string;
  readonly summary: SaveSummary;
  /** Compressed size in bytes. */
  readonly size: number;
  readonly hasPrevious: boolean;
}

interface FileRecord {
  readonly id: string;
  readonly current: Blob;
  readonly previous: Blob | null;
}

interface RealmDB extends DBSchema {
  slots: { key: string; value: SlotMeta; indexes: { updatedAt: string } };
  files: { key: string; value: FileRecord };
}

let dbPromise: Promise<IDBPDatabase<RealmDB>> | null = null;

function db(): Promise<IDBPDatabase<RealmDB>> {
  dbPromise ??= openDB<RealmDB>(DB_NAME, DB_VERSION, {
    upgrade(database) {
      const slots = database.createObjectStore('slots', { keyPath: 'id' });
      slots.createIndex('updatedAt', 'updatedAt');
      database.createObjectStore('files', { keyPath: 'id' });
    },
  });
  return dbPromise;
}

// ── Encoding ─────────────────────────────────────────────────────────────

const GZIP_MAGIC = [0x1f, 0x8b] as const;

async function compress(text: string): Promise<Blob> {
  const blob = new Blob([text], { type: 'application/json' });
  if (typeof CompressionStream === 'undefined') return blob;
  return new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
}

/** Text from a stored or imported blob: gzip (detected by its magic bytes) or plain JSON. */
async function decompress(blob: Blob): Promise<string> {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (head[0] === GZIP_MAGIC[0] && head[1] === GZIP_MAGIC[1]) {
    if (typeof DecompressionStream === 'undefined') throw new SaveError('This browser cannot read compressed saves.', 'version');
    try {
      return await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } catch {
      throw new SaveError('The save file is damaged (it could not be decompressed).', 'damaged');
    }
  }
  return blob.text();
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new SaveError('The save file is damaged (it is not complete).', 'damaged');
  }
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Name for an exported file: the save's name, made safe for file systems. */
export function exportFileName(name: string): string {
  const safe = name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'realm';
  return `${safe}.realm`;
}

/** Which autosave slot to write next: an empty one, else the oldest. */
export function nextAutosaveSlot(existing: ReadonlyArray<Pick<SlotMeta, 'id' | 'kind' | 'updatedAt'>>): string {
  const autos = existing.filter((s) => s.kind === 'auto');
  for (let n = 1; n <= AUTOSAVE_SLOTS; n++) if (!autos.some((s) => s.id === `auto-${n}`)) return `auto-${n}`;
  return [...autos].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))[0]?.id ?? 'auto-1';
}

// ── Slots ────────────────────────────────────────────────────────────────

export async function listSaves(): Promise<SlotMeta[]> {
  const all = await (await db()).getAll('slots');
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function latestSave(): Promise<SlotMeta | null> {
  return (await listSaves())[0] ?? null;
}

async function store(file: SaveFile, opts: { id: string; name: string; kind: 'manual' | 'auto' }): Promise<SlotMeta> {
  const database = await db();
  const blob = await compress(JSON.stringify(file));
  const old = await database.get('files', opts.id);
  const oldMeta = await database.get('slots', opts.id);
  const now = new Date().toISOString();
  const meta: SlotMeta = {
    id: opts.id,
    name: opts.name,
    kind: opts.kind,
    createdAt: oldMeta?.createdAt ?? now,
    updatedAt: now,
    gameVersion: file.gameVersion,
    saveVersion: file.version,
    seed: file.seed,
    difficulty: file.difficulty,
    summary: file.summary,
    size: blob.size,
    hasPrevious: old !== undefined,
  };
  const tx = database.transaction(['slots', 'files'], 'readwrite');
  await Promise.all([tx.objectStore('files').put({ id: opts.id, current: blob, previous: old?.current ?? null }), tx.objectStore('slots').put(meta), tx.done]);
  return meta;
}

/** Saves the game in a slot (a new one unless `id` is given). */
export async function saveGame(sim: Simulation, opts: { id?: string; name: string; kind?: 'manual' | 'auto' }): Promise<SlotMeta> {
  const file = createSave(sim, GAME_VERSION, new Date().toISOString());
  return store(file, { id: opts.id ?? newId('save'), name: opts.name.trim() || 'Unnamed realm', kind: opts.kind ?? 'manual' });
}

/** Autosaves into the next of the rotating autosave slots. */
export async function autosave(sim: Simulation): Promise<SlotMeta> {
  const id = nextAutosaveSlot(await listSaves());
  const s = sim.getSaveSummary();
  return saveGame(sim, { id, name: `Autosave: ${s.settlement}, ${s.season} Y${s.year}`, kind: 'auto' });
}

async function readSave(blob: Blob): Promise<SaveFile> {
  return validateSave(parse(await decompress(blob)));
}

/**
 * Loads a slot. If its current version is damaged, falls back to the version
 * it replaced (and says so). Throws SaveError when neither can be read.
 */
export async function loadGame(id: string, options: Omit<SimulationOptions, 'seed' | 'difficulty'> = {}): Promise<{ sim: Simulation; meta: SlotMeta; recovered: boolean }> {
  const database = await db();
  const [meta, file] = await Promise.all([database.get('slots', id), database.get('files', id)]);
  if (!meta || !file) throw new SaveError('That save no longer exists.', 'invalid');
  try {
    return { sim: loadSave(await readSave(file.current), options), meta, recovered: false };
  } catch (first) {
    if (!file.previous) throw first;
    try {
      const sim = loadSave(await readSave(file.previous), options);
      return { sim, meta, recovered: true };
    } catch {
      throw first;
    }
  }
}

export async function deleteSave(id: string): Promise<void> {
  const database = await db();
  const tx = database.transaction(['slots', 'files'], 'readwrite');
  await Promise.all([tx.objectStore('slots').delete(id), tx.objectStore('files').delete(id), tx.done]);
}

export async function renameSave(id: string, name: string): Promise<void> {
  const database = await db();
  const meta = await database.get('slots', id);
  if (!meta) return;
  await database.put('slots', { ...meta, name: name.trim() || meta.name });
}

/** The stored file of a slot, for download. */
export async function exportSave(id: string): Promise<{ blob: Blob; filename: string }> {
  const database = await db();
  const [meta, file] = await Promise.all([database.get('slots', id), database.get('files', id)]);
  if (!meta || !file) throw new SaveError('That save no longer exists.', 'invalid');
  return { blob: file.current, filename: exportFileName(meta.name) };
}

/** Validates a `.realm` (or JSON) file and stores it as a new save. Nothing is stored if it is invalid. */
export async function importSave(file: Blob, name?: string): Promise<SlotMeta> {
  const save = await readSave(file);
  // Prove it loads into its world before accepting it.
  loadSave(save).dispose();
  const label = name ?? `Imported: ${save.summary.settlement}, ${save.summary.season} Y${save.summary.year}`;
  return store(save, { id: newId('import'), name: label, kind: 'manual' });
}

/** Offers a blob to the player as a download. */
export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export { SaveError };
