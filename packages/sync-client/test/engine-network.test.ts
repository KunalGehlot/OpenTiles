import { describe, expect, it } from 'vitest';
import type { SyncApi } from '../src/api';
import { newRecordId } from '../src/engine';
import { createRemoteVault, unlockRemoteVault } from '../src/vault-setup';
import { device, inProcessServer, weakKdf } from './helpers';

const PASS = 'our shared sync passphrase';

async function twoDevices(pageSize?: number) {
  const server = inProcessServer();
  const apiA = await server.signedIn();
  const created = await createRemoteVault(apiA, PASS, weakKdf);
  const apiB = await server.signedIn();
  const unlocked = await unlockRemoteVault(apiB, { passphrase: PASS });
  const a = device(apiA, created.vault.key, 'device-a', { pageSize });
  return { server, a, apiB, keyB: unlocked!.vault.key };
}

/** The api, with one call of `method` failing like a dropped connection. */
function flaky(api: SyncApi, method: 'getBlob' | 'changes', failOnCall: number): SyncApi {
  let calls = 0;
  const original = api[method].bind(api) as (...args: unknown[]) => Promise<unknown>;
  return {
    ...api,
    [method]: async (...args: unknown[]) => {
      calls += 1;
      if (calls === failOnCall) throw new TypeError('Failed to fetch');
      return original(...args);
    },
  } as SyncApi;
}

describe('a network error during pull', () => {
  it('is not mistaken for a damaged record: the cursor stays and the record is retried', async () => {
    const { a, apiB, keyB } = await twoDevices();
    const ids = [newRecordId(), newRecordId()];
    for (const id of ids) await a.engine.change(id, 'progress', { id });
    await a.engine.sync();

    const b = device(flaky(apiB, 'getBlob', 1), keyB, 'device-b');
    const before = await b.store.getCursor();
    await expect(b.engine.sync()).rejects.toThrow('Failed to fetch');
    expect(await b.store.getCursor()).toEqual(before);

    const result = await b.engine.sync();
    expect(result.failed).toEqual([]);
    expect(result.pulled).toBe(2);
    expect(
      b.store
        .records()
        .map((r) => r.id)
        .sort(),
    ).toEqual([...ids].sort());
  });

  it('on a later page keeps the earlier pages and retries from the failed one', async () => {
    const { a, apiB, keyB } = await twoDevices(2);
    const ids = [newRecordId(), newRecordId(), newRecordId(), newRecordId()];
    for (const id of ids) await a.engine.change(id, 'progress', { id });
    await a.engine.sync();

    const b = device(flaky(apiB, 'getBlob', 3), keyB, 'device-b', { pageSize: 2 });
    await expect(b.engine.sync()).rejects.toThrow('Failed to fetch');
    const cursor = await b.store.getCursor();
    expect(cursor).not.toEqual(await device(apiB, keyB, 'fresh').store.getCursor());
    expect(b.store.records()).toHaveLength(2);

    const result = await b.engine.sync();
    expect(result.failed).toEqual([]);
    expect(b.store.records()).toHaveLength(4);
  });

  it('when the change feed itself fails leaves the cursor alone', async () => {
    const { a, apiB, keyB } = await twoDevices();
    await a.engine.change(newRecordId(), 'progress', { n: 1 });
    await a.engine.sync();
    const b = device(flaky(apiB, 'changes', 1), keyB, 'device-b');
    const before = await b.store.getCursor();
    await expect(b.engine.sync()).rejects.toThrow('Failed to fetch');
    expect(await b.store.getCursor()).toEqual(before);
    expect((await b.engine.sync()).pulled).toBe(1);
  });
});
