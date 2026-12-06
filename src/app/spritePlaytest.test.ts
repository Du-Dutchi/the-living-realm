import { expect, it } from 'vitest';
import { createSave, loadSave } from '../engine/persistence';
import { ALL_BUILDING_TYPES } from '../engine/buildings';
import { pilotAnimationPhase, pilotHouseFamily } from '../game/art/sprites/pilotAtlas';
import { createSpritePlaytest } from './spritePlaytest';

it('keeps four visual families across the five gameplay ages', () => {
  expect([1, 2, 3, 4, 5].map(pilotHouseFamily)).toEqual(['early', 'feudal', 'castle', 'castle', 'imperial']);
  expect(pilotAnimationPhase('walk', 100, .18, 0)).toBe(pilotAnimationPhase('walk', 600, .18, 0));
  expect(pilotAnimationPhase('chop', 430, 0, 0)).toBe(.5);
});

it('starts a paused, saveable realm with the full catalog and a working construction site', () => {
  const sim = createSpritePlaytest();
  expect(sim.clock.paused).toBe(true);
  expect(new Set(sim.state.buildings.map(b => b.type))).toEqual(new Set(ALL_BUILDING_TYPES));
  const houses = sim.state.buildings.filter(b => b.type === 'house');
  expect(houses.filter(b => b.stage === 'operating').map(b => b.level)).toEqual([1, 2, 3, 5]);
  expect(houses.find(b => b.stage === 'constructing')?.rotation).toBe(1);
  expect(sim.state.citizens.some(c => c.sex === 'male' && c.occupation === 'woodcutter')).toBe(true);
  const restored = loadSave(createSave(sim, '0.14.0', '2026-12-06T00:00:00Z'));
  expect(restored.state.buildings.filter(b => b.type === 'house').map(b => b.level)).toEqual(houses.map(b => b.level));
});
