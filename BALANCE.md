# Balance

Mirror of `src/engine/config/balance.ts`. Update both together and note the reason for every change.

## Time

| Constant | Value | Notes |
|---|---|---|
| `TICKS_PER_SECOND` | 10 | Fixed sim rate at 1x. 10x ⇒ 100 ticks/s. |
| `TICKS_PER_DAY` | 200 | 1 day = 20 s real at 1x, 2 s at 10x. |
| `DAYS_PER_SEASON` | 10 | 4 seasons ⇒ 40-day year (≈13 min at 1x, ≈80 s at 10x). |
| `MAX_FRAME_DELTA_MS` | 250 | Larger real gaps are clamped (no catch-up after tab switches). |
| `MAX_TICKS_PER_ADVANCE` | 30 | Spiral-of-death guard; excess time is dropped and flagged as "lagging". |
| Speeds | 1, 2, 5, 10 | Player-selectable. |

**Rationale:** a short day keeps the day/night and seasonal rhythm visible while observing; a short year makes seasons matter within a single session. Expect retuning once farming exists.

## World generation (`WORLD`)

Elevation is normalised to 0..1. Elevation bands use **quantiles**, so every seed has a similar land/water/highland balance.

| Constant | Value | Notes |
|---|---|---|
| `WIDTH` × `HEIGHT` | 256 × 256 | Tiles; 16 px each when rendered (4096 px world). |
| `ELEVATION_SCALE` / `OCTAVES` | 80 / 6 | Base fBm; larger scale = broader continents. |
| `WARP_SCALE` / `WARP_STRENGTH` | 100 / 30 | Domain warp: bends coasts and ranges organically. |
| `RIDGE_SCALE` / `RIDGE_WEIGHT` | 56 / 0.3 | Ridged noise ⇒ mountain ranges, only in already-high ground. |
| `EDGE_FALLOFF` / `EDGE_FALLOFF_START` | 0.5 / 0.6 | Organic falloff toward the border. A fixed steep rim over the outer 5 % guarantees the border is sea. |
| `SEA_LEVEL_QUANTILE` | 0.30 | 30 % of tiles start below sea level (ocean + inland basins). |
| `HILL_QUANTILE` | 0.82 | Top 18 % of land ⇒ hills. |
| `MOUNTAIN_QUANTILE` | 0.94 | Top 6 % of land ⇒ mountains. |
| `BEACH_BAND` / `BEACH_MAX_DISTANCE` | 0.02 / 2 | Low land within 2 tiles of sea ⇒ sand. |
| `SHALLOW_WATER_MAX_DISTANCE` | 3 | Sea within 3 tiles of land ⇒ shallows. |
| `RIVER_FLOW_THRESHOLD` | 260 | Rain-weighted catchment (≈ tiles) needed for a river. |
| `LAKE_MIN_DEPTH` / `LAKE_MIN_SIZE` | 0.015 / 10 | Filled depressions at least this deep and large become lakes. |
| `MOISTURE_SCALE` / `FOREST_SCALE` | 60 / 24 | Climate and forest-patch noise scales. |
| `FOREST_THRESHOLD` / `DENSE_FOREST_THRESHOLD` | 0.53 / 0.63 | On `0.55·moisture + 0.45·forestNoise`. |
| `FERTILE_THRESHOLD` | 0.46 | Fertility at or above ⇒ fertile soil (if not forest). |
| `FRESH_WATER_INFLUENCE` | 10 | Tiles over which river/lake moisture and fertility bonuses fade. |
| `SLOPE_REFERENCE` | 0.02 | Slope treated as fully steep (for flatness/suitability). |

**Fertility** = `0.4·moisture + 0.3·nearFreshWater + 0.15·flatness + 0.15·lowland`, then ×0.3 on sand and ×0.5 on hills; 0 on water and mountains.
**Moisture** = `0.6·noise + 0.4·max(nearFreshWater, 0.6·nearSea) + 0.1`, clamped; 1 on water.

Typical result per seed: ~28 % sea, 2 % beach, 25–32 % grassland, 3–7 % fertile soil, 10–15 % forest, 3–8 % dense forest, ~8 % hills, ~4 % mountains, ~2 % river, 1–6 % lakes.

### Terrain properties

| Terrain | Walkable | Move cost | Base suitability | Notes |
|---|---|---|---|---|
| Deep sea | no | — | 0 | |
| Coastal shallows | no | — | 0 | Future: fishing, harbours |
| Sand | yes | 1.3 | 45 | |
| Grassland | yes | 1.0 | 100 | Best building land |
| Fertile soil | yes | 1.0 | 85 | Prefer for farms |
| Forest | yes | 1.6 | 0 | Must be cleared first (later) |
| Dense forest | yes | 2.4 | 0 | |
| Hills | yes | 2.0 | 40 | Stone, iron |
| Mountain | no | — | 0 | |
| River | yes (ford) | 4.0 | 0 | Fresh water; bridges later |
| Lake | no | — | 0 | Fresh water |

**Building suitability** (0–100) = `base × (0.4 + 0.6·flatness)`, ×0.5 on wild food, 0 on stone/iron deposits.
**Move cost** = terrain cost, +0.3 on stone/iron deposits.

## Resources (`RESOURCE_GEN`)

One resource per tile, precedence iron > stone > wild food > timber. Amounts vary ±25 % with low-frequency noise.

| Resource | Where | Threshold | Amount |
|---|---|---|---|
| Iron | Hills ≤ 4 tiles from a mountain | noise ≥ 0.64 (scale 6) | 300 |
| Stone | Hills, or grassland/sand ≤ 2 tiles from a mountain | noise ≥ 0.64 (scale 7) | 600 |
| Wild food | Forest, or grassland/fertile soil ≤ 3 tiles from forest, moisture ≥ 0.4 | noise ≥ 0.69 (scale 5) | 80 |
| Timber | Forest / dense forest | always | 200 / 400 |

## Starting site (`START_SITE`)

Candidates: every 2nd tile, ≥ 24 tiles from the border, with a 3×3 footprint of suitability ≥ 60 and ≥ 2 tiles from fresh water.

| Hard requirement | Value |
|---|---|
| Fresh water distance | 2–8 tiles |
| Nearest stone deposit | ≤ 24 tiles |
| Fertile soil within 10 tiles (square) | ≥ 15 tiles |
| Forest within 12 tiles | ≥ 20 tiles |
| Buildable (≥ 60) tiles within 6 | ≥ 90 of 169 |

If no site qualifies, the best-scoring compromise is used (`meetsAllRequirements = false`). In testing, roughly 9 in 10 seeds fully qualify.

| Score weight | Value | Saturates at |
|---|---|---|
| Water | 0.25 | closest allowed |
| Fertile land | 0.20 | 70 tiles |
| Timber | 0.15 | 140 tiles |
| Space | 0.15 | all 169 tiles buildable |
| Stone | 0.10 | adjacent |
| Flatness | 0.10 | mean suitability within 4 tiles |
| Centrality | 0.05 | map centre |

## Settlers (`SETTLERS`)

| Constant | Value | Notes |
|---|---|---|
| `COUNT` | 12 | Founding adults; unique given names. |
| `AGE_MIN` / `AGE_MAX` | 18 / 48 | |
| `SPEED_MIN` / `SPEED_MAX` | 1.6 / 2.2 tiles/s | On open grass; divided by tile move cost. Raised from 1.0–1.4 so a 24-tile stone trip fits in about a day. |
| `SKILL_MIN` / `SKILL_MAX` | 0.15 / 0.55 | Per skill (foraging, woodcutting, mining, scouting). |
| `SPECIALTY_BONUS` | +0.30 | One specialty each, spread evenly across the group. |
| `CARRY_CAPACITY` | 10 | Units of one good. |
| Starting needs | hunger 0–25, energy 70–100, health 100, happiness 55–70 | |
| `STARTING_STOCKPILE` | 40 food, 0 wood, 0 stone | |

## Needs (`NEEDS`) — per tick (10 ticks = 1 s at 1x; 200 ticks = 1 day)

| Constant | Value | Effect |
|---|---|---|
| `HUNGER_PER_TICK` | 0.15 | +30/day; starving (100) after ~3 days without food |
| `ENERGY_DRAIN_WORK / WALK / IDLE` | 0.20 / 0.12 / 0.04 | By current activity |
| `ENERGY_REST_PER_TICK` | 1.2 | Resting in the hall until `RESTED_ENERGY` 95 |
| `CRITICAL_HUNGER` / `CRITICAL_ENERGY` | 80 / 15 | Survival override: drop everything |
| `EAT_MIN_HUNGER` / `REST_MAX_ENERGY` | 30 / 70 | Below/above these there's no wish to eat/rest |
| `FOOD_SATIATION` | 30 hunger per food | Eat 1 unit per 10 ticks until hunger ≤ 10 |
| `STARVATION_DAMAGE` / `EXHAUSTION_DAMAGE` | 0.1 / 0.02 health per tick | At hunger 100 / energy 0; death at health 0 (~100 s at 1x) |
| `HEALTH_REGEN` | 0.05 | When hunger < 60 and energy > 20 |
| `EXHAUSTED_SPEED` / `CARRYING_SPEED` | ×0.7 / ×0.85 | Movement penalties |
| Happiness | target `70 − (hunger−50)·0.6 − (40−energy)·0.5 − (100−health)·0.3 (+5 with an occupation)`, drifts 0.02/tick | Display only for now |

## Work (`WORK`)

| Category | Work ticks (skill 0.5) | Yield per trip | Stock target |
|---|---|---|---|
| Wild food | 40 | 6 | 8 × population |
| Wood | 60 | 8 | 60 |
| Stone | 80 | 6 | 40 |

Skill scales work speed by `0.6 + 0.8·skill` and grows by 0.0004 per working tick. Depositing takes 8 ticks.

## Tasks (`TASKS`)

| Constant | Value |
|---|---|
| `PLANNER_INTERVAL_TICKS` | 20 |
| `MAX_OPEN` | food 6, wood 6, stone 4 |
| `WORK_RADIUS` | 32 tiles from storage (explored tiles only) |
| `UNREACHABLE_COOLDOWN_TICKS` | 1200 |

## Utility AI (`AI`)

```
work    = 0.9 × policy × demand × needs × skill × urgency × accessibility × availability × occupation
explore = 0.45 × policy × frontier × skill × occupation × needs ÷ (1 + other scouts)
eat     = 0.2 + t^1.5,  t = (hunger − 30) / 50         (+10 at hunger ≥ 80)
rest    = 0.15 + t^1.5, t = (70 − energy) / 55          (+10 at energy ≤ 15)
idle    = 0.05
```

| Factor | Definition |
|---|---|
| policy | Effective government weight for the labour's policy (see **Policies** below): 1 at an even split, up to 2.5, 0 when ignored |
| demand | `clamp(1.2 − stock/target, 0.02, 1.2)` (floor 0.02 so surplus work scores below idling) |
| skill | `0.7 + 0.6·skill` |
| accessibility | `1 / (1 + roundTripTiles / 40)` (octile estimate: citizen → site → storage) |
| urgency | `1 + min(0.5, ticksUnclaimed / 4000)` |
| availability | `min(1, tileAmount / yield)` |
| occupation | ×1.15 for one's current trade |
| needs (stamina) | Projects hunger/energy at the end of the trip; ×1 if hunger stays ≤ 65 and energy ≥ 30, falling linearly to ×0.1 |
| frontier | Unexplored fraction within 48 tiles of home |

| Constant | Value | Purpose |
|---|---|---|
| `REASSESS_INTERVAL_TICKS` (+ jitter) | 60 (+0–20) | Idle/explore/rest reconsidered this often |
| `COMMITMENT_BONUS` | +30 % | Current activity's score boost when reassessing |
| Work trips | committed | Only a critical need interrupts a trip |
| `IDLE_TICKS` | 40 | |
| `EXPLORE_RADIUS` / `EXPLORE_MIN_DISTANCE` | 48 / 8 | |
| `VISION_RADIUS` / `SCOUT_VISION_RADIUS` | 4 / 6 | |
| `STARTING_REVEAL_RADIUS` | 24 | The founders' surveyed area (matches start-site stone radius) |

## Policies (`POLICY`)

```
share_i      = value_i / Σ value_j          over AVAILABLE policies (sliders 0–100)
target_i     = min(2.5, share_i × N_available)   → 1.0 at an even split
effective_i += (target_i − effective_i) × (1 − e^(−1/200))   every tick
```

| Constant | Value | Purpose |
|---|---|---|
| `MAX_VALUE` | 100 | Slider range 0–100 |
| `MAX_MULTIPLIER` | 2.5 | Cap on a dominant policy's weight |
| `ADJUST_TICKS` | 200 (1 day) | Easing time constant: ~63 % adopted after 1 day, ~95 % after 3 |
| `PLANNER_MIN_SCALE` / `PLANNER_MAX_SCALE` | 0.5 / 2 | Open tasks per category = `MAX_OPEN × clamp(weight, 0.5, 2)`; none at weight ≤ 0.02 |
| `FOOD_WARNING_DAYS` | 3 | Panel warns when stored food covers fewer days |
| `NEGLECT_SHARE` | 15 % | Panel warns when a policy's share falls below this |

Labour → policy: food → Food production; wood, stone, exploration → Resource gathering.
Food eaten per citizen per day = `0.15 × 200 / 30 = 1` unit.

| Preset | Food | Resources | Housing | Commerce | Defence | Infra | Effective split today (food : resources) |
|---|---|---|---|---|---|---|---|
| Survival | 90 | 35 | 25 | 0 | 20 | 10 | 72 : 28 |
| Balanced development | 50 | 50 | 50 | 50 | 50 | 50 | 50 : 50 |
| Economic growth | 45 | 75 | 50 | 80 | 15 | 60 | 38 : 62 |
| Expansion | 55 | 70 | 85 | 25 | 30 | 70 | 44 : 56 |
| Security | 60 | 40 | 40 | 15 | 90 | 35 | 60 : 40 |

Values for unavailable policies are stored and take effect when those systems ship.

**20-day soak (seed riverlands):** every preset runs without deaths. Food production at 0 empties the stores (citizens then forage for themselves, with danger warnings). Resource gathering at 0 piles up food (~430) and gets only 48 wood and 36 stone, all gathered while the change was still easing in.

## Pathfinding (`PATHFINDING`)

| Constant | Value |
|---|---|
| `MAX_SEARCHES_PER_TICK` | 4 (cache hits are free) |
| `MAX_EXPANSIONS` | 40,000 |
| `CACHE_SIZE` | 256 paths (LRU) |

## Observed behaviour (20-day soak, 4 seeds)

No deaths. Food never dropped below the starting 40. Stockpiles settle near their targets (food ~100–140, wood ~90, stone ~70–90). About 6 activity switches per citizen over 20 days. Over 85 % of path requests are cache hits. Hunger > 90 or energy < 10 occurs in under 1 % of samples, on one seed only, while a citizen is walking home after a survival override.

## Camera (renderer, `DEFAULT_CAMERA_SETTINGS`)

| Setting | Value |
|---|---|
| Default zoom | 1.0 (≈ 50×55 tiles visible at 800×900) |
| Max zoom | 4.0 |
| Min zoom | whole map fits (≥ 0.15) |
| Key pan speed | 900 screen px/s |
| Smoothing | 12 /s exponential |
| Wheel step | ×1.2 per notch |

## Change log
- 2026-12-02 — Phase 4 (policies): labour priority levels (0/0.5/1/1.6) replaced by six normalised 0–100 sliders with eased effective weights; `POLICY` constants added; AI factors renamed `distance → accessibility`, `stamina → needs`.
- 2026-12-02 — Phase 3 (citizens): settlers, needs, work, task, AI and pathfinding constants added. Tuning: walking speed 1.0–1.4 → 1.6–2.2 and starting reveal 14 → 24, because stone trips took ~4 days; stamina factor added after soak runs showed hungry citizens starting long trips; demand floor 0.2 → 0.02 after wood piled up past 1,000 with nothing to use it.
- 2026-12-02 — Phase 2 (world generation): map 128→256; quantile-based elevation bands; hydrology, resources and start-site constants added. Tuned so fertile soil ≈ 3–7 % (river valleys), lakes ≈ 1–6 %, stone moderate; edge rim added after a test found land on the map border.
- 2026-12-02 — initial values (Phase 1).
