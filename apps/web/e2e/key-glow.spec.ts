// A played key goes dark again when it is let go, even while iPadOS interrupts the sound and the
// audio clock stands still, and when its release never reaches the page (P5-09). The browser's
// AudioContext is wrapped so the test decides its state and its clock.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __audio: { interrupt(): void; resume(): void };
    __midi: { press(pitch: number): void; unplug(): void };
  }
}

/** Wraps the browser's AudioContext so the test decides its state and its clock. */
async function controlAudio(page: Page): Promise<void> {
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
}

async function openDrill(page: Page): Promise<void> {
  await page.goto('./#/practice/drill/treble.0.1.notes.1.123');
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  // The keys are wired once the screen says it is ready.
  await expect(page.locator('.practice-canvas-wrap[data-ready]')).toBeAttached();
}

test.beforeEach(async ({ page }) => {
  await controlAudio(page);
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
 * The bottom row once the screen has stopped redrawing it (a keyboard that just connected can change
 * the layout a moment later): two readings 300 ms apart that agree.
 */
async function steadyRow(page: Page): Promise<number[]> {
  let last = await keyRow(page);
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(300);
    const now = await keyRow(page);
    if (now.length > 0 && now.join() === last.join()) return now;
    last = now;
  }
  return last;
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

// How long a let-go key may take to go dark: flash 0.35 s, dip 0.16 s, hold fade 0.4 s, and the
// frames a slow runner drops. A key that stays lit (the bug these tests catch) never gets there.
const DARK_WITHIN = 3000;

/**
 * The lit pixels once a held key's flash is over: the count, read until two readings 300 ms apart
 * agree, so a slow runner still drawing the flash does not set it.
 */
async function settled(page: Page, base: number[]): Promise<number> {
  let last = -1;
  for (let i = 0; i < 20; i++) {
    const now = await litPixels(page, base);
    if (now === last) return now;
    last = now;
    await page.waitForTimeout(300);
  }
  return last;
}

/** Holds a computer key (a white key, not a C, whose octave label sits on the row) and lets go. */
async function playAndRelease(page: Page, base: number[], code: string): Promise<void> {
  await page.keyboard.down(code);
  // It lights while held, so the check cannot miss a short flash.
  await expect.poll(() => litPixels(page, base), { timeout: 2000 }).toBeGreaterThan(5);
  await page.waitForTimeout(500);
  await page.keyboard.up(code);
  await expect.poll(() => litPixels(page, base), { timeout: DARK_WITHIN, intervals: [50] }).toBe(0);
}

test('a played key goes dark while iPadOS interrupts the sound, and after', async ({ page }) => {
  await openDrill(page);
  const base = await steadyRow(page);
  expect(base.length).toBeGreaterThan(0);
  // The first key starts the sound.
  await playAndRelease(page, base, 'KeyF');
  await page.evaluate(() => window.__audio.interrupt());
  await playAndRelease(page, base, 'KeyS');
  await page.evaluate(() => window.__audio.resume());
  await playAndRelease(page, base, 'KeyD');
});

test('a key held while the page is hidden goes dark', async ({ page }) => {
  await openDrill(page);
  const base = await steadyRow(page);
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
  await expect.poll(() => litPixels(page, base), { timeout: DARK_WITHIN, intervals: [50] }).toBe(0);
  await page.keyboard.up('KeyS');
});

test('a key held on an unplugged MIDI keyboard goes dark; one held on the computer stays', async ({
  page,
}) => {
  // A Web MIDI keyboard, allowed already, that the browser keeps listed once unplugged (Chrome and
  // Firefox may), only marked disconnected. Every browser gets it, so WebKit runs the screen's side.
  await page.addInitScript(() => {
    const access = new EventTarget() as EventTarget & {
      inputs: Map<string, unknown>;
      outputs: Map<string, unknown>;
    };
    const port = Object.assign(new EventTarget(), {
      id: 'in-1',
      name: 'Digital Piano',
      type: 'input',
      state: 'connected',
      connection: 'open',
      open: async () => port,
    });
    access.inputs = new Map([['in-1', port]]);
    access.outputs = new Map();
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async () => access,
      configurable: true,
    });
    const query = navigator.permissions?.query?.bind(navigator.permissions);
    Object.defineProperty(navigator, 'permissions', {
      value: {
        query: async (d: { name: string }) =>
          d.name === 'midi' ? { state: 'granted' } : query?.(d as PermissionDescriptor),
      },
      configurable: true,
    });
    window.__midi = {
      press(pitch) {
        const e = Object.assign(new Event('midimessage'), {
          data: new Uint8Array([0x90, pitch, 100]),
        });
        port.dispatchEvent(e);
      },
      unplug() {
        port.state = 'disconnected';
        access.dispatchEvent(new Event('statechange'));
      },
    };
  });
  await openDrill(page);
  await expect(page.getByText('Digital Piano').first()).toBeAttached({ timeout: 5000 });
  const base = await steadyRow(page);
  // F4 held on the computer: once its flash is over, what stays lit is the held key alone.
  await page.keyboard.down('KeyF');
  await page.waitForTimeout(600);
  const computer = await settled(page, base);
  expect(computer).toBeGreaterThan(5);
  // A4 held on the keyboard as well: lit beside F4 once the screen has drawn it.
  await page.evaluate(() => window.__midi.press(69));
  await expect.poll(() => litPixels(page, base), { timeout: 3000 }).toBeGreaterThan(computer + 5);
  await page.waitForTimeout(600);
  expect(await settled(page, base)).toBeGreaterThan(computer + 5);
  // Unplugged with A4 down: no note-off will come, and A4 goes dark; F4 stays lit.
  await page.evaluate(() => window.__midi.unplug());
  await expect
    .poll(() => litPixels(page, base), { timeout: DARK_WITHIN, intervals: [50] })
    .toBeLessThanOrEqual(computer + 2);
  expect(await litPixels(page, base)).toBeGreaterThan(5);
  await page.keyboard.up('KeyF');
  await expect.poll(() => litPixels(page, base), { timeout: DARK_WITHIN, intervals: [50] }).toBe(0);
});
