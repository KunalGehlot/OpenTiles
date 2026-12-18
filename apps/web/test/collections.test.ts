// The learner's collections of library pieces (P5-08, ADR 0030): names kept on each piece.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Song } from '@opentiles/song-model';
import {
  cleanCollectionName,
  cleanCollections,
  collectionNames,
  deleteCollection,
  renameCollection,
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

describe('collections on the device', () => {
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
