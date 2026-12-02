import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** Read-only details of the tile under the cursor. */
export function TileInspector() {
  const session = useGameSession();
  const hovered = useGameStore((s) => s.hoveredTile);
  const tile = hovered ? session.simulation.getTileInfo(hovered.x, hovered.y) : null;
  if (!tile) return null;

  return (
    <aside className="tile-inspector panel" aria-label="Tile details">
      <div className="tile-inspector__title">
        {tile.terrainName}
        <span className="tile-inspector__coords">
          {tile.x}, {tile.y}
        </span>
      </div>
      <dl>
        <dt>Elevation</dt>
        <dd>{pct(tile.elevation)}</dd>
        <dt>Moisture</dt>
        <dd>{pct(tile.moisture)}</dd>
        <dt>Fertility</dt>
        <dd>{pct(tile.fertility)}</dd>
        <dt>Move cost</dt>
        <dd>{Number.isFinite(tile.moveCost) ? tile.moveCost.toFixed(1) : 'impassable'}</dd>
        <dt>Building</dt>
        <dd>{tile.buildSuitability > 0 ? `${tile.buildSuitability}/100` : 'unsuitable'}</dd>
        {tile.resourceAmount > 0 && (
          <>
            <dt>Resource</dt>
            <dd>
              {tile.resourceName} ({tile.resourceAmount})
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
              {tile.path ?? 'None yet'} (traffic {tile.traffic})
            </dd>
          </>
        )}
      </dl>
    </aside>
  );
}
