import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** Read-only details of the tile under the cursor. */
export function TileInspector() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const hovered = useGameStore((s) => s.hoveredTile);
  const overlay = useGameStore((s) => s.suitabilityOverlay);
  const tile = hovered ? session.simulation.getTileInfo(hovered.x, hovered.y) : null;
  if (!tile) return null;

  if (tile.visibility === 'unexplored') {
    return (
      <aside className="tile-inspector panel" aria-label="Tile details">
        <div className="tile-inspector__title">
          Unexplored
          <span className="tile-inspector__coords">
            {tile.x}, {tile.y}
          </span>
        </div>
        <p className="dim small">Nobody has been here. Scouts and travellers reveal the land.</p>
      </aside>
    );
  }
  const inSight = tile.visibility === 'visible';
  const fit = overlay ? session.simulation.explainSuitability(tile.x, tile.y) : null;
  const danger = session.simulation.getCorruptionAt(tile.x, tile.y);

  return (
    <aside className="tile-inspector panel" aria-label="Tile details">
      <div className="tile-inspector__title">
        {tile.terrainName}
        <span className="tile-inspector__coords">
          {tile.x}, {tile.y}
        </span>
      </div>
      {!inSight && (
        <p className="tile-inspector__memory dim small">
          Out of sight — as last seen{tile.lastSeenDaysAgo !== null ? (tile.lastSeenDaysAgo === 0 ? ' today' : ` ${tile.lastSeenDaysAgo} day${tile.lastSeenDaysAgo === 1 ? '' : 's'} ago`) : ''}
        </p>
      )}
      <dl>
        {danger && <><dt>Corruption</dt><dd>{danger}</dd></>}
        <dt>Elevation</dt>
        <dd>{pct(tile.elevation)}</dd>
        <dt>Moisture</dt>
        <dd>{pct(tile.moisture)}</dd>
        <dt>Fertility</dt>
        <dd>{pct(tile.fertility)}</dd>
        <dt>Move cost</dt>
        <dd>{Number.isFinite(tile.moveCost) ? tile.moveCost.toFixed(1) : 'impassable'}</dd>
        <dt>Building</dt>
        <dd>{tile.preparedByPath ? 'Prepared by path' : tile.buildSuitability > 0 ? `${tile.buildSuitability}/100` : 'unsuitable'}</dd>
        {tile.resourceAmount > 0 && (
          <>
            <dt>Resource</dt>
            <dd>
              {tile.resourceName}
              {inSight ? ` (${tile.resourceAmount})` : ''}
            </dd>
          </>
        )}
        {tile.isFreshWater && (
          <>
            <dt>Water</dt>
            <dd>Fresh</dd>
          </>
        )}
        {tile.building && (
          <>
            <dt>Structure</dt>
            <dd>
              {tile.building.name} — {tile.building.status}
            </dd>
          </>
        )}
        {(tile.path || tile.traffic >= 1) && (
          <>
            <dt>Path</dt>
            <dd>
              {tile.path ?? 'None yet'}
              {inSight ? ` (traffic ${tile.traffic})` : ''}
            </dd>
          </>
        )}
        {fit && (
          <>
            <dt>Settlement</dt>
            <dd>
              <strong>{fit.score}/100</strong>
            </dd>
            <dd className="tile-inspector__fit dim small">
              ground {pct(fit.ground)} · fertile {pct(fit.fertile)} · water {pct(fit.water)} · timber {pct(fit.timber)} · stone {pct(fit.stone)}
            </dd>
          </>
        )}
      </dl>
    </aside>
  );
}
