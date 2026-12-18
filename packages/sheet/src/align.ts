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
 * exported without repeats), and, for a song read from a score, the order its own measures came
 * in. Jumps the page does not show as text are inferred in `alignSong`, which has the notes.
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
// Inferred orders played out (the best by their estimate), and of those the most aligned.
const MAX_PLAYED = 64;
const MAX_ALIGNED = 6;
/**
 * The price of each mark an inferred order assumes (see `Candidate.prior`), in measures that do
 * not match, so an order the page shows wins a tie.
 */
const PRIOR = 0.3;
/**
 * How closely the bars an inferred jump plays again must match their measures, on average: a
 * real jump plays the same music again, while a stretch of bars that happens to look like some
 * measures the sheet lacks does not match this well.
 */
const REPLAY_MISMATCH = 0.08;
/** What a jump costs on top when the page shows no sign of it at all. */
const UNSHOWN = 1;
// Larger than this (measures × bars), the estimates go without the notes' comparison.
const MAX_DIAGONAL_CELLS = 3_000_000;

type Marks = Partial<RepeatMarks>;

/** A jump shape to try: marks to add to the written ones (or to the plain ones), and its estimate. */
interface Shape {
  extra: [number, Marks][];
  /** Added to the plain repeats, leaving out the jump marks the page shows (one may be wrong). */
  plain: boolean;
  assumed: number;
  estimate: number;
}

/**
 * How differently measures and bars match, summed along each diagonal (bar − measure fixed), so a
 * stretch of measures read straight against a stretch of bars costs one subtraction.
 */
function diagonals(
  notes: readonly number[],
  heads: readonly (number | undefined)[],
): (measure: number, bar: number, length: number) => number {
  const m = notes.length;
  const n = heads.length;
  if (m === 0 || n === 0 || (m + n) * (m + 1) > MAX_DIAGONAL_CELLS) return () => 0;
  const width = m + 1;
  const sums = new Float64Array((m + n) * width);
  for (let o = -(m - 1); o <= n - 1; o++) {
    const row = (o + m - 1) * width;
    for (let i = 0; i < m; i++) {
      const h = heads[i + o];
      sums[row + i + 1] = (sums[row + i] ?? 0) + (h === undefined ? 0 : mismatch(notes[i] ?? 0, h));
    }
  }
  return (measure, bar, length) => {
    const from = Math.max(0, measure);
    const to = Math.min(m, measure + Math.max(0, length));
    if (to <= from) return 0;
    const o = bar - measure;
    if (o < -(m - 1) || o > n - 1) return 0;
    const row = (o + m - 1) * width;
    return (sums[row + to] ?? 0) - (sums[row + from] ?? 0);
  };
}

/**
 * Jumps the page does not show as text, inferred from the song (P5-14). The song is the played
 * order, so its length says how far a jump goes back and where it stops. When the page shows a
 * jump but not every mark it needs (the words are text, the segno an outlined glyph), the missing
 * marks are searched; when no order explains the song's length, the usual shapes are tried too, on
 * the plain repeats (a shown sign may be on the wrong bar): D.C. or D.S. al Fine from the last bar,
 * D.C. or D.S. al Coda from a double barline with the coda right after it. Every shape is first
 * estimated (the first pass up to the jump, the stretch played again, then the coda, read straight
 * against the measures, and how far its length is from the song's); only the best are played out,
 * and of those the nearest the song's length are returned.
 */
function inferredOrders(
  bars: readonly SheetBar[],
  marks: readonly RepeatMarks[],
  notes: readonly number[],
  heads: readonly (number | undefined)[],
  known: readonly Candidate[],
): Candidate[] {
  const n = bars.length;
  const measureCount = notes.length;
  if (n === 0 || measureCount === 0) return [];
  const fits = (order: readonly number[]) => {
    const { length, open } = spanOf(order, bars);
    return open
      ? length <= measureCount + LENGTH_SLACK
      : Math.abs(length - measureCount) <= LENGTH_SLACK;
  };
  const jumpAt = marks.findIndex((m) => m.jump);
  const jump = jumpAt >= 0 ? marks[jumpAt]?.jump : undefined;
  const explained = known.some((c) => fits(c.order));
  if (!jump && explained) return [];

  // The first pass: the repeats without any jump, and how many measures it has played by each bar.
  const plain = marks.map(({ jump: _j, fine: _f, toCoda: _t, segno: _s, coda: _c, ...m }) => m);
  const first = playbackOrder(plain);
  const upTo: number[] = Array.from({ length: n }, () => 0);
  const from: number[] = Array.from({ length: n }, () => 0);
  // The first pass read straight against the measures, measure by measure.
  const cost = diagonals(notes, heads);
  const firstCost = [0];
  let played = 0;
  for (const b of first) {
    const w = Math.max(1, restBars(bars[b]));
    for (let k = 0; k < w; k++) {
      firstCost.push((firstCost.at(-1) ?? 0) + cost(played + k, b, 1));
    }
    played += w;
    if (!upTo[b]) upTo[b] = played;
  }
  for (const b of first) {
    if (!from[b]) from[b] = played - (upTo[b] ?? 0) + Math.max(1, restBars(bars[b]));
  }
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

  // The best shapes so far, by estimate, at most MAX_PLAYED of them.
  const shapes: Shape[] = [];
  const keep = (shape: Shape) => {
    if (shapes.length >= MAX_PLAYED && shape.estimate >= (shapes.at(-1)?.estimate ?? Infinity)) {
      return;
    }
    let at = shapes.length;
    while (at > 0 && (shapes[at - 1]?.estimate ?? 0) > shape.estimate) at -= 1;
    shapes.splice(at, 0, shape);
    if (shapes.length > MAX_PLAYED) shapes.pop();
  };
  const near = LENGTH_SLACK + 1;
  /**
   * The bars `z` from `lo` to `hi` whose stretch `a`…`z` makes the song's length, give or take:
   * the stretch's length only grows with `z`, so its ends are found by halving.
   */
  const stretchEnds = (a: number, lo: number, hi: number, wanted: number): [number, number] => {
    const first = (below: number) => {
      let l = lo;
      let h = hi + 1;
      while (l < h) {
        const mid = (l + h) >> 1;
        if (span(a, mid) < below) l = mid + 1;
        else h = mid;
      }
      return l;
    };
    return [first(wanted - near), first(wanted + near + 1) - 1];
  };
  /** A shape whose jump leaves bar `d` for bars `a`…`z` and, for a coda, goes on from bar `c`. */
  const consider = (
    d: number,
    a: number,
    z: number,
    c: number | undefined,
    extra: [number, Marks][],
    assumed: number,
    onPlain: boolean,
  ) => {
    const pass = upTo[d] ?? 0;
    const back = span(a, z);
    const coda = c === undefined ? 0 : (from[c] ?? 0);
    const gap = Math.abs(pass + back + coda - measureCount);
    if (gap > near) return;
    const read =
      (firstCost[Math.min(pass, firstCost.length - 1)] ?? 0) +
      cost(pass, a, z - a + 1) +
      (c === undefined ? 0 : cost(pass + back, c, n - c));
    keep({ extra, plain: onPlain, assumed, estimate: read + gap + PRIOR * assumed });
  };
  /** Every stretch end `z` in `lo`…`hi` near the song's length, for `consider`. */
  const each = (a: number, lo: number, hi: number, wanted: number, f: (z: number) => void) => {
    if (hi < lo) return;
    const [from_, to] = stretchEnds(a, lo, hi, wanted);
    for (let z = Math.max(lo, from_); z <= Math.min(hi, to); z++) f(z);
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
    const pass = upTo[jumpAt] ?? 0;
    for (const s of segnos) {
      const extra: [number, Marks][] =
        jump.to === 'segno' && shown('segno') < 0 ? [[s, { segno: true }]] : [];
      if (jump.until === 'fine') {
        const fine = shown('fine');
        if (fine >= 0) consider(jumpAt, s, fine, undefined, extra, extra.length, false);
        else {
          each(s, s, jumpAt - 1, measureCount - pass, (f) =>
            consider(
              jumpAt,
              s,
              f,
              undefined,
              [...extra, [f, { fine: true }]],
              extra.length + 1,
              false,
            ),
          );
        }
      } else if (jump.until === 'coda') {
        const to = shown('toCoda');
        const coda = shown('coda');
        const tos =
          to >= 0 ? [to] : Array.from({ length: Math.max(0, jumpAt - s) }, (_, i) => s + i);
        for (const t of tos) {
          const more: [number, Marks][] = to < 0 ? [...extra, [t, { toCoda: true }]] : [...extra];
          if (coda >= 0) {
            consider(jumpAt, s, t, coda, more, more.length, false);
            continue;
          }
          // The coda's bars (from `c` to the end) shrink as `c` moves on: halve for the right one.
          const wanted = measureCount - pass - span(s, t);
          let l = jumpAt + 1;
          let h = n;
          while (l < h) {
            const mid = (l + h) >> 1;
            if ((from[mid] ?? 0) > wanted + near) l = mid + 1;
            else h = mid;
          }
          for (let c = l; c < n && (from[c] ?? 0) >= wanted - near; c++) {
            consider(jumpAt, s, t, c, [...more, [c, { coda: true }]], more.length + 1, false);
          }
        }
      } else if (extra.length > 0) {
        consider(jumpAt, s, n - 1, undefined, extra, extra.length, false);
      }
    }
  }
  // No order the page shows explains the song: try the usual shapes on the plain repeats. Only
  // with head counts to go by; without them a guess is no better than the written order.
  const counted = heads.some((h) => h !== undefined);
  if (!explained && counted) {
    const last = n - 1;
    const ends = (b: number) => {
      const end = bars[b]?.end;
      return end === 'double' || end === 'final' || b === last;
    };
    const doubles = bars.map((_, b) => b).filter((b) => b < last && ends(b));
    for (let s = 0; s <= last; s++) {
      const to: Marks['jump'] = s === 0 ? { to: 'start' } : { to: 'segno' };
      const segno: [number, Marks][] = s > 0 ? [[s, { segno: true }]] : [];
      // D.C. / D.S. al Fine from the last bar, and plain D.C. / D.S. to the end.
      each(s, s, last - 1, measureCount - (upTo[last] ?? 0), (f) =>
        consider(
          last,
          s,
          f,
          undefined,
          [[last, { jump: { ...to, until: 'fine' } }], ...segno, [f, { fine: true }]],
          segno.length + (ends(f) ? 2 : 3) + UNSHOWN,
          true,
        ),
      );
      consider(
        last,
        s,
        last,
        undefined,
        [[last, { jump: to }], ...segno],
        segno.length + 2 + UNSHOWN,
        true,
      );
      // al Coda from a double barline before the end, the coda right after it.
      for (const d of doubles) {
        if (d < s) continue;
        each(s, s, d - 1, measureCount - (upTo[d] ?? 0) - (from[d + 1] ?? 0), (t) =>
          consider(
            d,
            s,
            t,
            d + 1,
            [
              [d, { jump: { ...to, until: 'coda' } }],
              ...segno,
              [t, { toCoda: true }],
              [d + 1, { coda: true }],
            ],
            segno.length + 3 + UNSHOWN,
            true,
          ),
        );
      }
    }
  }

  // Play out the best estimates; keep those whose real order is near the song's length.
  const found: Candidate[] = [];
  const seen = new Set(known.map((c) => c.order.join(',')));
  for (const shape of shapes) {
    const withExtra = (shape.plain ? plain : marks).map((m) => ({ ...m }));
    for (const [i, m] of shape.extra) Object.assign(withExtra[i] ?? {}, m);
    const order = playbackOrder(withExtra);
    const key = order.join(',');
    if (seen.has(key) || !fits(order)) continue;
    seen.add(key);
    found.push({ name: 'inferred', order, prior: PRIOR * shape.assumed });
    if (found.length >= MAX_ALIGNED) break;
  }
  return found;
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
  const shown = playbackCandidates(layout.bars, song.measures);
  // A song read from a score has its own order; only a MIDI file's needs jumps inferred.
  const fromScore = song.measures.some((m, i) => m.sourceIndex !== i);
  const inferred = fromScore
    ? []
    : inferredOrders(layout.bars, repeatMarks(layout.bars), notes, heads, shown);
  let best: SongAlignment | null = null;
  let bestCost = Infinity;
  for (const candidate of [...shown, ...inferred]) {
    const result = alignOrder(candidate.order, heads, notes, rests);
    if (
      candidate.name === 'inferred' &&
      !replaysClosely(result.barOfMeasure, heads, notes, rests)
    ) {
      continue;
    }
    const cost =
      result.cost + (candidate.prior ?? 0) / Math.max(1, notes.length, candidate.order.length);
    if (!best || cost < bestCost - 1e-9) {
      best = { ...result, candidate: candidate.name };
      bestCost = cost;
    }
  }
  return best ?? { barOfMeasure: notes.map(() => null), cost: 1, candidate: 'written' };
}

/**
 * Whether the measures an alignment puts on a bar a second time (not a multi-bar rest's own bars)
 * match that bar's heads within REPLAY_MISMATCH on average: the evidence an inferred jump needs.
 */
function replaysClosely(
  barOfMeasure: readonly (number | null)[],
  heads: readonly (number | undefined)[],
  notes: readonly number[],
  rests: readonly (number | undefined)[],
): boolean {
  const used = new Set<number>();
  let sum = 0;
  let count = 0;
  barOfMeasure.forEach((bar, i) => {
    if (bar === null) return;
    const again = used.has(bar) && barOfMeasure[i - 1] !== bar;
    used.add(bar);
    const h = heads[bar];
    if (!again || h === undefined || rests[bar] !== undefined) return;
    sum += mismatch(notes[i] ?? 0, h);
    count += 1;
  });
  return count === 0 || sum / count <= REPLAY_MISMATCH;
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
