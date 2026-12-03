import { PhaserGame } from '../game/PhaserGame';
import { CitizenInspector } from '../ui/components/CitizenInspector';
import { Minimap } from '../ui/components/Minimap';
import { StatusFooter } from '../ui/components/StatusFooter';
import { TileInspector } from '../ui/components/TileInspector';
import { ExpansionDialog } from '../ui/components/ExpansionDialog';
import { TechTree } from '../ui/components/TechTree';
import { TimeControls } from '../ui/components/TimeControls';
import { Council } from '../ui/hud/Council';
import { Dock, PanelDrawer } from '../ui/hud/Dock';
import { StatusBar } from '../ui/hud/StatusBar';
import { useKeyboardShortcuts } from '../ui/useKeyboardShortcuts';
import { GameSessionContext, type GameSession } from './GameSession';
import { useAutosave } from './useAutosave';
import { GameMenu } from '../ui/menu/GameMenu';
import { DebugOverlay } from '../ui/menu/DebugOverlay';
import { Notice } from '../ui/menu/Notice';

/**
 * Screen layout (the world map stays the backdrop and main focus):
 *   top     status bar
 *   left    dock of management panels + the open panel's drawer
 *   right   the advisors' council, with the citizen inspector below it
 *   bottom  tile details and minimap (right), time controls (centre), hints
 */
export function App({ session }: { session: GameSession }) {
  useKeyboardShortcuts(session);
  useAutosave(session);

  return (
    <GameSessionContext.Provider value={session}>
      <div className="app">
        <PhaserGame simulation={session.simulation} cameraBridge={session.camera} />
        <div className="hud">
          <StatusBar />
          <Dock />
          <PanelDrawer />
          <div className="right-column">
            <Council />
            <CitizenInspector />
          </div>
          <div className="bottom-right">
            <TileInspector />
            <Minimap />
          </div>
          <ExpansionDialog />
          <TechTree />
          <TimeControls />
          <StatusFooter />
          <DebugOverlay />
          <Notice />
          <GameMenu />
        </div>
      </div>
    </GameSessionContext.Provider>
  );
}
