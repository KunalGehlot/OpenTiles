// node --test scripts/altstore-source.test.mjs
// Builds a tiny fake IPA (a zip holding Payload/App.app/Info.plist) and checks the AltStore source
// that altstore-source.mjs writes for it. macOS only: the script itself needs unzip and plutil.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = join(dirname(fileURLToPath(import.meta.url)), 'altstore-source.mjs');
const mac = process.platform === 'darwin';

const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>org.opentiles.app</string>
  <key>CFBundleShortVersionString</key><string>1.2.3</string>
  <key>CFBundleVersion</key><string>456</string>
  <key>MinimumOSVersion</key><string>17.0</string>
  <key>NSMicrophoneUsageDescription</key><string>Hear your piano.</string>
  <key>NSBluetoothAlwaysUsageDescription</key><string>Find your keyboard.</string>
  <key>UIDeviceFamily</key><array><integer>2</integer></array>
</dict></plist>
`;

function fakeIpa() {
  const dir = mkdtempSync(join(tmpdir(), 'altstore-'));
  mkdirSync(join(dir, 'Payload/App.app'), { recursive: true });
  writeFileSync(join(dir, 'Payload/App.app/Info.plist'), plist);
  const ipa = join(dir, 'OpenTiles.ipa');
  execFileSync('zip', ['-qr', ipa, 'Payload'], { cwd: dir });
  return { dir, ipa };
}

test(
  'writes version, build, size, URL and privacy strings read from the IPA',
  { skip: !mac },
  () => {
    const { dir, ipa } = fakeIpa();
    try {
      const url = 'https://example.invalid/releases/download/v1.2.3/OpenTiles.ipa';
      const out = execFileSync('node', [script, ipa, url]).toString();
      const source = JSON.parse(out);
      const [app] = source.apps;
      const [version] = app.versions;
      assert.equal(app.bundleIdentifier, 'org.opentiles.app');
      assert.equal(version.version, '1.2.3');
      assert.equal(version.buildVersion, '456');
      assert.equal(version.minOSVersion, '17.0');
      assert.equal(version.downloadURL, url);
      assert.equal(version.size, statSync(ipa).size);
      assert.match(version.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.deepEqual(app.appPermissions.privacy, {
        NSMicrophoneUsageDescription: 'Hear your piano.',
        NSBluetoothAlwaysUsageDescription: 'Find your keyboard.',
      });
      assert.ok(out.endsWith('\n'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test('exits with usage when the download URL is missing', () => {
  assert.throws(
    () => execFileSync('node', [script, 'x.ipa'], { stdio: 'pipe' }),
    (error) => {
      assert.equal(error.status, 2);
      return true;
    },
  );
});
