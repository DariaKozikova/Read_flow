const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const executable = require('electron');
const directory = path.resolve(
  `test-results/electron-${process.platform}-${process.arch}`,
);
fs.mkdirSync(directory, { recursive: true });
const tasks = [
  ['runtime', ['-p', 'JSON.stringify(process.versions)']],
  [
    'tests',
    [
      '--test',
      '--experimental-test-coverage',
      '--test-coverage-include=src/database.ts',
      '--test-coverage-include=src/readingSummary.ts',
      '--test-coverage-include=src/readingEstimate.ts',
      '--test-coverage-include=src/readingReminders.ts',
      'scripts/test-database.cjs',
      'scripts/test-reading.cjs',
    ],
  ],
  ['benchmark', ['scripts/benchmark-database.cjs', '--save']],
  [
    'benchmark-covers',
    ['scripts/benchmark-database.cjs', '--covers', '--save'],
  ],
];
for (const [name, args] of tasks) {
  const result = spawnSync(executable, args, {
    encoding: 'utf8',
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      READINGFLOW_REPORT_DIR: directory,
    },
  });
  fs.writeFileSync(
    path.join(directory, `${name}.txt`),
    (result.stdout ?? '') + (result.stderr ?? ''),
  );
  console.log(`${name}: exit ${result.status}`);
  if (result.status !== 0) {
    console.error(result.stderr ?? result.error);
    process.exit(result.status ?? 1);
  }
}
