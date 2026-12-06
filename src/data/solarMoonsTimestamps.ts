import { WordTimestamp } from '../types/astronomy';

export const SOLAR_MOONS_AUDIO_DURATION_SEC = 26.027;

/**
 * Exact word-level timestamps extracted from solar-system-traveling-through-s-8b36400e.mp3
 * Used to synchronize camera cuts, moon callout pop-ins, and word-highlighted captions.
 */
export const SOLAR_MOONS_WORD_TIMESTAMPS: WordTimestamp[] = [
  { word: 'The', start: 0.2, end: 0.3 },
  { word: 'sun', start: 0.3, end: 0.7 },
  { word: 'journeys', start: 0.7, end: 1.2 },
  { word: 'through', start: 1.2, end: 1.4 },
  { word: 'the', start: 1.4, end: 1.5 },
  { word: 'galaxy', start: 1.5, end: 2.2 },
  { word: 'and', start: 2.7, end: 2.8 },
  { word: 'its', start: 2.8, end: 3.0 },
  { word: 'planets', start: 3.0, end: 3.5 },
  { word: 'follow.', start: 3.5, end: 3.9 },
  { word: 'Mercury', start: 5.1, end: 5.6 },
  { word: 'and', start: 5.6, end: 5.8 },
  { word: 'Venus', start: 5.8, end: 6.4 },
  { word: 'have', start: 6.5, end: 6.7 },
  { word: 'no', start: 6.7, end: 6.9 },
  { word: 'moons.', start: 6.9, end: 7.5 },
  { word: 'Earth', start: 9.0, end: 9.3 },
  { word: 'has', start: 9.3, end: 9.6 },
  { word: 'one.', start: 9.6, end: 9.9 },
  { word: 'Mars', start: 10.7, end: 11.0 },
  { word: 'has', start: 11.0, end: 11.3 },
  { word: 'two.', start: 11.3, end: 11.7 },
  { word: 'Jupiter', start: 15.0, end: 15.5 },
  { word: 'has', start: 15.5, end: 15.8 },
  { word: '115', start: 15.8, end: 16.9 },
  { word: 'moons.', start: 16.9, end: 17.5 },
  { word: 'Saturn', start: 17.9, end: 18.4 },
  { word: 'has', start: 18.4, end: 18.7 },
  { word: '293.', start: 18.7, end: 20.2 },
  { word: 'Uranus', start: 20.7, end: 21.2 },
  { word: 'has', start: 21.2, end: 21.5 },
  { word: '29', start: 21.5, end: 22.2 },
  { word: 'and', start: 22.8, end: 22.9 },
  { word: 'Neptune', start: 22.9, end: 23.4 },
  { word: 'has', start: 23.4, end: 23.7 },
  { word: '16', start: 23.7, end: 24.2 },
  { word: 'moons.', start: 24.2, end: 24.8 },
];
