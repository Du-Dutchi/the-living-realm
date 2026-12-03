import { describe, expect, it } from 'vitest';
import { ambienceLevels, type SceneSummary } from './ambience';
import { chordTones, compileTrack, midiToFrequency, noteToMidi, parseChord, parseMelody, STEPS_PER_BAR } from './music';
import { TRACKS, trackFor } from './tracks';

describe('music notation', () => {
  it('reads notes and chords', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('F#4')).toBe(66);
    expect(noteToMidi('Bb3')).toBe(58);
    expect(midiToFrequency(69)).toBeCloseTo(440);
    expect(parseChord('F#m')).toEqual({ root: 6, minor: true });
    expect(chordTones('Dm')).toEqual([62, 65, 69]);
    expect(chordTones('G')).toEqual([55, 59, 62]);
  });

  it('holds notes with "-" and rests with "."', () => {
    const { events, steps } = parseMelody('C5 - - . E5 - . .');
    expect(steps).toBe(8);
    expect(events).toEqual([
      { step: 0, midi: 72, length: 3 },
      { step: 4, midi: 76, length: 2 },
    ]);
    expect(() => parseMelody('C5 - -')).toThrow();
  });
});

describe('the soundtrack', () => {
  const scaleOf = (chords: readonly string[]): Set<number> => {
    const pcs = new Set<number>();
    for (const c of chords) for (const t of chordTones(c)) pcs.add(t % 12);
    return pcs;
  };

  it('has four pieces that compile, loop on the bar and stay gentle', () => {
    expect(TRACKS).toHaveLength(4);
    for (const t of TRACKS) {
      const c = compileTrack(t);
      expect(c.steps).toBe(16 * STEPS_PER_BAR);
      // Every part ends within the loop, so it repeats seamlessly.
      for (const part of [c.lead, c.bass, c.arp, c.pad]) for (const n of part) expect(n.step + n.length).toBeLessThanOrEqual(c.steps);
      // Calm tempos; melodies sit in a singable range.
      expect(t.bpm).toBeGreaterThanOrEqual(56);
      expect(t.bpm).toBeLessThanOrEqual(100);
      for (const n of c.lead) {
        expect(n.midi).toBeGreaterThanOrEqual(noteToMidi('E4'));
        expect(n.midi).toBeLessThanOrEqual(noteToMidi('D6'));
      }
      // Melody notes belong to the harmony the chords outline (no stray accidentals).
      const pcs = scaleOf(t.chords);
      for (const n of c.lead) expect(pcs.has(n.midi % 12), `${t.id}: ${n.midi}`).toBe(true);
      // Phrases breathe: far fewer notes than steps (holds and rests).
      expect(c.lead.length).toBeLessThan(c.steps * 0.6);
    }
  });

  it('chooses the night piece after dark and the winter piece in winter', () => {
    expect(trackFor(0, 1).mood).toBe('night');
    expect(trackFor(3, 0).mood).toBe('winter');
    expect(trackFor(1, 0).mood).toBe('harvest');
    expect(trackFor(0, 0).mood).toBe('day');
  });
});

describe('ambience', () => {
  const base: SceneSummary = {
    tiles: 400,
    river: 0,
    water: 0,
    forest: 100,
    walkers: 0,
    construction: 0,
    markets: 0,
    zoom: 2,
    daylight: 1,
    season: 0,
    weather: { kind: 'clear', intensity: 0 },
  };

  it('follows what is in view', () => {
    expect(ambienceLevels(base).river).toBe(0);
    expect(ambienceLevels({ ...base, river: 40 }).river).toBeGreaterThan(0.5);
    expect(ambienceLevels({ ...base, construction: 3 }).construction).toBeGreaterThan(0.5);
    expect(ambienceLevels({ ...base, markets: 1 }).market).toBeGreaterThan(0.5);
    expect(ambienceLevels({ ...base, walkers: 10, zoom: 3 }).footsteps).toBeGreaterThan(0.5);
  });

  it('birds sing by day in spring, fall quiet at night, in winter and in the rain', () => {
    const spring = ambienceLevels(base).birds;
    expect(spring).toBeGreaterThan(0.3);
    expect(ambienceLevels({ ...base, daylight: 0 }).birds).toBe(0);
    expect(ambienceLevels({ ...base, season: 3 }).birds).toBeLessThan(spring / 4);
    expect(ambienceLevels({ ...base, weather: { kind: 'rain', intensity: 1 } }).birds).toBeLessThan(spring / 2);
    expect(ambienceLevels({ ...base, weather: { kind: 'rain', intensity: 0.8 } }).rain).toBeCloseTo(0.8);
  });

  it('is nearly silent with nothing in sight', () => {
    const s = ambienceLevels({ ...base, tiles: 0 });
    expect(s.birds + s.river + s.construction + s.market + s.footsteps).toBe(0);
  });
});
