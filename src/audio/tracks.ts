/**
 * The soundtrack: four short original pieces written for The Living Realm
 * (see ASSETS.md). Each is sixteen bars and loops seamlessly. Melodies stay
 * inside their mode, move mostly by step and rest at the end of phrases, so
 * they sit gently under play rather than demand attention.
 */
import type { TrackDef } from './music';

export const TRACKS: readonly TrackDef[] = [
  {
    id: 'meadow-morning',
    title: 'Meadow Morning',
    bpm: 84,
    mood: 'day',
    arp: 'eighths',
    percussion: true,
    chords: ['Dm', 'C', 'G', 'Dm', 'F', 'C', 'G', 'Am', 'Dm', 'C', 'G', 'Dm', 'F', 'G', 'Am', 'Dm'],
    melody: [
      'A4 - D5 - E5 F5 E5 D5',
      'C5 - - E5 G5 - E5 .',
      'D5 - B4 - G4 - A4 B4',
      'A4 - - - . . F4 G4',
      'A4 - C5 - F5 - E5 D5',
      'E5 - - D5 C5 - G4 -',
      'B4 - D5 - G5 - F5 E5',
      'E5 - - - . . . .',
      'D5 - F5 - A5 - G5 F5',
      'E5 - G5 - C5 - E5 -',
      'D5 - - B4 G4 - B4 D5',
      'F5 - E5 - D5 - . .',
      'C5 - A4 - F4 - A4 C5',
      'B4 - D5 - G5 - - .',
      'A4 - C5 - E5 D5 C5 B4',
      'D5 - - - - - . .',
    ].join(' | '),
  },
  {
    id: 'harvest-road',
    title: 'Harvest Road',
    bpm: 92,
    mood: 'harvest',
    arp: 'eighths',
    percussion: true,
    chords: ['F', 'C', 'Dm', 'Bb', 'F', 'C', 'Bb', 'C', 'Dm', 'Am', 'Bb', 'F', 'Gm', 'C', 'F', 'F'],
    melody: [
      'F5 - A5 - C6 - A5 -',
      'G5 - E5 - C5 - E5 -',
      'F5 - D5 - A4 - D5 -',
      'D5 - - - . . F5 G5',
      'A5 - - G5 F5 - C5 -',
      'E5 - G5 - C6 - - -',
      'D5 - F5 - Bb5 - A5 G5',
      'G5 - - - . . . .',
      'A5 - - G5 F5 - D5 -',
      'E5 - - - C5 - E5 -',
      'F5 - D5 - Bb4 - D5 F5',
      'A5 - - - . . . .',
      'G5 - Bb5 - D6 - Bb5 -',
      'C6 - - Bb5 A5 - G5 -',
      'F5 - A5 - C6 - A5 G5',
      'F5 - - - - - . .',
    ].join(' | '),
  },
  {
    id: 'winter-hall',
    title: 'Winter Hall',
    bpm: 72,
    mood: 'winter',
    arp: 'quarters',
    percussion: false,
    chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'Em', 'F', 'C', 'Dm', 'Am', 'F', 'G', 'Am', 'Am'],
    melody: [
      'E5 - - D5 C5 - B4 -',
      'A4 - - - C5 - - -',
      'G4 - C5 - E5 - D5 C5',
      'D5 - - - . . . .',
      'A4 - C5 - E5 - - D5',
      'C5 - - - A4 - F4 -',
      'G4 - B4 - D5 - C5 B4',
      'B4 - - - . . . .',
      'A4 - - - C5 - F5 -',
      'E5 - - D5 C5 - - -',
      'D5 - F5 - A5 - G5 F5',
      'E5 - - - . . . .',
      'F5 - E5 - D5 - C5 -',
      'B4 - D5 - G5 - - -',
      'A5 - G5 - E5 - D5 C5',
      'A4 - - - - - . .',
    ].join(' | '),
  },
  {
    id: 'hearthside',
    title: 'Hearthside',
    bpm: 60,
    mood: 'night',
    arp: 'quarters',
    percussion: false,
    chords: ['Em', 'C', 'G', 'D', 'Em', 'C', 'D', 'G', 'C', 'G', 'Am', 'Em', 'C', 'D', 'Em', 'Em'],
    melody: [
      'B4 - - - G4 - - -',
      'E5 - - - D5 - C5 -',
      'B4 - - - D5 - - -',
      'A4 - - - . . . .',
      'G4 - - - B4 - E5 -',
      'D5 - C5 - B4 - G4 -',
      'A4 - - - F#4 - - -',
      'G4 - - - - - . .',
      'E5 - - - G5 - - -',
      'D5 - B4 - G4 - - -',
      'C5 - - - E5 - D5 -',
      'B4 - - - - - . .',
      'C5 - E5 - G5 - E5 -',
      'F#5 - - - D5 - A4 -',
      'B4 - - - G4 - F#4 -',
      'E4 - - - - - . .',
    ].join(' | '),
  },
];

/** The track that suits the moment: night, winter, the harvest months, or a fair day. */
export function trackFor(season: number, glow: number): TrackDef {
  const mood = glow > 0.5 ? 'night' : season === 3 ? 'winter' : season === 1 || season === 2 ? 'harvest' : 'day';
  return TRACKS.find((t) => t.mood === mood) ?? (TRACKS[0] as TrackDef);
}
