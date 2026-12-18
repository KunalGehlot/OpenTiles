// Reads a page's text from pdf.js's text content (`page.getTextContent()`, P5-14): each run's
// string and where its baseline starts, with the viewport applied, in points from the page's
// top-left corner. Only the shape of the content is used, so this package needs no pdf.js at run
// time, as with the operator list (pdfjs.ts).
import type { SheetText } from './drawing';

export interface TextItemLike {
  str?: unknown;
  /** The text matrix in PDF space: [a, b, c, d, e, f], with (e, f) the baseline's start. */
  transform?: unknown;
  /** Advance of the whole run in PDF space. */
  width?: unknown;
}

export interface TextContentLike {
  items: ArrayLike<unknown>;
}

const isNumbers = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length === 6 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/**
 * The text runs of a page. `viewport` is pdf.js's viewport transform at scale 1, which turns PDF
 * space into top-left page space. Runs of only spaces are left out.
 */
export function textsFromTextContent(
  content: TextContentLike,
  viewport: readonly number[],
): SheetText[] {
  const [a = 1, b = 0, c = 0, d = -1, e = 0, f = 0] = viewport;
  const out: SheetText[] = [];
  for (let i = 0; i < content.items.length; i++) {
    const item = content.items[i] as TextItemLike | undefined;
    if (!item || typeof item.str !== 'string' || item.str.trim() === '') continue;
    if (!isNumbers(item.transform)) continue;
    const [ta, tb, tc, td, tx, ty] = item.transform as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    // Rotated text (a vertical title in a margin) says nothing about the bars.
    if (Math.abs(tb) > 1e-3 * Math.abs(ta) || Math.abs(tc) > 1e-3 * Math.abs(td)) continue;
    const scaleX = Math.hypot(a, b);
    const scaleY = Math.hypot(c, d);
    const width = typeof item.width === 'number' && Number.isFinite(item.width) ? item.width : 0;
    out.push({
      x: a * tx + c * ty + e,
      y: b * tx + d * ty + f,
      width: Math.abs(width) * scaleX,
      size: Math.abs(td) * scaleY,
      text: item.str,
    });
  }
  return out;
}
