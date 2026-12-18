// Jump marks and multi-bar rests on the learner's PDF (P5-14): the words and signs read from a
// page's text, where they go, and the bar map that follows them.
import { describe, expect, it } from 'vitest';
import type { Measure, SongNote } from '@opentiles/song-model';
import { buildSheetMap, detectLayout, detectPage, phrases, readMark, restNumber } from '../src';
import type { SheetText } from '../src';
import { scorePdf } from './fixtures';
import type { FixtureBar } from './fixtures';
import { drawingsOf } from './pdf';

describe('readMark', () => {
  it('reads the jump words and where they play to', () => {
    expect(readMark('D.C. al Fine')).toEqual({
      kind: 'jump',
      jump: { to: 'start', until: 'fine' },
    });
    expect(readMark('D.S. al Coda')).toEqual({
      kind: 'jump',
      jump: { to: 'segno', until: 'coda' },
    });
    expect(readMark('Da Capo')).toEqual({ kind: 'jump', jump: { to: 'start' } });
    expect(readMark('Dal Segno al Fine')).toEqual({
      kind: 'jump',
      jump: { to: 'segno', until: 'fine' },
    });
    expect(readMark('d.c.')).toEqual({ kind: 'jump', jump: { to: 'start' } });
    // MuseScore can write the coda sign into the words.
    expect(readMark('D.S. al \uE048')).toEqual({
      kind: 'jump',
      jump: { to: 'segno', until: 'coda' },
    });
  });

  it('reads the jump words however they are spaced, and not inside a title', () => {
    expect(readMark('D.C.al Fine')).toEqual({ kind: 'jump', jump: { to: 'start', until: 'fine' } });
    expect(readMark('DC al Fine')).toEqual({ kind: 'jump', jump: { to: 'start', until: 'fine' } });
    expect(readMark('DS al Coda')).toEqual({ kind: 'jump', jump: { to: 'segno', until: 'coda' } });
    expect(readMark('D.S. \uE047 al Coda')).toEqual({
      kind: 'jump',
      jump: { to: 'segno', until: 'coda' },
    });
    expect(readMark('D.C. e poi la Coda')).toEqual({
      kind: 'jump',
      jump: { to: 'start', until: 'coda' },
    });
    expect(readMark('Da Capo Aria')).toBeNull();
    expect(readMark('Dal Segno Waltz')).toBeNull();
  });

  it('reads Fine, To Coda, the coda title and the signs', () => {
    expect(readMark('Fine')).toEqual({ kind: 'fine' });
    expect(readMark('To Coda')).toEqual({ kind: 'toCoda' });
    expect(readMark('To \uE048')).toEqual({ kind: 'toCoda' });
    expect(readMark('Coda')).toEqual({ kind: 'coda' });
    expect(readMark('\uE048')).toEqual({ kind: 'coda' });
    expect(readMark('\u{1D10C}')).toEqual({ kind: 'coda' });
    expect(readMark('\uE047')).toEqual({ kind: 'segno' });
    expect(readMark('\u{1D10B}')).toEqual({ kind: 'segno' });
  });

  it('reads a number in plain or SMuFL digits, and nothing else', () => {
    expect(readMark('12')).toEqual({ kind: 'number', value: 12 });
    expect(readMark('\uE081\uE086')).toEqual({ kind: 'number', value: 16 });
    expect(readMark('Allegro')).toBeNull();
    expect(readMark('fine print')).toBeNull();
    expect(readMark('dc')).toBeNull();
    expect(readMark('   ')).toBeNull();
  });
});

describe('phrases', () => {
  it('joins the runs of one line and keeps other lines apart', () => {
    const run = (x: number, y: number, width: number, text: string): SheetText => ({
      x,
      y,
      width,
      size: 10,
      text,
    });
    const joined = phrases([
      run(100, 50, 30, 'D.C. al'),
      run(133, 50, 18, 'Fine'),
      run(100, 90, 18, 'p'),
    ]);
    expect(joined.map((p) => p.text)).toEqual(['D.C. al Fine', 'p']);
  });
});

/** A song of one note per quarter, `counts` notes in each measure, in 4/4. */
function songOf(counts: readonly number[]) {
  const measures: Measure[] = [];
  const notes: SongNote[] = [];
  counts.forEach((count, index) => {
    measures.push({
      index,
      number: String(index + 1),
      sourceIndex: index,
      startBeat: 4 * index,
      lengthBeats: 4,
    });
    for (let k = 0; k < count; k++) {
      notes.push({
        id: `n${notes.length}`,
        pitch: 60 + k,
        startBeat: 4 * index + (4 * k) / Math.max(1, count),
        durationBeats: 0.5,
        hand: 'right',
        staff: 1,
        voice: 1,
        part: 0,
        measureIndex: index,
        sourceRefs: [],
      });
    }
  });
  return { measures, notes };
}

describe('from a PDF', () => {
  const heads = [3, 5, 2, 6, 4, 7, 2, 5];
  const bars = (extra: Record<number, Partial<FixtureBar>>): FixtureBar[] =>
    heads.map((h, i) => ({ width: 120, heads: h, ...extra[i] }));

  it('puts the words on their bars and maps a D.C. al Fine played out', async () => {
    const written = bars({
      2: { words: [{ text: 'Fine', at: 'end' }], end: 'double' },
      7: { words: [{ text: 'D.C. al Fine', at: 'end' }], end: 'final' },
    });
    const pdf = scorePdf([
      { systems: [{ bars: written.slice(0, 4) }, { bars: written.slice(4) }] },
    ]);
    const layout = detectLayout(await drawingsOf(pdf));
    expect(layout.bars.map((b) => b.fine ?? false)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(layout.bars[7]?.jump).toEqual({ to: 'start', until: 'fine' });
    const played = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2];
    const map = buildSheetMap(layout, songOf(played.map((b) => heads[b] ?? 0)));
    expect(map.barOfMeasure).toEqual(played);
  });

  it('maps a D.S. al Coda whose words are outlined, from the song alone', async () => {
    const written = bars({
      1: { words: [{ text: 'S', at: 'start', outlined: true }] },
      3: { words: [{ text: 'To Coda', at: 'end', outlined: true }] },
      5: { words: [{ text: 'D.S. al Coda', at: 'end', outlined: true }], end: 'double' },
      7: { end: 'final' },
    });
    const pdf = scorePdf([
      { systems: [{ bars: written.slice(0, 4) }, { bars: written.slice(4) }] },
    ]);
    const layout = detectLayout(await drawingsOf(pdf));
    expect(layout.bars.some((b) => b.jump || b.segno || b.toCoda)).toBe(false);
    const played = [0, 1, 2, 3, 4, 5, 1, 2, 3, 6, 7];
    const map = buildSheetMap(layout, songOf(played.map((b) => heads[b] ?? 0)));
    expect(map.barOfMeasure).toEqual(played);
  });

  it('finds a multi-bar rest and reads its number when it is text', async () => {
    const written: FixtureBar[] = [
      { width: 120, heads: 3 },
      { width: 120, rest: { bars: 4, number: 'text' } },
      { width: 120, heads: 5 },
      { width: 120, heads: 2, end: 'final' },
    ];
    const layout = detectLayout(await drawingsOf(scorePdf([{ systems: [{ bars: written }] }])));
    expect(layout.bars.map((b) => b.rest)).toEqual([undefined, 4, undefined, undefined]);
    const map = buildSheetMap(layout, songOf([3, 0, 0, 0, 0, 5, 2]));
    expect(map.barOfMeasure).toEqual([0, 1, 1, 1, 1, 2, 3]);
  });

  it('takes the number over the middle of the rest, not a bar number at its start', () => {
    const system = { top: 100, bottom: 180, space: 5, staffTops: [100, 150] };
    const bar = { box: { x: 100, y: 100, width: 120, height: 80 } };
    const texts = [
      // A bar number at the start of the system, above the staff.
      { x: 102, y: 92, width: 6, size: 8, text: '17' },
      // The rest's own number, centred.
      { x: 156, y: 98, width: 8, size: 15, text: '\uE086' },
    ];
    expect(restNumber(texts, system, bar)).toBe(6);
  });

  it('finds a multi-bar rest whose number is outlined', async () => {
    const written: FixtureBar[] = [
      { width: 120, heads: 3 },
      { width: 120, rest: { bars: 6, number: 'outlined' } },
      { width: 120, heads: 5, end: 'final' },
    ];
    const layout = detectLayout(await drawingsOf(scorePdf([{ systems: [{ bars: written }] }])));
    expect(layout.bars.map((b) => b.rest)).toEqual([undefined, 0, undefined]);
    const map = buildSheetMap(layout, songOf([3, 0, 0, 0, 0, 0, 0, 5]));
    expect(map.barOfMeasure).toEqual([0, 1, 1, 1, 1, 1, 1, 2]);
  });

  it('places the signs a music font writes as text at the start of their bars', async () => {
    // MuseScore 3 writes the segno and coda as SMuFL code points in its music font.
    const written = bars({});
    const [drawing] = await drawingsOf(scorePdf([{ systems: [{ bars: written.slice(0, 4) }] }]));
    if (!drawing) throw new Error('no page');
    const found = detectPage(drawing, 0);
    const bar = found.bars[2];
    const system = found.systems[0];
    if (!bar || !system) throw new Error('no bar');
    drawing.texts = [
      { x: bar.box.x - 3, y: system.top - 8, width: 8, size: 20, text: '\uE047' },
      {
        x: bar.box.x + bar.box.width - 40,
        y: system.top - 10,
        width: 38,
        size: 10,
        text: 'To Coda',
      },
    ];
    const marked = detectPage(drawing, 0).bars;
    expect(marked.map((b) => b.segno ?? false)).toEqual([false, false, true, false]);
    expect(marked.map((b) => b.toCoda ?? false)).toEqual([false, false, true, false]);
  });

  it('ignores text far from any system', async () => {
    const [drawing] = await drawingsOf(scorePdf([{ systems: [{ bars: bars({}).slice(0, 4) }] }]));
    if (!drawing) throw new Error('no page');
    drawing.texts = [{ x: 100, y: 800, width: 40, size: 10, text: 'D.C. al Fine' }];
    expect(detectPage(drawing, 0).bars.some((b) => b.jump)).toBe(false);
  });
});
