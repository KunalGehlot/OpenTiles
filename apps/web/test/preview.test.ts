// What a library piece's preview says before it is opened (P5-08, ADR 0030), from its song alone.
import { afterEach, describe, expect, it } from 'vitest';
import type { Song, SongNote } from '@opentiles/song-model';
import { keyName, keyOf, minutesAndSeconds, previewFacts } from '../src/library/preview';
import { setNoteLabelStyle } from '../src/lib/notes';
import { setLanguage } from '../src/i18n';

afterEach(() => {
  setLanguage('en');
  setNoteLabelStyle('letters');
});

const note = (pitch: number, startBeat: number, hand: 'left' | 'right'): SongNote => ({
  id: `${pitch}-${startBeat}`,
  pitch,
  startBeat,
  durationBeats: 1,
  hand,
  staff: hand === 'left' ? 2 : 1,
  voice: 1,
  part: 0,
  measureIndex: Math.floor(startBeat / 3),
  velocity: 80,
  sourceRefs: [],
});

function song(notes: SongNote[], extra: Partial<Song> = {}): Song {
  return {
    title: 'Minuet',
    format: 'musicxml',
    notes,
    measures: [0, 1, 2, 3].map((i) => ({
      index: i,
      number: String(i + 1),
      sourceIndex: i,
      startBeat: i * 3,
      lengthBeats: 3,
    })),
    tempos: [{ beat: 0, bpm: 90 }],
    timeSignatures: [{ beat: 0, numerator: 3, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 1, mode: 'major' }],
    parts: [{ name: 'Piano' }],
    lengthBeats: 12,
    warnings: [],
    ...extra,
  };
}

describe('the preview', () => {
  it('names the key from its sharps or flats and its mode', () => {
    expect(keyName(0)).toBe('C major');
    expect(keyName(1)).toBe('G major');
    expect(keyName(-3)).toBe('E♭ major');
    expect(keyName(0, 'minor')).toBe('A minor');
    expect(keyName(1, 'minor')).toBe('E minor');
    expect(keyName(-2, 'minor')).toBe('G minor');
    expect(keyName(4, 'minor')).toBe('C♯ minor');
    expect(keyName(-6)).toBe('G♭ major');
  });

  it('names every key from seven flats to seven sharps, major and minor', () => {
    const major = [
      'C♭',
      'G♭',
      'D♭',
      'A♭',
      'E♭',
      'B♭',
      'F',
      'C',
      'G',
      'D',
      'A',
      'E',
      'B',
      'F♯',
      'C♯',
    ];
    const minor = [
      'A♭',
      'E♭',
      'B♭',
      'F',
      'C',
      'G',
      'D',
      'A',
      'E',
      'B',
      'F♯',
      'C♯',
      'G♯',
      'D♯',
      'A♯',
    ];
    for (let fifths = -7; fifths <= 7; fifths += 1) {
      expect(keyName(fifths, 'major'), `${fifths} major`).toBe(`${major[fifths + 7]} major`);
      expect(keyName(fifths, 'minor'), `${fifths} minor`).toBe(`${minor[fifths + 7]} minor`);
    }
  });

  it('gives both keys when the file names no mode', () => {
    expect(keyOf(0, undefined)).toBe('C major or A minor');
    expect(keyOf(-1, 'minor')).toBe('D minor');
  });

  it('names the key in the learner’s language and note names', () => {
    setLanguage('de');
    setNoteLabelStyle('german');
    expect(keyName(-2)).toBe('B-Dur');
    expect(keyName(5)).toBe('H-Dur');
    expect(keyName(-7)).toBe('Ces-Dur');
    // A minor key's tonic is written small in German.
    expect(keyName(1, 'minor')).toBe('e-Moll');
    expect(keyName(3, 'minor')).toBe('fis-Moll');
    setLanguage('fr');
    setNoteLabelStyle('fixed-do');
    expect(keyName(1)).toBe('Sol majeur');
    expect(keyName(0, 'minor')).toBe('La mineur');
  });

  it('says the key, time, tempo, bars, length, hands and range', () => {
    const facts = previewFacts(
      song([note(67, 0, 'right'), note(43, 3, 'left'), note(79, 9, 'right')]),
    );
    expect(facts).toEqual({
      key: 'G major',
      time: '3/4',
      bpm: 90,
      bars: 4,
      // 12 beats at 90 a minute.
      length: '0:08',
      hands: 'both',
      notes: 3,
      range: 'G2 – G5',
    });
  });

  it('spells the range as the learner chose', () => {
    const facts = previewFacts(song([note(61, 0, 'right'), note(70, 3, 'right')]), 'flats');
    expect(facts.range).toBe('D♭4 – B♭4');
    expect(previewFacts(song([note(61, 0, 'right')]), 'sharps').range).toBe('C♯4 – C♯4');
  });

  it('leaves out what the file does not say, and has no range without notes', () => {
    const facts = previewFacts(
      song([], { keySignatures: [], timeSignatures: [], tempos: [], measures: [], lengthBeats: 0 }),
    );
    expect(facts).toEqual({ bars: 0, length: '0:00', hands: 'none', notes: 0 });
    expect(previewFacts(song([note(60, 0, 'left')])).hands).toBe('left');
  });

  it('writes minutes and seconds', () => {
    expect(minutesAndSeconds(65.4)).toBe('1:05');
    expect(minutesAndSeconds(-3)).toBe('0:00');
    expect(minutesAndSeconds(600)).toBe('10:00');
  });
});
