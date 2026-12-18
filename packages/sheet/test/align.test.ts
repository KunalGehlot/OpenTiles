// Alignment of a song's measures (playback order) with the written bars (ADR 0018).
import { describe, expect, it } from 'vitest';
import type { Measure, SongNote } from '@opentiles/song-model';
import {
  alignOrder,
  alignSong,
  ANALYSER_VERSION,
  buildSheetMap,
  detectLayout,
  expectedHeads,
  playbackCandidates,
  repeatMarks,
} from '../src';
import type { SheetBar, SheetBarline, SheetLayout } from '../src';
import { scorePdf } from './fixtures';
import type { FixtureBar } from './fixtures';
import { drawingsOf } from './pdf';

interface WrittenBar extends Partial<
  Pick<SheetBar, 'jump' | 'fine' | 'toCoda' | 'segno' | 'coda' | 'rest'>
> {
  heads: number;
  start?: SheetBarline;
  end?: SheetBarline;
  ending?: number;
}

function layoutOf(written: readonly WrittenBar[]): SheetLayout {
  return {
    pages: [{ width: 595, height: 842 }],
    source: 'vector',
    bars: written.map((w, i): SheetBar => {
      const bar: SheetBar = {
        page: 0,
        system: Math.floor(i / 4),
        box: { x: 40 + (i % 4) * 120, y: 100 + Math.floor(i / 4) * 100, width: 120, height: 60 },
        start: w.start ?? 'single',
        end: w.end ?? 'single',
        heads: w.heads,
      };
      if (w.ending !== undefined) bar.ending = w.ending;
      for (const key of ['jump', 'fine', 'toCoda', 'segno', 'coda', 'rest'] as const) {
        if (w[key] !== undefined) Object.assign(bar, { [key]: w[key] });
      }
      return bar;
    }),
  };
}

/** A song whose measures hold `counts` quarter notes each, in 4/4 (or as long as needed). */
function songOf(counts: readonly number[], sources?: readonly number[]) {
  const measures: Measure[] = [];
  const notes: SongNote[] = [];
  let beat = 0;
  counts.forEach((count, index) => {
    const length = Math.max(4, count);
    measures.push({
      index,
      number: String(index + 1),
      sourceIndex: sources?.[index] ?? index,
      startBeat: beat,
      lengthBeats: length,
    });
    for (let k = 0; k < count; k++) {
      notes.push({
        id: `n${notes.length}`,
        pitch: 60 + (k % 12),
        startBeat: beat + (k * length) / Math.max(1, count),
        durationBeats: length / Math.max(1, count) / 2,
        hand: 'right',
        staff: 1,
        voice: 1,
        part: 0,
        measureIndex: index,
        sourceRefs: [],
      });
    }
    beat += length;
  });
  return { measures, notes };
}

describe('expectedHeads', () => {
  it('counts the notes that start in a measure and those held into it', () => {
    const song = songOf([2, 0, 1]);
    // The second note of measure 1 lasts into measure 2: written again there, tied.
    const held = song.notes[1];
    if (held) held.durationBeats = 4;
    expect(expectedHeads(song)).toEqual([2, 1, 1]);
  });
});

describe('playbackCandidates', () => {
  it('unrolls repeats and endings, and keeps the written order as another choice', () => {
    const layout = layoutOf([
      { heads: 1, start: 'repeat-start' },
      { heads: 2 },
      { heads: 3, ending: 1, end: 'repeat-end' },
      { heads: 4, ending: 2 },
      { heads: 5 },
    ]);
    const candidates = playbackCandidates(layout.bars);
    expect(candidates.map((c) => c.name)).toEqual(['repeats', 'written']);
    expect(candidates[0]?.order).toEqual([0, 1, 2, 0, 1, 3, 4]);
    expect(candidates[1]?.order).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('alignSong', () => {
  it('follows a repeat that the MIDI file plays out', () => {
    // A |: B C :| D, played A B C B C D.
    const layout = layoutOf([
      { heads: 2 },
      { heads: 5, start: 'repeat-start' },
      { heads: 3, end: 'repeat-end' },
      { heads: 7, end: 'final' },
    ]);
    const result = alignSong(layout, songOf([2, 5, 3, 5, 3, 7]));
    expect(result.candidate).toBe('repeats');
    expect(result.barOfMeasure).toEqual([0, 1, 2, 1, 2, 3]);
  });

  it('follows first and second endings', () => {
    // |: A B [1. C :| [2. D | E, played A B C A B D E.
    const layout = layoutOf([
      { heads: 4, start: 'repeat-start' },
      { heads: 6 },
      { heads: 3, ending: 1, end: 'repeat-end' },
      { heads: 8, ending: 2 },
      { heads: 2, end: 'final' },
    ]);
    const result = alignSong(layout, songOf([4, 6, 3, 4, 6, 8, 2]));
    expect(result.barOfMeasure).toEqual([0, 1, 2, 0, 1, 3, 4]);
  });

  it('keeps the written order when the MIDI file was made without its repeats', () => {
    const layout = layoutOf([
      { heads: 2 },
      { heads: 5, start: 'repeat-start' },
      { heads: 3, end: 'repeat-end' },
      { heads: 7 },
    ]);
    const result = alignSong(layout, songOf([2, 5, 3, 7]));
    expect(result.candidate).toBe('written');
    expect(result.barOfMeasure).toEqual([0, 1, 2, 3]);
  });

  it('matches a pickup bar written on the sheet and played as a short first measure', () => {
    const layout = layoutOf([{ heads: 1 }, { heads: 4 }, { heads: 6 }, { heads: 4 }]);
    expect(alignSong(layout, songOf([1, 4, 6, 4])).barOfMeasure).toEqual([0, 1, 2, 3]);
  });

  it('skips a pickup bar the song does not play', () => {
    const layout = layoutOf([{ heads: 1 }, { heads: 4 }, { heads: 6 }, { heads: 3 }, { heads: 5 }]);
    expect(alignSong(layout, songOf([4, 6, 3, 5])).barOfMeasure).toEqual([1, 2, 3, 4]);
  });

  it('puts two measures on one bar when a barline was missed', () => {
    const layout = layoutOf([{ heads: 4 }, { heads: 9 }, { heads: 3 }]);
    expect(alignSong(layout, songOf([4, 5, 4, 3])).barOfMeasure).toEqual([0, 1, 1, 2]);
  });

  it('spreads one measure over two bars when an extra barline was found', () => {
    const layout = layoutOf([{ heads: 4 }, { heads: 3 }, { heads: 3 }, { heads: 5 }]);
    expect(alignSong(layout, songOf([4, 6, 5])).barOfMeasure).toEqual([0, 1, 3]);
  });

  it('keeps an empty trailing measure of the MIDI file on the last bar', () => {
    const layout = layoutOf([{ heads: 4 }, { heads: 6 }, { heads: 5 }]);
    expect(alignSong(layout, songOf([4, 6, 5, 0])).barOfMeasure).toEqual([0, 1, 2, 2]);
  });

  it('uses the playback order of a song read from a score, which knows its own repeats', () => {
    // Bars written once, repeats the song read from its score: every bar alike, so only the
    // song's own order can say which is which.
    const layout = layoutOf([{ heads: 4 }, { heads: 4 }, { heads: 4 }]);
    const result = alignSong(layout, songOf([4, 4, 4, 4, 4], [0, 1, 0, 1, 2]));
    expect(result.candidate).toBe('source');
    expect(result.barOfMeasure).toEqual([0, 1, 0, 1, 2]);
  });

  it('aligns by order alone when the bars have no countable heads (a scan)', () => {
    const layout = layoutOf([{ heads: 0 }, { heads: 0 }, { heads: 0 }]);
    for (const bar of layout.bars) delete bar.heads;
    expect(alignSong(layout, songOf([3, 7, 2])).barOfMeasure).toEqual([0, 1, 2]);
  });

  it('gives no bars for a song without measures, and nulls without bars', () => {
    expect(alignOrder([0, 1], [1, 2], []).barOfMeasure).toEqual([]);
    expect(alignOrder([], [], [3, 4]).barOfMeasure).toEqual([null, null]);
  });

  it('aligns a long piece quickly', () => {
    const counts = Array.from({ length: 600 }, (_, i) => 3 + ((i * 7) % 9));
    const layout = layoutOf(counts.map((heads) => ({ heads })));
    const started = performance.now();
    const result = alignSong(layout, songOf(counts));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(result.barOfMeasure.every((b, i) => b === i)).toBe(true);
  });
});

describe('jumps and multi-bar rests (P5-14)', () => {
  // Distinct head counts, so a wrong order costs something.
  const H = [3, 5, 2, 6, 4, 1, 7, 2, 5, 3];
  const played = (order: readonly number[]) => songOf(order.map((b) => H[b] ?? 0));

  it('follows a D.C. al Fine read from the page', () => {
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: H[1]!, fine: true, end: 'double' },
      { heads: H[2]! },
      { heads: H[3]!, jump: { to: 'start', until: 'fine' }, end: 'final' },
    ]);
    const order = [0, 1, 2, 3, 0, 1];
    expect(alignSong(layout, played(order)).barOfMeasure).toEqual(order);
  });

  it('follows a D.S. al Coda read from the page', () => {
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: H[1]!, segno: true },
      { heads: H[2]!, toCoda: true },
      { heads: H[3]!, jump: { to: 'segno', until: 'coda' }, end: 'double' },
      { heads: H[4]!, coda: true },
      { heads: H[5]!, end: 'final' },
    ]);
    const order = [0, 1, 2, 3, 1, 2, 4, 5];
    expect(alignSong(layout, played(order)).barOfMeasure).toEqual(order);
  });

  it('finds the segno when only the words are text', () => {
    // "D.S. al Fine" and "Fine" read; the segno sign was an outlined glyph.
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: H[1]! },
      { heads: H[2]! },
      { heads: H[3]!, fine: true },
      { heads: H[4]! },
      { heads: H[5]!, jump: { to: 'segno', until: 'fine' }, end: 'final' },
    ]);
    const order = [0, 1, 2, 3, 4, 5, 2, 3];
    const result = alignSong(layout, played(order));
    expect(result.barOfMeasure).toEqual(order);
  });

  it('infers a D.C. al Fine from the song when no mark could be read', () => {
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: H[1]! },
      { heads: H[2]!, end: 'double' },
      { heads: H[3]! },
      { heads: H[4]! },
      { heads: H[5]!, end: 'final' },
    ]);
    const order = [0, 1, 2, 3, 4, 5, 0, 1, 2];
    const result = alignSong(layout, played(order));
    expect(result.barOfMeasure).toEqual(order);
    expect(result.candidate).toBe('inferred');
  });

  it('infers a D.S. al Coda from the song when no mark could be read', () => {
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: H[1]! },
      { heads: H[2]! },
      { heads: H[3]! },
      { heads: H[4]! },
      { heads: H[5]!, end: 'double' },
      { heads: H[6]! },
      { heads: H[7]!, end: 'final' },
    ]);
    // Segno at 2, To Coda at 4, D.S. at 5, the coda 6–7.
    const order = [0, 1, 2, 3, 4, 5, 2, 3, 4, 6, 7];
    const result = alignSong(layout, played(order));
    expect(result.barOfMeasure).toEqual(order);
  });

  it('does not take bars the sheet lacks for a jump', () => {
    // 400 bars; the song has five more measures in the middle that are on no page (an edition
    // without them). The written order absorbs them; no D.S. al Coda is guessed instead.
    const counts = Array.from(
      { length: 400 },
      (_, i) => 2 + Math.floor((Math.abs(Math.sin(i * 3.917)) * 15731.71) % 11),
    );
    const bars: WrittenBar[] = counts.map((heads, i) => ({
      heads,
      ...(i % 8 === 7 ? { end: 'double' as const } : {}),
    }));
    const extra = [4, 9, 3, 7, 5];
    const song = songOf([...counts.slice(0, 208), ...extra, ...counts.slice(208)]);
    const result = alignSong(layoutOf(bars), song);
    expect(result.candidate).not.toBe('inferred');
    // Away from the five, every measure is on its bar (around them the written order spreads them).
    const map = result.barOfMeasure;
    expect(map.slice(0, 200)).toEqual(Array.from({ length: 200 }, (_, i) => i));
    expect(map.slice(220)).toEqual(Array.from({ length: 185 }, (_, i) => 215 + i));
  });

  it('guesses no jump when the bars have no heads to compare', () => {
    // A scan: no head counts. Six measures more than bars could be anything.
    const bars: WrittenBar[] = Array.from({ length: 40 }, () => ({ heads: 0 }));
    const layout = layoutOf(bars);
    for (const bar of layout.bars) delete bar.heads;
    const result = alignSong(layout, songOf(Array.from({ length: 46 }, () => 3)));
    expect(result.candidate).not.toBe('inferred');
  });

  it('puts every bar of a multi-bar rest on its one written bar', () => {
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: 0, rest: 4 },
      { heads: H[1]! },
      { heads: H[2]!, end: 'final' },
    ]);
    const song = songOf([H[0]!, 0, 0, 0, 0, H[1]!, H[2]!]);
    expect(alignSong(layout, song).barOfMeasure).toEqual([0, 1, 1, 1, 1, 2, 3]);
  });

  it('puts the empty bars on a multi-bar rest whose number could not be read', () => {
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: 0, rest: 0 },
      { heads: 0 },
      { heads: H[1]!, end: 'final' },
    ]);
    // Seven rests on the multi-bar rest, then one written empty bar.
    const song = songOf([H[0]!, 0, 0, 0, 0, 0, 0, 0, 0, H[1]!]);
    const map = alignSong(layout, song).barOfMeasure;
    expect(map[0]).toBe(0);
    expect(map.slice(1, 8)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(map[8]).toBe(2);
    expect(map[9]).toBe(3);
  });

  // A map may come from a backup or another device: what is not a mark the reader writes is no mark.
  it('takes no Fine from a damaged stored bar', () => {
    // A real D.C. al Fine, and a "Fine" of the wrong kind on bar 1: the song plays to the end.
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: H[1]!, fine: 'yes' as unknown as boolean },
      { heads: H[2]! },
      { heads: H[3]!, jump: { to: 'start', until: 'fine' }, fine: true },
    ]);
    expect(repeatMarks(layout.bars)[1]?.fine).toBeUndefined();
    expect(repeatMarks(layout.bars)[3]?.fine).toBe(true);
  });

  it('reads a damaged stored jump as no jump, and a damaged "until" as none', () => {
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: H[1]!, jump: { to: 'start', until: 'nowhere' } as unknown as SheetBar['jump'] },
      { heads: H[2]!, jump: { to: 'elsewhere' } as unknown as SheetBar['jump'] },
    ]);
    const marks = repeatMarks(layout.bars);
    expect(marks[1]?.jump).toEqual({ to: 'start' });
    expect(marks[2]?.jump).toBeUndefined();
  });

  it('keeps the map whole when a stored rest is damaged', () => {
    const layout = layoutOf([
      { heads: H[0]! },
      { heads: 0, rest: -3 },
      { heads: 0, rest: 2.5 },
      { heads: H[1]! },
    ]);
    // Taken as rests, the four empty measures would all go on bar 1 or 2.
    expect(alignSong(layout, songOf([H[0]!, 0, 0, H[1]!])).barOfMeasure).toEqual([0, 1, 2, 3]);
  });

  it('keeps the search short in a long piece with many double barlines and no marks', () => {
    // 300 bars, a double barline every eight, and a song 30 % longer than the bars: thousands of
    // jump shapes fit roughly; only the best estimates are played out and aligned.
    const counts = Array.from(
      { length: 300 },
      (_, i) => 2 + Math.floor((Math.abs(Math.sin(i * 7.1373)) * 24634.6345) % 11),
    );
    const bars: WrittenBar[] = counts.map((heads, i) => ({
      heads,
      ...(i % 8 === 7 ? { end: 'double' as const } : {}),
    }));
    const order = [
      ...Array.from({ length: 300 }, (_, i) => i),
      ...Array.from({ length: 90 }, (_, i) => i),
    ];
    const started = performance.now();
    const result = alignSong(layoutOf(bars), songOf(order.map((b) => counts[b] ?? 0)));
    expect(performance.now() - started).toBeLessThan(1500);
    // A D.C. al Fine with the Fine at bar 90.
    expect(result.barOfMeasure).toEqual(order);
  });

  it('stays quick with a double barline every four bars in a 600-bar piece', () => {
    const counts = Array.from(
      { length: 600 },
      (_, i) => 2 + Math.floor((Math.abs(Math.sin(i * 12.9898)) * 43758.5453) % 11),
    );
    const bars: WrittenBar[] = counts.map((heads, i) => ({
      heads,
      ...(i % 4 === 3 ? { end: 'double' as const } : {}),
    }));
    const order = [
      ...Array.from({ length: 600 }, (_, i) => i),
      ...Array.from({ length: 180 }, (_, i) => i),
    ];
    const started = performance.now();
    const result = alignSong(layoutOf(bars), songOf(order.map((b) => counts[b] ?? 0)));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(result.barOfMeasure).toEqual(order);
  });

  it('infers jumps quickly in a long piece', () => {
    // Not periodic: a segno one period off would otherwise play the same heads.
    const counts = Array.from(
      { length: 160 },
      (_, i) => 2 + Math.floor((Math.abs(Math.sin(i * 12.9898)) * 43758.5453) % 11),
    );
    const bars: WrittenBar[] = counts.map((heads) => ({ heads }));
    bars[79] = { ...bars[79]!, end: 'double' };
    const layout = layoutOf(bars);
    // A D.S. al Coda that no mark shows: 0–79, back to 20, To Coda at 60, coda 80–159.
    const order = [
      ...Array.from({ length: 80 }, (_, i) => i),
      ...Array.from({ length: 41 }, (_, i) => 20 + i),
      ...Array.from({ length: 80 }, (_, i) => 80 + i),
    ];
    const started = performance.now();
    const result = alignSong(layout, songOf(order.map((b) => counts[b] ?? 0)));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(result.barOfMeasure).toEqual(order);
  });
});

describe('from a PDF to a map', () => {
  it('maps a MIDI-style song with a repeat onto bars found in a generated PDF', async () => {
    const heads = [3, 5, 6, 4, 7, 2, 5, 6];
    const bars: FixtureBar[] = heads.map((h) => ({ width: 120, heads: h }));
    bars[2] = { ...bars[2]!, start: 'repeat-start' };
    bars[4] = { ...bars[4]!, end: 'repeat-end' };
    bars[7] = { ...bars[7]!, end: 'final' };
    const pdf = scorePdf([{ systems: [{ bars: bars.slice(0, 4) }, { bars: bars.slice(4) }] }]);
    const layout = detectLayout(await drawingsOf(pdf));
    // Played: 0 1 2 3 4, back to 2, 2 3 4, then 5 6 7.
    const played = [0, 1, 2, 3, 4, 2, 3, 4, 5, 6, 7];
    const map = buildSheetMap(layout, songOf(played.map((b) => heads[b] ?? 0)));
    expect(map.barOfMeasure).toEqual(played);
    expect(map.edited).toBe(false);
    expect(map.analyser).toBe(ANALYSER_VERSION);
  });
});
