# Balance

## Settlement defences

| Building | Health | Cost per tile | Availability |
|---|---:|---|---|
| Fence | 10 | 3 timber | Settlement Age |
| Gate | 10 | 6 timber | Settlement Age |
| Stone Wall | 20 | 5 stone | Agricultural Age, Stone wall construction (65 knowledge, requires Polished stone tools) |
| Defensive Tower | 20 | 20 timber, 10 stone | Settlement Age |

Red One strikes deal 1 damage to buildings. Towers fire one flaming arrow every 2.5 seconds at 1x when a Red One is within 7 tiles. Each arrow takes half a second to arrive and deals 2 damage, so a full-health Red One takes three hits to kill.

## Citizen needs

Citizens track hunger, thirst, rest and stress. Stress rises quickly near Red Ones and thick vines. Cold, crowded housing and active hazards add pressure. Citizens unwind more quickly while resting. High stress lowers happiness and can raise the risk of illness.

## Corruption

Vine spread is checked every 16 simulation seconds. Light growth takes 2.5 game days to become medium and begins branching at that stage. Thick growth takes another 3.5 days and can damage people and buildings. Clearing vines takes 2, 3 or 4 spear hits across the three stages. Red One remains can be recovered within 18 tiles of a communal hall and expire after four game days on the ground.

When a Scar is sealed, its vines disappear in reverse order at twice their original spread rate. The first tips retract after 8 seconds at 1×. A sealed Scar gives the realm 12 days before another can open in Year 1. The wait drops by 2 days each year to a minimum of 3. Scouts skip regions with visible growing vines and turn back if vines block their route.

Mirror of `src/engine/config/balance.ts`. Update both together and note the reason for every change.

## Time

| Constant | Value | Notes |
|---|---|---|
| `TICKS_PER_SECOND` | 10 | Fixed sim rate at 1x. 10x ⇒ 100 ticks/s. |
| `TICKS_PER_DAY` | 400 | 1 day = 40 s real at 1x, 4 s at 10x. |
| `DAYS_PER_SEASON` | 10 | 4 seasons ⇒ 40-day year (≈27 min at 1x, 160 s at 10x). |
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
| `STARTING_STOCKPILE` | 40 food, 0 wood, 0 stone, 0 tools, 10 firewood | |

## Needs (`NEEDS`) — per tick (10 ticks = 1 s at 1x and 400 ticks = 1 day)

| Constant | Value | Effect |
|---|---|---|
| `HUNGER_PER_TICK` | 0.075 | +30/day, reaching starvation (100) after about 3 days without food |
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
| Wild food | 40 | 6 (× season: winter 0.5, autumn 1.2) | daily food need × `FOOD.TARGET_DAYS` (season) |
| Wood | 60 | 8 | 60 + pending project needs |
| Stone | 80 | 6 | 40 + pending project needs |
| Firewood | 40 | 8 | daily fuel need × `FUEL.TARGET_DAYS` (season), at least 5 |

Skill scales work speed by `0.6 + 0.8·skill` and grows by 0.0004 per working tick. Depositing takes 8 ticks.

## Tasks (`TASKS`)

| Constant | Value |
|---|---|
| `PLANNER_INTERVAL_TICKS` | 20 |
| `MAX_OPEN` | food 6, wood 6, stone 4, firewood 6 |
| `WORK_RADIUS` | 32 tiles from storage (explored tiles only) |
| `UNREACHABLE_COOLDOWN_TICKS` | 1200 |

## Utility AI (`AI`)

```
work    = 0.9 × policy × demand × needs × skill × urgency × accessibility × availability × occupation
scout   = work, with demand = 0.6 + 0.6 × min(1, 2 × region value), stamina over the one-way trip, scouting skill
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
| needs (stamina) | Projects hunger, thirst and energy at the end of the trip; ×1 if hunger ≤ 65, thirst ≤ 90 (`STAMINA_THIRST_LIMIT`; water can be found on the way) and energy ≥ 30, falling linearly to ×0.1 |
| inclination | Children ×0 (never work), elders ×0.6, the sick ×0.4 |

| Constant | Value | Purpose |
|---|---|---|
| `REASSESS_INTERVAL_TICKS` (+ jitter) | 60 (+0–20) | Idle/explore/rest reconsidered this often |
| `COMMITMENT_BONUS` | +30 % | Current activity's score boost when reassessing |
| Work trips | committed | Only a critical need interrupts a trip |
| `IDLE_TICKS` | 40 | |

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

Labour → policy: food → Food production; wood, stone, firewood → Resource gathering; exploration → Exploration.
Food eaten per citizen per day = `0.075 × 400 / 30 = 1` unit.

| Preset | Food | Resources | Housing | Commerce | Defence | Infra | Effective split today (food : resources : housing : infra) |
|---|---|---|---|---|---|---|---|
| Survival | 90 | 35 | 25 | 0 | 20 | 10 | 56 : 22 : 16 : 6 |
| Balanced development | 50 | 50 | 50 | 50 | 50 | 50 | 25 : 25 : 25 : 25 |
| Economic growth | 45 | 75 | 50 | 80 | 15 | 60 | 20 : 33 : 22 : 26 |
| Expansion | 55 | 70 | 85 | 25 | 30 | 70 | 20 : 25 : 30 : 25 |
| Security | 60 | 40 | 40 | 15 | 90 | 35 | 34 : 23 : 23 : 20 |

(Phase 4 had only food and resources available; with four available policies an even split is ×1 and a single dominant policy is capped at ×2.5.)

Values for unavailable policies are stored and take effect when those systems ship.

**20-day soak (seed riverlands):** every preset runs without deaths. Food production at 0 empties the stores (citizens then forage for themselves, with danger warnings). Resource gathering at 0 piles up food (~430) and gets only 48 wood and 36 stone, all gathered while the change was still easing in.

## Pathfinding (`PATHFINDING`)

| Constant | Value |
|---|---|
| `MAX_SEARCHES_PER_TICK` | 4 (cache hits are free) |
| `MAX_EXPANSIONS` | 40,000 |
| `CACHE_SIZE` | 256 paths (LRU) |
| `CACHE_MAX_AGE_TICKS` | 400 (2 days): routes are recomputed so they can follow new footpaths |

## Buildings (`config/buildings.ts`)

| Building | Size | Cost | Labour | Builders | Workers | Storage | Beds | Water | Production | Terrain | Repair |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Communal hall | 3×3 | 60 wood, 20 stone | 900 | 4 | 0 | food 200, wood 150, stone 150, tools 40, firewood 100 | 12 | 0 | — | open ground, suit ≥ 60 | 6 wood, 2 stone |
| House | 2×2 | 20 wood, 4 stone | 240 | 2 | 0 | — | 4 | 0 | — | open ground/hills, suit ≥ 40 | 3 wood |
| Farm | 4×3 | 12 wood | 160 | 2 | 2 | — | 0 | 0 | 7 food/shift × (0.5 + fertility) × season × group, 90-tick shift | fertile/grass, avg fertility ≥ 0.3 | 2 wood |
| Lumber camp | 2×2 | 15 wood | 150 | 2 | 3 | wood 60 | 0 | 0 | gather base, radius 10, ×1.25 yield (storage also firewood 40) | ≥ 800 timber within 8 | 2 wood |
| Stone quarry | 2×2 | 18 wood, 4 stone | 180 | 2 | 3 | stone 60 | 0 | 0 | gather base, radius 10, ×1.25 yield | ≥ 300 stone within 8 | 2 wood |
| Warehouse | 3×2 | 30 wood, 10 stone | 300 | 3 | 0 | wood 250, stone 250, tools 80, firewood 200 | 0 | 0 | — | open ground, suit ≥ 50 | 4 wood |
| Well | 1×1 | 4 wood, 12 stone | 120 | 1 | 0 | — | 0 | 10 | — | open ground, moisture ≥ 0.3 | 2 stone |
| Granary | 2×2 | 25 wood, 8 stone | 260 | 2 | 0 | food 300 | 0 | 0 | — | open ground, suit ≥ 50 | 3 wood |
| Workshop | 2×2 | 25 wood, 10 stone | 280 | 2 | 2 | — | 0 | 0 | 3 wood + 1 stone → 2 tools, 120-tick shift | open ground, suit ≥ 50 | 3 wood, 1 stone |
| Ranch | 4×4 | 25 wood | 200 | 2 | 1 | — | 0 | 0 | pen for 6 sheep or goats; one slaughtered per 60-tick job when food is short (see *Ranches*) | grass/fertile/hills, suit ≥ 20 | 2 wood |

Labour is in work points: a builder of building skill 0.5 adds 1 per tick (0.6×–1.4× by skill, + up to 25 % with tools).

## Player building (`PLACEMENT`)

| Constant | Value | Notes |
|---|---|---|
| `RADIUS` | 30 tiles | the player may place a settlement's buildings within this distance of its hall (the nearest hall in range owns the building) |
| `DEMOLISH_REFUND` | 0.5 | share of a finished building's cost recovered when it is pulled down (half that again for a derelict one); cancelling returns everything delivered |

Player orders never expire. Placement uses the planner's hard site rules (below) except the farm-group limit: the player may join more than four fields and pays the crowding penalty. The build queue (`Building.order`) decides which project reserves materials first.

## Paths (`PATHS`)

| Constant | Value | Notes |
|---|---|---|
| `WOOD_PER_TILE` | 2 | a wooden path (level 3) |
| `STONE_PER_TILE` | 2 | a stone path (level 4); bare ground → stone pays wood and stone |
| `WORK_PER_TILE` | dirt 20, wooden 30, stone 45 | labour per tile |
| `STRETCH_TILES` | 12 | a stroke is split into even stretches of at most this many tiles, one gang (`ROADS.CREW`) each |
| `CHECK_INTERVAL_TICKS` | 10 | how often waiting orders look for their materials |

Speed by grade comes from `FOOTPATHS.COST_FACTOR` (dirt 0.65, wooden 0.55, stone 0.45). Player path orders ignore `ROADS.RESERVE` and the road-grade technologies, but not stock promised to building sites.

## Planning (`PLANNING`)

In the game the planner only advises (`planning.autoBuild` false); its project limit, expiry and site choice apply in auto-build (tests, soaks, benchmarks).

| Constant | Value | Notes |
|---|---|---|
| `INTERVAL_TICKS` | 100 | half a day |
| `SEARCH_RADIUS` | 22 | candidate centres around the hall |
| `MIN_PRIORITY` | 0.15 | urgency × policy weight needed to act |
| Project limit | round(1 + 1 × construction weight), 1–4; 0 at weight ≤ 0.02 | even split → 2 |
| `SITE_SPACING` | 1 | free tiles between buildings (fields may touch) |
| `SITE_JITTER` | 0.03 | random term in site scores |
| `SITE_WEIGHTS` | terrain 0.15, resources 0.25, cluster 0.2, distance 0.15, space 0.1, risk 0.05, infrastructure 0.1, symmetry 0.25 | |
| `SYMMETRY_RADIUS` | 16 tiles | buildings this close count for alignment and mirroring |
| `FARM_GROUP_MAX` | 4 | the planner never joins a farm to a group that would exceed this |
| `CLUSTER_FALLOFF` / `DISTANCE_HALF` | 6 / 10 tiles | |
| `FARM_FEEDS` | 5 citizens per farm | farms also wanted when stores are below 60 % of the season's target |
| `GATHER_BASE_MIN_POP` | 8 | camps/quarries: 1 + ⌊pop/20⌋ max |
| `STORAGE_PRESSURE` | 0.7 | fill (incl. pending needs) that triggers storage |
| `SPARE_HOUSES` | 1 | empty houses kept for newcomers and new couples |
| `WELL_REACH` | 12 tiles | homes farther from a well or riverbank create a well need |

**Symmetry** (`symmetryOf`, 0–1) = 0.65 × alignment + 0.35 × mirror. Alignment: the site shares an edge or centre line with a building of the same settlement within `SYMMETRY_RADIUS` (one axis 0.5, both axes 1). Mirror: a building of the same type stands within 1 tile of the site's mirror image across the hall's centre lines.

**Farm groups in planning:** a farm site whose fields would join a group of more than `FARM_GROUP_MAX` is rejected. Touching other farms scores cluster ≥ 0.9, or 1 when it completes a group of exactly 4.

Need urgencies:
- **House:** 0.5 + 0.7 × (unhoused share); 0.25 for spare beds.
- **Farm:** 1.0, 0.7 or 0.45 for food < 3, < 6 or ≥ 6 days of stores.
- **Well:** 0.5 + 0.5 × shortfall share.
- **Warehouse and granary:** (fill − 0.5) × 2, clamped to 0.3–1. A granary gets 0.3 once there are 2 farms.
- **Lumber camp and quarry:** 0.2 + 0.4 × material pressure.
- **Workshop:** 0.35 when tool coverage < 50 % and population ≥ 10.

## Construction (`CONSTRUCTION`)

| Constant | Value |
|---|---|
| `INTERVAL_TICKS` | 10 |
| `HAULERS_PER_SITE` | 3 (one load = one trip, ≤ 10 units) |
| `LOAD_TICKS` / `UNLOAD_TICKS` | 6 / 6 |
| `BUILD_SHIFT_TICKS` | 80 |
| `BUILD_RATE` | 1 work point per tick at skill 0.5 |
| `DEMAND_MIN` … `DEMAND_MAX` | 0.6 … 1.2 (from project priority) |
| `DECAY_PER_DAY` | 1.5 condition |
| `REPAIR_BELOW` | 60 |
| `REPAIR_WORK_FRACTION` | 0.2 of build labour |
| Plan expiry | 8 days without materials |

## Production, housing, water, arrivals

| Constant | Value |
|---|---|
| `PRODUCTION.FARM_SEASON` | spring 0.8, summer 1.2, autumn 1.4, winter 0.25 |
| `PRODUCTION.FARM_GROUP_SIZE` / `FARM_GROUP_BONUS` | 4 / +10 %: farms joined field to field (sharing an edge) in a group of exactly 4 each yield 10 % more |
| `PRODUCTION.FARM_CROWDING_PENALTY` / `FARM_CROWDING_FLOOR` | −8 % per farm beyond 4 in a group, down to × 0.6. A corner contact, a free tile or a path between fields means no effect |
| `PRODUCTION.TOOL_SPEED_BONUS` | +25 % at one tool per citizen |
| `PRODUCTION.TOOL_WEAR_PER_DAY` | 3 % |
| `HOUSING.HOUSE_HAPPINESS` | +6 happiness target in a house |
| `HOUSING.WATER_SHORTAGE_HAPPINESS` | −12 × shortfall share |
| `HOUSING.NATURAL_WATER` | 8 people if fresh water within 10 tiles of the hall |
| `IMMIGRATION` | see **Population** below |

## Footpaths (`FOOTPATHS`)

| Constant | Value |
|---|---|
| `UPDATE_INTERVAL_TICKS` | 50 |
| `DAILY_RETENTION` | 0.85 (traffic steady state ≈ 6.7 × daily steps) |
| `FOOTPATH_AT` / `FOOTPATH_FADE_BELOW` | 10 / 4 (hysteresis) |
| `COST_FACTOR` | none 1, footpath 0.8, dirt path 0.65, wooden path 0.55, stone path 0.45 |

## Population (`POPULATION`, `IMMIGRATION`, `EMIGRATION`)

**Assumption — compressed lifespans.** A citizen ages `AGE_YEARS_PER_YEAR` = 4 years per calendar year (40 days), i.e. one year every 10 days. A child grows up in ~160 days and an elder lives ~80–110 days past 55. This lets generations turn over within a play session; seasons and food still run on the real calendar.

| Constant | Value | Notes |
|---|---|---|
| `ADULT_AGE` / `ELDER_AGE` | 16 / 55 | children never work; elders work slower (×0.75) and less willingly (×0.6) |
| `MARRY_MIN_AGE` | 18 | unattached adults pair up at `MARRIAGE_CHANCE_PER_DAY` 0.08 (age gap ≤ 15) |
| `FERTILE_MIN_AGE`–`FERTILE_MAX_AGE` | 18–42 | mother's age |
| `BIRTH_CHANCE_PER_DAY` | 0.08 × conditions | per couple with a spare bed in their own house; 30-day cooldown |
| Birth conditions | food × health × happiness × stability × warmth | food `(days − 2)/8`, health `(avg − 50)/40`, happiness `(avg − 35)/40`, stability `(s − 40)/40`, warmth `0.3 + heating` (each clamped 0..1) |
| Old age | daily hazard `0.004 × e^((age − 62)/5)` for elders | ~0.4 %/day at 62, ~3 % at 72, ~30 % at 85 |
| `CHILD_NEED_RATE` | 0.65 | children's hunger and thirst rates |
| `CHILD_SPEED` / `ELDER_SPEED` | 0.8 / 0.85 | walking |
| Founders | ages 18–44; ~¾ of the possible couples are married | |
| `IMMIGRATION` | a single adult (or a couple, 40 %) at most every 5 days | needs an empty house, food ≥ the season's target days, mood ≥ 45, stability ≥ 55, heating ≥ 0.7; safety cap 150 |
| `EMIGRATION` | below stability 30, each household leaves with daily chance `0.08 × (30 − s)/30` | not in the first 10 days |

**Households.** Families (couples, or households with children) need a house of their own; single adults lodge together, up to a house's 4 beds; everyone else shelters in the communal hall (12 beds, crowded beyond). Unmarried grown children (20+) move out when a house is free.

## Climate (`CLIMATE`)

| Constant | Spring | Summer | Autumn | Winter |
|---|---|---|---|---|
| `SEASON_TEMPERATURE` (°C, mid-season; blended between) | 11 | 21 | 9 | −3 |
| `SEASON_MOVE` (walking speed) | 0.92 (mud) | 1 | 1 | 0.8 (snow) |
| `SEASON_HUNGER` | 1 | 1 | 1 | 1.2 |
| `SEASON_THIRST` | 1 | 1.3 | 1 | 0.8 |
| `WILD_FOOD_REGROWTH` (units/bush/day, max 80) | 3 | 2 | 1 | 0 |
| `WILD_FOOD_YIELD` | 1 | 1 | 1.2 | 0.5 |
| `FARM_SEASON` (farm yield) | 0.8 | 1.2 | 1.4 | 0.25 |
| `FOOD.TARGET_DAYS` (stock wanted) | 6 | 9 | 16 | 10 |
| `FOOD.SPOILAGE_PER_DAY` | 1.5 % | 2.5 % | 1.5 % | 0.4 % |
| `FUEL.PER_HOME_PER_DAY` (firewood) | 1 | 0.3 | 1.5 | 4 |
| `FUEL.TARGET_DAYS` (stock wanted) | 4 | 6 | 14 | 8 |

Daily swing ±4 °C (coldest at midnight). Comfort is 14 °C. Granaries protect 80 % of the food they can hold from spoilage. When firewood runs out, homes burn timber above a 20-unit reserve. While homes go unheated, firewood gathering scores × (1 + 3 × the share of heating need unmet) (`FUEL.UNHEATED_BOOST`), and a freezing citizen gets no survival priority to warm up at home while heating is under 0.05 (`WELLBEING.MIN_HEATING_TO_SHELTER`): a cold hearth warms no one, so they fetch fuel instead.

## Needs (`WELLBEING`) — per tick

| Need | Rate | Wants to act at | Critical at | Damage when maxed |
|---|---|---|---|---|
| Hunger (NEEDS) | 0.075 × season × stage | 30 | 80 | 0.1 health/tick at 100 |
| Thirst | 0.11 × season × stage (≈ 44/day) | 35 | 85 | 0.15 at 100 (dehydration) |
| Rest (NEEDS energy) | −0.2 work / −0.12 walk | 70 | 15 | 0.02 at 0 |
| Stress | +0.3 toward current pressure (+1.1 near danger), −0.28 toward calm (−1.2 while resting) | 50 | — | Higher risk of illness and slower healing at 70 |

- **Survival rank** when several needs are critical: drink (+1.5), eat (+1), rest (0), added to `SURVIVAL_OVERRIDE` 10. A critical need interrupts only actions of a lower rank.
- **Sickness:** daily chance 0.4 % × (1 + 3·water shortage + 2·crowded + 2·high stress + 1·hungry + 1.5·elder + 1·child). It lasts 2–5 days at −0.025 health/tick (half while resting; recovery twice as fast in bed). Work speed ×0.6.
- **Happiness target:** 70, then:
  - −0.6 per point of hunger or thirst over 50;
  - −0.5 per point of rest under 40;
  - −0.42 per point of stress over 20;
  - −0.3 × (100 − health);
  - −8 if sick;
  - +5 for having a trade;
  - +6 for a house;
  - −12 × water shortage.

## Settlement metrics (`METRICS`)

| Metric | Definition |
|---|---|
| Food security | 0.75 × min(1, food days / 10) + 0.25 × yesterday's net-food trend |
| Housing availability | (house beds + 0.7 × hall residents up to its beds) / population |
| Public health | avg health × (1 − ½ sick share) × (0.7 + 0.3 × water coverage) |
| Happiness | avg happiness / 100 |
| Employment | working-age ticks on productive work / (productive + idle); personal needs excluded |
| Productivity | weighted goods produced yesterday per working-age citizen (food 1, wood 1, stone 1.2, firewood 0.8, tools 3) |
| Growth | births, deaths, arrivals, departures yesterday; 10-day growth rate |
| **Stability** | 100 × (0.25 food + 0.15 housing + 0.2 health + 0.2 happiness + 0.1 heating + 0.1 water) |

## Observed behaviour — Phase 6 (extended soaks, no player input)

Balancing issues found by the extended runs (4 seeds; 120, 240 and 400 days) and how they were addressed:

| Run | Issue found | Fix |
|---|---|---|
| 120 d | **Late-winter famine every year:** food hit 0–1 at the end of winter (hunger avg 73). | Autumn stock target 12 → 16 days, winter farms 0.15 → 0.25, `FARM_FEEDS` 6 → 5, farms also planned when stores fall short of the seasonal target, newcomers only when stores meet the season's target. |
| 120 d | **Growth almost entirely by immigration** (26 arrivals vs 2 births); social need pinned at 100. | Birth chance 0.05 → 0.08, arrivals every 3 → 5 days; social gain 0.12 → 0.04 near others. |
| 120 d | **Dehydration deaths (1–4 per seed).** Probe showed simultaneous critical needs pre-empting each other in winter, and unreachable riverbanks. | Ranked survival (drink > eat > warm > rest) with rank-aware interrupts; thirst 0.28 → 0.22; warmth loss 0.012 → 0.008; unreachable drinking spot falls back to the hall; trip stamina includes thirst. |
| 120 d | **No births (0–3):** housing packed couples with singles so no house had a spare bed. | One family per house; single adults lodge together; planner counts households; grown children move out. |
| 120 d | **Over-building and a fuel crash** (19–21 houses for 31–38 people; 8 cottages each burning winter fuel → 5 cold/hunger deaths on seed 12345). | Lodging (above). |
| 100 d | **Commuting:** a third of citizens' time spent walking to stores to eat and home to rest (river between homes and hall). | Households keep a larder: eat at home or the nearest store. |
| 240 d | **Performance:** 200 ms per simulated day at 82 people; AI 82 % of the time. | Per-tick memo of settlement-wide demand; precomputed nearest-drinking-spot field (2.5× faster). |
| 400 d | **Chronic under-heating** (heating 0.25–0.4) with timber unused; growth continuing while cold. | Burn timber when firewood runs out; newcomers require heating ≥ 0.7; heating in birth conditions. |
| 320 d | **Dehydration in big towns** (homes far from water). | Well need when homes are > 12 tiles from water. |
| all | **Resource duplication:** none — stock + in-transit = start + produced − consumed to within 1e-9 on every seed, every day. | (Invariant test added.) |

Final 320-day soak (8 years) after these changes:

| Seed | Pop. d80 | d160 | d240 | d320 | Births | Arrivals | Deaths (cause) | Left | Stability d320 |
|---|---|---|---|---|---|---|---|---|---|
| construction-a | 28 | 44 | 48 | 43 | 19 | 21 | 9 (8 old age, 1 dehydration) | 0 | 84 |
| riverlands | 34 | 63 | 84 | 102 | 43 | 62 | 15 (14 old age, 1 cold) | 0 | 77 |
| highlands | 33 | 58 | 77 | 74 | 27 | 40 | 5 (old age) | 0 | 85 |
| 12345 | 14 | 21 | 32 | 48 | 19 | 20 | 3 (old age) | 0 | 73 |

Growth levels off where land, food and fuel give out: highlands stops at 6 farms (fertile land used up), construction-a at about 45 people. riverlands is still growing slowly at 102, with food security near 0.4 and heating dipping to 0.75–0.9 in winter. Nobody starved. Stores dip each late winter and refill in summer and autumn.

## Observed behaviour — Phase 5 (30-day soak, 4 seeds, no player input)

| Seed | Pop. day 30 | Arrivals | Deaths | Buildings | Footpath tiles |
|---|---|---|---|---|---|
| construction-a | 20 | 8 | 0 | hall, 5 houses, 3 farms, granary, camp, quarry, 2 wells, workshop | 47 |
| riverlands | 22 | 10 | 0 | hall, 6 houses, 4 farms, granary, camp, quarry, 2 wells, workshop, warehouse under way | 58 |
| highlands | 21 | 9 | 0 | hall, 6 houses, 3 farms, granary, camp, quarry, warehouse, 2 wells, workshop | 55 |
| 12345 | 17 | 5 | 0 | hall, 5 houses, 3 farms, granary, camp, quarry, well, workshop | 40 |

The first projects are always houses, farms and a well. Food settles at 120–230, and tools reach about one per citizen by day 30. Mood stays at 75–80, and the first repairs start around day 27.

## Observed behaviour (Phase 3, 20-day soak, 4 seeds)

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

## Chronicle (`CHRONICLE`) and advisors (`ADVISORS`)

| Constant | Value | Notes |
|---|---|---|
| `CHRONICLE.MAX_ENTRIES` | 600 | oldest dropped |
| `CHRONICLE.POPULATION_MILESTONES` | 20, 25, 50, 75, 100, 150 | |
| `CHRONICLE.FOOD_LOW_DAYS` | 3 | "food running low" below 3 days, cleared above 6; famine below 1, cleared above 3 |
| Cold hearths | heating < 50 % (cleared above 90 %) | |
| Troubled times | stability < 40 (cleared above 55) | |
| `ADVISORS.INTERVAL_TICKS` | 50 | review four times a day |
| `ADVISORS.COOLDOWN_DAYS` | info 8 · warning 3 · critical 1 | before a resolved concern can return |
| `ADVISORS.SNOOZE_DAYS` | 5 | after the player dismisses it |
| `ADVISORS.MAX_SHOWN` | 5 | most severe first |
| `ADVISORS.FORECAST_DAYS` | 5 | food forecasts use the average harvest over this many days |

Rule thresholds:

| Rule | Raised when | Withdrawn when |
|---|---|---|
| Food may not last the winter | projected stores at the end of winter < −2 days' food | > +3 days |
| Food now | < 3 days | > 5 days |
| Firewood | autumn: woodpile + spare timber < 60 % of the winter's burn · winter: homes < 80 % heated | 90 % · 95 % |
| Housing | more households in the hall than empty houses + houses under way (and at least 2) | nobody left in the hall |
| Materials | a planned project has waited half a day and the free timber or stone is short | the materials are in store |
| Health | public health < 75 % | > 85 % |
| Water | coverage < 90 % | 100 % |
| Agricultural priority | food security < 45 % and food holds < 30 % of priorities | food security > 60 % |
| Storage | a good ≥ 95 % of capacity | < 85 % |
| Idle hands | employment < 60 % | > 75 % |
| Stability | < 45 | > 55 |
| Dependants | (children + elders) / adults ≥ 0.8 | < 0.6 |

Observed: on a food-insecure seed (12345), 21 concerns were raised over 80 days, before per-severity cooldowns and averaged forecasts 27. The test asserts fewer than 30 raised over 40 days.

## Exploration (`EXPLORATION`)

```
region value = unexplored share × 1/(1 + distance/40) × 1/(1 + danger/DANGER_HALF)
expeditions  = 0 at weight ≤ 0.02, else clamp(round(2 × weight), 1, min(MAX_EXPEDITIONS, max(1, ⌊pop / 10⌋)))
```

| Constant | Value | Purpose |
|---|---|---|
| `CITIZEN_SIGHT` / `SCOUT_SIGHT` | 4 / 7 | Sight radius (tiles) |
| `HALL_SIGHT` / `BUILDING_SIGHT` | 9 / 5 | Buildings keep their surroundings in view |
| `FOUNDING_SURVEY_RADIUS` | 24 | Known at the start (≈ 2.7 % of the realm) |
| `REGION_SIZE` | 16 | Region grid for planning |
| `EXPEDITION_PLANNER_INTERVAL` | 100 ticks | Half a day |
| `EXPEDITIONS_PER_WEIGHT` / `MAX_EXPEDITIONS` | 2 / 3 | |
| `POP_PER_SCOUT` | 10 | A hamlet spares one scout |
| `MAX_RANGE` | 80 | Furthest frontier from the hall |
| `RATIONS` / `WATERSKIN` | 4 food / 3 draughts | Taken from the stores; the skin refills at any river or lake |
| `RATION_HUNGER` | 45 | A ration is eaten at this hunger |
| `DEPART_MIN_ENERGY` / `DEPART_MAX_HUNGER` / `DEPART_MAX_THIRST` | 60 / 40 / 50 | Only the fit set out |
| `CAMP_ENERGY` / `CAMP_UNTIL` | 30 / 85 | Camp instead of turning back |
| `SURVEY_LEGS` / `MAX_EXPEDITION_DAYS` | 6 / 3 | |
| `RETURN_HUNGER` / `RETURN_THIRST` / `STRESS.SCOUT_RETURN_THRESHOLD` / `RETURN_HEALTH` | 55 (no rations) / 80 (skin empty) / 85 / 70 | Return triggers |
| `FIELD_DRINK_THIRST` | 40 | Drink in the field at this thirst |
| `REGION_COOLDOWN_TICKS` | 1600 | An unreachable region is skipped for 8 days |
| `WINTER_EXPEDITIONS` | false | |
| `DANGER_HALF` | 0.35 | Share of impassable/river tiles that halves a region's appeal |
| `SHARE_RADIUS` | 4 | A returning scout shares news within this distance of the hall |
| `CHRONICLE_CHARTED` | 200 | A return with no findings is chronicled only above this many tiles |

## Discoveries (`DISCOVERY`)

| Kind | `MIN_SIZE` (tiles) | `SEEN_TILES` |
|---|---|---|
| Fertile valley | 12 | 12 |
| Forest | 40 | 25 |
| River | 10 | 3 |
| Lake | 10 | 4 |
| Coastline (32-tile stretches) | 8 | 4 |
| Mineral deposit | 4 | 1 |
| Mountain pass | 1 | 1 |
| Settlement site | 1 | 1 |

A feature is discovered when `min(SEEN_TILES, 30 % of its size)` of its tiles have been seen. Settlement sites: up to `SITE_COUNT` 12, scoring at least `SITE_MIN_SCORE` 62, at least `SITE_SPACING` 30 tiles from each other and the hall.

## Suitability (`SUITABILITY`)

```
score = 100 × (0.25 ground + 0.25 fertile + 0.25 water + 0.15 timber + 0.1 stone)
fertile = min(1, fertile tiles within 8 / 50)   timber = min(1, timber within 10 / 90)
water   = fresh water within 8 (1 if any)       stone  = min(1, stone within 16 / 3)
ground  = the tile's build suitability
```

Counts use explored tiles only (masked integral images); unexplored tiles score 255 (unknown). `REFRESH_MS` 1500 is the UI's repaint interval while the overlay is shown.

**Soak (60 days, default policies):**

| Seed | Explored | Expeditions sent / back | Discoveries | Population | Deaths | Cost |
|---|---|---|---|---|---|---|
| construction-a | 2.7 % → 6.2 % | 5 / 4 | 25 | 16 | 0 | ~160 µs/tick |
| riverlands | 2.7 % → 9.5 % | 9 / 8 | 27 (2 sites) | 23 | 0 | ~155 µs/tick |
| advisor-tests | 2.7 % → 10.2 % | 14 / 11 | 45 (2 sites) | 25 | 0 | ~157 µs/tick |

Tuning history:
- The first scouts turned back within hours from thirst or exhaustion, and explored share barely moved. Fixes: a waterskin, drinking before departure, camping instead of returning when tired, and a fitness gate to depart.
- `EXPEDITIONS_PER_WEIGHT` 1.2 → 2, so the default policy sends scouts at all.
- "Nothing of note" returns flooded the chronicle; now only charting trips of 200+ tiles are recorded.
- Duplicate feature names: unique naming with a wider name pool and qualifiers (Upper, Little, West…); mineral `MIN_SIZE` 4.
- Two scouts out of twelve settlers delayed the workshop by ~5 days; `POP_PER_SCOUT` 10 added.

## Expansion (Phase 9)

`EXPANSION` sets the founding requirements and the dangers of the road; `MIGRATION` sets how readily households move. Soak (200 days, a new settlement approved whenever every requirement was met at a known site):

| Seed | Expeditions (day) | Founded / lost | Settlements at day 200 (people) | Households moved | Cost |
|---|---|---|---|---|---|
| riverlands | none: no stone known within reach of either site | 0 / 0 | Wilton 67 | 0 | ~320 µs/tick |
| highmoor | 80, 175, 180 | 3 / 0 | Oakwick 41, Ashfield 26, Aldton 9, Stanmere 7 | 1 | ~340 µs/tick |
| ashford | 55 | 1 / 0 | Wilmere 63, Marham 48 | 2 | ~450 µs/tick |

Tuning history:
- A colony without stone in reach sat at 7 people for 140 days: stone-needing plans filled both project slots and houses never came. Fixes: the planner skips plans whose materials can't be had, "known within reach" uses the gathering circle, and founding requires `MIN_LOCAL_TIMBER` 20 and `MIN_LOCAL_STONE` 4.
- The task planner pruned gathering tasks across settlements (a bug), starving the new settlement of work; fixed.
- A household moved to a new settlement and straight back six days later; `STAY_DAYS` 40 and `SETTLING_DAYS` 20 added. Migration towards the capital fell from 9 households to 2 on ashford.
- Specialisation read "Timber town" almost everywhere (forest is common); land weights now fertile × 2.5, timber × 0.6, stone × 8, plus yesterday's output shares.

## Trade (`TRADE`)

| Constant | Value |
|---|---|
| `STARTING_GOLD` | 40 per new realm; a colony takes `EXPANSION.COIN_SHARE` 20 % of its parent's coin |
| `BASE_PRICE` | food 1, timber 1, stone 1.5, tools 6, firewood 0.6 |
| `PRICE_ELASTICITY` / `PRICE_MIN` / `PRICE_MAX` | 0.6 / 0.35 / 3 (× base) |
| `SURPLUS_KEEP` | 1.4 × target kept before anything is surplus (less under a high Trade policy) |
| `SHORTAGE_BELOW` / `BUY_UP_TO` / `MAX_STOCK_OF_TARGET` | 0.9 / 1.15 / 2 × target |
| `EXPORT_DEMAND` | 0.6: share of buyers' wants added to work demand |
| `MIN_LOAD` / `CART_CAPACITY` | 5 / 40 units |
| `CART_WOOD` / `CART_LIFE_TRIPS` / `CARTS_PER_MARKET` | 12 timber / 10 trips / 2 |
| `CART_SPEED` | 0.85 × walking speed |
| `CITIZENS_PER_MERCHANT` | 12 people per merchant on the road |
| `DAILY_HAUL_COST` / `MIN_UNIT_MARGIN` / `MARKET_TOLL` | 1.2 gold per day / 0.08 per unit / 5 % |
| `IMPORT_LOCK_DAYS` | 10 days before an import may be re-exported |
| `MAX_ROUTE_TILES` / `SURVEY_DAYS` / `MAX_TRIP_DAYS` | 260 / 4 / 20 |
| `FLOOD_CHANCE_PER_FORD` / `FLOOD_DAYS` | 3 % per spring day per pair of fords / 3–7 days |
| `FORD_LOSS_CHANCE` / `FORD_LOSS_SHARE` | 6 % / 25 % of the load |
| `DEPENDENCY_SHARE` | 25 % of a good's use imported |
| `MARKET_MIN_POP` / `MARKET_UPKEEP` | 8 people / 0.5 gold a day |

## Taxation (`TAX`)

| Constant | Value |
|---|---|
| `MAX_RATE` | 0.4 (Taxation 100); Taxation 50 → 20 % |
| `MONETISED_SHARE` | 0.5 of production's value is taxable coin |
| `TOLERATED_RATE` / `HAPPINESS_PER_RATE` | 12 % / −70 happiness per unit of rate above it |

## Roads (`ROADS`)

The realm's own road works. In player mode (`autoBuild` off) only the bridges run; roads are the player's (`PATHS`).

| Constant | Value |
|---|---|
| `REACH` | 45 tiles from the hall |
| `DIRT_AT` / `IMPROVED_AT` / `PAVED_AT` | 28 / 55 / 95 (traffic + 2.5 × trade units/day), ÷ Infrastructure weight |
| `SEGMENT_TILES` / `CREW` | 12 / 2 workers |
| Work per tile | dirt 30, improved 50, paved 80 |
| Materials per tile | improved: 1 timber, 1 stone, 0.5 gold; paved: 3 stone, 1.5 gold |
| `RESERVE` | 30 timber and 15 stone kept back |
| Bridges | trigger at traffic 18 or trade 4; up to 4 river tiles; per tile 18 timber, 6 stone, 4 gold, 160 work; cost factor 0.25 |

## Observed behaviour — Phase 10

- **Trade, highmoor** (expedition approved at day 80): both towns build markets and a 35–38-tile route opens on day 104 (about 3.4 days by cart, efficiency 0.84–0.94). Oakwick exports stone, timber and tools; the new town sends back timber, food and firewood. By day 280: 14 trips, 309 units, 378 gold, no losses. In one run the new town took 58 % of its stone over the route, and the panel listed that dependency.
- **Roads and bridges, 150 days, one settlement:** highmoor 105 footpath / 38 dirt / 4 improved / 9 paved tiles and 2 bridges; advisor-tests 119/37/22/17 and 1; ashford-vale 63/37/22/17 and 1. Treasuries of 550–720 gold from 12 % tax; stability about 95; 230–340 µs/tick.
- **Tuning history:**
  - The first buying rule ("wanted" only below target, nothing when the buyer had any surplus) stalled trade after 2–3 trips, because neighbouring towns surplus and lack the same goods. It was replaced by the price-spread rule (`buyableUnits`), which multiplied trips about 5×.
  - The capital could not place its market at 40+ people; the planner's search radius now grows from 40 people.
  - The road planner reported "waits for 0 stone" when only gold was short.

## Progress (`config/progress.ts`)

### Ages

| Requirement | II Agricultural | III Commercial | IV Kingdom | V Imperial |
|---|---|---|---|---|
| People in the realm | 22 | 55 | 120 | 250 |
| Days of food in store | 6 | 8 | 10 | 10 |
| Daily output (goods made, value) | — | 70 | 180 | 400 |
| Stability | 55 | 60 | 65 | 70 |
| Knowledge gathered (lifetime) | 100 | 450 | 1,500 | 4,000 |
| Technologies of the current age | 2 | 4 | 4 | 2 |
| Road tiles | 15 footpath+ | 25 dirt+ | 30 improved+ | 40 paved |
| Settlements | — | — | 3 | 5 |

Settlements the realm can govern: 2 / 3 / 3 / 5 / 8 by age, plus technology and charter bonuses. Best road grade: dirt (2) at the start, improved (3) with Improved roads, paved (4) with Advanced engineering.

### Research (`RESEARCH`)

| Constant | Value | Meaning |
|---|---|---|
| Hall study | 2 scholars, 1.5 knowledge per 100-tick shift | Communal hall, from the start |
| Scriptorium study | 2 scholars, 2.5 per shift | Needs Writing; costs 25 timber, 15 stone |
| `LEARNING_BY_DOING` | 0.02 | Knowledge per unit of goods made yesterday |
| `EMA_DAYS` | 5 | Smoothing of the knowledge rate shown |
| `STUDY_DEMAND` / `STUDY_DEMAND_IDLE` | 0.5 / 0.08 | Scholar demand while something can be researched / when nothing can |
| `COST_EXPONENT` | 0.5 | Choice score = field weight ÷ cost^0.5 |
| Research policy | default 50 (Survival 15, Growth 35, Expansion 30, Security 25) | Labour share for study and weight of the learning field |

Technology costs: Age I 30–40, Age II 60–90, Age III 110–150, Age IV 250–350, Age V 550–700 knowledge.

### Technology effects (`Modifiers`, summed)

| Modifier | Where it applies |
|---|---|
| `farmYield`, `forageYield`, `gatherYield` | Farm harvests, wild food, timber, stone and firewood per trip |
| `craftOutput` | Tools per workshop batch |
| `knowledge` | Every knowledge gain |
| `buildSpeed` | Construction and road work |
| `spoilage`, `fuelUse` | Daily food spoilage, firewood per home |
| `skillGain` | Skill practice |
| `homeComfort`, `happiness` | Happiness of the housed; everyone |
| `taxTolerance` | Tax rate tolerated before happiness falls (`TAX.TOLERATED_RATE` + this) |
| `tradeToll`, `merchants` | Market toll × (1 + this); merchants per settlement × (1 + this) |
| `roadCost`, `range`, `settlements` | Road and bridge materials; expedition route limit (tiles); settlements governed |

### Charters

| Age | Charter | Gains | Costs |
|---|---|---|---|
| II | Open fields | farms +15 % | wild food −30 % |
| II | Craft villages | gathering +10 %, skills +30 % faster | farms −5 % |
| III | Free markets | no market toll, merchants +50 % | 4 points less tax tolerated |
| III | Guild charters | tools +30 %, knowledge +15 % | merchants −30 % |
| IV | Crown administration | 6 points more tax tolerated | happiness −2 |
| IV | Chartered towns | happiness +3, building +10 % | 2 points less tax tolerated |
| V | Imperial bureaucracy | 4 more settlements, 5 points more tax tolerated | knowledge −10 % |
| V | Patronage of learning | knowledge +40 %, happiness +2 | 3 points less tax tolerated |

## Observed behaviour — Phase 11

- **Age I survival** (no player input, Settlement Age rules: no granary, workshop, market or coin): greenvale, highmoor and riverlands all reach day 90 with no deaths.
- **Time to Age II** (all requirements met, proclaimed at once): day 53 greenvale, 56 highmoor, 50 riverlands. Population is the last requirement on every seed. With 25 people required it took 53–84 days, so the requirement was lowered to 22.
- **Research pace in Age I:** about 1–6 knowledge a day; all five Age I technologies that exist are known by day 40–55. After that the scholars mostly stand down (`STUDY_DEMAND_IDLE`) and knowledge accrues slowly for the next age's requirement.
- **Age II:** knowledge rises to about 9–15 a day once Writing brings a scriptorium. The workshop opens around day 30 when a game starts in Age III (it opened earlier before scholars shared the labour). Age III needs 55 people, which at day 120 is still some way off (31–34 people).

## Hazards (`config/hazards.ts`)

| Constant | Value | Meaning |
|---|---|---|
| `WARN` | 0.35 | Risk at which the advisors warn and the warning clock starts |
| `CHRONICLE_WARN` | 0.55 | Risk at which the chronicle records the warning |
| `BASE_CHANCE` | 0.10 | Daily chance at full risk, × the hazard's `chance` × difficulty frequency × (0.2 + 0.8 × how far the risk is above WARN) |
| Severity | (0.2 + 0.8 × risk) × difficulty severity × 0.85–1.15 | Clamped 0.15–1 |
| `RESOLVE_FACTOR`, `MIN_DAYS` | 0.7, 2 | Conditions end once the risk falls below 0.7 × WARN, after at least 2 days |
| `COOLDOWN_DAYS` | 12 × recovery | Before the same hazard can strike the same settlement again |
| `RADIUS` | 18 tiles | Woods, quarries and rivers counted around a settlement |
| `ZONE_DAMAGE` | 6 × severity | Daily health lost in a flood or fire zone without evacuation |
| `RECOVERY_REPAIR` | 10 | Condition regained per day under Disaster recovery |
| Idle share | sampled every 25 ticks, smoothing 0.02 | Unemployment risk = (idle − 0.15) × 1.6 |
| Weather | dry 0–0.25, wet 0–0.20, cold 0–0.15 | Rolled each spring; added to drought, wildfire (× 0.6), flood and severe winter risk |

### Difficulty

| | Peaceful | Gentle | Standard | Harsh |
|---|---|---|---|---|
| Frequency | 0 | 0.5 | 1 | 1.7 |
| Severity | — | 0.7 | 1 | 1.3 |
| Warning days | — | 6 | 4 | 2 |
| Recovery (÷ length, × cooldown) | — | 1.4 | 1 | 0.75 |
| Grace at start (days) | — | 40 | 25 | 12 |
| Respite after an event (days) | — | 10 | 5 | 2 |
| Most events at once per settlement | 0 | 2 | 3 | 4 |

### Event effects (at severity s)

| Hazard | Onset | While it lasts |
|---|---|---|
| Drought | — | farms −50 % s, wild food −40 % s, water 30 % s short |
| Flood | buildings near the river −50 s condition; 20 % s of food and 10 % s of timber lost; people by the river −25 s health; fords closed 3–6 days | farms −30 % s, water 15 % s short |
| Wildfire | timber burnt in radius 2–5; buildings nearby −70 s condition; people nearby −35 s health | happiness −4 s |
| Severe winter | — | 7 s °C colder, firewood +60 % s, wild food −60 % s |
| Crop failure | — | farms −60 % s |
| Resource depletion | — | timber and stone −30 % s |
| Disease | 10–30 % of people fall ill | illness ×(1 + 3 s), happiness −3 s |
| Famine | — | happiness −10 s, leaving ×(1 + s), work −10 % s |
| Overcrowding | — | happiness −8 s, illness ×(1 + s), leaving ×(1 + 0.5 s) |
| Poor sanitation | — | water 20 % s short, illness ×(1 + s), happiness −3 s |
| Unemployment / poverty | — | happiness −6 s / −5 s (poverty: illness +20 % s) |
| Civil unrest | one building wrecked (−40 s) | work −35 % s, taxes −50 % s, happiness −4 s (halved under security) |
| Tax resistance | — | taxes −60 % s, happiness −6 s |
| Banditry | 10–25 % of food, tools and gold stolen; a route closed 3–6 days | happiness −4 s |
| Trade disruption | busiest route closed 4–8 days | — |
| Corruption | — | 3 % s of the treasury lost a day, taxes −30 % s |
| Regional dissatisfaction | — | happiness −8 s, taxes −50 % s, leaving ×(1 + 0.5 s) |

### Emergency measures

| Measure | Days | Effects | Daily price |
|---|---|---|---|
| Food rationing | 10 | food eaten −20 %; famine risk −0.15 | happiness −6, work −7 % |
| Disaster recovery | 10 | +10 condition a day, building +30 %, disasters pass 50 % faster | 3 timber, 1 stone, 3 gold; work −5 % |
| Medical response | 10 | illness ×0.5, recovery ×2; disease risk −0.25 | 1 food and 1 firewood per 10 people, 2 gold; work −5 % |
| Emergency construction | 10 | building +50 %; overcrowding and unemployment risk −0.15 | happiness −4, 2 timber, 2 gold |
| Evacuation | 5 | flood and fire injuries ×0.15, no zone damage | work −40 %, happiness −5 |
| Trade assistance (needs a market) | 10 | food and firewood wanted ×1.5 | 4 gold, plus the higher prices |
| Increased security | 10 | banditry −0.35, unrest −0.25, corruption −0.25 risk; unrest and bandit harm halved | work −7 %, happiness −3, 3 gold, 1 food per 10 people |

All measures have a 3-day cooldown after they end. Gold is charged only once Currency is known.

## Observed behaviour — Phase 12

- **Standard, 200 days, no player input** (greenvale, highmoor, riverlands): 5, 7 and 4 events, mostly floods and severe winters plus one spell of unemployment. One death from old age; none from disasters.
- **Harsh, 200 days:** 6, 16 and 7 events. Highmoor shows the intended chain: a dry year brings drought, then wildfire, then crop failure. Deaths: 1 starvation and 1–2 from old age.
- **Recovery vs decline** (seed hazard-a, Harsh, day 30: an outbreak at severity 0.8 plus stores cut to half a day, then 35 days):
  - **Rationing, medical response and Food production at 100:** 15 → 19 people, no deaths, stability 92, every event over.
  - **Food production at 0:** 15 → 12 people (3 deaths from cold), stability 69, with drought, famine and wildfire still under way.
- **Tuning history:**
  - The metrics' employment share sits near 0.98 and never signalled unemployment, so the idle share is now sampled from the workforce.
  - Daily productivity was too noisy for poverty and is now smoothed.
  - Severity was dominated by the seasonal baseline (0.4 + 0.6 × risk), so it became 0.2 + 0.8 × risk.
  - Yearly weather was added because, without it, a well-run settlement saw almost only floods and winters.

## Wildlife and hunting (`WILDLIFE`, `HUNTING`)

All per-species values live in `WILDLIFE.SPECIES`.

| Species | Class | Habitat | Walk / flee (tiles/s) | Herd | Food | Flees within | Base hit | Chase (ticks) | Tiles per herd | Max herds | Roam | Graze (ticks) | Regrow chance |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Deer | game | forest, dense forest, grassland | 0.6 / 2.6 | 2–4 | 9 | 3.5 | 0.45 | 700 | 420 | 14 | 7 | 40–160 | 0.6 |
| Rabbit | game | grassland, fertile soil, forest | 0.8 / 3.4 | 3–6 | 3 | 3 | 0.3 | 300 | 380 | 12 | 4 | 30–110 | 1 |
| Boar | game | dense forest, forest | 0.45 / 2.1 | 1–3 | 10 | 2.5 | 0.5 | 600 | 520 | 10 | 6 | 60–200 | 0.45 |
| Wildfowl | game | perches by water (75%) or on open land | 2.8 / 3.6 (flight) | 3–6 | 4 | 2.5 | 0.35 | 300 | 160 shore tiles | 14 | 7 | 40–160 | 0.8 |
| Wild sheep | livestock | grassland, hills | 0.4 / 1.6 | 4–7 | 8 | 1.5 | — | — | 900 | 6 | 5 | 80–240 | 0.3 |
| Wild goat | livestock | hills | 0.5 / 2.0 | 2–5 | 6 | 2 | — | — | 260 | 10 | 6 | 50–180 | 0.3 |

Livestock is never hunted. Its food value is what a ranch gives when it slaughters one.

**Population**
- At most 300 animals. Herds per species = min(max herds, habitat tiles ÷ tiles per herd).
- A regrowth check every 200 ticks adds up to 2 herds. Each species below its target regrows with its regrow chance per check. New herds appear only on tiles out of sight, at least 11 tiles from every hall and 12 tiles (`HERD_SPACING`) from any herd of the same species.
- Half of new land herds (`NEAR_REALM_SHARE` 0.5) are placed 11–35 tiles (`NEAR_REALM_RADIUS`) from a random hall; the rest anywhere on their habitat.
- Animals wander within their species' roam distance of the herd's home and graze for the species' graze time between moves. The home drifts every 2,400 ticks.

**Movement** (`STEER_ANGLES`, `DETOUR_REACH`, `MAX_DETOURS`)
- A wandering animal whose way is blocked (building, water, cliff) picks a waypoint turned 0.6, 1.2 or 1.9 radians either way, 2, 3.5 or 5 tiles out, preferring one with a clear line on to its target. After 3 detours it gives up and grazes.
- A fleeing animal turns aside by the same angles to a point it can stand on.
- People are bucketed in an 8-tile grid (`GRID_CELL`) for the flee checks.
- Each animal looks around every 4 ticks. A startled animal runs for 30 ticks; a bird flies a leg of up to 18 tiles and perches for 120–420 ticks.
- **Flee distances:** each species' "flees within" distance applies to other people. A hunter not after this animal startles it only within 2 tiles, and its own hunter not at all.

**Hunting**
- **Who:** adults and elders, for game on explored ground within 20 tiles (`SEEK_RADIUS`). Livestock is never game.
- **Over-hunting guard:** a herd's last animal is skipped unless the settlement has under 2 days of food (`CRITICAL_FOOD_DAYS`).
- **Score:** the work score, with:
  - policy = Food weight;
  - Food demand;
  - stamina for a 60-tick job;
  - foraging skill;
  - urgency at its maximum (game does not wait);
  - availability = meat ÷ min(meat, 6).

  The result is × 1.3 × clamp(meat ÷ 6, 0.8, 1.6) × age factor × plenty.
  - Age factor (`AGE_FACTOR`, ages I–V): 1.2, 1.0, 0.8, 0.6, 0.5.
  - Plenty = clamp((herd size − 1) ÷ 3, 0.3, 1) (`PLENTY_HERD`, `PLENTY_FLOOR`); 1 when food is critical.
- **Chase:**
  - The hunter creeps straight at the quarry within 8 tiles in the open, and otherwise follows a path.
  - The path is re-aimed every 10 ticks, once the quarry has moved more than 2 tiles from where the hunter was heading.
  - The hunter gives up after the species' chase time (table above).
- **Throw:**
  - The hunter aims for 12 ticks from within 2.6 tiles.
  - Hit chance = base hit + 0.35 × foraging skill.
  - A hit adds the meat to the hunter's load (up to carrying capacity), and it is deposited like any harvest.
  - A miss startles the animal. The hunter tries up to 3 throws, and gives up on a bird after one.

**Observed with hunting refinements** (60 days, no player input; meat from hunting ÷ all food produced):

| Seed | Start age | Hunting share | Taken |
|---|---|---|---|
| greenvale | I | 10 % (122 of 1,214) | 7 deer, 2 boar, 6 wildfowl, 5 rabbits |
| stonebrook | I | 11 % (122 of 1,114) | 4 deer, 5 boar, 12 rabbits |
| ashford | I | 13 % (158 of 1,236) | 13 deer, 3 boar, 2 wildfowl, 1 rabbit |
| greenvale | III | 6 % (67 of 1,169) | 5 deer, 1 boar, 4 rabbits |
| ashford | III | 7 % (83 of 1,179) | 7 deer, 2 boar |

Every hunted species was still within 20 tiles of the hall in the last ten days. Before this change, hunting gave 1–2 %.

**Observed with six species** (60 days, no player input): greenvale 243 animals (3 birds taken), stonebrook 237 (5 birds), ashford 232 (6 birds, 1 rabbit). Per-species counts held steady from day 1 to day 60: deer 37–43, goats 37–41, boar 14–17, wildfowl 54–70, rabbits 53–55, sheep 27–30. Wildlife costs 0.16 ms per tick at 200 citizens and 0.63 ms at 800 (`npm run perf`).

**Observed before livestock** (60 days, no player input):
- greenvale: 3 taken, all wildfowl (mammals keep to the woods away from the hall);
- stonebrook: 10 taken (6 goats, 4 wildfowl);
- ashford: 12 taken (7 wildfowl, 2 deer, 2 goats, 1 boar).

Each world keeps about 230–245 animals. Hunting is a supplement to foraging and farming, not a replacement.

## Ranches (`RANCH`)

| Constant | Value | Notes |
|---|---|---|
| `CAPACITY_BY_LEVEL` | 6, 9, 12, 14, 16 | head of livestock by ranch level (see Upgrades) |
| `SEEK_RADIUS` | 20 tiles | wild livestock on explored ground a citizen may go and fetch |
| `COLLECT_URGENCY` | 0.6 | share of the maximum urgency bonus (a grazing flock waits; game does not) |
| `COLLECT_FACTOR` | 1.5 | multiplies the collect score |
| `LEAD_DISTANCE` | 0.9 tiles | a led animal keeps this far behind its handler |
| `MAX_TICKS` | 1500 | a collection not finished by then is given up and the animal let go |
| `SLAUGHTER_BELOW_DAYS` | 4 | slaughter when food in store lasts fewer days than this × the Food production weight (clamped 0.5–1.5) |
| `BUTCHER_FACTOR` | 2 | multiplies the butchering job's score |
| `KEEP` | 2 | head kept back as breeding stock, unless food is critical (under 2 days) |
| `PLAN_MIN_LIVESTOCK` | 3 | wild livestock within `PLAN_RADIUS` before the council suggests a ranch |
| `PLAN_RADIUS` | 25 tiles | |
| `PLAN_MIN_POP` | 8 | |

- **Collect:** an adult or elder with Food work in mind, whose settlement has a working ranch with a free place, may fetch the nearest unclaimed wild sheep or goat. The score is the work score with policy = Food weight, Food demand, stamina for the round trip, foraging skill, urgency `COLLECT_URGENCY` and the animal's food as the amount, × `COLLECT_FACTOR`. Taking it claims the animal (`handlerId`) and its place in the pen (`penId`), so penned + coming never exceeds capacity. A handler does not startle its own animal; other collectors startle it only within 2 tiles.
- **Leading:** within `LEAD_DISTANCE` + 0.4 the animal is *led* and follows its handler to the ranch door, stepping where the handler was when its own spot is blocked. At the door it is *penned* and wanders inside the fence.
- **Slaughter:** one operate job (Food) is posted at a ranch while slaughter is wanted. The butcher works 60 ticks, then carries the animal's food (sheep 8, goat 6) to store. Its score has full urgency × `BUTCHER_FACTOR`.
- **Release:** an interrupted, removed or timed-out handler lets the animal go where it stands. A ranch that is pulled down or lost lets its flock go. A freed animal steps onto open ground and joins the nearest herd of its kind within 20 tiles, or starts its own.

**Observed with ranches** (60 days, no player input):

| Seed | Ranch built (day) | Penned at day 60 | Slaughtered | Lowest food (days, from day 10) |
|---|---|---|---|---|
| greenvale | 24 | 4 | — | 3.4 |
| stonebrook | 31 | 6 | 3 sheep, 1 goat | 1.9 |
| ashford | 20 | 6 | 2 sheep | 3.5 |

## Upgrades (`UPGRADES`) and demolition

| Constant | Value | Meaning |
|---|---|---|
| `MAX_LEVEL` | 5 | one level per age |
| `COST_SHARE` | 0.6 | an upgrade costs this share of the building's cost, rounded up per good |
| `STONE_FROM_LEVEL` | 3 | from this level the upgrade also takes stone… |
| `STONE_SHARE` | 0.3 | …this share of the building's wood cost, at least 2 |
| `WORK_SHARE` | 0.5 | labour as a share of the build work |
| `RATE_WHILE_UPGRADING` | 0.5 | output while builders are on site (materials delivered) |
| `HOUSE_BEDS` | 4, 5, 6, 6, 7 | beds by level |
| `STORAGE_PER_LEVEL` | warehouse 0.5, granary 0.5, hall 0.25 | storage added per level above 1, as a share of level-1 storage |
| `RATE_PER_LEVEL` | farm 0.1, lumber camp 0.1, quarry 0.1, workshop 0.15, scriptorium 0.15 | output added per level above 1 (farm yield, gathering bonus, crafting, knowledge) |
| `WATER_PER_LEVEL` | well 4 | people served added per level above 1 |
| `PLACEMENT.DEMOLISH_WORK_SHARE` | 0.25 | labour to pull a building down, as a share of its build work |
| `PLACEMENT.DEMOLISH_REFUND` | 0.5 | share of the cost returned when the demolition finishes (a quarter if derelict), plus anything delivered for a repair |

**Upgrade bills** (wood / stone; levels 2 and 3–5; labour):

| Building | → 2 | → 3, 4, 5 | Labour | Demolition labour |
|---|---|---|---|---|
| Communal hall | 36 / 12 | 36 / 30 | 450 | (cannot be demolished) |
| House | 12 / 3 | 12 / 9 | 120 | 60 |
| Farm | 8 / — | 8 / 4 | 80 | 40 |
| Lumber camp | 9 / — | 9 / 5 | 75 | 38 |
| Quarry | 11 / 3 | 11 / 9 | 90 | 45 |
| Warehouse | 18 / 6 | 18 / 15 | 150 | 75 |
| Well | 3 / 8 | 3 / 10 | 60 | 30 |
| Granary | 15 / 5 | 15 / 13 | 130 | 65 |
| Workshop | 15 / 6 | 15 / 14 | 140 | 70 |
| Market | 18 / 6 | 18 / 15 | 130 | 65 |
| Scriptorium | 15 / 9 | 15 / 17 | 150 | 75 |
| Ranch | 15 / — | 15 / 8 | 100 | 50 |

- **Eligible:** finished and working, level below the current age and below 5, no upgrade or demolition already ordered. Ages never change a building by themselves.
- **Order:** the upgrade waits in the build queue until its whole bill is in store (a pending order does not block repairs). Then any repair under way is folded in (its delivered goods go back to store), the bill is reserved and hauled, and builders work. Output is × `RATE_WHILE_UPGRADING` once the materials are on site.
- **Self-building realm:** one upgrade at a time per settlement, lowest level first, then houses, granaries, warehouses, farms, ranches, wells, workshops, lumber camps, quarries, scriptoriums, hall, market; only with twice the bill in store, and only when the planner placed nothing that round.

## Presentation (renderer only; no effect on the simulation)

| Constant | Value | Where |
|---|---|---|
| Sunrise and sunset (fraction of day) | spring 0.25/0.77, summer 0.21/0.82, autumn 0.27/0.75, winter 0.32/0.70 | `DAYLIGHT` |
| Twilight, darkest night | 0.05 of a day, 0.6 shade | `TWILIGHT`, `NIGHT_DARKNESS` |
| Wet-day chance | spring 0.30, summer 0.15, autumn 0.35, winter 0.45 (snow); 0 in a drought; + almanac wetness; +0.3 in a flood | `WET_DAY_CHANCE` |
| Tile animation | 4 frames, 280 ms each | `TILE_FRAMES`, `TILE_FRAME_MS` |
| Particle cadence | smoke 380 ms, leaves 260 ms, weather 90 ms; at most 420 weather particles | `EnvironmentRenderer` |
| Activity bubbles | from zoom 2.2 | `ICON_ZOOM` |
| Music tempos | 60–92 bpm, 16 bars each | `TRACKS` |
| Soundscape refresh | every 500 ms | `SOUND_MS` |

## Performance (Phase 14)

Simulation cost per tick, measured with `npm run perf` (Node; budget 100 ms at 1×, 10 ms at 10×).

| Citizens | ms/tick | Worst tick |
|---|---|---|
| 12 | 0.21 | 3 ms |
| 100 | 0.68 | 7 ms |
| 200 | 0.93 | 3 ms |
| 400 | 1.56 | 5 ms |
| 800 | 3.23 | 12 ms |

A save is about 270 KB compressed and takes about 55 ms to build; a load takes about 250 ms.

## Change log
- 2026-12-04 — Building upgrades: `UPGRADES` added (cost 0.6 of the building plus stone from level 3, labour 0.5, half output while upgrading; beds 4–7, storage +50 %/+25 %, output +10 %/+15 %, wells +4 a level). `PLACEMENT.DEMOLISH_WORK_SHARE` 0.25: demolition is now citizens' work and refunds on completion. `RANCH.CAPACITY_BY_LEVEL` now in use. A game started in a later age has its hall at that age's level (so its storage is larger). Save format 6.
- 2026-12-04 — Fuel: `FUEL.UNHEATED_BOOST` 3 and `WELLBEING.MIN_HEATING_TO_SHELTER` 0.05 added. Without them a winter with no fuel could stall a realm: everyone sat at cold hearths and nobody gathered firewood (found when the ranch shifted the harsh-difficulty hazard test onto that path).
- 2026-12-04 — Ranches: `RANCH` added (capacity 6, collect urgency 0.6 × 1.5, slaughter below 4 food days keeping 2, butcher × 2, council suggests one at 3 wild livestock within 25 tiles and 8 people). Ranch building 4×4, 25 wood. Save format 5.
- 2026-12-04 — Hunting refinements: `HUNTING.SEEK_RADIUS` 16 → 20, on explored ground rather than in sight; `MAX_CHASE_TICKS` replaced by per-species `chase`; `AGE_FACTOR`, `CRITICAL_FOOD_DAYS`, `PLENTY_HERD`, `PLENTY_FLOOR` and `ADVICE_RADIUS` added. `WILDLIFE.NEAR_REALM_SHARE` 0.5 and `NEAR_REALM_RADIUS` 35 added (game too far from the realm kept hunting at 1–2 % of food).
- 2026-12-04 — Wildlife species: `WILDLIFE.SPECIES` gains `class`, `maxHerds`, `roam`, `graze` and `regrowChance`; rabbits and wild sheep added; goats move to livestock. `MAX_ANIMALS` 220 → 300. `HERD_SPACING` 12, `GRID_CELL` 8, `STEER_ANGLES`, `DETOUR_REACH` and `MAX_DETOURS` 3 added. Save format 4.
- 2026-12-04 — Paths: `PATHS` added (wood 2 and stone 2 per tile, work 20/30/45, stretches of 12, checks every 10 ticks). Levels 2–4 renamed dirt, wooden and stone path. The realm's road upgrades run only with `autoBuild`.
- 2026-12-04 — Player building: `PLACEMENT.RADIUS` 30 and `PLACEMENT.DEMOLISH_REFUND` 0.5 added; the planner advises unless `autoBuild` is on; construction runs in build-queue order; player orders never expire.
- 2026-12-04 — Farms and layout: farms allowed on ordinary grassland (`minFertility` 0.45 → 0.3; poorer soil yields about a fifth less through the fertility term). `PRODUCTION.FARM_GROUP_SIZE`, `FARM_GROUP_BONUS`, `FARM_CROWDING_PENALTY`, `FARM_CROWDING_FLOOR` added. `PLANNING.SITE_WEIGHTS.symmetry` 0.25, `SYMMETRY_RADIUS` and `FARM_GROUP_MAX` added. Rain ambience gain 0.2 → 0.1 (audio only).
- 2026-12-04 — Wildlife and hunting: `WILDLIFE` and `HUNTING` added. Tuning: the hunt score first matched foraging (× 1.1) and lost to every food task that had waited, so it was given full urgency and a meat factor. Flee distances fell from 3–6 to 2.5–3.5 because animals fled before anyone could see them (citizens see 4 tiles). Bird meat went from 2 to 4. Starting herds may appear from 11 tiles of the hall, down from 14.
- 2026-12-03 — Phase 14 (optimisation): `NEEDS.MOOD_UPDATE_TICKS` = 5 (happiness and shelter targets are recomputed every 5 ticks per citizen, moving 5 ticks' drift at once; steps no longer overshoot the target).
- 2026-12-03 — Phase 13 (presentation): presentation constants above (renderer only); no simulation constants changed.
- 2026-12-03 — Phase 12 (hazards): `config/hazards.ts` added (18 hazards, 7 emergency measures, 4 difficulties, `HAZARD`); death cause `disaster`; chronicle category `hazard`.
- 2026-12-03 — Phase 11 (ages and technology): `config/progress.ts` rewritten (5 ages, 35 technologies, 8 charters, `RESEARCH`); Research policy (default 50) and `research` labour category; Scriptorium; communal hall gains a study production. Age II population requirement 25 → 22 after soaks. Granary, workshop, market, coin and taxes, bridges and road grades above dirt are now gated by technology.
- 2026-12-03 — Phase 10 (economy): `TRADE`, `TAX` and `ROADS` added; `FOOTPATHS.COST_FACTOR` gains improved road (0.55) and paved 0.5 → 0.45; `EXPANSION.COIN_SHARE`; `PLANNING.SEARCH_GROWTH_*`. Policies: Commerce → Trade (available), Industry and Taxation added.
- 2026-12-03 — Phase 9 (expansion): `EXPANSION` and `MIGRATION` added.
- 2026-12-03 — Phase 8 (exploration): `EXPLORATION`, `DISCOVERY` and `SUITABILITY` added; Exploration policy (multipliers now over 5 available policies); `AI.EXPLORE_*`, `VISION_RADIUS`, `SCOUT_VISION_RADIUS` and `STARTING_REVEAL_RADIUS` removed.
- 2026-12-03 — Phase 7 (interface): `CHRONICLE` and `ADVISORS` constants added.
- 2026-12-02 — Phase 6 (survival): `POPULATION`, `EMIGRATION`, `CLIMATE`, `WELLBEING`, `FUEL`, `FOOD`, `METRICS` added; firewood good and gather category; `IMMIGRATION` reworked (households, stability and heating gates); `PLANNING.SPARE_BEDS` → `SPARE_HOUSES`, `WELL_REACH` added, `FARM_FEEDS` 6 → 5; `FARM_SEASON` winter 0.4 → 0.25; `AI.STAMINA_THIRST_LIMIT` and `AI.SURVIVAL_RANK` added. Tuning history in the Phase 6 table above.
- 2026-12-02 — Phase 5 (construction): building catalogue, `PLANNING`, `CONSTRUCTION`, `PRODUCTION`, `HOUSING`, `IMMIGRATION` and `FOOTPATHS` added; `PATHFINDING.CACHE_MAX_AGE_TICKS` added; `SETTLERS.STARTING_STOCKPILE` gains tools. Housing & construction and Infrastructure policies became available (multipliers now over 4 policies). Footpath threshold tuned 30 → 14 → 10 (with retention 0.8 → 0.85) after soaks showed only 6–10 path tiles by day 30.
- 2026-12-02 — Phase 4 (policies): labour priority levels (0/0.5/1/1.6) replaced by six normalised 0–100 sliders with eased effective weights; `POLICY` constants added; AI factors renamed `distance → accessibility`, `stamina → needs`.
- 2026-12-02 — Phase 3 (citizens): settlers, needs, work, task, AI and pathfinding constants added. Tuning: walking speed 1.0–1.4 → 1.6–2.2 and starting reveal 14 → 24, because stone trips took ~4 days; stamina factor added after soak runs showed hungry citizens starting long trips; demand floor 0.2 → 0.02 after wood piled up past 1,000 with nothing to use it.
- 2026-12-02 — Phase 2 (world generation): map 128→256; quantile-based elevation bands; hydrology, resources and start-site constants added. Tuned so fertile soil ≈ 3–7 % (river valleys), lakes ≈ 1–6 %, stone moderate; edge rim added after a test found land on the map border.
- 2026-12-02 — initial values (Phase 1).
