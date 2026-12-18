# 0027 — Import gaps: jumps and rests from the sheet's text, grace notes, updating a piece

- **Status:** proposed
- **Date:** 2026-12-18
- **Plan task:** P5-14, P5-18, P5-13

## Context

Three gaps were left in the import of a learner's own music (PLAN.md, the queue's "import gaps"):

- **The learner's PDF** (ADR 0018) is matched to a MIDI file that plays the music out. A "D.C. al
  Fine" or "D.S. al Coda" sends the music back, and a multi-bar rest stands for several bars on one
  written bar; the bar map knew neither, so the Sheet view's highlight went wrong after the first
  jump or rest. The bar detection reads only strokes and outlines (`drawingFromOperatorList`), so it
  could not see the words. What an engraver puts in the PDF differs: a spike with a self-made score
  exported by MuseScore 3.2.3 found every word and every music-font sign as real text (the segno as
  SMuFL U+E047, the coda U+E048, even the note heads); the maintainer's own MuseScore PDF (its version not
  recorded) had its music glyphs as outlines, and its words may be outlines too.
- **The Score tab of a MIDI piece follows the PDF** (P5-18), but the hints left out the octave
  signs and clef changes inside a bar that the reading already found, and the score writer had no
  octave signs.
- **MIDI files from notation software carry grace notes** as short notes: MuseScore plays a grace
  note on the beat for about an eighth of it and starts the main note that much later, off the
  grid. The written score showed them as 32nds or triplets, with the main note tied across odd
  values, and three grace notes in twenty notes were enough for the file not to count as notated.
- **Dynamics** were read from MusicXML only (ADR 0025); MuseScore and ABC files have them too.

## Decision

**The sheet reads the page's text, and infers what it cannot read.** The app hands each page's
pdf.js text content to the bar detection (`textsFromTextContent`, `PageDrawing.texts`). Runs on a
line are joined into phrases and read as marks (`readMark`): D.C., D.S. (and Da Capo, Dal Segno)
with "al Fine" or "al Coda", Fine, To Coda, Coda, the segno and coda signs as SMuFL or Unicode, and
a rest's number in plain or SMuFL digits. A jump, Fine or To Coda goes on the bar whose end it is
written over, a segno, coda sign or "Coda" title on the bar it starts. A bar with no notes whose
every staff has a thick bar on its middle line is a multi-bar rest (`SheetBar.rest`: its number, or
0 when the number is an outline). The song model's `playbackOrder` takes optional jump marks (each
jump once, after any repeat on its bar; Fine and To Coda only after a jump that names them; after
the jump no repeats and only the last ending, unless asked, until the To Coda: the coda is new music
and plays its repeats), and only the sheet sets them: the
score importers still warn and play straight through, so no stored or catalogue song changes. The
alignment adds the jump orders with and without repeats after the jump, a move that puts a rest's
bars on its one written bar, and, where the words are outlines, jumps inferred from the song: the
MIDI file is the played order, so its length says how far back a jump goes and where it stops. A
jump the page shows has its missing marks searched; when it shows none and no other order explains
the song's length, the usual shapes are tried (D.C./D.S. al Fine from the last bar, al Coda from a
double barline with the coda right after it). Every shape is estimated in a moment (the first pass, the stretch
played again and the coda read straight against the measures, with sums kept along each diagonal,
and the stretch's ends found by halving), only the best 64 are played out and the best 6 aligned.
An inferred order pays 0.3 of a measure for each mark it assumes, one more when the page shows no
jump at all, is tried only when the bars have head counts, and is taken only if the bars it plays
again match their measures within 8 % on average: a stretch of bars that only looks like music the
sheet lacks is not taken for a jump. The analyser
version goes to 3, so unedited maps are made again; corrected ones are kept.

**The hints carry octave signs and clef changes inside a bar.** `ScoreHints.octaves` gives each
bar's starting sign per staff, `ScoreHints.changes` the changes inside it, at the beat of the note
read under the new frame (not at a position on the page, so it holds in every measure the bar is
played as). The writer prints octave signs as MusicXML octave shifts, keeping the pitches as they
sound: an 8va is `type="down"`, the print shifted down. Hints are checked before use, as they may
come from a backup or another device.

**Grace notes stay notes and are printed as grace notes.** The MIDI importer marks a note
`grace: true` (a new optional `SongNote` field) when, in a file read as notated, a run of notes of
a sixth of a beat or less runs straight into a main note that starts on no division of the beat
(the grace notes' moment pushes it off the grid), while the run starts on a division and the main
note ends near one; longer notes struck with the run in the same hand are held through it. A main
note written on a division (a 32nd, a sextuplet, a Scotch snap) is never taken for one. This was
checked on MuseScore 3.2.3's exports only; another program that writes grace notes another way may
have none found. The
notes keep the time they are played at, so practice and scoring do not change; the writer prints
the run before its main note (one note slashed, several as sixteenths) and writes the main note from
the run's start. An appoggiatura takes half its main note and sounds like two written notes, so it
stays them. A MusicXML file read back from the writer has no grace notes, as with any MusicXML
(the reader skips them), and numbers its notes counting them, which the writer's glyph ids follow.

**MuseScore and ABC dynamics feed the same velocities as MusicXML's** (ADR 0025): MuseScore's
`Dynamic` (with its own playback velocity), hairpin spanners and "cresc."/"dim." staff text; ABC's
`!p!` to `!ffff!`, `!sfz!`, `!fp!` and the `!crescendo(!`/`!<(!` hairpins.

**A learner can update a piece's notes, and nothing else changes.** A piece with notes has an
**Update** button: read its kept file again with today's importers, or choose a newer file (a MIDI
file corrected in the notation program); importing a file whose name matches exactly one piece with
notes offers the same beside adding it as a new piece, which is chosen first: a different file can
share the name (`untitled.mid`), and an update replaces the piece's kept file. The review starts from the
piece's title and import settings, because saving replaces them. `replaceNotes` keeps the piece's
id, date added, tags and progress (all keyed by its id), its PDF through `sheetForNewSong` (an
unedited bar map is made again, a corrected one kept and re-aligned) unless a new PDF is picked
with the file, and moves the remembered key shift to a new file name. The bars kept (P1-07) stay
only if the new song has the same bars, compared by source bar, number and length. A new
`LibraryItem.updatedAt` tells sync, and a restored backup, that the notes changed.

ADR 0020 turned down re-reading stored pieces when the importers improve, because that would change
notes the learner had reviewed and the bar map of their PDF without asking. Updating here is the
learner's own choice, shows the review before anything is saved, and keeps what the earlier
re-reading would have lost.

## Consequences

- MuseScore 3 PDFs get their jumps and rests exactly; outlined words get an inferred jump that the
  song's notes confirm, which can be wrong for a piece whose heads repeat bar for bar (then
  **Adjust bars** corrects it, as before).
- MuseScore 3 PDFs still have no head counts (their heads are text, not outlines): the alignment
  there is by structure only. Reading heads from text is a possible next step.
- A grace note is still a step in wait mode, as it was; only the score changes. Grace notes from a
  played (not notated) MIDI file are not found.
- Old maps are re-analysed once (analyser 3), which costs a moment the next time each piece opens.
- Restoring a backup made before an update adds the old version back as a second piece: backups
  match pieces by file name, date and contents, and an update changes the contents. Nothing is lost.
- The hard-bar marks (P7-29 to P7-33), when they land, are kept by bar index and must be dropped in
  `replaceNotes` when the bars change, as the kept bars are.

## Alternatives considered

- **Only reading marks, no inference.** Lost: engravers that outline every glyph would get nothing,
  and the maintainer's own MuseScore file is one.
- **Playing out every jump shape near the song's length.** Lost: D.S. al Coda alone has three free
  bars; the first version took 33 s and 2 GB for a 600-bar piece with a double barline every four
  bars (measured in review). With the estimates and the halving it takes about 0.4 s there, and
  about 0.1 s for 300 bars, on a fast Mac.
- **Moving the grace note's main note back in the `Song`.** Lost: practice would ask for the grace
  note and its main note together, as a chord.
- **Updating a piece by importing it again as a new one.** Lost: the learner's progress, tags, PDF
  and its corrected bar map stay with the old piece.
- **Dropping grace notes from MIDI songs, as MusicXML import does.** Lost: they sound in the file
  and the learner hears them; MusicXML's grace notes have no duration to keep, a MIDI file's do.
