/**
 * Music as data: a tiny tracker format and its compiler (pure, testable).
 * A track is sixteen bars of eighth-note steps: a melody line, one chord
 * per bar (from which the bass, arpeggio and pad are derived) and an
 * optional, very soft percussion pattern. Compiled tracks are lists of note
 * events by step; the synthesiser (AudioEngine) schedules them and loops
 * seamlessly because every part is exactly the track's length.
 */

export const STEPS_PER_BAR = 8;

export type ArpStyle = 'eighths' | 'quarters' | 'none';

export interface TrackDef {
  readonly id: string;
  readonly title: string;
  readonly bpm: number;
  /** One chord name per bar, e.g. 'Dm', 'C', 'F#m', 'Bb'. */
  readonly chords: readonly string[];
  /**
   * Melody, bars separated by '|', eight tokens per bar: a note ('D5',
   * 'F#4', 'Bb4'), '-' to hold the previous note, '.' for silence.
   */
  readonly melody: string;
  readonly arp: ArpStyle;
  /** Soft kick on the first beat and a shaker on off-beats. */
  readonly percussion: boolean;
  /** When it suits: the player hears the track that fits the hour and season. */
  readonly mood: 'day' | 'night' | 'winter' | 'harvest';
}

export interface NoteEvent {
  readonly step: number;
  readonly midi: number;
  /** Length in steps. */
  readonly length: number;
}

export interface CompiledTrack {
  readonly def: TrackDef;
  readonly steps: number;
  readonly secondsPerStep: number;
  readonly lead: readonly NoteEvent[];
  readonly bass: readonly NoteEvent[];
  readonly arp: readonly NoteEvent[];
  readonly pad: readonly NoteEvent[];
  readonly kick: readonly number[];
  readonly shaker: readonly number[];
}

const NOTE_OFFSETS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'C4' = 60, 'A4' = 69, 'F#4' = 66, 'Bb3' = 58. */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Bad note: ${name}`);
  const [, letter, accidental, octave] = m;
  const base = NOTE_OFFSETS[letter as string] ?? 0;
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return 12 * (Number(octave) + 1) + base + shift;
}

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Root (pitch class 0–11) and whether a chord name is minor. */
export function parseChord(name: string): { root: number; minor: boolean } {
  const m = /^([A-G])([#b]?)(m?)$/.exec(name);
  if (!m) throw new Error(`Bad chord: ${name}`);
  const [, letter, accidental, minor] = m;
  const root = ((NOTE_OFFSETS[letter as string] ?? 0) + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0) + 12) % 12;
  return { root, minor: minor === 'm' };
}

/** A close triad voiced between G3 and F#5 (warm, never shrill). */
export function chordTones(name: string): [number, number, number] {
  const { root, minor } = parseChord(name);
  let r = 60 + root;
  if (r > 66) r -= 12;
  return [r, r + (minor ? 3 : 4), r + 7];
}

/** Bass root, an octave or two below the triad. */
export function bassRoot(name: string): number {
  const { root } = parseChord(name);
  return 36 + root + (root < 4 ? 12 : 0);
}

/** Parses a melody into note events (holds extend the previous note). */
export function parseMelody(melody: string): { events: NoteEvent[]; steps: number } {
  const bars = melody.split('|').map((b) => b.trim().split(/\s+/).filter((t) => t.length > 0));
  const events: Array<{ step: number; midi: number; length: number }> = [];
  let step = 0;
  for (const bar of bars) {
    if (bar.length !== STEPS_PER_BAR) throw new Error(`A bar needs ${STEPS_PER_BAR} steps: "${bar.join(' ')}"`);
    for (const token of bar) {
      const last = events[events.length - 1];
      if (token === '-') {
        if (last && last.step + last.length === step) last.length++;
      } else if (token !== '.') {
        events.push({ step, midi: noteToMidi(token), length: 1 });
      }
      step++;
    }
  }
  return { events, steps: step };
}

/** Compiles a track into note events for every part. */
export function compileTrack(def: TrackDef): CompiledTrack {
  const { events: lead, steps } = parseMelody(def.melody);
  if (steps !== def.chords.length * STEPS_PER_BAR) throw new Error(`${def.id}: melody has ${steps / STEPS_PER_BAR} bars but there are ${def.chords.length} chords`);
  const bass: NoteEvent[] = [];
  const arp: NoteEvent[] = [];
  const pad: NoteEvent[] = [];
  const kick: number[] = [];
  const shaker: number[] = [];
  def.chords.forEach((chord, bar) => {
    const start = bar * STEPS_PER_BAR;
    const tones = chordTones(chord);
    const root = bassRoot(chord);
    bass.push({ step: start, midi: root, length: 3 }, { step: start + 4, midi: root + (bar % 2 === 0 ? 7 : 0), length: 3 });
    pad.push({ step: start, midi: tones[0], length: STEPS_PER_BAR }, { step: start, midi: tones[2], length: STEPS_PER_BAR });
    // Rising and falling broken chord, an octave up for sparkle.
    const shape = [0, 1, 2, 1, 0, 1, 2, 1];
    if (def.arp === 'eighths') {
      shape.forEach((k, s) => arp.push({ step: start + s, midi: (tones[k] as number) + 12, length: 1 }));
    } else if (def.arp === 'quarters') {
      [0, 2, 4, 6].forEach((s, n) => arp.push({ step: start + s, midi: (tones[shape[n] as number] as number) + 12, length: 2 }));
    }
    if (def.percussion) {
      kick.push(start);
      for (let s = 1; s < STEPS_PER_BAR; s += 2) shaker.push(start + s);
    }
  });
  return { def, steps, secondsPerStep: 60 / def.bpm / 2, lead, bass, arp, pad, kick, shaker };
}
