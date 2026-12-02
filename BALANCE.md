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

## World generation

| Constant | Value | Notes |
|---|---|---|
| `WIDTH` × `HEIGHT` | 128 × 128 | Tiles. 16 px per tile when rendered. |
| `ELEVATION_SCALE` | 26 | Noise sample scale; higher = broader landforms. |
| `MOISTURE_SCALE` | 18 | Drives forest vs grassland. |
| `EDGE_FALLOFF` | 0.6 | Pushes map edges below sea level. |
| `ELEVATION_BIAS` | 0.15 | Raises the interior. |

Terrain thresholds (elevation): deep water < 0.28 < shallows < 0.34 < sand < 0.37 < land; hills > 0.72; mountains > 0.82. Land with moisture > 0.55 becomes forest.

| Terrain | Walkable | Move cost | Buildable |
|---|---|---|---|
| Deep water | no | — | no |
| Shallows | no | — | no |
| Sand | yes | 1.3 | yes |
| Grassland | yes | 1.0 | yes |
| Forest | yes | 1.6 | no (clear first, later) |
| Hills | yes | 2.0 | yes |
| Mountain | no | — | no |

## Placeholder citizens (temporary)

| Constant | Value |
|---|---|
| `COUNT` | 8 |
| `SPEED_TILES_PER_SECOND` | 1.2 |
| `WANDER_RADIUS` | 7 tiles |
| `IDLE_TICKS_MIN/MAX` | 10 / 40 |

## Change log
- 2026-12-02 — initial values (Phase 1).
