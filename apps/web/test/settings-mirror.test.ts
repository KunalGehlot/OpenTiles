// The localStorage copy of each setting (storage/db.ts), which keeps settings when Safari clears or
// blocks IndexedDB. Vitest runs without a browser `window`, so one with a localStorage made of a
// Map stands in for it here.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getSetting, setSetting, settingCopy } from '../src/storage/db';

const PREFIX = 'opentiles:setting:';

function mapStorage(): Storage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

let storage: ReturnType<typeof mapStorage>;

beforeEach(async () => {
  storage = mapStorage();
  vi.stubGlobal('window', { localStorage: storage });
  await db.settings.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Dexie's tables return its own promise type; a plain rejected promise stands in for it.
const rejected = (message: string) => Promise.reject(new Error(message)) as never;
const failingGet = () => vi.spyOn(db.settings, 'get').mockImplementation(() => rejected('evicted'));
const failingPut = () => vi.spyOn(db.settings, 'put').mockImplementation(() => rejected('blocked'));

describe('the localStorage copy of settings', () => {
  it('is written with every setting and read at once', async () => {
    await setSetting('app', { appearance: 'dark' });
    expect(storage.map.get(`${PREFIX}app`)).toBe('{"appearance":"dark"}');
    expect(settingCopy('app')).toEqual({ appearance: 'dark' });
    expect(settingCopy('never-set')).toBeUndefined();
  });

  it('answers when IndexedDB was cleared or cannot be read', async () => {
    await setSetting('rightsConfirmed', true);
    await db.settings.clear();
    expect(await getSetting('rightsConfirmed', false)).toBe(true);
    failingGet();
    expect(await getSetting('rightsConfirmed', false)).toBe(true);
    expect(await getSetting('never-set', 'fallback')).toBe('fallback');
  });

  it('prefers IndexedDB when both have the setting', async () => {
    await setSetting('k', 'both');
    storage.map.set(`${PREFIX}k`, '"older copy"');
    expect(await getSetting('k', '')).toBe('both');
  });

  it('lets a save succeed when only IndexedDB fails, and fail when both do', async () => {
    failingPut();
    await expect(setSetting('k', 1)).resolves.toBeUndefined();
    expect(settingCopy('k')).toBe(1);

    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    await expect(setSetting('other', 2)).rejects.toThrow('blocked');
  });

  it('keeps large values in IndexedDB only', async () => {
    const large = 'x'.repeat(20_000);
    await setSetting('trace', large);
    expect(storage.map.has(`${PREFIX}trace`)).toBe(false);
    expect(await getSetting('trace', '')).toBe(large);
    // Just under the limit: copied.
    const fits = 'x'.repeat(19_998);
    await setSetting('fits', fits);
    expect(settingCopy('fits')).toBe(fits);
  });

  it('ignores a damaged copy', async () => {
    storage.map.set(`${PREFIX}k`, '{not json');
    expect(settingCopy('k')).toBeUndefined();
    expect(await getSetting('k', 'fallback')).toBe('fallback');
  });

  it('is skipped where localStorage cannot be opened', async () => {
    vi.stubGlobal('window', {
      get localStorage(): Storage {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    await setSetting('k', 'idb only');
    expect(settingCopy('k')).toBeUndefined();
    expect(await getSetting('k', '')).toBe('idb only');
    failingPut();
    await expect(setSetting('k', 'nowhere')).rejects.toThrow('blocked');
  });
});
