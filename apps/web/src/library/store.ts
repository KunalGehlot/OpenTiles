// Changes to library pieces and their sheet music (ADR 0018). Everything stays in IndexedDB on
// this device; the only way out is the learner's own encrypted backup.
import { db } from '../storage/db';
import type { LibraryItem, SheetAttachment } from '../storage/db';
import {
  deleteLibraryItem,
  getLibraryItem,
  putLibraryItem,
  setLibrarySheet,
} from '../storage/library';
import { libraryShiftKey, movePieceShift } from '../practice/piece-shift';
import { sheetAttachment } from './sheet';
import type { SheetFile } from './sheet';

/** The parts of a piece that come from its MIDI or score file. */
export type PieceNotes = Pick<
  LibraryItem,
  'title' | 'fileName' | 'format' | 'bytes' | 'song' | 'settings'
>;

/** Adds or replaces a piece's PDF. A new PDF has new pages, so any map of the old one goes. */
export async function attachSheet(id: number, file: SheetFile): Promise<void> {
  if (!(await setLibrarySheet(id, sheetAttachment(file)))) throw new Error('No such piece');
}

/** Removes a piece's PDF; the piece and its notes stay. */
export async function removeSheet(id: number): Promise<void> {
  await setLibrarySheet(id, undefined);
}

/**
 * The sheet to keep when a piece's song changes. The map links the old song's measures to bars, so
 * it is dropped and the sheet view makes a new one, unless the learner corrected it: then it is
 * kept for its corrected bars, and the view must re-align it to the new measures.
 */
export function sheetForNewSong(sheet: SheetAttachment): SheetAttachment {
  if (sheet.map?.edited) return sheet;
  const { map: _stale, ...rest } = sheet;
  return rest;
}

/** The piece to change is not in the library (deleted meanwhile, in this tab or another). */
export class MissingPieceError extends Error {
  constructor() {
    super('No such piece');
    this.name = 'MissingPieceError';
  }
}

/**
 * Gives a piece the notes of a MIDI or score file: a sheet-only piece its first ones (ADR 0018), a
 * piece with notes newer ones, or the same file read again by today's importers (P5-13). Its id,
 * date and tags stay, and so does its progress, which is kept under its id: its place in the
 * library and its links stay the same. Its sheet stays as `sheetForNewSong` keeps it, unless a new
 * PDF picked with the file replaces it. Throws a `MissingPieceError`, writing nothing, when the
 * piece is gone.
 */
export async function replaceNotes(
  id: number,
  notes: PieceNotes,
  newSheet?: SheetFile,
): Promise<void> {
  const before = await db.transaction('rw', db.library, db.files, async () => {
    const item = await getLibraryItem(id);
    if (!item) throw new MissingPieceError();
    const { sheet, ...rest } = item;
    const kept = newSheet ? sheetAttachment(newSheet) : sheet && sheetForNewSong(sheet);
    await putLibraryItem({
      ...rest,
      ...notes,
      id,
      // Sync tells the new version apart by this: a file read again keeps its name and size.
      updatedAt: Date.now(),
      ...(kept ? { sheet: kept } : {}),
    });
    return item;
  });
  // The key the learner moved the piece to is remembered by its file name (P5-04).
  await movePieceShift(
    libraryShiftKey(before),
    libraryShiftKey({ addedAt: before.addedAt, fileName: notes.fileName }),
  );
}

/** Deletes a piece, its sheet music (which is part of it) and its progress. */
export async function deletePiece(id: number): Promise<void> {
  await db.transaction('rw', db.library, db.files, db.progress, async () => {
    await deleteLibraryItem(id);
    await db.progress.delete(`library:${id}`);
  });
}
