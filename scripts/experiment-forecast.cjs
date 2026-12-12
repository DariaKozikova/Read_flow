const fs = require('node:fs');
const os = require('node:os');
const { performance } = require('node:perf_hooks');
const { execFileSync } = require('node:child_process');
const load = require('./load-typescript.cjs');
const { estimateReadingTime } = load('src/readingEstimate.ts');
let state = 20261211;
const random = () => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 4294967296;
};
const scenarios = ['stable', 'improving', 'slowing', 'step-change', 'noisy'];
function predictMinutes(book, history, recent = false, weighted = false) {
  const selected = recent ? history.slice(-5) : history;
  let minutes = 0,
    pages = 0;
  for (let i = 0; i < selected.length; i++) {
    const weight = weighted ? i + 1 : 1;
    minutes += weight * selected[i].minutes;
    pages += weight * (selected[i].endPage - selected[i].startPage);
  }
  return Math.ceil(((book.total_pages - book.current_page) * minutes) / pages);
}
const methods = {
  all: (book, history) => predictMinutes(book, history),
  last5: (book, history) => predictMinutes(book, history, true),
  weighted: (book, history) => predictMinutes(book, history, false, true),
};
const data = [];
for (const scenario of scenarios) {
  for (let bookId = 0; bookId < 40; bookId++) {
    const base = 1 + random();
    const sessions = [];
    let page = 0;
    for (let i = 0; i < 20; i++) {
      const pages = 10 + Math.floor(random() * 21);
      const noise = 1 + (random() - 0.5) * (scenario === 'noisy' ? 1.0 : 0.12);
      const trend =
        scenario === 'improving'
          ? 1.5 - i * 0.04
          : scenario === 'slowing'
            ? 0.7 + i * 0.04
            : scenario === 'step-change'
              ? i < 10
                ? 1
                : 1.6
              : 1;
      sessions.push({
        bookId: 1,
        status: 'read',
        startsAt: i,
        startPage: page,
        endPage: page + pages,
        minutes: pages * base * noise * trend,
      });
      page += pages;
    }
    for (let origin = 5; origin < 20; origin++) {
      const history = sessions.slice(0, origin);
      const book = {
        id: 1,
        total_pages: page,
        current_page: history.at(-1).endPage,
      };
      const actual = sessions
        .slice(origin)
        .reduce((sum, x) => sum + x.minutes, 0);
      data.push({ scenario, bookId, origin, history, book, actual });
    }
  }
}
const results = [];
for (const x of data) {
  if (
    methods.all(x.book, x.history) !==
    estimateReadingTime(x.book, x.history, 30).minutes
  )
    throw new Error('The baseline differs from the production estimate.');
}
for (const [method, predict] of Object.entries(methods)) {
  const errors = data.map((x) => ({
    scenario: x.scenario,
    error: Math.abs(predict(x.book, x.history) - x.actual),
  }));
  for (let i = 0; i < 2; i++) for (const x of data) predict(x.book, x.history);
  const batches = [];
  let checksum = 0;
  for (let i = 0; i < 15; i++) {
    const start = performance.now();
    for (let repeat = 0; repeat < 30; repeat++)
      for (const x of data) checksum += predict(x.book, x.history);
    batches.push(((performance.now() - start) * 1000) / (30 * data.length));
  }
  batches.sort((a, b) => a - b);
  results.push({
    method,
    maeMinutes: errors.reduce((s, x) => s + x.error, 0) / errors.length,
    medianMicroseconds: batches[7],
    byScenario: Object.fromEntries(
      scenarios.map((scenario) => [
        scenario,
        errors
          .filter((x) => x.scenario === scenario)
          .reduce((s, x) => s + x.error, 0) /
          (data.length / scenarios.length),
      ]),
    ),
    checksum,
  });
}
let commit = null;
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
} catch {}
const report = {
  measuredAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: process.platform,
    release: os.release(),
    arch: os.arch(),
    cpu: os.cpus()[0]?.model,
    commit,
    dirtyWorktree: true,
  },
  dataset: {
    kind: 'controlled synthetic; not real reader data',
    seed: 20261211,
    scenarios,
    booksPerScenario: 40,
    sessionsPerBook: 20,
    firstPredictionAfterSessions: 5,
    predictions: data.length,
    protocol:
      'rolling-origin; only prior sessions are visible; target is actual duration of all remaining sessions; equal scenario weights; fixed last-5 window and linear recency weights; no tuning on targets',
  },
  results,
  winner: results.reduce((a, b) => (a.maeMinutes < b.maeMinutes ? a : b))
    .method,
};
fs.mkdirSync('test-results', { recursive: true });
fs.writeFileSync(
  'test-results/forecast-experiment.json',
  JSON.stringify(report, null, 2) + '\n',
);
console.table(
  results.map(({ method, maeMinutes, medianMicroseconds }) => ({
    method,
    maeMinutes,
    medianMicroseconds,
  })),
);
console.log(
  `Winner on these controlled scenarios: ${report.winner}; ${data.length} predictions. Not a claim of universal superiority.`,
);
