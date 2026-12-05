import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The page view follows the music down the page (P5-09). On a short window the page is taller than
// its view, so the view scrolls to the line being played; before, it stayed at the top and the
// cursor ran out of sight below it.

/** The iPad app's insets, as in layout.spec.ts. */
const INSETS = `
  .session-bar { padding-top: 24px !important; }
  .practice-canvas-wrap { margin-bottom: 20px !important; }
`;

interface Sample {
  /** The cursor's line, in the page's own coordinates (its translate). */
  row: number;
  /** The drawn bar the cursor is in. */
  bar: string;
  hidden: boolean;
  /** As much of the cursor as the view can hold is in view, its top first. */
  inView: boolean;
  detail: string;
}

function sample(page: Page): Promise<Sample> {
  return page.evaluate(() => {
    const host = document.querySelector('.ot-score-panel.page .ot-score-host');
    const cursor = document.querySelector<HTMLElement>('.ot-score-panel.page .ot-score-cursor');
    if (!host || !cursor) return { row: NaN, bar: '', hidden: true, inView: false, detail: 'none' };
    const h = host.getBoundingClientRect();
    const c = cursor.getBoundingClientRect();
    const [, y = 'NaN'] = /translate\([-\d.]+px, ([-\d.]+)px\)/.exec(cursor.style.transform) ?? [];
    const x = c.left + c.width / 2;
    const bar = [...host.querySelectorAll('g.measure')].find((m) => {
      const r = m.getBoundingClientRect();
      return r.left - 1 <= x && x <= r.right + 1 && r.top < c.bottom && r.bottom > c.top;
    });
    const shown = Math.min(c.bottom, h.bottom) - c.top;
    const inView = c.top >= h.top - 2 && shown >= Math.min(c.height, h.height) - 2;
    return {
      row: Math.round(Number(y)),
      bar: bar?.id ?? '',
      hidden: cursor.hidden !== false,
      inView,
      detail: `bar ${bar?.id ?? '?'}: cursor ${Math.round(c.top)}–${Math.round(c.bottom)} in view ${Math.round(h.top)}–${Math.round(h.bottom)}, scrollTop ${Math.round(host.scrollTop)}`,
    };
  });
}

test('the page view keeps the line being played in view on a short window (P5-09)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1194, height: 600 });
  await page.goto('./#/practice/catalogue/hall-of-the-mountain-king');
  await expect(page.locator('canvas')).toBeVisible();
  await page.addStyleTag({ content: INSETS });
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
  await expect(page.locator('.ot-score-panel.page .ot-score-pager')).toBeVisible({
    timeout: 20_000,
  });
  // The page is taller than its view here, or the test proves nothing.
  const tall = await page
    .locator('.ot-score-panel.page .ot-score-host')
    .evaluate((host) => host.scrollHeight > host.clientHeight + 20);
  expect(tall, 'the page is taller than its view').toBe(true);
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();

  // Three successive bars on a line below the first one, each in view while the cursor is in it.
  const seen: string[] = [];
  let firstRow = NaN;
  let lastBar = '';
  let streak = 0;
  await expect
    .poll(
      async () => {
        const s = await sample(page);
        if (s.hidden || Number.isNaN(s.row) || !s.bar) return streak;
        if (Number.isNaN(firstRow)) firstRow = s.row;
        if (s.row === firstRow) return streak;
        seen.push(s.detail);
        // Out of view at any moment in a bar breaks the run; a bar counts once.
        if (!s.inView) streak = 0;
        else if (s.bar !== lastBar) streak += 1;
        lastBar = s.inView ? s.bar : '';
        return streak;
      },
      {
        message: 'the cursor stays in view on a later line',
        intervals: [150],
        timeout: 45_000,
      },
    )
    .toBeGreaterThanOrEqual(3)
    .catch((error: unknown) => {
      throw new Error(`${String(error)}\nSamples:\n${seen.slice(-12).join('\n')}`);
    });
});
