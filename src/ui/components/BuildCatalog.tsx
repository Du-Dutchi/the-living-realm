import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { TECHNOLOGIES, type BuildingType, type Good } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { Icon, type IconName } from '../icons';
import { InfoSection } from './InfoSection';

const GOOD_ICONS: Readonly<Record<string, IconName>> = { wood: 'wood', stone: 'stone', food: 'food', tools: 'tools', firewood: 'firewood' };
const GOOD_LABELS: Readonly<Partial<Record<Good, string>>> = { wood: 'timber' };

const BUILD_TABS = [
  { id: 'paths', label: 'Paths', icon: 'map' },
  { id: 'living', label: 'Living', icon: 'settlement' },
  { id: 'agriculture', label: 'Agriculture', icon: 'food' },
  { id: 'defense', label: 'Defense', icon: 'age' },
] as const;

type BuildTab = (typeof BUILD_TABS)[number]['id'];

const BUILDING_TABS: Readonly<Record<BuildingType, Exclude<BuildTab, 'paths'> | null>> = {
  communal_hall: null,
  house: 'living',
  well: 'living',
  warehouse: 'living',
  lumber_camp: 'living',
  quarry: 'living',
  workshop: 'living',
  market: 'living',
  scriptorium: 'living',
  farm: 'agriculture',
  granary: 'agriculture',
  ranch: 'agriculture',
  fence: 'defense',
  gate: 'defense',
  wall: 'defense',
  tower: 'defense',
};

const BUILDING_RESEARCH = new Map(TECHNOLOGIES.flatMap((tech) =>
  (tech.buildings ?? []).map((type) => [type, tech.name] as const)));

function Cost({ cost }: { cost: Readonly<Partial<Record<Good, number>>> }) {
  const parts = (Object.entries(cost) as [Good, number][]).filter(([, n]) => n > 0);
  if (parts.length === 0) return <span>Free</span>;
  return (
    <span className="build-cost">
      {parts.map(([good, amount]) => {
        const name = GOOD_LABELS[good] ?? good;
        const icon = GOOD_ICONS[good];
        return (
          <span key={good} className="build-cost__item" title={name}>
            {icon ? <Icon name={icon} size={14} title={name} /> : name} {amount}
          </span>
        );
      })}
    </span>
  );
}

function BuildCard({ name, cost, active, locked = false, short = false, details, onPick }: {
  name: string;
  cost: Readonly<Partial<Record<Good, number>>>;
  active: boolean;
  locked?: boolean;
  short?: boolean;
  details: ReactNode;
  onPick: () => void;
}) {
  return (
    <InfoSection title={name} details={details} className="build-option">
      <button type="button" className="build-card" aria-pressed={active} disabled={locked} onClick={onPick}>
        <span className="build-card__name">{name}</span>
        <span className="build-card__cost"><Cost cost={cost} /></span>
        {locked ? <span className="build-card__state">Research required</span>
          : short && <span className="build-card__state build-card__state--short">Needs materials</span>}
      </button>
    </InfoSection>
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
  const [tab, setTab] = useState<BuildTab>('living');
  const tabId = useId();
  const open = useGameStore((s) => s.buildOpen);
  const placing = useGameStore((s) => s.placing);
  // Every published snapshot (several a second, and at once after a command, paused or not).
  const snapshot = useGameStore((s) => s.snapshot);
  const viewed = useGameStore((s) => s.viewedSettlementId);
  const setPlacing = useGameStore((s) => s.setPlacing);
  const setBuildOpen = useGameStore((s) => s.setBuildOpen);
  const diagonalGrid = useGameStore((s) => s.diagonalGrid);
  const toggleDiagonalGrid = useGameStore((s) => s.toggleDiagonalGrid);
  const selectBuilding = useGameStore((s) => s.selectBuilding);
  const catalog = useMemo(() => (open ? session.simulation.getBuildCatalog(viewed ?? undefined) : []), [open, session, viewed, snapshot]);
  const queue = useMemo(() => (open ? session.simulation.getBuildQueueView(viewed ?? undefined) : []), [open, session, viewed, snapshot]);
  const pathOrders = useMemo(() => (open ? session.simulation.getPathOrders(viewed ?? undefined) : []), [open, session, viewed, snapshot]);
  const pathKinds = useMemo(() => session.simulation.getPathKinds(), [session]);
  const pathing = useGameStore((s) => s.pathing);
  const setPathing = useGameStore((s) => s.setPathing);
  if (!open) return null;
  const pickTab = (next: BuildTab): void => {
    if (next === tab) return;
    if (placing) setPlacing(null);
    if (pathing) setPathing(null);
    setTab(next);
  };
  const onTabKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    const current = BUILD_TABS.findIndex(({ id }) => id === tab);
    const count = BUILD_TABS.length;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = (current + count - 1) % count; break;
      case 'ArrowRight': next = (current + 1) % count; break;
      case 'Home': next = 0; break;
      case 'End': next = count - 1; break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    pickTab(BUILD_TABS[next]!.id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  const act = (fn: () => { ok: boolean; message: string }): void => {
    const r = fn();
    useGameStore.getState().showBuildMessage(r.message, r.ok);
  };

  return (
    <section className="build-catalog panel" aria-label="Build catalog">
      <header className="build-catalog__head">
        <h2>Build</h2>
        <span className="build-catalog__hint">{tab === 'paths' ? 'Drag on the map' : 'Shift-click to repeat'}</span>
        <button type="button" className="btn btn--small" aria-pressed={diagonalGrid} onClick={toggleDiagonalGrid} title="Toggle diagonal guides and path strokes (I)">
          Grid: {diagonalGrid ? 'Diagonal' : 'Standard'}
        </button>
        <button type="button" className="btn btn--small btn--quiet" onClick={() => setBuildOpen(false)} aria-label="Close build catalog (B)">
          ✕
        </button>
      </header>
      <div className="build-catalog__tabs" role="tablist" aria-label="Build categories" onKeyDown={onTabKey}>
        {BUILD_TABS.map(({ id, label, icon }) => (
          <button
            key={id}
            id={`${tabId}-${id}-tab`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`${tabId}-${id}-panel`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => pickTab(id)}
          >
            <Icon name={icon} size={16} />
            {label}
          </button>
        ))}
      </div>
      {BUILD_TABS.map(({ id }) => (
        <div key={id} id={`${tabId}-${id}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${id}-tab`} hidden={id !== tab} className="build-catalog__items">
          {id === tab && <div className="build-catalog__grid">
            {id === 'paths' ? pathKinds.map((kind) => (
              <BuildCard key={kind.level} name={kind.name} cost={kind.cost}
                active={pathing === kind.level} onPick={() => setPathing(pathing === kind.level ? null : kind.level)}
                details={<>
                  <p>{kind.description} Upgrading an existing tile only costs materials for the added layers.</p>
                  <p>Completed paths prepare rough ground for building. Cover each rough tile under the footprint.</p>
                </>}
              />
            )) : catalog.filter((entry) => BUILDING_TABS[entry.type] === id).map((entry) => (
              <BuildCard key={entry.type} name={entry.name} cost={entry.cost}
                active={placing === entry.type} locked={!entry.unlocked} short={entry.unlocked && !entry.affordable}
                onPick={() => setPlacing(placing === entry.type ? null : entry.type)}
                details={<>
                  <p>{entry.description}</p>
                  <p className="dim">Footprint {entry.width} × {entry.height} tiles</p>
                  {!entry.unlocked && <p>Research {BUILDING_RESEARCH.get(entry.type) ?? 'the required technology'} to unlock this building.</p>}
                  {entry.advice && <p><strong>Council advice</strong><br />{entry.advice}</p>}
                </>}
              />
            ))}
          </div>}
        </div>
      ))}
      {(queue.length > 0 || pathOrders.length > 0) && <details className="build-queue">
        <summary>Build queue <span className="dim">({queue.length + pathOrders.length})</span></summary>
        {queue.length > 0 && <ol className="build-queue__list" aria-label="Building orders">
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
                <button type="button" className="btn btn--small" disabled={i === 0} onClick={() => act(() => session.moveInBuildQueue(q.id, 'first'))} title="Build this first" aria-label={`Build ${q.name} first`}>
                  ⇈
                </button>
                <button type="button" className="btn btn--small" disabled={i === 0} onClick={() => act(() => session.moveInBuildQueue(q.id, 'up'))} title="Move up" aria-label={`Move ${q.name} up`}>
                  ▲
                </button>
                <button type="button" className="btn btn--small" disabled={i === queue.length - 1} onClick={() => act(() => session.moveInBuildQueue(q.id, 'down'))} title="Move down" aria-label={`Move ${q.name} down`}>
                  ▼
                </button>
                <button type="button" className="btn btn--small" onClick={() => act(() => session.cancelBuilding(q.id))} title="Cancel order" aria-label={`Cancel ${q.name} order`}>
                  ✕
                </button>
              </span>
            </li>
          ))}
        </ol>}
        {pathOrders.length > 0 && (
            <ol className="build-queue__list" aria-label="Path orders">
              {pathOrders.map((p) => (
                <li key={`p${p.id}`} className="build-queue__item">
                  <button type="button" className="link" onClick={() => session.camera.focusTile(p.at.x, p.at.y)}>
                    {p.name} · {p.tiles} tile{p.tiles === 1 ? '' : 's'}
                  </button>
                  <span className="build-queue__stage dim small">{p.waiting ?? `${p.done}/${p.tiles} laid`}</span>
                  <span className="build-queue__actions">
                    <button type="button" className="btn btn--small" onClick={() => act(() => session.cancelPathOrder(p.id))} title="Cancel order" aria-label={`Cancel ${p.name} order`}>
                      ✕
                    </button>
                  </span>
                </li>
              ))}
            </ol>
        )}
      </details>}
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
  const rotation = useGameStore((s) => s.placementRotation);
  const rotate = useGameStore((s) => s.rotatePlacement);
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
    store.setPlacementCheck(session.simulation.checkPlacement(placing, hovered.x, hovered.y, rotation));
  }, [placing, hovered, slot, session, rotation]);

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
    const result = session.orderBuilding(type, request.x, request.y, request.rotation);
    store.showBuildMessage(result.message, result.ok);
    if (result.ok && !request.keep) store.setPlacing(null);
    else store.setPlacementCheck(session.simulation.checkPlacement(type, request.x, request.y, request.rotation));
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
      <button type="button" className="btn btn--small placement-rotate" onClick={rotate} aria-label={`Rotate building (R), current angle ${rotation * 90} degrees`}>
        Rotate · {rotation * 90}°
      </button>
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

