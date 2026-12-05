// Lists the end-to-end tests that failed and then passed on their retry, from Playwright's JSON
// report, as warnings on the CI run. Their first attempt's trace is in the uploaded test results.
// Usage: node e2e/report-flaky.mjs [test-results/report.json]
import { existsSync, readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'test-results/report.json';
if (!existsSync(file)) {
  console.log(`No report at ${file}.`);
  process.exit(0);
}
const report = JSON.parse(readFileSync(file, 'utf8'));
const flaky = [];
const walk = (suite) => {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      if (test.status === 'flaky') {
        flaky.push({
          file: spec.file,
          line: spec.line,
          title: `[${test.projectName}] ${spec.title}`,
        });
      }
    }
  }
  for (const child of suite.suites ?? []) walk(child);
};
for (const suite of report.suites ?? []) walk(suite);
if (flaky.length === 0) {
  console.log('No test needed a retry.');
} else {
  for (const t of flaky) {
    console.log(
      `::warning file=apps/web/e2e/${t.file},line=${t.line}::Passed only on retry: ${t.title}`,
    );
  }
  console.log(`${flaky.length} test(s) passed only on a retry.`);
}
