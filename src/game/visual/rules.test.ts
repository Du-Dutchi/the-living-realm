import { describe, expect, it } from 'vitest';
import { cropStage, DUSK_TINT, fieldSpot, isIndoors, lightingAt, NIGHT_DARKNESS, NIGHT_TINT, POSE_ANIMATION, POSES, poseFor, poseFrame, tierForAge, tierForBuilding, levelAddition, visualWeather } from './rules';
import { levelFromHistory } from '../../engine/buildings';

describe('daylight', () => {
  it('is bright at noon and dark at midnight, with amber twilight', () => {
    expect(lightingAt(0.5, 1).darkness).toBe(0);
    expect(lightingAt(0, 1).darkness).toBeCloseTo(NIGHT_DARKNESS);
    expect(lightingAt(0, 1).glow).toBe(1);
    expect(lightingAt(0.5, 1).glow).toBe(0);
    const dusk = lightingAt(0.82, 1);
    expect(dusk.darkness).toBeGreaterThan(0);
    expect(dusk.darkness).toBeLessThan(NIGHT_DARKNESS);
    // Dusk is warmer (redder) than full night.
    expect(dusk.tint >> 16).toBeGreaterThan(NIGHT_TINT >> 16);
    expect(lightingAt(0, 1).tint).toBe(NIGHT_TINT);
  });

  it('grades smoothly from dusk to night, with no jump in colour', () => {
    let prev = lightingAt(0.7, 1).tint;
    expect(prev).toBe(DUSK_TINT);
    for (let k = 1; k <= 200; k++) {
      const t = lightingAt(0.7 + k * 0.0015, 1).tint;
      for (const shift of [16, 8, 0]) expect(Math.abs(((t >> shift) & 0xff) - ((prev >> shift) & 0xff))).toBeLessThanOrEqual(6);
      prev = t;
    }
  });

  it('has longer days in summer than in winter', () => {
    const daylitShare = (season: number): number => {
      let lit = 0;
      for (let k = 0; k < 200; k++) if (lightingAt(k / 200, season).darkness === 0) lit++;
      return lit / 200;
    };
    expect(daylitShare(1)).toBeGreaterThan(daylitShare(3) + 0.1);
  });
});

describe('decorative weather', () => {
  it('is reproducible per day and follows the season and the hazards', () => {
    expect(visualWeather(12, 0, 99)).toEqual(visualWeather(12, 0, 99));
    let snow = 0;
    let rain = 0;
    for (let d = 0; d < 400; d++) {
      const w = visualWeather(d, 3, 7);
      if (w.kind === 'snow') snow++;
      if (w.kind === 'rain') rain++;
    }
    expect(snow).toBeGreaterThan(100);
    expect(rain).toBe(0);
    for (let d = 0; d < 100; d++) expect(visualWeather(d, 1, 7, { drought: true }).kind).toBe('clear');
    const wetDays = (flags: { flood?: boolean }): number => {
      let n = 0;
      for (let d = 0; d < 400; d++) if (visualWeather(d, 1, 3, flags).kind === 'rain') n++;
      return n;
    };
    expect(wetDays({ flood: true })).toBeGreaterThan(wetDays({}));
  });
});

describe('citizen poses', () => {
  const c = (activity: string, phase = 'working', carrying = false, sick = false) => ({ activity, phase, carrying, sick });

  it('shows the trade at work and walks or carries on the move', () => {
    expect(poseFor(c('chopping_wood'), false)).toBe('chop');
    expect(poseFor(c('gathering_stone'), false)).toBe('mine');
    expect(poseFor(c('farming'), false)).toBe('farm');
    expect(poseFor(c('gathering_food'), false)).toBe('gather');
    expect(poseFor(c('constructing'), false)).toBe('build');
    expect(poseFor(c('eating', 'eating'), false)).toBe('eat');
    expect(poseFor(c('resting', 'resting'), false)).toBe('rest');
    expect(poseFor(c('resting', 'resting', false, true), false)).toBe('sick');
    expect(poseFor(c('carrying', 'to_storage', true), true)).toBe('carry');
    expect(poseFor(c('chopping_wood', 'to_target'), true)).toBe('walk');
  });

  it('animates every pose with a sensible frame count', () => {
    for (const p of POSES) {
      const a = POSE_ANIMATION[p];
      expect(a.frames).toBeGreaterThanOrEqual(1);
      for (let t = 0; t < 5000; t += 37) expect(poseFrame(p, t, 0.3)).toBeLessThan(a.frames);
    }
    // Different people are out of step.
    expect(poseFrame('walk', 1000, 0)).not.toBe(poseFrame('walk', 1000, 0.5));
  });
});

describe('crops and architecture', () => {
  it('crops grow through the year', () => {
    expect(cropStage(0, 1)).toBe('ploughed');
    expect(cropStage(0, 8)).toBe('sprouts');
    expect(cropStage(1, 3)).toBe('green');
    expect(cropStage(1, 9)).toBe('golden');
    expect(cropStage(2, 8)).toBe('stubble');
    expect(cropStage(3, 6)).toBe('snow');
  });

  it('buildings keep the style of the age they were finished in', () => {
    // Ages began at ticks 0, 1000, 5000, 9000, 20000.
    const ages = [0, 1000, 5000, 9000, 20000];
    expect(tierForBuilding(500, ages, 5)).toBe(0);
    expect(tierForBuilding(6000, ages, 5)).toBe(1);
    expect(tierForBuilding(25000, ages, 5)).toBe(2);
    expect(tierForBuilding(null, ages, 3)).toBe(1);
    // A game begun in the Commercial Age: earlier ages count as reached at the start.
    expect(tierForBuilding(100, [0], 3)).toBe(1);
  });
});

describe('indoors and hunting', () => {
  it('hides people eating, sleeping, storing goods or working a craft at a finished building’s door', () => {
    for (const phase of ['eating', 'resting', 'warming', 'socialising', 'depositing']) expect(isIndoors({ activity: 'idle', phase }, false, true)).toBe(true);
    expect(isIndoors({ activity: 'crafting', phase: 'working' }, false, true)).toBe(true);
    expect(isIndoors({ activity: 'studying', phase: 'working' }, false, true)).toBe(true);
  });

  it('keeps people in view out of doors, on the way, or away from a door', () => {
    expect(isIndoors({ activity: 'farming', phase: 'working' }, false, true)).toBe(false);
    expect(isIndoors({ activity: 'chopping_wood', phase: 'working' }, false, true)).toBe(false);
    expect(isIndoors({ activity: 'eating', phase: 'eating' }, true, true)).toBe(false);
    expect(isIndoors({ activity: 'eating', phase: 'eating' }, false, false)).toBe(false);
  });

  it('a hunter takes aim with a spear and stalks on foot', () => {
    expect(POSES).toContain('hunt');
    expect(poseFor({ activity: 'hunting', phase: 'working', carrying: false, sick: false }, false)).toBe('hunt');
    expect(poseFor({ activity: 'hunting', phase: 'to_target', carrying: false, sick: false }, true)).toBe('walk');
  });
});

describe('farmers on the fields', () => {
  it('works along a row inside the field, clear of the barn corner', () => {
    const farm = { x: 10, y: 20, width: 4, height: 3 };
    for (let t = 0; t < 120_000; t += 1_700) {
      const p = fieldSpot(farm, 7, t);
      expect(p.x).toBeGreaterThanOrEqual(10.8);
      expect(p.x).toBeLessThanOrEqual(13.2);
      expect(p.y).toBeGreaterThanOrEqual(21.1);
      expect(p.y).toBeLessThanOrEqual(21.9);
    }
    // Moves slowly: under a quarter tile a second.
    expect(Math.abs(fieldSpot(farm, 7, 1000).x - fieldSpot(farm, 7, 0).x)).toBeLessThan(0.25);
  });
});

describe('building levels', () => {
  it('an old save building keeps its look: the level from history draws in the same tier, with no addition', () => {
    const ages = [0, 1000, 5000, 12000, 20000];
    for (const done of [null, 0, 500, 1500, 6000, 15000, 25000]) {
      for (const age of [1, 2, 3, 4, 5]) {
        const level = levelFromHistory(done, ages, age);
        if (done !== null) expect(tierForAge(level)).toBe(tierForBuilding(done, ages, age));
        expect(levelAddition('house', level)).toBe(false);
        expect(levelAddition('ranch', level)).toBe(false);
      }
    }
  });

  it('houses and ranches gain their addition at levels 2 and 4 only', () => {
    expect([1, 2, 3, 4, 5].map((l) => levelAddition('house', l))).toEqual([false, true, false, true, false]);
    expect(levelAddition('ranch', 2)).toBe(true);
    expect(levelAddition('farm', 2)).toBe(false);
  });
});
