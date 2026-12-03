import type { ReactNode } from 'react';
import { PANEL_IDS, useGameStore, type PanelId } from '../../state/gameStore';
import { Icon, type IconName } from '../icons';
import { ChroniclePanel } from '../panels/ChroniclePanel';
import { EconomyPanel } from '../panels/EconomyPanel';
import { GovernmentPanel } from '../panels/GovernmentPanel';
import { PopulationPanel } from '../panels/PopulationPanel';
import { ResourcesPanel } from '../panels/ResourcesPanel';
import { SettlementPanel } from '../panels/SettlementPanel';
import { SettlementsPanel } from '../panels/SettlementsPanel';
import { TechnologyPanel } from '../panels/TechnologyPanel';
import { HazardsPanel } from '../panels/HazardsPanel';
import { WorldMapPanel } from '../panels/WorldMapPanel';

export interface PanelMeta {
  readonly title: string;
  readonly subtitle: string;
  readonly icon: IconName;
  readonly key: string;
  readonly render: () => ReactNode;
}

export const PANELS: Readonly<Record<PanelId, PanelMeta>> = {
  government: { title: 'Government', subtitle: 'Policies, priorities and the workforce', icon: 'government', key: 'G', render: () => <GovernmentPanel /> },
  settlement: { title: 'Settlement', subtitle: 'Stability, wellbeing and development', icon: 'settlement', key: 'O', render: () => <SettlementPanel /> },
  settlements: { title: 'Settlements', subtitle: 'The realm compared, expeditions and expansion', icon: 'realm', key: 'L', render: () => <SettlementsPanel /> },
  population: { title: 'Population', subtitle: 'People, households, births and deaths', icon: 'population', key: 'P', render: () => <PopulationPanel /> },
  resources: { title: 'Resources', subtitle: 'Stores, supply and use', icon: 'resources', key: 'R', render: () => <ResourcesPanel /> },
  economy: { title: 'Economy', subtitle: 'Labour, production and trade', icon: 'economy', key: 'E', render: () => <EconomyPanel /> },
  technology: { title: 'Technology', subtitle: 'Ages, knowledge and research', icon: 'technology', key: 'T', render: () => <TechnologyPanel /> },
  hazards: { title: 'Hazards', subtitle: 'Risks, events and emergency measures', icon: 'hazard', key: 'Z', render: () => <HazardsPanel /> },
  map: { title: 'World map', subtitle: 'The known realm', icon: 'map', key: 'M', render: () => <WorldMapPanel /> },
  chronicle: { title: 'Chronicle', subtitle: 'The history of the settlement', icon: 'chronicle', key: 'C', render: () => <ChroniclePanel /> },
};

/** Vertical dock of management panels down the left edge. */
export function Dock() {
  const active = useGameStore((s) => s.activePanel);
  const toggle = useGameStore((s) => s.togglePanel);
  return (
    <nav className="dock panel" aria-label="Management panels">
      {PANEL_IDS.map((id) => {
        const p = PANELS[id];
        return (
          <button
            key={id}
            type="button"
            className={`dock__btn ${active === id ? 'is-active' : ''}`}
            onClick={() => toggle(id)}
            aria-pressed={active === id}
            aria-label={`${p.title} (${p.key})`}
            title={`${p.title} — ${p.subtitle} (${p.key})`}
          >
            <Icon name={p.icon} size={22} />
            <span className="dock__label">{p.title}</span>
            <kbd className="dock__key">{p.key}</kbd>
          </button>
        );
      })}
    </nav>
  );
}

/** The open panel, in a drawer beside the dock. */
export function PanelDrawer() {
  const active = useGameStore((s) => s.activePanel);
  const open = useGameStore((s) => s.openPanel);
  if (!active) return null;
  const p = PANELS[active];
  return (
    <section className="drawer panel" aria-label={p.title}>
      <header className="drawer__header">
        <Icon name={p.icon} size={20} />
        <div className="drawer__titles">
          <h2 className="drawer__title">{p.title}</h2>
          <span className="drawer__subtitle">{p.subtitle}</span>
        </div>
        <button type="button" className="btn btn--small" onClick={() => open(null)} aria-label="Close panel" title="Close (Esc)">
          ✕
        </button>
      </header>
      <div className="drawer__body">{p.render()}</div>
    </section>
  );
}
