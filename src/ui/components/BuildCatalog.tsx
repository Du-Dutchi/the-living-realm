import { useEffect, useMemo, useRef } from 'react';
import type { CatalogEntry, Good, PathGrade } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { Icon, type IconName } from '../icons';

const GOOD_ICONS: Readonly<Record<string, IconName>> = { wood: 'wood', stone: 'stone', food: 'food', tools: 'tools', firewood: 'firewood' };

function Cost({ cost }: { cost: Readonly<Partial<Record<Good, number>>> }) {
  const parts = Object.entries(cost).filter(([, n]) => (n ?? 0) > 0);
  if (parts.length === 0) return <span className="dim">free</span>;
  return (
    <span className="build-cost">
      {parts.map(([g, n]) => (
        <span key={g} className="build-cost__item" title={g}>
          {GOOD_ICONS[g] ? <Icon name={GOOD_ICONS[g] as IconName} size={12} /> : g} {n}
        </span>
      ))}
    </span>
  );
}

/**
 * The build catalog (B): every building the realm knows how to raise, what it
 * costs, and what the council thinks is needed. Pick one, then click the map
 * to place it (Shift-click to place several, right click or Esc to stop).
 * Below: the build queue, which decides what the builders work on first.
 */
export function BuildCatalog() {
  const session = useGameSession();
  const open = useGameStore((s) => s.buildOpen);
  const placing = useGameStore((s) => s.placing);
  // Every published snapshot (several a second, and at once after a command, paused or not).
  const snapshot = useGameStore((s) => s.snapshot);
  const viewed = useGameStore((s) => s.viewedSettlementId);
  const setPlacing = useGameStore((s) => s.setPlacing);
  const setBuildOpen = useGameStore((s) => s.setBuildOpen);
  const selectBuilding = useGameStore((s) => s.selectBuilding);
  const catalog = useMemo(() => (open ? session.simulation.getBuildCatalog(viewed ?? undefined) : []), [open, session, viewed, snapshot]);
  const queue = useMemo(() => (open ? session.simulation.getBuildQueueView(viewed ?? undefined) : []), [open, session, viewed, snapshot]);
  const pathOrders = useMemo(() => (open ? session.simulation.getPathOrders(viewed ?? undefined) : []), [open, session, viewed, snapshot]);
  const pathKinds = useMemo(() => session.simulation.getPathKinds(), [session]);
  const pathing = useGameStore((s) => s.pathing);
  const setPathing = useGameStore((s) => s.setPathing);
  if (!open) return null;
  const pickPath = (level: PathGrade): void => setPathing(pathing === level ? null : level);

  const pick = (e: CatalogEntry): void => {
    if (!e.unlocked) return;
    setPlacing(placing === e.type ? null : e.type);
  };
  const act = (fn: () => { ok: boolean; message: string }): void => {
    const r = fn();
    useGameStore.getState().showBuildMessage(r.message, r.ok);
  };

  return (
    <section className="build-catalog panel" aria-label="Build catalog">
      <header className="build-catalog__head">
        <strong>Build</strong>
        <span className="dim small">
          {pathing ? 'Drag across the map to lay the path · right click or Esc to stop' : 'Pick a building, then click the map · Shift-click to place more · right click or Esc to stop'}
        </span>
        <button type="button" className="btn btn--small btn--quiet" onClick={() => setBuildOpen(false)} aria-label="Close build catalog (B)">
          ✕
        </button>
      </header>
      <div className="build-catalog__grid" role="listbox" aria-label="Buildings">
        {pathKinds.map((k) => (
          <button
            key={`path-${k.level}`}
            type="button"
            role="option"
            aria-selected={pathing === k.level}
            className={`build-card build-card--path ${pathing === k.level ? 'is-active' : ''}`}
            onClick={() => pickPath(k.level)}
            title={`${k.description}

Drag across the map to lay it. Goes on any land: grass, sand, forest, hills. Ordering a grade above the next pays for every step.`}
          >
            <span className="build-card__name">{k.name}</span>
            <span className="build-card__meta">
              per tile · <Cost cost={k.cost} />
            </span>
            <span className="build-card__count small dim">{Math.round((1 / k.costFactor - 1) * 100)} % quicker walking</span>
          </button>
        ))}
        {catalog.map((e) => (
          <button
            key={e.type}
            type="button"
            role="option"
            aria-selected={placing === e.type}
            className={`build-card ${placing === e.type ? 'is-active' : ''} ${e.unlocked ? '' : 'is-locked'} ${e.advice ? 'is-advised' : ''}`}
            onClick={() => pick(e)}
            title={e.unlocked ? `${e.description}${e.advice ? `\n\nCouncil: ${e.advice}` : ''}` : 'Not yet known: research the technology that unlocks it.'}
            disabled={!e.unlocked}
          >
            <span className="build-card__name">
              {e.name}
              {e.advice && <span className="build-card__flag" aria-label="The council recommends this">!</span>}
            </span>
            <span className="build-card__meta">
              {e.width}×{e.height} · <Cost cost={e.cost} />
            </span>
            <span className={`build-card__count small ${e.affordable ? 'dim' : 'build-card__short'}`}>
              {e.unlocked ? `${e.operating} built${e.underway > 0 ? ` · ${e.underway} under way` : ''}${e.affordable ? '' : ' · short of materials'}` : 'Locked'}
            </span>
          </button>
        ))}
      </div>
      <div className="build-queue">
        <div className="build-queue__title small">
          Build queue {queue.length > 0 ? `(${queue.length})` : ''}
          <span className="dim"> · first in line gets materials and builders first</span>
        </div>
        {queue.length === 0 && <p className="dim small">Nothing ordered. Pick a building above.</p>}
        <ol className="build-queue__list">
          {queue.map((q, i) => (
            <li key={q.id} className="build-queue__item">
              <button type="button" className="link" onClick={() => { selectBuilding(q.id); session.camera.focusTile(q.location.x, q.location.y); }}>
                {q.name}
                {q.work === 'upgrade' ? ' · upgrade' : q.work === 'demolish' ? ' · pull down' : ''}
              </button>
              <span className="build-queue__stage dim small">
                {q.stageLabel}
                {q.progress > 0 ? ` · ${Math.round(q.progress * 100)}%` : ''}
              </span>
              <span className="build-queue__actions">
                <button type="button" className="btn btn--small" disabled={i === 0} onClick={() => act(() => session.moveInBuildQueue(q.id, 'first'))} title="Build this first">
                  ⇈
                </button>
                <button type="button" className="btn btn--small" disabled={i === 0} onClick={() => act(() => session.moveInBuildQueue(q.id, 'up'))} title="Move up">
                  ▲
                </button>
                <button type="button" className="btn btn--small" disabled={i === queue.length - 1} onClick={() => act(() => session.moveInBuildQueue(q.id, 'down'))} title="Move down">
                  ▼
                </button>
                <button type="button" className="btn btn--small" onClick={() => act(() => session.cancelBuilding(q.id))} title="Cancel: delivered materials go back into store">
                  ✕
                </button>
              </span>
            </li>
          ))}
        </ol>
        {pathOrders.length > 0 && (
          <>
            <div className="build-queue__title small">Paths ({pathOrders.length})</div>
            <ol className="build-queue__list">
              {pathOrders.map((p) => (
                <li key={`p${p.id}`} className="build-queue__item">
                  <button type="button" className="link" onClick={() => session.camera.focusTile(p.at.x, p.at.y)}>
                    {p.name} · {p.tiles} tile{p.tiles === 1 ? '' : 's'}
                  </button>
                  <span className="build-queue__stage dim small">{p.waiting ?? `${p.done}/${p.tiles} laid · ${Math.round(p.progress * 100)}%`}</span>
                  <span className="build-queue__actions">
                    <button type="button" className="btn btn--small" onClick={() => act(() => session.cancelPathOrder(p.id))} title="Cancel: materials for tiles not yet laid go back into store">
                      ✕
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </section>
  );
}

/**
 * Keeps the placement check up to date for the hovered tile (the scene draws
 * it green or red), orders the building when the map is clicked, and shows
 * the hint: why a spot is refused, or what the site offers.
 */
export function PlacementHint() {
  const session = useGameSession();
  const placing = useGameStore((s) => s.placing);
  const hovered = useGameStore((s) => s.hoveredTile);
  const tick = useGameStore((s) => s.snapshot?.tick ?? 0);
  const check = useGameStore((s) => s.placementCheck);
  const request = useGameStore((s) => s.placeRequest);
  const message = useGameStore((s) => s.buildMessage);
  const handled = useRef(request?.seq ?? 0);
  const pathing = useGameStore((s) => s.pathing);
  const stroke = useGameStore((s) => s.pathStroke);
  const pathCheck = useGameStore((s) => s.pathCheck);
  const pathRequest = useGameStore((s) => s.pathRequest);
  const pathHandled = useRef(pathRequest?.seq ?? 0);

  // The check follows the cursor, and the world (refreshed a few times a second).
  const slot = Math.floor(tick / 5);
  useEffect(() => {
    const store = useGameStore.getState();
    if (!placing || !hovered) {
      if (store.placementCheck) store.setPlacementCheck(null);
      return;
    }
    store.setPlacementCheck(session.simulation.checkPlacement(placing, hovered.x, hovered.y));
  }, [placing, hovered, slot, session]);

  // Laying paths: check the stroke being dragged, or the hovered tile.
  useEffect(() => {
    const store = useGameStore.getState();
    if (!pathing) {
      if (store.pathCheck) store.setPathCheck(null);
      return;
    }
    const tiles = stroke.length > 0 ? stroke : hovered ? [hovered] : [];
    store.setPathCheck(tiles.length > 0 ? { tiles, reasons: session.simulation.checkPath(tiles, pathing) } : null);
  }, [pathing, stroke, hovered, slot, session]);

  // A finished stroke: order it.
  useEffect(() => {
    if (!pathRequest || pathRequest.seq === pathHandled.current) return;
    pathHandled.current = pathRequest.seq;
    const grade = useGameStore.getState().pathing;
    if (!grade) return;
    const result = session.orderPath(pathRequest.tiles, grade);
    useGameStore.getState().showBuildMessage(result.message, result.ok);
  }, [pathRequest, session]);

  // A click on the map while placing.
  useEffect(() => {
    if (!request || request.seq === handled.current) return;
    handled.current = request.seq;
    const store = useGameStore.getState();
    const type = store.placing;
    if (!type) return;
    const result = session.orderBuilding(type, request.x, request.y);
    store.showBuildMessage(result.message, result.ok);
    if (result.ok && !request.keep) store.setPlacing(null);
    else store.setPlacementCheck(session.simulation.checkPlacement(type, request.x, request.y));
  }, [request, session]);

  // Messages fade after a few seconds.
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => {
      if (useGameStore.getState().buildMessage?.seq === message.seq) useGameStore.setState({ buildMessage: null });
    }, 4000);
    return () => window.clearTimeout(t);
  }, [message]);

  if (pathing) {
    const kind = session.simulation.getPathKinds().find((k) => k.level === pathing);
    const tiles = pathCheck?.tiles.length ?? 0;
    const bad = pathCheck?.reasons.filter((r) => r !== null) ?? [];
    const good = tiles - bad.length;
    return (
      <div className={`build-hint panel small ${tiles > 0 && good === 0 ? 'build-hint--bad' : ''}`} role="status">
        <strong>Laying {kind?.name.toLowerCase() ?? 'path'}</strong>
        {stroke.length > 1 ? (
          <> · {good} tile{good === 1 ? '' : 's'}{bad.length > 0 ? `, ${bad.length} skipped (${bad[0]})` : ''}</>
        ) : tiles > 0 && bad[0] ? (
          <> · {bad[0]}</>
        ) : (
          <> · Drag across the map to lay it</>
        )}
        {message && <span className={`build-hint__note ${message.ok ? '' : 'build-hint__note--bad'}`}>{message.text}</span>}
      </div>
    );
  }
  if (!placing) {
    return message ? <div className={`build-hint panel small ${message.ok ? '' : 'build-hint--bad'}`}>{message.text}</div> : null;
  }
  const name = session.simulation.getBuildCatalog(viewedSettlement()).find((e) => e.type === placing)?.name ?? placing;
  return (
    <div className={`build-hint panel small ${check && !check.ok ? 'build-hint--bad' : ''}`} role="status">
      <strong>Placing {name.toLowerCase()}</strong>
      {check ? (
        check.ok ? (
          <>
            {' '}
            · Click to order it{check.quality !== null ? ` · site quality ${Math.round(check.quality * 100)}%` : ''}
            {check.notes.map((n) => (
              <span key={n} className="build-hint__note">
                {n}
              </span>
            ))}
          </>
        ) : (
          <> · {check.reason}</>
        )
      ) : (
        <> · Move over the map</>
      )}
      {message && message.text !== check?.reason && <span className={`build-hint__note ${message.ok ? '' : 'build-hint__note--bad'}`}>{message.text}</span>}
    </div>
  );
}

