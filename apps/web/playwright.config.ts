import { defineConfig, devices } from '@playwright/test';

// End-to-end tests on all three engines (PLAN.md P1-26). WebKit catches most Safari problems
// early; real iPads are still checked before each release.
// PW_CHROMIUM_PATH lets sandboxes with a preinstalled Chromium skip the browser download.
const chromiumPath = process.env.PW_CHROMIUM_PATH;
// E2E_PORT lets several checkouts run the suite side by side.
const port = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  // A stray test.only would otherwise turn CI's run into a run of one test.
  forbidOnly: !!process.env.CI,
  // On CI the JSON report lists the tests that passed only on their retry (e2e/report-flaky.mjs),
  // which the github reporter leaves green and silent.
  reporter: process.env.CI
    ? [['github'], ['list'], ['json', { outputFile: 'test-results/report.json' }]]
    : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    trace: 'retain-on-failure',
    // The offline service worker would answer requests that tests mock with page.route();
    // e2e/pwa.spec.ts turns it back on to test offline use and updates.
    serviceWorkers: 'block',
  },
  webServer: {
    command: `pnpm build && pnpm preview --port ${port} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { VITE_SHOW_UNVERIFIED: '1' },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['microphone'],
        launchOptions: {
          ...(chromiumPath ? { executablePath: chromiumPath } : {}),
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
        },
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'ipad', use: { ...devices['iPad (gen 7) landscape'], browserName: 'webkit' } },
  ],
});
