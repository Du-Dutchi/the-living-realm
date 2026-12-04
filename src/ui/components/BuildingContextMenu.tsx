import { useEffect, useRef, useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

const WIDTH = 260;

/**
 * Right-click menu on a building: its name and age, a few key numbers, the
 * upgrade line (each material "have / need", or why it can't be upgraded),
 * and Upgrade, Demolish and Details. Reads the same view as the inspector.
 * Closes on Esc (keyboard shortcuts), a click outside, or the building going.
 */
export function BuildingContextMenu() {
  const session = useGameSession();
  const menu = useGameStore((s) => s.buildingMenu);
  const close = useGameStore((s) => s.closeBuildingMenu);
  useGameStore((s) => s.snapshot?.tick);
  const [confirming, setConfirming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const view = menu ? session.simulation.getBuildingView(menu.id) : null;

  useEffect(() => setConfirming(false), [menu?.id]);
  // The building is gone: nothing to show.
  useEffect(() => {
    if (menu && !view) close();
  }, [menu, view, close]);
  // Keyboard reachable: focus lands on the first button.
  useEffect(() => {
    if (menu) ref.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
  }, [menu?.id, menu?.x, menu?.y]);
  // A click anywhere else closes it.
  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [menu, close]);
  if (!menu || !view) return null;

  const act = (fn: () => { ok: boolean; message: string }): void => {
    const r = fn();
    useGameStore.getState().showBuildMessage(r.message, r.ok);
    close();
  };
  const up = view.upgrade;
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - WIDTH - 8));
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - 300));

  return (
    <div ref={ref} className="building-menu panel" role="menu" aria-label={`${view.name} actions`} style={{ left, top, width: WIDTH }}>
      <div className="building-menu__title">
        <strong>{view.name}</strong>
        <span className="dim">{view.levelName} style</span>
      </div>
      <p className="small building-menu__stage">{view.stageLabel}</p>
      {view.stats.length > 0 && (
        <dl className="building-menu__stats">
          {view.stats.map((s) => (
            <div key={s.label}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {view.finished && up.toLevel !== null && (
        <div className="building-menu__upgrade">
          <span className="small">
            Upgrade to the {up.toName}: <span className="dim">{up.gains}</span>
          </span>
          <span className="small">
            {up.materials.map((m) => (
              <span key={m.good} className={m.have >= m.need ? 'is-good' : 'is-bad'}>
                {m.good} {m.have} / {m.need}{' '}
              </span>
            ))}
          </span>
          {up.reason ? <span className="dim small">{up.reason}</span> : up.shortfall && <span className="dim small">{up.shortfall}: the order waits in the build queue.</span>}
        </div>
      )}
      {view.finished && up.toLevel === null && <p className="dim small">Already the newest style.</p>}
      <div className="building-inspector__row">
        {view.finished && !view.workOrder && (
          <button type="button" role="menuitem" className="btn btn--small" disabled={!up.available} title={up.reason ?? `Upgrade to the ${up.toName}`} onClick={() => act(() => session.orderUpgrade(view.id))}>
            Upgrade
          </button>
        )}
        {view.workOrder && (
          <button type="button" role="menuitem" className="btn btn--small" onClick={() => act(() => session.cancelBuilding(view.id))}>
            {view.workOrder === 'demolish' ? 'Stop demolition' : 'Cancel upgrade'}
          </button>
        )}
        {!view.locked && !view.demolishing && (
          <button
            type="button"
            role="menuitem"
            className={`btn btn--small ${confirming ? 'btn--danger' : ''}`}
            onClick={() => (confirming ? act(() => (view.finished ? session.demolishBuilding(view.id) : session.cancelBuilding(view.id))) : setConfirming(true))}
            title={`${view.finished ? 'Recovers' : 'Returns'}: ${view.refund}`}
          >
            {confirming ? (view.finished ? 'Really pull it down?' : 'Really cancel?') : view.finished ? 'Demolish' : 'Cancel build'}
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          className="btn btn--small"
          onClick={() => {
            useGameStore.getState().selectBuilding(view.id);
            close();
          }}
        >
          Details…
        </button>
      </div>
    </div>
  );
}
