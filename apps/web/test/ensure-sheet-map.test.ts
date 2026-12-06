// A sheet's map found once for the practice screen (P5-18): the Sheet view and the Score tab ask
// at the same time and share one reading of the PDF, and the map is saved on the item. The
// analysis itself is stood in for here; its own tests are in packages/sheet. Songs are generated
// (CC0).
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { ANALYSER_VERSION } from '@opentiles/sheet';
import type { SheetBar, SheetMap } from '@opentiles/sheet';
import type { Song } from '@opentiles/song-model';
import { db } from '../src/storage/db';
import type { SheetAttachment } from '../src/storage/db';
import { addLibraryItem } from '../src/storage/library';

const found: SheetMap = {
  layout: { pages: [{ width: 595, height: 842 }], bars: [], source: 'vector' },
  barOfMeasure: [0],
  edited: false,
  analyser: ANALYSER_VERSION,
  score: { notes: { n0: { staff: 2 } }, clefs: {} },
};

/** The stand-in analysis finishes when the test lets it (or after a moment, by default). */
let gate: Promise<void> | null = null;
const analyse = vi.fn(
  async (_pdfjs: unknown, _doc: unknown, _song: unknown, signal?: AbortSignal) => {
    await (gate ?? new Promise((r) => setTimeout(r, 20)));
    // As the real one does between pages.
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    return { map: found, timing: { pages: [5], total: 5 } };
  },
);
const hold = () => {
  let release = () => {};
  gate = new Promise<void>((r) => (release = r));
  return () => {
    gate = null;
    release();
  };
};
vi.mock('../src/views/sheet/analyse', () => ({ analyseSheet: analyse }));

const { ensureSheetMap } = await import('../src/views/sheet/ensure-map');

const song: Song = {
  title: 'Shared',
  format: 'midi',
  notes: [
    {
      id: 'n0',
      pitch: 60,
      startBeat: 0,
      durationBeats: 4,
      hand: 'right',
      staff: 1,
      voice: 1,
      part: 0,
      measureIndex: 0,
      sourceRefs: [],
    },
  ],
  measures: [{ index: 0, number: '1', sourceIndex: 0, startBeat: 0, lengthBeats: 4 }],
  tempos: [{ beat: 0, bpm: 100 }],
  timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
  keySignatures: [{ beat: 0, fifths: 0 }],
  parts: [{ name: 'Piano' }],
  lengthBeats: 4,
  warnings: [],
};

describe('finding a sheet’s map for the practice screen (P5-18)', () => {
  it('reads the PDF once for two views asking together, saves the map and closes its copy', async () => {
    const sheet: SheetAttachment = {
      fileName: 'Shared.pdf',
      bytes: new Uint8Array([1]),
      addedAt: 1,
    };
    const id = await addLibraryItem({
      title: 'Shared',
      fileName: 'Shared.mid',
      format: 'midi',
      bytes: new Uint8Array([2]),
      song,
      settings: { transpose: 0, swapHands: false },
      tags: [],
      addedAt: 1,
      sheet,
    });
    const done = vi.fn();
    const open = vi.fn(async () => ({ pdfjs: {} as never, doc: {} as never, done }));
    const finding = vi.fn();
    const [a, b] = await Promise.all([
      ensureSheetMap(id, sheet, song, open, { onFinding: finding }),
      ensureSheetMap(id, sheet, song, open, { signal: new AbortController().signal }),
    ]);
    expect(analyse).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(finding).toHaveBeenCalledTimes(1);
    expect(a.map).toEqual(found);
    expect(b.map).toEqual(found);
    expect((await db.library.get(id))?.sheet?.map).toEqual(found);

    // Asked again, the stored map is current: nothing is read.
    const again = await ensureSheetMap(id, sheet, song, open);
    expect(again).toEqual({ map: found, timing: null });
    expect(analyse).toHaveBeenCalledTimes(1);
  });

  it('stops reading only when every view asking for it has gone', async () => {
    const add = async (name: string, addedAt: number) => {
      const sheet: SheetAttachment = {
        fileName: `${name}.pdf`,
        bytes: new Uint8Array([1]),
        addedAt,
      };
      const id = await addLibraryItem({
        title: name,
        fileName: `${name}.mid`,
        format: 'midi',
        bytes: new Uint8Array([2]),
        song,
        settings: { transpose: 0, swapHands: false },
        tags: [],
        addedAt,
        sheet,
      });
      return { id, sheet };
    };
    const open = async () => ({ pdfjs: {} as never, doc: {} as never, done: () => {} });
    const signalOf = (call: number) => analyse.mock.calls[call]?.[3];

    // One view leaves while the other waits: the reading goes on for the other.
    analyse.mockClear();
    let release = hold();
    const one = await add('Left', 2);
    const first = new AbortController();
    const leaving = ensureSheetMap(one.id, one.sheet, song, open, { signal: first.signal });
    const staying = ensureSheetMap(one.id, one.sheet, song, open, {
      signal: new AbortController().signal,
    });
    await vi.waitFor(() => expect(analyse).toHaveBeenCalledTimes(1));
    first.abort();
    await expect(leaving).rejects.toThrow('Stopped');
    release();
    expect((await staying).map).toEqual(found);
    expect(analyse).toHaveBeenCalledTimes(1);
    expect(signalOf(0)?.aborted).toBe(false);

    // The only view leaves: the reading stops, and the next visit reads afresh.
    analyse.mockClear();
    release = hold();
    const two = await add('Gone', 3);
    const only = new AbortController();
    const gone = ensureSheetMap(two.id, two.sheet, song, open, { signal: only.signal });
    await vi.waitFor(() => expect(analyse).toHaveBeenCalledTimes(1));
    only.abort();
    await expect(gone).rejects.toThrow('Stopped');
    expect(signalOf(0)?.aborted).toBe(true);
    release();
    await ensureSheetMap(two.id, two.sheet, song, open);
    expect(analyse).toHaveBeenCalledTimes(2);
  });

  it('matches a current map to a changed song again, without reading the PDF or keeping its hints', async () => {
    const bar = (x: number): SheetBar => ({
      page: 0,
      system: 0,
      box: { x, y: 100, width: 200, height: 80 },
      start: 'single',
      end: 'single',
      heads: 1,
    });
    // Analysed for the one-measure song, with hints naming that song's notes.
    const old: SheetMap = {
      layout: { pages: [{ width: 595, height: 842 }], bars: [bar(50), bar(250)], source: 'vector' },
      barOfMeasure: [0],
      edited: false,
      analyser: ANALYSER_VERSION,
      score: { notes: { n0: { staff: 2 } }, clefs: {} },
    };
    const sheet: SheetAttachment = {
      fileName: 'Grown.pdf',
      bytes: new Uint8Array([1]),
      addedAt: 4,
      map: old,
    };
    const id = await addLibraryItem({
      title: 'Grown',
      fileName: 'Grown.mid',
      format: 'midi',
      bytes: new Uint8Array([2]),
      song,
      settings: { transpose: 0, swapHands: false },
      tags: [],
      addedAt: 4,
      sheet,
    });
    // The MIDI file was replaced by a two-measure one.
    const first = song.notes[0];
    if (!first) throw new Error('fixture has no note');
    const grown: Song = {
      ...song,
      notes: [first, { ...first, id: 'n1', pitch: 62, startBeat: 4, measureIndex: 1 }],
      measures: [
        { index: 0, number: '1', sourceIndex: 0, startBeat: 0, lengthBeats: 4 },
        { index: 1, number: '2', sourceIndex: 1, startBeat: 4, lengthBeats: 4 },
      ],
      lengthBeats: 8,
    };
    analyse.mockClear();
    const open = vi.fn(async () => ({ pdfjs: {} as never, doc: {} as never, done: () => {} }));
    const finding = vi.fn();

    const result = await ensureSheetMap(id, sheet, grown, open, { onFinding: finding });

    expect(analyse).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(finding).not.toHaveBeenCalled();
    expect(result.timing).toBeNull();
    expect(result.map).toEqual({
      layout: old.layout,
      barOfMeasure: [0, 1],
      edited: false,
      analyser: ANALYSER_VERSION,
    });
    expect(result.map).not.toHaveProperty('score');
    expect((await db.library.get(id))?.sheet?.map).toEqual(result.map);
  });

  it('uses the map saved on the item when it belongs to the same PDF as the screen’s copy', async () => {
    const sheet: SheetAttachment = {
      fileName: 'Saved.pdf',
      bytes: new Uint8Array([1]),
      addedAt: 5,
    };
    const id = await addLibraryItem({
      title: 'Saved',
      fileName: 'Saved.mid',
      format: 'midi',
      bytes: new Uint8Array([2]),
      song,
      settings: { transpose: 0, swapHands: false },
      tags: [],
      addedAt: 5,
      sheet: { ...sheet, map: found },
    });
    analyse.mockClear();
    const open = vi.fn(async () => ({ pdfjs: {} as never, doc: {} as never, done: () => {} }));
    // The screen still holds the sheet as it was before the map was found.
    expect(await ensureSheetMap(id, sheet, song, open)).toEqual({ map: found, timing: null });
    expect(analyse).not.toHaveBeenCalled();

    // A screen opened with a different PDF does not take the stored PDF's map.
    const other: SheetAttachment = {
      fileName: 'Other.pdf',
      bytes: new Uint8Array([3]),
      addedAt: 6,
    };
    const { timing } = await ensureSheetMap(id, other, song, open);
    expect(analyse).toHaveBeenCalledTimes(1);
    expect(timing).toEqual({ pages: [5], total: 5 });
  });
});
