// Restoring a backup onto a device that is already in use (P2-13, spec §10 "Backup file"): nothing
// local is overwritten with less, and a backup can never bring in another device's sync identity.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, exportBackup, type BackupData } from '@opentiles/vault';
import { restoreBackupFile } from '../src/backup/backup';
import { db } from '../src/storage/db';

const KDF = { algorithm: 'argon2id', memoryKiB: 256, iterations: 1, parallelism: 1 } as const;
const PASS = 'correct horse battery staple';

/** A backup file as an older version or a hand-edited one could hold it, made with the vault. */
async function backupFile(data: BackupData): Promise<Uint8Array> {
  const { vault } = await createVault(PASS, {
    recoveryCode: false,
    kdf: { ...KDF },
    unsafeAllowWeakKdf: true,
  });
  return exportBackup(vault, data);
}

beforeEach(async () => {
  await Promise.all([
    db.library.clear(),
    db.files.clear(),
    db.progress.clear(),
    db.days.clear(),
    db.settings.clear(),
  ]);
});

describe('restoring onto a device already in use', () => {
  it('keeps the device’s own settings, practice days and better progress', async () => {
    await db.settings.bulkPut([
      { key: 'app', value: { largePrint: false } },
      { key: 'sync.token', value: 'this device’s token' },
    ]);
    await db.days.bulkPut([
      { day: '2026-10-01', seconds: 300 },
      { day: '2026-10-02', seconds: 60 },
    ]);
    await db.progress.put({
      key: 'catalogue:x',
      bestAccuracy: 0.4,
      runs: 9,
      lastPlayedAt: 50,
      secondsPractised: 900,
    });

    const file = await backupFile({
      library: [],
      progress: {
        progress: [
          {
            key: 'catalogue:x',
            bestAccuracy: 0.9,
            runs: 1,
            lastPlayedAt: 10,
            secondsPractised: 30,
          },
        ],
        days: [
          // Less than this device has: kept as it is.
          { day: '2026-10-01', seconds: 120 },
          // More: raised.
          { day: '2026-10-02', seconds: 200 },
          // New here: added.
          { day: '2026-10-03', seconds: 45 },
        ],
      },
      settings: [
        { key: 'app', value: { largePrint: true } },
        { key: 'rightsConfirmed', value: true },
        // Device-only keys, which this device does not have: never taken from a backup.
        { key: 'sync.session', value: 'another device’s session' },
        { key: 'sync.token', value: 'another device’s token' },
        { key: 'device.id', value: 'another device' },
      ],
    });
    const summary = await restoreBackupFile(file, { passphrase: PASS });

    // Settings: the device's own choice stays; a key it never set is filled.
    expect((await db.settings.get('app'))?.value).toEqual({ largePrint: false });
    expect((await db.settings.get('rightsConfirmed'))?.value).toBe(true);
    // Another device's sync identity never lands here.
    expect(await db.settings.get('sync.session')).toBeUndefined();
    expect(await db.settings.get('device.id')).toBeUndefined();
    expect((await db.settings.get('sync.token'))?.value).toBe('this device’s token');
    // A practice day never goes down.
    expect(await db.days.toArray()).toEqual([
      { day: '2026-10-01', seconds: 300 },
      { day: '2026-10-02', seconds: 200 },
      { day: '2026-10-03', seconds: 45 },
    ]);
    // Progress keeps the better of each field.
    expect(await db.progress.get('catalogue:x')).toEqual({
      key: 'catalogue:x',
      bestAccuracy: 0.9,
      runs: 9,
      lastPlayedAt: 50,
      secondsPractised: 900,
    });
    // Only what was taken from the backup is counted.
    expect(summary).toEqual({
      added: 0,
      skipped: 0,
      sheets: 0,
      progress: 1,
      days: 2,
      settings: 1,
    });
  });
});
