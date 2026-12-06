// The Player (P6-07, ADR 0019): the catalogue and the library in one list, played on this device
// or on a stand-in MIDI keyboard, on other pages too; practice takes the sound over. Pieces are
// the CC0 catalogue and a MIDI file generated in sheet-import-fixtures.ts.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { deviceNotes, fakeKeyboard, noteOns, sent, unendedNotes } from './fake-midi';
import { tinyMidi } from './sheet-import-fixtures';
import { storedSetting } from './practice-helpers';

const title = (page: Page) => page.locator('.np-text h2').first();
const playButton = (page: Page) => page.locator('.np-play');

async function importTinyMidi(page: Page, name: string) {
  await page.goto('./#/library');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import a file…' }).click();
  await page.getByRole('checkbox', { name: /I only import files/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await (await chooser).setFiles([{ name, mimeType: 'audio/midi', buffer: tinyMidi() }]);
  await page.getByRole('button', { name: 'Save to my library' }).click();
  await expect(page).toHaveURL(/#\/practice\/library\//);
}

async function playOnKeyboard(page: Page) {
  await page.getByRole('button', { name: /^Plays on/ }).click();
  await page.getByRole('radio', { name: 'My keyboard' }).check();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Plays on: My keyboard' })).not.toHaveClass(
    /plays-on--warn/,
  );
}

test('lists the catalogue and the library together, with search and filters', async ({ page }) => {
  await importTinyMidi(page, 'Little Study.mid');
  await page.goto('./#/player');
  const list = page.locator('.collection__list');
  await expect(list.getByText('Ode to Joy (full tune)')).toBeVisible();
  await expect(list.getByText('Little Study')).toBeVisible();
  await page
    .getByRole('group', { name: 'Show' })
    .getByRole('button', { name: 'My library' })
    .click();
  await expect(list.locator('.collection__title')).toHaveText(['Little Study']);
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'All' }).click();
  await page.getByRole('searchbox', { name: 'Search all music' }).fill('ode joy');
  await expect(list.locator('.collection__title').first()).toContainText('Ode to Joy');
});

test('plays on the keyboard: play, pause and next send notes there, and none on this device', async ({
  page,
}) => {
  await fakeKeyboard(page);
  await page.goto('./#/player');
  await expect(title(page)).toHaveText('Ode to Joy (full tune)');
  await playOnKeyboard(page);
  await playButton(page).click();
  await expect.poll(() => noteOns(page), { timeout: 10_000 }).toBeGreaterThan(2);
  expect(await deviceNotes(page)).toBe(0);
  await expect(page.locator('.np-seek__time').first()).not.toHaveText('0:00');

  // Pause: everything sounding ends, and nothing more arrives.
  await page.keyboard.press('Space');
  await expect(playButton(page)).toHaveAttribute('aria-label', 'Play');
  await page.waitForTimeout(400);
  const paused = await sent(page);
  expect(unendedNotes(paused)).toEqual([]);
  await page.waitForTimeout(800);
  expect((await sent(page)).length).toBe(paused.length);

  // Next: the following piece in the list, playing.
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Next piece' }).click();
  await expect(title(page)).not.toHaveText('Ode to Joy (full tune)');
  const before = await noteOns(page);
  await expect.poll(() => noteOns(page), { timeout: 10_000 }).toBeGreaterThan(before);
});

test('plays on the keyboard’s own sound by default once it is connected', async ({ page }) => {
  await fakeKeyboard(page);
  await page.goto('./#/player');
  await expect(title(page)).toHaveText('Ode to Joy (full tune)');
  await page.getByRole('button', { name: 'Play on your piano' }).click();
  await expect(page.getByRole('button', { name: 'Plays on: Test Keyboard' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play on your piano' })).toHaveCount(0);
  await playButton(page).click();
  await expect.poll(() => noteOns(page), { timeout: 10_000 }).toBeGreaterThan(2);
  expect(await deviceNotes(page)).toBe(0);
  await page.keyboard.press('Space');
});

test('plays expressively on the keyboard: its sustain pedal and a range of touch', async ({
  page,
}) => {
  const pedalDowns = (messages: number[][]) =>
    messages.filter((m) => (m[0] ?? 0) >> 4 === 0xb && m[1] === 64 && (m[2] ?? 0) >= 64).length;
  await fakeKeyboard(page);
  await page.goto('./#/player');
  await expect(title(page)).toHaveText('Ode to Joy (full tune)');
  await page.getByRole('button', { name: 'Play on your piano' }).click();
  await playButton(page).click();
  // The catalogue has no pedal marks: the Player pedals it, and the touch varies.
  await expect
    .poll(async () => pedalDowns(await sent(page)), { timeout: 10_000 })
    .toBeGreaterThan(1);
  await expect.poll(() => noteOns(page), { timeout: 10_000 }).toBeGreaterThan(12);
  const velocities = (await sent(page)).filter((m) => m[0] === 0x90).map((m) => m[2] ?? 0);
  expect(Math.max(...velocities) - Math.min(...velocities)).toBeGreaterThanOrEqual(15);

  // Pause: nothing sounding, and the pedal is up.
  await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  const paused = await sent(page);
  expect(unendedNotes(paused)).toEqual([]);
  const lastPedal = paused.filter((m) => (m[0] ?? 0) >> 4 === 0xb && m[1] === 64).at(-1);
  expect(lastPedal?.[2]).toBe(0);

  // Switched off in the options, the piece plays as written: no pedal of its own.
  await page.getByRole('button', { name: 'Playback options' }).click();
  await page.getByRole('checkbox', { name: 'Play expressively' }).uncheck();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  const from = paused.length;
  await expect
    .poll(async () => (await sent(page)).length - from, { timeout: 10_000 })
    .toBeGreaterThan(20);
  expect(pedalDowns((await sent(page)).slice(from))).toBe(0);
  await page.keyboard.press('Space');
});

test('plays on this device where there is no MIDI', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: undefined });
    const w = window as unknown as { __deviceNotes: number };
    w.__deviceNotes = 0;
    for (const Node of [OscillatorNode, AudioBufferSourceNode]) {
      const start = Node.prototype.start as (...a: unknown[]) => void;
      Node.prototype.start = function (this: AudioScheduledSourceNode, ...args: unknown[]) {
        if (!(this instanceof OscillatorNode && [1320, 1760].includes(this.frequency.value))) {
          w.__deviceNotes += 1;
        }
        start.apply(this, args);
      };
    }
  });
  await page.goto('./#/player');
  await expect(page.getByRole('button', { name: 'Plays on: This device' })).toBeVisible();
  await playButton(page).click();
  await expect.poll(() => deviceNotes(page), { timeout: 10_000 }).toBeGreaterThan(0);
});

test('keeps playing on other pages, and practice takes the sound over', async ({ page }) => {
  await fakeKeyboard(page);
  await page.goto('./#/player');
  await playOnKeyboard(page);
  await playButton(page).click();
  await expect.poll(() => noteOns(page), { timeout: 10_000 }).toBeGreaterThan(1);

  // Home, then the Library: the notes go on, and the bar along the bottom shows the piece.
  await page.getByRole('link', { name: 'Pieces' }).click();
  await page.getByRole('link', { name: 'My library', exact: true }).click();
  const there = await noteOns(page);
  await expect.poll(() => noteOns(page), { timeout: 10_000 }).toBeGreaterThan(there);
  const bar = page.locator('.shell-player');
  await expect(bar).toContainText('Ode to Joy (full tune)');

  // Its Pause ends everything sounding; its Play goes on.
  await bar.getByRole('button', { name: 'Pause' }).click();
  await page.waitForTimeout(400);
  expect(unendedNotes(await sent(page))).toEqual([]);
  await bar.getByRole('button', { name: 'Play' }).click();
  const resumed = await noteOns(page);
  await expect.poll(() => noteOns(page), { timeout: 10_000 }).toBeGreaterThan(resumed);

  // Practice stops it, and the bar says so afterwards.
  await page.evaluate(() => (location.hash = '#/practice/catalogue/twinkle-twinkle'));
  await expect(page.locator('.stats')).toBeVisible();
  await expect(bar).toHaveCount(0);
  await page.waitForTimeout(500);
  const stopped = await sent(page);
  expect(unendedNotes(stopped)).toEqual([]);
  await page.waitForTimeout(1000);
  expect(await noteOns(page)).toBe(stopped.filter((m) => m[0] === 0x90).length);
  await page.evaluate(() => (location.hash = '#/library'));
  await expect(bar).toContainText('Stopped while you practise.');
  await expect(bar.getByRole('button', { name: 'Play' })).toBeVisible();

  // A tap on the piece opens the Player, where the bar gives way to the Player's own controls.
  await bar.getByRole('link').click();
  await expect(page).toHaveURL(/#\/player/);
  await expect(bar).toHaveCount(0);
  await expect(page.getByTestId('player-message')).toHaveText('Stopped while you practise.');
});

test('a page where the Player was never opened shows no bar and makes no Player', async ({
  page,
}) => {
  // Making the Player hands the device's media controls their actions: count those.
  await page.addInitScript(() => {
    const w = window as unknown as { __handlers: number };
    w.__handlers = 0;
    // On the prototype: WebKit may make navigator.mediaSession's object afresh, without a patch.
    if (typeof MediaSession === 'undefined') return;
    const set = MediaSession.prototype.setActionHandler;
    MediaSession.prototype.setActionHandler = function (this: MediaSession, action, handler) {
      w.__handlers += 1;
      set.call(this, action, handler);
    };
  });
  const handlers = () =>
    page.evaluate(() => (window as unknown as { __handlers: number }).__handlers);
  await page.goto('./#/library');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Pieces' }).click();
  await expect(page.locator('.shell-player')).toHaveCount(0);
  expect(await handlers()).toBe(0);
  // The check itself works where there are media controls: opening the Player makes it.
  await page.getByRole('link', { name: 'Player', exact: true }).click();
  await expect(title(page)).toBeVisible();
  const controls = await page.evaluate(
    () => 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined',
  );
  if (controls) expect(await handlers()).toBeGreaterThan(0);
});

test('listens from a Home card, practises from the Player, and listens again from practice', async ({
  page,
}) => {
  await page.goto('./#/');
  const listen = page.getByRole('button', { name: /^Listen to .+ in the Player$/ }).first();
  const label = (await listen.getAttribute('aria-label')) ?? '';
  const piece = label.replace(/^Listen to /, '').replace(/ in the Player$/, '');
  await listen.click();
  await expect(page).toHaveURL(/#\/player$/);
  await expect(title(page)).toHaveText(piece);
  await expect(playButton(page)).toHaveAttribute('aria-label', 'Pause');

  // "Practise this" opens the piece playing in practice, which stops the Player.
  await page.getByRole('button', { name: 'Playback options' }).click();
  await page.getByRole('link', { name: 'Practise this' }).click();
  await expect(page).toHaveURL(/#\/practice\/catalogue\//);
  await expect(page.locator('.session-title__name')).toHaveText(piece);

  // And back: practice's options play it in the Player again.
  await page.getByRole('button', { name: 'Options' }).click();
  await page.getByRole('button', { name: 'Listen in the Player' }).click();
  await expect(page).toHaveURL(/#\/player$/);
  await expect(title(page)).toHaveText(piece);
  await expect(playButton(page)).toHaveAttribute('aria-label', 'Pause');
  await page.keyboard.press('Space');
});

test('listens to a library piece from its card', async ({ page }) => {
  await importTinyMidi(page, 'my-tune.mid');
  await page.goto('./#/library');
  await page
    .getByRole('button', { name: /^Listen to .+ in the Player$/ })
    .first()
    .click();
  await expect(page).toHaveURL(/#\/player$/);
  await expect(page.locator('.np-text p').first()).toContainText('My library');
  await expect(playButton(page)).toHaveAttribute('aria-label', 'Pause');
  await page.keyboard.press('Space');
});

test('Up next: reorder by keys and by dragging, remove, keep after a reload, play now, clear', async ({
  page,
}) => {
  await page.goto('./#/player');
  await expect(title(page)).toHaveText('Ode to Joy (full tune)');
  const panel = page.getByRole('complementary', { name: 'Up next' });
  const open = async () => {
    await page.getByRole('button', { name: 'Up next' }).click();
    await expect(panel).toBeVisible();
  };
  const titles = () => panel.locator('.collection__title').allTextContents();
  const handle = (n: number) => panel.locator('.upnext__handle').nth(n);
  /** `list` with the item at `from` moved to `to`. */
  const moved = (list: string[], from: number, to: number) => {
    const out = [...list];
    const [item] = out.splice(from, 1);
    out.splice(to, 0, item ?? '');
    return out;
  };
  await open();
  const start = await titles();
  expect(start.length).toBeGreaterThan(4);

  // ↓ on a handle moves its piece down, and the handle keeps the focus; Alt + ↑ moves it back.
  await handle(0).focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(titles).toEqual(moved(start, 0, 1));
  await expect(handle(1)).toBeFocused();
  await page.keyboard.press('Alt+ArrowUp');
  await expect.poll(titles).toEqual(start);

  // Dragged by its handle onto the third row.
  const grip = await handle(0).boundingBox();
  const third = await panel.locator('li').nth(2).boundingBox();
  if (!grip || !third) throw new Error('no rows');
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, third.y + third.height - 2, { steps: 8 });
  await page.mouse.up();
  await expect(panel.locator('.upnext__item--moving')).toHaveCount(0);
  const dragged = moved(start, 0, 2);
  await expect.poll(titles).toEqual(dragged);

  // × takes one out; the order is still there after a reload.
  await panel
    .locator('li')
    .nth(0)
    .getByRole('button', { name: /^Remove / })
    .click();
  const kept = dragged.slice(1);
  await expect.poll(titles).toEqual(kept);
  // The queue is saved in the background: reload once IndexedDB, which the app reads first, has
  // the shorter one.
  await expect
    .poll(async () => {
      const q = (await storedSetting(page, 'device.playerQueue')) as {
        order: number[];
        at: number;
      } | null;
      return q ? q.order.length - q.at - 1 : -1;
    })
    .toBe(kept.length);
  await page.reload();
  await expect(title(page)).toHaveText('Ode to Joy (full tune)');
  await open();
  await expect.poll(titles).toEqual(kept);

  // A tap plays it now; Clear leaves nothing after it.
  await panel.locator('.collection__row').nth(1).click();
  await expect(title(page)).toHaveText(kept[1] ?? '');
  await expect(playButton(page)).toHaveAttribute('aria-label', 'Pause');
  await page.keyboard.press('Space');
  await panel.getByRole('button', { name: 'Clear' }).click();
  await expect(panel.getByText('Nothing more to play.')).toBeVisible();
});

test('stand mode: the music room alone, controls that fade and come back on a key', async ({
  page,
}) => {
  await page.goto('./#/player');
  await expect(title(page)).toHaveText('Ode to Joy (full tune)');
  const room = page.locator('section.room');
  const deck = room.locator('.room__deck');
  await page.keyboard.press('f');
  await expect(room).toHaveClass(/room--stand/);
  await expect(page.getByRole('button', { name: 'Leave the music stand view' })).toBeVisible();

  // Nothing moves for 3 s: the controls fade and the pointer hides.
  await expect(room).toHaveClass(/room--idle/, { timeout: 6_000 });
  await expect(deck).toHaveCSS('opacity', '0');
  // Any key brings them back, and Space still plays.
  await page.keyboard.press('Space');
  await expect(room).not.toHaveClass(/room--idle/);
  await expect(playButton(page)).toHaveAttribute('aria-label', 'Pause');
  await page.keyboard.press('Space');

  // Escape leaves it.
  await page.keyboard.press('Escape');
  await expect(room).not.toHaveClass(/room--stand/);
});

test('moves with the seek picture and the arrow keys', async ({ page }) => {
  await page.goto('./#/player');
  await expect(title(page)).toBeVisible();
  const seek = page.getByRole('slider', { name: 'Position' });
  // The bar seeks to a share of the piece's length, which is 0 until a frame has run with the
  // piece loaded: a click before that seeks to the start.
  await expect
    .poll(async () => Number(await seek.getAttribute('aria-valuemax')))
    .toBeGreaterThan(0);
  const box = await seek.boundingBox();
  if (!box) throw new Error('no seek bar');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  // The slider's value follows on the next frame.
  await expect
    .poll(async () => Number(await seek.getAttribute('aria-valuenow')))
    .toBeGreaterThan(0);
  await seek.focus();
  await page.keyboard.press('Home');
  await expect(seek).toHaveAttribute('aria-valuenow', '0');
  await expect(seek).toHaveAttribute('aria-valuetext', /^0:00 of \d+:\d\d$/);
});

for (const size of [
  { width: 320, height: 768 },
  { width: 1180, height: 820 },
]) {
  test(`fits a ${size.width} px window without scrolling sideways`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('./#/player');
    await expect(page.locator('.collection__row').first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    if (size.width < 760) await expect(page.locator('.minibar')).toBeVisible();
    else await expect(page.getByRole('region', { name: 'Now playing' }).first()).toBeVisible();
  });
}
