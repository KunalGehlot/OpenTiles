import { describe, expect, it } from 'vitest';
import { ImportError } from '../src/errors';
import { importScore } from '../src/import';
import { midiToSong, parseMidiFile, pickupBeats } from '../src/midi';
import { looksNotated } from '../src/quantise';
import {
  midiFile,
  midiTrack,
  notatedMidi,
  noteOff,
  noteOn,
  program,
  tempoEvent,
  timeSignatureEvent,
  trackName,
  domParser,
} from './fixtures';
import { parseMusicXml } from '../src/musicxml';
import { songToMusicXml } from '../src/musicxml-writer';
import type { WrittenNote } from './fixtures';

const PPQ = 480;

describe('MIDI import', () => {
  it('parses notes, tempo and names', () => {
    const track = midiTrack([
      trackName('Little Tune'),
      tempoEvent(0, 100),
      noteOn(0, 60),
      noteOff(PPQ, 60),
      noteOn(PPQ, 62),
      noteOff(2 * PPQ, 62),
    ]);
    const file = parseMidiFile(midiFile([track]));
    expect(file.notes).toHaveLength(2);
    expect(file.tempos[0]?.bpm).toBeCloseTo(100, 1);
    expect(file.trackNames[0]).toBe('Little Tune');
  });

  it('treats note-on with velocity 0 as note-off', () => {
    const track = midiTrack([noteOn(0, 64), { tick: PPQ, data: [0x90, 64, 0] }]);
    const song = midiToSong(midiFile([track]));
    expect(song.notes[0]?.durationBeats).toBe(1);
  });

  it('splits two tracks by average pitch and quantises loose timing', () => {
    const jitter = [0, 7, -5, 9]; // ticks; at 120 bpm 480 PPQ one tick ≈ 1 ms
    const right = midiTrack(
      jitter
        .map((j, i) => noteOn(i * PPQ + Math.max(0, j), 72 + i))
        .concat(jitter.map((_, i) => noteOff((i + 1) * PPQ - 10, 72 + i))),
    );
    const left = midiTrack([noteOn(3, 48), noteOff(4 * PPQ, 48)]);
    const song = midiToSong(midiFile([left, right]));
    const rh = song.notes.filter((n) => n.hand === 'right');
    expect(rh.map((n) => n.startBeat)).toEqual([0, 1, 2, 3]);
    expect(song.notes.find((n) => n.pitch === 48)?.hand).toBe('left');
    expect(song.measures).toHaveLength(1);
  });

  it('keeps fine rhythms when the playing needs them', () => {
    // Sixteenth notes at 60 bpm: 250 ms apart, so a quarter or eighth grid would be > 30 ms off.
    const events = [0, 1, 2, 3].flatMap((i) => [
      noteOn((i * PPQ) / 4, 60 + i),
      noteOff(((i + 1) * PPQ) / 4, 60 + i),
    ]);
    const song = midiToSong(midiFile([midiTrack([tempoEvent(0, 60), ...events])]));
    expect(song.notes.map((n) => n.startBeat)).toEqual([0, 0.25, 0.5, 0.75]);
  });

  it('drops drums and non-piano instruments unless asked', () => {
    const t = midiTrack([
      program(0, 40, 1),
      noteOn(0, 60),
      noteOff(PPQ, 60),
      noteOn(0, 70, 80, 1),
      noteOff(PPQ, 70, 1),
      noteOn(0, 36, 80, 9),
      noteOff(PPQ, 36, 9),
    ]);
    const bytes = midiFile([t]);
    expect(midiToSong(bytes).notes.map((n) => n.pitch)).toEqual([60]);
    expect(midiToSong(bytes, { keepAllInstruments: true }).notes).toHaveLength(3);
  });

  it('is picked by importScore from the file header', () => {
    const song = importScore('song.bin', midiFile([midiTrack([noteOn(0, 60), noteOff(PPQ, 60)])]));
    expect(song.format).toBe('midi');
    expect(song.title).toBe('song');
  });

  it('keeps the written rhythm of a file from notation software, whatever the tempo', () => {
    // Mostly quarters and eighths, with a few triplets, 32nds and a dotted rhythm: well under 5 %
    // of the notes, which the 95 % rule would snap to the common grid. Tempo changes: a fast
    // start, a ritardando and a fermata, as notation software writes them.
    const written: WrittenNote[] = [];
    for (let beat = 0; beat < 32; beat++) {
      written.push({ pitch: 48 + (beat % 5), start: beat, value: 1, track: 1 });
      if (beat === 5) {
        for (let k = 0; k < 3; k++)
          written.push({ pitch: 72 + k, start: beat + k / 3, value: 1 / 3 });
      } else if (beat === 9) {
        for (let k = 0; k < 8; k++)
          written.push({ pitch: 70 + k, start: beat + k / 8, value: 1 / 8 });
      } else if (beat === 13) {
        written.push(
          { pitch: 76, start: beat, value: 0.75 },
          { pitch: 77, start: beat + 0.75, value: 0.25 },
        );
      } else {
        written.push(
          { pitch: 72, start: beat, value: 0.5 },
          { pitch: 74, start: beat + 0.5, value: 0.5 },
        );
      }
    }
    const bytes = notatedMidi(written, {
      tempos: [
        [0, 200],
        [20, 150],
        [22, 110],
        [24, 70],
        [26, 30],
        [27, 200],
      ],
    });
    expect(looksNotated(parseMidiFile(bytes).notes, 480)).toBe(true);
    const song = midiToSong(bytes);
    const got = song.notes.map(
      (n) => `${n.pitch}@${n.startBeat.toFixed(4)}+${n.durationBeats.toFixed(4)}`,
    );
    const want = written
      .map((n) => ({ ...n }))
      .sort((a, b) => a.start - b.start || a.pitch - b.pitch)
      .map((n) => `${n.pitch}@${n.start.toFixed(4)}+${n.value.toFixed(4)}`);
    expect(got).toEqual(want);
  });

  it('plays a rolled chord as one chord, and restores notes that sound full length', () => {
    const bytes = notatedMidi(
      [
        { pitch: 60, start: 0, value: 2 },
        { pitch: 64, start: 0, value: 2, rollTicks: 24 },
        { pitch: 67, start: 0, value: 2, rollTicks: 48 },
        { pitch: 72, start: 2, value: 1.5 },
        { pitch: 71, start: 3.5, value: 0.5 },
        // An accompaniment, so most onsets are on the beat as in a real export.
        ...Array.from({ length: 24 }, (_, i) => ({
          pitch: 36,
          start: i / 2,
          value: 0.5,
          track: 1,
        })),
      ],
      { gate: 1 },
    );
    const song = midiToSong(bytes);
    const rh = song.notes.filter((n) => n.pitch > 36);
    expect(rh.map((n) => [n.pitch, n.startBeat, n.durationBeats])).toEqual([
      [60, 0, 2],
      [64, 0, 2],
      [67, 0, 2],
      [72, 2, 1.5],
      [71, 3.5, 0.5],
    ]);
  });

  it('tells notation exports from played files', () => {
    const exact = Array.from({ length: 40 }, (_, i) => ({ startTick: i * 240 }));
    const played = exact.map((n, i) => ({ startTick: n.startTick + ((i * 7) % 13) - 6 }));
    expect(looksNotated(exact, 480)).toBe(true);
    expect(looksNotated(played, 480)).toBe(false);
  });

  it('keeps one key and time signature per change when every track repeats them', () => {
    const bytes = notatedMidi(
      [
        { pitch: 60, start: 0, value: 4 },
        { pitch: 48, start: 0, value: 4, track: 1 },
        { pitch: 62, start: 8, value: 4 },
      ],
      {
        keys: [
          [0, -2],
          [8, 0],
        ],
        times: [
          [0, 4, 4],
          [0, 4, 4],
          [8, 3, 4],
        ],
      },
    );
    const song = midiToSong(bytes);
    expect(song.keySignatures.map((k) => [k.beat, k.fifths])).toEqual([
      [0, -2],
      [8, 0],
    ]);
    expect(song.timeSignatures.map((t) => [t.beat, t.numerator])).toEqual([
      [0, 4],
      [8, 3],
    ]);
  });

  it('finds a pickup bar from key and time changes on later barlines', () => {
    // 4/4 with a one-beat pickup: a quarter, then bars of half notes, a key change on the barline
    // of bar 3 (beat 1 + 8) and a change to 3/4 on bar 5 (beat 1 + 16).
    const notes: WrittenNote[] = [{ pitch: 67, start: 0, value: 1 }];
    for (let b = 1; b < 21; b += 2) notes.push({ pitch: 72, start: b, value: 2 });
    for (let b = 1; b < 21; b += 4) notes.push({ pitch: 48, start: b, value: 4, track: 1 });
    const song = midiToSong(
      notatedMidi(notes, {
        keys: [
          [0, 0],
          [9, 2],
        ],
        times: [
          [0, 4, 4],
          [17, 3, 4],
        ],
      }),
    );
    expect(song.measures.slice(0, 3).map((m) => [m.number, m.startBeat, m.lengthBeats])).toEqual([
      ['0', 0, 1],
      ['1', 1, 4],
      ['2', 5, 4],
    ]);
    expect(song.measures.find((m) => m.startBeat === 17)?.lengthBeats).toBe(3);
    // Without such a change, or with changes on barlines counted from the start, there is none.
    expect(pickupBeats([{ beat: 0, numerator: 4, denominator: 4 }], [])).toBe(0);
    expect(
      pickupBeats(
        [{ beat: 0, numerator: 4, denominator: 4 }],
        [
          { beat: 0, fifths: 0 },
          { beat: 8, fifths: 2 },
        ],
      ),
    ).toBe(0);
    // Changes at different places in the bar are not a pickup either.
    expect(
      pickupBeats(
        [
          { beat: 0, numerator: 4, denominator: 4 },
          { beat: 18, numerator: 3, denominator: 4 },
        ],
        [{ beat: 9, fifths: 2 }],
      ),
    ).toBe(0);
  });
});

describe('MIDI parser on real-file structures', () => {
  const notesOf = (track: number[]) =>
    parseMidiFile(midiFile([track])).notes.map((n) => [n.channel, n.pitch, n.startTick, n.endTick]);

  it('skips sysex messages, including a GM reset before the first note and an escape', () => {
    const plain = [noteOn(0, 60), noteOff(PPQ, 60), noteOn(PPQ, 64), noteOff(2 * PPQ, 64)];
    const withSysex = midiTrack([
      // GM System On, as many sequencers write it first.
      { tick: 0, data: [0xf0, 0x05, 0x7e, 0x7f, 0x09, 0x01, 0xf7] },
      ...plain,
      // An escaped sysex continuation between the notes.
      { tick: PPQ, data: [0xf7, 0x02, 0x43, 0x10] },
    ]);
    expect(notesOf(withSysex)).toEqual(notesOf(midiTrack(plain)));
    expect(notesOf(withSysex)).toEqual([
      [0, 60, 0, PPQ],
      [0, 64, PPQ, 2 * PPQ],
    ]);
  });

  it('reads running status', () => {
    // Note-on C, then D and both releases with the status byte left out.
    const bytes = [0x00, 0x90, 60, 80, 0x00, 62, 70, 0x83, 0x60, 60, 0, 0x00, 62, 0];
    const file = parseMidiFile(midiFile([[...bytes, 0x00, 0xff, 0x2f, 0x00]]));
    expect(file.notes.map((n) => [n.pitch, n.velocity, n.startTick, n.endTick])).toEqual([
      [60, 80, 0, PPQ],
      [62, 70, 0, PPQ],
    ]);
  });

  it('does not carry running status across a meta or sysex event', () => {
    // C on and off, a text meta event, then a data pair with no status byte: malformed, because
    // meta and sysex events cancel running status. The track stops there; earlier notes stay.
    const bytes = [
      0x00, 0x90, 60, 80, 0x60, 0x80, 60, 0, 0x00, 0xff, 0x01, 0x01, 0x78, 0x00, 62, 80, 0x00, 0x80,
      62, 0,
    ];
    const file = parseMidiFile(midiFile([[...bytes, 0x00, 0xff, 0x2f, 0x00]]));
    expect(file.notes.map((n) => n.pitch)).toEqual([60]);
    expect(file.warnings?.join(' ')).toMatch(/running status/);
    const sysex = [0x00, 0x90, 60, 80, 0x60, 0x80, 60, 0, 0x00, 0xf0, 0x01, 0xf7, 0x00, 62, 80];
    const f2 = parseMidiFile(midiFile([[...sysex, 0x00, 0xff, 0x2f, 0x00]]));
    expect(f2.notes.map((n) => n.pitch)).toEqual([60]);
    // Other tracks of the file still play.
    const good = midiTrack([noteOn(0, 72), noteOff(PPQ, 72)]);
    const f3 = parseMidiFile(midiFile([[...bytes, 0x00, 0xff, 0x2f, 0x00], good]));
    expect(f3.notes.map((n) => n.pitch).sort()).toEqual([60, 72]);
    // A status byte after the meta event is fine, and so is running status within a run of notes.
    const ok = [0x00, 0x90, 60, 80, 0x00, 0xff, 0x01, 0x01, 0x78, 0x00, 0x90, 62, 80, 0x60, 62, 0];
    const f4 = parseMidiFile(midiFile([[...ok, 0x00, 0xff, 0x2f, 0x00]]));
    expect(f4.notes).toHaveLength(2);
    expect(f4.warnings ?? []).toEqual([]);
  });

  it('pairs overlapping strikes of one key first in, first out', () => {
    // A re-strike before the release: the first release ends the first strike.
    const track = midiTrack([
      noteOn(0, 60, 90),
      noteOn(240, 60, 50),
      noteOff(480, 60),
      noteOff(960, 60),
    ]);
    expect(
      parseMidiFile(midiFile([track])).notes.map((n) => [n.velocity, n.startTick, n.endTick]),
    ).toEqual([
      [90, 0, 480],
      [50, 240, 960],
    ]);
  });

  it('keeps the same key on two channels apart', () => {
    const track = midiTrack([
      noteOn(0, 60, 80, 0),
      noteOn(240, 60, 80, 1),
      noteOff(480, 60, 1),
      noteOff(960, 60, 0),
    ]);
    expect(notesOf(track)).toEqual([
      [1, 60, 240, 480],
      [0, 60, 0, 960],
    ]);
  });

  it('ends a note that is never released at the end of its track', () => {
    const track = midiTrack([
      noteOn(0, 60),
      noteOn(PPQ, 64),
      noteOff(2 * PPQ, 64),
      // A text event marks the end of the music, well after the last release.
      { tick: 4 * PPQ, data: [0xff, 0x01, 3, 0x65, 0x6e, 0x64] },
    ]);
    expect(notesOf(track)).toEqual([
      [0, 64, PPQ, 2 * PPQ],
      [0, 60, 0, 4 * PPQ],
    ]);
  });

  it('refuses SMPTE timing with a message', () => {
    // 25 frames per second (0xE7 = -25), 40 ticks per frame.
    const bytes = midiFile([midiTrack([noteOn(0, 60), noteOff(40, 60)])], 0xe728);
    expect(() => parseMidiFile(bytes)).toThrow(ImportError);
    expect(() => parseMidiFile(bytes)).toThrow(/SMPTE/);
  });
});

describe('grace notes from notation software (P5-13)', () => {
  // As MuseScore exports them: the grace note on the beat for an eighth of the beat or so, and the
  // main note after it, starting off the grid and ending where it is written to end. Self-made.
  const ppq = 480;
  const upper: [number, number, number][] = [
    // Bar 1: C5, an acciaccatura E5 before D5 on beat 2, E5, F5.
    [72, 0, 479],
    [76, 480, 541],
    [74, 542, 958],
    [76, 960, 1439],
    [77, 1440, 1919],
    // Bar 2: G5, then A5 and G5 as two eighths (an appoggiatura sounds just like them), F5,
    // then two real 32nds before beat 4's E5.
    [79, 1920, 2399],
    [81, 2400, 2639],
    [79, 2640, 2879],
    [77, 2880, 3299],
    [76, 3300, 3329],
    [74, 3330, 3359],
    [76, 3360, 3839],
    // Bar 3: D5, two grace notes C5 D5 before E5 on beat 2, D5, C5.
    [74, 3840, 4319],
    [72, 4320, 4381],
    [74, 4382, 4443],
    [76, 4444, 4798],
    [74, 4800, 5279],
    [72, 5280, 5759],
    // Bar 4: four quarters.
    [72, 5760, 6239],
    [72, 6240, 6719],
    [72, 6720, 7199],
    [72, 7200, 7679],
  ];
  const lower: [number, number, number][] = [0, 1, 2, 3].map((b) => [
    48,
    b * 1920,
    b * 1920 + 1919,
  ]);
  const file = () =>
    midiFile(
      [
        midiTrack([
          tempoEvent(0, 100),
          timeSignatureEvent(0, 4, 4),
          ...upper.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)]),
        ]),
        midiTrack(lower.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)])),
      ],
      ppq,
    );

  it('marks the grace notes and nothing else, and still reads the file as notated', () => {
    const song = midiToSong(file());
    const graces = song.notes.filter((n) => n.grace);
    expect(graces.map((n) => n.pitch)).toEqual([76, 72, 74]);
    expect(graces[0]?.startBeat).toBe(1);
    expect(graces[1]?.startBeat).toBe(9);
    expect(graces[2]?.startBeat).toBeCloseTo(4382 / ppq, 1);
    // The notes keep the time they are played at; the 32nds and the eighths stay notes.
    const main = song.notes.find((n) => n.pitch === 74 && n.startBeat > 1 && n.startBeat < 2);
    expect(main?.grace).toBeUndefined();
    expect(main?.startBeat).toBeCloseTo(542 / ppq, 1);
    expect(song.notes.filter((n) => n.startBeat >= 4 && n.startBeat < 8 && n.grace)).toEqual([]);
    // Read as notated: bar 2's 32nds keep their exact place.
    expect(song.notes.find((n) => n.startBeat === 3300 / ppq)?.durationBeats).toBe(30 / ppq);
  });

  it('writes them as grace notes, with the main note where it is written', () => {
    const song = midiToSong(file());
    const { xml, song: written } = songToMusicXml(song);
    const bars = xml.split('<measure ').slice(1);
    const upper = (b: number) => (bars[b] ?? '').split('<backup>')[0] ?? '';
    const doc = domParser.parseFromString(xml, 'application/xml');
    // The upper staff's notes of a bar: "g" for a grace note, then the note and its duration.
    const notes = (b: number) =>
      [...(doc.getElementsByTagName('measure')[b]?.getElementsByTagName('note') ?? [])]
        .filter((n) => n.getElementsByTagName('staff')[0]?.textContent === '1')
        .map((n) => {
          const grace = n.getElementsByTagName('grace').length > 0;
          const step = n.getElementsByTagName('step')[0]?.textContent ?? '';
          const octave = n.getElementsByTagName('octave')[0]?.textContent ?? '';
          const duration = n.getElementsByTagName('duration')[0]?.textContent;
          return `${grace ? 'g' : ''}${step}${octave}${duration ? `:${duration}` : ''}`;
        });
    // Bar 1: C, a slashed grace E before D, and D a whole beat long from beat 2.
    expect(notes(0)).toEqual(['C5:96', 'gE5', 'D5:96', 'E5:96', 'F5:96']);
    expect(upper(0)).toContain('<grace slash="yes"/>');
    // Bar 3: two grace notes before E.
    expect(notes(2)).toEqual(['D5:96', 'gC5', 'gD5', 'E5:96', 'D5:96', 'C5:96']);
    // Read back, grace notes take no time (as in any MusicXML) and the main note is on its beat.
    const read = parseMusicXml(xml, { domParser });
    expect(
      read.notes.some((n) => n.pitch === 74 && n.startBeat === 1 && n.durationBeats === 1),
    ).toBe(true);
    expect(read.notes.length).toBe(song.notes.length - 3);
    // Each grace note links to its own glyph, numbered in the bar as the reader numbers notes.
    const grace = written.notes.find((n) => n.grace && n.pitch === 76);
    expect(grace?.sourceRefs).toEqual(['p0-m0-n1']);
    const d5 = written.notes.find((n) => n.pitch === 74 && n.startBeat > 1 && n.startBeat < 2);
    expect(d5?.sourceRefs).toEqual(['p0-m0-n2']);
    expect(read.notes.find((n) => n.pitch === 74 && n.startBeat === 1)?.sourceRefs).toEqual([
      'p0-m0-n2',
    ]);
  });

  it('leaves a Scotch snap as the two notes it is', () => {
    // A 16th on the beat and a dotted eighth after it, held almost to the end as MuseScore does.
    const notes: [number, number, number][] = [];
    for (let beat = 0; beat < 16; beat++) {
      const t = beat * ppq;
      if (beat % 2 === 0) notes.push([72, t, t + 119], [74, t + 120, t + 479]);
      else notes.push([76, t, t + 479]);
    }
    const song = midiToSong(
      midiFile([midiTrack(notes.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)]))], ppq),
    );
    expect(song.notes.filter((n) => n.grace)).toEqual([]);
    expect(song.notes.find((n) => n.pitch === 74)?.startBeat).toBe(0.25);
  });

  it('finds no grace notes in a file someone played', () => {
    // Onsets off the grid, and a short note running straight into an off-grid one now and then.
    const notes: [number, number, number][] = [];
    let t = 7;
    for (let k = 0; k < 40; k++) {
      const length = k % 5 === 0 ? 61 : 400 + ((k * 37) % 90);
      notes.push([60 + (k % 12), t, t + length]);
      t += length + (k % 5 === 0 ? 1 : 23 + (k % 7));
    }
    const song = midiToSong(
      midiFile([midiTrack(notes.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)]))], ppq),
    );
    expect(song.notes.some((n) => n.grace)).toBe(false);
  });

  it.each([
    ['a 32nd and a dotted 16th', 60, 180],
    ['a 32nd and a double-dotted eighth', 60, 420],
    ['a sextuplet 16th and a triplet eighth', 80, 160],
  ])('leaves %s as written notes', (_name, short, long) => {
    const notes: [number, number, number][] = [];
    for (let beat = 0; beat < 16; beat++) {
      const t = beat * ppq;
      notes.push([72, t, t + short - 1], [74, t + short, t + short + long - 1]);
      if (short + long < ppq) notes.push([76, t + short + long, t + ppq - 1]);
    }
    const song = midiToSong(
      midiFile([midiTrack(notes.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)]))], ppq),
    );
    expect(song.notes.filter((n) => n.grace)).toEqual([]);
  });

  it('finds a grace note while the same hand holds a longer note', () => {
    // A4 struck with the grace E5 and held while it leads into D5 on beat 2, MuseScore's way.
    const notes: [number, number, number][] = [
      ...upper.filter(([, on]) => on >= 1920),
      [72, 0, 479],
      [69, 480, 1439],
      [76, 480, 541],
      [74, 542, 958],
      [76, 960, 1439],
      [77, 1440, 1919],
    ];
    const song = midiToSong(
      midiFile(
        [
          midiTrack([
            tempoEvent(0, 100),
            timeSignatureEvent(0, 4, 4),
            ...notes.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)]),
          ]),
          midiTrack(lower.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)])),
        ],
        ppq,
      ),
    );
    expect(song.notes.filter((n) => n.grace && n.startBeat === 1).map((n) => n.pitch)).toEqual([
      76,
    ]);
  });

  it('writes a grace note before its own main note, not before a note held from the beat', () => {
    // G5 held for half a bar from beat 2; the grace B♭4 leads into E5, which starts after it.
    const notes: [number, number, number][] = [
      [72, 0, 479],
      [79, 480, 1439],
      [70, 480, 541],
      [76, 542, 958],
      [77, 960, 1439],
      [76, 1440, 1919],
      ...upper.filter(([, on]) => on >= 1920),
    ];
    const song = midiToSong(
      midiFile(
        [
          midiTrack([
            tempoEvent(0, 100),
            timeSignatureEvent(0, 4, 4),
            ...notes.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)]),
          ]),
          midiTrack(lower.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)])),
        ],
        ppq,
      ),
    );
    expect(song.notes.filter((n) => n.grace && n.startBeat < 4).map((n) => n.pitch)).toEqual([70]);
    const doc = domParser.parseFromString(songToMusicXml(song).xml, 'application/xml');
    const bar1 = [...(doc.getElementsByTagName('measure')[0]?.getElementsByTagName('note') ?? [])];
    const names = bar1.map(
      (n) =>
        `${n.getElementsByTagName('grace').length ? 'g' : ''}${n.getElementsByTagName('step')[0]?.textContent}${n.getElementsByTagName('octave')[0]?.textContent}`,
    );
    // The grace B♭ comes right before E5, and E5 is written on beat 2, a whole beat.
    const at = names.indexOf('gB4');
    expect(names[at + 1]).toBe('E5');
    const e5 = bar1[at + 1];
    expect(e5?.getElementsByTagName('duration')[0]?.textContent).toBe('96');
  });

  it('writes a grace note’s accidental into the bar, so a later natural shows', () => {
    // An F♯ grace before G on beat 2, then F natural on beat 4 of the same bar.
    const notes: [number, number, number][] = [
      [72, 0, 479],
      [78, 480, 541],
      [79, 542, 958],
      [76, 960, 1439],
      [77, 1440, 1919],
      ...upper.filter(([, on]) => on >= 1920),
    ];
    const song = midiToSong(
      midiFile(
        [
          midiTrack([
            tempoEvent(0, 100),
            timeSignatureEvent(0, 4, 4),
            ...notes.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)]),
          ]),
          midiTrack(lower.flatMap(([p, on, off]) => [noteOn(on, p), noteOff(off, p)])),
        ],
        ppq,
      ),
    );
    const doc = domParser.parseFromString(songToMusicXml(song).xml, 'application/xml');
    const bar1 = [...(doc.getElementsByTagName('measure')[0]?.getElementsByTagName('note') ?? [])];
    const f = (alter: string) =>
      bar1.find(
        (n) =>
          n.getElementsByTagName('step')[0]?.textContent === 'F' &&
          (n.getElementsByTagName('alter')[0]?.textContent ?? '0') === alter,
      );
    expect(f('1')?.getElementsByTagName('accidental')[0]?.textContent).toBe('sharp');
    expect(f('0')?.getElementsByTagName('accidental')[0]?.textContent).toBe('natural');
  });
});
