// Wait mode, step grouping and play-along scoring at their edges: seeking, resetting, repeated
// keys, onsets that differ by rounding, repeated notes of one pitch and the window boundaries.
import type { Song, SongNote } from '@opentiles/song-model';
import { describe, expect, it } from 'vitest';
import { judgeTogether } from '../src/chord-tally';
import type { NoteEvent } from '../src/events';
import { PlayAlongScorer, windowScale } from '../src/play-along';
import type { NoteResult } from '../src/play-along';
import { buildSteps } from '../src/steps';
import { WaitMode } from '../src/wait-mode';

const note = (pitch: number, startBeat: number, measureIndex = 0): SongNote => ({
  id: `${pitch}@${startBeat}`,
  pitch,
  startBeat,
  durationBeats: 1,
  hand: 'right',
  staff: 1,
  voice: 1,
  part: 0,
  measureIndex,
  sourceRefs: [],
});

const songOf = (notes: SongNote[]): Song => ({
  title: 'Test',
  format: 'musicxml',
  notes,
  measures: [
    { index: 0, number: '1', sourceIndex: 0, startBeat: 0, lengthBeats: 4 },
    { index: 1, number: '2', sourceIndex: 1, startBeat: 4, lengthBeats: 4 },
  ],
  tempos: [{ beat: 0, bpm: 120 }],
  timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
  keySignatures: [],
  parts: [{ name: 'Piano' }],
  lengthBeats: 8,
  warnings: [],
});

// Steps: [64, 67] in bar 1, then 65 in bar 1, then 64 in bar 2.
const song = songOf([note(64, 0), note(67, 0), note(65, 1), note(64, 4, 1)]);

const ev = (pitch: number, time = 0): NoteEvent => ({
  pitch,
  time,
  confidence: 1,
  source: 'touch',
});

describe('WaitMode edges', () => {
  it('forgets keys already played when it seeks, even to the same step', () => {
    const w = new WaitMode(buildSteps(song));
    w.handle(ev(67));
    expect(w.remaining).toEqual([64]);
    w.seek(0);
    expect(w.remaining).toEqual([64, 67]);
    expect(w.satisfied).toEqual([]);
    // The 67 played before the jump does not count: 64 alone does not finish the chord.
    expect(w.handle(ev(64))).toMatchObject({ kind: 'correct', completed: false });
    expect(w.index).toBe(0);
  });

  it('tells the view about every seek', () => {
    const w = new WaitMode(buildSteps(song));
    const seen: (number | undefined)[] = [];
    w.onStep = (s) => seen.push(s?.index);
    w.seek(2);
    w.seek(99);
    expect(seen).toEqual([2, undefined]);
  });

  it('clamps a seek to the steps and finishes past the last one', () => {
    const w = new WaitMode(buildSteps(song));
    w.seek(99);
    expect(w.index).toBe(3);
    expect(w.finished).toBe(true);
    expect(w.handle(ev(64))).toEqual({ kind: 'finished' });
    w.seek(-5);
    expect(w.index).toBe(0);
    expect(w.current?.pitches).toEqual([64, 67]);
  });

  it('counts a key played twice for one step once, as a repeat', () => {
    const w = new WaitMode(buildSteps(song));
    expect(w.handle(ev(67))).toMatchObject({ kind: 'correct' });
    expect(w.handle(ev(67))).toEqual({ kind: 'repeat', pitch: 67, step: 0 });
    expect(w.stats).toMatchObject({ correct: 1, wrong: 0, stepsDone: 0 });
  });

  it('counts finished steps', () => {
    const w = new WaitMode(buildSteps(song));
    w.handle(ev(64));
    w.handle(ev(67));
    w.handle(ev(65));
    expect(w.stats).toMatchObject({ correct: 3, stepsDone: 2 });
    expect(w.index).toBe(2);
  });

  it('starts a reset run with no stats from the last one, hard bars included', () => {
    const w = new WaitMode(buildSteps(song));
    w.handle(ev(60));
    w.handle(ev(64));
    w.handle(ev(67));
    w.handle(ev(65));
    w.handle(ev(61));
    expect(w.stats.wrongByMeasure.get(0)).toBe(1);
    expect(w.stats.wrongByMeasure.get(1)).toBe(1);
    w.handle(ev(64));
    w.reset();
    expect(w.stats).toEqual({ correct: 0, wrong: 0, stepsDone: 0, wrongByMeasure: new Map() });
    expect(w.index).toBe(0);
    expect(w.remaining).toEqual([64, 67]);
  });
});

describe('buildSteps onsets', () => {
  it('groups notes whose onsets differ only by rounding into one chord', () => {
    // Six sextuplet sixteenths in one voice add up to just under one beat in floating point.
    let sextuplets = 0;
    for (let i = 0; i < 6; i++) sextuplets += 1 / 6;
    expect(sextuplets).not.toBe(1);
    const steps = buildSteps(songOf([note(60, 0), note(72, sextuplets), note(55, 1)]));
    expect(steps.map((s) => s.pitches)).toEqual([[60], [55, 72]]);
    expect(steps[1]?.notes).toHaveLength(2);
  });

  it('keeps notes a 64th apart as separate steps', () => {
    const steps = buildSteps(songOf([note(60, 1), note(62, 1 + 1 / 16)]));
    expect(steps.map((s) => s.pitches)).toEqual([[60], [62]]);
  });
});

describe('PlayAlongScorer repeated notes and boundaries', () => {
  it('judges a played note against the nearest note of that pitch, not the first', () => {
    // Sixteenths at 120 bpm: two notes of one pitch 125 ms apart, both inside ±150 ms.
    const s = new PlayAlongScorer([
      { id: 'a', pitch: 60, time: 1.0, measureIndex: 0 },
      { id: 'b', pitch: 60, time: 1.125, measureIndex: 0 },
    ]);
    const second = s.handle(ev(60, 1.12));
    expect(second).toMatchObject({ kind: 'judged', result: { judgement: 'hit' } });
    if (second.kind !== 'judged') throw new Error('not judged');
    expect(second.result.note.id).toBe('b');
    expect(second.result.offset).toBeCloseTo(-0.005, 9);
    // The first note is still waiting for its own strike.
    const first = s.handle(ev(60, 1.01));
    if (first.kind !== 'judged') throw new Error('not judged');
    expect(first.result.note.id).toBe('a');
    expect(first.result.judgement).toBe('hit');
  });

  it('counts a note exactly on a window edge inside that window', () => {
    // Binary-exact windows and times, so the edges are not lost to rounding.
    const s = new PlayAlongScorer(
      [
        { id: 'a', pitch: 60, time: 1, measureIndex: 0 },
        { id: 'b', pitch: 62, time: 2, measureIndex: 0 },
        { id: 'c', pitch: 64, time: 3, measureIndex: 0 },
      ],
      { onTimeWindow: 0.125, outerWindow: 0.25 },
    );
    expect(s.onTime).toBe(0.125);
    expect(s.handle(ev(60, 1.125))).toMatchObject({ result: { judgement: 'hit', offset: 0.125 } });
    expect(s.handle(ev(62, 1.75))).toMatchObject({ result: { judgement: 'early', offset: -0.25 } });
    expect(s.handle(ev(64, 3.25))).toMatchObject({ result: { judgement: 'late', offset: 0.25 } });
  });

  it('marks a note missed only once its outer window has passed', () => {
    const s = new PlayAlongScorer([{ id: 'a', pitch: 60, time: 1, measureIndex: 0 }], {
      outerWindow: 0.25,
    });
    expect(s.update(1.25)).toEqual([]);
    expect(s.update(1.2500001).map((r) => r.judgement)).toEqual(['missed']);
  });

  it('stops widening the windows at quarter speed', () => {
    expect(windowScale(0.25)).toBe(2);
    expect(windowScale(0.1)).toBe(2);
    expect(windowScale(0.5)).toBeCloseTo(Math.SQRT2, 12);
    expect(windowScale(1.5)).toBe(1);
  });
});

describe('judgeTogether', () => {
  const result = (offset: number): NoteResult => ({
    note: { id: `n${offset}`, pitch: 60, time: 0, measureIndex: 0 },
    judgement: Math.abs(offset) <= 0.075 ? 'hit' : offset < 0 ? 'early' : 'late',
    offset,
  });

  it('gives the mean of the two middle offsets for an even number of notes', () => {
    const judged = judgeTogether([result(0.1), result(0), result(0.04), result(0.02)]);
    expect(judged.offset).toBeCloseTo(0.03, 12);
  });
});
