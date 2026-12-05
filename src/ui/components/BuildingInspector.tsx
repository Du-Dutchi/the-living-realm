import { useEffect, useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

/**
 * The building selected on the map: what it is, how far along it is, and the
 * player's controls over it — its place in the build queue, cancelling it
 * while unfinished, upgrading it to a newer age's style, or ordering it
 * pulled down once finished (two clicks to confirm).
 */
export function BuildingInspector() {
  const session = useGameSession();
  const id = useGameStore((s) => s.selectedBuildingId);
  const selectBuilding = useGameStore((s) => s.selectBuilding);
  useGameStore((s) => s.snapshot?.tick);
  const [confirming, setConfirming] = useState(false);
  const view = id === null ? null : session.simulation.getBuildingView(id);

  useEffect(() => setConfirming(false), [id]);
  useEffect(() => {
    if (id !== null && !view) selectBuilding(null);
  }, [id, view, selectBuilding]);
  if (!view) return null;

  const act = (fn: () => { ok: boolean; message: string }): void => {
    const r = fn();
    useGameStore.getState().showBuildMessage(r.message, r.ok);
    setConfirming(false);
  };
  const remove = (): void => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    act(() => (view.finished ? session.demolishBuilding(view.id) : session.cancelBuilding(view.id)));
  };

  return (
    <aside className="building-inspector panel" aria-label={`Building: ${view.name}`}>
      <div className="citizen-inspector__header">
        <div className="citizen-inspector__name">
          <strong>{view.name}</strong>
          <span>
            {view.settlement}
            {view.finished ? ` · ${view.levelName} style` : ''}
            {view.byPlayer ? ' · ordered by you' : ''}
          </span>
        </div>
        <button type="button" className="btn btn--small" onClick={() => selectBuilding(null)} aria-label="Close building details">
          ✕
        </button>
      </div>
      <p className="small">{view.stageLabel}</p>
      {view.defenceHealth && <p className="small">Health {view.defenceHealth}</p>}
      {view.progress !== null && (
        <div className="need">
          <span className="need__label">Progress</span>
          <span className="need__track">
            <span className="need__fill need__fill--good" style={{ width: `${Math.round(view.progress * 100)}%` }} />
          </span>
          <span className="need__value">{Math.round(view.progress * 100)}</span>
        </div>
      )}
      {view.materials && <p className="dim small">Materials on site: {view.materials}</p>}
      {view.residents > 0 && <p className="dim small">Home to {view.residents} {view.residents === 1 ? 'person' : 'people'}.</p>}
      {view.ranch && (
        <p className="small">
          Livestock {view.ranch.occupancy}
          {view.ranch.coming > 0 && ` · ${view.ranch.coming} being brought in`}
          <br />
          <span className="dim">{view.ranch.slaughter}</span>
        </p>
      )}
      <p className="dim small">{view.description}</p>
      {view.finished && view.upgrade.toLevel !== null && !view.workOrder && (
        <div className="building-inspector__row">
          <button type="button" className="btn btn--small" disabled={!view.upgrade.available} title={view.upgrade.reason ?? `Upgrade to the ${view.upgrade.toName}`} onClick={() => act(() => session.orderUpgrade(view.id))}>
            Upgrade
          </button>
          <span className="small">
            to the {view.upgrade.toName}: <span className="dim">{view.upgrade.gains}</span>
            <br />
            {view.upgrade.materials.map((m) => (
              <span key={m.good} className={m.have >= m.need ? 'is-good' : 'is-bad'}>
                {m.good} {m.have} / {m.need}{' '}
              </span>
            ))}
            {view.upgrade.reason && <span className="dim">· {view.upgrade.reason}</span>}
          </span>
        </div>
      )}
      {view.workOrder && (
        <div className="building-inspector__row">
          <button type="button" className="btn btn--small" onClick={() => act(() => session.cancelBuilding(view.id))}>
            {view.workOrder === 'demolish' ? 'Stop demolition' : 'Cancel upgrade'}
          </button>
          <span className="dim small">{view.workOrder === 'demolish' ? 'The building stays as it is.' : 'Delivered materials go back into store.'}</span>
        </div>
      )}

      {view.queuePosition !== null && (
        <div className="building-inspector__row">
          <span className="small">
            Queue: {view.queuePosition} of {view.queueLength}
          </span>
          <button type="button" className="btn btn--small" disabled={view.queuePosition <= 1} onClick={() => act(() => session.moveInBuildQueue(view.id, 'first'))} title="Build this first">
            ⇈ First
          </button>
          <button type="button" className="btn btn--small" disabled={view.queuePosition <= 1} onClick={() => act(() => session.moveInBuildQueue(view.id, 'up'))} title="Move up the queue">
            ▲
          </button>
          <button type="button" className="btn btn--small" disabled={view.queuePosition >= view.queueLength} onClick={() => act(() => session.moveInBuildQueue(view.id, 'down'))} title="Move down the queue">
            ▼
          </button>
        </div>
      )}
      {view.locked ? (
        <p className="dim small">{view.locked}</p>
      ) : view.demolishing ? null : (
        <div className="building-inspector__row">
          <button type="button" className={`btn btn--small ${confirming ? 'btn--danger' : ''}`} onClick={remove}>
            {confirming ? (view.finished ? 'Really pull it down?' : 'Really cancel?') : view.finished ? 'Demolish' : 'Cancel build'}
          </button>
          <span className="dim small">{view.finished ? 'Recovers' : 'Returns'}: {view.refund}</span>
        </div>
      )}
    </aside>
  );
}
