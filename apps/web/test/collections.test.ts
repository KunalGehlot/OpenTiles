// The learner's collections of library pieces (P5-08, ADR 0030): names kept on each piece.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Song } from '@opentiles/song-model';
import {
  cleanCollectionName,
  cleanCollections,
  collectionNames,
  deleteCollection,
  isIn,
  joinedTo,
  renameCollection,
  sameCollection,
  setInCollection,
  spellingFor,
} from '../src/library/collections';
import { deletePiece, replaceNotes } from '../src/library/store';
import { db } from '../src/storage/db';
import type { LibraryItem } from '../src/storage/db';
import { addLibraryItem, getLibraryItem } from '../src/storage/library';

function song(title: string): Song {
  return {
    title,
    format: 'midi',
    notes: [],
    measures: [],
    tempos: [{ beat: 0, bpm: 100 }],
    timeSignatures: [],
    keySignatures: [],
    parts: [{ name: 'Piano' }],
    lengthBeats: 0,
    warnings: [],
  };
}

function item(title: string, collections?: string[]): LibraryItem {
  return {
    title,
    fileName: `${title}.mid`,
    format: 'midi',
    bytes: new Uint8Array([1, 2, 3]),
    song: song(title),
    settings: { transpose: 0, swapHands: false },
    tags: [],
    ...(collections ? { collections } : {}),
    addedAt: 1000,
  };
}

const namesOf = async (id: number) => (await getLibraryItem(id))?.collections ?? [];

beforeEach(async () => {
  await Promise.all([db.library.clear(), db.files.clear(), db.progress.clear()]);
});

describe('collection names', () => {
  it('are trimmed, made one space apart and cut at 60 characters', () => {
    expect(cleanCollectionName('  This   week \n')).toBe('This week');
    expect(cleanCollectionName('é'.repeat(70))).toBe('é'.repeat(60));
    expect(cleanCollectionName('   ')).toBe('');
  });

  it('are kept once per piece, letter case aside, and only as text', () => {
    expect(cleanCollections(['Recital', 'recital', ' Recital ', 'Exam', 3, null, ''])).toEqual([
      'Recital',
      'Exam',
    ]);
    expect(cleanCollections('Recital')).toEqual([]);
    expect(cleanCollections(Array.from({ length: 80 }, (_, i) => `c${i}`))).toHaveLength(50);
  });

  it('join an existing collection when only the letter case differs', () => {
    expect(spellingFor(' recital ', ['Exam', 'Recital'])).toBe('Recital');
    expect(spellingFor('New one', ['Exam'])).toBe('New one');
  });

  it('are listed by name with their pieces counted', () => {
    expect(
      collectionNames([
        { collections: ['b', 'A'] },
        { collections: ['A'] },
        {},
        { collections: [] },
      ]),
    ).toEqual([
      { name: 'A', count: 2 },
      { name: 'b', count: 1 },
    ]);
  });
});

describe('one collection, however it is spelt', () => {
  it('folds letter case and Unicode form, not the device’s locale', () => {
    expect(sameCollection('Recital', 'RECITAL')).toBe(true);
    // é as one character and as e with a combining accent.
    expect(sameCollection('Étude', 'E\u0301tude')).toBe(true);
    expect(sameCollection('Istanbul', 'istanbul')).toBe(true);
    expect(cleanCollections(['Étude', 'E\u0301tude'])).toEqual(['Étude']);
    expect(isIn({ collections: ['This Week'] }, 'this week')).toBe(true);
  });

  it('lists a collection spelt two ways once, with both counted', () => {
    expect(collectionNames([{ collections: ['Recital'] }, { collections: ['recital'] }])).toEqual([
      { name: 'Recital', count: 2 },
    ]);
  });

  it('spells names from elsewhere as the collections here', () => {
    expect(joinedTo(['recital', 'New', 'NEW'], ['Recital'])).toEqual(['Recital', 'New']);
  });
});

describe('collections on the device', () => {
  it('keep a new spelling on a rename that changes only the letter case', async () => {
    const a = await addLibraryItem(item('A', ['Recital', 'Exam']));
    const b = await addLibraryItem(item('B', ['recital']));
    await renameCollection('Recital', 'RECITAL');
    expect(await namesOf(a)).toEqual(['RECITAL', 'Exam']);
    expect(await namesOf(b)).toEqual(['RECITAL']);
  });

  it('take every spelling out, and keep nothing when the last one goes', async () => {
    const a = await addLibraryItem(item('A', ['Recital']));
    const b = await addLibraryItem(item('B', ['recital', 'Exam']));
    await deleteCollection('RECITAL');
    expect((await getLibraryItem(a))?.collections).toBeUndefined();
    expect(await namesOf(b)).toEqual(['Exam']);
    await setInCollection(b, 'exam', false);
    expect((await getLibraryItem(b))?.collections).toBeUndefined();
  });

  it('stop at 50 a piece', async () => {
    const id = await addLibraryItem(
      item(
        'Full',
        Array.from({ length: 50 }, (_, i) => `c${i}`),
      ),
    );
    await setInCollection(id, 'One more', true);
    expect(await namesOf(id)).toHaveLength(50);
    expect(await namesOf(id)).not.toContain('One more');
  });

  it('take a piece in and out', async () => {
    const id = await addLibraryItem(item('Gavotte'));
    await setInCollection(id, 'This week', true);
    await setInCollection(id, 'Recital', true);
    await setInCollection(id, 'This week', true);
    expect(await namesOf(id)).toEqual(['This week', 'Recital']);
    await setInCollection(id, 'This week', false);
    expect(await namesOf(id)).toEqual(['Recital']);
    // A piece that is gone is left alone.
    await expect(setInCollection(id + 99, 'Recital', true)).resolves.toBeUndefined();
  });

  it('are renamed on every piece, and a rename onto another collection joins them', async () => {
    const a = await addLibraryItem(item('A', ['Old', 'Keep']));
    const b = await addLibraryItem(item('B', ['Old']));
    const c = await addLibraryItem(item('C', ['Target']));
    await renameCollection('Old', '  New  ');
    expect(await namesOf(a)).toEqual(['New', 'Keep']);
    expect(await namesOf(b)).toEqual(['New']);
    expect(await namesOf(c)).toEqual(['Target']);
    await renameCollection('New', 'Target');
    expect(await namesOf(a)).toEqual(['Target', 'Keep']);
    expect(collectionNames([...(await db.library.toArray())])).toEqual([
      { name: 'Keep', count: 1 },
      { name: 'Target', count: 3 },
    ]);
    // An empty new name changes nothing.
    await renameCollection('Target', '   ');
    expect(await namesOf(c)).toEqual(['Target']);
  });

  it('are deleted from every piece, which stays in the library', async () => {
    const a = await addLibraryItem(item('A', ['Gone', 'Keep']));
    const b = await addLibraryItem(item('B', ['Gone']));
    await deleteCollection('Gone');
    expect(await namesOf(a)).toEqual(['Keep']);
    expect(await namesOf(b)).toEqual([]);
    expect(await db.library.count()).toBe(2);
  });

  it('stay when a piece gets new notes, and go with a piece deleted', async () => {
    const id = await addLibraryItem(item('Minuet', ['Recital']));
    await replaceNotes(id, {
      title: 'Minuet',
      fileName: 'minuet-v2.mid',
      format: 'midi',
      bytes: new Uint8Array([4, 5]),
      song: song('Minuet'),
      settings: { transpose: 0, swapHands: false },
    });
    expect(await namesOf(id)).toEqual(['Recital']);
    expect((await getLibraryItem(id))?.fileName).toBe('minuet-v2.mid');
    await deletePiece(id);
    expect(collectionNames(await db.library.toArray())).toEqual([]);
  });
});
