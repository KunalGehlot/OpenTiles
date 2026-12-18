import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { closeOptions, practiceControls } from './practice-helpers';

// Score views (PLAN.md P1-15, P2-11, P1-24): Verovio draws the score, the cursor follows the
// practice session and the hardest bars are marked after a run.

/** Cursor position relative to the start of the drawn score, in CSS pixels. */
function cursorX(page: Page): Promise<number> {
  return page.evaluate(() => {
    const cursor = document.querySelector('[data-testid="score-cursor"]');
    const strip = document.querySelector('[data-testid="score-strip"]');
    if (!cursor || !strip || (cursor as HTMLElement).hidden) return -1;
    return cursor.getBoundingClientRect().left - strip.getBoundingClientRect().left;
  });
}

test('the scrolling score draws a catalogue piece and its cursor follows the notes', async ({
  page,
}) => {
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await page.getByRole('button', { name: 'Right', exact: true }).click();
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  const svg = page.locator('[data-testid="score-strip"] > svg');
  await expect(svg).toBeVisible({ timeout: 20_000 });
  expect(await page.locator('[data-testid="score-strip"] g.note').count()).toBeGreaterThan(10);
  await expect(page.locator('[data-testid="score-cursor"]')).toBeVisible();
  await expect(page.locator('g.note.ot-expected')).not.toHaveCount(0);
  const start = await cursorX(page);
  expect(start).toBeGreaterThan(0);

  const stats = page.locator('.stats');
  await page.keyboard.press('KeyD'); // E4
  await expect(stats).toContainText('Step 2/');
  await page.keyboard.press('KeyD'); // E4
  await expect(stats).toContainText('Step 3/');
  await expect(page.locator('g.note.ot-correct')).toHaveCount(2);
  await expect.poll(() => cursorX(page)).toBeGreaterThan(start + 10);

  // A wrong key turns the expected note red.
  await page.keyboard.press('KeyA'); // C4, F4 expected
  await expect(page.locator('g.note.ot-wrong')).not.toHaveCount(0);
});

test('the Sheet tab shows a catalogue piece in engraved pages, fits a third of an iPad and turns pages with the keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 768 });
  await page.goto('./#/practice/catalogue/minuet-in-g');
  // One Sheet tab for the engraved pages and the learner's PDF (P5-17).
  // At a third of an iPad the view switch is in Options (P5-09).
  const view = (await practiceControls(page)).getByRole('group', { name: 'View' });
  await expect(view.getByRole('button')).toHaveText(['Falling notes', 'Score', 'Sheet']);
  await view.getByRole('button', { name: 'Sheet' }).click();
  await expect(view.getByRole('button', { name: 'Sheet' })).toHaveAttribute('aria-pressed', 'true');
  await closeOptions(page);
  await expect(page.getByRole('region', { name: 'Score, page view' })).toBeVisible();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  const pager = page.locator('.ot-score-pager');
  await expect(pager).toContainText(/Page 1 of \d+/);
  // The engraver fits the pages to the final width after the first ones appear: read the page
  // count once it holds still, not from the first drawing.
  await expect
    .poll(
      async () => {
        const before = await pager.textContent();
        await page.waitForTimeout(300);
        return before === (await pager.textContent()) ? before : 'still engraving';
      },
      { timeout: 20_000 },
    )
    .toMatch(/Page 1 of \d+/);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);
  // A minuet on a third of an iPad takes several pages, so page turning is always tested.
  const total = Number((await pager.textContent())?.match(/of (\d+)/)?.[1] ?? 1);
  expect(total).toBeGreaterThan(1);
  await page.keyboard.press('PageDown');
  await expect(pager).toContainText('Page 2 of');
  await page.keyboard.press('PageUp');
  await expect(pager).toContainText('Page 1 of');
  // Fingering from the score (P2-12).
  await expect(page.locator('[data-testid="score-strip"] g.fing')).not.toHaveCount(0);
});

test('the score engraver is precached for offline use and loaded only on demand', async ({
  page,
  request,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await expect(page.locator('canvas')).toBeVisible();
  expect(requests.some((u) => u.includes('verovio'))).toBe(false);
  const sw = await (await request.get('./sw.js')).text();
  expect(sw).toMatch(/"assets\/verovio-module-[\w-]+\.js"/);
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  // Nothing is fetched from another origin (hard rule 5).
  const origin = new URL(page.url()).origin;
  expect(requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:'))).toEqual([]);
});

/** A self-made one-bar MusicXML file (CC0): C4 D4 E4 for the right hand. */
const TINY_SCORE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>Three notes</work-title></work>
<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key>
<time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>
<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>
<note><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><type>half</type></note>
</measure></part></score-partwise>`;

test('the hardest bars are marked on the score after a run', async ({ page }) => {
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Import a file…' }).click();
  await page.getByRole('checkbox').check();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Continue' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'three-notes.musicxml',
    mimeType: 'application/vnd.recordare.musicxml+xml',
    buffer: Buffer.from(TINY_SCORE),
  });
  await page.getByRole('button', { name: 'Save to my library' }).click();
  await expect(page).toHaveURL(/#\/practice\/library\//);
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('KeyA'); // C4
  await page.keyboard.press('KeyF'); // F4: wrong
  await page.keyboard.press('KeyS'); // D4
  await page.keyboard.press('KeyD'); // E4
  await expect(page.getByText(/Hardest bars: 1/)).toBeVisible();
  await expect(page.locator('[data-testid="score-strip"] .ot-hardest')).toHaveCount(1);
});

/**
 * A two-track MIDI file as notation software exports one (self-made, CC0): right hand C4 D4 E4 F4
 * then G4, left hand C3 then G2, 480 ticks a beat, each note sounding for 95 % of its value.
 */
function twoBarMidi(): Buffer {
  const varlen = (v: number) => {
    const out = [v & 0x7f];
    while ((v >>= 7) > 0) out.unshift((v & 0x7f) | 0x80);
    return out;
  };
  const track = (notes: [beat: number, pitch: number, beats: number][]) => {
    const events: [number, number[]][] = [];
    for (const [beat, pitch, beats] of notes) {
      events.push(
        [beat * 480, [0x90, pitch, 80]],
        [Math.round((beat + beats * 0.95) * 480), [0x80, pitch, 0]],
      );
    }
    events.sort((a, b) => a[0] - b[0] || (a[1][0] ?? 0) - (b[1][0] ?? 0));
    const bytes: number[] = [];
    let last = 0;
    for (const [tick, data] of events) {
      bytes.push(...varlen(tick - last), ...data);
      last = tick;
    }
    bytes.push(0, 0xff, 0x2f, 0);
    return [0x4d, 0x54, 0x72, 0x6b, 0, 0, bytes.length >> 8, bytes.length & 0xff, ...bytes];
  };
  return Buffer.from([
    ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 0x01, 0xe0],
    ...track([
      [0, 60, 1],
      [1, 62, 1],
      [2, 64, 1],
      [3, 65, 1],
      [4, 67, 4],
    ]),
    ...track([
      [0, 48, 4],
      [4, 43, 4],
    ]),
  ]);
}

test('a MIDI import gets a score written from its notes, with a cursor and note colours', async ({
  page,
}) => {
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Import a file…' }).click();
  await page.getByRole('checkbox').check();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Continue' }).click();
  await (
    await chooser
  ).setFiles({ name: 'two-bars.mid', mimeType: 'audio/midi', buffer: twoBarMidi() });
  await page.getByRole('button', { name: 'Save to my library' }).click();
  await expect(page).toHaveURL(/#\/practice\/library\//);
  await page.getByRole('button', { name: 'Right', exact: true }).click();
  const view = page.getByRole('group', { name: 'View' });
  await expect(view.getByRole('button', { name: 'Score' })).toBeEnabled();
  await view.getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('This score was made from the MIDI file')).toBeVisible();
  // Both staves: seven notes, no note left unlinked.
  await expect(page.locator('[data-testid="score-strip"] g.note')).toHaveCount(7);
  await expect(page.getByText('could not be matched')).toHaveCount(0);
  await expect(page.locator('[data-testid="score-cursor"]')).toBeVisible();
  await expect(page.locator('g.note.ot-expected')).toHaveCount(1);
  const start = await cursorX(page);
  expect(start).toBeGreaterThan(0);

  const stats = page.locator('.stats');
  await page.keyboard.press('KeyA'); // C4
  await expect(stats).toContainText('Step 2/');
  await page.keyboard.press('KeyS'); // D4
  await expect(stats).toContainText('Step 3/');
  await expect(page.locator('g.note.ot-correct')).toHaveCount(2);
  await expect.poll(() => cursorX(page)).toBeGreaterThan(start + 10);
  // A wrong key turns the expected E4 red.
  await page.keyboard.press('KeyG'); // G4
  await expect(page.locator('g.note.ot-wrong')).toHaveCount(1);
});

/** A two-track MIDI file from note ticks at 480 a beat: [on, off, pitch] per note. */
function tickMidi(tracks: [on: number, off: number, pitch: number][][]): Buffer {
  const varlen = (v: number) => {
    const out = [v & 0x7f];
    while ((v >>= 7) > 0) out.unshift((v & 0x7f) | 0x80);
    return out;
  };
  const track = (notes: [number, number, number][]) => {
    const events: [number, number[]][] = notes.flatMap(([on, off, pitch]): [number, number[]][] => [
      [on, [0x90, pitch, 80]],
      [off, [0x80, pitch, 0]],
    ]);
    events.sort((a, b) => a[0] - b[0] || (a[1][0] ?? 0) - (b[1][0] ?? 0));
    const bytes: number[] = [];
    let last = 0;
    for (const [tick, data] of events) {
      bytes.push(...varlen(tick - last), ...data);
      last = tick;
    }
    bytes.push(0, 0xff, 0x2f, 0);
    return [0x4d, 0x54, 0x72, 0x6b, 0, 0, bytes.length >> 8, bytes.length & 0xff, ...bytes];
  };
  return Buffer.from([
    ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, 0x01, 0xe0],
    ...tracks.flatMap(track),
  ]);
}

test('a MIDI file’s grace note is drawn as one, linked to its note (P5-13)', async ({ page }) => {
  // As MuseScore exports an acciaccatura: E4 on beat 2 for a moment, D4 after it, off the grid.
  const upper: [number, number, number][] = [
    [0, 479, 60],
    [480, 541, 64],
    [542, 958, 62],
    [960, 1439, 64],
    [1440, 1919, 65],
    [1920, 2399, 67],
    [2400, 2879, 65],
    [2880, 3359, 64],
    [3360, 3839, 62],
  ];
  const lower: [number, number, number][] = [
    [0, 1919, 48],
    [1920, 3839, 43],
  ];
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Import a file…' }).click();
  await page.getByRole('checkbox').check();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Continue' }).click();
  await (
    await chooser
  ).setFiles({ name: 'grace.mid', mimeType: 'audio/midi', buffer: tickMidi([upper, lower]) });
  await page.getByRole('button', { name: 'Save to my library' }).click();
  await expect(page).toHaveURL(/#\/practice\/library\//);
  await page.getByRole('button', { name: 'Right', exact: true }).click();
  const view = page.getByRole('group', { name: 'View' });
  await expect(view.getByRole('button', { name: 'Score' })).toBeEnabled();
  await view.getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  // Every note has its glyph, the grace note included, and it is drawn as a grace note.
  await expect(page.locator('[data-testid="score-strip"] g.note')).toHaveCount(11);
  await expect(page.getByText('could not be matched')).toHaveCount(0);
  // The grace note (bar 1's second note element) is drawn small, next to the full-size C4.
  const headHeight = (id: string) =>
    page.evaluate((prefix) => {
      const note = [...document.querySelectorAll('[data-testid="score-strip"] g.note')].find((g) =>
        g.id.startsWith(prefix),
      );
      const head = note?.querySelector('.notehead') ?? note;
      return head ? (head as SVGGraphicsElement).getBoundingClientRect().height : 0;
    }, id);
  const full = await headHeight('p0-m0-n0');
  expect(full).toBeGreaterThan(0);
  expect(await headHeight('p0-m0-n1')).toBeLessThan(full * 0.9);
  // Wait mode asks for C4, then the grace note E4, then D4.
  const stats = page.locator('.stats');
  await page.keyboard.press('KeyA'); // C4
  await expect(stats).toContainText('Step 2/');
  await expect(page.locator('g.note.ot-expected')).toHaveCount(1);
  await page.keyboard.press('KeyD'); // E4, the grace note
  await expect(stats).toContainText('Step 3/');
  await page.keyboard.press('KeyS'); // D4
  await expect(stats).toContainText('Step 4/');
  await expect(page.locator('g.note.ot-correct')).toHaveCount(3);
});

test('the scrolling score keeps the play bar in the middle, shows no scroll bar and can be dragged', async ({
  page,
}) => {
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await page.getByRole('button', { name: 'Right', exact: true }).click();
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  const host = page.locator('.ot-score-host');
  // Nothing to scroll with a bar: the score is moved by transform.
  expect(await host.evaluate((el) => getComputedStyle(el).overflowX)).toBe('hidden');
  expect(
    await host.evaluate((el) => (el as HTMLElement).offsetHeight - el.clientHeight),
  ).toBeLessThanOrEqual(0);

  const barOffset = () =>
    page.evaluate(() => {
      const h = document.querySelector('.ot-score-host')?.getBoundingClientRect();
      const c = document.querySelector('[data-testid="score-cursor"]')?.getBoundingClientRect();
      return h && c ? c.left - (h.left + h.width / 2) : NaN;
    });
  for (let i = 0; i < 4; i++) await page.keyboard.press('KeyD'); // E4 E4 F4 G4 need other keys; any press
  await expect.poll(async () => Math.abs(await barOffset())).toBeLessThan(3);

  // A drag scrubs: the score moves under the play bar, which stays in the middle (P4-18).
  const box = await host.boundingBox();
  if (!box) throw new Error('no score box');
  const before = await page.evaluate(
    () => document.querySelector('.ot-score-mover')?.getAttribute('style') ?? '',
  );
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 6 });
  expect(Math.abs(await barOffset())).toBeLessThan(3);
  await page.mouse.up();
  const after = await page.evaluate(
    () => document.querySelector('.ot-score-mover')?.getAttribute('style') ?? '',
  );
  expect(after).not.toEqual(before);
  await expect.poll(async () => Math.abs(await barOffset())).toBeLessThan(3);
});

test('dragging the score scrubs through the piece, back and forth, and Play starts there', async ({
  page,
}) => {
  await page.goto('./#/practice/catalogue/silent-night');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  const host = page.locator('.ot-score-host');
  const box = await host.boundingBox();
  if (!box) throw new Error('no score box');
  const barOffset = () =>
    page.evaluate(() => {
      const h = document.querySelector('.ot-score-host')?.getBoundingClientRect();
      const c = document.querySelector('[data-testid="score-cursor"]')?.getBoundingClientRect();
      return h && c ? c.left - (h.left + h.width / 2) : NaN;
    });
  const step = async () =>
    Number(/Step (\d+)\//.exec((await page.locator('.stats').textContent()) ?? '')?.[1]);
  const y = box.y + box.height / 2;
  const drag = async (from: number, to: number) => {
    await page.mouse.move(box.x + box.width * from, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * to, y, { steps: 10 });
    // Hold still before letting go, so it does not coast.
    await page.waitForTimeout(150);
    await page.mouse.up();
  };

  expect(await step()).toBe(1);
  const home = await scoreOffset(page);
  // Forward: drag the score to the left.
  await drag(0.8, 0.2);
  await expect.poll(step).toBeGreaterThan(3);
  const forward = await step();
  expect(Math.abs(await barOffset())).toBeLessThan(3);
  // Back: drag it to the right again, a little less far.
  await drag(0.3, 0.6);
  await expect.poll(step).toBeLessThan(forward);
  expect(await step()).toBeGreaterThan(1);
  expect(Math.abs(await barOffset())).toBeLessThan(3);

  // Listen starts from the scrubbed place, not from the beginning.
  const offset = () =>
    page.evaluate(() => {
      const mover = document.querySelector('.ot-score-mover') as HTMLElement | null;
      const m = /translate3d\((-?[\d.]+)px/.exec(mover?.style.transform ?? '');
      return m ? -Number(m[1]) : 0;
    });
  const scrubbed = await offset();
  expect(scrubbed).toBeGreaterThan(40);
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  // Changing mode rebuilds the run; scrub again, then play.
  await drag(0.8, 0.5);
  const from = await offset();
  expect(from).toBeGreaterThan(40);
  // Every frame's offset from here on: Play must neither jump back to the start nor do nothing.
  await page.evaluate(() => {
    const w = window as unknown as { playOffsets: number[] };
    w.playOffsets = [];
    const sample = () => {
      const mover = document.querySelector('.ot-score-mover') as HTMLElement | null;
      const m = /translate3d\((-?[\d.]+)px/.exec(mover?.style.transform ?? '');
      if (m) w.playOffsets.push(-Number(m[1]));
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(offset, { timeout: 10_000 }).toBeGreaterThan(from + 20);
  const seen = await page.evaluate(
    () => (window as unknown as { playOffsets: number[] }).playOffsets,
  );
  // Listen backs up by its 1.5 s lead-in before the scrubbed note, never to the start.
  expect(seen.length).toBeGreaterThan(0);
  expect(Math.min(...seen)).toBeGreaterThan((home + from) / 2);
  expect(Math.abs(await barOffset())).toBeLessThan(3);
});

/** Horizontal offset of the scrolling score, in CSS pixels (0 = at the start). */
function scoreOffset(page: Page): Promise<number> {
  return page.evaluate(() => {
    const mover = document.querySelector('.ot-score-mover') as HTMLElement | null;
    const m = /translate3d\((-?[\d.]+)px/.exec(mover?.style.transform ?? '');
    return m ? -Number(m[1]) : 0;
  });
}

/** The play bar's distance from the middle of the scrolling view, in CSS pixels. */
function barOffset(page: Page): Promise<number> {
  return page.evaluate(() => {
    const h = document.querySelector('.ot-score-host')?.getBoundingClientRect();
    const c = document.querySelector('[data-testid="score-cursor"]')?.getBoundingClientRect();
    return h && c ? c.left - (h.left + h.width / 2) : NaN;
  });
}

test('the scrolling score glides back to its start after a listen run, like a drag', async ({
  page,
}) => {
  await page.goto('./#/practice/catalogue/joy-to-the-world');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  // The first note waits under the play bar, where Play puts it, so starting does not jump.
  await expect.poll(() => barOffset(page).then(Math.abs)).toBeLessThan(3);
  const startX = await cursorX(page);
  const startOffset = await scoreOffset(page);
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  // The score moves past the play bar while the piece plays ...
  await expect.poll(() => scoreOffset(page), { timeout: 15_000 }).toBeGreaterThan(startOffset + 40);
  // ... and on the way back the play bar stays in the middle, every frame, as in a drag.
  await page.evaluate(() => {
    const w = window as unknown as { returnSamples: { offset: number; bar: number }[] };
    w.returnSamples = [];
    const sample = () => {
      const mover = document.querySelector('.ot-score-mover') as HTMLElement | null;
      const m = /translate3d\((-?[\d.]+)px/.exec(mover?.style.transform ?? '');
      const h = document.querySelector('.ot-score-host')?.getBoundingClientRect();
      const c = document.querySelector('[data-testid="score-cursor"]') as HTMLElement | null;
      const r = c?.getBoundingClientRect();
      if (m && h && r && !c?.hidden) {
        w.returnSamples.push({ offset: -Number(m[1]), bar: r.left - (h.left + h.width / 2) });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await expect.poll(() => scoreOffset(page), { timeout: 30_000 }).toBeCloseTo(startOffset, 0);
  const samples = await page.evaluate(
    () => (window as unknown as { returnSamples: { offset: number; bar: number }[] }).returnSamples,
  );
  const moving = samples.filter((s, i) => i > 0 && s.offset < (samples[i - 1]?.offset ?? 0) - 1);
  // A jump is one moving frame. The glide takes 0.6 to 1.4 s, which CI's WebKit drew in as few as
  // five frames, so three show it glided.
  expect(moving.length).toBeGreaterThanOrEqual(3);
  for (const s of moving) expect(Math.abs(s.bar)).toBeLessThan(3);
  // The play bar is back on the first note, not left on the last one.
  await expect.poll(() => cursorX(page), { timeout: 10_000 }).toBeCloseTo(startX, -1);
});

test('the scrolling score returns to its start after a wait-mode run', async ({ page }) => {
  await page.goto('./#/practice/catalogue/joy-to-the-world-melody');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => barOffset(page).then(Math.abs)).toBeLessThan(3);
  const startX = await cursorX(page);
  const startOffset = await scoreOffset(page);
  // C5 B4 A4 G4 F4 E4 D4 C4 G4 A4 A4 B4 B4 C5 on the computer keys.
  const keys = ['K', 'J', 'H', 'G', 'F', 'D', 'S', 'A', 'G', 'H', 'H', 'J', 'J', 'K'];
  for (const [i, key] of keys.entries()) {
    await page.keyboard.press(`Key${key}`);
    if (i === 8) expect(await scoreOffset(page)).toBeGreaterThan(startOffset + 20);
    await page.waitForTimeout(250);
  }
  await expect(page.locator('.stats')).toContainText('✓ 14', { timeout: 10_000 });
  await expect.poll(() => scoreOffset(page), { timeout: 20_000 }).toBeCloseTo(startOffset, 0);
  await expect.poll(() => cursorX(page), { timeout: 10_000 }).toBeCloseTo(startX, -1);
});

test('the engraved pages go back to the first page after a run', async ({ page }) => {
  // Greensleeves: several pages at every page-view height, now that the pages are fitted to the
  // view (P5-09); a shorter piece fits one page on the ipad project. Its run takes about 25 s.
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 700, height: 600 });
  await page.goto('./#/practice/catalogue/greensleeves-melody');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  const pager = page.locator('.ot-score-pager');
  await expect(pager).toContainText(/Page 1 of \d+/);
  const total = Number((await pager.textContent())?.match(/of (\d+)/)?.[1] ?? 1);
  expect(total).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  // The pages turn during the run, so being back on page 1 afterwards means something.
  await expect(pager).toContainText('Page 2 of', { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(pager).toContainText('Page 1 of', { timeout: 10_000 });
});

test('a foot pedal’s own key, chosen in Settings, turns the engraved pages (P2-15)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await page.goto('./#/settings');
  await page.getByRole('checkbox', { name: 'Turn pages with a foot pedal' }).check();
  await page.getByRole('combobox', { name: 'Next page' }).selectOption({ label: 'Enter' });
  // Greensleeves: several pages at every page-view height, now that the pages are fitted to the
  // view (P5-09); a shorter piece fits one page on the ipad project.
  await page.goto('./#/practice/catalogue/greensleeves-melody');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  const pager = page.locator('.ot-score-pager');
  await expect(pager).toContainText(/Page 1 of \d+/);
  const total = Number((await pager.textContent())?.match(/of (\d+)/)?.[1] ?? 1);
  expect(total, 'the piece has more than one page here').toBeGreaterThan(1);
  // Nothing has focus that Enter would press.
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  // The pedal's keys are listened to once the page view is set up, a moment after it shows:
  // Enter is pressed again only while page 1 is still showing, so one press never turns two pages.
  await expect(async () => {
    if ((await pager.textContent())?.includes('Page 1 of')) await page.keyboard.press('Enter');
    await expect(pager).toContainText('Page 2 of', { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  // The usual keys still turn back.
  await page.keyboard.press('PageUp');
  await expect(pager).toContainText('Page 1 of');
});

/**
 * Counts the engraver's opens and closes: its own messages to its worker carry a score number.
 * With `openDelay` the worker hears of each open that much later, as on a slow iPad.
 */
async function countEngraved(
  page: Page,
  openDelay = 0,
): Promise<() => Promise<{ open: number; close: number }>> {
  await page.addInitScript((delay) => {
    const w = window as unknown as { __engraved: { open: number; close: number } };
    w.__engraved = { open: 0, close: 0 };
    const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const m = args[0] as { type?: string; score?: unknown } | null;
      if (m && typeof m.score === 'number') {
        if (m.type === 'open') w.__engraved.open += 1;
        if (m.type === 'close') w.__engraved.close += 1;
        if (m.type === 'open' && delay > 0) {
          setTimeout(() => post.apply(this, args), delay);
          return;
        }
      }
      post.apply(this, args);
    };
  }, openDelay);
  return () =>
    page.evaluate(
      () => (window as unknown as { __engraved: { open: number; close: number } }).__engraved,
    );
}

test('every score opened in the engraver is closed again (P5-13)', async ({ page }) => {
  const counts = await countEngraved(page);
  const view = page.getByRole('group', { name: 'View' });
  const drawn = page.locator('[data-testid="score-strip"] g.note').first();

  await page.goto('./#/practice/catalogue/ode-to-joy');
  await view.getByRole('button', { name: 'Score' }).click();
  await expect(drawn).toBeVisible({ timeout: 20_000 });
  // Away from the score and back, then two drills one after the other.
  await view.getByRole('button', { name: 'Falling notes' }).click();
  await view.getByRole('button', { name: 'Score' }).click();
  await expect(drawn).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => (location.hash = '#/practice/drill/treble.0.1.notes.1.123'));
  await expect(drawn).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => (location.hash = '#/practice/drill/treble.0.1.notes.1.124'));
  await expect(drawn).toBeVisible({ timeout: 20_000 });
  expect((await counts()).open).toBeGreaterThanOrEqual(4);
  // Leaving practice closes the last one: none is left open in the worker.
  await page.evaluate(() => (location.hash = '#/library'));
  await expect
    .poll(async () => {
      const c = await counts();
      return c.open - c.close;
    })
    .toBe(0);
});

test('a score still opening when its view goes is closed too (P5-13)', async ({ page }) => {
  // The view is gone before the worker has opened the score, so only the open's answer can close
  // it. This one used to stay open: seen now and then on CI's slower WebKit.
  const counts = await countEngraved(page, 1500);
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  await expect.poll(async () => (await counts()).open).toBe(1);
  await page.evaluate(() => (location.hash = '#/library'));
  await expect(page.getByRole('heading', { name: 'My library' })).toBeVisible();
  await expect
    .poll(
      async () => {
        const c = await counts();
        return c.open - c.close;
      },
      { timeout: 10_000 },
    )
    .toBe(0);
});

test('the piece can be shifted by semitones during practice (P5-04)', async ({ page }) => {
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await page.getByRole('button', { name: 'Right', exact: true }).click();
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  // C major: no sharps or flats in the key signature.
  const keyAccidentals = page.locator('[data-testid="score-strip"] g.keyAccid');
  await expect(keyAccidentals).toHaveCount(0);

  await page.getByRole('button', { name: 'Options' }).click();
  const up = page.getByRole('button', { name: 'Up a semitone' });
  await up.click();
  await up.click();
  await expect(page.getByTestId('transpose')).toHaveText('+2');
  await expect(page.getByRole('status').filter({ hasText: 'Transposed' })).toHaveText(
    'Transposed up 2 semitones.',
  );
  // The score is engraved again in D major.
  await expect(keyAccidentals).not.toHaveCount(0, { timeout: 20_000 });
  await page.keyboard.press('Escape');

  // The tune starts on E4, now F♯4: E4 is wrong, F♯4 moves on.
  const stats = page.locator('.stats');
  await page.keyboard.press('KeyD'); // E4
  await expect(page.locator('g.note.ot-wrong')).not.toHaveCount(0);
  await expect(stats).toContainText('Step 1/');
  await page.keyboard.press('KeyT'); // F♯4
  await expect(stats).toContainText('Step 2/');

  await page.getByRole('button', { name: 'Options' }).click();
  const down = page.getByRole('button', { name: 'Down a semitone' });
  await down.click();
  await down.click();
  await expect(page.getByTestId('transpose')).toHaveText('0');
  await expect(page.getByRole('status').filter({ hasText: 'Transposed' })).toHaveCount(0);
  await expect(keyAccidentals).toHaveCount(0, { timeout: 20_000 });
});

test('a piece opens in the key it was last moved to (P5-04)', async ({ page }) => {
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await page.getByRole('button', { name: 'Options' }).click();
  await page.getByRole('button', { name: 'Down a semitone' }).click();
  await expect(page.getByTestId('transpose')).toHaveText('−1');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('opentiles:setting:pieceShifts')))
    .toBe('{"catalogue:ode-to-joy":-1}');

  // Another piece keeps its own key.
  await page.goto('./#/practice/catalogue/twinkle-twinkle');
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(page.getByTestId('transpose')).toHaveText('0');

  await page.reload();
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await expect(page.getByRole('status').filter({ hasText: 'Transposed' })).toHaveText(
    'Transposed down a semitone.',
  );
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(page.getByTestId('transpose')).toHaveText('−1');
  // Back to 0 forgets it.
  await page.getByRole('button', { name: 'Up a semitone' }).click();
  await expect(page.getByTestId('transpose')).toHaveText('0');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('opentiles:setting:pieceShifts')))
    .toBe('{}');
  await page.reload();
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(page.getByTestId('transpose')).toHaveText('0');
});
