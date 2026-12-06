/**
 * Art and sound gallery (gallery.html): every procedural asset on one page,
 * for review and as a reference sheet for replacement art. Not part of the
 * game; it reads only the painters and the audio engine.
 */
import { ALL_BUILDING_TYPES, BUILDING_DEFS, Terrain } from '../engine';
import { audio } from '../audio/AudioEngine';
import { SILENCE, type AmbienceLevels } from '../audio/ambience';
import { TRACKS } from '../audio/tracks';
import {
  paintRedBugAtlas, paintRedOneAtlas, paintRootAtlas, paintScarAtlas, REMAINS_FRAME, ROOT_CELL, ROOT_VARIANTS, SCAR_CELL, SCAR_FRAMES,
} from '../game/art/iso/corruption';
import { RED_CELL, RED_FACINGS, RED_FIRST_STRIKE_FRAME, RED_ONE_ART, RED_ONE_VARIANTS, RED_STRIKE_FRAMES, RED_WALK_FRAMES, redOneFrame } from '../game/art/iso/redOne';
import { RED_BUG_CELL } from '../game/art/iso/redBug';
import { FIG_H, FIG_W, figureFrameName, isoPoseFrames, paintFigureSheet } from '../game/art/iso/figures';
import { outfitSheet, type CitizenOutfit } from '../game/art/iso/clothing';
import { TILE_SIZE } from '../game/palette';
import { CITIZEN_H, CITIZEN_W, FRAME_ORDER, createCitizenSheets } from '../game/tiles/citizens';
import {
  createBuildingCanvas,
  createCampfireSheet,
  createGlowCanvas,
  createParticleSheet,
  createSkeletonCanvas,
  createWindmillSheet,
} from '../game/tiles/buildings';
import { TILE_FRAMES, TILE_MARGIN, TILE_SPACING, createTilesetCanvas, terrainTileIndex } from '../game/tiles/tileset';
import { CROP_STAGES, POSES, POSE_ANIMATION, SKINS, TUNICS, lightingAt, type ArchitectureTier } from '../game/visual/rules';

const SCALE = 3;
const root = document.getElementById('gallery') as HTMLElement;
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

function section(title: string, note?: string): HTMLElement {
  const h = document.createElement('h2');
  h.textContent = title;
  root.append(h);
  if (note) {
    const p = document.createElement('p');
    p.textContent = note;
    root.append(p);
  }
  const row = document.createElement('div');
  row.className = 'row';
  root.append(row);
  return row;
}

function figure(row: HTMLElement, w: number, h: number, caption: string, scale = SCALE): CanvasRenderingContext2D {
  const fig = document.createElement('figure');
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.imageSmoothingEnabled = false;
  ctx.scale(scale, scale);
  const cap = document.createElement('figcaption');
  cap.textContent = caption;
  fig.append(c, cap);
  row.append(fig);
  return ctx;
}

const animations: Array<(t: number) => void> = [];

{
  const row = section('Red Ones and corruption');
  row.id = 'corruption';
  const creatures = RED_ONE_VARIANTS.map((variant) => {
    const context = figure(row, RED_CELL.width, RED_CELL.height, `Red One · ${RED_ONE_ART[variant].name}`, 2);
    context.imageSmoothingEnabled = true;
    return { context, atlas: paintRedOneAtlas(variant), cell: RED_CELL };
  });
  const bug = figure(row, RED_BUG_CELL.width, RED_BUG_CELL.height, 'Red Bug · vine guard', 2);
  bug.imageSmoothingEnabled = true;
  creatures.push({ context: bug, atlas: paintRedBugAtlas(), cell: RED_BUG_CELL });
  const scar = paintScarAtlas();
  const roots = paintRootAtlas();
  const rift = figure(row, SCAR_CELL.width, SCAR_CELL.height, 'Scar · ruptured ground', 2);
  animations.push((t) => {
    const beat = Math.floor(t / 140) % 20;
    const pose = beat < 12 ? beat % RED_WALK_FRAMES
      : beat < 12 + RED_STRIKE_FRAMES ? RED_FIRST_STRIKE_FRAME + beat - 12 : redOneFrame(0, false, t / 100, Infinity, true);
    const facing = Math.floor(t / 2800) % RED_FACINGS;
    for (const { context, atlas, cell: { width, height } } of creatures) {
      context.clearRect(0, 0, width, height);
      context.drawImage(atlas, facing * width, pose * height, width, height, 0, 0, width, height);
    }
    rift.clearRect(0, 0, SCAR_CELL.width, SCAR_CELL.height);
    rift.drawImage(scar, (Math.floor(t / 150) % SCAR_FRAMES) * SCAR_CELL.width, 0, SCAR_CELL.width, SCAR_CELL.height, 0, 0, SCAR_CELL.width, SCAR_CELL.height);
  });
  for (const [frame, caption] of [[1, 'Light growth'], [ROOT_VARIANTS + 2, 'Medium growth'], [ROOT_VARIANTS * 2 + 2, 'Thick growth'], [REMAINS_FRAME, 'Remains']] as const) {
    const ctx = figure(row, ROOT_CELL.width, ROOT_CELL.height, caption, 2);
    ctx.drawImage(roots, frame * ROOT_CELL.width, 0, ROOT_CELL.width, ROOT_CELL.height, 0, 0, ROOT_CELL.width, ROOT_CELL.height);
  }
}

{
  const row = section('Isometric citizens');
  row.id = 'combat';
  const examples = [
    ['walk', 'Belted work tunic', 'tunic', 'hair-short'],
    ['carry', 'Long gown', 'gown', 'hair-long'],
    ['farm', 'Linen apron', 'apron', 'hair-short'],
    ['thrust', 'Militia spear thrust', 'militia', 'hair-short'],
    ['shoot', 'Militia bow draw', 'militia', 'hair-long'],
    ['crossbow', 'Crossbow aim and recoil', 'militia', 'hair-short'],
  ] as const satisfies ReadonlyArray<readonly [typeof POSES[number], string, CitizenOutfit, string]>;
  const ids = ({ outfit, hair, carry }: { outfit: CitizenOutfit; hair: string; carry: boolean }): string[] =>
    ['gear', 'skin', outfitSheet(outfit), ...(outfit === 'apron' ? ['trim-apron'] : []), ...(carry ? ['cargo-food'] : []), hair];
  const sheets = new Map([...new Set(examples.flatMap(([pose, , outfit, hair]) => ids({ outfit, hair, carry: pose === 'carry' })))].map((id) => [id, paintFigureSheet(id)]));
  for (const [pose, label, outfit, hair] of examples) {
    const ctx = figure(row, FIG_W, FIG_H, label, 3);
    ctx.imageSmoothingEnabled = true;
    const layers = ids({ outfit, hair, carry: pose === 'carry' }).map((id) => sheets.get(id)!);
    animations.push((time) => {
      const frames = isoPoseFrames(pose);
      const frame = Math.floor(time / (pose === 'farm' ? 260 : 130)) % frames;
      ctx.clearRect(0, 0, FIG_W, FIG_H);
      for (const sheet of layers) {
        const point = sheet.frames.get(figureFrameName(outfit === 'apron' ? 1 : 2, pose, frame));
        if (!point) continue;
        const [x, y] = point;
        ctx.drawImage(sheet.canvas, x, y, sheet.frameW, sheet.frameH, 0, 0, FIG_W, FIG_H);
      }
    });
  }
}

// ── Terrain through the seasons ──────────────────────────────────────────
{
  const row = section('Terrain through the seasons', 'Each tile has four variants and four animation frames (water flows, trees sway). The palette changes with the season; trees turn in autumn and carry snow in winter.');
  const terrains = [Terrain.Grassland, Terrain.FertileSoil, Terrain.Forest, Terrain.DenseForest, Terrain.Hills, Terrain.Mountain, Terrain.Sand, Terrain.River, Terrain.Lake, Terrain.ShallowWater, Terrain.DeepWater];
  const stride = TILE_SIZE + TILE_SPACING;
  const cols = 16;
  for (let season = 0; season < 4; season++) {
    const frames = Array.from({ length: TILE_FRAMES }, (_, f) => createTilesetCanvas(season, f));
    const ctx = figure(row, terrains.length * 2 * TILE_SIZE, 2 * TILE_SIZE, SEASONS[season] as string, 2);
    animations.push((t) => {
      const frame = frames[Math.floor(t / 280) % TILE_FRAMES] as HTMLCanvasElement;
      terrains.forEach((terrain, k) => {
        for (let v = 0; v < 4; v++) {
          const idx = terrainTileIndex(terrain, v);
          const sx = TILE_MARGIN + (idx % cols) * stride;
          const sy = TILE_MARGIN + Math.floor(idx / cols) * stride;
          ctx.drawImage(frame, sx, sy, TILE_SIZE, TILE_SIZE, k * 2 * TILE_SIZE + (v % 2) * TILE_SIZE, Math.floor(v / 2) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      });
    });
  }
}

// ── Citizens ─────────────────────────────────────────────────────────────
{
  const row = section('Citizens', `Every pose and frame (12 × 16 px), here in three of the ${TUNICS.length * SKINS.length} tunic and skin combinations, with hair drawn as a separate layer. Tunics follow the trade: settler, farmer, woodcutter, stone gatherer, builder, scholar, merchant.`);
  const sheets = createCitizenSheets();
  const samples: Array<[number, number, number, boolean, string]> = [
    [1, 0, 1, true, 'Farmer'],
    [2, 2, 0, false, 'Woodcutter'],
    [5, 1, 3, true, 'Scholar'],
  ];
  for (const [tunic, skin, hair, long, label] of samples) {
    const ctx = figure(row, FRAME_ORDER.length * CITIZEN_W, CITIZEN_H, `${label}: ${FRAME_ORDER.length} frames`);
    const by = sheets.bodyRow(tunic, skin) * CITIZEN_H;
    const hy = sheets.hairRow(hair, long) * CITIZEN_H;
    ctx.drawImage(sheets.bodies, 0, by, sheets.bodies.width, CITIZEN_H, 0, 0, sheets.bodies.width, CITIZEN_H);
    ctx.drawImage(sheets.hair, 0, hy, sheets.hair.width, CITIZEN_H, 0, 0, sheets.hair.width, CITIZEN_H);
  }
  const animRow = section('Citizen animations', 'Each pose playing at its game speed.');
  for (const pose of POSES) {
    const ctx = figure(animRow, CITIZEN_W, CITIZEN_H, pose, 4);
    const start = FRAME_ORDER.findIndex(([p]) => p === pose);
    const a = POSE_ANIMATION[pose];
    const by = sheets.bodyRow(4, 1) * CITIZEN_H;
    const hy = sheets.hairRow(0, false) * CITIZEN_H;
    animations.push((t) => {
      const col = start + (Math.floor(t / a.ms) % a.frames);
      ctx.clearRect(0, 0, CITIZEN_W, CITIZEN_H);
      ctx.drawImage(sheets.bodies, col * CITIZEN_W, by, CITIZEN_W, CITIZEN_H, 0, 0, CITIZEN_W, CITIZEN_H);
      ctx.drawImage(sheets.hair, col * CITIZEN_W, hy, CITIZEN_W, CITIZEN_H, 0, 0, CITIZEN_W, CITIZEN_H);
    });
  }
}

// ── Buildings ────────────────────────────────────────────────────────────
{
  const tiers: ReadonlyArray<[ArchitectureTier, string]> = [
    [0, 'Ages I–II: thatch and wattle'],
    [1, 'Ages III–IV: clay tiles and plaster'],
    [2, 'Age V: slate and stone'],
  ];
  for (const [tier, label] of tiers) {
    const row = section(`Buildings — ${label}`);
    for (const type of ALL_BUILDING_TYPES) {
      const def = BUILDING_DEFS[type];
      const ctx = figure(row, def.width * TILE_SIZE, def.height * TILE_SIZE, def.name, 2);
      ctx.drawImage(createBuildingCanvas(type, tier), 0, 0);
    }
  }
  const stages = section('Construction', 'Site staked out, then the timber frame, then the finished building rising over it as work is done (here at 0 %, 50 % and done).');
  for (const type of ['house', 'communal_hall', 'workshop'] as const) {
    const def = BUILDING_DEFS[type];
    const w = def.width * TILE_SIZE;
    const h = def.height * TILE_SIZE;
    for (const labour of [0, 0.5, 1]) {
      const ctx = figure(stages, w, h, `${def.name} ${Math.round(labour * 100)} %`, 2);
      ctx.drawImage(createSkeletonCanvas(type), 0, 0);
      const shown = Math.round(h * Math.max(0, (labour - 0.15) / 0.85));
      if (shown > 0) ctx.drawImage(createBuildingCanvas(type, 0), 0, h - shown, w, shown, 0, h - shown, w, shown);
    }
  }
  const crops = section('Farms through the year', 'Ploughed, sprouts, green, golden, stubble with stooks, bare, snow.');
  const farm = BUILDING_DEFS.farm;
  for (const stage of CROP_STAGES) {
    const ctx = figure(crops, farm.width * TILE_SIZE, farm.height * TILE_SIZE, stage, 2);
    ctx.drawImage(createBuildingCanvas('farm', 0, stage), 0, 0);
  }
}

// ── Effects ──────────────────────────────────────────────────────────────
{
  const row = section('Effects', 'Campfire (before every hall), a post mill (ready for the Mills technology, which is planned and not yet in the game), window and fire glow, and the particles for smoke, autumn leaves, rain, snow and spring petals.');
  const fire = createCampfireSheet();
  const fctx = figure(row, 12, 12, 'campfire', 4);
  animations.push((t) => {
    fctx.clearRect(0, 0, 12, 12);
    fctx.drawImage(fire, (Math.floor(t / 130) % 3) * 12, 0, 12, 12, 0, 0, 12, 12);
  });
  const mill = createWindmillSheet();
  const mctx = figure(row, 24, 30, 'post mill (planned)', 4);
  animations.push((t) => {
    mctx.clearRect(0, 0, 24, 30);
    mctx.drawImage(mill, 0, 0, 24, 24, 0, 6, 24, 24);
    mctx.drawImage(mill, 24 * (1 + (Math.floor(t / 160) % 4)), 0, 24, 24, 0, -4, 24, 24);
  });
  figure(row, 32, 32, 'glow', 2).drawImage(createGlowCanvas(), 0, 0);
  figure(row, 20, 4, 'particles', 6).drawImage(createParticleSheet(), 0, 0);
}

// ── Light ────────────────────────────────────────────────────────────────
{
  const row = section('Day and night', 'The night shade over a day (midnight at both ends), by season. Summer days are longest; dawn and dusk glow amber.');
  for (let season = 0; season < 4; season++) {
    const ctx = figure(row, 200, 14, SEASONS[season] as string, 1.5);
    for (let x = 0; x < 200; x++) {
      const l = lightingAt(x / 200, season);
      ctx.fillStyle = '#7aa850';
      ctx.fillRect(x, 0, 1, 14);
      ctx.fillStyle = `#${l.tint.toString(16).padStart(6, '0')}`;
      ctx.globalAlpha = l.darkness;
      ctx.fillRect(x, 0, 1, 14);
      ctx.globalAlpha = 1;
    }
  }
}

// ── Sound ────────────────────────────────────────────────────────────────
{
  const row = section('Music', 'Four original pieces, synthesised live: a soft pulse lead, triangle bass and arpeggios, a quiet pad and a touch of echo. Each loops seamlessly; the game picks one by hour and season.');
  for (const t of TRACKS) {
    const b = document.createElement('button');
    b.textContent = `▶ ${t.title} (${t.mood}, ${t.bpm} bpm)`;
    b.onclick = () => {
      audio.playTrack(t.id);
      audio.setVolumes(0.7, 0.7, false);
    };
    row.append(b);
  }
  const stop = document.createElement('button');
  stop.textContent = '■ Stop';
  stop.onclick = () => audio.stop();
  row.append(stop);

  const amb = section('Ambience', 'Each bed as the game mixes it from what is in view. Drag to hear it alone.');
  const levels: { -readonly [K in keyof AmbienceLevels]: number } = { ...SILENCE };
  for (const key of Object.keys(SILENCE) as Array<keyof AmbienceLevels>) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.value = '0';
    input.oninput = () => {
      audio.start();
      audio.setVolumes(0, 0.8, false);
      levels[key] = Number(input.value) / 100;
      audio.setAmbience({ ...levels });
    };
    label.append(key, input);
    amb.append(label);
  }
}

if (import.meta.env.DEV) (window as unknown as { __audio?: typeof audio }).__audio = audio;

const loop = (t: number): void => {
  for (const a of animations) a(t);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
