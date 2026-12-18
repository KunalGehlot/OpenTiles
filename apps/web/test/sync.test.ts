import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createApp,
  makeConfig,
  memoryBlobStore,
  memoryMailer,
  openDatabase,
} from '@opentiles/sync-api';
import type { SongNote } from '@opentiles/song-model';
import { replaceNotes } from '../src/library/store';
import { SyncController, syncDb } from '../src/sync/local';
import { db } from '../src/storage/db';
import {
  addLibraryItem,
  allLibraryItems,
  deleteLibraryItem,
  setLibrarySheet,
} from '../src/storage/library';
import type { LibraryItem } from '../src/storage/db';

const KDF = { algorithm: 'argon2id', memoryKiB: 256, iterations: 1, parallelism: 1 } as const;
const PASS = 'four random words here';

function server() {
  const config = makeConfig({ appOrigins: ['https://app.opentiles.test'] });
  const mailer = memoryMailer();
  const sync = createApp({
    config,
    db: openDatabase(':memory:'),
    blobs: memoryBlobStore(),
    mailer,
    log: () => undefined,
  });
  // Everything that leaves the device: each request's URL, headers and body.
  const requests: Sent[] = [];
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init);
    requests.push({
      url: req.url,
      headers: [...req.headers].map(([k, v]) => `${k}: ${v}`).join('\n'),
      body: new Uint8Array(await req.clone().arrayBuffer()),
    });
    return sync.app.fetch(req);
  };
  const controller = () =>
    new SyncController({
      baseUrl: 'https://sync.opentiles.test',
      fetch: fetchImpl as typeof fetch,
      kdf: { ...KDF },
      unsafeAllowWeakKdf: true,
    });
  const lastToken = () => /#token=([\w-]+)/.exec(mailer.sent.at(-1)?.text ?? '')?.[1] ?? '';
  return { controller, requests, lastToken };
}

function item(title: string): LibraryItem {
  return {
    title,
    fileName: 'my own pièce.mid',
    format: 'midi',
    bytes: new Uint8Array([77, 84, 104, 100]),
    song: {
      title,
      format: 'midi',
      notes: [],
      measures: [],
      tempos: [{ beat: 0, bpm: 90 }],
      timeSignatures: [],
      keySignatures: [],
      parts: [{ name: 'Piano' }],
      lengthBeats: 0,
      warnings: [],
    },
    settings: { transpose: 0, swapHands: false },
    tags: [],
    addedAt: 42,
  };
}

async function wipeDevice() {
  await Promise.all([
    db.library.clear(),
    db.files.clear(),
    db.progress.clear(),
    db.days.clear(),
    db.settings.clear(),
    syncDb.records.clear(),
    syncDb.links.clear(),
    syncDb.meta.clear(),
  ]);
}

interface Sent {
  url: string;
  headers: string;
  body: Uint8Array;
}

// The plaintext check (hard rule 3). A title can leave the device as more than its own bytes, so
// every form it could take is looked for: UTF-8, UTF-16, latin1, URL- and form-encoded,
// JSON-escaped, and base64 or base64url at each of the three byte offsets.
function plaintextForms(secret: string): { form: string; bytes: Buffer; anyCase?: boolean }[] {
  const utf8 = Buffer.from(secret, 'utf8');
  const escaped = secret.replace(
    /[^\x20-\x7e]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  const forms = [
    { form: 'UTF-8', bytes: utf8 },
    { form: 'UTF-16LE', bytes: Buffer.from(secret, 'utf16le') },
    { form: 'UTF-16BE', bytes: Buffer.from(secret, 'utf16le').swap16() },
    { form: 'URL-encoded', bytes: Buffer.from(encodeURIComponent(secret)), anyCase: true },
    {
      form: 'form-encoded',
      bytes: Buffer.from(encodeURIComponent(secret).replace(/%20/g, '+')),
      anyCase: true,
    },
    { form: 'JSON-escaped', bytes: Buffer.from(escaped), anyCase: true },
  ];
  if ([...secret].every((c) => c.charCodeAt(0) <= 0xff)) {
    forms.push({ form: 'latin1', bytes: Buffer.from(secret, 'latin1') });
  }
  for (let offset = 0; offset < 3; offset += 1) {
    // Only the base64 characters that depend on the secret's bytes alone.
    const all = Buffer.concat([Buffer.alloc(offset), utf8]).toString('base64');
    const core = all.slice(
      Math.ceil((offset * 8) / 6),
      Math.floor(((offset + utf8.length) * 8) / 6),
    );
    forms.push({ form: `base64 at ${offset}`, bytes: Buffer.from(core) });
    forms.push({
      form: `base64url at ${offset}`,
      bytes: Buffer.from(core.replace(/\+/g, '-').replace(/\//g, '_')),
    });
  }
  return forms;
}

/** The forms of `secret` found in `haystack`; empty when there are none. */
function plaintextIn(haystack: Uint8Array | string, secret: string): string[] {
  const hay =
    typeof haystack === 'string'
      ? Buffer.from(haystack, 'utf8')
      : Buffer.from(haystack.buffer, haystack.byteOffset, haystack.byteLength);
  const lower = hay.toString('latin1').toLowerCase();
  return plaintextForms(secret)
    .filter((f) =>
      f.anyCase ? lower.includes(f.bytes.toString('latin1').toLowerCase()) : hay.includes(f.bytes),
    )
    .map((f) => f.form);
}

describe('the plaintext check', () => {
  it('finds a title in every form it looks for, and nothing where it is absent', () => {
    const secret = 'Étude Secrète';
    const hex = (c: string) => c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
    const samples: Record<string, Uint8Array | string> = {
      utf8: `{"title":"${secret}"}`,
      utf16: Buffer.from(`xx${secret}yy`, 'utf16le'),
      utf16be: Buffer.from(`xx${secret}yy`, 'utf16le').swap16(),
      latin1: Buffer.from(`xx${secret}yy`, 'latin1'),
      url: `https://sync.example/v1/blobs/x?t=${encodeURIComponent(secret)}`,
      form: new URLSearchParams({ t: secret }).toString(),
      json: `{"t":"${secret.replace(/[^\x20-\x7e]/g, (c) => `\\u${hex(c)}`)}"}`,
      base64a: Buffer.from(`${secret}!`).toString('base64'),
      base64b: Buffer.from(`a${secret}`).toString('base64'),
      base64c: Buffer.from(`ab${secret}z`).toString('base64url'),
    };
    for (const [name, sample] of Object.entries(samples)) {
      expect(plaintextIn(sample, secret), name).not.toEqual([]);
    }
    expect(plaintextIn(Buffer.from('Etude Secrete, base64 RXR1ZGU='), secret)).toEqual([]);
  });
});

/** Fails with the request and the form when any request carries a secret in any form. */
function expectNoPlaintext(requests: readonly Sent[], secrets: readonly string[]) {
  for (const [i, r] of requests.entries()) {
    for (const secret of secrets) {
      for (const [part, value] of [
        ['url', r.url],
        ['headers', r.headers],
        ['body', r.body],
      ] as const) {
        expect(plaintextIn(value, secret), `request ${i} ${part}: ${secret}`).toEqual([]);
      }
    }
  }
}

/** Requests from `from` on that carried a body: there must be some, or nothing was checked. */
function uploads(requests: readonly Sent[], from: number): Sent[] {
  return requests.slice(from).filter((r) => r.body.length > 0);
}

beforeEach(wipeDevice);

describe('encrypted sync from the web app', () => {
  it('moves the library to a second device without plaintext leaving the first', async () => {
    const s = server();
    const a = s.controller();
    await a.init();
    expect(a.state.phase).toBe('signed-out');
    await a.startEmailSignIn('pianist@example.org');
    await a.finishEmailSignIn({ token: s.lastToken() });
    expect(a.state).toMatchObject({ phase: 'needs-vault', accountHasVault: false });
    const code = await a.createLibraryKey(PASS);
    expect(code).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){8}$/);
    expect(a.state.phase).toBe('ready');

    const id = await addLibraryItem(item('Étude Secrète'));
    await db.progress.put({
      key: `library:${id}`,
      bestAccuracy: 0.8,
      runs: 1,
      lastPlayedAt: 1,
      secondsPractised: 10,
    });
    await db.progress.put({
      key: 'catalogue:ode-to-joy',
      bestAccuracy: 0.6,
      runs: 2,
      lastPlayedAt: 2,
      secondsPractised: 20,
    });
    await db.days.put({ day: '2026-10-05', seconds: 30 });
    await db.settings.put({ key: 'app', value: { largePrint: true } });
    const before = s.requests.length;
    const result = await a.syncNow();
    // The piece, two progress entries, the day and the settings.
    expect(result.pushed).toBe(5);
    expect(uploads(s.requests, before).length).toBeGreaterThanOrEqual(5);
    expectNoPlaintext(s.requests, ['Étude Secrète', 'my own pièce', 'ode-to-joy', PASS]);
    // A second sync with nothing new uploads nothing.
    expect((await a.syncNow()).pushed).toBe(0);

    // Device B: empty, with one item of its own, so local ids differ.
    await wipeDevice();
    const own = await addLibraryItem(item('Device B piece'));
    const b = s.controller();
    await b.init();
    await b.startEmailSignIn('pianist@example.org');
    await b.finishEmailSignIn({ token: s.lastToken() });
    expect(b.state.accountHasVault).toBe(true);
    await expect(b.unlock({ passphrase: 'wrong passphrase!' })).rejects.toThrow();
    expect(await b.unlock({ passphrase: PASS })).toBe(true);
    await b.syncNow();

    const titles = (await allLibraryItems()).map((i) => i.title).sort();
    expect(titles).toEqual(['Device B piece', 'Étude Secrète']);
    const study = (await allLibraryItems()).find((i) => i.title === 'Étude Secrète');
    expect(study?.id).not.toBe(own);
    expect(await db.progress.get(`library:${study?.id}`)).toMatchObject({ bestAccuracy: 0.8 });
    expect(await db.progress.get('catalogue:ode-to-joy')).toMatchObject({ runs: 2 });
    expect(await db.days.get('2026-10-05')).toMatchObject({ seconds: 30 });
    expect((await db.settings.get('app'))?.value).toMatchObject({ largePrint: true });

    // A deletion on B reaches the server and a recovery-code unlock still works.
    await deleteLibraryItem(study?.id ?? -1);
    await b.syncNow();
    await b.signOut();
    expect(b.state.phase).toBe('signed-out');
    expect(await syncDb.records.count()).toBe(0);

    await wipeDevice();
    const c = s.controller();
    await c.init();
    await c.startEmailSignIn('pianist@example.org');
    await c.finishEmailSignIn({ token: s.lastToken() });
    expect(await c.unlock({ recoveryCode: code ?? '' })).toBe(true);
    await c.syncNow();
    expect((await allLibraryItems()).map((i) => i.title)).toEqual(['Device B piece']);

    await c.deleteAccount();
    expect(c.state.phase).toBe('signed-out');
  });

  it('carries a piece’s sheet music to the other devices, and its removal too', async () => {
    const PDF = new TextEncoder().encode('%PDF-1.4\n%%EOF\n');
    const s = server();
    const signIn = async () => {
      const c = s.controller();
      await c.init();
      await c.startEmailSignIn('pianist@example.org');
      await c.finishEmailSignIn({ token: s.lastToken() });
      return c;
    };
    const a = await signIn();
    await a.createLibraryKey(PASS);
    const id = await addLibraryItem(item('Sheet Piece'));
    await a.syncNow();
    // Adding a PDF later is a change to upload, and only the PDF's piece goes up.
    await setLibrarySheet(id, { fileName: 'édition privée.pdf', bytes: PDF, addedAt: 7 });
    const before = s.requests.length;
    expect((await a.syncNow()).pushed).toBe(1);
    expect(uploads(s.requests, before)).not.toEqual([]);
    expectNoPlaintext(s.requests, ['édition privée', 'Sheet Piece', '%PDF-1.4']);

    await wipeDevice();
    const b = await signIn();
    expect(await b.unlock({ passphrase: PASS })).toBe(true);
    await b.syncNow();
    const [onB] = await allLibraryItems();
    expect(onB?.sheet).toEqual({ fileName: 'édition privée.pdf', bytes: PDF, addedAt: 7 });
    expect((await b.syncNow()).pushed).toBe(0);
    await setLibrarySheet(onB?.id ?? -1, undefined);
    expect((await b.syncNow()).pushed).toBe(1);

    await wipeDevice();
    const c = await signIn();
    expect(await c.unlock({ passphrase: PASS })).toBe(true);
    await c.syncNow();
    const [onC] = await allLibraryItems();
    expect(onC?.title).toBe('Sheet Piece');
    expect(onC && 'sheet' in onC).toBe(false);
  });

  it('carries a piece whose file was read again, though its name, size and settings stay', async () => {
    const s = server();
    const signIn = async () => {
      const c = s.controller();
      await c.init();
      await c.startEmailSignIn('pianist@example.org');
      await c.finishEmailSignIn({ token: s.lastToken() });
      return c;
    };
    const a = await signIn();
    await a.createLibraryKey(PASS);
    const piece = item('Read Again');
    const id = await addLibraryItem(piece);
    await db.progress.put({
      key: `library:${id}`,
      bestAccuracy: 0.7,
      runs: 3,
      lastPlayedAt: 1,
      secondsPractised: 40,
    });
    await a.syncNow();
    // Today's importer reads more from the same file (P5-13): only the song differs.
    const note: SongNote = {
      id: 'n0',
      pitch: 60,
      startBeat: 0,
      durationBeats: 1,
      hand: 'right',
      staff: 1,
      voice: 1,
      part: 0,
      measureIndex: 0,
      sourceRefs: [],
    };
    await replaceNotes(id, { ...piece, song: { ...piece.song, notes: [note] } });
    expect((await a.syncNow()).pushed).toBe(1);
    expect((await a.syncNow()).pushed).toBe(0);

    await wipeDevice();
    const b = await signIn();
    expect(await b.unlock({ passphrase: PASS })).toBe(true);
    await b.syncNow();
    const [onB] = await allLibraryItems();
    expect(onB?.song.notes).toHaveLength(1);
    expect(await db.progress.get(`library:${onB?.id}`)).toMatchObject({ runs: 3 });
    // B took the piece as it came, so it has nothing of its own to send back.
    expect((await b.syncNow()).pushed).toBe(0);
  });
});
