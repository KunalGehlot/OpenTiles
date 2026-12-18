// Sight-reading drills (P5-05): generated on the device, read from the score, nothing given away.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { generateDrill, parseDrillId } from '@opentiles/practice';
import {
  isWhiteKey,
  keyboardDrawn,
  litKeyPixels,
  maxLitKeyPixels,
  practiceReady,
} from './practice-helpers';

/** Wait mode moves on only for the right key: try C4–G4 and its black keys until it moves. */
async function playStep(page: Page): Promise<void> {
  const stats = page.locator('.stats');
  const before = Number(/Step (\d+)\//.exec((await stats.textContent()) ?? '')?.[1]);
  for (const key of ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG']) {
    await page.keyboard.press(key);
    const now = Number(/Step (\d+)\//.exec((await stats.textContent()) ?? '')?.[1]);
    if (now !== before || (await page.locator('.summary').count()) > 0) return;
  }
  throw new Error('No key in C4–G4 moved the drill on');
}

test('a drill is chosen, read from the score with nothing given away, and timed', async ({
  page,
}) => {
  await page.goto('./#/drills/sight-reading');
  await expect(page.getByRole('heading', { level: 1, name: 'Sight-reading' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Key', exact: true }).selectOption({ label: 'G major' });
  await page.getByRole('link', { name: 'Start a drill' }).click();
  await expect(page).toHaveURL(/#\/practice\/drill\/treble\.1\.1\.notes\.8\.\d+$/);
  // The chosen drill's seed is random, and one in five in G major opens on F♯, a black key the
  // lit-key probe cannot see. The same drill with a seed that opens on a white key is read here.
  const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((s) =>
    isWhiteKey(generateDrill(parseDrillId(`treble.1.1.notes.8.${s}`)).notes[0]?.pitch ?? 61),
  );
  await page.goto(`./#/practice/drill/treble.1.1.notes.8.${seed}`);
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  // The score shows the note to read; no view switch, no overview, no lit key.
  await expect(page.locator('g.note.ot-expected')).not.toHaveCount(0);
  await expect(page.getByRole('group', { name: 'View' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Overview of the piece' })).toHaveCount(0);
  await expect(page.locator('.stats')).toContainText('Step 1/32');
  // Read from a drawn keyboard, over several frames: a blank canvas has no lit key either.
  await keyboardDrawn(page);
  expect(await maxLitKeyPixels(page)).toBe(0);
  await practiceReady(page);
  await playStep(page);
  await expect(page.locator('.stats')).toContainText('Step 2/32');
});

test('a short drill ends with the reading speed and starts the next one', async ({ page }) => {
  // One bar: four notes, around middle C in C major, so the keys A–G cover every note.
  await page.goto('./#/practice/drill/treble.0.1.notes.1.123');
  await expect(page.locator('.stats')).toContainText('Step 1/4');
  await practiceReady(page);
  for (let i = 0; i < 4; i++) await playStep(page);
  await expect(page.getByTestId('drill-speed')).toContainText(/\d+ notes a minute/);
  await page.getByRole('link', { name: 'Next drill' }).click();
  await expect(page).toHaveURL(/#\/practice\/drill\/treble\.0\.1\.notes\.8\.\d+$/);
  await expect(page).not.toHaveURL(/\.123$/);
  await expect(page.locator('.stats')).toContainText('Step 1/32');
});

test('an endless drill starts the next one by itself after showing the result', async ({
  page,
}) => {
  await page.goto('./#/drills/sight-reading');
  await page.getByRole('checkbox', { name: 'Endless' }).check();
  // The choice is kept; a one-bar drill (four notes around middle C in C major) is opened directly.
  await page.goto('./#/drills/sight-reading');
  await expect(page.getByRole('checkbox', { name: 'Endless' })).toBeChecked();
  await page.goto('./#/practice/drill/treble.0.1.notes.1.123');
  await expect(page.locator('.stats')).toContainText('Step 1/4');
  await practiceReady(page);
  for (let i = 0; i < 4; i++) await playStep(page);
  await expect(page.getByTestId('drill-speed')).toContainText(/\d+ notes a minute/);
  await expect(page.getByText('The next drill starts in a moment.')).toBeVisible();
  // No click: a new drill with the chosen settings follows.
  await expect(page).not.toHaveURL(/\.123$/, { timeout: 10_000 });
  await expect(page).toHaveURL(/#\/practice\/drill\/treble\.\d+\.\d+\.notes\.\d+\.\d+$/);
  await expect(page.locator('.summary')).toHaveCount(0);
  await expect(page.locator('.stats')).toContainText('Step 1/');
});

test('showing the key to press lights it up', async ({ page }) => {
  await page.goto('./#/drills/sight-reading');
  await page.getByRole('checkbox', { name: /Show the key to press/ }).check();
  await page.getByRole('link', { name: 'Start a drill' }).click();
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => litKeyPixels(page)).toBeGreaterThan(0);
});

test('a grand-staff drill draws both staves and links their notes', async ({ page }) => {
  await page.goto('./#/practice/drill/both.-1.2.phrases.2.77');
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.stats')).toContainText('Step 1/8');
  // Two staves in every bar, eight notes, and the first one marked as the one to read.
  await expect(
    page.locator('[data-testid="score-strip"] g.measure').first().locator('g.staff'),
  ).toHaveCount(2);
  await expect(page.locator('[data-testid="score-strip"] g.note')).toHaveCount(8);
  await expect(page.locator('g.note.ot-expected')).toHaveCount(1);
});

test('a grand-staff rhythm drill with ties and accidentals draws and links every note (P5-05)', async ({
  page,
}) => {
  // Two bars of phrases on both staves, the top rhythm level (dotted notes, ties) at 80, a few
  // notes outside the key: a seed whose bars hold a tie and an accidental.
  const id = (seed: number) => `both.0.2.phrases.2.${seed}.1.3.80`;
  const seed = Array.from({ length: 300 }, (_, i) => i + 1).find((s) => {
    const xml = generateDrill(parseDrillId(id(s))).musicxml;
    return xml.includes('<tie type="start"/>') && xml.includes('<accidental');
  });
  if (!seed) throw new Error('no such drill');
  const xml = generateDrill(parseDrillId(id(seed))).musicxml;
  // Every drawn note: a struck one or the held-on half of a tie, never a rest.
  const drawn = xml
    .split('<note>')
    .slice(1)
    .filter((n) => n.includes('<pitch>')).length;
  await page.goto(`./#/practice/drill/${id(seed)}`);
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect(
    page.locator('[data-testid="score-strip"] g.measure').first().locator('g.staff'),
  ).toHaveCount(2);
  await expect(page.locator('[data-testid="score-strip"] g.note')).toHaveCount(drawn);
  await expect(page.locator('[data-testid="score-strip"] g.accid').first()).toBeAttached();
  await expect(page.getByText('could not be matched')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Play along' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a rhythm drill is chosen with its tempo and plays along after a count-in (P5-05)', async ({
  page,
}) => {
  await page.goto('./#/drills/sight-reading');
  const tempo = page.getByRole('combobox', { name: 'Tempo', exact: true });
  await expect(tempo).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Rhythm' }).selectOption({ label: 'With quavers' });
  await expect(tempo).toHaveValue('60');
  await tempo.selectOption('100');
  await page.getByRole('combobox', { name: 'Accidentals' }).selectOption({ label: 'A few' });
  await expect(page.getByRole('link', { name: 'Start a drill' })).toHaveAttribute(
    'href',
    /drill\/treble\.0\.1\.notes\.8\.\d+\.1\.2\.100$/,
  );
  // One bar of minims, semibreves and crotchet rests at 100 beats a minute; nothing played.
  await page.goto('./#/practice/drill/treble.0.1.notes.1.5.0.1.100');
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Play along' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await practiceReady(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  // Judged on time, not read at a pace: every note of the bar is missed.
  const notes = generateDrill(parseDrillId('treble.0.1.notes.1.5.0.1.100')).notes.length;
  await expect(page.locator('.summary')).toContainText(
    `0 on time, 0 early, 0 late, ${notes} missed`,
    {
      timeout: 20_000,
    },
  );
  await expect(page.getByTestId('drill-speed')).toHaveCount(0);
  // The next drill keeps the link's rhythm and tempo, whatever was saved before.
  await expect(page.getByRole('link', { name: 'Next drill' })).toHaveAttribute(
    'href',
    /drill\/treble\.0\.1\.notes\.8\.\d+\.0\.1\.100$/,
  );
});

test('a note outside the key is drawn with its accidental and asked for as it sounds (P5-05)', async ({
  page,
}) => {
  // A one-bar drill in C major around middle C whose first note is outside the key, on a black
  // key: C♯, E♭, F♯ or G♯.
  const keyFor: Record<number, string> = { 61: 'KeyW', 63: 'KeyE', 66: 'KeyT', 68: 'KeyY' };
  const seed = Array.from({ length: 200 }, (_, i) => i + 1).find(
    (s) =>
      keyFor[generateDrill(parseDrillId(`treble.0.1.notes.1.${s}.2.0.60`)).notes[0]?.pitch ?? 0],
  );
  if (!seed) throw new Error('no drill opens on a sharp');
  const first = generateDrill(parseDrillId(`treble.0.1.notes.1.${seed}.2.0.60`)).notes[0];
  await page.goto(`./#/practice/drill/treble.0.1.notes.1.${seed}.2.0.60`);
  await expect(page.locator('[data-testid="score-strip"] > svg')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid="score-strip"] g.accid').first()).toBeAttached();
  await expect(page.getByRole('button', { name: 'Wait' })).toHaveAttribute('aria-pressed', 'true');
  await practiceReady(page);
  const stats = page.locator('.stats');
  await expect(stats).toContainText('Step 1/');
  // A white key beside it is not the note; the black key is.
  const white: Record<number, string> = { 61: 'KeyA', 63: 'KeyS', 66: 'KeyF', 68: 'KeyG' };
  await page.keyboard.press(white[first?.pitch ?? 61] ?? 'KeyA');
  await expect(stats).toContainText('Step 1/');
  await page.keyboard.press(keyFor[first?.pitch ?? 61] ?? 'KeyW');
  await expect(stats).toContainText('Step 2/');
});
