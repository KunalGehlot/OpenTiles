// The jump marks and multi-bar rest numbers a page writes as text (P5-14): "D.C. al Fine", "D.S. al
// Coda", "Fine", "To Coda", "Coda", the segno and coda signs, and the number over a multi-bar rest.
// Engravers that write text as text (MuseScore 3 does, music font signs included as SMuFL code
// points) give these exactly; engravers that outline every glyph give none, and the bar map then
// infers the jumps from the song (align.ts). Pure geometry on the page's text runs.
import type { RepeatMarks } from '@opentiles/song-model';
import type { SheetText } from './drawing';
import type { SheetBar } from './types';

/** What one run of text says, if it is a mark the bar map uses. */
export type TextMark =
  | { kind: 'jump'; jump: NonNullable<RepeatMarks['jump']> }
  | { kind: 'fine' | 'toCoda' | 'segno' | 'coda' }
  | { kind: 'number'; value: number };

// The signs as SMuFL (segno, segnoSerpent1/2; coda, codaSquare) and as Unicode musical symbols.
const SEGNO = /[\uE047\uE04A\uE04B]|\u{1D10B}/u;
const CODA = /[\uE048\uE049]|\u{1D10C}/u;
// SMuFL's time-signature digits (timeSig0 … timeSig9), which engravers use for the rest's number.
const DIGIT_BASE = 0xe080;

/** A run's text with SMuFL digits as plain ones and spacing evened out, in lower case. */
function plain(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    out += code >= DIGIT_BASE && code <= DIGIT_BASE + 9 ? String(code - DIGIT_BASE) : ch;
  }
  return out.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The mark a phrase of text writes, or null. */
export function readMark(text: string): TextMark | null {
  const t = plain(text);
  if (t === '') return null;
  // The jump word, then nothing or "al …" ("D.C.al Fine" and "DC al Fine" too); not a title such
  // as "Da Capo Aria".
  // Between the word and "al" (or "e poi la Coda") a sign may be written: "D.S. 𝄋 al Coda".
  const rest = String.raw`(?: ?(?:[\uE047-\uE04B\u{1D10B}\u{1D10C}] ?)?(?:al|e poi)\b.*| *)$`;
  const dc = new RegExp(String.raw`^(?:d\. ?c\.|dc(?= al\b)|da capo)` + rest, 'u').test(t);
  const ds = new RegExp(String.raw`^(?:d\. ?s\.|ds(?= al\b)|dal segno)` + rest, 'u').test(t);
  if (dc || ds) {
    const fine = /\bal fine\b/.test(t);
    const coda =
      /\b(?:al|la) coda\b/.test(t) || (/\bal\b/.test(t) && CODA.test(t.replace(SEGNO, '')));
    const until = fine ? 'fine' : coda ? 'coda' : undefined;
    return {
      kind: 'jump',
      jump: { to: dc ? 'start' : 'segno', ...(until ? { until } : {}) },
    };
  }
  if (/^fine\.?$/.test(t)) return { kind: 'fine' };
  if (/^to coda\b/.test(t) || (/^to\b/.test(t) && CODA.test(t))) return { kind: 'toCoda' };
  if (/^coda\.?$/.test(t) || (CODA.test(t) && [...t.replace(/\s/g, '')].length === 1)) {
    return { kind: 'coda' };
  }
  if (SEGNO.test(t) && [...t.replace(/\s/g, '')].length === 1) return { kind: 'segno' };
  if (/^\d{1,3}$/.test(t)) return { kind: 'number', value: Number(t) };
  return null;
}

/**
 * Runs on one line joined into phrases: an engraver may write "D.C. al " and "Fine" as two runs,
 * or a number's digits one by one.
 */
export function phrases(texts: readonly SheetText[]): SheetText[] {
  const sorted = texts
    .filter((t) => t.size > 0 && t.text.trim() !== '')
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: SheetText[][] = [];
  for (const t of sorted) {
    const line = lines.find((l) => {
      const first = l[0] as SheetText;
      return Math.abs(first.y - t.y) <= 0.25 * Math.max(first.size, t.size);
    });
    if (line) line.push(t);
    else lines.push([t]);
  }
  const out: SheetText[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    const joined: SheetText[] = [];
    for (const t of line) {
      const prev = joined.at(-1);
      const size = Math.max(prev?.size ?? 0, t.size);
      const gap = prev ? t.x - (prev.x + prev.width) : Infinity;
      if (prev && Math.min(prev.size, t.size) >= 0.6 * size && gap <= 0.8 * size) {
        joined[joined.length - 1] = {
          x: prev.x,
          y: prev.y,
          width: t.x + t.width - prev.x,
          size,
          text: prev.text + (gap > 0.15 * size ? ' ' : '') + t.text,
        };
      } else {
        joined.push({ ...t });
      }
    }
    out.push(...joined);
  }
  return out;
}

/** Where a system's staves are, as the marks need them. */
export interface MarkSystem {
  top: number;
  bottom: number;
  space: number;
  /** The y of each staff's top line, top staff first. */
  staffTops: number[];
}

/**
 * Puts each jump mark on its bar (`bars` are one page's, with `system` counted on the page):
 * D.C., D.S., Fine and To Coda are written at a bar's end, the segno, the coda sign and the word
 * "Coda" at a bar's start. A mark goes to the nearest system above or below it, and is dropped
 * when no bar edge is near.
 */
export function placeMarks(
  texts: readonly SheetText[],
  systems: readonly MarkSystem[],
  bars: SheetBar[],
): void {
  for (const phrase of phrases(texts)) {
    const mark = readMark(phrase.text);
    if (!mark || mark.kind === 'number') continue;
    const system = nearestSystem(systems, phrase);
    if (system < 0) continue;
    const s = systems[system]?.space ?? 1;
    const own = bars.filter((b) => b.system === system);
    const atEnd = mark.kind === 'jump' || mark.kind === 'fine' || mark.kind === 'toCoda';
    const edge = (b: SheetBar) => (atEnd ? b.box.x + b.box.width : b.box.x);
    const at = atEnd ? phrase.x + phrase.width : phrase.x + phrase.width / 2;
    let best: SheetBar | undefined;
    for (const b of own) if (!best || Math.abs(edge(b) - at) < Math.abs(edge(best) - at)) best = b;
    if (!best || Math.abs(edge(best) - at) > 4 * s) continue;
    if (mark.kind === 'jump') best.jump = mark.jump;
    else best[mark.kind] = true;
  }
}

/** The system a text belongs to: the nearest by height, within a few staff spaces of it. */
function nearestSystem(systems: readonly MarkSystem[], t: SheetText): number {
  let best = -1;
  let bestDistance = Infinity;
  systems.forEach((sys, i) => {
    // The middle of the text's line, a little above its baseline.
    const y = t.y - 0.35 * t.size;
    const distance = y < sys.top ? sys.top - y : y > sys.bottom ? y - sys.bottom : 0;
    if (distance <= 10 * sys.space && distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}

/**
 * The number written over the middle of a bar, above one of its staves, if any: the one nearest
 * the bar's middle, so a bar number at the start of a system is not taken for it.
 */
export function restNumber(
  texts: readonly SheetText[],
  system: MarkSystem,
  bar: Pick<SheetBar, 'box'>,
): number | undefined {
  const s = system.space;
  const middle = bar.box.x + bar.box.width / 2;
  let best: { value: number; off: number } | undefined;
  for (const phrase of phrases(texts)) {
    const mark = readMark(phrase.text);
    if (mark?.kind !== 'number' || mark.value < 2) continue;
    const off = Math.abs(phrase.x + phrase.width / 2 - middle);
    if (off > 0.3 * bar.box.width) continue;
    // Its baseline sits at or a little above a staff's top line.
    const above = system.staffTops.some(
      (top) => phrase.y >= top - 4 * s && phrase.y <= top + 0.5 * s,
    );
    if (above && (!best || off < best.off)) best = { value: mark.value, off };
  }
  return best?.value;
}
