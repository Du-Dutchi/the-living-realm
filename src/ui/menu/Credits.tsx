import { GAME_VERSION } from '../../persistence';

export function Credits() {
  return (
    <div className="credits">
      <p>
        <strong>Beware The Red Ones</strong> v{GAME_VERSION}. Your fight for survival.
      </p>
      <p>The Beware The Red Ones project created the design, code, game art and music. See ASSETS.md for asset credits.</p>
      <p>
        <strong>Music:</strong> <em>Meadow Morning</em>, <em>Harvest Road</em>, <em>Winter Hall</em>, <em>Hearthside</em>, original chiptune
        synthesised live.
      </p>
      <p>
        <strong>Title font:</strong> <em>Grenze Gotisch</em> by Omnibus-Type, under the SIL Open Font License 1.1.
      </p>
      <p>
        <strong>Built with</strong> Phaser 3, React, Zustand, idb, Vite, TypeScript and Vitest, all MIT-licensed open-source software. With thanks to their
        authors.
      </p>
      <p className="dim small">Inspired by the great city-builders and strategy games; no assets, names or designs from them are used.</p>
    </div>
  );
}
