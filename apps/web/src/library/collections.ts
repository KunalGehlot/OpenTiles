// The learner's own collections of library pieces (P5-08, ADR 0030): a few names they put pieces
// under ("This week", "Recital"), kept on each piece like its tags, so they go with it into the
// encrypted backup and go when it is deleted. They are never shared: no export, no link and no
// copy leave the device (hard rule 1); a collection is a filter of this device's library. Not the
// Player's collection (`player/collection.ts`), which is the catalogue and the library together.
//
// Names that differ only in letter case or Unicode form ("Recital", "recital") are one collection
// everywhere: on a piece, in the list, and when one is shown, renamed or deleted.
import { db } from '../storage/db';
import type { LibraryItem } from '../storage/db';

/** The longest name, in characters. */
export const MAX_COLLECTION_NAME = 60;
/** The most collections one piece is in. */
export const MAX_COLLECTIONS_PER_PIECE = 50;

/** A name as it is kept: one Unicode form, spaces trimmed and made single, at most 60 characters. */
export function cleanCollectionName(name: string): string {
  return [...name.normalize('NFC').trim().replace(/\s+/g, ' ')]
    .slice(0, MAX_COLLECTION_NAME)
    .join('')
    .trim();
}

/** What two names have to share to be one collection; not the device's locale, the same everywhere. */
export function collectionKey(name: string): string {
  return cleanCollectionName(name).toLowerCase();
}

/** Whether two names are one collection. */
export function sameCollection(a: string, b: string): boolean {
  return collectionKey(a) === collectionKey(b);
}

/**
 * A piece's collections from anything (a backup, an older row): strings only, cleaned, none
 * empty, each once (the first spelling kept), at most 50.
 */
export function cleanCollections(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const v of value) {
    if (typeof v !== 'string') continue;
    const name = cleanCollectionName(v);
    const key = name.toLowerCase();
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

/** Whether a piece is in a collection. */
export function isIn(item: Pick<LibraryItem, 'collections'>, name: string): boolean {
  return collectionsOf(item).some((n) => sameCollection(n, name));
}

/**
 * Every collection in the library with how many pieces are in it, by name. A collection spelt in
 * two ways (from a backup, say) is listed once, under the spelling met first.
 */
export function collectionNames(
  items: readonly Pick<LibraryItem, 'collections'>[],
): { name: string; count: number }[] {
  const byKey = new Map<string, { name: string; count: number }>();
  for (const item of items) {
    for (const name of collectionsOf(item)) {
      const key = collectionKey(name);
      const entry = byKey.get(key);
      if (entry) entry.count += 1;
      else byKey.set(key, { name, count: 1 });
    }
  }
  return [...byKey.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

/**
 * The name a new collection is kept under: an existing collection's spelling when only the letter
 * case or the Unicode form differs, so "recital" joins "Recital" instead of making a second one.
 */
export function spellingFor(name: string, existing: readonly string[]): string {
  const clean = cleanCollectionName(name);
  return existing.find((e) => sameCollection(e, clean)) ?? clean;
}

/** The names as a row keeps them: absent when there are none. */
function stored(names: string[]): string[] | undefined {
  const clean = cleanCollections(names);
  return clean.length > 0 ? clean : undefined;
}

/** Puts a piece in a collection or takes it out. */
export async function setInCollection(id: number, name: string, inside: boolean): Promise<void> {
  await db.transaction('rw', db.library, async () => {
    const row = await db.library.get(id);
    if (!row) return;
    const now = collectionsOf(row);
    const next = inside ? [...now, name] : now.filter((n) => !sameCollection(n, name));
    await db.library.update(id, { collections: stored(next) });
  });
}

/**
 * Renames a collection on every piece in it. A new name that is already a collection joins the
 * two; a new spelling of the same name (letter case) is kept as the new spelling.
 */
export async function renameCollection(from: string, to: string): Promise<void> {
  const name = cleanCollectionName(to);
  if (name === '' || name === from) return;
  await db.transaction('rw', db.library, async () => {
    const rows = await db.library.toArray();
    for (const row of rows) {
      if (row.id === undefined || !isIn(row, from)) continue;
      // In the old one's place; a piece in both keeps one.
      const renamed = collectionsOf(row).map((n) => (sameCollection(n, from) ? name : n));
      await db.library.update(row.id, { collections: stored(renamed) });
    }
  });
}

/** Removes a collection from every piece in it; the pieces stay in the library. */
export async function deleteCollection(name: string): Promise<void> {
  await db.transaction('rw', db.library, async () => {
    const rows = await db.library.toArray();
    for (const row of rows) {
      if (row.id === undefined || !isIn(row, name)) continue;
      await db.library.update(row.id, {
        collections: stored(collectionsOf(row).filter((n) => !sameCollection(n, name))),
      });
    }
  });
}

/**
 * Names arriving from elsewhere (a backup, a synced piece), spelt as the collections already on
 * this device where they are the same, so they join them.
 */
export function joinedTo(incoming: readonly string[], existing: readonly string[]): string[] {
  return cleanCollections(incoming.map((n) => spellingFor(n, existing)));
}
