// Shared waits for the practice screen, so a test acts on what the app has really done and never on
// a page that only looks ready.
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/**
 * Whether the practice controls should be compact in this window (P5-09, ADR 0029): at most 30 rem
 * wide or 32.5 rem tall, in rem of the page's root size (Large print raises it).
 */
export function compactWindow(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return window.innerWidth <= 30 * rem || window.innerHeight <= 32.5 * rem;
  });
}

/** The practice screen's Options button, in any language (its settings icon). */
export function optionsButton(page: Page): Locator {
  return page.locator('.session-bar .popover > button:has(svg.lucide-settings)');
}

/**
 * Where the tempo, the metronome and the view switch are: the practice bar, or on a compact
 * window the Options panel, which this opens. Waits until the screen has placed them for the
 * window's size, so a resize just before is safe.
 */
export async function practiceControls(page: Page): Promise<Locator> {
  const bar = page.locator('.session-controls');
  await expect(bar).toBeVisible();
  if (!(await compactWindow(page))) {
    await expect(bar).not.toHaveAttribute('data-compact');
    return bar;
  }
  await expect(bar).toHaveAttribute('data-compact', '');
  const options = optionsButton(page);
  // By the button, not the panel: a closed panel stays on the page while it fades out.
  if ((await options.getAttribute('aria-expanded')) !== 'true') {
    await expect(page.locator('.popover__panel--leaving')).toHaveCount(0);
    await options.click();
  }
  const panel = page
    .locator('.popover__panel:not(.popover__panel--leaving)')
    .getByTestId('compact-controls');
  await expect(panel).toBeVisible();
  return panel;
}

/** Closes the Options panel if it is open, and waits until it has faded out. */
export async function closeOptions(page: Page): Promise<void> {
  const options = optionsButton(page);
  if ((await options.getAttribute('aria-expanded')) === 'true') await options.click();
  await expect(options).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.popover__panel')).toHaveCount(0);
}

/** Chooses a view (Falling notes, Score or Sheet) wherever the switch is, then closes Options. */
export async function chooseView(page: Page, view: string): Promise<void> {
  const controls = await practiceControls(page);
  await controls.getByRole('group', { name: 'View' }).getByRole('button', { name: view }).click();
  await closeOptions(page);
}

/**
 * Waits until the practice screen takes keys. "Step 1/" is on the screen one commit before the
 * effects that wire the session to the computer keyboard run (about 10 ms on WebKit), and a key
 * pressed in between is lost. The keyboard canvas gets `data-drawn` from an effect declared after
 * that wiring in the same component, so once it is there the keys are listened to.
 */
export async function practiceReady(page: Page): Promise<void> {
  await expect(page.locator('canvas[data-drawn]')).toHaveCount(1, { timeout: 15_000 });
}

/**
 * The keyboard's bottom row (3 CSS px above the canvas's bottom edge): how many pixels are painted
 * at all, how many differ from the background (the keys), and how many have the right hand's colour
 * (a lit key). A canvas that has not drawn its first frame is transparent, so `painted` is 0.
 */
function keyRow(): { width: number; painted: number; keys: number; lit: number } {
  const canvas = document.querySelector('canvas');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx || canvas.width === 0) return { width: 0, painted: 0, keys: 0, lit: 0 };
  const rect = canvas.getBoundingClientRect();
  const row = Math.round(canvas.height - 3 * (canvas.width / rect.width));
  const data = ctx.getImageData(0, row, canvas.width, 1).data;
  const rgbOf = (token: string) => {
    const v = parseInt(token.trim().slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255] as const;
  };
  const bg = rgbOf(getComputedStyle(canvas).getPropertyValue('--canvas-bg'));
  const hand = rgbOf(getComputedStyle(document.documentElement).getPropertyValue('--hand-right'));
  const near = (i: number, c: readonly number[], tol: number) =>
    c.every((v, k) => Math.abs((data[i + k] ?? 0) - v) < tol);
  let painted = 0;
  let keys = 0;
  let lit = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) < 255) continue;
    painted += 1;
    if (!near(i, bg, 8)) keys += 1;
    if (near(i, hand, 12)) lit += 1;
  }
  return { width: canvas.width, painted, keys, lit };
}

/**
 * True for a white key. The lit-key probe reads the keyboard's bottom row, which only white keys
 * reach: a check that no key is lit means nothing while the expected keys are all black.
 */
export function isWhiteKey(pitch: number): boolean {
  return [0, 2, 4, 5, 7, 9, 11].includes(((pitch % 12) + 12) % 12);
}

/** Pixels in the keyboard's bottom row that have the right hand's colour (a lit key). */
export function litKeyPixels(page: Page): Promise<number> {
  return page.evaluate(keyRow).then((r) => r.lit);
}

/**
 * Waits until the keyboard canvas has drawn a frame with keys on it, so that "no key is lit" is
 * read from a drawn keyboard and not from a blank canvas.
 */
export async function keyboardDrawn(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const r = await page.evaluate(keyRow);
        return r.width > 0 && r.painted === r.width && r.keys > r.width / 4;
      },
      { message: 'the keyboard is drawn', timeout: 15_000 },
    )
    .toBe(true);
}

/** The most lit-key pixels seen in any frame over `ms` milliseconds. */
export async function maxLitKeyPixels(page: Page, ms = 500): Promise<number> {
  // The sampler runs in the page on every frame; it needs keyRow there, as source. A string is
  // evaluated by the browser's inspector, not by the page, so the app's CSP does not apply.
  await page.evaluate(`window.otKeyRow = ${keyRow.toString()}`);
  return page.evaluate(
    (ms) =>
      new Promise<number>((resolve) => {
        const row = (window as unknown as { otKeyRow: () => { lit: number } }).otKeyRow;
        const end = performance.now() + ms;
        let max = 0;
        const sample = () => {
          max = Math.max(max, row().lit);
          if (performance.now() < end) requestAnimationFrame(sample);
          else resolve(max);
        };
        requestAnimationFrame(sample);
      }),
    ms,
  );
}

/** A setting as IndexedDB holds it, which the app reads first; undefined while not saved. */
export function storedSetting(page: Page, key: string): Promise<unknown> {
  return page.evaluate(
    (key) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('opentiles');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('settings')) {
            db.close();
            return resolve(undefined);
          }
          const get = db.transaction('settings').objectStore('settings').get(key);
          get.onsuccess = () => {
            db.close();
            resolve((get.result as { value?: unknown } | undefined)?.value);
          };
          get.onerror = () => reject(get.error);
        };
      }),
    key,
  );
}

/**
 * Records every Content-Security-Policy violation in the page, across reloads, and returns a
 * function that gives the list so far. The `securitypolicyviolation` event fires in every engine;
 * console messages are worded differently in each, and Firefox's did not match at all.
 */
export async function recordCspViolations(page: Page): Promise<() => Promise<string[]>> {
  const seen: string[] = [];
  await page.exposeFunction('otCspViolation', (v: string) => {
    seen.push(v);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      const w = window as unknown as { otCspViolation: (v: string) => Promise<void> };
      void w.otCspViolation(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}`);
    });
  });
  return async () => {
    // One round trip, so a report sent just before has arrived.
    await page.evaluate(() => 0);
    return seen;
  };
}
