import type { GoodStatus } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { Icon, type IconName } from '../icons';
import { InfoSection } from '../components/InfoSection';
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
    <InfoSection title={g.name} className="resource" details={<>
      <p className="small">{NOTES[g.good]}</p>
      <dl className="gov-stats">
        <dt>Produced yesterday</dt><dd>{g.producedYesterday}</dd>
        <dt>Used yesterday</dt><dd>{g.consumedYesterday}</dd>
        <dt>Spoiled yesterday</dt><dd>{g.spoiledYesterday}</dd>
        <dt>Reserved</dt><dd>{Math.floor(g.reserved)}</dd>
      </dl>
    </>}>
      <div className="resource__head">
        <Icon name={ICON_FOR[g.good] ?? 'resources'} />
        <strong>{g.name}</strong>
        <span className="resource__stock">
          {Math.floor(g.stock)} <span className="dim">/ {g.capacity}</span>
        </span>
        <span className={`resource__net ${net < 0 ? 'is-bad' : net > 0 ? 'is-good' : ''}`}>
          {g.daysOfSupply === null ? `${net > 0 ? '+' : ''}${Math.round(net)}/day` : `${g.daysOfSupply} days left`}
        </span>
      </div>
      <div className="resource__bar" aria-hidden="true">
        <span style={{ width: `${fill * 100}%` }} className={fill > 0.95 ? 'is-full' : ''} />
        {g.reserved > 0 && g.capacity > 0 && <span className="resource__reserved" style={{ width: `${Math.min(1, g.reserved / g.capacity) * 100}%` }} />}
      </div>
    </InfoSection>
  );
}

export function ResourcesPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const status = session.simulation.getStatusReport(viewedSettlement());
  const history = session.simulation.getSettlementReport(viewedSettlement()).history;
  const remains = session.simulation.getRemainsStock(viewedSettlement());
  return (
    <div className="resources">
      <section className="section">
        {status.goods.map((g) => (
          <Row key={g.good} g={g} />
        ))}
        <InfoSection title="Red One remains" className="resource" details={<p>Citizens collect remains from fallen Red Ones and carry them back to the communal hall. The settlement keeps them for future development.</p>}>
          <div className="resource__head"><Icon name="hazard" /><strong>Red One remains</strong><span className="resource__stock">{remains}</span></div>
        </InfoSection>
        <InfoSection title="Gold" className="resource" details={status.gold.taxes === null
          ? <p className="small">Tax and trade figures appear once currency is in use.</p>
          : <dl className="gov-stats">
              <dt>Taxes</dt><dd>+{status.gold.taxes}</dd>
              <dt>Trade</dt><dd>{status.gold.trade ?? 0}</dd>
              <dt>Public works</dt><dd>−{status.gold.works ?? 0}</dd>
            </dl>}>
          <div className="resource__head">
            <Icon name="gold" />
            <strong>Gold</strong>
            <span className="resource__stock">{status.gold.treasury}</span>
          </div>
        </InfoSection>
      </section>
      <InfoSection title="Storage history" details={<>
        <p className="small">The hall, granaries, warehouses and camps share storage capacity. Any goods above capacity are lost.</p>
        <HistoryChart
          history={history}
          series={[
            { key: 'food', label: 'Food', className: 'history__food' },
            { key: 'firewood', label: 'Firewood', className: 'history__firewood' },
          ]}
        />
      </>}>
        <h3 className="section__title">Storage history</h3>
      </InfoSection>
    </div>
  );
}
