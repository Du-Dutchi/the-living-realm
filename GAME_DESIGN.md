# Game Design — The Living Realm

## Pitch

A single-player, 16-bit medieval civilisation simulator where you **govern rather than command**. You start with a small founding settlement on a procedurally generated land. Through policies — not clicks on peasants — you guide its growth into a prosperous network of towns, balancing food, materials, health, happiness, commerce, security and the hazards of the world.

## Pillars

1. **Govern, don't command.** The player's verbs are policies, priorities and approvals. Citizens and planners do the rest.
2. **A living world.** Citizens have needs and routines; goods are physically carried; seasons matter. Watching should be a pleasure.
3. **Geography is destiny.** Rivers, forests, hills and coast shape what each settlement becomes.
4. **Earned expansion.** New settlements are founded only when the realm is prosperous and stable enough to support them.
5. **Economy before war.** Warfare exists only as a security concern (bandits, raids, defence), never the main loop.
6. **Every world is different.** Seeded generation; share a seed to share a world.

## Player role and verbs

The player is the realm's governing council. Planned verbs:

- **Policies** — labour priorities (food / materials / construction / crafts), rationing, taxation, trade openness, expansion stance, exploration effort, building style/density.
- **Charters & approvals** — approve proposals raised by the simulation (e.g. "Found a new settlement at Riverbend?", "Commission a granary?").
- **Edicts** — temporary measures in response to events (quarantine, festival, emergency rations).
- **Observation tools** — overlays, ledgers, citizen biographies, settlement reports.

Explicitly **not** player verbs: selecting citizens, moving units, assigning jobs to individuals, placing buildings.

## Core loop

Observe → read reports and overlays → adjust policies → watch citizens and planners respond → face consequences (shortages, unrest, events) → adjust again. Over hours: the settlement grows tiers, specialises by geography, and spawns daughter settlements connected by roads and trade.

## Simulation pillars

- **Citizens:** needs (hunger, rest, warmth, safety, social, faith/leisure later), skills, age, household. Utility AI picks the best available task each decision; survival needs always win over policy weights.
- **Tasks:** settlements post work; citizens claim it. Policies scale task priorities.
- **Resources:** physical nodes (trees, stone, ore, fish, game, fertile soil). Harvesting depletes; some regrow.
- **Buildings:** autonomous planner scores sites by terrain, proximity to resources/water and current needs; construction needs delivered materials and labour.
- **Logistics:** stockpiles and haulers; roads emerge from foot traffic and planning.
- **Population:** births, ageing, death, migration driven by prosperity, housing and happiness.
- **Health & happiness:** diet variety, housing quality, sanitation, safety, leisure.
- **Economy:** production chains, consumption, inter-settlement trade, taxation.
- **Technology:** knowledge accrues from activity and institutions.
- **Events:** harvests, weather, fire, disease, bandits, merchants.
- **Exploration:** fog of war, scouting, discovery, expansion proposals.

## Time

Real-time with pause and 1x / 2x / 5x / 10x speeds. One in-game day = 20 real seconds at 1x; a 40-day year ≈ 13 minutes at 1x, ≈ 80 seconds at 10x. (Values in BALANCE.md; subject to tuning.)

## Presentation

16-bit pixel art, top-down and zoomed-out, warm medieval palette, wood-and-parchment UI. Readability at a glance over detail. Current build uses procedural placeholder tiles.

## The world

Each seed produces a 256×256-tile landmass ringed by sea. Geography is generated, not scattered:

- **Coasts** — shallows and sandy beaches where land meets sea.
- **Highlands** — mountain ranges (impassable) flanked by hills; hills hold **stone**, and hills near mountains hold rarer **iron**.
- **Rivers and lakes** — rivers gather in the highlands, merge into larger rivers and always reach a lake or the sea. They are fordable but slow, and are the best source of fresh water.
- **Fertile soil** — concentrated in well-watered, flat lowland river valleys: prime farmland.
- **Forests and dense forests** — in moist regions; the realm's **timber**. Dense forest is slower to cross and richer in wood.
- **Wild food** — berry thickets and game on moist forest edges: the first food source before farming.

Every tile carries elevation, moisture, fertility, movement cost, resources and a building-suitability score that future planners and citizen AI will read.

### Founding

In keeping with "govern, don't command", the realm chooses its own founding site. It looks for flat, open ground near (but not on) fresh water, with fertile land, timber and stone close by, away from the map edge. A **communal hall** — shared shelter, meeting place and first store — is raised there.

## Current state (Phase 2)

Implemented: geographic world generation (above), automatic founding with a communal hall, eight placeholder wandering citizens, calendar, pause and four speeds, smooth camera with minimap and Home button, tile inspector, HUD.

## Open design questions

- Policy granularity: realm-wide vs per-settlement policies (leaning: realm-wide defaults with per-settlement overrides).
- Win/lose conditions vs. sandbox: likely sandbox with optional goals/scenarios.
- How visible the utility AI's reasoning should be to the player (citizen "thought" tooltips?).
- Scale target: how many citizens before needing the worker + LOD simulation.
