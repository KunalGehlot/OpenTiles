// The quantiser's rules (spec §8): the coarsest grid that keeps 95 % of onsets within ±30 ms,
// measured in seconds through the tempo map; and the tick rules for files from notation software.
import { describe, expect, it } from 'vitest';
import { looksNotated, quantise, quantiseNotated } from '../src/quantise';
import { TempoMap } from '../src/tempo';

const at = (bpm: number) => new TempoMap([{ beat: 0, bpm }]);

describe('quantise', () => {
  // Quarter notes, every other one 0.06 beats late.
  const loose = [0, 1.06, 2, 3.06, 4, 5.06, 6, 7.06].map((startBeat) => ({
    startBeat,
    durationBeats: 0.9,
  }));

  it('measures the ±30 ms tolerance in seconds, so the tempo decides the grid', () => {
    // At 200 bpm 0.06 beats is 18 ms: on time for a quarter grid.
    const fast = quantise(loose, at(200));
    expect(fast.grid).toBe(1);
    expect(fast.notes.map((n) => n.startBeat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    // At 40 bpm it is 90 ms, so only a sixteenth grid keeps the notes within 30 ms. (A tolerance
    // in beats would pick the same grid at both tempos.)
    const slow = quantise(loose, at(40));
    expect(slow.grid).toBe(1 / 16);
    expect(slow.notes[1]?.startBeat).toBe(1.0625);
    expect(slow.withinTolerance).toBe(1);
  });

  it('reads the tolerance through tempo changes', () => {
    // The same late notes, at 200 bpm for the first half and 40 bpm for the second.
    const map = new TempoMap([
      { beat: 0, bpm: 200 },
      { beat: 4, bpm: 40 },
    ]);
    const firstHalf = quantise(loose.slice(0, 4), map);
    const secondHalf = quantise(loose.slice(4), map);
    expect(firstHalf.grid).toBe(1);
    expect(secondHalf.grid).toBe(1 / 16);
  });

  it('never makes a note shorter than one grid step', () => {
    const result = quantise(
      [
        { startBeat: 0, durationBeats: 0.05 },
        { startBeat: 0.5, durationBeats: 0.5 },
        { startBeat: 1, durationBeats: 1 },
      ],
      at(120),
    );
    expect(result.grid).toBe(0.5);
    expect(result.notes.map((n) => n.durationBeats)).toEqual([0.5, 0.5, 1]);
  });
});

describe('looksNotated', () => {
  const ppq = 480;
  const onsets = (exact: number, off: number) => [
    ...Array.from({ length: exact }, (_, i) => ({ startTick: i * ppq })),
    ...Array.from({ length: off }, (_, i) => ({ startTick: i * ppq + 7 })),
  ];

  it('needs nine onsets in ten exactly on a beat division', () => {
    expect(looksNotated(onsets(9, 1), ppq)).toBe(true);
    expect(looksNotated(onsets(8, 2), ppq)).toBe(false);
  });
});

describe('quantiseNotated', () => {
  const ppq = 480;

  it('never lets a note run into the next strike of the same key', () => {
    const out = quantiseNotated(
      [
        { track: 0, pitch: 60, startTick: 0, endTick: 470 },
        { track: 0, pitch: 60, startTick: 240, endTick: 470 },
      ],
      ppq,
    );
    expect(out).toEqual([
      { startBeat: 0, durationBeats: 0.5 },
      { startBeat: 0.5, durationBeats: 0.5 },
    ]);
  });

  it('ends a long note on the beat rather than on a finer division that fits a little better', () => {
    // 900 ticks sound: 1.875 beats fits "legato" exactly and 1 31/32 beats fits 95 % best, but
    // a half note sounded at 94 % is the simpler reading.
    const [out] = quantiseNotated([{ track: 0, pitch: 60, startTick: 0, endTick: 900 }], ppq);
    expect(out).toEqual({ startBeat: 0, durationBeats: 2 });
  });
});
