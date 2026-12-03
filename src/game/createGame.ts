import Phaser from 'phaser';
import type { Projection } from './projection';
import type { WorldView } from './view/WorldView';
import type { CameraBridge } from './CameraBridge';
import { COLOURS } from './palette';
import { WorldScene } from './scenes/WorldScene';

/** Builds the Phaser game that renders (but never drives) the simulation, through a read-only view and a projection. */
export function createPhaserGame(parent: HTMLElement, view: WorldView, cameraBridge: CameraBridge, projection: Projection): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: COLOURS.background,
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: parent.clientWidth || 800,
      height: parent.clientHeight || 600,
    },
    input: { mouse: { preventDefaultWheel: true } },
    disableContextMenu: true,
    // Sound is ours (src/audio); Phaser's own sound manager stays off.
    audio: { noAudio: true },
    banner: false,
    scene: [new WorldScene(view, cameraBridge, projection)],
  });
}
