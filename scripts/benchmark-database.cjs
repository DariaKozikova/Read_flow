const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { performance } = require('node:perf_hooks');
const { compileFunction } = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');

function load(file, imports = {}) {
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const target = { exports: {} };
  compileFunction(source, ['require', 'module', 'exports'], {
    filename: path.resolve(file),
  })(
    (id) => (id in imports ? imports[id] : require(id)),
    target,
    target.exports,
  );
  return target.exports;
}

const withCovers = process.argv.includes('--covers');
const samples = withCovers ? 50 : 200;
function measure(name, operation, count = samples) {
  for (let i = 0; i < (withCovers ? 5 : 20); i++) operation();
  const values = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    operation();
    values.push(performance.now() - start);
  }
  values.sort((a, b) => a - b);
  const round = (value) => Math.round(value * 1000) / 1000;
  return {
    operation: name,
    samples: count,
    medianMs: round(values[Math.ceil(count * 0.5) - 1]),
    p95Ms: round(values[Math.ceil(count * 0.95) - 1]),
    maximumMs: round(values[count - 1]),
  };
}

const schema = fs.readFileSync('database/schema.sql', 'utf8');
const shared = load('src/shared.ts');
const { openDatabase } = load('src/database.ts', {
  './shared': shared,
  '../database/schema.sql?raw': schema,
});
const { summarizeReading } = load('src/readingSummary.ts');
const { estimateReadingTime } = load('src/readingEstimate.ts');
const filename = path.join(
  os.tmpdir(),
  `readingflow-benchmark-${crypto.randomUUID()}.db`,
);
let db;
let seed;
try {
  db = openDatabase(filename);
  db.close();
  db = undefined;
  seed = new DatabaseSync(filename);
  seed.exec('PRAGMA foreign_keys = ON; BEGIN IMMEDIATE;');
  const insertBook = seed.prepare(
    "INSERT INTO books (id, title, author, total_pages, current_page, status) VALUES (?, ?, ?, 320, 101, 'reading')",
  );
  const insertSession = seed.prepare(
    'INSERT INTO reading_sessions (book_id, started_at, ended_at, duration_ms, start_page, end_page) VALUES (?, ?, ?, 60000, ?, ?)',
  );
  for (let id = 1; id <= 1000; id++) {
    insertBook.run(id, `Тестова книга ${id}`, `Автор ${id}`);
    for (let session = 0; session < 10; session++) {
      const start = new Date(2026, 11, session + 1, 12).getTime();
      insertSession.run(
        id,
        start,
        start + 60000,
        session * 10 + 1,
        session * 10 + 11,
      );
    }
  }
  seed.exec('COMMIT');
  if (withCovers) {
    const cover = fs.readFileSync('scripts/fixtures/benchmark-cover.png');
    seed.prepare('UPDATE books SET cover = ?').run(cover);
  }
  seed.close();
  seed = undefined;
  db = openDatabase(filename);
  const start = new Date(2026, 11, 1).getTime();
  const end = new Date(2027, 0, 1).getTime();
  const entries = db.listCalendarEntries(start, end);
  const book = db.listBooks().find((item) => item.id === 500);
  const sessions = db.listBookSessions(book.id);
  const cpu = process.cpuUsage();
  const started = performance.now();
  const results = [
    measure(
      `listBooks: 1000 books ${withCovers ? 'with' : 'without'} covers`,
      () => db.listBooks(),
    ),
    measure('listCalendarEntries: 10000 sessions', () =>
      db.listCalendarEntries(start, end),
    ),
    measure('listBookSessions: 10 sessions', () =>
      db.listBookSessions(book.id),
    ),
    measure('summarizeReading: 10000 sessions', () =>
      summarizeReading(entries),
    ),
    measure('estimateReadingTime: 10 sessions', () =>
      estimateReadingTime(book, sessions, 30),
    ),
    measure('start + pause + finish transaction', () => {
      db.startReading(book.id, 101);
      db.pauseReading();
      db.finishReading(111);
    }),
  ];
  const usedCpu = process.cpuUsage(cpu);
  const memory = process.memoryUsage();
  const report = {
    measuredAt: new Date().toISOString(),
    environment: {
      platform: process.platform,
      release: os.release(),
      architecture: process.arch,
      node: process.version,
      electron: process.versions.electron ?? null,
      sqlite: process.versions.sqlite,
      cpu: os.cpus()[0]?.model ?? 'unknown',
      logicalProcessors: os.cpus().length,
      totalMemoryMiB: Math.round(os.totalmem() / 1024 / 1024),
    },
    dataset: {
      books: 1000,
      completedSessions: 10000,
      covers: withCovers,
      coverBytes: withCovers
        ? fs.statSync('scripts/fixtures/benchmark-cover.png').size
        : 0,
      warmup: withCovers ? 5 : 20,
    },
    results,
    resources: {
      measurementWallMs:
        Math.round((performance.now() - started) * 1000) / 1000,
      cpuUserMs: usedCpu.user / 1000,
      cpuSystemMs: usedCpu.system / 1000,
      rssMiB: Math.round((memory.rss / 1024 / 1024) * 100) / 100,
      heapUsedMiB: Math.round((memory.heapUsed / 1024 / 1024) * 100) / 100,
      databaseBytes: fs.statSync(filename).size,
    },
    limitations:
      'Warm local database/module benchmark; memory and CPU belong to this Node.js process, not the complete Electron application. IPC, rendering, image loading and cold startup are not measured.',
  };
  console.table(results);
  console.log(JSON.stringify(report.resources, null, 2));
  if (process.argv.includes('--save')) {
    fs.writeFileSync(
      process.env.READINGFLOW_REPORT_DIR
        ? path.join(
            process.env.READINGFLOW_REPORT_DIR,
            withCovers
              ? 'performance-covers-results.json'
              : 'performance-results.json',
          )
        : withCovers
          ? 'docs/performance-covers-results.json'
          : 'docs/performance-results.json',
      `${JSON.stringify(report, null, 2)}\n`,
    );
  }
} finally {
  seed?.close();
  db?.close();
  fs.rmSync(filename, { force: true });
}
