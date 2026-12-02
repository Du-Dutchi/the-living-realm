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

## Placeholder citizens (temporary)

| Constant | Value |
|---|---|
| `COUNT` | 8 |
| `SPEED_TILES_PER_SECOND` | 1.2 |
| `WANDER_RADIUS` | 7 tiles |
| `IDLE_TICKS_MIN/MAX` | 10 / 40 |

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
- 2026-12-02 — Phase 2 (world generation): map 128→256; quantile-based elevation bands; hydrology, resources and start-site constants added. Tuned so fertile soil ≈ 3–7 % (river valleys), lakes ≈ 1–6 %, stone moderate; edge rim added after a test found land on the map border.
- 2026-12-02 — initial values (Phase 1).
