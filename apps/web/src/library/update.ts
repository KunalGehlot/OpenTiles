// Updating a library piece's notes (P5-13): from a newer file (a MIDI file the learner corrected in
// their notation program, say) or from its own kept file read again by today's importers, which
// keep improving. The review starts from what the learner chose for the piece, since saving
// replaces it; the store keeps the piece's id, date, tags, progress and sheet music.
import type { Measure, Song } from '@opentiles/song-model';
import { applySettings, trimFor } from '../lib/import-settings';
import type { ImportSettings, LibraryItem, LibraryRow } from '../storage/db';
import type { Pending } from './pending';
import { isSheetOnly } from './sheet';

/** The piece the review screen updates, as it names it. */
export interface UpdateTarget {
  id: number;
  title: string;
  /** The piece's own PDF, which stays unless a new one is picked with the file. */
  sheetName?: string;
  /**
   * The bars the piece kept (P1-07, counted from 0), when they could not be kept: they are counted
   * in playback order, so they mean other bars in a file with another number of bars.
   */
  droppedTrim?: { from: number; to: number };
}

const sameName = (name: string) => name.normalize('NFC').toLowerCase();

/**
 * The piece an imported file would update: the one piece with notes whose file has the same name,
 * in any case. None when no piece or several have it, so the app never has to guess; a sheet-only
 * piece is given its notes with "Add the MIDI or score file" instead.
 */
export function pieceToUpdate<R extends Pick<LibraryRow, 'id' | 'fileName' | 'format'>>(
  rows: readonly R[],
  fileName: string,
): (R & { id: number }) | null {
  const name = sameName(fileName);
  if (!name) return null;
  const found = rows.filter(
    (r): r is R & { id: number } =>
      r.id !== undefined && !isSheetOnly(r) && sameName(r.fileName) === name,
  );
  return found.length === 1 ? (found[0] ?? null) : null;
}

/** Every bar of a song as played, before any is left out (P1-07). */
function barsAsPlayed(base: Song, settings: ImportSettings): number {
  const { trim: _all, ...untrimmed } = settings;
  return applySettings(base, untrimmed).measures.length;
}

/**
 * True when two runs of bars are the same bars: the same bars of the source, numbered and as long
 * as before. Trimming keeps these (P1-07), so the stored song still shows which bars it kept.
 */
function sameBars(a: readonly Measure[], b: readonly Measure[]): boolean {
  return (
    a.length === b.length &&
    a.every((m, i) => {
      const o = b[i];
      return (
        o !== undefined &&
        m.sourceIndex === o.sourceIndex &&
        m.number === o.number &&
        Math.abs(m.lengthBeats - o.lengthBeats) < 1e-6
      );
    })
  );
}

/**
 * The review of an update: the file just read, with the piece's title and settings. The bars it
 * kept stay only when the new file has as many bars as the old one (`oldBars`, null when unknown)
 * and they are still the bars the piece kept: an importer that now finds a pickup bar, say, moves
 * every bar by one, and the same file read again then keeps other bars.
 */
export function updatePending(
  fresh: Pending,
  item: LibraryItem & { id: number },
  oldBars: number | null,
): { pending: Pending; target: UpdateTarget } {
  const { trim, ...rest } = item.settings;
  const bars = barsAsPlayed(fresh.base, rest);
  const fits =
    trim && oldBars === bars && trim.to < bars ? trimFor(trim.from, trim.to, bars) : undefined;
  const kept =
    fits &&
    sameBars(applySettings(fresh.base, { ...rest, trim: fits }).measures, item.song.measures)
      ? fits
      : undefined;
  return {
    pending: {
      ...fresh,
      title: item.title,
      settings: kept ? { ...rest, trim: kept } : rest,
    },
    target: {
      id: item.id,
      title: item.title,
      ...(item.sheet ? { sheetName: item.sheet.fileName } : {}),
      ...(trim && !kept ? { droppedTrim: trim } : {}),
    },
  };
}

/**
 * The bars the piece's kept file has as played, read by today's importers; null when they cannot
 * be counted (a recording, which would have to be transcribed again, or a file that no longer
 * reads).
 */
async function keptBars(item: LibraryItem): Promise<number | null> {
  if (item.format === 'audio' || isSheetOnly(item)) return null;
  try {
    const { importAnyScore } = await import('@opentiles/importers');
    return barsAsPlayed(await importAnyScore(item.fileName, item.bytes), item.settings);
  } catch {
    return null;
  }
}

/**
 * `updatePending` for a file just read: `sameFile` when it is the piece's own file read again, which
 * has the bars it had. The stored song cannot tell: it holds only the bars that were kept.
 */
export async function prepareUpdate(
  fresh: Pending,
  item: LibraryItem & { id: number },
  sameFile: boolean,
): Promise<{ pending: Pending; target: UpdateTarget }> {
  const trimmed = item.settings.trim !== undefined;
  const oldBars = !trimmed
    ? null
    : sameFile
      ? barsAsPlayed(fresh.base, item.settings)
      : await keptBars(item);
  return updatePending(fresh, item, oldBars);
}
