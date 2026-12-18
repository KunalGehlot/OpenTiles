// A sheet's reading as hints for engraving its song (P5-18): the staff each note is printed on,
// its spelling, the clefs and octave signs each bar starts with, and the clef changes and octave
// signs inside a bar, so the Score tab can show the music the way the learner's PDF writes it.
// Only for a piano's grand staff (two staves a system), the layout the hints' staff numbers stand
// for.
import type { ScoreHints, Song } from '@opentiles/song-model';
import type { NotationReading } from './notes';

export function scoreHints(
  reading: NotationReading,
  song: Pick<Song, 'notes' | 'measures'>,
  barOfMeasure: readonly (number | null)[],
): ScoreHints | null {
  const staves = new Set(reading.heads.flat().map((h) => h.staves));
  if (staves.size !== 1 || !staves.has(2)) return null;
  const notes: ScoreHints['notes'] = {};
  song.notes.forEach((n, i) => {
    const r = reading.notes[i];
    if (!r) return;
    const staff = r.staff === 0 ? 1 : r.staff === 1 ? 2 : undefined;
    notes[n.id] = {
      ...(staff ? { staff } : {}),
      ...(r.spelling ? { step: r.spelling.step, alter: r.spelling.alter } : {}),
    };
  });
  if (Object.keys(notes).length === 0) return null;
  const clefs: ScoreHints['clefs'] = {};
  const octaves: NonNullable<ScoreHints['octaves']> = {};
  const changes: NonNullable<ScoreHints['changes']> = {};
  song.measures.forEach((_, i) => {
    const bar = barOfMeasure[i];
    if (bar == null) return;
    const frames = reading.frames[bar];
    const [upper, lower] = frames?.start ?? [];
    const bar_: ScoreHints['clefs'][number] = {};
    if (upper?.frame) bar_[1] = upper.frame.clef;
    if (lower?.frame) bar_[2] = lower.frame.clef;
    if (bar_[1] || bar_[2]) clefs[i] = bar_;
    const octave: NonNullable<ScoreHints['octaves']>[number] = {};
    if (upper?.frame?.ottava) octave[1] = upper.frame.ottava;
    if (lower?.frame?.ottava) octave[2] = lower.frame.ottava;
    if (octave[1] || octave[2]) octaves[i] = octave;
    // A change inside the bar happens at the note read under the new frame, at its beat in the
    // bar: the same in every measure the bar is played as.
    const inside: NonNullable<ScoreHints['changes']>[number] = [];
    for (const c of frames?.changes ?? []) {
      const note = c.note === undefined ? undefined : song.notes[c.note];
      const measure = note ? song.measures[note.measureIndex] : undefined;
      if (!note || !measure || (c.staff !== 0 && c.staff !== 1)) continue;
      inside.push({
        staff: c.staff === 0 ? 1 : 2,
        beat: note.startBeat - measure.startBeat,
        clef: c.frame.clef,
        octave: c.frame.ottava,
      });
    }
    if (inside.length > 0) changes[i] = inside;
  });
  return {
    notes,
    clefs,
    ...(Object.keys(octaves).length > 0 ? { octaves } : {}),
    ...(Object.keys(changes).length > 0 ? { changes } : {}),
  };
}
