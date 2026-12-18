// The learner's own sheet music (P5-14, ADR 0018): a PDF stored on a library piece is drawn in
// the practice screen's Sheet view, its bars are found and matched to the song, and the highlight
// follows the music, repeats included. The PDF and the song are made up here (CC0): engraved-looking
// pages drawn in code (packages/sheet/test/fixtures.ts) and a song with the same bars.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { scanPdf, scorePdf } from '../../../packages/sheet/test/fixtures';
import type { FixtureBar } from '../../../packages/sheet/test/fixtures';
import { recordCspViolations } from './practice-helpers';

/** The elements that reach past the right edge of the window, for a failure message. */
function sticksOut(page: Page): Promise<string> {
  return page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .map((e) => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.right > window.innerWidth + 0.5)
      .slice(0, 12)
      .map(
        ({ e, r }) =>
          `${e.tagName.toLowerCase()}.${String(e.className)} right=${r.right.toFixed(1)}`,
      )
      .join('; '),
  );
}

// Eight written bars, with a repeat of bars 3 to 5: played 1 2 3 4 5 3 4 5 6 7 8.
const HEADS = [3, 5, 6, 4, 7, 2, 5, 6];
const PLAYED = [0, 1, 2, 3, 4, 2, 3, 4, 5, 6, 7];

function sheetPage() {
  const bars: FixtureBar[] = HEADS.map((heads) => ({ width: 120, heads }));
  bars[2] = { ...bars[2]!, start: 'repeat-start' };
  bars[4] = { ...bars[4]!, end: 'repeat-end' };
  bars[7] = { ...bars[7]!, end: 'final' };
  return { systems: [{ bars: bars.slice(0, 4) }, { bars: bars.slice(4) }] };
}

const sheetPdf = () => scorePdf([sheetPage()]);

/** A song in 4/4 at a brisk tempo with the bars played out, as a MIDI file would have them. */
function songOf(played: readonly number[], heads: readonly number[] = HEADS) {
  const measures = played.map((_, index) => ({
    index,
    number: String(index + 1),
    sourceIndex: index,
    startBeat: index * 4,
    lengthBeats: 4,
  }));
  const notes = played.flatMap((bar, index) =>
    Array.from({ length: heads[bar] ?? 0 }, (_, k) => ({
      pitch: 60 + ((bar * 3 + k * 2) % 12),
      startBeat: index * 4 + (k * 4) / (heads[bar] || 1),
      durationBeats: 0.5,
      hand: 'right',
      staff: 1,
      voice: 1,
      part: 0,
      measureIndex: index,
      sourceRefs: [],
    })),
  );
  return {
    title: 'Sheet test',
    format: 'midi',
    notes: notes.map((n, i) => ({ id: `n${i}`, ...n })),
    measures,
    tempos: [{ beat: 0, bpm: 480 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 0 }],
    parts: [{ name: 'Piano' }],
    lengthBeats: played.length * 4,
    warnings: [],
  };
}

const EMPTY_SONG = {
  title: 'Only a sheet',
  format: 'pdf',
  notes: [],
  measures: [],
  tempos: [{ beat: 0, bpm: 120 }],
  timeSignatures: [],
  keySignatures: [],
  parts: [{ name: 'Piano' }],
  lengthBeats: 0,
  warnings: [],
};

/** Puts a piece straight into the library (the app must have opened its database first). */
async function addPiece(
  page: Page,
  piece: { title: string; format: string; song: unknown; pdf?: Uint8Array },
): Promise<number> {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Free piano practice' })).toBeVisible();
  return page.evaluate(
    async ({ title, format, song, pdf }) => {
      const open = () =>
        new Promise<IDBDatabase | null>((resolve, reject) => {
          const request = indexedDB.open('opentiles');
          // Not created by the app yet: leave it to the app.
          request.onupgradeneeded = () => request.transaction?.abort();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () =>
            request.error?.name === 'AbortError' ? resolve(null) : reject(request.error);
        });
      // The app's database at version 2 (P6-04): rows in `library`, their bytes in `files`.
      let db = await open();
      for (let i = 0; i < 50 && !db?.objectStoreNames.contains('files'); i++) {
        db?.close();
        await new Promise((r) => setTimeout(r, 100));
        db = await open();
      }
      if (!db) throw new Error('The app did not create its database');
      const tx = db.transaction(['library', 'files'], 'readwrite');
      const row: Record<string, unknown> = {
        title,
        fileName: `${title}.mid`,
        format,
        song,
        settings: { transpose: 0, swapHands: false },
        tags: [],
        addedAt: Date.now(),
        size: 0,
      };
      if (pdf) row.sheet = { fileName: `${title}.pdf`, addedAt: 1, size: pdf.length };
      const id = await new Promise<number>((resolve, reject) => {
        const request = tx.objectStore('library').add(row);
        request.onsuccess = () => resolve(request.result as number);
        request.onerror = () => reject(request.error);
      });
      tx.objectStore('files').put({
        id,
        bytes: new Uint8Array(0),
        ...(pdf ? { sheetBytes: new Uint8Array(pdf) } : {}),
      });
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return id;
    },
    { ...piece, pdf: piece.pdf ? Array.from(piece.pdf) : undefined },
  );
}

/** The map stored on a piece. */
function storedMap(page: Page, key: number) {
  return page.evaluate(
    (id) =>
      new Promise<{ barOfMeasure: number[]; layout: { source: string; bars: unknown[] } } | null>(
        (resolve) => {
          const request = indexedDB.open('opentiles');
          request.onsuccess = () => {
            const get = request.result.transaction('library').objectStore('library').get(id);
            get.onsuccess = () => {
              const item = get.result as {
                sheet?: {
                  map?: { barOfMeasure: number[]; layout: { source: string; bars: unknown[] } };
                };
              };
              resolve(item.sheet?.map ?? null);
              request.result.close();
            };
          };
        },
      ),
    key,
  );
}

/** Records which bar the highlight is on, every frame. */
async function recordBars(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { shownBars: number[] };
    w.shownBars = [];
    const sample = () => {
      const h = document.querySelector('[data-testid="sheet-highlight"]') as HTMLElement | null;
      const bar = h && !h.hidden ? Number(h.dataset.bar) : -1;
      if (bar >= 0 && w.shownBars.at(-1) !== bar) w.shownBars.push(bar);
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

test('the highlight follows a D.C. al Fine and stays on a multi-bar rest for its bars (P5-14)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // Eight written bars: "Fine" over bar 3, a rest of three bars as bar 5, "D.C. al Fine" over bar
  // 8. Played: 1 2 3 4 5 5 5 6 7 8, then from the start to the Fine: 1 2 3.
  const heads = [3, 5, 6, 4, 0, 2, 5, 6];
  const played = [0, 1, 2, 3, 4, 4, 4, 5, 6, 7, 0, 1, 2];
  const bars: FixtureBar[] = heads.map((h) => ({ width: 120, heads: h }));
  bars[2] = { ...bars[2]!, words: [{ text: 'Fine', at: 'end' }], end: 'double' };
  bars[4] = { width: 120, rest: { bars: 3, number: 'text' } };
  bars[7] = { ...bars[7]!, words: [{ text: 'D.C. al Fine', at: 'end' }], end: 'final' };
  const pdf = scorePdf([{ systems: [{ bars: bars.slice(0, 4) }, { bars: bars.slice(4) }] }]);
  const id = await addPiece(page, {
    title: 'Jump test',
    format: 'midi',
    song: songOf(played, heads),
    pdf,
  });
  await page.goto(`./#/practice/library/${id}`);
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  const panel = page.getByRole('region', { name: 'Your sheet music' });
  await expect(panel).toHaveAttribute('data-map', 'ready', { timeout: 30_000 });
  expect((await storedMap(page, id))?.barOfMeasure).toEqual(played);

  await recordBars(page);
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const shown = () => page.evaluate(() => (window as unknown as { shownBars: number[] }).shownBars);
  // After the last bar the highlight goes back to the first and stops at the Fine.
  await expect.poll(shown, { timeout: 30_000 }).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2]);
});

test('the Sheet view draws the learner’s PDF and the highlight follows the music through a repeat', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const problems: string[] = [];
  const csp = await recordCspViolations(page);
  page.on('pageerror', (e) => problems.push(String(e)));
  const id = await addPiece(page, {
    title: 'Sheet test',
    format: 'midi',
    song: songOf(PLAYED),
    pdf: sheetPdf(),
  });
  await page.goto(`./#/practice/library/${id}`);
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  const panel = page.getByRole('region', { name: 'Your sheet music' });
  await expect(panel).toHaveAttribute('data-map', 'ready', { timeout: 30_000 });
  await expect(panel.locator('canvas.ot-sheet-canvas')).toHaveCount(1);
  const highlight = page.getByTestId('sheet-highlight');
  await expect(highlight).toBeVisible();
  await expect(highlight).toHaveAttribute('data-bar', '0');
  await expect(page.getByTestId('sheet-page')).toHaveText('Page 1 of 1');

  // The map is stored on the piece, so the bars are not looked for again next time.
  const stored = (await storedMap(page, id))?.barOfMeasure;
  expect(stored).toEqual(PLAYED);

  await recordBars(page);
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { shownBars: number[] }).shownBars), {
      timeout: 30_000,
    })
    .toEqual(expect.arrayContaining([7]));
  const seen = await page.evaluate(() => (window as unknown as { shownBars: number[] }).shownBars);
  // Bars 3 to 5 twice, then on to the end.
  expect(seen.slice(0, PLAYED.length)).toEqual(PLAYED);
  // Narrow (a third of an iPad) and turned: no sideways scrolling, and the highlight stays.
  for (const size of [
    { width: 320, height: 768 },
    { width: 820, height: 1180 },
    { width: 1180, height: 820 },
  ]) {
    await page.setViewportSize(size);
    await expect(highlight).toBeVisible();
    await expect(panel.locator('canvas.ot-sheet-canvas')).toHaveCount(1);
    // Polled: right after a resize WebKit can report the old width for a moment. On failure the
    // message names what sticks out, since it can depend on the fonts of the machine.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), {
        message: `sideways scroll at ${size.width}px: ${await sticksOut(page)}`,
      })
      .toBeLessThanOrEqual(0);
  }
  expect(problems).toEqual([]);
  expect(await csp()).toEqual([]);
});

test('bars can be adjusted, and the corrections are kept', async ({ page }) => {
  test.setTimeout(90_000);
  const id = await addPiece(page, {
    title: 'Adjust test',
    format: 'midi',
    song: songOf(PLAYED),
    pdf: sheetPdf(),
  });
  await page.goto(`./#/practice/library/${id}`);
  // The count-in moves the place through the first bars; the outlines follow it until it ends.
  await expect(page.getByRole('timer')).toHaveCount(0, { timeout: 10_000 });
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  const panel = page.getByRole('region', { name: 'Your sheet music' });
  await expect(panel).toHaveAttribute('data-map', 'ready', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Adjust bars' }).click();
  await expect(panel.locator('.ot-sheet-outline')).toHaveCount(8);
  // The highlight runs a bar behind from the first bar on.
  await panel.getByRole('button', { name: 'a bar behind' }).click();
  await expect(page.getByTestId('sheet-highlight')).toHaveAttribute('data-bar', '1');
  // A tap in the first bar goes there and marks the place; the barline is added on request.
  // The outlines are placed on the next animation frame, which a slow machine may not have drawn.
  const first = panel.locator('.ot-sheet-outline').first();
  await expect(first).toBeVisible();
  // Keep the box the poll saw: an outline drawn again in between has no box for a moment.
  let placed: { x: number; y: number; width: number; height: number } | null = null;
  await expect
    .poll(async () => {
      placed = await first.boundingBox();
      return placed?.width ?? 0;
    })
    .toBeGreaterThan(0);
  const box = placed as unknown as { x: number; y: number; width: number; height: number };
  const tapFirstBar = () => page.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
  await tapFirstBar();
  await expect(panel.locator('.ot-sheet-mark')).toBeVisible();
  await expect(panel.locator('.ot-sheet-outline')).toHaveCount(8);
  await panel.getByRole('button', { name: 'Add a barline here' }).click();
  await expect(panel.locator('.ot-sheet-outline')).toHaveCount(9);
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect(panel.locator('.ot-sheet-outline')).toHaveCount(8);
  await tapFirstBar();
  await panel.getByRole('button', { name: 'Add a barline here' }).click();
  await expect(panel.locator('.ot-sheet-outline')).toHaveCount(9);
  await panel.getByRole('button', { name: 'Done' }).click();
  await expect(panel.locator('.ot-sheet-outline')).toHaveCount(0);
  // After a reload the corrected bars are still there and not found afresh.
  await page.reload();
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  await expect(panel).toHaveAttribute('data-map', 'ready', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Adjust bars' }).click();
  await expect(panel.locator('.ot-sheet-outline')).toHaveCount(9);
  await expect(panel).not.toHaveAttribute('data-analysis-ms');
});

test('a sheet-only piece opens as a reader, and pieces without a sheet never load pdf.js', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const plain = await addPiece(page, { title: 'No sheet', format: 'midi', song: songOf([0, 1]) });
  await page.goto(`./#/practice/library/${plain}`);
  await expect(page.getByRole('button', { name: 'Listen', exact: true })).toBeVisible();
  // Its Sheet tab shows the score written from its notes, in pages (P5-17).
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.ot-score-pager')).toContainText('Page 1 of 1');
  await expect(page.getByRole('region', { name: 'Your sheet music' })).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(requests.filter((u) => /pdf/i.test(u))).toEqual([]);

  const only = await addPiece(page, {
    title: 'Only a sheet',
    format: 'pdf',
    song: EMPTY_SONG,
    pdf: sheetPdf(),
  });
  await page.goto(`./#/practice/library/${only}`);
  await expect(
    page.getByText(
      'Add the MIDI file of this piece to practise it with falling notes and feedback.',
    ),
  ).toBeVisible();
  const panel = page.getByRole('region', { name: 'Your sheet music' });
  await expect(panel.locator('canvas.ot-sheet-canvas')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeEnabled();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByRole('button', { name: 'Listen', exact: true })).toHaveCount(0);
  expect(requests.some((u) => /assets\/pdf/.test(u))).toBe(true);
});

test('a scanned sheet is read from its page image', async ({ page }) => {
  test.setTimeout(90_000);
  const written = HEADS.map((_, i) => i);
  const id = await addPiece(page, {
    title: 'Scan test',
    format: 'midi',
    song: songOf(written),
    pdf: scanPdf([sheetPage()]),
  });
  await page.goto(`./#/practice/library/${id}`);
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  const panel = page.getByRole('region', { name: 'Your sheet music' });
  await expect(panel).toHaveAttribute('data-map', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('sheet-highlight')).toHaveAttribute('data-bar', '0');
  const map = await storedMap(page, id);
  expect(map?.layout.source).toBe('raster');
  expect(map?.layout.bars).toHaveLength(8);
  expect(map?.barOfMeasure).toEqual(written);
});

test('a remembered Page view opens the Sheet tab: engraved pages, or the learner’s PDF', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const id = await addPiece(page, {
    title: 'Remembered view',
    format: 'midi',
    song: songOf(PLAYED),
    pdf: sheetPdf(),
  });
  // Stored as the app stored it while Page was a tab of its own, before P5-17.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('opentiles');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const tx = request.result.transaction('settings', 'readwrite');
          tx.objectStore('settings').put({ key: 'practiceView', value: 'page' });
          tx.oncomplete = () => {
            request.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  const view = page.getByRole('group', { name: 'View' });
  await page.goto('./#/practice/catalogue/minuet-in-g');
  await expect(view.getByRole('button')).toHaveText(['Falling notes', 'Score', 'Sheet']);
  await expect(view.getByRole('button', { name: 'Sheet' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.ot-score-pager')).toContainText(/Page 1 of \d+/);

  await page.goto(`./#/practice/library/${id}`);
  await expect(view.getByRole('button', { name: 'Sheet' })).toHaveAttribute('aria-pressed', 'true');
  const panel = page.getByRole('region', { name: 'Your sheet music' });
  await expect(panel).toHaveAttribute('data-map', 'ready', { timeout: 30_000 });
  await expect(page.locator('[data-testid="score-strip"]')).toHaveCount(0);
});
