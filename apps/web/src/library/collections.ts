// The learner's own collections of library pieces (P5-08, ADR 0030): a few names they put pieces
// under ("This week", "Recital"), kept on each piece like its tags, so they go with it into the
// encrypted backup and go when it is deleted. They are never shared: no export, no link and no
// copy leave the device (hard rule 1); a collection is a filter of this device's library. Not the
// Player's collection (`player/collection.ts`), which is the catalogue and the library together.
import { db } from '../storage/db';
import type { LibraryItem } from '../storage/db';

/** The longest name, in characters. */
export const MAX_COLLECTION_NAME = 60;
/** The most collections one piece is in. */
export const MAX_COLLECTIONS_PER_PIECE = 50;

/** A name as it is kept: spaces trimmed and runs of them made one, at most 60 characters. */
export function cleanCollectionName(name: string): string {
  return [...name.trim().replace(/\s+/g, ' ')].slice(0, MAX_COLLECTION_NAME).join('').trim();
}

/**
 * A piece's collections from anything (a backup, an older row): strings only, cleaned, none
 * empty, each once (letter case aside, the first spelling kept), at most 50.
 */
export function cleanCollections(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const v of value) {
    if (typeof v !== 'string') continue;
    const name = cleanCollectionName(v);
    const key = name.toLocaleLowerCase();
    if (name === '' || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
    if (names.length === MAX_COLLECTIONS_PER_PIECE) break;
  }
  return names;
}

/** The collections a piece is in. */
export function collectionsOf(item: Pick<LibraryItem, 'collections'>): string[] {
  return item.collections ?? [];
}

/** Every collection in the library with how many pieces are in it, by name. */
export function collectionNames(
  items: readonly Pick<LibraryItem, 'collections'>[],
): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const name of collectionsOf(item)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/**
 * The name a new collection is kept under: an existing collection's spelling when only the letter
 * case differs, so "recital" joins "Recital" instead of making a second one.
 */
export function spellingFor(name: string, existing: readonly string[]): string {
  const clean = cleanCollectionName(name);
  const key = clean.toLocaleLowerCase();
  return existing.find((e) => e.toLocaleLowerCase() === key) ?? clean;
}

/** Puts a piece in a collection or takes it out. */
export async function setInCollection(id: number, name: string, inside: boolean): Promise<void> {
  await db.transaction('rw', db.library, async () => {
    const row = await db.library.get(id);
    if (!row) return;
    const now = collectionsOf(row);
    const next = inside ? [...now, name] : now.filter((n) => n !== name);
    await db.library.update(id, { collections: cleanCollections(next) });
  });
}

/**
 * Renames a collection on every piece in it. A new name that is already a collection joins the two.
 */
export async function renameCollection(from: string, to: string): Promise<void> {
  const name = cleanCollectionName(to);
  if (name === '' || name === from) return;
  await db.transaction('rw', db.library, async () => {
    const rows = await db.library.toArray();
    for (const row of rows) {
      const names = collectionsOf(row);
      if (row.id === undefined || !names.includes(from)) continue;
      await db.library.update(row.id, {
        collections: cleanCollections(names.map((n) => (n === from ? name : n))),
      });
    }
  });
}

/** Removes a collection from every piece in it; the pieces stay in the library. */
export async function deleteCollection(name: string): Promise<void> {
  await db.transaction('rw', db.library, async () => {
    const rows = await db.library.toArray();
    for (const row of rows) {
      const names = collectionsOf(row);
      if (row.id === undefined || !names.includes(name)) continue;
      await db.library.update(row.id, { collections: names.filter((n) => n !== name) });
    }
  });
}
