// MusicXML as notation programs export it: tempo marks after bar 1 and inside bars, divisions
// that change mid-piece, ties over several bar lines, cue and grace notes. Fixtures are generated
// in code (self-made, CC0).
import { describe, expect, it } from 'vitest';
import { parseMusicXml } from '../src/musicxml';
import { TempoMap } from '../src/tempo';
import { trimMeasures } from '../src/transform';
import { attrs, domParser, note, score, tempo } from './fixtures';

const parse = (xml: string) => parseMusicXml(xml, { domParser });
const q = (step: string, octave = 4, extra: Partial<Parameters<typeof note>[0]> = {}) =>
  note({ step, octave, duration: 1, ...extra });
const notes = (xml: string) => parse(xml).notes.map((n) => [n.pitch, n.startBeat, n.durationBeats]);

/** A tempo mark written only as a metronome mark, with no `<sound>` (Finale, some Sibelius). */
const metronomeOnly = (bpm: number, unit = 'quarter', dotted = false) =>
  `<direction placement="above"><direction-type><metronome><beat-unit>${unit}</beat-unit>${
    dotted ? '<beat-unit-dot/>' : ''
  }<per-minute>${bpm}</per-minute></metronome></direction-type></direction>`;
/** A tempo given only by the sound (a "rit." or "a tempo" in words, as MuseScore writes it). */
const soundOnly = (bpm: number, words = 'a tempo') =>
  `<direction placement="above"><direction-type><words>${words}</words></direction-type><sound tempo="${bpm}"/></direction>`;

describe('MusicXML tempo changes', () => {
  it('reads a metronome direction in the middle of bar 2', () => {
    const song = parse(
      score([
        [
          { attributes: attrs({ divisions: 1, beats: 4 }), content: tempo(60) + q('C').repeat(4) },
          { content: q('C') + q('D') + tempo(120) + q('E') + q('F') },
        ],
      ]),
    );
    expect(song.tempos).toEqual([
      { beat: 0, bpm: 60 },
      { beat: 6, bpm: 120 },
    ]);
    expect(new TempoMap(song.tempos).beatToSeconds(7)).toBeCloseTo(6.5, 9);
    // The tempo is never baked into the notes: they stay on the beat axis.
    expect(song.notes.map((n) => n.startBeat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('reads tempo marks written as a metronome only, or as a sound only, after bar 1', () => {
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 2, beats: 2 }),
            content: tempo(100) + q('C', 4, { duration: 4 }),
          },
          { content: metronomeOnly(80) + q('D', 4, { duration: 4 }) },
          {
            content:
              q('E', 4, { duration: 1 }) + soundOnly(90, 'rit.') + q('F', 4, { duration: 3 }),
          },
          // A dotted-half metronome mark means three quarter beats per click.
          { content: metronomeOnly(40, 'half', true) + q('G', 4, { duration: 4 }) },
        ],
      ]),
    );
    expect(song.tempos).toEqual([
      { beat: 0, bpm: 100 },
      { beat: 2, bpm: 80 },
      { beat: 4.5, bpm: 90 },
      { beat: 6, bpm: 120 },
    ]);
  });

  it('reads a bare sound tempo in the middle of a bar', () => {
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 1, beats: 4 }),
            content: tempo(60) + q('C') + q('D') + '<sound tempo="30"/>' + q('E') + q('F'),
          },
        ],
      ]),
    );
    expect(song.tempos).toEqual([
      { beat: 0, bpm: 60 },
      { beat: 2, bpm: 30 },
    ]);
    expect(new TempoMap(song.tempos).beatToSeconds(3)).toBeCloseTo(4, 9);
  });

  it('places a tempo mark written after a backup on the voice position', () => {
    // Exporters often write the direction after the lower voice has backed up to the bar start.
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 1, beats: 4 }),
            content:
              tempo(60) +
              q('C', 5, { duration: 4 }) +
              '<backup><duration>4</duration></backup>' +
              q('C', 3, { duration: 2, voice: 2 }) +
              tempo(90) +
              q('G', 3, { duration: 2, voice: 2 }),
          },
        ],
      ]),
    );
    expect(song.tempos).toEqual([
      { beat: 0, bpm: 60 },
      { beat: 2, bpm: 90 },
    ]);
  });

  it('keeps one tempo change when every part carries the same mark, and repeats it with the bar', () => {
    const bars = (withTempo: boolean) => [
      {
        attributes: attrs({ divisions: 1, beats: 2 }),
        left: '<repeat direction="forward"/>',
        content: (withTempo ? tempo(60) : '') + q('C') + q('D'),
      },
      {
        right: '<repeat direction="backward"/>',
        content: q('E') + (withTempo ? tempo(120) : '') + q('F'),
      },
    ];
    const song = parse(score([bars(true), bars(true)]));
    // Bars 1 2 1 2: the 60 at the repeat's start comes back on the second pass.
    expect(song.tempos).toEqual([
      { beat: 0, bpm: 60 },
      { beat: 3, bpm: 120 },
      { beat: 4, bpm: 60 },
      { beat: 7, bpm: 120 },
    ]);
  });

  it('keeps the tempo list in order with no repeats when two parts mark two changes in a bar', () => {
    const bar = [
      {
        attributes: attrs({ divisions: 1, beats: 4 }),
        content: tempo(60) + q('C') + q('D') + tempo(120) + q('E') + q('F'),
      },
    ];
    const song = parse(score([bar, bar]));
    expect(song.tempos).toEqual([
      { beat: 0, bpm: 60 },
      { beat: 2, bpm: 120 },
    ]);
  });

  it('sorts tempo marks of a bar by position when a later voice carries the earlier one', () => {
    // Voice 1 marks beat 3; voice 2, written after a backup, marks beat 1.
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 1, beats: 4 }),
            content: tempo(90) + q('C', 5, { duration: 4 }),
          },
          {
            content:
              q('C', 5, { duration: 3 }) +
              tempo(120) +
              q('D', 5) +
              '<backup><duration>4</duration></backup>' +
              q('C', 3, { voice: 2 }) +
              tempo(60) +
              q('D', 3, { duration: 3, voice: 2 }),
          },
          { content: q('E', 5, { duration: 4 }) },
        ],
      ]),
    );
    expect(song.tempos).toEqual([
      { beat: 0, bpm: 90 },
      { beat: 5, bpm: 60 },
      { beat: 7, bpm: 120 },
    ]);
    // Trimming to bar 3 starts it at the tempo in force there.
    expect(trimMeasures(song, 2, 2).tempos).toEqual([{ beat: 0, bpm: 120 }]);
  });
});

describe('MusicXML divisions', () => {
  it('rescales durations when divisions change mid-piece', () => {
    expect(
      notes(
        score([
          [
            { attributes: attrs({ divisions: 1, beats: 4 }), content: q('C').repeat(4) },
            {
              attributes: attrs({ divisions: 4 }),
              content:
                q('D', 4, { duration: 4 }) +
                q('E', 4, { duration: 2 }) +
                q('F', 4, { duration: 2 }) +
                q('G', 4, { duration: 8 }),
            },
            // Back to one division: a quarter is 1 again.
            { attributes: attrs({ divisions: 1 }), content: q('A', 4, { duration: 4 }) },
          ],
        ]),
      ),
    ).toEqual([
      [60, 0, 1],
      [60, 1, 1],
      [60, 2, 1],
      [60, 3, 1],
      [62, 4, 1],
      [64, 5, 0.5],
      [65, 5.5, 0.5],
      [67, 6, 2],
      [69, 8, 4],
    ]);
  });

  it('rescales backup and forward with the new divisions', () => {
    expect(
      notes(
        score([
          [
            { attributes: attrs({ divisions: 1, beats: 2 }), content: q('C', 5, { duration: 2 }) },
            {
              attributes: attrs({ divisions: 8 }),
              content:
                q('D', 5, { duration: 16 }) +
                '<backup><duration>12</duration></backup>' +
                '<forward><duration>4</duration></forward>' +
                q('D', 3, { duration: 8, voice: 2 }),
            },
          ],
        ]),
      ),
    ).toEqual([
      [72, 0, 2],
      [74, 2, 2],
      [50, 3, 1],
    ]);
  });
});

describe('MusicXML ties', () => {
  it('keeps a note tied over two bar lines as one note', () => {
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 1, beats: 2 }),
            content: q('C', 5, { duration: 2, tie: ['start'] }),
          },
          { content: q('C', 5, { duration: 2, tie: ['stop', 'start'] }) },
          { content: q('C', 5, { duration: 2, tie: ['stop'] }) },
        ],
      ]),
    );
    expect(song.notes.map((n) => [n.pitch, n.startBeat, n.durationBeats])).toEqual([[72, 0, 6]]);
    expect(song.notes[0]?.sourceRefs).toHaveLength(3);
  });

  it('keeps a four-note tie chain inside and across bars as one note, next to a re-struck key', () => {
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 2, beats: 3 }),
            content:
              q('E', 4, { duration: 2 }) +
              q('G', 4, { duration: 2, tie: ['start'] }) +
              q('G', 4, { duration: 1, tie: ['stop', 'start'] }) +
              q('G', 4, { duration: 1, tie: ['stop', 'start'] }),
          },
          { content: q('G', 4, { duration: 2, tie: ['stop'] }) + q('G', 4, { duration: 4 }) },
        ],
      ]),
    );
    expect(song.notes.map((n) => [n.pitch, n.startBeat, n.durationBeats])).toEqual([
      [64, 0, 1],
      [67, 1, 3],
      // The untied G after the chain is struck again.
      [67, 4, 2],
    ]);
  });
});

describe('MusicXML cue and grace notes', () => {
  // MusicXML 4.0 <cue> and <note>: a cue note is silent, with no playback, but unlike a grace
  // note it has a <duration>, so it occupies its voice and the next note starts after it.
  const cue = (step: string, duration: number) =>
    `<note><cue/><pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration><voice>1</voice><type size="cue">quarter</type></note>`;
  const cueChord = (step: string, duration: number) =>
    `<note><cue/><chord/><pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration><voice>1</voice></note>`;
  // A grace note takes no time, even when an exporter writes a <duration> on it.
  const graceWithDuration = (step: string) =>
    `<note><grace slash="yes"/><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice></note>`;

  it('lets a cue note take its time without asking for it to be played', () => {
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 1, beats: 4 }),
            content: cue('E', 1) + q('C') + cue('G', 1) + cueChord('B', 1) + q('D'),
          },
        ],
      ]),
    );
    expect(song.notes.map((n) => [n.pitch, n.startBeat, n.durationBeats])).toEqual([
      [60, 1, 1],
      [62, 3, 1],
    ]);
    expect(song.measures[0]?.lengthBeats).toBe(4);
  });

  it('gives a pickup bar of cue notes their length, with nothing to play', () => {
    const song = parse(
      score([
        [
          {
            implicit: true,
            number: '0',
            attributes: attrs({ divisions: 2, beats: 3 }),
            content: cue('E', 1) + cue('F', 1),
          },
          { number: '1', content: q('C', 4, { duration: 2 }) },
        ],
      ]),
    );
    expect(song.measures.map((m) => [m.number, m.startBeat, m.lengthBeats])).toEqual([
      ['0', 0, 1],
      ['1', 1, 3],
    ]);
    expect(song.notes.map((n) => [n.pitch, n.startBeat])).toEqual([[60, 1]]);
  });

  it('skips a grace note with a duration and does not move on', () => {
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 1, beats: 2 }),
            content: q('C') + graceWithDuration('E') + q('D'),
          },
        ],
      ]),
    );
    expect(song.notes.map((n) => [n.pitch, n.startBeat])).toEqual([
      [60, 0],
      [62, 1],
    ]);
  });
});

describe('MusicXML repeats and jumps', () => {
  it('plays a section as often as its backward repeat says', () => {
    const song = parse(
      score([
        [
          {
            attributes: attrs({ divisions: 1, beats: 1 }),
            left: '<repeat direction="forward"/>',
            content: q('C'),
          },
          { right: '<repeat direction="backward" times="3"/>', content: q('D') },
          { content: q('E') },
        ],
      ]),
    );
    expect(song.notes.map((n) => n.pitch)).toEqual([60, 62, 60, 62, 60, 62, 64]);
  });

  it('warns that D.C. and D.S. jumps are played straight through', () => {
    const song = parse(
      score([
        [
          { attributes: attrs({ divisions: 1, beats: 1 }), content: tempo(60) + q('C') },
          { content: q('D') + '<sound dacapo="yes"/>' },
        ],
      ]),
    );
    expect(song.notes.map((n) => n.pitch)).toEqual([60, 62]);
    expect(song.warnings).toEqual([expect.stringMatching(/D\.C\., D\.S\./)]);
  });
});
