// Sight-reading drills (P5-05, ADR 0015, ADR 0028): short pieces generated here, written as
// MusicXML so the same text draws the score (Verovio) and becomes the `Song` (parseMusicXml). By
// default notes stay in the key, one at a time, a quarter each, so a drill tests reading pitches;
// a drill can also have notes outside the key (accidentals that last to the end of their bar, with
// courtesy accidentals after it) and rhythms (halves and wholes, eighths and dotted notes, ties and
// rests), played at a tempo. Generated material has no author but this code, so it is CC0 by
// construction. Seeded, so a drill can be played again.

export type DrillClef = 'treble' | 'bass' | 'both';
export type DrillKind = 'notes' | 'phrases';
/** Notes outside the key: none, a few (about one in seven) or many (about one in three). */
export type DrillAccidentals = 0 | 1 | 2;
/**
 * 0: a quarter each (reading pitches, in wait mode); 1: halves, wholes and quarter rests; 2: with
 * eighths and dotted halves; 3: with dotted quarters, syncopation, eighth rests and ties.
 */
export type DrillRhythm = 0 | 1 | 2 | 3;

/** Quarter notes a minute a rhythm drill can be played at. */
export const DRILL_TEMPOS: readonly number[] = [60, 80, 100];

export interface DrillOptions {
  clef: DrillClef;
  /** Key signature: sharps (positive) or flats (negative), -3 to 3. */
  fifths: number;
  /** 1: around middle C; 2: the whole staff; 3: ledger lines too. */
  level: 1 | 2 | 3;
  kind: DrillKind;
  /** Bars of 4/4. */
  bars: number;
  seed: number;
  accidentals: DrillAccidentals;
  rhythm: DrillRhythm;
  /** Quarter notes a minute, for a rhythm drill (one of DRILL_TEMPOS). */
  tempo: number;
}

export const DRILL_DEFAULTS: Readonly<DrillOptions> = Object.freeze({
  clef: 'treble',
  fifths: 0,
  level: 1,
  kind: 'notes',
  bars: 8,
  seed: 1,
  accidentals: 0,
  rhythm: 0,
  tempo: 60,
});

/** The tonic's letter for the key signatures a drill offers. */
const TONICS: Record<number, string> = {
  [-3]: 'E',
  [-2]: 'B',
  [-1]: 'F',
  0: 'C',
  1: 'G',
  2: 'D',
  3: 'A',
};
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B, as letter indices
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3]; // B E A D G C F

/** Lowest and highest staff step (octave × 7 + letter) for each clef and level. */
const RANGES: Record<'treble' | 'bass', Record<1 | 2 | 3, [number, number]>> = {
  // C4–G4 (middle C position), C4–G5 (the staff and middle C), A3–C6 (ledger lines).
  treble: { 1: [28, 32], 2: [28, 39], 3: [26, 42] },
  // F3–C4, E2–C4, C2–E4.
  bass: { 1: [24, 28], 2: [16, 28], 3: [14, 30] },
};

export interface DrillNote {
  /** Staff step: octave × 7 + letter index (C4 is 28). */
  step: number;
  /** MIDI pitch, with the key signature and any accidental applied. */
  pitch: number;
  clef: 'treble' | 'bass';
  /** The alteration the note is written with (−1, 0, +1): the key's, or one outside it. */
  alter: number;
}

export interface Drill {
  options: DrillOptions;
  /** The notes struck, in order (a tied note once). */
  notes: DrillNote[];
  musicxml: string;
}

/** A small, fast, seeded generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Options from anything, kept to what a drill can do. */
export function normaliseDrillOptions(
  value: Partial<Record<keyof DrillOptions, unknown>>,
): DrillOptions {
  const d = DRILL_DEFAULTS;
  const int = (v: unknown, lo: number, hi: number, fallback: number) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
    return Number.isInteger(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
  };
  const tempo = int(value.tempo, 1, 400, d.tempo);
  const rhythm = int(value.rhythm, 0, 3, d.rhythm) as DrillRhythm;
  return {
    clef: value.clef === 'bass' || value.clef === 'both' ? value.clef : 'treble',
    fifths: int(value.fifths, -3, 3, d.fifths),
    level: int(value.level, 1, 3, d.level) as 1 | 2 | 3,
    kind: value.kind === 'phrases' ? 'phrases' : 'notes',
    bars: int(value.bars, 1, 32, d.bars),
    seed: int(value.seed, 0, 2 ** 31 - 1, d.seed),
    accidentals: int(value.accidentals, 0, 2, d.accidentals) as DrillAccidentals,
    rhythm,
    // Only a rhythm is played at a tempo: without one, one drill has one link.
    tempo: rhythm > 0 && DRILL_TEMPOS.includes(tempo) ? tempo : d.tempo,
  };
}

/** The accidental the key signature puts on a letter: +1, -1 or 0. */
function keyAccidental(letter: number, fifths: number): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).includes(letter) ? 1 : 0;
  if (fifths < 0) return FLAT_ORDER.slice(0, -fifths).includes(letter) ? -1 : 0;
  return 0;
}

const letterOf = (step: number) => ((step % 7) + 7) % 7;

/** The MIDI pitch of a staff step written with an alteration. */
function pitchOf(step: number, alter: number): number {
  const octave = Math.floor(step / 7);
  return (octave + 1) * 12 + (NATURAL[letterOf(step)] ?? 0) + alter;
}

export function stepPitch(step: number, fifths: number): number {
  return pitchOf(step, keyAccidental(letterOf(step), fifths));
}

/** The step as MusicXML writes a pitch: letter, octave and the key signature's alteration. */
export function stepXml(
  step: number,
  fifths: number,
): { step: string; octave: number; alter: number } {
  const letter = letterOf(step);
  return {
    step: LETTERS[letter] ?? 'C',
    octave: Math.floor(step / 7),
    alter: keyAccidental(letter, fifths),
  };
}

/**
 * The alteration a note outside the key is written with: a natural where the key has a sharp or a
 * flat, otherwise a sharp in a sharp key (or C major) and a flat in a flat key, but never E♯, B♯,
 * C♭ or F♭, which take the other sign (E♭, B♭, C♯, F♯).
 */
export function outsideAlter(letter: number, fifths: number): number {
  if (keyAccidental(letter, fifths) !== 0) return 0;
  if (fifths >= 0) return letter === 2 || letter === 6 ? -1 : 1;
  return letter === 0 || letter === 3 ? 1 : -1;
}

/** The tonic's step nearest the middle of a range, for phrases to start and end on. */
function tonicNear(lo: number, hi: number, fifths: number): number {
  const tonicLetter = LETTERS.indexOf(TONICS[fifths] ?? 'C');
  const mid = (lo + hi) / 2;
  let best = lo;
  for (let s = lo; s <= hi; s++) {
    if (letterOf(s) !== tonicLetter) continue;
    if (Math.abs(s - mid) < Math.abs(best - mid) || letterOf(best) !== tonicLetter) best = s;
  }
  return best;
}

/** A struck note's place in its phrase: phrases start and end on the tonic. */
interface Slot {
  phraseStart: boolean;
  phraseEnd: boolean;
}

function pickNotes(o: DrillOptions, rand: () => number, slots: readonly Slot[]): DrillNote[] {
  const clefFor = (): 'treble' | 'bass' =>
    o.clef === 'both' ? (rand() < 0.5 ? 'treble' : 'bass') : o.clef === 'bass' ? 'bass' : 'treble';
  const notes: DrillNote[] = [];
  let previous: { step: number; clef: 'treble' | 'bass' } | null = null;
  for (const slot of slots) {
    const clef: 'treble' | 'bass' =
      o.kind === 'phrases' && previous && !slot.phraseStart ? previous.clef : clefFor();
    const [lo, hi] = RANGES[clef][o.level];
    let step: number;
    if (o.kind === 'phrases' && (slot.phraseStart || slot.phraseEnd)) {
      // Each two-bar phrase starts and ends on the tonic.
      step = tonicNear(lo, hi, o.fifths);
    } else if (o.kind === 'phrases' && previous && previous.clef === clef) {
      // Mostly steps, some skips, now and then a leap of a fourth; never outside the range.
      const r = rand();
      const wanted = r < 0.65 ? 1 : r < 0.9 ? 2 : 3;
      const from = previous.step;
      const fits = (size: number) => [from + size, from - size].filter((s) => s >= lo && s <= hi);
      const choices = fits(wanted).length > 0 ? fits(wanted) : fits(1);
      step = choices[Math.floor(rand() * choices.length)] ?? from;
    } else {
      // Single notes: any step in the range, but not the same note twice in a row.
      do {
        step = lo + Math.floor(rand() * (hi - lo + 1));
      } while (previous && previous.clef === clef && previous.step === step && hi > lo);
    }
    const alter = keyAccidental(letterOf(step), o.fifths);
    notes.push({ step, pitch: pitchOf(step, alter), clef, alter });
    previous = { step, clef };
  }
  return notes;
}

/**
 * Notes outside the key (P5-05): some notes take the alteration `outsideAlter` gives. In phrases
 * only notes reached by step from the one before, not a phrase's first or last, so they sound as
 * chromatic passing and neighbour notes; single notes anywhere.
 */
function alterSome(o: DrillOptions, notes: DrillNote[], slots: readonly Slot[]): void {
  if (o.accidentals === 0) return;
  const rand = seededRandom((o.seed ^ 0x5bd1e995) >>> 0);
  const share = o.accidentals === 1 ? 0.15 : 0.35;
  notes.forEach((n, i) => {
    const slot = slots[i];
    const before = notes[i - 1];
    if (o.kind === 'phrases') {
      if (!slot || slot.phraseStart || slot.phraseEnd || !before) return;
      if (before.clef !== n.clef || Math.abs(before.step - n.step) !== 1) return;
    }
    if (rand() >= share) return;
    const alter = outsideAlter(letterOf(n.step), o.fifths);
    const pitch = pitchOf(n.step, alter);
    // Not the key of the note before or after under another name (D♯ next to E♭).
    const after = notes[i + 1];
    if (
      (before && before.step !== n.step && before.pitch === pitch) ||
      (after && after.step !== n.step && after.pitch === pitch)
    )
      return;
    n.alter = alter;
    n.pitch = pitch;
  });
}

// --- Rhythm (P5-05) ----------------------------------------------------------------------------

/** One event of a bar, in eighths: a note (struck, or held on from a tie) or a rest. */
interface Event {
  eighths: number;
  rest: boolean;
  /** Tied on into the next event, which then holds this note on. */
  tie?: boolean;
}

interface Cell {
  eighths: number[];
  rests?: boolean[];
  weight: number;
  /** Where in the bar (in eighths) it may start. */
  at: readonly number[];
  level: 1 | 2 | 3;
}

const CELLS: readonly Cell[] = [
  { eighths: [2], weight: 4, at: [0, 2, 4, 6], level: 1 },
  { eighths: [2], rests: [true], weight: 0.8, at: [2, 4, 6], level: 1 },
  { eighths: [4], weight: 2, at: [0, 4], level: 1 },
  { eighths: [4], rests: [true], weight: 0.4, at: [4], level: 1 },
  { eighths: [8], weight: 0.6, at: [0], level: 1 },
  { eighths: [1, 1], weight: 3, at: [0, 2, 4, 6], level: 2 },
  { eighths: [6], weight: 0.7, at: [0, 2], level: 2 },
  { eighths: [3, 1], weight: 1.6, at: [0, 2, 4], level: 3 },
  { eighths: [1, 2, 1], weight: 0.8, at: [0, 4], level: 3 },
  { eighths: [1, 1], rests: [true, false], weight: 0.8, at: [0, 2, 4, 6], level: 3 },
];

/** A bar's rhythm: cells of the level and below, filling the bar's eight eighths. */
function barRhythm(level: 1 | 2 | 3, rand: () => number, startsNote: boolean): Event[] {
  for (let attempt = 0; attempt < 20; attempt++) {
    const events: Event[] = [];
    let at = 0;
    while (at < 8) {
      const fitting = CELLS.filter((c) => {
        const length = c.eighths.reduce((s, e) => s + e, 0);
        const restFirst = c.rests?.[0] === true;
        return (
          c.level <= level &&
          c.at.includes(at) &&
          at + length <= 8 &&
          // A tie from the bar before needs a note to land on.
          !(at === 0 && startsNote && restFirst)
        );
      });
      const total = fitting.reduce((s, c) => s + c.weight, 0);
      let r = rand() * total;
      const cell = fitting.find((c) => (r -= c.weight) < 0) ?? fitting[0];
      if (!cell) break;
      cell.eighths.forEach((e, k) => events.push({ eighths: e, rest: cell.rests?.[k] === true }));
      at += cell.eighths.reduce((s, e) => s + e, 0);
    }
    if (at === 8 && events.some((e) => !e.rest)) return events;
  }
  return [
    { eighths: 2, rest: false },
    { eighths: 2, rest: false },
    { eighths: 4, rest: false },
  ];
}

/** The rhythm of every bar; at level 3 a bar's last note is now and then tied into the next bar. */
function rhythmOf(o: DrillOptions): Event[][] {
  const rand = seededRandom((o.seed ^ 0x27d4eb2f) >>> 0);
  const bars: Event[][] = [];
  let tieIn = false;
  for (let b = 0; b < o.bars; b++) {
    const events = barRhythm(o.rhythm as 1 | 2 | 3, rand, tieIn);
    tieIn = false;
    const last = events.at(-1);
    if (o.rhythm === 3 && last && !last.rest && b + 1 < o.bars && rand() < 0.3) {
      last.tie = true;
      tieIn = true;
    }
    bars.push(events);
  }
  return bars;
}

// --- MusicXML -----------------------------------------------------------------------------------

const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const clefXml = (number: number, clef: 'treble' | 'bass') =>
  clef === 'treble'
    ? `<clef number="${number}"><sign>G</sign><line>2</line></clef>`
    : `<clef number="${number}"><sign>F</sign><line>4</line></clef>`;

/** A value in eighths as MusicXML's type and dot. */
const VALUES: Record<number, [string, boolean]> = {
  1: ['eighth', false],
  2: ['quarter', false],
  3: ['quarter', true],
  4: ['half', false],
  6: ['half', true],
  8: ['whole', false],
};
const ACCIDENTALS: Record<number, string> = { [-1]: 'flat', 0: 'natural', 1: 'sharp' };

/** What a note's name under it is written from: its pitch, letter and alteration. */
export interface DrillLetter {
  pitch: number;
  /** 0 for C … 6 for B. */
  letter: number;
  alter: number;
}

/** One written event of a staff: a note, its tie, its accidental and beam; or a rest. */
interface Written {
  eighths: number;
  note?: DrillNote;
  /** Shown, or a rest the other staff needs to fill the time (not drawn). */
  rest?: 'shown' | 'hidden';
  tieStart?: boolean;
  tieStop?: boolean;
  accidental?: { name: string; cautionary: boolean };
  beam?: 'begin' | 'end';
}

/** Where each struck note stands in its phrase: two bars a phrase, a rest or a held note skipped. */
function slotsOf(o: DrillOptions, rhythm: readonly Event[][] | null): Slot[] {
  const slots: Slot[] = [];
  if (!rhythm) {
    for (let i = 0; i < o.bars * 4; i++) {
      slots.push({ phraseStart: i % 8 === 0, phraseEnd: i % 8 === 7 });
    }
    return slots;
  }
  rhythm.forEach((bar, b) => {
    let tiedIn = b > 0 && rhythm[b - 1]?.at(-1)?.tie === true;
    const struck = bar.filter((e) => {
      const held = tiedIn;
      tiedIn = false;
      return !e.rest && !held;
    });
    struck.forEach((_, k) =>
      slots.push({
        phraseStart: b % 2 === 0 && k === 0,
        phraseEnd: (b % 2 === 1 || b === o.bars - 1) && k === struck.length - 1,
      }),
    );
  });
  return slots;
}

/**
 * Accidentals, bar by bar: written where a note's alteration differs from what its line (staff
 * and step) has in the bar so far, the key's or an accidental before it, and as a courtesy on a
 * line's first note in the bar after one that changed it, in brackets. A note held on by a tie keeps its
 * alteration unwritten and does not change its line.
 */
function markAccidentals(written: Written[][][], fifths: number): void {
  let changed = new Map<string, number>();
  for (const lines of written) {
    const state = new Map<string, number>();
    lines.forEach((line, s) => {
      for (const w of line) {
        if (!w.note || w.tieStop) continue;
        const key = `${s}:${w.note.step}`;
        const inKey = keyAccidental(letterOf(w.note.step), fifths);
        const current = state.get(key) ?? inKey;
        const name = ACCIDENTALS[w.note.alter] ?? 'natural';
        if (w.note.alter !== current) {
          w.accidental = { name, cautionary: false };
        } else if (!state.has(key) && changed.has(key) && changed.get(key) !== w.note.alter) {
          w.accidental = { name, cautionary: true };
        }
        state.set(key, w.note.alter);
      }
    });
    changed = new Map(
      [...state].filter(([key, alter]) => {
        const step = Number(key.split(':')[1]);
        return alter !== keyAccidental(letterOf(step), fifths);
      }),
    );
  }
}

/** Two eighths in one beat are beamed together. */
function markBeams(written: Written[][][]): void {
  for (const lines of written) {
    for (const line of lines) {
      let at = 0;
      line.forEach((w, i) => {
        const after = line[i + 1];
        if (w.eighths === 1 && w.note && at % 2 === 0 && after?.eighths === 1 && after.note) {
          w.beam = 'begin';
          after.beam = 'end';
        }
        at += w.eighths;
      });
    }
  }
}

/**
 * A drill: its notes and the MusicXML that draws them. `letters` writes a name under each note.
 * With both clefs, each event has its note on one staff and a hidden rest on the other.
 */
export function generateDrill(
  options: DrillOptions,
  letters?: (note: DrillLetter) => string,
): Drill {
  const o = normaliseDrillOptions(options);
  const rhythm = o.rhythm > 0 ? rhythmOf(o) : null;
  const slots = slotsOf(o, rhythm);
  const notes = pickNotes(o, seededRandom(o.seed), slots);
  alterSome(o, notes, slots);

  const staves = o.clef === 'both' ? 2 : 1;
  const staffOf = (clef: 'treble' | 'bass') => (staves === 2 && clef === 'bass' ? 2 : 1);
  // Divisions: a quarter when every note is one, an eighth otherwise.
  const divisions = rhythm ? 2 : 1;
  const perDivision = rhythm ? 1 : 2;
  const bars: Event[][] =
    rhythm ??
    Array.from({ length: o.bars }, () => [2, 2, 2, 2].map((e) => ({ eighths: e, rest: false })));

  // The notes laid onto the events, staff by staff.
  let next = 0;
  let held: DrillNote | null = null;
  const written: Written[][][] = bars.map((bar) => {
    const lines: Written[][] = Array.from({ length: staves }, () => []);
    for (const e of bar) {
      const tieStop = !e.rest && held !== null;
      const note: DrillNote | undefined = e.rest ? undefined : (held ?? notes[next++]);
      held = !e.rest && e.tie && note ? note : null;
      // A rest sits on the staff of the music after it.
      const around = note ?? notes[Math.min(next, notes.length - 1)];
      const staff = staffOf(around?.clef ?? 'treble');
      for (let s = 1; s <= staves; s++) {
        const line = lines[s - 1] as Written[];
        if (note && s === staff) {
          line.push({
            eighths: e.eighths,
            note,
            ...(e.tie ? { tieStart: true } : {}),
            ...(tieStop ? { tieStop: true } : {}),
          });
        } else {
          line.push({ eighths: e.eighths, rest: e.rest && s === staff ? 'shown' : 'hidden' });
        }
      }
    }
    return lines;
  });
  markAccidentals(written, o.fifths);
  markBeams(written);

  const noteXml = (w: Written, staff: number) => {
    const n = w.note as DrillNote;
    const name = LETTERS[letterOf(n.step)] ?? 'C';
    const alter = n.alter ? `<alter>${n.alter}</alter>` : '';
    const [type, dot] = VALUES[w.eighths] ?? ['quarter', false];
    const tie = `${w.tieStop ? '<tie type="stop"/>' : ''}${w.tieStart ? '<tie type="start"/>' : ''}`;
    const tied = `${w.tieStop ? '<tied type="stop"/>' : ''}${w.tieStart ? '<tied type="start"/>' : ''}`;
    const accidental = w.accidental
      ? `<accidental${w.accidental.cautionary ? ' cautionary="yes" parentheses="yes"' : ''}>${w.accidental.name}</accidental>`
      : '';
    const name_ =
      letters && !w.tieStop
        ? escapeXml(letters({ pitch: n.pitch, letter: letterOf(n.step), alter: n.alter }))
        : '';
    const lyric = name_
      ? `<lyric number="1"><syllabic>single</syllabic><text>${name_}</text></lyric>`
      : '';
    return (
      `<note><pitch><step>${name}</step>${alter}<octave>${Math.floor(n.step / 7)}</octave></pitch>` +
      `<duration>${w.eighths / perDivision}</duration>${tie}<voice>${staff}</voice><type>${type}</type>` +
      `${dot ? '<dot/>' : ''}${accidental}<staff>${staff}</staff>` +
      `${w.beam ? `<beam number="1">${w.beam}</beam>` : ''}${tied ? `<notations>${tied}</notations>` : ''}${lyric}</note>`
    );
  };
  const restXml = (w: Written, staff: number) => {
    const [type, dot] = VALUES[w.eighths] ?? ['quarter', false];
    return (
      `<note${w.rest === 'hidden' ? ' print-object="no"' : ''}><rest/><duration>${w.eighths / perDivision}</duration>` +
      `<voice>${staff}</voice><type>${type}</type>${dot ? '<dot/>' : ''}<staff>${staff}</staff></note>`
    );
  };
  const tempo = rhythm
    ? '<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>' +
      `<per-minute>${o.tempo}</per-minute></metronome></direction-type><sound tempo="${o.tempo}"/></direction>`
    : '<direction placement="above"><direction-type><words/></direction-type>' +
      '<sound tempo="60"/></direction>';
  const measures: string[] = [];
  written.forEach((lines, b) => {
    let body = '';
    if (b === 0) {
      const clefs =
        o.clef === 'both'
          ? clefXml(1, 'treble') + clefXml(2, 'bass')
          : clefXml(1, o.clef === 'bass' ? 'bass' : 'treble');
      body +=
        `<attributes><divisions>${divisions}</divisions><key><fifths>${o.fifths}</fifths></key>` +
        '<time><beats>4</beats><beat-type>4</beat-type></time>' +
        (staves === 2 ? '<staves>2</staves>' : '') +
        `${clefs}</attributes>` +
        tempo;
    }
    lines.forEach((line, s) => {
      const staff = s + 1;
      if (staff === 2) body += `<backup><duration>${4 * divisions}</duration></backup>`;
      for (const w of line) body += w.note ? noteXml(w, staff) : restXml(w, staff);
    });
    const end =
      b === o.bars - 1
        ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>'
        : '';
    measures.push(`<measure number="${b + 1}">${body}${end}</measure>`);
  });
  const musicxml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<score-partwise version="4.0"><part-list><score-part id="P1"><part-name print-object="no">Piano</part-name>' +
    `</score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>\n`;
  return { options: o, notes, musicxml };
}

/**
 * Drill options as a short id for a link: "treble.0.1.notes.8.12345", with the accidentals,
 * rhythm and tempo after it when either of the first two is used ("….12345.1.2.80"), so links to
 * drills from before them stay what they were.
 */
export function drillId(o: DrillOptions): string {
  const base = [o.clef, o.fifths, o.level, o.kind, o.bars, o.seed];
  if (o.accidentals === 0 && o.rhythm === 0) return base.join('.');
  return [...base, o.accidentals, o.rhythm, o.rhythm > 0 ? o.tempo : DRILL_DEFAULTS.tempo].join(
    '.',
  );
}

export function parseDrillId(id: string): DrillOptions {
  const [clef, fifths, level, kind, bars, seed, accidentals, rhythm, tempo] = id.split('.');
  return normaliseDrillOptions({
    clef,
    fifths,
    level,
    kind,
    bars,
    seed,
    accidentals,
    rhythm,
    tempo,
  });
}
