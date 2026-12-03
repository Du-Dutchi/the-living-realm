import { useCallback, useEffect, useRef, useState } from 'react';
import { loadSlot } from '../../app/gameActions';
import { deleteSave, download, exportSave, importSave, listSaves, renameSave, type SlotMeta } from '../../persistence';
import { useAppStore } from '../../state/appStore';

const AGE_NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Save slots: load, rename, export, delete; import a .realm file. */
export function SaveList({ onLoaded }: { onLoaded?: () => void }) {
  const [saves, setSaves] = useState<SlotMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setSaves(await listSaves());
    } catch (e) {
      setError(`Saves could not be read: ${e instanceof Error ? e.message : String(e)}`);
      setSaves([]);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = async (id: string, f: () => Promise<void>): Promise<void> => {
    setBusy(id);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const load = (meta: SlotMeta): Promise<void> =>
    run(meta.id, async () => {
      const notice = await loadSlot(meta);
      if (notice) useAppStore.getState().setNotice({ text: notice, tone: 'warning' });
      onLoaded?.();
    });

  return (
    <div className="save-list">
      {error && <p className="menu-error">{error}</p>}
      {saves === null ? (
        <p className="dim">Reading saves…</p>
      ) : saves.length === 0 ? (
        <p className="dim">No saved games yet.</p>
      ) : (
        <ul className="save-list__items">
          {saves.map((s) => (
            <li key={s.id} className="save">
              <div className="save__head">
                {renaming === s.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const name = new FormData(e.currentTarget).get('name');
                      void run(s.id, async () => {
                        await renameSave(s.id, String(name ?? ''));
                        setRenaming(null);
                        await refresh();
                      });
                    }}
                  >
                    <input name="name" defaultValue={s.name} maxLength={60} autoFocus aria-label="Save name" />
                    <button type="submit" className="btn btn--small">
                      OK
                    </button>
                  </form>
                ) : (
                  <strong>{s.name}</strong>
                )}
                {s.kind === 'auto' && <span className="badge">autosave</span>}
              </div>
              <div className="small dim">
                {s.summary.settlement}
                {s.summary.settlements > 1 ? ` and ${s.summary.settlements - 1} more` : ''} · {s.summary.population} people · Age {AGE_NUMERALS[s.summary.age - 1] ?? s.summary.age} ·{' '}
                {s.summary.season} Y{s.summary.year} · {s.difficulty} · seed {s.seed}
              </div>
              <div className="small dim">
                Saved {when(s.updatedAt)} · {(s.size / 1024).toFixed(0)} KB · v{s.gameVersion}
                {s.hasPrevious ? ' · previous version kept' : ''}
              </div>
              <div className="save__actions">
                <button type="button" className="btn btn--small" disabled={busy !== null} onClick={() => void load(s)}>
                  {busy === s.id ? 'Loading…' : 'Load'}
                </button>
                <button type="button" className="btn btn--small btn--quiet" disabled={busy !== null} onClick={() => setRenaming(s.id)}>
                  Rename
                </button>
                <button
                  type="button"
                  className="btn btn--small btn--quiet"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(s.id, async () => {
                      const { blob, filename } = await exportSave(s.id);
                      download(blob, filename);
                    })
                  }
                >
                  Export
                </button>
                {confirmDelete === s.id ? (
                  <>
                    <span className="small menu-error">Delete for good?</span>
                    <button
                      type="button"
                      className="btn btn--small"
                      onClick={() =>
                        void run(s.id, async () => {
                          await deleteSave(s.id);
                          setConfirmDelete(null);
                          await refresh();
                        })
                      }
                    >
                      Delete
                    </button>
                    <button type="button" className="btn btn--small btn--quiet" onClick={() => setConfirmDelete(null)}>
                      Keep
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn--small btn--quiet" disabled={busy !== null} onClick={() => setConfirmDelete(s.id)}>
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="save-list__import">
        <input
          ref={fileRef}
          type="file"
          accept=".realm,.json,application/json,application/gzip"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            void run('import', async () => {
              await importSave(file);
              await refresh();
            });
          }}
        />
        <button type="button" className="btn btn--small" disabled={busy !== null} onClick={() => fileRef.current?.click()}>
          {busy === 'import' ? 'Checking…' : 'Import a save file…'}
        </button>
        <span className="dim small"> .realm files exported from this game</span>
      </div>
    </div>
  );
}
