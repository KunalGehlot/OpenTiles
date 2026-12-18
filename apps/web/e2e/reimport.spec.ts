// Updating a library piece (P5-13): from a newer file chosen on its card, from its own kept file read
// again, and by importing a file of the same name. The piece keeps its address, progress, tags and
// sheet music; its notes change. Every file is generated here or in e2e/sheet-import-fixtures.ts
// (CC0).
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { practiceReady } from './practice-helpers';
import { tinyPdf } from './sheet-import-fixtures';

/** A one-track MIDI file of quarter notes, four to a bar of 4/4. */
function midiOf(pitches: readonly number[]): Buffer {
  const events: number[] = [];
  for (const p of pitches) events.push(0, 0x90, p, 80, 0x83, 0x60, 0x80, p, 0);
  events.push(0, 0xff, 0x2f, 0);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
  const len = events.length;
  return Buffer.from([...header, 0x4d, 0x54, 0x72, 0x6b, 0, 0, len >> 8, len & 0xff, ...events]);
}

/** C4 D4 E4 F4: one bar, played on the computer keys A S D F. */
const ONE_BAR = [60, 62, 64, 65];
const TWO_BARS = [60, 62, 64, 65, 67, 65, 64, 62];
const THREE_BARS = [...TWO_BARS, 60, 64, 67, 72];

const midi = (name: string, pitches: readonly number[]) => ({
  name,
  mimeType: 'audio/midi',
  buffer: midiOf(pitches),
});

/** Pages (one per test) where the import rights are already confirmed. */
const confirmed = new WeakSet<Page>();

/** Opens the library's file picker, confirming the import rights the first time. */
async function pickFiles(page: Page, files: ReturnType<typeof midi>[]) {
  await page.goto('./#/library');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import a file…' }).click();
  if (!confirmed.has(page)) {
    await page.getByRole('checkbox', { name: /I only import files/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    confirmed.add(page);
  }
  await (await chooser).setFiles(files);
  await expect(page.getByRole('heading', { name: 'Check the import' })).toBeVisible();
}

/** Saves the import under review; returns the id the practice screen opened with. */
async function saveAndOpen(page: Page, button = 'Save to my library'): Promise<number> {
  await page.getByRole('button', { name: button }).click();
  await expect(page).toHaveURL(/#\/practice\/library\/\d+$/, { timeout: 15_000 });
  return Number(/(\d+)$/.exec(page.url())?.[1]);
}

const card = (page: Page, title: string): Locator =>
  page.locator('.library-item').filter({ has: page.locator('h3', { hasText: title }) });

interface Stored {
  title: string;
  fileName: string;
  addedAt: number;
  tags: string[];
  pitches: number[];
  transpose: number;
  sheet: string | null;
  runs: number | null;
  best: number | null;
}

/** A library piece as IndexedDB holds it, and its progress; null when there is no such piece. */
function stored(page: Page, id: number): Promise<Stored | null> {
  return page.evaluate(
    (id) =>
      new Promise<Stored | null>((resolve, reject) => {
        const open = indexedDB.open('opentiles');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['library', 'progress'], 'readonly');
          const row = tx.objectStore('library').get(id);
          const progress = tx.objectStore('progress').get(`library:${id}`);
          tx.oncomplete = () => {
            db.close();
            const r = row.result as
              | {
                  title: string;
                  fileName: string;
                  addedAt: number;
                  tags: string[];
                  song: { notes: { pitch: number }[] };
                  settings: { transpose: number };
                  sheet?: { fileName: string };
                }
              | undefined;
            const p = progress.result as { runs: number; bestAccuracy: number } | undefined;
            if (!r) return resolve(null);
            resolve({
              title: r.title,
              fileName: r.fileName,
              addedAt: r.addedAt,
              tags: r.tags,
              pitches: r.song.notes.map((n) => n.pitch),
              transpose: r.settings.transpose,
              sheet: r.sheet?.fileName ?? null,
              runs: p?.runs ?? null,
              best: p?.bestAccuracy ?? null,
            });
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    id,
  );
}

/** Leaves only the first note in a piece's stored song, as an older importer might have read it. */
function damageSong(page: Page, id: number): Promise<void> {
  return page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('opentiles');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('library', 'readwrite');
          const library = tx.objectStore('library');
          const get = library.get(id);
          get.onsuccess = () => {
            const row = get.result as { song: { notes: unknown[] } };
            library.put({ ...row, song: { ...row.song, notes: row.song.notes.slice(0, 1) } });
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    id,
  );
}

test('a piece updated from a newer file keeps its address, progress, tags and sheet music', async ({
  page,
}) => {
  await pickFiles(page, [midi('Little Study.mid', ONE_BAR)]);
  await page.getByLabel('Tags').fill('exam');
  const id = await saveAndOpen(page);

  // A whole run, so the piece has progress of its own.
  await expect(page.locator('.stats')).toContainText('Step 1/4');
  await practiceReady(page);
  for (const key of ['KeyA', 'KeyS', 'KeyD', 'KeyF']) await page.keyboard.press(key);
  await expect.poll(async () => (await stored(page, id))?.runs).toBe(1);
  const before = await stored(page, id);

  await page.goto('./#/library');
  let piece = card(page, 'Little Study');
  const pdfChooser = page.waitForEvent('filechooser');
  await piece.getByRole('button', { name: 'Add sheet music (PDF)' }).click();
  await (
    await pdfChooser
  ).setFiles({ name: 'Little Study.pdf', mimeType: 'application/pdf', buffer: tinyPdf() });
  await expect(piece.locator('.badge', { hasText: 'Sheet' })).toBeVisible();

  // The corrected file, exported again under a name in other case.
  await piece.getByRole('button', { name: 'Update the notes of Little Study' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Update “Little Study”' })).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose a newer file…' }).click();
  await (await chooser).setFiles(midi('little study.MID', TWO_BARS));
  await expect(dialog.getByRole('heading', { name: 'Check the import' })).toBeVisible();
  await expect(
    dialog.getByText(
      'This updates “Little Study” in your library. Its progress, tags and sheet music stay.',
    ),
  ).toBeVisible();
  await expect(dialog.getByLabel('Title')).toHaveValue('Little Study');
  await expect(dialog.getByText('Sheet music: Little Study.pdf')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Leave out the sheet music' })).toHaveCount(0);
  await expect(dialog.getByText('8 notes in 2 bars')).toBeVisible();
  // The tags stay as they are, so they are not asked for.
  await expect(dialog.getByLabel('Tags')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Update the piece' }).click();

  await expect(page).toHaveURL(new RegExp(`#/practice/library/${id}$`));
  await expect(page.locator('.stats')).toContainText('Step 1/8');
  const after = await stored(page, id);
  expect(after).toEqual({
    ...before,
    fileName: 'little study.MID',
    pitches: TWO_BARS,
    sheet: 'Little Study.pdf',
  });

  await page.goto('./#/library');
  await expect(page.locator('.library-item')).toHaveCount(1);
  piece = card(page, 'Little Study');
  await expect(piece).toContainText('exam');
  await expect(piece).toContainText('Little Study.pdf');
  await expect(piece.locator('.badge', { hasText: 'Sheet' })).toBeVisible();
});

test('the kept file read again gives today’s notes, from the saved title and settings', async ({
  page,
}) => {
  await pickFiles(page, [midi('Read Again.mid', TWO_BARS)]);
  await page.getByLabel('Title').fill('My Read Again');
  await page.getByLabel('Transpose').selectOption('2');
  const id = await saveAndOpen(page);
  const shifted = TWO_BARS.map((p) => p + 2);
  expect((await stored(page, id))?.pitches).toEqual(shifted);

  // As if an older importer had read less from the same file.
  await damageSong(page, id);
  expect((await stored(page, id))?.pitches).toEqual([62]);

  await page.goto('./#/library');
  await card(page, 'My Read Again')
    .getByRole('button', { name: 'Update the notes of My Read Again' })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Read the kept file again' }).click();
  await expect(dialog.getByRole('heading', { name: 'Check the import' })).toBeVisible();
  await expect(dialog.getByLabel('Title')).toHaveValue('My Read Again');
  await expect(dialog.getByLabel('Transpose')).toHaveValue('2');
  await expect(dialog.getByText('8 notes in 2 bars')).toBeVisible();
  await expect(
    dialog.getByText('This updates “My Read Again” in your library. Its progress and tags stay.'),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Update the piece' }).click();

  await expect(page).toHaveURL(new RegExp(`#/practice/library/${id}$`));
  await expect(page.locator('.stats')).toContainText('Step 1/8');
  expect(await stored(page, id)).toMatchObject({
    title: 'My Read Again',
    fileName: 'Read Again.mid',
    pitches: shifted,
    transpose: 2,
  });

  // Cancelling changes nothing.
  await page.goto('./#/library');
  await card(page, 'My Read Again')
    .getByRole('button', { name: 'Update the notes of My Read Again' })
    .click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/library$/);
});

test('a file of the same name offers to update its piece, or to add a new one', async ({
  page,
}) => {
  await pickFiles(page, [midi('Same Name.mid', ONE_BAR)]);
  await page.getByLabel('Tags').fill('mine');
  const id = await saveAndOpen(page);

  await pickFiles(page, [midi('SAME NAME.mid', TWO_BARS)]);
  await expect(
    page.getByText('“Same Name” in your library was imported from a file of this name.'),
  ).toBeVisible();
  const update = page.getByRole('radio', { name: 'Update that piece' });
  const addNew = page.getByRole('radio', { name: 'Add as a new piece' });
  // Adding a new piece is chosen first (another file may share the name) and starts from the
  // file, as any import does.
  await expect(addNew).toBeChecked();
  await expect(page.getByLabel('Title')).toHaveValue('SAME NAME');
  await expect(page.getByLabel('Tags')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save to my library' })).toBeVisible();
  // Updating is the learner's choice, and its review starts from the piece.
  await update.check();
  await expect(page.getByLabel('Title')).toHaveValue('Same Name');
  await expect(page.getByLabel('Tags')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Update the piece' })).toBeVisible();
  await addNew.check();
  await expect(page.getByLabel('Title')).toHaveValue('SAME NAME');
  await update.check();
  expect(await saveAndOpen(page, 'Update the piece')).toBe(id);
  expect(await stored(page, id)).toMatchObject({ pitches: TWO_BARS, tags: ['mine'] });

  await pickFiles(page, [midi('Same Name.mid', ONE_BAR)]);
  await page.getByRole('radio', { name: 'Add as a new piece' }).check();
  const second = await saveAndOpen(page);
  expect(second).not.toBe(id);
  await page.goto('./#/library');
  await expect(page.locator('.library-item')).toHaveCount(2);

  // Two pieces have that name now: the app does not guess which one is meant.
  await pickFiles(page, [midi('same name.mid', ONE_BAR)]);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save to my library' })).toBeVisible();
});

test('the bars kept before are dropped, with a note, when the bar count changed', async ({
  page,
}) => {
  await pickFiles(page, [midi('Trimmed.mid', TWO_BARS)]);
  await page.getByLabel('To bar').fill('1');
  await expect(page.getByText('4 notes in 1 bars')).toBeVisible();
  const id = await saveAndOpen(page);

  // The same bars: they are kept.
  await page.goto('./#/library');
  const piece = card(page, 'Trimmed');
  await piece.getByRole('button', { name: 'Update the notes of Trimmed' }).click();
  const dialog = page.getByRole('dialog');
  let chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose a newer file…' }).click();
  await (await chooser).setFiles(midi('Trimmed.mid', [...TWO_BARS].reverse()));
  await expect(dialog.getByText('4 notes in 1 bars')).toBeVisible();
  await expect(dialog.getByText(/may not be the same bars/)).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await piece.getByRole('button', { name: 'Update the notes of Trimmed' }).click();
  chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose a newer file…' }).click();
  await (await chooser).setFiles(midi('Trimmed.mid', THREE_BARS));
  await expect(
    dialog.getByText(
      'The bars you chose to keep before (bars 1 to 1) may not be the same bars in this file, so every bar is kept. You can choose them again below.',
    ),
  ).toBeVisible();
  await expect(dialog.getByText('12 notes in 3 bars')).toBeVisible();
  await dialog.getByRole('button', { name: 'Update the piece' }).click();
  await expect(page).toHaveURL(new RegExp(`#/practice/library/${id}$`));
  expect((await stored(page, id))?.pitches).toHaveLength(12);
});

/** The new controls by language: German and French run longer than English (P2-14). */
const NAMES = {
  en: {
    update: 'Update the notes of Tap Study',
    again: 'Read the kept file again',
    newer: 'Choose a newer file…',
    choice: 'Update that piece',
  },
  de: {
    update: 'Noten von Tap Study aktualisieren',
    again: 'Gespeicherte Datei neu einlesen',
    newer: 'Neuere Datei wählen …',
    choice: 'Dieses Stück aktualisieren',
  },
  fr: {
    update: 'Mettre à jour les notes de Tap Study',
    again: 'Relire le fichier gardé',
    newer: 'Choisir un fichier plus récent…',
    choice: 'Mettre à jour ce morceau',
  },
} as const;

/** Visible controls in `scope` smaller than 44 px either way, with their size (as e2e/touch.spec.ts). */
function smallControls(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const out: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>('button, a[href], select, input')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || el.hidden) continue;
      // A radio button is tapped anywhere on its label.
      const label = el.closest('label');
      if (el.tagName === 'INPUT' && label && label.getBoundingClientRect().height >= 43.5) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        const name = (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim();
        out.push(`${name} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
    return out;
  });
}

/** How far `scope` reaches past the window's right edge, or overflows itself sideways. */
function sideways(scope: Locator): Promise<number> {
  return scope.evaluate((el) => {
    const right = el.getBoundingClientRect().right - document.documentElement.clientWidth;
    return Math.max(right, el.scrollWidth - el.clientWidth);
  });
}

test.describe('at ⅓ iPad width with a finger', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 768 } });

  for (const language of ['en', 'de', 'fr'] as const) {
    test(`the update controls fit and are a finger’s size (${language})`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName === 'firefox', 'Firefox has no mobile emulation in Playwright');
      await pickFiles(page, [midi('Tap Study.mid', ONE_BAR)]);
      await saveAndOpen(page);
      // The language is read from the settings copy when it was never changed in Settings.
      await page.evaluate((lang) => {
        localStorage.setItem('opentiles:setting:app', JSON.stringify({ language: lang }));
      }, language);
      await page.goto('./#/library');
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      const names = NAMES[language];

      const piece = page.locator('.library-item');
      await expect(piece.getByRole('button', { name: names.update })).toBeVisible();
      expect(await smallControls(piece)).toEqual([]);
      expect(await sideways(page.locator('main'))).toBeLessThanOrEqual(0);

      await piece.getByRole('button', { name: names.update }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('button', { name: names.newer })).toBeVisible();
      expect(await smallControls(dialog)).toEqual([]);
      expect(await sideways(dialog)).toBeLessThanOrEqual(0);

      await dialog.getByRole('button', { name: names.again }).click();
      await expect(dialog.getByRole('heading', { level: 2 })).toHaveCount(1);
      await expect(dialog.locator('.notice')).toBeVisible();
      expect(await smallControls(dialog)).toEqual([]);
      expect(await sideways(dialog)).toBeLessThanOrEqual(0);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();

      // The choice when a file of the same name is imported (the rights are confirmed already).
      const chooser = page.waitForEvent('filechooser');
      await page.locator('.import-box button.primary').click();
      await (await chooser).setFiles(midi('Tap Study.mid', TWO_BARS));
      const review = page.locator('.panel', { has: page.getByRole('radiogroup') });
      // Adding a new piece is chosen first; the update is the learner's choice.
      const choice = review.getByRole('radio', { name: names.choice });
      await expect(choice).not.toBeChecked();
      expect(await smallControls(review)).toEqual([]);
      await choice.check();
      await expect(choice).toBeChecked();
      expect(await smallControls(review)).toEqual([]);
      expect(await sideways(page.locator('main'))).toBeLessThanOrEqual(0);
    });
  }
});
