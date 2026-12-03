import type { GoodStatus } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { Icon, type IconName } from '../icons';
import { Tip } from '../Tooltip';
import { HistoryChart } from './SettlementPanel';

const ICON_FOR: Readonly<Record<string, IconName>> = { food: 'food', wood: 'wood', stone: 'stone', tools: 'tools', firewood: 'firewood' };

const NOTES: Readonly<Record<string, string>> = {
  food: 'Farms (best in autumn, nearly fallow in winter) and wild food. Spoils: 1.5–2.5% a day, 0.4% in winter, far less in a granary. The settlement wants 16 days in store by autumn to see out the winter.',
  wood: 'Felled by woodcutters and lumber camps. Reserved timber is set aside for buildings already approved. Burnt only if firewood runs out.',
  stone: 'Quarried from outcrops and quarries. Needed for wells, houses and stores.',
  tools: 'Made in workshops from timber and stone. One tool per person speeds every job by 25%. Tools wear out (3% a day).',
  firewood: 'Collected from woodland. Each occupied home burns 0.3–1.5 a day, and 4 a day in winter. Autumn should lay in a winter store.',
};

function Row({ g }: { g: GoodStatus }) {
  const fill = g.capacity > 0 ? Math.min(1, g.stock / g.capacity) : 0;
  const net = g.producedYesterday - g.consumedYesterday - g.spoiledYesterday;
  return (
    <Tip
      as="div"
      className="resource"
      content={() => (
        <>
          <div className="tooltip__title">{g.name}</div>
          <p className="tooltip__text">{NOTES[g.good]}</p>
        </>
      )}
    >
      <div className="resource__head">
        <Icon name={ICON_FOR[g.good] ?? 'resources'} />
        <strong>{g.name}</strong>
        <span className="resource__stock">
          {Math.floor(g.stock)} <span className="dim">/ {g.capacity}</span>
        </span>
        <span className={`resource__net ${net < 0 ? 'is-bad' : net > 0 ? 'is-good' : ''}`}>{net > 0 ? `+${Math.round(net)}` : Math.round(net)}/day</span>
      </div>
      <div className="resource__bar" aria-hidden="true">
        <span style={{ width: `${fill * 100}%` }} className={fill > 0.95 ? 'is-full' : ''} />
        {g.reserved > 0 && g.capacity > 0 && <span className="resource__reserved" style={{ width: `${Math.min(1, g.reserved / g.capacity) * 100}%` }} />}
      </div>
      <div className="resource__detail dim">
        in {g.producedYesterday} · used {g.consumedYesterday}
        {g.spoiledYesterday > 0 && ` · spoiled ${g.spoiledYesterday}`}
        {g.reserved > 0 && ` · reserved ${Math.floor(g.reserved)}`}
        {g.daysOfSupply !== null && ` · lasts ${g.daysOfSupply} days`}
      </div>
    </Tip>
  );
}

export function ResourcesPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const status = session.simulation.getStatusReport(viewedSettlement());
  const history = session.simulation.getSettlementReport(viewedSettlement()).history;
  return (
    <div className="resources">
      <section className="section">
        <p className="dim small">Yesterday's figures. Storage is shared between the hall, granaries, warehouses and camps; anything beyond capacity is wasted.</p>
        {status.goods.map((g) => (
          <Row key={g.good} g={g} />
        ))}
        <div className="resource">
          <div className="resource__head">
            <Icon name="gold" />
            <strong>Gold</strong>
            <span className="resource__stock">{status.gold.treasury}</span>
            {status.gold.taxes !== null && (
              <span className="dim small">
                taxes +{status.gold.taxes} · trade {status.gold.trade ?? 0} · works −{status.gold.works ?? 0}
              </span>
            )}
          </div>
        </div>
      </section>
      <section className="section">
        <h3 className="section__title">Food and firewood stores</h3>
        <HistoryChart
          history={history}
          series={[
            { key: 'food', label: 'Food', className: 'history__food' },
            { key: 'firewood', label: 'Firewood', className: 'history__firewood' },
          ]}
        />
      </section>
    </div>
  );
}
