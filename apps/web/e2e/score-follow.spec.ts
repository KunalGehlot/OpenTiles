import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The page view shows the whole line being played (P5-09). On a short window a line of two staves
// used to be taller than the view: the view followed the line's top and the bass staff stayed out
// of sight. Now the pages are laid out to fit the view, so the line's top and bottom staff lines
// are both in it.

/** The iPad app's insets, as in layout.spec.ts. */
const INSETS = `
  .session-bar { padding-top: 24px !important; }
  .practice-canvas-wrap { margin-bottom: 20px !important; }
`;

interface Sample {
  /** The drawn bar the cursor is in. */
  bar: string;
  hidden: boolean;
  /** The top line of the line's upper staff and the bottom line of its lower staff are in view. */
  inView: boolean;
  detail: string;
}

function sample(page: Page): Promise<Sample> {
  return page.evaluate(() => {
    const host = document.querySelector('.ot-score-panel.page .ot-score-host');
    const cursor = document.querySelector<HTMLElement>('.ot-score-panel.page .ot-score-cursor');
    if (!host || !cursor) return { bar: '', hidden: true, inView: false, detail: 'none' };
    const h = host.getBoundingClientRect();
    const c = cursor.getBoundingClientRect();
    const x = c.left + c.width / 2;
    const bar = [...host.querySelectorAll('g.measure')].find((m) => {
      const r = m.getBoundingClientRect();
      return r.left - 1 <= x && x <= r.right + 1 && r.top < c.bottom && r.bottom > c.top;
    });
    // The staff lines are the paths straight under each staff of the bar's line.
    const lines = [...(bar?.closest('g.system')?.querySelectorAll('g.staff > path') ?? [])].map(
      (p) => p.getBoundingClientRect(),
    );
    if (!bar || lines.length === 0) {
      return { bar: '', hidden: cursor.hidden !== false, inView: false, detail: 'no bar' };
    }
    const top = Math.min(...lines.map((r) => r.top));
    const bottom = Math.max(...lines.map((r) => r.bottom));
    return {
      bar: bar.id,
      hidden: cursor.hidden !== false,
      inView: top >= h.top - 2 && bottom <= h.bottom + 2,
      detail: `bar ${bar.id}: staff lines ${Math.round(top)}–${Math.round(bottom)} in view ${Math.round(h.top)}–${Math.round(h.bottom)}, scrollTop ${Math.round(host.scrollTop)}`,
    };
  });
}

for (const size of [
  { width: 1194, height: 600 },
  { width: 1180, height: 521 },
]) {
  const label = `${size.width}×${size.height}`;
  test(`the page view shows the whole line being played at ${label} (P5-09)`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await page.goto('./#/practice/catalogue/hall-of-the-mountain-king');
    await expect(page.locator('canvas')).toBeVisible();
    await page.addStyleTag({ content: INSETS });
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Sheet' }).click();
    await expect(page.locator('.ot-score-panel.page .ot-score-pager')).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole('button', { name: 'Listen', exact: true }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();

    // Three successive bars, each wholly in view at every moment the cursor is in it. The page
    // view lays its pages out again once its pager is drawn; the run counts from then on.
    const seen: string[] = [];
    let lastBar = '';
    let streak = 0;
    await expect
      .poll(
        async () => {
          const s = await sample(page);
          if (s.hidden || !s.bar) return streak;
          seen.push(s.detail);
          if (!s.inView) streak = 0;
          else if (s.bar !== lastBar) streak += 1;
          lastBar = s.inView ? s.bar : '';
          return streak;
        },
        {
          message: 'the whole line stays in view',
          intervals: [150],
          timeout: 45_000,
        },
      )
      .toBeGreaterThanOrEqual(3)
      .catch((error: unknown) => {
        throw new Error(`${String(error)}\nSamples:\n${seen.slice(-12).join('\n')}`);
      });
  });
}
