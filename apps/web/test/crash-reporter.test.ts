// Crash reports go out only after the learner switched them on (P3-08, hard rule 5), scrubbed of
// every title and file name in the library. Only the network is stubbed: the setting, the library
// and the scrubbing are the app's own code.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryItem } from '../src/storage/db';

const ORIGIN = 'https://app.opentiles.test';
const SYNC = 'https://sync.opentiles.test';

interface Sent {
  url: string;
  body: string;
}

let sent: Sent[] = [];

/** A fresh module graph, so the reporter's per-page count and the settings start anew. */
async function load() {
  vi.resetModules();
  const reporter = await import('../src/crash/reporter');
  const store = await import('../src/settings/store');
  const { db } = await import('../src/storage/db');
  const library = await import('../src/storage/library');
  return { ...reporter, ...store, db, ...library };
}

function piece(title: string, fileName: string): LibraryItem {
  return {
    title,
    fileName,
    format: 'midi',
    bytes: new Uint8Array([1]),
    song: {
      title,
      format: 'midi',
      notes: [],
      measures: [],
      tempos: [{ beat: 0, bpm: 120 }],
      timeSignatures: [],
      keySignatures: [],
      parts: [],
      lengthBeats: 0,
      warnings: [],
    },
    settings: { transpose: 0, swapHands: false },
    tags: [],
    addedAt: 1,
  };
}

beforeEach(async () => {
  sent = [];
  vi.stubEnv('VITE_SYNC_URL', SYNC);
  vi.stubGlobal('window', { location: { origin: ORIGIN } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const req = new Request(input, init);
      sent.push({ url: req.url, body: await req.text() });
      return new Response(null, { status: 204 });
    }),
  );
  const { db } = await load();
  await Promise.all([db.library.clear(), db.files.clear(), db.settings.clear()]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('crash reporting', () => {
  it('sends nothing while the setting is off, and one scrubbed report once it is on', async () => {
    const m = await load();
    await m.addLibraryItem(piece('Étude Secrète', 'my private étude.mid'));
    await m.loadAppSettings();
    expect(m.appSettings().crashReports).toBe(false);
    const error = () => new Error('Cannot draw Étude Secrète from my private étude.mid');

    // Off, as it is by default.
    expect(await m.reportError(error(), 'error')).toBe(false);
    expect(sent).toEqual([]);

    // On: the same kind of error is sent once, to the sync server's crash endpoint.
    await m.updateAppSettings({ crashReports: true });
    expect(await m.reportError(error(), 'error')).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(`${SYNC}/v1/crash`);
    const report = JSON.parse(sent[0]?.body ?? '{}') as Record<string, unknown>;
    expect(report).toMatchObject({ app: 'web', context: { kind: 'error' } });
    expect(report.message).toBe('Error: Cannot draw [title] from [title]');
    expect(sent[0]?.body).not.toMatch(/secr|étude|\\u00e9tude/i);

    // Off again: nothing more, even for a new error.
    await m.updateAppSettings({ crashReports: false });
    expect(await m.reportError(new Error('another one'), 'rejection')).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it('reads the setting as saved, not only as changed on this page', async () => {
    const { db } = await load();
    await db.settings.put({ key: 'app', value: { crashReports: true } });
    const m = await load();
    await m.loadAppSettings();
    expect(await m.reportError(new Error('saved choice'), 'error')).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it('sends nothing without a sync server, even when switched on', async () => {
    vi.stubEnv('VITE_SYNC_URL', '');
    const m = await load();
    await m.updateAppSettings({ crashReports: true });
    expect(m.appSettings().crashReports).toBe(true);
    expect(await m.reportError(new Error('x'), 'error')).toBe(false);
    expect(sent).toEqual([]);
  });

  it('sends the same error once and at most five reports a page load', async () => {
    const m = await load();
    await m.updateAppSettings({ crashReports: true });
    const same = new Error('same');
    expect(await m.reportError(same, 'error')).toBe(true);
    expect(await m.reportError(same, 'error')).toBe(false);
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 8; i += 1) await m.reportError(new Error(`error ${i}`), 'error');
    expect(sent).toHaveLength(5);
  });
});
