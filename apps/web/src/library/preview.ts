// What a library piece's preview says about it before it is opened (P5-08, ADR 0030), from the
// song its row already holds: no engraver, no PDF and no audio is loaded for it.
import type { Song } from '@opentiles/song-model';
import { noteLabel, pitchClassName, spellingFor } from '../lib/notes';
import { songSeconds } from '../player/collection';
import { t } from '../i18n';

export interface PreviewFacts {
  /** "G major", "E minor"; absent when the file names no key. */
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
  const note = pitchClassName(tonic, spellingFor('key', fifths));
  return mode === 'minor' ? t('{note} minor', { note }) : t('{note} major', { note });
}

/** Minutes and seconds, "1:05". */
export function minutesAndSeconds(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function previewFacts(song: Song): PreviewFacts {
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
  const spelling = spellingFor('key', key?.fifths ?? 0);
  return {
    ...(key ? { key: keyName(key.fifths, key.mode) } : {}),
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
      ? { range: `${noteLabel(low, spelling)} – ${noteLabel(high, spelling)}` }
      : {}),
  };
}
