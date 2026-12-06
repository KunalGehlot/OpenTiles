// What the engraver worker does (P5-13), run in Node with Verovio: a catalogue piece laid out as
// pages that fit a view and as one long system, every measure on a page, every note linked; a
// score written from a MIDI file linked by its refs. The scores are the catalogue's own (public
// domain or CC0) and a MIDI file generated in the song-model tests' style here.
import { readFileSync } from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { describe, expect, it } from 'vitest';
import { parseMusicXml } from '@opentiles/song-model';
import type { DomParserLike } from '@opentiles/song-model';
import {
  drawPages,
  layoutOptions,
  layoutPagesToFit,
  linkScore,
  MIN_PAGE_SCALE,
  pageHeightPx,
} from '../src/views/score/engrave-core';
import { measureOrderFromSvg } from '../src/views/score/glyph-map';
import { scoreFor } from '../src/views/score/notation';
import { createToolkit } from '../src/views/score/verovio';

const domParser = new DOMParser() as unknown as DomParserLike;
const score = (slug: string) =>
  readFileSync(
    new URL(`../../../catalogue/pieces/${slug}/score.musicxml`, import.meta.url),
    'utf8',
  );
const minuet = score('minuet-in-g');
const elise = score('fur-elise-complete');

describe('the engraver’s work (P5-13)', () => {
  it('lays a long piece out as pages and as one system, and links every note', async () => {
    const song = parseMusicXml(elise, { domParser });
    const tk = await createToolkit({ kind: 'musicxml', text: elise, transpose: 0 }, {});
    try {
      const pages = drawPages(tk, layoutOptions(700, 500, 'page'));
      expect(pages.pages.length).toBeGreaterThan(1);
      expect(pages.measureIds.length).toBe(new Set(song.measures.map((m) => m.sourceIndex)).size);
      // Each measure maps to the first page it is drawn on, counted from 1, and none is missing.
      const firstPage = pages.measureIds.map((id) => {
        const page = pages.pages.findIndex((svg) => measureOrderFromSvg([svg]).includes(id));
        return page + 1;
      });
      expect(firstPage.every((p) => p >= 1)).toBe(true);
      expect(pages.measurePage.size).toBe(pages.measureIds.length);
      expect(pages.measureIds.map((_, i) => pages.measurePage.get(i))).toEqual(firstPage);
      expect(firstPage[0]).toBe(1);
      expect(firstPage).toEqual([...firstPage].sort((a, b) => a - b));
      // The last page holds measures, and no page number goes beyond the pages drawn.
      expect(Math.max(...firstPage)).toBe(pages.pages.length);
      expect(linkScore(tk, song, pages, false).unmatched).toEqual([]);

      const strip = drawPages(tk, layoutOptions(1200, 300, 'scroll'));
      expect(strip.pages).toHaveLength(1);
      expect(linkScore(tk, song, strip, false).unmatched).toEqual([]);
    } finally {
      tk.destroy();
    }
  }, 30_000);

  it('links a score written from a song by its refs', async () => {
    const song = parseMusicXml(minuet, { domParser });
    const written = scoreFor('midi', undefined, { ...song, format: 'midi' });
    if (written.notation.kind !== 'musicxml') throw new Error('no score');
    const tk = await createToolkit(written.notation, {});
    try {
      const drawn = drawPages(tk, layoutOptions(1200, 300, 'scroll'));
      const links = linkScore(tk, written.song, drawn, true);
      expect(links.unmatched).toEqual([]);
      expect(links.glyphsOf.size).toBe(written.song.notes.length);
    } finally {
      tk.destroy();
    }
  }, 30_000);
});

describe('the page view fits a short view (P5-09)', () => {
  it('reads the height of a drawn page', () => {
    expect(pageHeightPx('<svg width="1100px" height="193px" version="1.1">')).toBe(193);
    expect(pageHeightPx('<svg width="10px" height="12.5px"><svg height="400px">')).toBe(12.5);
    expect(pageHeightPx('<g height="12px">')).toBe(0);
  });

  it('keeps the usual pages for a view as tall as one', async () => {
    const tk = await createToolkit({ kind: 'musicxml', text: minuet, transpose: 0 }, {});
    try {
      const seen: Record<string, unknown>[] = [];
      await layoutPagesToFit(
        async (options) => {
          seen.push(options);
          return drawPages(tk, options);
        },
        1194,
        300,
      );
      expect(seen).toEqual([layoutOptions(1194, 300, 'page')]);
    } finally {
      tk.destroy();
    }
  }, 30_000);

  for (const [slug, text] of [
    ['minuet-in-g', minuet],
    ['fur-elise-complete', elise],
  ] as const) {
    it(`lays ${slug} out so that every page fits a view 104 px tall`, async () => {
      const song = parseMusicXml(text, { domParser });
      const tk = await createToolkit({ kind: 'musicxml', text, transpose: 0 }, {});
      try {
        const scales: number[] = [];
        const t0 = performance.now();
        const drawn = await layoutPagesToFit(
          async (options) => {
            scales.push(Number(options.scale));
            return drawPages(tk, options);
          },
          1100,
          104,
        );
        const ms = performance.now() - t0;
        console.info(`${slug}: scales ${scales.join(' → ')}, ${Math.round(ms)} ms`);
        const heights = drawn.pages.map(pageHeightPx);
        expect(Math.max(...heights)).toBeLessThanOrEqual(104);
        expect(Math.min(...heights)).toBeGreaterThan(0);
        // Smaller than the usual scale, but never below the floor.
        expect(scales[0]).toBe(42);
        expect(scales.at(-1)).toBeLessThan(42);
        expect(scales.at(-1)).toBeGreaterThanOrEqual(MIN_PAGE_SCALE);
        // Every bar is still on a page, and every note is linked.
        expect(drawn.measureIds.length).toBe(new Set(song.measures.map((m) => m.sourceIndex)).size);
        expect(linkScore(tk, song, drawn, false).unmatched).toEqual([]);
      } finally {
        tk.destroy();
      }
    }, 60_000);
  }
});
