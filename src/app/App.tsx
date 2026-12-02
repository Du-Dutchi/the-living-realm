import { PhaserGame } from '../game/PhaserGame';
import { StatusFooter } from '../ui/components/StatusFooter';
import { TimeControls } from '../ui/components/TimeControls';
import { TopBar } from '../ui/components/TopBar';
import { useKeyboardShortcuts } from '../ui/useKeyboardShortcuts';
import { GameSessionContext, type GameSession } from './GameSession';

export function App({ session }: { session: GameSession }) {
  useKeyboardShortcuts(session);

  return (
    <GameSessionContext.Provider value={session}>
      <div className="app">
        <PhaserGame simulation={session.simulation} />
        <div className="hud">
          <TopBar />
          <TimeControls />
          <StatusFooter />
        </div>
      </div>
    </GameSessionContext.Provider>
  );
}
