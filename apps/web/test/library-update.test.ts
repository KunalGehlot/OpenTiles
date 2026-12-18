// Updating a library piece from a newer file, or from its own file read again (P5-13): which piece
// an import updates, what the review starts from, and what the update keeps. The MIDI files are
// generated here (CC0); file names are made up.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SheetMap } from '@opentiles/sheet';
import { libraryShiftKey, loadPieceShift, savePieceShift } from '../src/practice/piece-shift';
import { pieceNotes, readScoreBytes, saveErrorMessage } from '../src/library/pending';
import type { Pending } from '../src/library/pending';
import { sheetOnlySong } from '../src/library/sheet';
import { MissingPieceError, replaceNotes } from '../src/library/store';
import { pieceToUpdate, prepareUpdate, updatePending } from '../src/library/update';
import { db, recordRun } from '../src/storage/db';
import type { LibraryItem } from '../src/storage/db';
import { addLibraryItem, getLibraryItem } from '../src/storage/library';

const PDF = new TextEncoder().encode('%PDF-1.4\n%%EOF\n');

/** A one-track MIDI file of quarter notes, four to a bar of 4/4. */
function midi(pitches: readonly number[]): Uint8Array {
  const events: number[] = [];
  for (const p of pitches) events.push(0, 0x90, p, 80, 0x83, 0x60, 0x80, p, 0);
  events.push(0, 0xff, 0x2f, 0);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
  const len = events.length;
  return new Uint8Array([
    ...header,
    0x4d,
    0x54,
    0x72,
    0x6b,
    0,
    0,
    (len >> 8) & 0xff,
    len & 0xff,
    ...events,
  ]);
}

const TWO_BARS = [60, 62, 64, 65, 67, 65, 64, 62];
const THREE_BARS = [...TWO_BARS, 60, 64, 67, 72];

function map(edited: boolean): SheetMap {
  return {
    layout: {
      pages: [{ width: 595, height: 842 }],
      bars: [
        {
          page: 0,
          system: 0,
          box: { x: 50, y: 100, width: 120, height: 80 },
          start: 'none',
          end: 'single',
        },
      ],
      source: 'vector',
    },
    barOfMeasure: [0, 0],
    edited,
    analyser: 1,
  };
}

/** A piece as the library stores it, from a MIDI file read with the settings given. */
async function stored(
  fileName: string,
  pitches: readonly number[],
  settings: LibraryItem['settings'],
  extra: Partial<LibraryItem> = {},
): Promise<LibraryItem & { id: number }> {
  const read = await readScoreBytes(fileName, midi(pitches));
  const notes = pieceNotes({ ...read, title: 'My Study', settings });
  const item: LibraryItem = { ...notes, tags: ['exam', 'warm-up'], addedAt: 1000, ...extra };
  const id = await addLibraryItem(item);
  const saved = await getLibraryItem(id);
  if (!saved) throw new Error('not saved');
  return saved;
}

const row = (id: number | undefined, fileName: string, format: LibraryItem['format'] = 'midi') => ({
  id,
  fileName,
  format,
});

beforeEach(async () => {
  await Promise.all([
    db.library.clear(),
    db.files.clear(),
    db.progress.clear(),
    db.settings.clear(),
  ]);
});

describe('which piece an import updates', () => {
  it('is the one piece with notes whose file has the same name, in any case', () => {
    const rows = [
      row(1, 'Other.mid'),
      row(2, 'Little Study.mid'),
      row(3, 'Little Study.pdf', 'pdf'),
    ];
    expect(pieceToUpdate(rows, 'little study.MID')?.id).toBe(2);
    expect(pieceToUpdate(rows, 'Little Study.mid')?.id).toBe(2);
  });

  it('is none when no piece, or more than one, has that name', () => {
    expect(pieceToUpdate([row(1, 'Other.mid')], 'Little Study.mid')).toBeNull();
    expect(pieceToUpdate([row(1, 'Twice.mid'), row(2, 'twice.mid')], 'Twice.mid')).toBeNull();
    expect(pieceToUpdate([row(undefined, 'Lost.mid')], 'Lost.mid')).toBeNull();
    expect(pieceToUpdate([row(1, '')], '')).toBeNull();
  });

  it('is never a sheet-only piece, which "Add the MIDI or score file" is for', () => {
    expect(pieceToUpdate([row(1, 'Waltz.pdf', 'pdf')], 'Waltz.pdf')).toBeNull();
    // A sheet-only piece of the same name does not stop the piece with notes from being found.
    expect(pieceToUpdate([row(1, 'Waltz.mid'), row(2, 'Waltz.mid', 'pdf')], 'Waltz.mid')?.id).toBe(
      1,
    );
  });
});

describe('the review of an update', () => {
  it('starts from the piece’s saved title and settings, not the file’s', async () => {
    const item = await stored('Study.mid', TWO_BARS, {
      transpose: 2,
      swapHands: true,
      splitPoint: 55,
      baseBpm: 72,
    });
    const fresh = await readScoreBytes('Study v2.mid', midi(THREE_BARS));
    const { pending, target } = updatePending(fresh, item, null);
    expect(pending.title).toBe('My Study');
    expect(pending.settings).toEqual({
      transpose: 2,
      swapHands: true,
      splitPoint: 55,
      baseBpm: 72,
    });
    expect(pending.bytes).toBe(fresh.bytes);
    expect(pending.fileName).toBe('Study v2.mid');
    expect(target).toEqual({ id: item.id, title: 'My Study' });
  });

  it('names the piece’s own sheet music, which stays', async () => {
    const item = await stored(
      'Study.mid',
      TWO_BARS,
      { transpose: 0, swapHands: false },
      { sheet: { fileName: 'Study.pdf', bytes: PDF, addedAt: 5 } },
    );
    const fresh = await readScoreBytes('Study.mid', midi(THREE_BARS));
    expect(updatePending(fresh, item, null).target.sheetName).toBe('Study.pdf');
  });

  it('keeps the bars chosen before when the new file has as many bars', async () => {
    const trim = { from: 1, to: 1 };
    const item = await stored('Study.mid', THREE_BARS, { transpose: 0, swapHands: false, trim });
    expect(item.song.measures).toHaveLength(1);
    const fresh = await readScoreBytes('Study.mid', midi([...THREE_BARS].reverse()));
    const { pending, target } = await prepareUpdate(fresh, item, false);
    expect(pending.settings.trim).toEqual(trim);
    expect(target.droppedTrim).toBeUndefined();
    // Read again, the file has the bars it had.
    const again = await readScoreBytes(item.fileName, item.bytes);
    expect((await prepareUpdate(again, item, true)).pending.settings.trim).toEqual(trim);
  });

  it('drops the bars chosen before, and says so, when the bar count changed', async () => {
    const trim = { from: 0, to: 1 };
    const item = await stored('Study.mid', THREE_BARS, { transpose: 1, swapHands: false, trim });
    const fresh = await readScoreBytes('Study.mid', midi(TWO_BARS));
    const { pending, target } = await prepareUpdate(fresh, item, false);
    expect(pending.settings).toEqual({ transpose: 1, swapHands: false });
    expect(target.droppedTrim).toEqual(trim);
  });

  it('drops them when the same file read again now has other bars there', async () => {
    const trim = { from: 1, to: 1 };
    const item = await stored('Study.mid', THREE_BARS, { transpose: 0, swapHands: false, trim });
    // As an older importer stored it, before it found a pickup bar: the kept bar was numbered 3.
    const [bar] = item.song.measures;
    if (!bar) throw new Error('no bar kept');
    const older = { ...item, song: { ...item.song, measures: [{ ...bar, number: '3' }] } };
    const again = await readScoreBytes(item.fileName, item.bytes);
    const { pending, target } = await prepareUpdate(again, older, true);
    expect(pending.settings.trim).toBeUndefined();
    expect(target.droppedTrim).toEqual(trim);
  });

  it('drops them too when the old bar count cannot be known', async () => {
    const trim = { from: 1, to: 2 };
    const item = await stored('Study.mid', THREE_BARS, { transpose: 0, swapHands: false, trim });
    const fresh = await readScoreBytes('Study.mid', midi(THREE_BARS));
    // The kept file is damaged, so its bars cannot be counted.
    const damaged = { ...item, bytes: new Uint8Array([1, 2, 3]) };
    const { pending, target } = await prepareUpdate(fresh, damaged, false);
    expect(pending.settings.trim).toBeUndefined();
    expect(target.droppedTrim).toEqual(trim);
    expect(updatePending(fresh, item, null).target.droppedTrim).toEqual(trim);
  });
});

describe('saving an update', () => {
  it('keeps the id, date, tags and progress and replaces the notes', async () => {
    const item = await stored('Study.mid', TWO_BARS, { transpose: 0, swapHands: false });
    await recordRun(`library:${item.id}`, 0.8, 30);
    const fresh = await readScoreBytes('Study (corrected).mid', midi(THREE_BARS));
    const { pending } = updatePending(fresh, item, null);
    await replaceNotes(item.id, pieceNotes({ ...pending, title: 'My Study, corrected' }));

    const after = await getLibraryItem(item.id);
    expect(after).toMatchObject({
      id: item.id,
      title: 'My Study, corrected',
      fileName: 'Study (corrected).mid',
      format: 'midi',
      tags: ['exam', 'warm-up'],
      addedAt: 1000,
    });
    expect(after?.bytes).toEqual(midi(THREE_BARS));
    expect(after?.song.notes).toHaveLength(12);
    expect(after?.updatedAt).toBeGreaterThan(0);
    expect(await db.library.count()).toBe(1);
    expect(await db.progress.get(`library:${item.id}`)).toMatchObject({
      bestAccuracy: 0.8,
      runs: 1,
      secondsPractised: 30,
    });
  });

  it('keeps the sheet music: a map the learner corrected stays, any other is made anew', async () => {
    const sheet = { fileName: 'Study.pdf', bytes: PDF, addedAt: 5 };
    const fresh = await readScoreBytes('Study.mid', midi(THREE_BARS));
    for (const edited of [false, true]) {
      const item = await stored(
        'Study.mid',
        TWO_BARS,
        { transpose: 0, swapHands: false },
        { sheet: { ...sheet, map: map(edited) } },
      );
      await replaceNotes(item.id, pieceNotes(updatePending(fresh, item, null).pending));
      const after = await getLibraryItem(item.id);
      expect(after?.sheet).toMatchObject(sheet);
      expect(after?.sheet?.map).toEqual(edited ? map(true) : undefined);
    }
  });

  it('replaces the sheet music with a PDF picked with the new file', async () => {
    const item = await stored(
      'Study.mid',
      TWO_BARS,
      { transpose: 0, swapHands: false },
      { sheet: { fileName: 'Old.pdf', bytes: PDF, addedAt: 5, map: map(true) } },
    );
    const fresh = await readScoreBytes('Study.mid', midi(THREE_BARS));
    const picked = { fileName: 'New.pdf', bytes: new Uint8Array([...PDF, 0x0a]) };
    await replaceNotes(item.id, pieceNotes(updatePending(fresh, item, null).pending), picked);
    const after = await getLibraryItem(item.id);
    expect(after?.sheet?.fileName).toBe('New.pdf');
    expect(after?.sheet?.bytes).toEqual(picked.bytes);
    expect(after?.sheet?.map).toBeUndefined();
  });

  it('keeps the key the piece was moved to under its new file name', async () => {
    const item = await stored('Study.mid', TWO_BARS, { transpose: 0, swapHands: false });
    await savePieceShift(libraryShiftKey(item), -3);
    await savePieceShift(libraryShiftKey({ addedAt: 2000, fileName: 'Other.mid' }), 4);
    const fresh = await readScoreBytes('Study v2.mid', midi(THREE_BARS));
    await replaceNotes(item.id, pieceNotes(updatePending(fresh, item, null).pending));
    const after = await getLibraryItem(item.id);
    if (!after) throw new Error('gone');
    expect(await loadPieceShift(libraryShiftKey(after))).toBe(-3);
    expect(await loadPieceShift(libraryShiftKey(item))).toBe(0);
    expect(await loadPieceShift(libraryShiftKey({ addedAt: 2000, fileName: 'Other.mid' }))).toBe(4);
  });

  it('writes nothing when the piece was deleted while the review was open', async () => {
    const item = await stored('Study.mid', TWO_BARS, { transpose: 0, swapHands: false });
    const fresh = await readScoreBytes('Study.mid', midi(THREE_BARS));
    const { pending } = updatePending(fresh, item, null);
    await db.transaction('rw', db.library, db.files, async () => {
      await db.library.delete(item.id);
      await db.files.delete(item.id);
    });
    const failed = replaceNotes(item.id, pieceNotes(pending));
    await expect(failed).rejects.toBeInstanceOf(MissingPieceError);
    expect(await db.library.count()).toBe(0);
    expect(await db.files.count()).toBe(0);
    expect(saveErrorMessage(await failed.catch((e: unknown) => e))).toBe(
      'This piece is not in your library on this device.',
    );
  });

  it('still gives a sheet-only piece its first notes', async () => {
    const id = await addLibraryItem({
      title: 'Waltz',
      fileName: 'Waltz.pdf',
      format: 'pdf',
      bytes: new Uint8Array(0),
      song: sheetOnlySong('Waltz'),
      settings: { transpose: 0, swapHands: false },
      tags: [],
      addedAt: 7,
      sheet: { fileName: 'Waltz.pdf', bytes: PDF, addedAt: 7 },
    });
    const fresh: Pending = await readScoreBytes('Waltz.mid', midi(TWO_BARS));
    await replaceNotes(id, pieceNotes({ ...fresh, title: 'Waltz' }));
    const after = await getLibraryItem(id);
    expect(after?.format).toBe('midi');
    expect(after?.sheet?.fileName).toBe('Waltz.pdf');
  });
});
