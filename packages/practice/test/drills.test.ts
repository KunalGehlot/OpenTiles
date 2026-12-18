// Sight-reading drills (P5-05): the generator, and the MusicXML it writes read back by song-model's
// parser, which is how the app turns a drill into a Song for the same score Verovio draws.
import { DOMParser } from '@xmldom/xmldom';
import { parseMusicXml, TempoMap } from '@opentiles/song-model';
import type { Song } from '@opentiles/song-model';
import { describe, expect, it } from 'vitest';
import {
  DRILL_DEFAULTS,
  drillId,
  generateDrill,
  normaliseDrillOptions,
  outsideAlter,
  parseDrillId,
  PlayAlongScorer,
  seededRandom,
  stepPitch,
  stepXml,
} from '../src';
import type { DrillOptions } from '../src';

const opts = (o: Partial<DrillOptions>): DrillOptions => ({ ...DRILL_DEFAULTS, ...o });
type DomParser = NonNullable<Parameters<typeof parseMusicXml>[1]>['domParser'];
const read = (xml: string): Song =>
  parseMusicXml(xml, { domParser: new DOMParser() as unknown as DomParser });

describe('drills from before accidentals and rhythms (P5-05)', () => {
  /** FNV-1a of a text: enough to tell one drill's MusicXML from another's. */
  const fnv = (text: string) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(16);
  };
  // The MusicXML these links gave before (taken from the generator before the change; the same
  // texts had SHA-256 6cee9385…, ff96acce…, 69be27af…): a link to an old drill gives that drill.
  it.each([
    ['treble.0.1.notes.8.12345', '4eb475d2', 5092],
    ['both.-2.3.phrases.8.777', '5be6c52', 9331],
    ['bass.3.2.notes.4.4242', '66cf2678', 2940],
  ])('%s is written as it was', (id, hash, length) => {
    const d = generateDrill(parseDrillId(id));
    expect(d.musicxml.length).toBe(length);
    expect(fnv(d.musicxml)).toBe(hash);
    expect(drillId(d.options)).toBe(id);
  });
});

describe('drill generator', () => {
  it('repeats a drill exactly from its seed, and changes with another seed', () => {
    const xml = (seed: number) => generateDrill(opts({ seed })).musicxml;
    expect(xml(7)).toBe(xml(7));
    expect(xml(7)).not.toBe(xml(8));
    const r = seededRandom(1);
    for (let i = 0; i < 100; i++) {
      const x = r();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('writes staff steps as MusicXML pitches and as MIDI pitches in the key', () => {
    expect(stepXml(28, 0)).toEqual({ step: 'C', octave: 4, alter: 0 }); // middle C
    expect(stepXml(27, 0)).toEqual({ step: 'B', octave: 3, alter: 0 });
    expect(stepXml(31, 1)).toEqual({ step: 'F', octave: 4, alter: 1 });
    expect(stepXml(34, -2)).toEqual({ step: 'B', octave: 4, alter: -1 });
    expect(stepPitch(28, 0)).toBe(60);
    expect(stepPitch(31, 1)).toBe(66); // F in G major is F♯
    expect(stepPitch(34, -1)).toBe(70); // B in F major is B♭
    expect(stepPitch(30, -3)).toBe(63); // E in E♭ major is E♭
  });

  it('keeps every note in the range of its clef and level, a quarter each', () => {
    for (const clef of ['treble', 'bass'] as const) {
      for (const level of [1, 2, 3] as const) {
        for (const kind of ['notes', 'phrases'] as const) {
          const d = generateDrill(opts({ clef, level, kind, seed: level * 31 }));
          expect(d.notes).toHaveLength(32);
          const steps = d.notes.map((n) => n.step);
          const [lo, hi] = {
            treble: { 1: [28, 32], 2: [28, 39], 3: [26, 42] },
            bass: { 1: [24, 28], 2: [16, 28], 3: [14, 30] },
          }[clef][level];
          expect(Math.min(...steps)).toBeGreaterThanOrEqual(lo ?? 0);
          expect(Math.max(...steps)).toBeLessThanOrEqual(hi ?? 99);
        }
      }
    }
  });

  it('never plays the same single note twice in a row, and moves mostly by step in phrases', () => {
    const single = generateDrill(opts({ level: 2, seed: 5 })).notes;
    for (let i = 1; i < single.length; i++) expect(single[i]?.step).not.toBe(single[i - 1]?.step);
    const phrase = generateDrill(opts({ level: 2, kind: 'phrases', seed: 5 })).notes;
    const moves = phrase.slice(1).map((n, i) => Math.abs(n.step - (phrase[i]?.step ?? 0)));
    const small = moves.filter((m) => m <= 2).length;
    expect(small / moves.length).toBeGreaterThan(0.7);
  });

  it('reads back as the same pitches, in the right hand for treble and the left for bass', () => {
    for (const fifths of [-3, -2, -1, 0, 1, 2, 3]) {
      for (const clef of ['treble', 'bass', 'both'] as const) {
        const d = generateDrill(opts({ clef, fifths, level: 3, seed: 100 + fifths }));
        const song = read(d.musicxml);
        const notes = [...song.notes].sort((a, b) => a.startBeat - b.startBeat);
        expect(notes.map((n) => n.pitch)).toEqual(d.notes.map((n) => n.pitch));
        expect(notes.map((n) => n.hand)).toEqual(
          d.notes.map((n) => (n.clef === 'bass' ? 'left' : 'right')),
        );
        expect(notes.map((n) => n.startBeat)).toEqual(d.notes.map((_, i) => i));
        expect(song.keySignatures[0]?.fifths ?? 0).toBe(fifths);
        expect(song.measures).toHaveLength(8);
      }
    }
  });

  it('writes a name under each note when asked, and hides the rests of the other staff', () => {
    const d = generateDrill(opts({ clef: 'both', seed: 3 }), (n) => `n${n.pitch}<&>`);
    const names = [...d.musicxml.matchAll(/<text>([^<]*)<\/text>/g)].map((m) => m[1]);
    // Written staff by staff within each bar, so compare them in order of pitch.
    expect(names.sort()).toEqual(d.notes.map((n) => `n${n.pitch}&lt;&amp;&gt;`).sort());
    expect(generateDrill(opts({ seed: 3 })).musicxml).not.toContain('<lyric');
    expect(d.musicxml.match(/<note print-object="no"><rest\/>/g)).toHaveLength(32);
    // The names never break the file: the notes read back the same.
    expect(read(d.musicxml).notes).toHaveLength(32);
  });

  it('turns options into a short id and back, and keeps bad values in bounds', () => {
    const o = opts({ clef: 'both', fifths: -2, level: 3, kind: 'phrases', bars: 4, seed: 99 });
    expect(drillId(o)).toBe('both.-2.3.phrases.4.99');
    expect(parseDrillId(drillId(o))).toEqual(o);
    expect(parseDrillId('x.9.7.y.0.-5')).toEqual({
      clef: 'treble',
      fifths: 3,
      level: 3,
      kind: 'notes',
      bars: 1,
      seed: 0,
      accidentals: 0,
      rhythm: 0,
      tempo: 60,
    });
    // With accidentals or a rhythm the id says them, and the tempo.
    const r = opts({ accidentals: 1, rhythm: 2, tempo: 80, seed: 5 });
    expect(drillId(r)).toBe('treble.0.1.notes.8.5.1.2.80');
    expect(parseDrillId(drillId(r))).toEqual(r);
    expect(parseDrillId('treble.0.1.notes.8.5.9.9.77')).toMatchObject({
      accidentals: 2,
      rhythm: 3,
      tempo: 60,
    });
    expect(normaliseDrillOptions({})).toEqual(DRILL_DEFAULTS);
  });
});

describe('notes outside the key (P5-05)', () => {
  const KEY_SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const KEY_FLATS = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
  const inKey = (step: string, fifths: number) =>
    fifths > 0 && KEY_SHARPS.slice(0, fifths).includes(step)
      ? 1
      : fifths < 0 && KEY_FLATS.slice(0, -fifths).includes(step)
        ? -1
        : 0;
  const ALTER: Record<string, number> = { sharp: 1, flat: -1, natural: 0 };

  /**
   * Reads each bar as a musician would: an accidental holds for its line to the end of the bar,
   * a tied note keeps its sound, the key signature does the rest. Returns what is read where it
   * differs from the note's written alteration, and the courtesy accidentals found.
   */
  function readAsWritten(xml: string, fifths: number) {
    const wrong: string[] = [];
    let courtesy = 0;
    for (const bar of xml.split('<measure ').slice(1)) {
      const state = new Map<string, number>();
      for (const note of bar.split('<note>').slice(1)) {
        const step = /<step>(\w)<\/step>/.exec(note)?.[1];
        if (!step) continue;
        const octave = /<octave>(\d)<\/octave>/.exec(note)?.[1];
        const staff = /<staff>(\d)<\/staff>/.exec(note)?.[1];
        const alter = Number(/<alter>(-?\d)<\/alter>/.exec(note)?.[1] ?? 0);
        const line = `${staff}:${step}${octave}`;
        const shown = /<accidental( cautionary="yes" parentheses="yes")?>(\w+)<\/accidental>/.exec(
          note,
        );
        if (shown?.[1]) courtesy += 1;
        if (note.includes('<tie type="stop"/>')) continue;
        const read = shown
          ? (ALTER[shown[2] ?? ''] ?? 0)
          : (state.get(line) ?? inKey(step, fifths));
        if (read !== alter) wrong.push(`${line}: written ${alter}, read ${read}`);
        state.set(line, read);
      }
    }
    return { wrong, courtesy };
  }

  it('spells notes outside the key without E♯, B♯, C♭ or F♭', () => {
    for (let fifths = -3; fifths <= 3; fifths++) {
      for (let letter = 0; letter < 7; letter++) {
        const alter = outsideAlter(letter, fifths);
        expect([-1, 0, 1]).toContain(alter);
        const name = 'CDEFGAB'[letter];
        expect(`${name}${alter}`).not.toMatch(/^(E1|B1|C-1|F-1)$/);
      }
    }
  });

  it('writes every accidental so that the bar reads as the notes sound', () => {
    let courtesy = 0;
    let altered = 0;
    for (const kind of ['notes', 'phrases'] as const) {
      for (const rhythm of [0, 3] as const) {
        for (let fifths = -3; fifths <= 3; fifths++) {
          for (let seed = 1; seed <= 12; seed++) {
            const o = opts({ clef: 'both', fifths, level: 3, kind, accidentals: 2, rhythm, seed });
            const d = generateDrill(o);
            const result = readAsWritten(d.musicxml, fifths);
            expect(result.wrong, `${drillId(d.options)}`).toEqual([]);
            courtesy += result.courtesy;
            altered += d.notes.filter(
              (n) => n.alter !== inKey('CDEFGAB'[n.step % 7] ?? 'C', fifths),
            ).length;
            // And the song the app plays has the notes the drill says.
            expect(
              read(d.musicxml)
                .notes.map((n) => n.pitch)
                .sort(),
            ).toEqual(d.notes.map((n) => n.pitch).sort());
          }
        }
      }
    }
    expect(altered).toBeGreaterThan(100);
    expect(courtesy).toBeGreaterThan(10);
  });

  it('never puts the same key twice in a row under two spellings', () => {
    for (let fifths = -3; fifths <= 3; fifths++) {
      for (let seed = 1; seed <= 200; seed++) {
        const notes = generateDrill(opts({ fifths, level: 2, accidentals: 2, seed })).notes;
        notes.forEach((n, i) => {
          const before = notes[i - 1];
          if (before && before.step !== n.step)
            expect(n.pitch, `${fifths} ${seed}`).not.toBe(before.pitch);
        });
      }
    }
  });

  it('gives an accidentals drill without a rhythm one link whatever tempo was saved', () => {
    const a = drillId(normaliseDrillOptions({ ...DRILL_DEFAULTS, accidentals: 1, tempo: 80 }));
    const b = drillId(normaliseDrillOptions({ ...DRILL_DEFAULTS, accidentals: 1, tempo: 100 }));
    expect(a).toBe(b);
    expect(a.endsWith('.1.0.60')).toBe(true);
  });

  it('keeps a drill in the key when asked to, and alters about one note in three when many', () => {
    const count = (accidentals: 0 | 1 | 2) =>
      Array.from({ length: 20 }, (_, seed) => generateDrill(opts({ accidentals, seed: seed + 1 })))
        .flatMap((d) => d.notes)
        .filter((n) => n.alter !== 0).length;
    expect(count(0)).toBe(0);
    expect(count(1)).toBeGreaterThan(40);
    expect(count(1)).toBeLessThan(160);
    expect(count(2)).toBeGreaterThan(count(1));
  });
});

describe('rhythms (P5-05)', () => {
  const durations = (xml: string) =>
    xml
      .split('<measure ')
      .slice(1)
      .map((bar) =>
        (bar.split('<backup>')[0] ?? '')
          .split('<note')
          .slice(1)
          .reduce(
            (sum, note) => sum + Number(/<duration>(\d+)<\/duration>/.exec(note)?.[1] ?? 0),
            0,
          ),
      );

  it('fills every bar, on both staves, at every level', () => {
    for (const rhythm of [1, 2, 3] as const) {
      for (let seed = 1; seed <= 30; seed++) {
        const d = generateDrill(opts({ clef: 'both', rhythm, seed }));
        expect(durations(d.musicxml).every((d8) => d8 === 8)).toBe(true);
        for (const bar of d.musicxml.split('<measure ').slice(1)) {
          const lower = bar.split('<backup>')[1] ?? '';
          const sum = lower
            .split('<note')
            .slice(1)
            .reduce((s, n) => s + Number(/<duration>(\d+)<\/duration>/.exec(n)?.[1] ?? 0), 0);
          expect(sum).toBe(8);
        }
      }
    }
  });

  it('uses only the values of its level', () => {
    const types = (rhythm: 1 | 2 | 3) =>
      new Set(
        Array.from(
          { length: 30 },
          (_, seed) => generateDrill(opts({ rhythm, seed: seed + 1 })).musicxml,
        )
          .join('')
          .match(/<type>\w+<\/type>(<dot\/>)?/g),
      );
    expect([...types(1)].some((t) => t.includes('eighth') || t.includes('<dot/>'))).toBe(false);
    expect([...types(2)].some((t) => t.includes('eighth'))).toBe(true);
    expect([...types(3)].some((t) => t === '<type>quarter</type><dot/>')).toBe(true);
  });

  it('ties notes over barlines at the top level, and the song holds them as one note', () => {
    let ties = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const d = generateDrill(opts({ rhythm: 3, seed }));
      const song = read(d.musicxml);
      ties += (d.musicxml.match(/<tie type="start"\/>/g) ?? []).length;
      // One song note for every struck note: a tie is not struck again.
      expect(song.notes).toHaveLength(d.notes.length);
      expect(song.tempos[0]?.bpm).toBe(60);
      expect(song.lengthBeats).toBe(32);
    }
    expect(ties).toBeGreaterThan(5);
  });

  it('writes the tempo it is played at, and repeats from its seed', () => {
    const d = generateDrill(opts({ rhythm: 2, tempo: 100, seed: 9 }));
    expect(read(d.musicxml).tempos[0]?.bpm).toBe(100);
    expect(d.musicxml).toContain('<per-minute>100</per-minute>');
    expect(generateDrill(opts({ rhythm: 2, tempo: 100, seed: 9 })).musicxml).toBe(d.musicxml);
  });

  it('judges a rhythm drill on its timing: on the beat is on time, a beat late is not', () => {
    const d = generateDrill(opts({ rhythm: 2, tempo: 80, seed: 4 }));
    const song = read(d.musicxml);
    const map = new TempoMap(song.tempos);
    const timed = song.notes.map((n) => ({
      id: n.id,
      pitch: n.pitch,
      time: map.beatToSeconds(n.startBeat),
      measureIndex: n.measureIndex,
    }));
    const onTime = new PlayAlongScorer(timed);
    for (const n of timed) {
      const r = onTime.handle({
        pitch: n.pitch,
        time: n.time + 0.02,
        confidence: 1,
        source: 'touch',
      });
      expect(r.kind === 'judged' && r.result.judgement).toBe('hit');
    }
    const late = new PlayAlongScorer(timed);
    const first = timed[0];
    if (!first) throw new Error('no notes');
    const r = late.handle({
      pitch: first.pitch,
      time: first.time + 0.75,
      confidence: 1,
      source: 'touch',
    });
    expect(r.kind === 'judged' && r.result.judgement === 'hit').toBe(false);
  });
});
