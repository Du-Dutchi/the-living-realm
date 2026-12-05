import { InfoSection } from '../components/InfoSection';
import { useGameSession } from '../../app/GameSession';
import { RESOURCE_MINIMAP_COLOURS, TERRAIN_COLOURS } from '../../game/palette';
import { ResourceType, Terrain, tickToCalendar, type DiscoveryView } from '../../engine';
import { useGameStore } from '../../state/gameStore';
import { Minimap } from '../components/Minimap';
import { SuitabilityLegend, SuitabilityToggle } from '../components/SuitabilityToggle';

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
  ['Unexplored', '#0d0f16'],
];

/** The known realm: travel map, scouts in the field, what has been found, and the suitability overlay. */
export function WorldMapPanel() {
  const session = useGameSession();
  const explored = useGameStore((s) => s.snapshot?.explored ?? 0);
  const settlements = useGameStore((s) => s.snapshot?.settlements ?? []);
  const overlay = useGameStore((s) => s.suitabilityOverlay);
  useGameStore((s) => s.snapshot?.tick);
  const expeditions = session.simulation.getExpeditions();
  const discoveries = session.simulation.getDiscoveries();

  // Group discoveries by kind (each group newest first).
  const groups = new Map<string, DiscoveryView[]>();
  for (const d of discoveries) {
    const list = groups.get(d.kindLabel);
    if (list) list.push(d);
    else groups.set(d.kindLabel, [d]);
  }

  return (
    <div className="world-map">
      <InfoSection title="Map legend" details={<>
        <p className="dim small">
          Click or drag on the map to travel. Black land is unexplored; dim land was charted but is out of sight, and shows how it last looked.
        </p>
        <ul className="legend">
          {LEGEND.map(([label, colour]) => (
            <li key={label}><i style={{ background: colour }} /> {label}</li>
          ))}
        </ul>
      </>}>
        <h3 className="section__title">Explored {(explored * 100).toFixed(1)}%</h3>
        <Minimap size={256} embedded />
      </InfoSection>
      <section className="section">
        <dl className="gov-stats">
          <dt>Settlements</dt>
          <dd>
            {settlements.map((x, k) => (
              <span key={x.id}>
                {k > 0 && <br />}
                <button type="button" className="link" onClick={() => session.viewSettlement(x.id)}>
                  {x.name}
                </button>{' '}
                <span className="dim">· {x.status === 'expedition' ? 'settlers on the way' : `${x.population} people`}</span>
              </span>
            ))}
          </dd>
        </dl>
      </section>

      <InfoSection title="Settlement suitability" details={<>
        <p className="dim small">
          Rates known land for a future settlement: buildable ground, fertile soil, fresh water, timber and stone nearby. Unexplored land is never rated.
        </p>
        {overlay && <SuitabilityLegend />}
      </>}>
        <h3 className="section__title">Settlement suitability</h3>
        <SuitabilityToggle />
      </InfoSection>

      <InfoSection title="Scouts" details={<>
        {expeditions.length === 0 ? (
          <p className="dim small">No expeditions out. Scouts set out when the Exploration policy gives them priority, but not in winter.</p>
        ) : (
          <ul className="expeditions">
            {expeditions.map((e) => (
              <li key={e.citizenId}>
                <button type="button" className="link" onClick={() => focusCitizen(session, e.citizenId)}>
                  {e.name}
                </button>{' '}
                <span className="dim small">
                  {e.returning ? `returning${e.reason ? ` (${e.reason})` : ''}` : `to the ${e.direction}`} · day {e.daysAway + 1} · {e.rations} rations
                  {e.carrying > 0 ? ` · ${e.carrying} finding${e.carrying === 1 ? '' : 's'} to report` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </>}>
        <h3 className="section__title">Scouts</h3>
        <p className="small">{expeditions.length} in the field</p>
      </InfoSection>

      <InfoSection title="Discoveries" details={<>
        {discoveries.length === 0 && <p className="dim small">Nothing reported yet.</p>}
        {[...groups.entries()].map(([kind, list]) => (
          <details key={kind} className="discoveries" open={list.length <= 4}>
            <summary>
              {kind} <span className="dim">({list.length})</span>
            </summary>
            <ul>
              {list.map((d) => (
                <li key={d.id}>
                  <button type="button" className="link" onClick={() => session.camera.focusTile(d.location.x, d.location.y)} title="Show on the map">
                    {d.name}
                  </button>{' '}
                  <span className="dim small">
                    {d.detail} · {d.distance} tiles {d.direction}
                    {d.by ? ` · ${d.by}` : ''}, {dateOf(d.tick)}
                  </span>
                  {d.kind === 'settlement_site' && (
                    <>
                      {' '}
                      <button type="button" className="btn btn--small" onClick={() => useGameStore.getState().setProposal(d.location)} title="Ask the council about founding a settlement here">
                        Plan here
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </>}>
        <h3 className="section__title">Discoveries</h3>
        <p className="small">{discoveries.length} recorded</p>
      </InfoSection>

    </div>
  );
}

function focusCitizen(session: ReturnType<typeof useGameSession>, id: number): void {
  const c = session.simulation.state.citizens.find((x) => x.id === id);
  if (c) session.camera.focusTile(Math.floor(c.x), Math.floor(c.y));
  useGameStore.getState().selectCitizen(id);
}

function dateOf(tick: number): string {
  const c = tickToCalendar(tick);
  return `${c.season} Y${c.year}`;
}
