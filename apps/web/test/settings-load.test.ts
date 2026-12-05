// Stored settings read back through the real start-up path (P2-15, P4-16): old, damaged and
// missing values, the first visit's language, and storage that fails. Each test loads the stores
// afresh after seeding IndexedDB, as a new page load would.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_SETTINGS } from '../src/settings/model';
import { DEFAULT_PRACTICE_PREFS } from '../src/practice/prefs';

/** A new page load: fresh modules over what IndexedDB holds, with `stored` saved first. */
async function pageLoad(stored: Record<string, unknown> = {}) {
  vi.resetModules();
  const { db, getSetting } = await import('../src/storage/db');
  await db.settings.clear();
  for (const [key, value] of Object.entries(stored)) await db.settings.put({ key, value });
  const store = await import('../src/settings/store');
  const prefs = await import('../src/practice/prefs');
  return { db, getSetting, ...store, ...prefs };
}

/** Like `pageLoad`, with every settings read failing (storage blocked or broken). */
async function pageLoadWithBrokenStorage() {
  vi.resetModules();
  vi.doMock('../src/storage/db', async (original) => ({
    ...(await original<typeof import('../src/storage/db')>()),
    getSetting: () => Promise.reject(new Error('storage blocked')),
  }));
  const store = await import('../src/settings/store');
  const prefs = await import('../src/practice/prefs');
  return { ...store, ...prefs };
}

afterEach(() => {
  vi.doUnmock('../src/storage/db');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('app settings on start-up', () => {
  it('fill in what an older version did not save, keeping what it did', async () => {
    const m = await pageLoad({ app: { largePrint: true } });
    expect(await m.loadAppSettings()).toEqual({ ...DEFAULT_APP_SETTINGS, largePrint: true });
    expect(m.appSettings()).toEqual({ ...DEFAULT_APP_SETTINGS, largePrint: true });
    expect(m.labelScale()).toBe(1.4);
  });

  it('fall back to the defaults for damaged values', async () => {
    for (const damaged of ['garbage', [], 7, { pedal: 7, midi: null, crashReports: 'yes' }]) {
      const m = await pageLoad({ app: damaged });
      expect(await m.loadAppSettings(), JSON.stringify(damaged)).toEqual(DEFAULT_APP_SETTINGS);
    }
  });

  it('keep crash reports off unless they were switched on', async () => {
    expect((await (await pageLoad()).loadAppSettings()).crashReports).toBe(false);
    const on = await pageLoad({ app: { crashReports: true } });
    expect((await on.loadAppSettings()).crashReports).toBe(true);
  });

  it('follow the browser’s language on a first visit, and the saved choice after', async () => {
    vi.stubGlobal('navigator', { language: 'de-DE', languages: ['de-DE', 'en'] });
    expect((await (await pageLoad()).loadAppSettings()).language).toBe('de');
    // Saved: the choice wins over the browser.
    const saved = await pageLoad({ app: { language: 'en' } });
    expect((await saved.loadAppSettings()).language).toBe('en');

    vi.stubGlobal('navigator', { language: 'en-GB', languages: ['en-GB'] });
    expect((await (await pageLoad()).loadAppSettings()).language).toBe('en');
    const de = await pageLoad({ app: { language: 'de' } });
    expect((await de.loadAppSettings()).language).toBe('de');
  });

  it('start with the defaults when storage cannot be read', async () => {
    const m = await pageLoadWithBrokenStorage();
    await expect(m.loadAppSettings()).resolves.toEqual(DEFAULT_APP_SETTINGS);
    // A change still applies on this page.
    await m.updateAppSettings({ largePrint: true });
    expect(m.appSettings().largePrint).toBe(true);
  });

  it('save a change so the next page load reads it', async () => {
    const first = await pageLoad();
    await first.updateAppSettings({ leftHanded: true, crashReports: true });
    expect(await first.getSetting('app', null)).toMatchObject({ leftHanded: true });
    // The next page load, without clearing storage.
    vi.resetModules();
    const store = await import('../src/settings/store');
    expect(await store.loadAppSettings()).toEqual({
      ...DEFAULT_APP_SETTINGS,
      leftHanded: true,
      crashReports: true,
    });
  });
});

describe('practice choices on start-up', () => {
  it('fill in, clamp and default what was saved', async () => {
    const m = await pageLoad({
      practicePrefs: { mode: 'listen', tempo: 0.62, clickVolume: -1, metronome: 'yes' },
    });
    expect(await m.loadPracticePrefs()).toEqual({
      ...DEFAULT_PRACTICE_PREFS,
      mode: 'listen',
      tempo: 0.6,
      clickVolume: 0,
    });
    const nan = await pageLoad({ practicePrefs: { clickVolume: Number.NaN, tempo: Infinity } });
    expect(await nan.loadPracticePrefs()).toEqual(DEFAULT_PRACTICE_PREFS);
    const junk = await pageLoad({ practicePrefs: 'junk' });
    expect(await junk.loadPracticePrefs()).toEqual(DEFAULT_PRACTICE_PREFS);
  });

  it('save a change, and read storage again after the cache is reset', async () => {
    const m = await pageLoad();
    expect(await m.loadPracticePrefs()).toEqual(DEFAULT_PRACTICE_PREFS);
    m.savePracticePrefs({ hands: 'left', clickVolume: 0.8 });
    await vi.waitFor(async () =>
      expect(await m.getSetting(m.PRACTICE_PREFS_KEY, null)).toMatchObject({
        hands: 'left',
        clickVolume: 0.8,
      }),
    );
    // A restored backup changes storage underneath: the cache hides it until it is reset.
    await m.db.settings.put({ key: m.PRACTICE_PREFS_KEY, value: { hands: 'right' } });
    expect((await m.loadPracticePrefs()).hands).toBe('left');
    m.resetPracticePrefsCache();
    expect(await m.loadPracticePrefs()).toEqual({ ...DEFAULT_PRACTICE_PREFS, hands: 'right' });
  });

  it('start with the defaults when storage cannot be read', async () => {
    const m = await pageLoadWithBrokenStorage();
    await expect(m.loadPracticePrefs()).resolves.toEqual(DEFAULT_PRACTICE_PREFS);
  });
});
