# Phase 09 report: interface refinement

## What changed
- **Interface size** (`settingsStore.uiScale`): 85%, 100%, 115% or 130%.
  - Chosen in the sound and effects pop-over and saved with the settings.
  - Applied as CSS `zoom` on the HUD through `--ui-scale`, so the map is not scaled.
  - Tooltips convert their viewport placement into the zoomed HUD's pixels (`ui/Tooltip.tsx`).
  - The minimap's click maths uses rectangle ratios, so it was already correct.
- **Observation mode** (`U`, or the new badge; `U` or `Esc` to return):
  - Hides every panel except the time controls (dimmed until hovered), a small "Observing · U to return" badge, notices and the game menu.
  - Panel keys and the N, V and X overlays stay quiet while observing. Space, 1–4 and the camera keys keep working.
  - The footer hint lists `U observe`. Stored in `gameStore.observing`, which is not saved and resets for each game.
- **Timber, bronze and parchment treatment** (`ui/hud.css`, Phase 09 block):
  - **Panels:** a faint light-to-shade gradient over the wood, a thin bronze inlay inside the timber border, and a soft drop shadow lifting them off the map.
  - **Titles** (drawer, council, settlement name, tooltip titles) are set in a book face (Palatino or Georgia); figures and body text stay in the existing monospace.
  - **Tooltips** are 12 px, with a bronze top rule and a deeper shadow.
  - **Keyboard focus** shows a gold ring on every focusable control in the HUD.
- **Preserved:**
  - the resource bar, left navigation, council warnings, minimap, simulation speed, policy sliders and inspection panels, with the same layout and the same icons;
  - nothing in the simulation;
  - saves.

## Acceptance gate
| Criterion | Result |
|---|---|
| All existing controls remain functional | ✅ Scripted in headless Chrome at each size: G opens and closes the government drawer; U enters observation mode and Esc leaves it; Space unpauses and 2 sets speed while observing; G is ignored while observing; Esc with nothing open opens the game menu. No console errors. The 328 unit tests pass. |
| Panels do not obscure excessive world area | ✅ Unchanged layout at 100%. Observation mode clears the whole map except the time controls (`p09-*-observe.png`). At 130% on 1080p the HUD still fits the viewport (the status bar measures 1,883 px of 1,920). |
| Keyboard shortcuts and multiple desktop sizes tested | ✅ 1280 × 720 (`p09-small-*`), 1920 × 1080 (`p09-hd-*`, plus `p09-hd-scale130.png`) and 2560 × 1440 (`p09-qhd-*`). |

**Checks:**
- `npm run check`: typecheck and 328 tests pass.
- `npm run build` passes.
- The tick-1700 digest is unchanged: `1700:403106991:5b58ce32`. The UI never touches the simulation.

## Performance
CSS only; there is no per-frame cost. `zoom` is a layout scale, so text stays sharp at every size.

## Decisions and limitations
- **The AoE II reference is world-art only,** so no layout was borrowed. The existing medieval HUD identity is kept and refined.
- **Browser support:** CSS `zoom` is supported in current Chrome, Edge, Safari and Firefox (126+). Older Firefox ignores it and shows 100%.
- **Wrapping:**
  - At 130% on 1080p the resource chips wrap to two rows.
  - At 1280 × 720 the hint footer wraps to two lines.

  Both stay readable. 115% suits 1080p best.
- **Icons are unchanged.** They are the existing pixel icons, and redrawing them at high resolution belongs with an icon set from the asset pipeline (Phase 10 guide).
- **No reference images** (`docs/graphics/references/current-interface.png`, `target-aoe2.webp`) were available.
