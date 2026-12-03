# Release readiness — v0.14.0 (Phase 14)

**Verdict: ready for a public beta (early access), not yet a 1.0.**

The simulation is correct, deterministic and well within its time budget at the sizes the game reaches. Saves are robust, and the whole game is reachable from a proper menu. What stands between this and a 1.0 is mostly verification we could not do here:
- a human listening to the audio;
- performance on real GPUs and other browsers;
- accessibility review;
- an interactive tutorial;
- playtesting of the balance over long games.

## What was checked

| Area | How | Result |
|---|---|---|
| Citizen task selection | Unit tests (AI scoring, reservations); QA audit every day of 80-day runs on 3 seeds: every held task exists and is held by a living citizen | Pass. One defect found and fixed (road crews kept finished tasks). |
| Resource conservation | QA audit every day: goods in stores, on building sites and on carts = start + produced − consumed, realm-wide. Run on 3 standard realms, a harsh realm with three emergency measures, a trading two-settlement realm and a 400-person village | Pass. One defect found and fixed (emergency upkeep counted twice in the ledger). |
| Population growth | 2-year QA runs must grow past the 12 founders and peak below 120 people; a village crammed with 400 must not grow past its size | Pass |
| Construction | Tests for the full life cycle; QA flags any site unfinished for 45 days | Pass |
| Policy changes | Policy unit tests; recovery vs decline scenarios (Phase 12) | Pass |
| Trade | Trade tests (prices, conservation through dispatch, sale and return, bans, disruption, taxes); QA conservation including carts | Pass |
| Settlement expansion | Expansion tests (requirements, expeditions, governance, migration) | Pass. The test now waits for a ready day instead of a fixed date. |
| Historical progression | Progress tests; a new data check that every age's requirements are reachable with what earlier ages allow (technology counts, road grades, settlement caps) | Pass |
| Disasters | Hazard tests (risk rules, cascades, warnings before events, difficulty, measures, recovery vs decline, determinism) | Pass |
| Save and load | Codec, round-trip, exact continuation (10 days bit-identical to an uninterrupted game), damaged, foreign, newer and mismatched saves. In a real browser: save, overwrite, load, a corrupted slot recovering its previous version, export, import, and rejection of bad files | Pass |
| Deadlocked citizens | QA audit: nobody keeps the same place, activity and decision for days | Pass |
| Impossible progression | Data check above | Pass |
| Long-running simulations | 2-year QA runs on 3 seeds (80 days); 200-day (5-year) soaks on 3 seeds at Standard and Harsh in Phase 12 | Pass |

Totals: 275 automated tests in 20 files (`npm test`), plus benchmarks (`npm run perf`).

## Performance

Simulation cost per tick (Node, one settlement grown to the size shown, `npm run perf`). The budget is 100 ms per tick at 1× and 10 ms at 10×.

| Citizens | Before Phase 14 | After | Worst tick after |
|---|---|---|---|
| 12 | 0.27 ms | 0.21 ms | 3 ms |
| 100 | 0.80 ms | 0.68 ms | 7 ms |
| 200 | 1.34 ms | 0.93 ms | 3 ms |
| 400 | 2.53 ms | 1.56 ms | 5 ms |
| 800 | 3.76 ms | 3.23 ms | 12 ms |

The "before" figures and the like-for-like rerun used a 1-day warm-up (400 citizens: 2.53 → 1.47 ms; 800: 3.76 → 2.78 ms). The "after" column uses a 5-day warm-up, so the planner has built for the newcomers.

- Saving takes about 50–60 ms of main-thread time; the file is about 270 KB compressed (2–3 MB of JSON). Loading takes about 250 ms, mostly regenerating the world from its seed.
- In the browser, the main thread is about 86 % idle at 10× (Phase 13 profile).

## Defects found and fixed in this phase

1. **Ledger double count.** Emergency upkeep recorded its goods as consumed twice, which broke conservation while a measure was in force (`hazards/index.ts`).
2. **Orphaned road crews.** When a road project finished, crew still walking to it kept a task that no longer existed and finished their trip for nothing (`infrastructure/roadworks.ts`). They now stop at once.
3. **Non-deterministic loads.**
   - Two needs-system caches (company nearby, hall crowding) lived inside the system and changed outcomes. They are now part of the saved state.
   - The path cache also changes outcomes (a cached route can differ from a fresh search) and is now saved.
   - A loaded game now continues bit-identically.
4. **Footpath spike.** The footpath update scanned all 65,536 tiles every 50 ticks (about 13 ms spikes in the browser). It now visits only tiles with traffic or a fading path, with identical results.
5. **Wasted per-tick work.**
   - Happiness and shelter targets (a 15-part breakdown per citizen) were rebuilt every tick; they are now staggered every 5 ticks with the same drift.
   - Homes were found by a linear search per citizen per tick; they now come from a per-tick map.
   - Head counts were filtered per settlement; they now take one pass.
   - The road census, a whole-map scan run twice per advisor review, is now cached until the map changes.
6. **Fragile test.** The expansion test depended on the realm being ready on one exact day.

## Remaining limitations

- **Real hardware is unmeasured.** Rendering was measured only with software WebGL in headless Chrome. There, Phase 13's visuals cost about 15 % of frame rate; the effect on real GPUs is not measured.
- **Browsers.** Only Chrome has been exercised (headless). Firefox and Safari are untested, and both IndexedDB and `CompressionStream` behaviour vary.
- **Audio** has been verified only to run and keep time; no person has listened to it.
- **Planner spikes.** At 800 or more citizens a single tick can exceed the 10× budget (worst 12–17 ms, from the settlement planner). The fixed-step clock catches up, but 10× may stutter briefly.
- **No simulation level of detail for distant settlements.** Every settlement is fully simulated. Aggregate simulation was considered and rejected for now: it cannot keep goods physically carried and the ledger exact (a core rule), and measured headroom makes it unnecessary at the sizes the game reaches. Revisit beyond about 1,500 citizens.
- **No Web Worker.** The UI and renderer read simulation state synchronously. Moving the simulation to a worker needs a snapshot protocol (the `SimulationDriver` seam is kept for it). Save compression already runs off the main thread through the browser's streams.
- **Spatial partitioning is partial.** There are grid buckets for social company, sight discs and camera culling, but no general spatial index. Profiling showed no proximity hotspot.
- **The tutorial is a guide, not interactive:** pages of how to play, with no scripted first game.
- **Accessibility** (keyboard-only menus, screen readers, colour contrast) has not been reviewed; the HUD is mouse-first.
- **Saves live in one browser** and are lost if site data is cleared; export them to keep a copy. Save format version 1 is the first; migrations are in place for future versions.
- **Balance** has been tuned by soaks, not by players.
- **Not mobile:** desktop browsers only.

## Recommended before 1.0

1. Playtest with real players: balance, tutorial clarity, music.
2. Cross-browser pass (Firefox, Safari, Edge) including saves.
3. Profile on a mid-range laptop GPU.
4. Smooth the planner's periodic cost (spread its work across ticks).
5. Accessibility review.
6. An interactive first-game tutorial.
