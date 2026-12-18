// Reading the notation of scores engraved by Verovio in five music fonts (P5-18): the PDF is read
// as the app reads it, the bars are found and matched with the song, and the heads must give back
// the staves, clefs, octave signs and spellings the score was written with. The score is made up
// in notation-score.ts (CC0).
import { describe, expect, it } from 'vitest';
import { songToMusicXml } from '@opentiles/song-model';
import {
  alignSong,
  detectPage,
  layoutFromPages,
  printedHeads,
  readNotation,
  scoreHints,
} from '../src';
import type { PageResult } from '../src';
import { engrave, svgPdf } from './engraved';
import type { MusicFont } from './engraved';
import { BARS, musicXml, songOf } from './notation-score';
import type { Expected } from './notation-score';
import { drawingsOf } from './pdf';

async function read(font: MusicFont, xml = musicXml()) {
  const drawings = await drawingsOf(svgPdf(await engrave(xml, font)));
  let open = false;
  const pages: PageResult[] = drawings.map((d, i) => {
    const r = detectPage(d, i, open);
    open = r.openEnding;
    return r;
  });
  const layout = layoutFromPages(
    drawings.map((drawing, i) => ({ drawing, result: pages[i] as PageResult, source: 'vector' })),
  );
  const { song, expected } = songOf();
  const { barOfMeasure } = alignSong(layout, song);
  return {
    song,
    expected,
    barOfMeasure,
    reading: readNotation(printedHeads(pages), song, barOfMeasure),
  };
}

// Petaluma is left out: its half and whole note heads are 1.4 spaces tall, and the bar
// detection's head test (isNoteHead) takes heads up to 1.35 only.
describe.each<MusicFont>(['Leipzig', 'Bravura', 'Leland', 'Gootville'])(
  'a score engraved in %s',
  (font) => {
    it('gives back every note’s staff, spelling, clef and octave sign', async () => {
      const { song, expected, barOfMeasure, reading } = await read(font);
      expect(barOfMeasure).toEqual(BARS.map((_, i) => i));
      song.notes.forEach((note, i) => {
        const r = reading.notes[i];
        const e = expected[i] as Expected;
        expect(r, `note ${i} (${note.pitch} at ${note.startBeat})`).toBeDefined();
        expect(r?.staff).toBe(e.staff - 1);
        // The written octave, plus the octave sign over it, is the octave the note sounds in.
        expect({
          ...r?.spelling,
          octave: (r?.spelling?.octave ?? 0) + (r?.frame?.ottava ?? 0),
        }).toEqual({
          step: e.written.step,
          alter: e.written.alter ?? 0,
          octave: e.written.octave,
        });
      });
      const clefs = reading.frames.map((f) =>
        f.start.map((s) => `${s.frame?.clef}${s.frame?.ottava ? '8va' : ''}`).join('/'),
      );
      expect(clefs).toEqual(['G/F', 'G/F', 'G/G', 'G/G', 'G/F', 'G8va/F', 'G8va/F', 'G/F']);
      expect(reading.frames.map((f) => f.changes.map((c) => `${c.staff}${c.frame.clef}`))).toEqual([
        [],
        [],
        [],
        ['1F'],
        [],
        [],
        [],
        [],
      ]);
    });
  },
);

describe('hints for engraving the song as the sheet writes it (P5-18)', () => {
  it('give each note its printed staff and spelling, and each bar its clefs', async () => {
    const { song, expected, barOfMeasure, reading } = await read('Leipzig');
    const hints = scoreHints(reading, song, barOfMeasure);
    expect(hints).not.toBeNull();
    song.notes.forEach((note, i) => {
      const e = expected[i] as Expected;
      expect(hints?.notes[note.id], `note ${i}`).toEqual({
        staff: e.staff,
        step: e.written.step,
        alter: e.written.alter ?? 0,
      });
    });
    // The clefs each bar starts with; the octave sign over bars 6 and 7 is not a clef.
    expect(Object.values(hints?.clefs ?? {}).map((c) => `${c[1]}/${c[2]}`)).toEqual([
      'G/F',
      'G/F',
      'G/G',
      'G/G',
      'G/F',
      'G/F',
      'G/F',
      'G/F',
    ]);
  });
});

describe('a score written from the hints (P5-18)', () => {
  // Read the engraved sheet, write the song from what it says, engrave that and read it again:
  // the second print must have the first one's clefs, octave sign and clef change inside a bar.
  it('prints the octave sign and the clef change inside a bar where the sheet has them', async () => {
    const first = await read('Leipzig');
    const hints = scoreHints(first.reading, first.song, first.barOfMeasure);
    if (!hints) throw new Error('no hints');
    expect(hints.octaves).toEqual({ 5: { 1: 1 }, 6: { 1: 1 } });
    expect(hints.changes).toEqual({ 3: [{ staff: 2, beat: 2, clef: 'F', octave: 0 }] });
    const written = songToMusicXml(first.song, hints).xml;
    const again = await read('Leipzig', written);
    expect(again.barOfMeasure).toEqual(BARS.map((_, i) => i));
    // An 8va (sounding an octave up) must not come back as an 8vb.
    const sign = (o: number | undefined) => (o === 1 ? '8va' : o === -1 ? '8vb' : o ? `${o}` : '');
    const clefs = again.reading.frames.map((f) =>
      f.start.map((s) => `${s.frame?.clef}${sign(s.frame?.ottava)}`).join('/'),
    );
    expect(clefs).toEqual(['G/F', 'G/F', 'G/G', 'G/G', 'G/F', 'G8va/F', 'G8va/F', 'G/F']);
    expect(
      again.reading.frames.map((f) => f.changes.map((c) => `${c.staff}${c.frame.clef}`)),
    ).toEqual([[], [], [], ['1F'], [], [], [], []]);
  });
});

describe('a jump no mark shows, on an engraved sheet (P5-14)', () => {
  // The score engraved with every glyph outlined (no text), and its song played as a D.C. al Fine
  // would be: the eight bars, then the first three again. The heads are read from the drawing, not
  // given, so the inferred jump must hold up against real head counts.
  it('maps the measures played again onto the bars they come from', async () => {
    const drawings = await drawingsOf(svgPdf(await engrave(musicXml(), 'Leipzig')));
    let open = false;
    const pages = drawings.map((d, i) => {
      const r = detectPage(d, i, open);
      open = r.openEnding;
      return r;
    });
    const layout = layoutFromPages(
      drawings.map((drawing, i) => ({ drawing, result: pages[i] as PageResult, source: 'vector' })),
    );
    const { song } = songOf();
    const again = [0, 1, 2];
    const extra = again.flatMap((b, k) =>
      song.notes
        .filter((n) => n.measureIndex === b)
        .map((n) => ({
          ...n,
          id: `${n.id}-again`,
          startBeat: n.startBeat + 32 + 4 * k - 4 * b,
          measureIndex: 8 + k,
        })),
    );
    const played = {
      measures: [
        ...song.measures,
        ...again.map((_, k) => ({
          index: 8 + k,
          number: String(9 + k),
          sourceIndex: 8 + k,
          startBeat: 32 + 4 * k,
          lengthBeats: 4,
        })),
      ],
      notes: [...song.notes, ...extra],
    };
    const result = alignSong(layout, played);
    expect(result.barOfMeasure).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2]);
  });
});
