// The asset-only rule end to end: CC-BY is fine for vendored media and never for code, both in the
// policy and in the real CLI run against a throwaway checkout.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { evaluateFindings } from './policy.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const toolsDir = join(here, '..');

const finding = (ecosystem, licence, name = 'thing') => ({
  ecosystem,
  name,
  version: '1.0.0',
  licence,
});
const statusOf = (f, exceptions = []) => evaluateFindings([f], exceptions).results[0].status;

describe('the asset-only rule in the policy', () => {
  for (const licence of ['CC-BY-3.0', 'CC-BY-4.0']) {
    it(`${licence} passes for an asset and fails for npm and cargo`, () => {
      assert.equal(statusOf(finding('asset', licence)), 'allowed');
      assert.equal(statusOf(finding('npm', licence)), 'rejected');
      assert.equal(statusOf(finding('cargo', licence)), 'rejected');
    });
  }

  it('does not let CC-BY ride along in a code expression', () => {
    assert.equal(statusOf(finding('npm', 'MIT AND CC-BY-4.0')), 'rejected');
    // An OR with an allowed licence is fine: the code can be used under the other one.
    assert.equal(statusOf(finding('npm', 'CC-BY-4.0 OR MIT')), 'allowed');
    assert.equal(statusOf(finding('asset', 'MIT AND CC-BY-4.0')), 'allowed');
  });

  it('keeps non-commercial and share-alike Creative Commons out of assets too', () => {
    for (const licence of ['CC-BY-NC-4.0', 'CC-BY-ND-4.0', 'CC-BY-SA-4.0', 'CC-BY-2.0']) {
      assert.equal(statusOf(finding('asset', licence)), 'rejected', licence);
    }
  });

  it('keeps an exception for an asset from excusing a code dependency of the same name', () => {
    const exceptions = [
      { ecosystem: 'asset', name: 'thing', licence: 'CC-BY-NC-4.0', reason: 'reviewed' },
    ];
    assert.equal(statusOf(finding('asset', 'CC-BY-NC-4.0'), exceptions), 'excepted');
    assert.equal(statusOf(finding('npm', 'CC-BY-NC-4.0'), exceptions), 'rejected');
  });
});

describe('the scanner CLI on a throwaway checkout', () => {
  const sandboxes = [];
  after(() => {
    for (const dir of sandboxes) rmSync(dir, { recursive: true, force: true });
  });

  const CC_BY_TEXT = 'Creative Commons\nAttribution 4.0 International\n';

  /** Copies the real tools/ into a temp root, so the CLI scans only what the test lays out. */
  function sandbox({ files, assets }) {
    const dir = mkdtempSync(join(tmpdir(), 'licence-e2e-'));
    sandboxes.push(dir);
    cpSync(toolsDir, join(dir, 'tools'), { recursive: true });
    writeFileSync(
      join(dir, 'tools/licences/assets.json'),
      JSON.stringify({ roots: ['pub'], assets }),
    );
    writeFileSync(join(dir, 'tools/licences/exceptions.json'), '{"exceptions": []}');
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    return dir;
  }

  function scan(dir) {
    const r = spawnSync(
      process.execPath,
      [join(dir, 'tools/check-licences.mjs'), '--skip-npm', '--skip-cargo'],
      { encoding: 'utf8' },
    );
    return { code: r.status, out: r.stdout + r.stderr };
  }

  const entry = (extra = {}) => ({
    path: 'pub/samples',
    licence: 'CC-BY-4.0',
    licenceFile: 'pub/samples/LICENSE.txt',
    source: 'self-made test data',
    ...extra,
  });
  const files = { 'pub/samples/LICENSE.txt': CC_BY_TEXT, 'pub/samples/a.bin': 'x' };

  it('accepts CC-BY media with a matching licence text', () => {
    const r = scan(sandbox({ files, assets: [entry()] }));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /asset\s+1\s+CC-BY-4\.0/);
  });

  it('fails when a vendored file is covered by no entry', () => {
    const r = scan(sandbox({ files: { ...files, 'pub/stray.png': 'x' }, assets: [entry()] }));
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /pub\/stray\.png: no entry/);
  });

  it('fails when the media is under a non-commercial licence', () => {
    const r = scan(
      sandbox({
        files: { ...files, 'pub/samples/LICENSE.txt': 'Attribution-NonCommercial 4.0' },
        assets: [entry({ licence: 'CC-BY-NC-4.0' })],
      }),
    );
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /rejected|not on the allowlist/);
  });

  it('fails when the licence text does not match the declared licence', () => {
    const r = scan(
      sandbox({
        files: {
          ...files,
          'pub/samples/LICENSE.txt': 'Permission is hereby granted, free of charge',
        },
        assets: [entry()],
      }),
    );
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /does not look like CC-BY-4\.0/);
  });

  it('fails when the licence file or the source is missing, or an entry is stale', () => {
    const noFile = scan(sandbox({ files: { 'pub/samples/a.bin': 'x' }, assets: [entry()] }));
    assert.equal(noFile.code, 1, noFile.out);
    assert.match(noFile.out, /licence file .* missing/);

    const noSource = scan(sandbox({ files, assets: [entry({ source: '' })] }));
    assert.equal(noSource.code, 1, noSource.out);
    assert.match(noSource.out, /say where the asset comes from/);

    const stale = scan(
      sandbox({
        files,
        assets: [entry(), entry({ path: 'pub/gone', licenceFile: 'pub/samples/LICENSE.txt' })],
      }),
    );
    assert.equal(stale.code, 1, stale.out);
    assert.match(stale.out, /pub\/gone: declared in assets\.json but no such file/);
  });
});
