// Touch screens (P5-09): every control on the main pages, a library card and the practice
// Options panel is at least 44 px either way where the pointer is a finger, and nothing pushes a
// phone-width page sideways. Inline links inside running text are left out, as WCAG 2.5.8 does.
// The piece imported is a MIDI file generated in sheet-import-fixtures.ts (CC0).
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { tinyMidi } from './sheet-import-fixtures';

test.use({ hasTouch: true, isMobile: true });

/** Visible controls smaller than 44 px, with their size. */
function smallControls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const selector =
      'button, a[href], select, input:not([type=hidden]), summary, [role=button], [role=slider], [role=tab], [role=radio], [role=checkbox]';
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      // A switch or checkbox is tapped anywhere on its label.
      const label = el.closest('label');
      if (el.tagName === 'INPUT' && label && label.getBoundingClientRect().height >= 43.5) continue;
      // A link inside running text.
      const parent = el.parentElement;
      if (
        el.tagName === 'A' &&
        parent &&
        !el.classList.contains('button') &&
        !el.closest('nav') &&
        (parent.textContent ?? '').trim().length > (el.textContent ?? '').trim().length + 3
      ) {
        continue;
      }
      if (r.width < 43.5 || r.height < 43.5) {
        const name = (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName)
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 40);
        out.push(
          `${el.tagName.toLowerCase()} "${name}" ${Math.round(r.width)}×${Math.round(r.height)}`,
        );
      }
    }
    return out;
  });
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * Waits for the web fonts and for every finite animation (pages slide in, panels scale up), so
 * nothing is measured mid-way. A label still growing to its height, or a control at 98 % of its
 * size, was what a fixed wait sometimes caught on CI's WebKit.
 */
async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    );
  });
}

/** Every control is a finger's size, and nothing scrolls sideways if asked, once settled. */
async function expectFingerSized(page: Page, where: string, phone = false): Promise<void> {
  await settled(page);
  // Polled as well: a layout that settles a frame later passes, a small control never does.
  await expect.poll(() => smallControls(page), { message: where }).toEqual([]);
  if (phone) {
    await expect.poll(() => sideways(page), { message: where }).toBeLessThanOrEqual(0);
  }
}

for (const width of [1180, 375]) {
  test(`every control is a finger’s size at ${width} px`, async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Firefox has no mobile emulation in Playwright');
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 820 });
    await page.goto('./#/library');
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);

    // A piece in the library, so its card is measured too.
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import a file…' }).click();
    await page.getByRole('checkbox', { name: /I only import files/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await (
      await chooser
    ).setFiles([{ name: 'Little Study.mid', mimeType: 'audio/midi', buffer: tinyMidi() }]);
    await expect(page.getByRole('heading', { name: 'Check the import' })).toBeVisible();
    await expectFingerSized(page, 'import review');
    await page.getByRole('button', { name: 'Save to my library' }).click();
    await expect(page).toHaveURL(/#\/practice\/library\//);

    for (const hash of [
      '#/',
      '#/library',
      '#/player',
      '#/drills',
      '#/drills/chords',
      '#/settings',
      '#/about',
      '#/sheet-music',
      '#/lab',
    ]) {
      await page.goto(`./${hash}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectFingerSized(page, hash, width < 400);
    }

    await page.goto('./#/practice/catalogue/twinkle-twinkle');
    await expect(page.locator('.stats')).toBeVisible();
    await expectFingerSized(page, 'practice', width < 400);
    await page.getByRole('button', { name: 'Options' }).click();
    // The panel opens from scale(0.98), so a 44 px control measures 43 px until it has opened.
    await expect(page.locator('.popover__panel')).toBeVisible();
    await expectFingerSized(page, 'practice options');
  });
}
