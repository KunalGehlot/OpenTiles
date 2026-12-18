// Which written bar each of the song's measures is played from (ADR 0018). The song's measures are
// in playback order (a MIDI file plays repeats and D.C./D.S. jumps out), the sheet writes a
// repeated passage once. The written bars are unrolled by their repeat signs, endings and jump
// marks into candidate playback orders; each is aligned with the song by a monotonic alignment
// that compares the notes of each measure with the note heads of each bar and tolerates a missed
// or extra barline, a multi-bar rest or a missing pickup; the cheapest alignment wins. Jumps whose
// marks could not be read (outlined text) are inferred from the song's length (P5-14).
import { playbackOrder } from '@opentiles/song-model';
import type { RepeatMarks, Song } from '@opentiles/song-model';
import type { SheetBar, SheetLayout, SheetMap } from './types';

/**
 * Version of the analysis (bar detection and alignment). Raise it when either improves: maps made
 * by an older version are redone unless the learner corrected them.
 */
// 2 (P5-18): the map also keeps how the sheet writes the song (`SheetMap.score`).
// 3 (P5-14): D.C. and D.S. jumps, multi-bar rests, and octave signs and clef changes in the hints.
export const ANALYSER_VERSION = 3;

/**
 * Note heads each measure should show: the notes that start in it and the notes held into it from
 * before (a note held over a barline is written again, tied).
 */
export function expectedHeads(song: Pick<Song, 'measures' | 'notes'>): number[] {
  const counts = song.measures.map(() => 0);
  for (const note of song.notes) {
    const end = note.startBeat + note.durationBeats - 1e-3;
    for (let k = Math.max(0, note.measureIndex); k < counts.length; k++) {
      const m = song.measures[k];
      if (!m || (k > note.measureIndex && m.startBeat >= end)) break;
      counts[k] = (counts[k] ?? 0) + 1;
    }
  }
  return counts;
}

/**
 * A bar's jump marks as stored, or nothing: a map may come from a backup or another device, so
 * only the values the reader writes are taken.
 */
function jumpMarks(bar: SheetBar): Partial<RepeatMarks> {
  const marks: Partial<RepeatMarks> = {};
  const jump = bar.jump as { to?: unknown; until?: unknown } | undefined;
  if (jump && (jump.to === 'start' || jump.to === 'segno')) {
    const until = jump.until === 'fine' || jump.until === 'coda' ? jump.until : undefined;
    marks.jump = { to: jump.to, ...(until ? { until } : {}) };
  }
  for (const key of ['fine', 'toCoda', 'segno', 'coda'] as const) {
    if (bar[key] === true) marks[key] = true;
  }
  return marks;
}

/** The bars a written bar stands for: a multi-bar rest's number, 0 when unknown, else 1. */
function restBars(bar: SheetBar | undefined): number {
  const rest = bar?.rest;
  if (rest === undefined) return 1;
  return Number.isInteger(rest) && rest >= 0 && rest <= 999 ? rest : 1;
}

/**
 * The repeat signs, endings and jump marks of the written bars, as the song model's unrolling
 * reads them.
 */
export function repeatMarks(bars: readonly SheetBar[]): RepeatMarks[] {
  return bars.map((bar, i) => {
    const before = bars[i - 1]?.ending;
    const after = bars[i + 1]?.ending;
    const marks: RepeatMarks = {
      forwardRepeat: bar.start === 'repeat-start',
      backwardRepeat: bar.end === 'repeat-end',
      repeatTimes: 2,
      endingStop: bar.ending !== undefined && after !== bar.ending,
      ...jumpMarks(bar),
    };
    if (bar.ending !== undefined && before !== bar.ending) marks.endingStart = [bar.ending];
    return marks;
  });
}

export interface Candidate {
  name:
    | 'repeats'
    | 'repeats-from-last-start'
    | 'repeats-after-jump'
    | 'written'
    | 'source'
    | 'inferred';
  /** Written bar indices in the order they would be played. */
  order: number[];
  /**
   * What an inferred order adds to its alignment's cost, in measures that do not match: a small
   * price for each mark it had to assume, so an order the page shows wins a tie.
   */
  prior?: number;
}

/**
 * Ways the written bars may have been played: with the repeats and jumps (both conventions of
 * where a repeat goes back to, and with or without repeats after a jump), as written (a MIDI file
 * exported without repeats), for a song read from a score the order its own measures came in, and
 * jumps the page does not show in readable text, inferred from how many measures the song has.
 */
export function playbackCandidates(
  bars: readonly SheetBar[],
  measures: readonly { sourceIndex: number }[] = [],
): Candidate[] {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  const add = (name: Candidate['name'], order: number[], prior?: number) => {
    const key = order.join(',');
    if (order.length === 0 || seen.has(key)) return;
    seen.add(key);
    out.push({ name, order, ...(prior !== undefined ? { prior } : {}) });
  };
  const marks = repeatMarks(bars);
  const jumps = marks.some((m) => m.jump);
  if (jumps || marks.some((m) => m.forwardRepeat || m.backwardRepeat || m.endingStart)) {
    add('repeats', playbackOrder(marks));
    add('repeats-from-last-start', playbackOrder(marks, { repeatFrom: 'lastForwardRepeat' }));
    if (jumps) add('repeats-after-jump', playbackOrder(marks, { repeatsAfterJump: true }));
  }
  add(
    'written',
    bars.map((_, i) => i),
  );
  // A song read from a score knows which written measure each played one is (a MIDI file does not:
  // its measures simply count up).
  const sources = measures.map((m) => m.sourceIndex);
  const fromScore = sources.some((s, i) => s !== i);
  if (fromScore && sources.every((s) => s >= 0 && s < bars.length)) add('source', sources);
  if (measures.length > 0 && !fromScore) {
    for (const c of inferredOrders(bars, marks, measures.length, out)) {
      add('inferred', c.order, c.prior);
    }
  }
  return out;
}

/** Measures an order stands for, and whether a rest of unknown length makes that a minimum. */
function spanOf(order: readonly number[], bars: readonly SheetBar[]) {
  let length = 0;
  let open = false;
  for (const b of order) {
    const n = restBars(bars[b]);
    if (n === 0) open = true;
    length += Math.max(1, n);
  }
  return { length, open };
}

// How far an order's length may be from the song's: a pickup, a final bar split in two.
const LENGTH_SLACK = 2;
// Most inferred orders kept, and of those the most aligned (each alignment is one pass over
// measures × bars; the rest are ranked by a straight comparison first).
const MAX_INFERRED = 2000;
const MAX_ALIGNED = 24;
/** The price of each mark an inferred order assumes (see `Candidate.prior`): a fifth of a measure. */
const PRIOR = 0.2;

type Marks = Partial<RepeatMarks>;

/**
 * Jumps the page does not show as text, inferred from the song (P5-14). The song is the played
 * order, so its length says how far a jump goes back and where it stops. When the page shows a
 * jump but not every mark it needs (the words are text, the segno an outlined glyph), the missing
 * marks are searched; when it shows none and no other order explains the song's length, the usual
 * shapes are tried: D.C. or D.S. al Fine from the last bar, D.C. or D.S. al Coda from a double
 * barline with the coda right after it. An order is estimated first (first pass up to the jump,
 * the stretch played again without its repeats, then the coda) and played out only when that
 * estimate is near the song's length.
 */
function inferredOrders(
  bars: readonly SheetBar[],
  marks: readonly RepeatMarks[],
  measureCount: number,
  known: readonly Candidate[],
): Candidate[] {
  const n = bars.length;
  if (n === 0) return [];
  const fits = (order: readonly number[]) => {
    const { length, open } = spanOf(order, bars);
    return open
      ? length <= measureCount + LENGTH_SLACK
      : Math.abs(length - measureCount) <= LENGTH_SLACK;
  };
  const jumpAt = marks.findIndex((m) => m.jump);
  const jump = jumpAt >= 0 ? marks[jumpAt]?.jump : undefined;
  if (!jump && known.some((c) => fits(c.order))) return [];

  // The first pass: the repeats without any jump, and how many measures it has played by each bar.
  const plain = marks.map(({ jump: _j, fine: _f, toCoda: _t, segno: _s, coda: _c, ...m }) => m);
  const first = playbackOrder(plain);
  const upTo: number[] = Array.from({ length: n }, () => 0);
  const from: number[] = Array.from({ length: n }, () => 0);
  let played = 0;
  for (const b of first) {
    played += Math.max(1, restBars(bars[b]));
    if (!upTo[b]) upTo[b] = played;
  }
  for (const b of first)
    if (!from[b]) from[b] = played - (upTo[b] ?? 0) + Math.max(1, restBars(bars[b]));
  // The second time through: every bar once, of a run of endings only the last.
  const again = bars.map((bar, i) => {
    if (bar.ending === undefined) return Math.max(1, restBars(bar));
    let a = i;
    let z = i;
    while (a > 0 && bars[a - 1]?.ending !== undefined) a -= 1;
    while (z < n - 1 && bars[z + 1]?.ending !== undefined) z += 1;
    const last = Math.max(...bars.slice(a, z + 1).map((b) => b.ending ?? 0));
    return bar.ending === last ? Math.max(1, restBars(bar)) : 0;
  });
  const sum = [0];
  for (let b = 0; b < n; b++) sum.push((sum[b] ?? 0) + (again[b] ?? 0));
  const span = (a: number, z: number) => (a > z ? 0 : (sum[z + 1] ?? 0) - (sum[a] ?? 0));
  /** Near the song's length: the first pass to bar `d`, `a`…`z` again, and the coda from `c`. */
  const near = (d: number, a: number, z: number, c?: number) =>
    Math.abs((upTo[d] ?? 0) + span(a, z) + (c === undefined ? 0 : (from[c] ?? 0)) - measureCount) <=
    LENGTH_SLACK + 1;

  const found: Candidate[] = [];
  const seen = new Set<string>();
  const tryMarks = (extra: [number, Marks][], assumed: number) => {
    const withExtra = marks.map((m) => ({ ...m }));
    for (const [i, m] of extra) Object.assign(withExtra[i] ?? {}, m);
    const order = playbackOrder(withExtra);
    const key = order.join(',');
    if (seen.has(key) || !fits(order)) return;
    seen.add(key);
    found.push({ name: 'inferred', order, prior: PRIOR * assumed });
  };
  const ends = (b: number) => {
    const end = bars[b]?.end;
    return end === 'double' || end === 'final' || b === n - 1;
  };

  if (jump) {
    // The page shows the jump: search the marks it needs and does not show.
    const shown = (key: 'segno' | 'fine' | 'toCoda' | 'coda') => marks.findIndex((m) => m[key]);
    const segnos =
      jump.to === 'start'
        ? [0]
        : shown('segno') >= 0
          ? [shown('segno')]
          : Array.from({ length: jumpAt + 1 }, (_, i) => i);
    for (const s of segnos) {
      const extra: [number, Marks][] =
        jump.to === 'segno' && shown('segno') < 0 ? [[s, { segno: true }]] : [];
      if (jump.until === 'fine') {
        const fine = shown('fine');
        const fines = fine >= 0 ? [fine] : Array.from({ length: jumpAt - s }, (_, i) => s + i);
        for (const f of fines) {
          if (!near(jumpAt, s, f)) continue;
          tryMarks(
            fine >= 0 ? extra : [...extra, [f, { fine: true }]],
            extra.length + (fine < 0 ? 1 : 0),
          );
        }
      } else if (jump.until === 'coda') {
        const to = shown('toCoda');
        const coda = shown('coda');
        const tos =
          to >= 0 ? [to] : Array.from({ length: Math.max(0, jumpAt - s) }, (_, i) => s + i);
        const codas =
          coda >= 0 ? [coda] : Array.from({ length: n - jumpAt - 1 }, (_, i) => jumpAt + 1 + i);
        for (const t of tos) {
          for (const c of codas) {
            if (!near(jumpAt, s, t, c)) continue;
            const more: [number, Marks][] = [...extra];
            if (to < 0) more.push([t, { toCoda: true }]);
            if (coda < 0) more.push([c, { coda: true }]);
            tryMarks(more, more.length);
          }
        }
      } else if (extra.length > 0 && near(jumpAt, s, n - 1)) {
        tryMarks(extra, extra.length);
      }
    }
  } else {
    // No jump is shown and no order explains the song: try the usual shapes.
    const last = n - 1;
    for (let s = 0; s <= last; s++) {
      const to: Marks['jump'] = s === 0 ? { to: 'start' } : { to: 'segno' };
      const segno: [number, Marks][] = s > 0 ? [[s, { segno: true }]] : [];
      // D.C. / D.S. al Fine from the last bar, and plain D.C. / D.S. to the end.
      for (let f = s; f < last; f++) {
        if (!near(last, s, f)) continue;
        tryMarks(
          [[last, { jump: { ...to, until: 'fine' } }], ...segno, [f, { fine: true }]],
          segno.length + (ends(f) ? 2 : 3),
        );
      }
      if (near(last, s, last)) tryMarks([[last, { jump: to }], ...segno], segno.length + 2);
      // al Coda from a double barline before the end, the coda right after it.
      for (let d = s; d < last; d++) {
        if (!ends(d)) continue;
        for (let t = s; t < d; t++) {
          if (!near(d, s, t, d + 1)) continue;
          tryMarks(
            [
              [d, { jump: { ...to, until: 'coda' } }],
              ...segno,
              [t, { toCoda: true }],
              [d + 1, { coda: true }],
            ],
            segno.length + 3,
          );
        }
      }
    }
  }
  // The orders nearest the song's length, the fewest assumptions first.
  const gap = (c: Candidate) => Math.abs(spanOf(c.order, bars).length - measureCount);
  return found
    .sort((a, b) => gap(a) - gap(b) || (a.prior ?? 0) - (b.prior ?? 0))
    .slice(0, MAX_INFERRED);
}

// Costs of the alignment, in units of "one measure that does not match its bar at all".
const MERGE = 0.5;
const GAP = 0.6;

/** How differently many notes and heads a measure and a bar have: 0 the same, 1 nothing alike. */
function mismatch(notes: number, heads: number): number {
  return Math.abs(notes - heads) / Math.max(notes, heads, 3);
}

export interface Alignment {
  barOfMeasure: (number | null)[];
  /** Mean cost per measure (or bar, whichever is more): 0 is a perfect match. */
  cost: number;
}

/**
 * Aligns the measures with one candidate order. Moves: a measure on a bar; a bar not played; a
 * measure on the same bar as the one before (a multi-bar rest, a missed barline); two measures on
 * one bar; one measure over two bars (an extra barline was found); and on a multi-bar rest
 * (`rests`, by written bar: its number of bars, 0 when unknown) as many measures as it stands for.
 */
export function alignOrder(
  order: readonly number[],
  heads: readonly (number | undefined)[],
  notes: readonly number[],
  rests: readonly (number | undefined)[] = [],
): Alignment {
  const m = notes.length;
  const n = order.length;
  if (m === 0) return { barOfMeasure: [], cost: 0 };
  if (n === 0) return { barOfMeasure: notes.map(() => null), cost: 1 };
  const width = n + 1;
  if ((m + 1) * width > 8_000_000) {
    // Far beyond any real piece: spread the measures evenly instead of aligning.
    return {
      barOfMeasure: notes.map((_, i) => order[Math.min(n - 1, Math.floor((i * n) / m))] ?? null),
      cost: 1,
    };
  }
  const h = (j: number) => heads[order[j] ?? -1];
  const d = (count: number, ...js: number[]) => {
    let sum = 0;
    for (const j of js) {
      const v = h(j);
      if (v === undefined) return 0;
      sum += v;
    }
    return mismatch(count, sum);
  };
  const cost = new Float64Array((m + 1) * width).fill(Infinity);
  const move = new Uint8Array((m + 1) * width);
  cost[0] = 0;
  const at = (i: number, j: number) => cost[i * width + j] ?? Infinity;
  const relax = (i: number, j: number, value: number, kind: number) => {
    const k = i * width + j;
    if (value < (cost[k] ?? Infinity)) {
      cost[k] = value;
      move[k] = kind;
    }
  };
  for (let i = 0; i <= m; i++) {
    for (let j = 0; j <= n; j++) {
      if (i === 0 && j === 0) continue;
      const e = (k: number) => notes[k] ?? 0;
      // 1: match measure i-1 with bar j-1.
      if (i >= 1 && j >= 1) relax(i, j, at(i - 1, j - 1) + d(e(i - 1), j - 1), 1);
      // 2: bar j-1 not played.
      if (j >= 1) {
        const v = h(j - 1);
        relax(i, j, at(i, j - 1) + GAP + 0.4 * Math.min(1, (v ?? 0) / 6), 2);
      }
      // 3: measure i-1 stays on bar j-1, as the measure before it did. On a multi-bar rest whose
      // number is unknown an empty measure stays for (almost) nothing.
      const rest = j >= 1 ? rests[order[j - 1] ?? -1] : undefined;
      if (i >= 1 && j >= 1) {
        const stay = rest === 0 && e(i - 1) === 0 ? 0.01 : GAP + 0.4 * Math.min(1, e(i - 1) / 6);
        relax(i, j, at(i - 1, j) + stay, 3);
      }
      // 7: measures i-c … i-1 on bar j-1, a multi-bar rest of c bars.
      if (rest !== undefined && rest >= 2 && i >= rest && j >= 1) {
        let empty = 0;
        for (let k = i - rest; k < i; k++) empty += mismatch(e(k), 0);
        relax(i, j, at(i - rest, j - 1) + empty, 7);
      }
      // 4: measures i-2 and i-1 on bar j-1.
      if (i >= 2 && j >= 1)
        relax(i, j, at(i - 2, j - 1) + MERGE + d(e(i - 2) + e(i - 1), j - 1), 4);
      // 5: measure i-1 over bars j-2 and j-1.
      if (i >= 1 && j >= 2) relax(i, j, at(i - 1, j - 2) + MERGE + d(e(i - 1), j - 2, j - 1), 5);
      // 6: measure i-1 before any bar (a pickup the sheet does not write, say).
      if (i >= 1 && j === 0) relax(i, j, at(i - 1, j) + GAP + 0.4 * Math.min(1, e(i - 1) / 6), 6);
    }
  }
  const barOfMeasure: (number | null)[] = notes.map(() => null);
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    const kind = move[i * width + j];
    if (kind === 1) {
      barOfMeasure[i - 1] = order[j - 1] ?? null;
      i -= 1;
      j -= 1;
    } else if (kind === 2) {
      j -= 1;
    } else if (kind === 3) {
      barOfMeasure[i - 1] = order[j - 1] ?? null;
      i -= 1;
    } else if (kind === 4) {
      barOfMeasure[i - 1] = order[j - 1] ?? null;
      barOfMeasure[i - 2] = order[j - 1] ?? null;
      i -= 2;
      j -= 1;
    } else if (kind === 5) {
      barOfMeasure[i - 1] = order[j - 2] ?? null;
      i -= 1;
      j -= 2;
    } else if (kind === 6) {
      i -= 1;
    } else if (kind === 7) {
      const c = rests[order[j - 1] ?? -1] ?? 1;
      for (let k = i - c; k < i; k++) barOfMeasure[k] = order[j - 1] ?? null;
      i -= c;
      j -= 1;
    } else {
      break;
    }
  }
  return { barOfMeasure, cost: at(m, n) / Math.max(m, n) };
}

export interface SongAlignment extends Alignment {
  candidate: Candidate['name'];
}

/** The best alignment of a song with the written bars over every candidate playback order. */
export function alignSong(
  layout: SheetLayout,
  song: Pick<Song, 'measures' | 'notes'>,
): SongAlignment {
  const notes = expectedHeads(song);
  const written = layout.bars.map((b) => b.heads);
  // Heads that cannot be counted (scans, glyphs drawn as text) would make every bar look empty.
  const known = written.reduce<number>((s, v) => s + (v ?? 0), 0);
  const total = notes.reduce((s, v) => s + v, 0);
  const heads = known >= 0.2 * total ? written : written.map(() => undefined);
  const rests = layout.bars.map((b) => (b.rest === undefined ? undefined : restBars(b)));
  const all = playbackCandidates(layout.bars, song.measures);
  // Inferred orders can be many: the ones whose bars, read straight along, best match the
  // measures are aligned properly.
  const straight = (c: Candidate) => {
    let sum = 0;
    const n = Math.min(c.order.length, notes.length);
    for (let i = 0; i < n; i++) {
      const h = heads[c.order[i] ?? -1];
      if (h !== undefined) sum += mismatch(notes[i] ?? 0, h);
    }
    return (sum + (c.prior ?? 0)) / Math.max(1, notes.length);
  };
  const inferred = all
    .filter((c) => c.name === 'inferred')
    .map((c) => ({ c, rank: straight(c) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_ALIGNED)
    .map((x) => x.c);
  let best: SongAlignment | null = null;
  let bestCost = Infinity;
  for (const candidate of [...all.filter((c) => c.name !== 'inferred'), ...inferred]) {
    const result = alignOrder(candidate.order, heads, notes, rests);
    const cost =
      result.cost + (candidate.prior ?? 0) / Math.max(1, notes.length, candidate.order.length);
    if (!best || cost < bestCost - 1e-9) {
      best = { ...result, candidate: candidate.name };
      bestCost = cost;
    }
  }
  return best ?? { barOfMeasure: notes.map(() => null), cost: 1, candidate: 'written' };
}

/** A new, unedited map for a layout and a song. */
export function buildSheetMap(
  layout: SheetLayout,
  song: Pick<Song, 'measures' | 'notes'>,
): SheetMap {
  return {
    layout,
    barOfMeasure: alignSong(layout, song).barOfMeasure,
    edited: false,
    analyser: ANALYSER_VERSION,
  };
}
