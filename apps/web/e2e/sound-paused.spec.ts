// While iPadOS holds the sound up (Siri, a call, the screen lock), the practice screen says so in a
// quiet line, and the line goes once the sound runs again (P5-09). The browser's AudioContext is
// wrapped so the test decides its state; it fires statechange as a browser does.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

declare global {
  interface Window {
    __sound: { resumes: number; interrupt(quietly?: boolean): void; resume(): void };
    __keyboard: { press(pitch: number): void };
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    const ctl = { state: 'suspended' as string };
    // The test alone says when the state changes: the real context's own events are kept out.
    const listeners: EventListenerOrEventListenerObject[] = [];
    const changed = () =>
      listeners.forEach((l) => {
        const e = new Event('statechange');
        if (typeof l === 'function') l(e);
        else l.handleEvent(e);
      });
    class Controlled extends Native {
      override addEventListener(
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | AddEventListenerOptions,
      ): void {
        if (!listener) return;
        if (type === 'statechange') listeners.push(listener);
        else super.addEventListener(type, listener, options);
      }
      override get state(): AudioContextState {
        return ctl.state as AudioContextState;
      }
      override resume(): Promise<void> {
        window.__sound.resumes += 1;
        // A tap during an interruption resumes nothing; iPadOS ends the interruption.
        if (ctl.state === 'suspended') {
          ctl.state = 'running';
          changed();
        }
        void super.resume().catch(() => {});
        return Promise.resolve();
      }
    }
    window.AudioContext = Controlled;
    window.__sound = {
      resumes: 0,
      // `quietly`: no statechange, as WebKit sometimes does; the screen checks on coming back.
      interrupt(quietly = false) {
        ctl.state = 'interrupted';
        if (!quietly) changed();
      },
      resume() {
        ctl.state = 'running';
        changed();
      },
    };
  });
});

async function open(page: Page, route = './#/practice/drill/treble.0.1.notes.1.123') {
  await page.goto(route);
  await expect(page.locator('.practice-canvas-wrap[data-ready]')).toBeAttached({
    timeout: 20_000,
  });
}

const hint = 'Sound paused by the device. Tap to bring it back.';

test('says so while the device holds the sound up, and not before sound started', async ({
  page,
}) => {
  await open(page);
  const paused = page.getByTestId('sound-paused');
  // Before the first tap sound is locked, not paused.
  await page.waitForTimeout(300);
  await expect(paused).toHaveCount(0);
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(300);
  await expect(paused).toHaveCount(0);

  await page.evaluate(() => window.__sound.interrupt());
  await expect(paused).toHaveText(hint);
  // Polite: inside a status region, not a dialog.
  await expect(page.getByRole('status').filter({ hasText: hint })).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // A key played meanwhile is still taken; the line stays until the sound is back.
  await page.keyboard.press('KeyS');
  await expect(paused).toHaveText(hint);

  await page.evaluate(() => window.__sound.resume());
  await expect(paused).toHaveCount(0);
});

test('notices a hold-up on coming back to the page when the context did not say', async ({
  page,
}) => {
  await open(page);
  const paused = page.getByTestId('sound-paused');
  await page.keyboard.press('KeyF');
  await page.evaluate(() => window.__sound.interrupt(true));
  await page.waitForTimeout(300);
  await expect(paused).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(paused).toHaveText(hint);
  await page.evaluate(() => window.__sound.resume());
  await expect(paused).toHaveCount(0);
});

test('stays out of the way of the keys', async ({ page }) => {
  await open(page);
  await page.keyboard.press('KeyF');
  await page.evaluate(() => window.__sound.interrupt());
  const paused = page.getByTestId('sound-paused');
  await expect(paused).toBeVisible();
  const style = await paused.evaluate((el) => {
    const s = getComputedStyle(el.parentElement as Element);
    return { pointerEvents: s.pointerEvents, position: s.position };
  });
  expect(style).toEqual({ pointerEvents: 'none', position: 'absolute' });
});

test('a piece from the catalogue says when its keys are ready too', async ({ page }) => {
  await open(page, './#/practice/catalogue/ode-to-joy');
});

test('a Web MIDI key asks for the sound back once the page has been used', async ({ page }) => {
  // A Web MIDI keyboard the site may use already (P6-19 connects it by itself).
  await page.addInitScript(() => {
    const access = Object.assign(new EventTarget(), {
      inputs: new Map<string, unknown>(),
      outputs: new Map<string, unknown>(),
    });
    const port = Object.assign(new EventTarget(), {
      id: 'in-1',
      name: 'Digital Piano',
      type: 'input',
      state: 'connected',
      connection: 'open',
      open: async () => port,
    });
    access.inputs.set('in-1', port);
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async () => access,
      configurable: true,
    });
    Object.defineProperty(navigator, 'permissions', {
      value: { query: async () => ({ state: 'granted' }) },
      configurable: true,
    });
    window.__keyboard = {
      press(pitch) {
        const data = new Uint8Array([0x90, pitch, 100]);
        port.dispatchEvent(Object.assign(new Event('midimessage'), { data }));
      },
    };
  });
  await open(page);
  // The page is used (a key typed starts the sound), then iPadOS-like hold-up.
  await page.keyboard.press('KeyF');
  await page.evaluate(() => window.__sound.interrupt());
  await expect(page.getByTestId('sound-paused')).toBeVisible();
  const before = await page.evaluate(() => window.__sound.resumes);
  await page.evaluate(() => window.__keyboard.press(69));
  await expect.poll(() => page.evaluate(() => window.__sound.resumes)).toBeGreaterThan(before);
  await page.evaluate(() => window.__sound.resume());
  await expect(page.getByTestId('sound-paused')).toHaveCount(0);
});
