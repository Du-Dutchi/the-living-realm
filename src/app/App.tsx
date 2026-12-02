import { PhaserGame } from '../game/PhaserGame';
import { CitizenInspector } from '../ui/components/CitizenInspector';
import { Minimap } from '../ui/components/Minimap';
import { GovernancePanel } from '../ui/components/GovernancePanel';
import { StatusFooter } from '../ui/components/StatusFooter';
import { TileInspector } from '../ui/components/TileInspector';
import { TimeControls } from '../ui/components/TimeControls';
import { TopBar } from '../ui/components/TopBar';
import { useKeyboardShortcuts } from '../ui/useKeyboardShortcuts';
import { GameSessionContext, type GameSession } from './GameSession';

export function App({ session }: { session: GameSession }) {
  useKeyboardShortcuts(session);

  return (
    <GameSessionContext.Provider value={session}>
      <div className="app">
        <PhaserGame simulation={session.simulation} cameraBridge={session.camera} />
        <div className="hud">
          <TopBar />
          <CitizenInspector />
          <GovernancePanel />
          <TileInspector />
          <Minimap />
          <TimeControls />
          <StatusFooter />
        </div>
      </div>
    </GameSessionContext.Provider>
  );
}
