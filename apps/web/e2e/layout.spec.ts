import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { scorePdf } from '../../../packages/sheet/test/fixtures';
import type { FixtureBar } from '../../../packages/sheet/test/fixtures';
import {
  chooseView,
  closeOptions,
  optionsButton,
  practiceControls,
  practiceReady,
} from './practice-helpers';

// Safari checklist (spec §5, PLAN.md P1-27): iPad Split View and Slide Over at ⅓ width, phones,
// and rotation. Real iPads are still checked by hand before each release.

const SPLIT_VIEW_THIRD = { width: 320, height: 768 };
/** The view switch's name in each language. */
const viewName: Record<string, string> = { en: 'View', de: 'Ansicht', fr: 'Affichage' };

interface Layout {
  pageWidth: number;
  viewportWidth: number;
  viewportHeight: number;
  canvasTop: number;
  canvasBottom: number;
  canvasHeight: number;
}

function measure(page: Page): Promise<Layout> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const canvas = document.querySelector('canvas')?.getBoundingClientRect();
    return {
      pageWidth: doc.scrollWidth,
      viewportWidth: doc.clientWidth,
      viewportHeight: doc.clientHeight,
      canvasTop: canvas?.top ?? 0,
      canvasBottom: canvas?.bottom ?? 0,
      canvasHeight: canvas?.height ?? 0,
    };
  });
}

/**
 * Centre of the bottom part of the key the practice view highlights for the right hand, read from
 * the canvas pixels so the test does not depend on the piece's keyboard range.
 */
function expectedKeyPoint(page: Page): Promise<{ x: number; y: number } | null> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return null;
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.width / rect.width;
    const row = Math.round(canvas.height - 3 * scale);
    const data = ctx.getImageData(0, row, canvas.width, 1).data;
    // The right-hand colour, read from the design token so a new palette needs no change here
    // (tokens.css keeps it a plain #rrggbb, which is also what the canvas can use).
    const token = getComputedStyle(document.documentElement).getPropertyValue('--hand-right');
    const rgb = parseInt(token.trim().slice(1), 16);
    const [red, green, blue] = [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
    const isRight = (i: number) =>
      Math.abs((data[i] ?? 0) - red) < 12 &&
      Math.abs((data[i + 1] ?? 0) - green) < 12 &&
      Math.abs((data[i + 2] ?? 0) - blue) < 12;
    let first = -1;
    let last = -1;
    for (let x = 0; x < canvas.width; x++) {
      if (!isRight(x * 4)) continue;
      if (first < 0) first = x;
      last = x;
    }
    if (first < 0) return null;
    return { x: rect.left + (first + last) / 2 / scale, y: rect.top + row / scale };
  });
}

async function openPractice(page: Page): Promise<void> {
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Right', exact: true }).click();
}

/** Taps the highlighted key and checks that wait mode moves on by one step. */
async function tapExpectedKey(page: Page): Promise<void> {
  const stats = page.locator('.stats');
  const before = Number(/Step (\d+)\//.exec((await stats.textContent()) ?? '')?.[1]);
  await expect.poll(() => expectedKeyPoint(page)).not.toBeNull();
  const point = await expectedKeyPoint(page);
  if (!point) throw new Error('No highlighted key');
  await page.mouse.click(point.x, point.y);
  await expect(stats).toContainText(`Step ${before + 1}/`);
}

for (const language of ['en', 'de', 'fr']) {
  // German and French labels run longer than the English ones (P2-14).
  test(`every page fits a ⅓-width iPad window without sideways scrolling (${language})`, async ({
    page,
  }) => {
    await page.addInitScript((lang) => {
      localStorage.setItem('opentiles:setting:app', JSON.stringify({ language: lang }));
      // A rhythm chosen, so the Sight-reading page shows its Tempo row too (P5-05).
      localStorage.setItem('opentiles:setting:drillPrefs', JSON.stringify({ rhythm: 2 }));
    }, language);
    await page.setViewportSize(SPLIT_VIEW_THIRD);
    for (const url of [
      './',
      './#/library',
      './#/player',
      './#/drills',
      './#/drills/sight-reading',
      './#/settings',
      './#/lab',
      './#/about',
    ]) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      // The saved rhythm has shown its Tempo row before the page is measured (P5-05).
      if (url.endsWith('sight-reading')) {
        await expect(page.getByRole('combobox', { name: 'Tempo', exact: true })).toBeVisible();
      }
      const { pageWidth, viewportWidth } = await measure(page);
      expect(pageWidth, `${url} in ${language}`).toBeLessThanOrEqual(viewportWidth);
    }
  });
}

test('practice is usable at ⅓ iPad width', async ({ page }) => {
  await page.setViewportSize(SPLIT_VIEW_THIRD);
  await openPractice(page);
  // The canvas fills the rest of the window (it follows the bars' height on the next frame): no
  // vertical page scroll, and most of the height.
  await expect
    .poll(async () => {
      const { canvasBottom, viewportHeight } = await measure(page);
      return Math.abs(canvasBottom - viewportHeight);
    })
    .toBeLessThan(2);
  const layout = await measure(page);
  expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.canvasHeight).toBeGreaterThan(layout.viewportHeight * 0.5);
  // Every control is still on screen. The secondary ones show only their icon at this width, but
  // keep their names (P4-10), so they are found the same way. Browsers without Web MIDI show a
  // note instead of the MIDI button.
  const hasMidi = await page.evaluate(() => typeof navigator.requestMIDIAccess === 'function');
  for (const name of [
    'Wait',
    'Listen',
    'Play along',
    'Left',
    'Both',
    'Right',
    'Restart',
    'Loop',
    'Use microphone',
    'Options',
    ...(hasMidi ? ['Connect MIDI keyboard'] : []),
  ]) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box, name).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0), name).toBeLessThanOrEqual(layout.viewportWidth);
    expect(box?.x ?? -1, name).toBeGreaterThanOrEqual(0);
  }
  // The tempo, the metronome and the view switch are in Options at this width (P5-09).
  const controls = await practiceControls(page);
  for (const control of [
    controls.getByRole('button', { name: 'Metronome', exact: true }),
    controls.getByRole('slider'),
    controls.getByRole('button', { name: 'Score' }),
  ]) {
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(layout.viewportWidth);
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  }
  await closeOptions(page);
  await tapExpectedKey(page);
});

for (const language of ['en', 'de', 'fr']) {
  // The practice bars' labels are longest in German and French (P2-14); the test above finds the
  // controls by their English names, this one checks every button the bars show.
  test(`the practice bars fit a ⅓-width iPad window (${language})`, async ({ page }) => {
    await page.addInitScript((lang) => {
      localStorage.setItem('opentiles:setting:app', JSON.stringify({ language: lang }));
    }, language);
    await page.setViewportSize(SPLIT_VIEW_THIRD);
    await page.goto('./#/practice/catalogue/ode-to-joy');
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect
      .poll(async () => {
        const { canvasBottom, viewportHeight } = await measure(page);
        return Math.abs(canvasBottom - viewportHeight);
      })
      .toBeLessThan(2);
    const layout = await measure(page);
    expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.canvasHeight).toBeGreaterThan(layout.viewportHeight * 0.5);
    const buttons = await page.getByRole('button').evaluateAll((els) =>
      els
        .filter(
          (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
        )
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            name: el.getAttribute('aria-label') ?? el.textContent ?? '',
            left: r.left,
            right: r.right,
          };
        }),
    );
    expect(buttons.length).toBeGreaterThan(8);
    for (const b of buttons) {
      expect(b.left, b.name).toBeGreaterThanOrEqual(0);
      expect(b.right, b.name).toBeLessThanOrEqual(layout.viewportWidth);
    }
  });
}

// P5-09 (ADR 0029): on a ⅓-width or short window the tempo, the metronome and the view switch
// leave the practice bar for Options, so neither the falling notes nor the score need the page to
// scroll: upright ⅓ widths, a short landscape window, and with Large print the Stage Manager sizes.
const COMPACT_SIZES = {
  plain: [
    { width: 320, height: 744 },
    { width: 375, height: 834 },
    { width: 700, height: 450 },
  ],
  largePrint: [
    { width: 320, height: 744 },
    { width: 375, height: 834 },
    { width: 700, height: 450 },
    { width: 1194, height: 600 },
    { width: 1180, height: 521 },
  ],
};
/**
 * What the page may still scroll by, px, where the move is not enough (measured in ADR 0029 in
 * every engine, with macOS and Linux fonts), by language: with Large print in German and French
 * the Sheet at 700×450 (14 px), and with a touch screen's 44 px controls the Score and the Sheet
 * at 700×450 (25 and 61 px) and in French at 320×744 (14 and 50 px). Everything else is 0.
 */
const COMPACT_STILL_SCROLLS: Record<'fine' | 'coarse', Record<string, number>> = {
  fine: {
    'de 700×450 Large print Sheet': 24,
    'fr 700×450 Large print Sheet': 24,
  },
  coarse: {
    'de 700×450 Large print Score': 32,
    'de 700×450 Large print Sheet': 72,
    'fr 700×450 Large print Score': 32,
    'fr 700×450 Large print Sheet': 72,
    'fr 320×744 Large print Score': 24,
    'fr 320×744 Large print Sheet': 64,
    // With the loop bar open at ⅓ width (the Score by 39 px).
    'fr 320×744 Score with the loop bar': 48,
  },
};

const VIEWS = ['Falling notes', 'Score', 'Sheet'] as const;

/** Shows a view wherever its switch is, and waits until its score is drawn. */
async function showView(page: Page, names: string[], view: number): Promise<void> {
  const controls = await practiceControls(page);
  await controls.getByRole('button', { name: names[view], exact: true }).click();
  await closeOptions(page);
  if (view === 0) return;
  const panel = page.locator(view === 1 ? '.ot-score-panel.scroll' : '.ot-score-panel.page');
  await expect(panel.locator('[data-testid="score-strip"] > svg')).toBeAttached({
    timeout: 20_000,
  });
}

const pageScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

for (const language of ['en', 'de', 'fr']) {
  for (const largePrint of [false, true]) {
    const print = largePrint ? 'Large print' : 'plain';
    test(`the tempo, the metronome and the view switch move into Options at ⅓ width and on short windows (${language}, ${print}, P5-09)`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.addInitScript(
        ([lang, large]) => {
          localStorage.setItem(
            'opentiles:setting:app',
            JSON.stringify({ language: lang, largePrint: large }),
          );
        },
        [language, largePrint] as const,
      );
      await page.goto('./#/practice/catalogue/hall-of-the-mountain-king');
      await expect(page.locator('canvas')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      const softly = expect.configure({ soft: true });
      const bar = page.locator('.session-controls');
      const loop = bar.locator('button:has(svg.lucide-repeat)');
      // A touch screen's controls are 44 px tall, so its bars take more of the window.
      const pointer = (await page.evaluate(() => matchMedia('(pointer: coarse)').matches))
        ? 'coarse'
        : 'fine';
      // The views' names in this language, from the switch while it is still in the bar.
      await expect(bar).not.toHaveAttribute('data-compact');
      const names = await bar
        .locator('.session-controls__view button .btn-label')
        .allTextContents();
      expect(names).toHaveLength(3);
      for (const [index, size] of (largePrint
        ? COMPACT_SIZES.largePrint
        : COMPACT_SIZES.plain
      ).entries()) {
        await page.setViewportSize(size);
        const label = `${size.width}×${size.height}${largePrint ? ' Large print' : ''}`;
        await expect(bar).toHaveAttribute('data-compact', '');
        // Only the mode and the hands are left as groups in the bar.
        softly(await bar.locator('.tempo, .metronome-control, [role="group"]').count(), label).toBe(
          2,
        );
        for (const [view, name] of VIEWS.entries()) {
          await showView(page, names, view);
          await softly
            .poll(() => pageScroll(page), {
              message: `${label} ${name}: the page scrolls`,
              timeout: 5_000,
            })
            .toBeLessThanOrEqual(
              COMPACT_STILL_SCROLLS[pointer][`${language} ${label} ${name}`] ?? 0,
            );
          softly(await popoverProblems(page), `${label} ${name} Options`).toEqual([]);
        }
        if (size.width < 400 && !largePrint) {
          // At ⅓ width the bars leave most of the window to the music, and the falling notes and
          // the score keep the page still with the loop bar open too.
          const bars = await page.evaluate(() =>
            [...document.querySelectorAll('.bar')].reduce(
              (sum, b) => sum + b.getBoundingClientRect().height,
              0,
            ),
          );
          softly(bars, `${label}: the bars' height`).toBeLessThanOrEqual(
            size.height * (pointer === 'coarse' ? 0.33 : 0.28),
          );
          await loop.click();
          await expect(page.locator('.section-bar')).toBeVisible();
          for (const view of [1, 0]) {
            await showView(page, names, view);
            const most =
              COMPACT_STILL_SCROLLS[pointer][
                `${language} ${label} ${VIEWS[view]} with the loop bar`
              ] ?? 0;
            await softly
              .poll(() => pageScroll(page), {
                message: `${label} ${VIEWS[view]} with the loop bar: the page scrolls`,
                timeout: 5_000,
              })
              .toBeLessThanOrEqual(most);
          }
          await loop.click();
          await expect(page.locator('.section-bar')).toBeHidden();
        }
        if (index > 0) continue;
        // The moved controls work from Options and keep their values when it opens again.
        let controls = await practiceControls(page);
        await controls.getByRole('slider').first().fill('80');
        await expect(controls.locator('.tempo__value')).toHaveText('80 %');
        const metronome = controls.locator('.metronome-control > button');
        await metronome.click();
        await expect(metronome).toHaveAttribute('aria-pressed', 'true');
        await controls.locator('.metronome-volume').fill('20');
        await closeOptions(page);
        controls = await practiceControls(page);
        await expect(controls.locator('.tempo__value')).toHaveText('80 %');
        await expect(controls.locator('.metronome-volume')).toHaveValue('20');
        await controls.locator('.metronome-control > button').click();
        await closeOptions(page);
      }
      // A full-screen iPad, either way up, keeps them in the bar, with the tempo chosen in Options.
      for (const size of [
        { width: 834, height: 1194 },
        { width: 1194, height: 834 },
      ]) {
        await page.setViewportSize(size);
        await expect(bar).not.toHaveAttribute('data-compact');
        await expect(bar.locator('.tempo__value')).toHaveText('80 %');
        await expect(bar.getByRole('group', { name: viewName[language] })).toBeVisible();
      }
    });
  }
}

test('Options keeps its place inside while the screen changes under it (P5-09)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('opentiles:setting:app', JSON.stringify({ largePrint: true }));
  });
  // A third of the width with Large print: the header is tall, so the panel is capped to end
  // above the window's bottom (its own limit, not the stylesheet's) and scrolls inside.
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Right', exact: true }).click();
  await practiceReady(page);
  await optionsButton(page).click();
  const panel = page.locator('.popover__panel');
  await expect(panel).toBeVisible();
  await expect.poll(() => panel.evaluate((p) => p.style.maxHeight)).not.toBe('');
  // The learner scrolls down to the last setting. Lifting the cap to measure scrolled a panel back
  // only from near its end, so that is where the place is checked.
  const scrolled = await panel.evaluate((p) => {
    p.scrollTop = p.scrollHeight;
    return p.scrollTop;
  });
  expect(scrolled).toBeGreaterThan(0);
  // The window reports a resize and a note is played (E4, the first): the panel is placed again
  // and the screen draws again, and the learner stays where they were in it.
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.keyboard.press('KeyD');
  await expect(page.locator('.stats')).toContainText('Step 2/');
  await expect(panel).toBeVisible();
  expect(Math.abs((await panel.evaluate((p) => p.scrollTop)) - scrolled)).toBeLessThanOrEqual(1);
});

test('practice survives rotation and resizing', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openPractice(page);
  const sizes = [
    { width: 1180, height: 820 }, // iPad landscape
    { width: 820, height: 1180 }, // rotated to portrait
    { width: 375, height: 820 }, // Slide Over / phone portrait
    { width: 820, height: 375 }, // phone landscape
    { width: 1180, height: 820 }, // back to full screen
  ];
  for (const size of sizes) {
    await page.setViewportSize(size);
    const label = `${size.width}×${size.height}`;
    await expect
      .poll(async () => Math.abs((await measure(page)).canvasBottom - size.height), {
        message: `${label}: the canvas reaches the bottom of the window`,
      })
      .toBeLessThan(2);
    const layout = await measure(page);
    expect(layout.pageWidth, label).toBeLessThanOrEqual(size.width);
    expect(layout.canvasHeight, label).toBeGreaterThan(size.height * 0.4);
    await tapExpectedKey(page);
  }
});

test('the Options panel fits a short window and scrolls to its last item', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 375 });
  await openPractice(page);
  await page.getByRole('button', { name: 'Options' }).click();
  const panel = page.getByRole('group', { name: 'Options' });
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(375);
  const last = panel.getByRole('link', { name: 'All settings' });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
});

test('the practice controls are one bar under the header (P5-09)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('./#/practice/catalogue/ode-to-joy');
  const stats = page.locator('.session-bar .stats');
  await expect(stats).toContainText('Step 1/');
  // Nothing to say yet: no status row.
  await expect(page.locator('.session-status')).toBeHidden();
  const bar = page.locator('.session-controls');
  const oneRow = async () => {
    const heights = await bar
      .locator(':scope > *')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    return Math.max(...heights) - Math.min(...heights);
  };
  expect(await oneRow()).toBeLessThan(12);
  await page.getByRole('button', { name: 'Play along' }).click();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  expect(await oneRow()).toBeLessThan(12);
  // The views keep their names for screen readers and tooltips.
  await expect(
    page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Score' }),
  ).toHaveAttribute('title', 'Score');
});

test('the piece keeps its name beside the step at ⅓ width (P5-09)', async ({ page }) => {
  await page.setViewportSize(SPLIT_VIEW_THIRD);
  await page.goto('./#/practice/catalogue/ode-to-joy');
  await expect(page.locator('.stats')).toContainText('Step 1/');
  const title = await page.locator('.session-title__name').boundingBox();
  expect(title?.width ?? 0).toBeGreaterThan(40);
  await expect(page.locator('.stat--step-short')).toHaveText(/^1\/\d+$/);
});

// ---- The score and sheet views beside the bars (P5-09) ----
//
// The bars never shrink, so on a short or crowded window the score panel and the falling-notes
// strip share what is left. These tests check that neither gives way completely: every control
// can still be tapped, the score keeps at least a staff's height, and the keyboard strip stays
// usable. They run at the reported iPad sizes, in the 521–600 px band where the panel used to
// collapse, and at ⅓ width, with the iPad app's safe-area insets emulated at the top and bottom.

/** The iPad app's insets: the status bar above the header, the home indicator under the keys. */
const INSETS = `
  .session-bar { padding-top: 24px !important; }
  .practice-canvas-wrap { margin-bottom: 20px !important; }
`;

const IPAD_SIZES = [
  { width: 834, height: 1194 }, // iPad Pro 11" portrait
  { width: 1194, height: 834 }, // iPad Pro 11" landscape
  { width: 1194, height: 600 }, // landscape with the on-screen keyboard's height taken, Stage Manager
  { width: 1180, height: 521 }, // just above the old 520 px breakpoint
  { width: 320, height: 744 }, // ⅓ of an iPad mini in landscape
  { width: 375, height: 834 }, // ⅓ of an iPad Pro 11" in landscape
];

/**
 * Crowded sizes the page still scrolls at after the move (ADR 0029): all but a full-screen iPad,
 * once the safe-area insets are added (1194×600 by 19 px).
 */
const CROWDED_STILL_SCROLLS = new Set([
  '1194×600',
  '1180×521',
  '320×744',
  '375×834',
  '375×600',
  '700×450',
]);

/** Stage Manager windows, only for the crowded variant. */
const CROWDED_SIZES = [...IPAD_SIZES, { width: 375, height: 600 }, { width: 700, height: 450 }];

/**
 * What is wrong with the practice screen as it is drawn now, as readable lines (empty: nothing).
 * `scroll` allows the document to scroll (the crowded variant); the controls are then scrolled
 * into view before they are hit-tested.
 */
function layoutProblems(
  page: Page,
  opts: { tab: 'Score' | 'Sheet' | 'pdf'; scroll: boolean; largePrint: boolean },
): Promise<string[]> {
  return page.evaluate(({ tab, scroll, largePrint }) => {
    const problems: string[] = [];
    const round = (n: number) => Math.round(n);
    const doc = document.documentElement;
    if (largePrint && !doc.hasAttribute('data-large-print')) problems.push('Large print is off');
    // Every control of the bars and the pagers is the topmost element at its centre: nothing
    // covers it and no panel clips it.
    const controls = document.querySelectorAll<HTMLElement>(
      '.bar button, .bar select, .bar input, .bar a, .ot-score-pager button, .ot-sheet-pager button, .ot-sheet-adjust button',
    );
    for (const el of controls) {
      if (el.getClientRects().length === 0 || getComputedStyle(el).visibility === 'hidden')
        continue;
      // Scroll only what is meant to scroll: the adjust controls and the page (the crowded
      // variant), never a panel that clips the control.
      const adjust = el.closest('.ot-sheet-adjust');
      if (adjust) {
        const a = adjust.getBoundingClientRect();
        const e = el.getBoundingClientRect();
        if (e.top < a.top || e.bottom > a.bottom) adjust.scrollTop += e.top - a.top;
      }
      const before = el.getBoundingClientRect();
      if (before.top < 0 || before.bottom > window.innerHeight)
        window.scrollBy(0, before.top - (window.innerHeight - before.height) / 2);
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const name = `${el.tagName.toLowerCase()} "${el.getAttribute('aria-label') ?? el.title ?? ''}${el.textContent?.trim().slice(0, 20) ?? ''}"`;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const hit = y >= 0 && y < window.innerHeight ? document.elementFromPoint(x, y) : null;
      if (!hit || !el.contains(hit)) {
        const by = hit
          ? `${hit.tagName.toLowerCase()}.${String(hit.className).slice(0, 30)}`
          : 'off screen';
        problems.push(`${name} at y=${round(y)} is not tappable (${by})`);
      }
    }
    window.scrollTo(0, 0);
    // Bars hold their content: nothing spills out of a bar over its neighbour.
    for (const bar of document.querySelectorAll('.bar')) {
      const b = bar.getBoundingClientRect();
      if (b.height === 0) continue;
      for (const ch of bar.querySelectorAll('button, a, select, .segmented, .tempo, .chip')) {
        const c = ch.getBoundingClientRect();
        if (c.width === 0 || c.height === 0) continue;
        if (c.bottom > b.bottom + 2 || c.top < b.top - 2)
          problems.push(`${ch.tagName.toLowerCase()} spills out of ${String(bar.className)}`);
      }
    }
    // The score keeps a staff's height: what of its host the panel does not clip.
    const panel = document.querySelector(tab === 'pdf' ? '.ot-sheet-panel' : '.ot-score-panel');
    const host = document.querySelector(tab === 'pdf' ? '.ot-sheet-host' : '.ot-score-host');
    if (!panel || !host) {
      problems.push(`no ${tab} panel`);
    } else {
      const p = panel.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      const visible = round(Math.min(h.bottom, p.bottom) - Math.max(h.top, p.top));
      if (tab === 'Score') {
        const svg = host.querySelector('svg')?.getBoundingClientRect().height ?? 0;
        const need = round(Math.min(110, svg));
        if (visible < need) problems.push(`score host shows ${visible} px < ${need} px`);
      } else if (tab === 'Sheet') {
        if (visible < 100) problems.push(`page host shows ${visible} px < 100 px`);
      } else {
        if (visible < 60) problems.push(`sheet host shows ${visible} px < 60 px`);
        const adjust = document.querySelector('.ot-sheet-adjust');
        if (adjust) {
          const a = adjust.getBoundingClientRect();
          if (getComputedStyle(adjust).overflowY !== 'auto')
            problems.push('adjust does not scroll');
          if (a.top < p.top - 1 || a.bottom > p.bottom + 1)
            problems.push(
              `adjust ${round(a.top)}–${round(a.bottom)} outside the panel ${round(p.top)}–${round(p.bottom)}`,
            );
        }
      }
    }
    // The falling-notes strip keeps the keyboard usable.
    const wrap = document.querySelector('.practice-canvas-wrap')?.getBoundingClientRect();
    const minCanvas = tab === 'pdf' ? 100 : 150;
    if (!wrap || wrap.height < minCanvas)
      problems.push(`canvas ${round(wrap?.height ?? 0)} px < ${minCanvas} px`);
    // No sideways scroll ever; no vertical scroll unless allowed, and then only down to the keys.
    if (doc.scrollWidth > window.innerWidth + 1)
      problems.push(`scrolls sideways: ${doc.scrollWidth} > ${window.innerWidth}`);
    if (!scroll && doc.scrollHeight > window.innerHeight + 1)
      problems.push(`page scrolls: ${doc.scrollHeight} > ${window.innerHeight}`);
    if (scroll && wrap && doc.scrollHeight > wrap.bottom + window.scrollY + 21)
      problems.push(`page scrolls past the keyboard: ${doc.scrollHeight} > ${round(wrap.bottom)}`);
    return problems;
  }, opts);
}

/** Opens Options and checks five points inside its panel are the panel's own. */
async function popoverProblems(page: Page): Promise<string[]> {
  const scrolled = await page.evaluate(() => document.documentElement.scrollHeight);
  await optionsButton(page).click();
  const panel = page.locator('.popover__panel');
  await expect(panel).toBeVisible();
  // Measured once it has opened: while it fades in it is drawn a little smaller and higher.
  await panel.evaluate((p) =>
    Promise.all(p.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
  const problems = await panel.evaluate((p, scrolled) => {
    const r = p.getBoundingClientRect();
    const misses: string[] = [];
    for (const [fx, fy] of [
      [0.5, 0.5],
      [0.2, 0.2],
      [0.8, 0.2],
      [0.2, 0.8],
      [0.8, 0.8],
    ] as const) {
      const x = r.left + r.width * fx;
      const y = r.top + r.height * fy;
      const hit = document.elementFromPoint(x, y);
      if (!hit || !p.contains(hit))
        misses.push(
          `Options at ${fx},${fy} hits ${hit ? `${hit.tagName}.${String(hit.className).slice(0, 30)}` : 'nothing'}`,
        );
    }
    // The whole panel is inside the window (it scrolls inside itself on a short one), and opening
    // it does not make the page scroll (P5-09).
    if (r.bottom > window.innerHeight + 0.5) {
      misses.push(`Options ends at ${Math.round(r.bottom)} > ${window.innerHeight}`);
    }
    if (r.left < -0.5 || r.right > window.innerWidth + 0.5) {
      misses.push(`Options runs from ${Math.round(r.left)} to ${Math.round(r.right)}`);
    }
    if (document.documentElement.scrollHeight > scrolled + 0.5) {
      misses.push(`the page grows to ${document.documentElement.scrollHeight} with Options open`);
    }
    // On a compact window every moved control can be reached and pressed.
    for (const control of p.querySelectorAll<HTMLElement>(
      '.popover__practice button, .popover__practice input',
    )) {
      control.scrollIntoView({ block: 'nearest' });
      const c = control.getBoundingClientRect();
      const hit = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
      const name = control.getAttribute('aria-label') ?? control.textContent ?? control.tagName;
      if (!hit || !(control === hit || control.contains(hit))) {
        misses.push(`${name} in Options is covered by ${hit ? hit.tagName : 'nothing'}`);
      }
      if (c.left < r.left - 0.5 || c.right > r.right + 0.5) {
        misses.push(`${name} runs out of Options (${Math.round(c.left)}–${Math.round(c.right)})`);
      }
    }
    return misses;
  }, scrolled);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  return problems;
}

/** Shows a view tab and waits until its score is drawn. */
async function showTab(page: Page, tab: 'Score' | 'Sheet'): Promise<void> {
  await chooseView(page, tab);
  const panel = page.locator(tab === 'Score' ? '.ot-score-panel.scroll' : '.ot-score-panel.page');
  await expect(panel.locator('[data-testid="score-strip"] > svg')).toBeAttached({
    timeout: 20_000,
  });
  if (tab === 'Sheet') await expect(panel.locator('.ot-score-pager')).toBeAttached();
}

for (const variant of ['plain', 'crowded'] as const) {
  const crowded = variant === 'crowded';
  for (const size of crowded ? CROWDED_SIZES : IPAD_SIZES) {
    const label = `${size.width}×${size.height}`;
    // Crowded, the page still scrolls at these sizes after the tempo, the metronome and the view
    // switch moved into Options (ADR 0029: the bars and the panels' least heights).
    const stillScrolls = crowded && CROWDED_STILL_SCROLLS.has(label);
    test(`the score and sheet views keep their room at ${label}, ${variant} (P5-09)`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      if (crowded) {
        // Large print, the 25-key keyboard (which adds its note line) and the loop bar open.
        await page.goto('./#/settings');
        await page.getByLabel(/Large print/).check();
      }
      await page.goto('./#/practice/catalogue/hall-of-the-mountain-king');
      await expect(page.locator('canvas')).toBeVisible();
      if (crowded) {
        await page.getByRole('button', { name: 'Options', exact: true }).click();
        await page.getByRole('combobox', { name: 'Keyboard size' }).selectOption('25');
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Loop', exact: true }).click();
        await expect(page.locator('.practice-note')).toBeVisible();
        await expect(page.locator('.section-bar')).toBeVisible();
      }
      await page.addStyleTag({ content: INSETS });
      await page.setViewportSize(size);
      const softly = expect.configure({ soft: true });
      for (const tab of ['Score', 'Sheet'] as const) {
        await showTab(page, tab);
        // The page view lays its pages out again after a resize; wait for that to settle.
        await softly
          .poll(() => layoutProblems(page, { tab, scroll: stillScrolls, largePrint: crowded }), {
            message: `${label} ${variant} ${tab}`,
            timeout: 5_000,
          })
          .toEqual([]);
        softly(await popoverProblems(page), `${label} ${variant} ${tab} Options`).toEqual([]);
      }
    });
  }
}

// ---- The learner's own PDF with "Adjust bars" open (P5-09) ----

// A made-up two-system page and a song with the same eight bars (CC0), as in sheet.spec.ts.
const PDF_HEADS = [3, 5, 6, 4, 7, 2, 5, 6];

function pdfPiece() {
  const bars: FixtureBar[] = PDF_HEADS.map((heads) => ({ width: 120, heads }));
  const pdf = scorePdf([{ systems: [{ bars: bars.slice(0, 4) }, { bars: bars.slice(4) }] }]);
  const notes = PDF_HEADS.flatMap((heads, bar) =>
    Array.from({ length: heads }, (_, k) => ({
      pitch: 60 + ((bar * 3 + k * 2) % 12),
      startBeat: bar * 4 + (k * 4) / heads,
      durationBeats: 0.5,
      hand: 'right',
      staff: 1,
      voice: 1,
      part: 0,
      measureIndex: bar,
      sourceRefs: [],
    })),
  );
  const song = {
    title: 'Layout test',
    format: 'midi',
    notes: notes.map((n, i) => ({ id: `n${i}`, ...n })),
    measures: PDF_HEADS.map((_, index) => ({
      index,
      number: String(index + 1),
      sourceIndex: index,
      startBeat: index * 4,
      lengthBeats: 4,
    })),
    tempos: [{ beat: 0, bpm: 120 }],
    timeSignatures: [{ beat: 0, numerator: 4, denominator: 4 }],
    keySignatures: [{ beat: 0, fifths: 0 }],
    parts: [{ name: 'Piano' }],
    lengthBeats: PDF_HEADS.length * 4,
    warnings: [],
  };
  return { song, pdf };
}

/** Puts a piece with a PDF straight into the library (the same rows as sheet.spec.ts). */
async function addPdfPiece(page: Page): Promise<number> {
  const { song, pdf } = pdfPiece();
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Free piano practice' })).toBeVisible();
  return page.evaluate(
    async ({ song, pdf }) => {
      const open = () =>
        new Promise<IDBDatabase | null>((resolve, reject) => {
          const request = indexedDB.open('opentiles');
          request.onupgradeneeded = () => request.transaction?.abort();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () =>
            request.error?.name === 'AbortError' ? resolve(null) : reject(request.error);
        });
      let db = await open();
      for (let i = 0; i < 50 && !db?.objectStoreNames.contains('files'); i++) {
        db?.close();
        await new Promise((r) => setTimeout(r, 100));
        db = await open();
      }
      if (!db) throw new Error('The app did not create its database');
      const tx = db.transaction(['library', 'files'], 'readwrite');
      const id = await new Promise<number>((resolve, reject) => {
        const request = tx.objectStore('library').add({
          title: 'Layout test',
          fileName: 'Layout test.mid',
          format: 'midi',
          song,
          settings: { transpose: 0, swapHands: false },
          tags: [],
          addedAt: Date.now(),
          size: 0,
          sheet: { fileName: 'Layout test.pdf', addedAt: 1, size: pdf.length },
        });
        request.onsuccess = () => resolve(request.result as number);
        request.onerror = () => reject(request.error);
      });
      tx.objectStore('files').put({
        id,
        bytes: new Uint8Array(0),
        sheetBytes: new Uint8Array(pdf),
      });
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return id;
    },
    { song, pdf: Array.from(pdf) },
  );
}

for (const size of [
  { width: 820, height: 500 },
  { width: 1180, height: 521 },
]) {
  const label = `${size.width}×${size.height}`;
  test(`"Adjust bars" keeps the learner's pages in view at ${label} (P5-09)`, async ({ page }) => {
    test.setTimeout(90_000);
    const id = await addPdfPiece(page);
    await page.goto(`./#/practice/library/${id}`);
    await expect(page.getByRole('timer')).toHaveCount(0, { timeout: 10_000 });
    await page.addStyleTag({ content: INSETS });
    await page.setViewportSize(size);
    await chooseView(page, 'Sheet');
    const panel = page.getByRole('region', { name: 'Your sheet music' });
    await expect(panel).toHaveAttribute('data-map', 'ready', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Adjust bars' }).click();
    await expect(panel.getByRole('group', { name: 'Adjust bars' })).toBeVisible();
    // The pages keep enough height to tap a bar; the adjust controls scroll instead.
    await expect
      .poll(() => layoutProblems(page, { tab: 'pdf', scroll: false, largePrint: false }), {
        message: label,
        timeout: 5_000,
      })
      .toEqual([]);
  });
}

// ---- The falling-notes view on short windows (P5-09) ----
//
// The falling notes used to keep 320 px (200 px at ⅓ width, 150 px at most 520 px tall) whatever
// the bars took, so a short window with Large print scrolled the page. The canvas now gives way
// down to a floor of 150 px, which keeps the keyboard playable.

for (const size of [
  { width: 1180, height: 521 },
  { width: 375, height: 600 },
]) {
  for (const largePrint of [false, true]) {
    const label = `${size.width}×${size.height}${largePrint ? ', Large print' : ''}`;
    test(`the falling notes fit the window at ${label} (P5-09)`, async ({ page }) => {
      if (largePrint) {
        await page.goto('./#/settings');
        await page.getByLabel(/Large print/).check();
      }
      await page.setViewportSize(size);
      await openPractice(page);
      await practiceReady(page);
      if (largePrint) await expect(page.locator('html')).toHaveAttribute('data-large-print', '');
      await expect
        .poll(() =>
          page.evaluate(() => {
            const doc = document.documentElement;
            const wrap = document.querySelector('.practice-canvas-wrap')?.getBoundingClientRect();
            const problems: string[] = [];
            if (doc.scrollHeight > window.innerHeight + 1)
              problems.push(`page scrolls: ${doc.scrollHeight} > ${window.innerHeight}`);
            if (doc.scrollWidth > window.innerWidth + 1)
              problems.push(`scrolls sideways: ${doc.scrollWidth} > ${window.innerWidth}`);
            if (!wrap || wrap.height < 150)
              problems.push(`canvas ${Math.round(wrap?.height ?? 0)} px < 150 px`);
            if (wrap && wrap.bottom > window.innerHeight + 1)
              problems.push(`canvas ends at ${Math.round(wrap.bottom)}, below the window`);
            return problems;
          }),
        )
        .toEqual([]);
      // The keys can be played: the highlighted key moves wait mode on.
      await tapExpectedKey(page);
    });
  }
}

// ---- A score written from a MIDI file (P5-13) keeps the same room (P5-09) ----

/** A two-hand MIDI file (CC0, made here): four bars of quarter notes over half notes. */
function twoHandMidi(): Buffer {
  const notes: { pitch: number; at: number; length: number }[] = [];
  for (let bar = 0; bar < 4; bar += 1) {
    for (let beat = 0; beat < 4; beat += 1)
      notes.push({ pitch: 72 + ((bar * 4 + beat) % 8), at: (bar * 4 + beat) * 480, length: 480 });
    for (const half of [0, 2])
      notes.push({ pitch: 48 - bar, at: (bar * 4 + half) * 480, length: 960 });
  }
  const timed = notes
    .flatMap((n) => [
      { at: n.at, bytes: [0x90, n.pitch, 80] },
      { at: n.at + n.length, bytes: [0x80, n.pitch, 0] },
    ])
    .sort((a, b) => a.at - b.at || a.bytes[0]! - b.bytes[0]!);
  const events: number[] = [];
  let now = 0;
  for (const e of timed) {
    let delta = e.at - now;
    now = e.at;
    const vlq = [delta & 0x7f];
    while ((delta >>= 7) > 0) vlq.unshift((delta & 0x7f) | 0x80);
    events.push(...vlq, ...e.bytes);
  }
  events.push(0, 0xff, 0x2f, 0);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
  const len = events.length;
  return Buffer.from([
    ...header,
    0x4d,
    0x54,
    0x72,
    0x6b,
    0,
    0,
    (len >> 8) & 0xff,
    len & 0xff,
    ...events,
  ]);
}

for (const size of [
  { width: 1180, height: 521 },
  { width: 375, height: 600 },
  { width: 320, height: 744 },
]) {
  const label = `${size.width}×${size.height}`;
  test(`a score written from a MIDI file keeps its room at ${label}, crowded (P5-09)`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto('./#/settings');
    await page.getByLabel(/Large print/).check();
    await page.goto('./#/library');
    await page.getByRole('button', { name: 'Import a file…' }).click();
    await page.getByRole('checkbox').check();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Continue' }).click();
    await (
      await chooser
    ).setFiles({ name: 'two hands.mid', mimeType: 'audio/midi', buffer: twoHandMidi() });
    await page.getByRole('button', { name: 'Save to my library' }).click();
    await expect(page).toHaveURL(/#\/practice\/library\//, { timeout: 15_000 });
    await expect(page.locator('canvas')).toBeVisible();
    await page.addStyleTag({ content: INSETS });
    await page.setViewportSize(size);
    const softly = expect.configure({ soft: true });
    for (const tab of ['Score', 'Sheet'] as const) {
      await showTab(page, tab);
      await expect(page.locator('.ot-score-note')).toBeVisible();
      await softly
        .poll(() => layoutProblems(page, { tab, scroll: true, largePrint: true }), {
          message: `${label} MIDI ${tab}`,
          timeout: 5_000,
        })
        .toEqual([]);
    }
  });
}

// ---- The end-of-run summary on short windows (P5-09) ----
//
// The summary used to sit inside the falling-notes strip, which beside a score is 150–230 px tall:
// it had to be scrolled to be read. On a short window, or with a score on screen, it now covers
// the practice screen and is read whole.

async function finishARun(page: Page): Promise<void> {
  await page.goto('./#/library');
  await page.getByRole('button', { name: 'Import a file…' }).click();
  await page.getByRole('checkbox').check();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Continue' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'tune.abc',
    mimeType: 'text/plain',
    buffer: Buffer.from('X:1\nT:Summary Tune\nL:1/4\nQ:1/4=90\nK:C\nCDEF|\n', 'utf8'),
  });
  await page.getByRole('button', { name: 'Save to my library' }).click();
  await expect(page).toHaveURL(/#\/practice\/library\//, { timeout: 15_000 });
  await practiceReady(page);
}

for (const size of [
  { width: 1180, height: 521 },
  { width: 375, height: 600 },
]) {
  for (const view of ['Falling notes', 'Score', 'Sheet'] as const) {
    const label = `${size.width}×${size.height}, ${view}`;
    test(`the summary after a run can be read and used at ${label} (P5-09)`, async ({ page }) => {
      test.setTimeout(60_000);
      await finishARun(page);
      await page.addStyleTag({ content: INSETS });
      await page.setViewportSize(size);
      if (view !== 'Falling notes') await showTab(page, view);
      await practiceReady(page);
      // A s d f are C D E F on the computer keyboard; held a moment, so the run is recorded.
      for (const key of ['a', 's', 'd', 'f']) {
        await page.keyboard.down(key);
        await page.waitForTimeout(300);
        await page.keyboard.up(key);
      }
      await expect(page.getByRole('heading', { name: 'Well played!' })).toBeVisible();
      const panel = page.locator('.overlay .summary');
      // Read whole: most of the window, or all of the summary if it is shorter.
      const room = await panel.evaluate((p) => {
        const r = p.getBoundingClientRect();
        const shown = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
        return { shown: Math.round(shown), content: p.scrollHeight, window: window.innerHeight };
      });
      expect(
        room.shown,
        `summary shows ${room.shown} px of ${room.content} px`,
      ).toBeGreaterThanOrEqual(Math.min(room.content, Math.round(room.window * 0.6)));
      const listen = page
        .getByRole('group', { name: 'Listen to your performance' })
        .getByRole('button', { name: 'Listen', exact: true });
      for (const button of [page.getByRole('button', { name: 'Play again' }), listen]) {
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 1 });
        await button.click({ trial: true, timeout: 3_000 });
      }
      await listen.click();
      await expect(
        page
          .getByRole('group', { name: 'Listen to your performance' })
          .getByRole('button', { name: 'Stop', exact: true }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Play again' }).click();
      await expect(page.getByRole('heading', { name: 'Well played!' })).toHaveCount(0);
    });
  }
}
