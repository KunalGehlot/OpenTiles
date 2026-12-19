// The library's preview before opening and the learner's collections (P5-08, ADR 0030). The
// pieces are tiny MIDI files made here: four quarter notes a bar, no music from anywhere else.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/** A one-track MIDI file of quarter notes, four to a bar of 4/4. */
function midiOf(pitches: readonly number[]): Buffer {
  const events: number[] = [];
  for (const p of pitches) events.push(0, 0x90, p, 80, 0x83, 0x60, 0x80, p, 0);
  events.push(0, 0xff, 0x2f, 0);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
  const len = events.length;
  return Buffer.from([...header, 0x4d, 0x54, 0x72, 0x6b, 0, 0, len >> 8, len & 0xff, ...events]);
}

const TWO_BARS = [60, 62, 64, 65, 67, 65, 64, 62];
const ONE_BAR = [67, 69, 71, 72];

/** Imports one MIDI file into the library in English and comes back to the library. */
async function importPiece(page: Page, name: string, pitches: readonly number[], first: boolean) {
  await page.goto('./#/library');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import a file…' }).click();
  if (first) {
    await page.getByRole('checkbox', { name: /I only import files/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await (
    await chooser
  ).setFiles([{ name: `${name}.mid`, mimeType: 'audio/midi', buffer: midiOf(pitches) }]);
  await expect(page.getByRole('heading', { name: 'Check the import' })).toBeVisible();
  await page.getByRole('button', { name: 'Save to my library' }).click();
  await expect(page).toHaveURL(/#\/practice\/library\/\d+$/, { timeout: 15_000 });
  await page.goto('./#/library');
}

const card = (page: Page, title: string): Locator =>
  page.locator('.library-item').filter({ has: page.locator('h3', { hasText: title }) });

const filter = (page: Page): Locator => page.locator('.collection-filter');

/** Puts a piece in a collection from its card, a new one or one there already. */
async function putIn(page: Page, title: string, name: string): Promise<void> {
  const c = card(page, title);
  await c.getByRole('button', { name: `Collections for ${title}` }).click();
  const panel = c.locator('.popover__panel');
  const box = panel.getByRole('checkbox', { name, exact: true });
  if ((await box.count()) > 0) {
    await box.check();
  } else {
    await panel.getByRole('textbox', { name: 'New collection' }).fill(name);
    await panel.getByRole('button', { name: 'Add', exact: true }).click();
    // A name that differs only in letter case joins the collection there already.
    const spelled = new RegExp(`^${name}$`, 'i');
    await expect(panel.getByRole('checkbox', { name: spelled })).toBeChecked();
  }
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
}

test('a piece is previewed before it is opened, from what the library already holds (P5-08)', async ({
  page,
}) => {
  await importPiece(page, 'Little Steps', TWO_BARS, true);
  // A fresh page on the library, watched from its first request: what the preview loads is new.
  const HEAVY = /verovio|pdf[.-]|pdf\.worker|samples\/piano/i;
  const heavy: string[] = [];
  page.on('request', (r) => {
    if (HEAVY.test(r.url())) heavy.push(r.url());
  });
  await page.reload();
  await expect(page.locator('.library-item')).toHaveCount(1);
  const before = heavy.length;
  const preview = card(page, 'Little Steps').getByRole('button', {
    name: 'Preview Little Steps',
  });
  await preview.click();
  const dialog = page.getByRole('dialog', { name: 'Little Steps' });
  await expect(dialog).toBeVisible();
  const fact = (term: string) => dialog.locator('dt', { hasText: term }).locator('+ dd');
  await expect(fact('Bars')).toHaveText('2');
  await expect(fact('Hands')).toHaveText('Right hand');
  await expect(fact('Range')).toHaveText('C4 – G4');
  await expect(fact('Length')).toHaveText(/^0:0\d$/);
  await expect(fact('Your best')).toHaveText('Not practised yet');
  await expect(
    dialog.getByRole('img', { name: 'The notes of Little Steps' }).locator('rect'),
  ).toHaveCount(8);
  // Escape closes it and gives the focus back to the button that opened it.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(preview).toBeFocused();
  // Nothing heavy was loaded for it: no engraver, no PDF reader, no sounds, no engine.
  expect(heavy.slice(before)).toEqual([]);
  const resources = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((e) => e.name),
  );
  expect(resources.filter((r) => /verovio|pdf\.worker|samples\/piano/i.test(r))).toEqual([]);
  await preview.click();
  await dialog.getByRole('link', { name: 'Practise' }).click();
  await expect(page).toHaveURL(/#\/practice\/library\/\d+$/);
});

test('pieces go into collections, which filter the library, are renamed and deleted (P5-08)', async ({
  page,
}) => {
  await importPiece(page, 'Gavotte', TWO_BARS, true);
  await importPiece(page, 'Bourree', ONE_BAR, false);
  // No collections yet: no filter row.
  await expect(filter(page)).toHaveCount(0);
  await putIn(page, 'Gavotte', 'Recital');
  await putIn(page, 'Bourree', 'recital');
  await putIn(page, 'Bourree', 'This week');
  // "recital" joined "Recital" instead of making a second one.
  await expect(filter(page).getByRole('button')).toHaveText([
    'All pieces',
    'Recital 2',
    'This week 1',
  ]);
  await expect(card(page, 'Bourree')).toContainText('In Recital · This week');

  await filter(page)
    .getByRole('button', { name: /^This week/ })
    .click();
  await expect(page.locator('.library-item')).toHaveCount(1);
  await expect(card(page, 'Bourree')).toBeVisible();
  // Kept across a reload; the shown collection is the page's own choice, not in the address.
  await page.reload();
  await expect(filter(page).getByRole('button')).toHaveText([
    'All pieces',
    'Recital 2',
    'This week 1',
  ]);
  expect(page.url()).toMatch(/#\/library$/);

  await filter(page)
    .getByRole('button', { name: /^This week/ })
    .click();
  await page.getByRole('button', { name: 'Rename collection' }).click();
  await page.getByRole('textbox', { name: 'Collection name' }).fill('Exam');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(filter(page).getByRole('button', { name: /^Exam/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // The form that had the focus is gone; the focus is on the collection under its new name.
  await expect(filter(page).getByRole('button', { name: /^Exam/ })).toBeFocused();
  // A rename that changes only the letter case keeps the collection, its pieces and the focus.
  await page.getByRole('button', { name: 'Rename collection' }).click();
  await page.getByRole('textbox', { name: 'Collection name' }).fill('EXAM');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(filter(page).getByRole('button')).toHaveText(['All pieces', 'EXAM 1', 'Recital 2']);
  await expect(filter(page).getByRole('button', { name: /^EXAM/ })).toBeFocused();
  await expect(page.locator('.library-item')).toHaveCount(1);
  // Saved as it was, the rename ends like Cancel: the focus is back on Rename, and a later change
  // elsewhere does not pull it to the filter row.
  await page.getByRole('button', { name: 'Rename collection' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Rename collection' })).toBeFocused();
  await putIn(page, 'Bourree', 'Spring');
  await expect(filter(page).getByRole('button', { name: /^Spring/ })).toBeVisible();
  // The panel closed with Escape gives the focus back to its own button, and it stays there.
  const panelButton = card(page, 'Bourree').getByRole('button', {
    name: 'Collections for Bourree',
  });
  await expect(panelButton).toBeFocused();
  await page.waitForTimeout(300);
  await expect(panelButton).toBeFocused();

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Delete collection' }).click();
  await expect(filter(page).getByRole('button')).toHaveText([
    'All pieces',
    'Recital 2',
    'Spring 1',
  ]);
  await expect(page.locator('.library-item')).toHaveCount(2);
  await expect(filter(page).getByRole('button', { name: 'All pieces' })).toBeFocused();

  // Taking a piece out, and deleting a piece, leave the collection with the rest.
  await card(page, 'Gavotte').getByRole('button', { name: 'Collections for Gavotte' }).click();
  await card(page, 'Gavotte').getByRole('checkbox', { name: 'Recital', exact: true }).uncheck();
  await page.keyboard.press('Escape');
  await expect(filter(page).getByRole('button')).toHaveText([
    'All pieces',
    'Recital 1',
    'Spring 1',
  ]);
  page.once('dialog', (d) => void d.accept());
  await card(page, 'Bourree').getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.library-item')).toHaveCount(1);
  await expect(filter(page)).toHaveCount(0);
});

for (const language of ['en', 'de', 'fr']) {
  test(`the library's collections and preview fit a ⅓-width iPad window with Large print (${language}, P5-08)`, async ({
    page,
  }) => {
    await importPiece(page, 'Gavotte with a long title for a narrow window', TWO_BARS, true);
    await importPiece(page, 'Bourree', ONE_BAR, false);
    await putIn(page, 'Gavotte with a long title', 'Recital in the spring');
    await putIn(page, 'Bourree', 'This week');
    await page.evaluate((lang) => {
      localStorage.setItem(
        'opentiles:setting:app',
        JSON.stringify({ language: lang, largePrint: true }),
      );
    }, language);
    await page.setViewportSize({ width: 320, height: 768 });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('html')).toHaveAttribute('data-large-print', '');
    await expect(page.locator('.library-item')).toHaveCount(2);
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    const outside = (box: { x: number; width: number } | null) =>
      !box || box.x < -0.5 || box.x + box.width > width + 0.5;
    const sticksOut = () =>
      page.evaluate(
        (w) =>
          [...document.querySelectorAll('button, a, input, .chips, .library-item, dialog .panel')]
            .filter((el) => el.getClientRects().length > 0)
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.left < -0.5 || r.right > w + 0.5;
            })
            .map((el) => `${el.tagName}.${String(el.className).slice(0, 30)}`),
        width,
      );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    expect(await sticksOut()).toEqual([]);
    // A card's collections panel and the preview stay inside the window.
    const gavotte = card(page, 'Gavotte with a long title');
    await gavotte.locator('.popover > button:has(svg.lucide-folder-plus)').click();
    const panel = gavotte.locator('.popover__panel');
    await expect(panel).toBeVisible();
    await panel.evaluate((p) =>
      Promise.all(p.getAnimations().map((a) => a.finished.catch(() => undefined))),
    );
    expect(outside(await panel.boundingBox())).toBe(false);
    expect(await sticksOut()).toEqual([]);
    await page.keyboard.press('Escape');
    await gavotte.locator('button:has(svg.lucide-eye)').click();
    const dialog = page.locator('dialog.preview-dialog[open] .panel');
    await expect(dialog).toBeVisible();
    expect(outside(await dialog.boundingBox())).toBe(false);
    expect(await sticksOut()).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
}
