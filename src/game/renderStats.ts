/** What the renderer drew last frame, for the debug overlay (written by WorldScene, read by React). */
export const renderStats = {
  fps: 0,
  citizensDrawn: 0,
  buildingsDrawn: 0,
  particles: 0,
  /** Dimetric buildings drawn with pre-rendered (pipeline) sprites rather than procedural art. */
  renderedSprites: 0,
  /** Decoded atlas pages currently held by the isometric building renderer. */
  buildingAtlasMiB: 0,
  /** Visible citizens using the optional pre-rendered atlas. */
  renderedCitizens: 0,
  /** Milliseconds the citizen renderer spent posing figures last frame. */
  citizenMs: 0,
  /** Milliseconds spent painting and uploading dimetric figure sheets (each is made on first use). */
  figurePaintMs: 0,
  /** Dimetric figure sheets made so far. */
  figureSheets: 0,
  /** Dimetric props (trees, stumps, rocks, ground cover) placed in view. */
  props: 0,
  /** Milliseconds the last prop refresh took. */
  propMs: 0,
  /** Wild animals and birds drawn (in sight and in view), and the milliseconds that took. */
  animals: 0,
  animalMs: 0,
};
