// What a library piece's preview says about it before it is opened (P5-08, ADR 0030), from the
// song its row already holds: no engraver, no PDF and no audio is loaded for it.
import type { Song } from '@opentiles/song-model';
import { noteLabel, noteLabelStyle, pitchClassName, spelledName, spellingFor } from '../lib/notes';
import type { SpellingSetting } from '../lib/notes';
import { songSeconds } from '../player/collection';
import { language, t } from '../i18n';

export interface PreviewFacts {
  /** "G major", "E minor", or "G major or E minor" when the file names no mode; absent with no key. */
  key?: string;
  /** "3/4"; absent when the file names no time signature. */
  time?: string;
  /** The opening tempo, crotchets a minute. */
  bpm?: number;
  bars: number;
  /** "1:05" at the piece's own tempo. */
  length: string;
  hands: 'both' | 'right' | 'left' | 'none';
  notes: number;
  /** "C3 – G5", in the learner's note names. */
  range?: string;
}

/** The key's name, from its sharps or flats and its mode. */
export function keyName(fifths: number, mode: 'major' | 'minor' = 'major'): string {
  // The tonic's pitch class: a fifth (7 semitones) per sharp from C, the minor a third below.
  const major = (((fifths * 7) % 12) + 12) % 12;
  const tonic = mode === 'minor' ? (major + 9) % 12 : major;
  // Seven flats is C♭ major, which no pitch name for its key's class spells (it reads as B).
  let note =
    fifths <= -7 && mode === 'major'
      ? spelledName(0, -1, noteLabelStyle())
      : pitchClassName(tonic, spellingFor('key', fifths));
  // German writes a minor key's tonic small: e-Moll, fis-Moll.
  if (mode === 'minor' && language() === 'de') note = note.toLowerCase();
  return mode === 'minor' ? t('{note} minor', { note }) : t('{note} major', { note });
}

/** The key as the file gives it: with no mode, the major and its relative minor both. */
export function keyOf(fifths: number, mode: 'major' | 'minor' | undefined): string {
  if (mode) return keyName(fifths, mode);
  return t('{major} or {minor}', {
    major: keyName(fifths, 'major'),
    minor: keyName(fifths, 'minor'),
  });
}

/** Minutes and seconds, "1:05". */
export function minutesAndSeconds(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * The facts of a song, its range spelt as the learner set it (`spelling`, as in practice: in the
 * key, or always sharps or flats).
 */
export function previewFacts(song: Song, spelling: SpellingSetting = 'key'): PreviewFacts {
  const key = song.keySignatures[0];
  const time = song.timeSignatures[0];
  const bpm = song.tempos[0]?.bpm;
  let low = Infinity;
  let high = -Infinity;
  const hands = new Set<string>();
  for (const n of song.notes) {
    low = Math.min(low, n.pitch);
    high = Math.max(high, n.pitch);
    hands.add(n.hand);
  }
  const spelt = spellingFor(spelling, key?.fifths ?? 0);
  return {
    ...(key ? { key: keyOf(key.fifths, key.mode) } : {}),
    ...(time ? { time: `${time.numerator}/${time.denominator}` } : {}),
    ...(bpm !== undefined && Number.isFinite(bpm) ? { bpm: Math.round(bpm) } : {}),
    bars: song.measures.length,
    length: minutesAndSeconds(songSeconds(song)),
    hands:
      hands.size === 0
        ? 'none'
        : hands.has('left') && hands.has('right')
          ? 'both'
          : hands.has('left')
            ? 'left'
            : 'right',
    notes: song.notes.length,
    ...(song.notes.length > 0
      ? { range: `${noteLabel(low, spelt)} – ${noteLabel(high, spelt)}` }
      : {}),
  };
}
