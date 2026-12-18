# 0028 — Sight-reading: notes outside the key and rhythm reading

- **Status:** proposed
- **Date:** 2026-12-18
- **Plan task:** P5-05 (builds on ADR 0015)

## Context

ADR 0015 made sight-reading drills generated in code and written as one MusicXML text, which
Verovio draws and song-model reads into the `Song` the session plays. It left out two things a
reader needs next: notes outside the key signature, and rhythm, since every note was a quarter and
the drill opened in wait mode, which does not judge time.

## Decision

- **Two more choices, in the id only when used.** `DrillOptions` gains `accidentals` (0 only the
  key's, 1 a few, 2 many) and `rhythm` (0 a quarter each, 1 halves, wholes and quarter rests, 2 with
  eighths and dotted halves, 3 with dotted quarters, syncopation, eighth rests and ties over the
  barline), and `tempo` (60, 80 or 100 quarter notes a minute) for a rhythm. The id grows by three
  fields only when an accidental or a rhythm is chosen, and with both off the generator makes
  exactly the calls it made before, so every link to an earlier drill gives the same drill (three
  are pinned in the tests to the MusicXML they gave).
- **Accidentals as a reader expects them.** A note outside the key takes a natural where the key
  has a sharp or flat, else a sharp in a sharp key or C major and a flat in a flat key, never E♯,
  B♯, C♭ or F♭ (those letters take the other sign); in phrases only a note reached by step, so it
  is a chromatic passing or neighbour note. `<alter>` always says how the note sounds, so the song
  is right whatever is drawn; `<accidental>` is written where the note differs from what its line
  (staff and step) has in the bar so far, an accidental holds to the end of its bar, a courtesy
  accidental (cautionary, in brackets) goes on the line's first note in the next bar, and a note held on by a
  tie keeps its sound without a sign and does not change its line. A test reads every bar of many
  drills the way a musician would and requires it to sound as written.
- **Rhythm drills play along at their tempo.** A rhythm is built bar by bar from cells of its level
  and below; pitches are then chosen for the struck notes, phrases still starting and ending on the
  tonic. The tempo is written into the score (a metronome mark). A drill whose id has a rhythm opens
  in play-along mode, after the count-in, at its own tempo (the learner's practice tempo for pieces
  does not scale it), the way the chord and scale drills at a tempo do; it is judged by the
  play-along scorer through the usual `NoteEvent` stream, so MIDI, the microphone and the on-screen
  keys all count. A key played in a rest is an extra note, a note let go early is held too short,
  and the result card says how many were on time, early, late, missed and extra instead of notes a
  minute. A drill without a rhythm waits for each note as before.

## Consequences

- No new screen, scorer or input path: play-along mode, the count-in and the hold judging are the
  ones every piece uses.
- The metronome stays the learner's choice; the count-in gives the tempo.
- Wait mode cannot judge rhythm, so a learner who chooses a rhythm always plays along; one who wants
  to read the pitches of a rhythm at their own pace can switch to wait mode on the practice screen.

## Alternatives considered

- **Judging rhythm in wait mode.** Lost: wait mode stops for each note by design; timing has no
  meaning there.
- **A drill-specific rhythm scorer.** Lost: the play-along scorer already judges on time, early,
  late and missed with windows that widen at slow tempos, and the learner knows its result card.
- **Changing ADR 0015's drill ids.** Lost: links to drills already played would give other drills.
