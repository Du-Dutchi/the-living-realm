import { useGameSession } from '../../app/GameSession';
import { RESOURCE_MINIMAP_COLOURS, TERRAIN_COLOURS } from '../../game/palette';
import { ResourceType, Terrain } from '../../engine';
import { useGameStore } from '../../state/gameStore';
import { Minimap } from '../components/Minimap';

const LEGEND: ReadonlyArray<readonly [string, string]> = [
  ['Grassland', TERRAIN_COLOURS[Terrain.Grassland].base],
  ['Fertile soil', TERRAIN_COLOURS[Terrain.FertileSoil].base],
  ['Forest', TERRAIN_COLOURS[Terrain.Forest].base],
  ['Hills', TERRAIN_COLOURS[Terrain.Hills].base],
  ['Mountains', TERRAIN_COLOURS[Terrain.Mountain].base],
  ['Rivers & lakes', TERRAIN_COLOURS[Terrain.River].base],
  ['Stone', RESOURCE_MINIMAP_COLOURS[ResourceType.Stone] ?? '#ccc'],
  ['Iron', RESOURCE_MINIMAP_COLOURS[ResourceType.Iron] ?? '#b64'],
  ['Wild food', RESOURCE_MINIMAP_COLOURS[ResourceType.WildFood] ?? '#c33'],
  ['Footpaths', '#a8885a'],
  ['Buildings', '#e0b070'],
];

/** The known realm: a large map to travel by, with a legend and what has been explored. */
export function WorldMapPanel() {
  const session = useGameSession();
  const explored = useGameStore((s) => s.snapshot?.explored ?? 0);
  const name = useGameStore((s) => s.snapshot?.settlementName ?? '');
  const pop = useGameStore((s) => s.snapshot?.population ?? 0);
  return (
    <div className="world-map">
      <section className="section">
        <Minimap size={296} embedded />
        <p className="dim small">Click or drag on the map to travel. Dim land is unexplored; scouts reveal it.</p>
      </section>
      <section className="section">
        <dl className="gov-stats">
          <dt>Explored</dt>
          <dd>{(explored * 100).toFixed(1)}% of the realm</dd>
          <dt>Settlements</dt>
          <dd>
            <button type="button" className="link" onClick={() => session.camera.returnHome()}>
              {name}
            </button>{' '}
            <span className="dim">· {pop} people</span>
          </dd>
        </dl>
        <p className="dim small">New settlements, expeditions and trade routes arrive in a later phase.</p>
      </section>
      <section className="section">
        <h3 className="section__title">Legend</h3>
        <ul className="legend">
          {LEGEND.map(([label, colour]) => (
            <li key={label}>
              <i style={{ background: colour }} /> {label}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
