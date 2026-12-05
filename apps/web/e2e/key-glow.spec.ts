// A played key goes dark again when it is let go, even while iPadOS interrupts the sound and the
// audio clock stands still, and when its release never reaches the page (P5-09). The browser's
// AudioContext is wrapped so the test decides its state and its clock.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __audio: { interrupt(): void; resume(): void };
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    // The clock runs on the page's clock (so it moves even where headless audio would not),
    // stands still while interrupted, and goes on from where it stopped.
    const ctl = {
      state: 'suspended' as string,
      lost: 0,
      frozenAt: null as number | null,
      frozenPage: 0,
    };
    const page = () => performance.now() / 1000;
    class Controlled extends Native {
      override get state(): AudioContextState {
        return ctl.state as AudioContextState;
      }
      override get currentTime(): number {
        return ctl.frozenAt ?? page() - ctl.lost;
      }
      override resume(): Promise<void> {
        // A tap during an interruption resumes nothing; iPadOS ends the interruption.
        if (ctl.state === 'suspended') ctl.state = 'running';
        void super.resume().catch(() => {});
        return Promise.resolve();
      }
    }
    window.AudioContext = Controlled;
    window.__audio = {
      interrupt() {
        ctl.frozenAt = page() - ctl.lost;
        ctl.frozenPage = page();
        ctl.state = 'interrupted';
      },
      resume() {
        ctl.lost += page() - ctl.frozenPage;
        ctl.frozenAt = null;
        ctl.state = 'running';
      },
    };
  });
  await page.goto('./#/practice/drill/treble.0.1.notes.1.123');
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
});

/** The keyboard's bottom row (canvas pixels, RGBA): the white keys' fronts, below the black keys. */
function keyRow(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return [];
    const scale = canvas.width / canvas.getBoundingClientRect().width;
    const y = Math.round(canvas.height - 3 * scale);
    return [...ctx.getImageData(0, y, canvas.width, 1).data];
  });
}

/**
 * How many pixels of the bottom row differ from `base`: a struck, lit or held key (its flash,
 * dip, held colour or hold bar). This drill shows no keys to play, so nothing else changes there.
 */
async function litPixels(page: Page, base: number[]): Promise<number> {
  const row = await keyRow(page);
  let n = 0;
  for (let i = 0; i < row.length; i += 4) {
    const d = Math.max(
      Math.abs((row[i] ?? 0) - (base[i] ?? 0)),
      Math.abs((row[i + 1] ?? 0) - (base[i + 1] ?? 0)),
      Math.abs((row[i + 2] ?? 0) - (base[i + 2] ?? 0)),
    );
    if (d > 24) n += 1;
  }
  return n;
}

/** Holds a computer key (a white key, not a C, whose octave label sits on the row) and lets go. */
async function playAndRelease(page: Page, base: number[], code: string): Promise<void> {
  await page.keyboard.down(code);
  // It lights while held, so the check cannot miss a short flash.
  await expect.poll(() => litPixels(page, base), { timeout: 2000 }).toBeGreaterThan(5);
  await page.waitForTimeout(500);
  await page.keyboard.up(code);
  // Dark again within a second: flash 0.35 s, dip 0.16 s, hold fade 0.4 s, plus a moment.
  await expect.poll(() => litPixels(page, base), { timeout: 1000, intervals: [50] }).toBe(0);
}

test('a played key goes dark while iPadOS interrupts the sound, and after', async ({ page }) => {
  const base = await keyRow(page);
  expect(base.length).toBeGreaterThan(0);
  // The first key starts the sound.
  await playAndRelease(page, base, 'KeyF');
  await page.evaluate(() => window.__audio.interrupt());
  await playAndRelease(page, base, 'KeyS');
  await page.evaluate(() => window.__audio.resume());
  await playAndRelease(page, base, 'KeyD');
});

test('a key held while the page is hidden goes dark', async ({ page }) => {
  const base = await keyRow(page);
  await playAndRelease(page, base, 'KeyF');
  await page.keyboard.down('KeyS');
  await expect.poll(() => litPixels(page, base), { timeout: 2000 }).toBeGreaterThan(5);
  // The app switcher: the page hides and loses focus, and the keyup goes elsewhere.
  await page.evaluate(() => {
    const visibility = (value: string) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    visibility('hidden');
    window.dispatchEvent(new Event('blur'));
    visibility('visible');
  });
  await expect.poll(() => litPixels(page, base), { timeout: 1000, intervals: [50] }).toBe(0);
  await page.keyboard.up('KeyS');
});
