/** What the renderer drew last frame, for the debug overlay (written by WorldScene, read by React). */
export const renderStats = {
  fps: 0,
  citizensDrawn: 0,
  buildingsDrawn: 0,
  particles: 0,
  /** Dimetric buildings drawn with pre-rendered (pipeline) sprites rather than procedural art. */
  renderedSprites: 0,
};
