import { describe, expect, it } from 'vitest';
import { utf8Encode } from '../src/bytes';
import {
  DEFAULT_KDF_PARAMS,
  MIN_KDF_PARAMS,
  argon2idRaw,
  isWeakerThan,
  type Argon2idParams,
} from '../src/kdf';
import { changePassphrase, createVault, unlockVault } from '../src/vault';
import { testVaultOptions } from './helpers';

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const params = (memoryKiB: number, iterations: number, parallelism: number): Argon2idParams => ({
  algorithm: 'argon2id',
  memoryKiB,
  iterations,
  parallelism,
});
const PASS = 'a good long passphrase';

describe('Argon2id parameters reach the hash', () => {
  // Reference values from argon2-cffi (the C reference implementation), argon2id v=19,
  // password "password", salt "somesaltsomesalt", 32-byte output.
  const cases: [Argon2idParams, string][] = [
    [params(1024, 3, 4), 'd488a244d764d18a6db69e08a29c66824d78ddfacf324c13239e35dce7517eea'],
    [params(19 * 1024, 2, 1), '2b5dc4054886ec957ef59c73b661c54dd6fb274590b278f657c6d96aac8fa6d1'],
    [params(256, 1, 2), '37f9b17c4e9fba87e3afee63a979004fbdbb233591498cc28f21e05da49e0484'],
  ];
  for (const [p, expected] of cases) {
    it(`m=${p.memoryKiB} t=${p.iterations} p=${p.parallelism} matches the reference`, async () => {
      const out = await argon2idRaw(utf8Encode('password'), utf8Encode('somesaltsomesalt'), p);
      expect(hex(out)).toBe(expected);
    });
  }
});

describe('the production and floor parameters are pinned', () => {
  it('keeps the default at 64 MiB, 3 passes, 4 lanes', () => {
    expect(DEFAULT_KDF_PARAMS).toEqual(params(64 * 1024, 3, 4));
    expect(Object.isFrozen(DEFAULT_KDF_PARAMS)).toBe(true);
  });

  it('keeps the floor at 19 MiB, 2 passes, 1 lane (the OWASP minimum)', () => {
    expect(MIN_KDF_PARAMS).toEqual(params(19 * 1024, 2, 1));
    expect(Object.isFrozen(MIN_KDF_PARAMS)).toBe(true);
  });
});

describe('isWeakerThan', () => {
  const floor = params(100, 2, 1);
  it('is true when either memory or passes is below the floor', () => {
    expect(isWeakerThan(params(99, 2, 1), floor)).toBe(true);
    expect(isWeakerThan(params(100, 1, 1), floor)).toBe(true);
    expect(isWeakerThan(params(99, 1, 1), floor)).toBe(true);
  });
  it('is false at the floor and above it', () => {
    expect(isWeakerThan(floor, floor)).toBe(false);
    expect(isWeakerThan(params(101, 3, 1), floor)).toBe(false);
    expect(isWeakerThan(params(100, 9, 4), floor)).toBe(false);
    expect(isWeakerThan(params(10_000, 2, 1), floor)).toBe(false);
  });
  it('treats lots of memory with too few passes (and the reverse) as weak', () => {
    expect(isWeakerThan(params(1_000_000, 1, 1), floor)).toBe(true);
    expect(isWeakerThan(params(1, 16, 1), floor)).toBe(true);
  });
});

describe('createVault and changePassphrase enforce strength', () => {
  const weakCases = [
    ['memory below the floor', params(MIN_KDF_PARAMS.memoryKiB - 1, 2, 1)],
    ['too few passes', params(MIN_KDF_PARAMS.memoryKiB, 1, 1)],
  ] as const;

  for (const [name, kdf] of weakCases) {
    it(`createVault refuses ${name}`, async () => {
      await expect(createVault(PASS, { kdf })).rejects.toMatchObject({ code: 'invalid-argument' });
    });
    it(`changePassphrase refuses ${name}`, async () => {
      const { vault } = await createVault(PASS, testVaultOptions);
      await expect(changePassphrase(vault, 'another long one', { kdf })).rejects.toMatchObject({
        code: 'invalid-argument',
      });
    });
  }

  it('changePassphrase accepts exactly the floor', async () => {
    const { vault } = await createVault(PASS, testVaultOptions);
    const changed = await changePassphrase(vault, 'another long one', { kdf: MIN_KDF_PARAMS });
    expect(changed.bundle.passphrase.kdf).toEqual(MIN_KDF_PARAMS);
    expect(
      (await unlockVault(changed.bundle, { passphrase: 'another long one' })).key,
    ).toBeDefined();
  });

  it('changePassphrase refuses a short passphrase and leaves the old one working', async () => {
    const { vault } = await createVault(PASS, testVaultOptions);
    await expect(changePassphrase(vault, 'short', testVaultOptions)).rejects.toMatchObject({
      code: 'weak-passphrase',
    });
    // Eight characters is enough; seven code points is not (an emoji counts as one).
    await expect(changePassphrase(vault, '1234567', testVaultOptions)).rejects.toMatchObject({
      code: 'weak-passphrase',
    });
    await expect(changePassphrase(vault, 'abcdefgh', testVaultOptions)).resolves.toBeDefined();
    expect((await unlockVault(vault.bundle, { passphrase: PASS })).key).toBeDefined();
  });

  it('changePassphrase uses the production parameters unless told otherwise', async () => {
    const { vault } = await createVault(PASS, testVaultOptions);
    const changed = await changePassphrase(vault, 'another long one');
    expect(changed.bundle.passphrase.kdf).toEqual(DEFAULT_KDF_PARAMS);
  });

  it('changePassphrase rejects out-of-range parameters even with unsafeAllowWeakKdf', async () => {
    const { vault } = await createVault(PASS, testVaultOptions);
    await expect(
      changePassphrase(vault, 'another long one', {
        kdf: params(1024, 1000, 1),
        unsafeAllowWeakKdf: true,
      }),
    ).rejects.toMatchObject({ code: 'corrupt' });
  });
});
