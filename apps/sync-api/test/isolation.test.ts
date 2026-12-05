import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { setup, softwareAuthenticator } from './helpers.js';

type Setup = ReturnType<typeof setup>;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const putKey = (t: Setup, headers: Record<string, string>, bundle: unknown, precondition: string) =>
  t.json(
    'PUT',
    '/v1/keys',
    { bundle },
    {
      ...headers,
      ...(precondition === '*' ? { 'if-none-match': '*' } : { 'if-match': precondition }),
    },
  );

async function registerPasskey(t: Setup, headers: Record<string, string>) {
  const authenticator = softwareAuthenticator();
  const optionsRes = await t.request('/v1/passkeys/options', { method: 'POST', headers });
  const { challengeId, options } = (await optionsRes.json()) as {
    challengeId: string;
    options: { challenge: string; user: { id: string } };
  };
  const res = await t.json(
    'POST',
    '/v1/passkeys',
    { challengeId, response: authenticator.register(options) },
    headers,
  );
  expect(res.status).toBe(201);
  return authenticator;
}

describe('users cannot reach each other’s key bundle', () => {
  it('reads, creates and updates only their own', async () => {
    const t = setup();
    const a = await t.signIn('a@example.org');
    const b = await t.signIn('b@example.org');
    expect((await putKey(t, a.headers, { wrapped: 'a-secret' }, '*')).status).toBe(200);

    expect((await t.request('/v1/keys', { headers: b.headers })).status).toBe(404);
    // B can create their own bundle although A already has one.
    expect((await putKey(t, b.headers, { wrapped: 'b-secret' }, '*')).status).toBe(200);
    // B updating at version 1 changes B's bundle only.
    expect((await putKey(t, b.headers, { wrapped: 'b-two' }, '"1"')).status).toBe(200);

    const readA = await t.request('/v1/keys', { headers: a.headers });
    expect(await readA.json()).toEqual({ version: 1, bundle: { wrapped: 'a-secret' } });
    const readB = await t.request('/v1/keys', { headers: b.headers });
    expect(await readB.json()).toEqual({ version: 2, bundle: { wrapped: 'b-two' } });
  });
});

describe('users cannot touch each other’s passkeys', () => {
  it('cannot delete them, and they still sign in', async () => {
    const t = setup();
    const a = await t.signIn('a@example.org');
    const b = await t.signIn('b@example.org');
    const authenticator = await registerPasskey(t, a.headers);

    const res = await t.request(`/v1/passkeys/${authenticator.id}`, {
      method: 'DELETE',
      headers: b.headers,
    });
    expect(res.status).toBe(404);

    const listed = (await (await t.request('/v1/account', { headers: a.headers })).json()) as {
      passkeys: { id: string }[];
    };
    expect(listed.passkeys.map((p) => p.id)).toEqual([authenticator.id]);
    const optionsRes = await t.request('/v1/auth/passkey/options', { method: 'POST' });
    const { challengeId, options } = (await optionsRes.json()) as {
      challengeId: string;
      options: { challenge: string };
    };
    const login = await t.json('POST', '/v1/auth/passkey/verify', {
      challengeId,
      response: authenticator.login(options),
    });
    expect(login.status).toBe(200);
  });
});

describe('blob deletion', () => {
  it('cannot remove another user’s record', async () => {
    const t = setup();
    const a = await t.signIn('a@example.org');
    const b = await t.signIn('b@example.org');
    const id = 'rec_0123456789abcdef';
    await t.request(`/v1/blobs/${id}`, {
      method: 'PUT',
      headers: { ...a.headers, 'content-type': 'application/octet-stream', 'if-none-match': '*' },
      body: randomBytes(10),
    });
    const res = await t.request(`/v1/blobs/${id}`, {
      method: 'DELETE',
      headers: { ...b.headers, 'if-match': '"1"' },
    });
    expect([404, 412]).toContain(res.status);
    const read = await t.request(`/v1/blobs/${id}`, { headers: a.headers });
    expect(read.status).toBe(200);
    expect(read.headers.get('x-blob-version')).toBe('1');
  });
});

describe('rate limits', () => {
  it('limits sign-in emails per client, across addresses, for an hour', async () => {
    const t = setup();
    for (let i = 0; i < 20; i++) {
      const res = await t.json('POST', '/v1/auth/email/start', { email: `u${i}@example.org` });
      expect(res.status).toBe(202);
    }
    expect(
      (await t.json('POST', '/v1/auth/email/start', { email: 'u21@example.org' })).status,
    ).toBe(429);
    t.advance(HOUR + 1);
    expect(
      (await t.json('POST', '/v1/auth/email/start', { email: 'u21@example.org' })).status,
    ).toBe(202);
  });

  it('limits token guesses per client to 30 in 15 minutes', async () => {
    const t = setup();
    const guess = () => t.json('POST', '/v1/auth/email/verify', { token: 'x'.repeat(43) });
    for (let i = 0; i < 30; i++) expect((await guess()).status).toBe(401);
    expect((await guess()).status).toBe(429);
    t.advance(15 * MINUTE + 1);
    expect((await guess()).status).toBe(401);
  });

  it('limits one signed-in user to 1200 requests a minute, without affecting others', async () => {
    const t = setup();
    const a = await t.signIn('a@example.org');
    const b = await t.signIn('b@example.org');
    // Sign-in does not count: the per-user window starts with the first authenticated call.
    let ok = 0;
    for (let i = 0; i < 1200; i++) {
      if ((await t.request('/v1/account', { headers: a.headers })).status === 200) ok += 1;
    }
    expect(ok).toBe(1200);
    expect((await t.request('/v1/account', { headers: a.headers })).status).toBe(429);
    expect((await t.request('/v1/account', { headers: b.headers })).status).toBe(200);
    t.advance(MINUTE + 1);
    expect((await t.request('/v1/account', { headers: a.headers })).status).toBe(200);
  });
});
