const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const sourceState = require('./source-state.cjs');
const directory = path.resolve(
  process.env.READINGFLOW_REPORT_DIR ||
    `test-results/${process.platform}-${process.arch}`,
);
fs.mkdirSync(directory, { recursive: true });
const steps = [];
function run(name, args) {
  const result = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, READINGFLOW_REPORT_DIR: directory },
  });
  const output =
    (result.stdout || '') +
    (result.stderr || '') +
    (result.error ? String(result.error) : '');
  fs.writeFileSync(path.join(directory, `${name}.txt`), output);
  steps.push({ name, exitCode: result.status, passed: result.status === 0 });
  console.log(
    `${name}: ${result.status === 0 ? 'PASS' : 'FAIL'} (${path.join(directory, `${name}.txt`)})`,
  );
  return output;
}
const versionMatches =
  process.version === 'v' + fs.readFileSync('.nvmrc', 'utf8').trim();
if (!versionMatches)
  console.warn(
    `Node ${process.version} differs from .nvmrc; results are not a matched-version comparison.`,
  );
const coverage = run('coverage', [
  '--test',
  '--experimental-test-coverage',
  ...['database', 'readingSummary', 'readingEstimate', 'readingReminders'].map(
    (x) => `--test-coverage-include=src/${x}.ts`,
  ),
  'scripts/test-database.cjs',
  'scripts/test-reading.cjs',
]);
run('typecheck', [require.resolve('typescript/bin/tsc'), '--noEmit']);
run('benchmark', ['scripts/benchmark-database.cjs', '--save']);
run('build-e2e', ['scripts/build-e2e.mjs']);
if (steps.at(-1).passed) run('e2e', ['--test', 'scripts/test-e2e.cjs']);
const report = {
  measuredAt: new Date().toISOString(),
  environment: {
    node: process.version,
    expectedNode: fs.readFileSync('.nvmrc', 'utf8').trim(),
    versionMatches,
    platform: process.platform,
    arch: process.arch,
    release: os.release(),
    cpu: os.cpus()[0]?.model,
    logicalProcessors: os.cpus().length,
    totalMemoryMiB: Math.round(os.totalmem() / 1024 / 1024),
  },
  source: sourceState(),
  steps,
  tests: {
    total: Number(coverage.match(/# tests (\d+)/)?.[1] ?? 0),
    passed: Number(coverage.match(/# pass (\d+)/)?.[1] ?? 0),
    failed: Number(coverage.match(/# fail (\d+)/)?.[1] ?? 0),
  },
  passed: versionMatches && steps.every((x) => x.passed),
};
fs.writeFileSync(
  path.join(directory, 'platform-report.json'),
  JSON.stringify(report, null, 2) + '\n',
);
process.exitCode = report.passed ? 0 : 1;
