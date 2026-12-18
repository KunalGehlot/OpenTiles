# 0030 — Library preview and the learner's collections

- **Status:** proposed
- **Date:** 2026-12-19
- **Plan task:** P5-08

## Context

A learner's library grows to dozens of pieces, imported over months. Its cards show a title, a
format, a date and the tags typed at import; to see what a piece is (its key, how long it takes,
which hands, how far it was practised) the learner had to open it, which loads the practice
screen and, for the Score and Sheet views, the engraver or the PDF. And the library is one list:
there was no way to keep "the pieces for this week" or "the recital" together.

The constraints are the project's hard rules. Library items never leave the device unencrypted
and nothing gives another person or the operator a path to them (hard rules 1 and 3); the only
copy that leaves is the learner's own encrypted backup. The backup format is read by every version
in use, including an iPad app that was installed months ago and not updated: its reader rejects an
entry kind it does not know as a damaged backup (`packages/vault/src/backup.ts`, `parseIndex`).

Tags exist already: free words typed in the import review, searched by the library's search box,
and not editable after import. "Collection" is not a word the app shows anywhere; in the code the
Player's `player/collection.ts` calls the catalogue and the library together its collection.

## Decision

**A preview before opening.** Each library card has **Preview**, which opens a modal dialog with
the piece's key, time signature, opening tempo, bars, length at its tempo, hands, range in the
learner's note names, a picture of its notes (the overview strip's marks, drawn as SVG), its sheet
music, tags and collections, the learner's best result and when they last practised it, and
Practise and Listen. It is built from the song the library row already holds and the progress
record, so it parses nothing and loads no engraver, PDF reader or sound. Escape or Close returns
the focus to the Preview button. A file that names no mode gets both keys its signature could be
("C major or A minor"); a sheet-only piece, whose song is a placeholder, shows no key, time,
tempo or length. Only library pieces have it; catalogue pieces have their own
cards with levels and composers.

**Collections are names kept on each piece, like its tags.** `LibraryItem.collections` is a list
of names (absent when there are none), cleaned wherever it comes from: text only, one Unicode form
(NFC), trimmed, spaces made single, at most 60 characters, each once per piece, at most 50 a piece.
Names that differ only in letter case or Unicode form are one collection everywhere, compared
without the device's locale so every device agrees: on a piece, in the list, and when one is
shown, renamed or deleted; names from a backup or a synced piece take the spelling of the
collection already on the device.
`apps/web/src/library/collections.ts` holds the rules and the three changes (put in or take out,
rename across every piece, delete from every piece); the Library page derives the list of
collections from its rows.

- **In the backup** they ride in each piece's encrypted record, so no new entry kind is needed and
  older versions restore the pieces and ignore the field; the record keeps its id mapping as it
  is. Restoring onto a piece already on the device joins the backup's collections to its own, so
  a collection taken off a piece since that backup comes back on it.
- New notes for a piece (P5-13) keep its collections; deleting a piece removes it from them.
- Sync (not live yet, P3-03) carries them with the piece and counts a change of them as a change
  of the piece. Names arriving take this device's spelling, so a rename that changes only the
  letter case on another device does not reach this one; when sync goes live the newest spelling
  could win instead.
- Not indexed, so no database version is needed: the library is read whole.

**The Library page.** Once a collection exists, a row above the pieces shows **All pieces** or one
collection, with how many pieces each has; the one shown can be renamed (a name already used joins
the two) or deleted (its pieces stay). The choice is the page's own state, not part of the address,
so no link names a collection; when the collection shown is gone (its last piece taken out or
deleted) the page goes back to the whole library. Each card has a **Collections** panel (named
for its piece) with a box per collection and a field for a new one; a name that differs from an
existing one only in letter case joins it. A box shows its new state at once while the database
catches up, and the database's state again if the write changed nothing. The focus stays in the
row after a rename or a delete, and moves to it when a card leaves the shown collection.

**Nothing leaves the device.** There is no export, share, copy or link of a collection, and its
names, like titles, appear only on this device and inside the encrypted backup (the backup test
checks a collection's name is not in the file in the clear).

## Consequences

- A piece can be judged before it is opened, at no cost: the preview reads what the Library page
  has already loaded.
- Collections cost one optional field and need no migration; backups made now restore in older
  versions without the collections, and older backups restore here with none.
- A collection exists while a piece is in it: there are no empty collections, and the pieces in
  one are listed in the library's order (newest first), not an order of their own. A set list
  with its own order would need a record of its own and a new backup entry; that is left until a
  learner asks for it.
- Tags and collections overlap: both are names on a piece. Tags describe the piece and are typed
  at import (composer, style, source); collections are the learner's own groups, changed at any
  time from the card and used to show part of the library. If learners use one for the other, the
  two could become one later; the data allows it (both are lists of names on the piece).
- The end-to-end tests check the preview's facts and that it loads nothing heavy, collections from
  making one to deleting it, and the library with Large print at ⅓ width in three languages.

## Alternatives considered

- **Collections in a table of their own** (an id, a name, an ordered list of pieces). Empty
  collections and an order would come free, but the backup would need a new entry kind, which
  older readers refuse as damaged, or a settings entry, which restore only fills where the device
  has none and whose piece ids would need remapping; deleting a piece would have to clean the table.
- **Editable tags with a filter row.** Tags are typed at import for searching, often several
  descriptive words a piece; a row of every tag grows long, and the learner's own groups would mix
  with the file's descriptions.
- **A preview that engraves the first line.** It would show notation, but it loads Verovio
  (about 8 MB) for a glance and takes a moment per piece; the note picture is instant and shows
  the shape of the piece.
- **The collection shown in the address** (`#/library?collection=…`). A link would name a
  collection, and a copied link is a path out of the device for the name.
