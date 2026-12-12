const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const load = require('./load-typescript.cjs');
const { estimateReadingTime } = load('src/readingEstimate.ts');
const { createReadingReminders } = load('src/readingReminders.ts');
const schema = fs.readFileSync('database/schema.sql', 'utf8');
const { openDatabase } = load('src/database.ts', {
  './shared': load('src/shared.ts'),
  '../database/schema.sql?raw': schema,
});
const book = { id: 1, current_page: 10, total_pages: 100 };
const session = {
  bookId: 1,
  status: 'read',
  startPage: 1,
  endPage: 11,
  minutes: 10,
};

test('forecast: no completed data', () =>
  assert.equal(estimateReadingTime(book, [], 30), null));
test('forecast: completed book needs zero minutes', () =>
  assert.deepEqual(
    estimateReadingTime({ ...book, current_page: 100 }, [], 30),
    { remainingPages: 0, minutes: 0, days: 0, pagesPerHour: null },
  ));
test('forecast: progress beyond total cannot produce a negative estimate', () =>
  assert.equal(
    estimateReadingTime({ ...book, current_page: 101 }, [], 30).minutes,
    0,
  ));
test('forecast: sums time and pages instead of averaging session rates', () =>
  assert.deepEqual(
    estimateReadingTime(
      book,
      [session, { ...session, endPage: 31, minutes: 60 }],
      30,
    ),
    { remainingPages: 90, minutes: 158, days: 6, pagesPerHour: 240 / 7 },
  ));
test('forecast: days use unrounded duration', () =>
  assert.equal(
    estimateReadingTime(
      { ...book, total_pages: 11 },
      [{ ...session, minutes: 1 }],
      0.15,
    ).days,
    1,
  ));
for (const [name, overrides] of Object.entries({
  'another book': { bookId: 2 },
  'active session': { status: 'reading' },
  'paused session': { status: 'paused' },
  'unknown end': { endPage: null },
  'zero progress': { endPage: 1 },
  'negative progress': { endPage: 0 },
  'zero duration': { minutes: 0 },
  'negative duration': { minutes: -1 },
  'infinite duration': { minutes: Infinity },
  'NaN duration': { minutes: NaN },
})) {
  test(`forecast: excludes ${name}`, () =>
    assert.equal(
      estimateReadingTime(book, [{ ...session, ...overrides }], 30),
      null,
    ));
}
test('reminders: no notification before threshold', () =>
  assert.deepEqual(createReadingReminders()(1, true), []));
test('reminders: pause does not consume threshold', () => {
  const check = createReadingReminders();
  assert.deepEqual(check(1200000, false), []);
  assert.deepEqual(check(1200000, true), ['eyes']);
});
test('reminders: intervals advance from actual active time', () => {
  const check = createReadingReminders();
  assert.deepEqual(check(1500000, true), ['eyes']);
  assert.deepEqual(check(2699999, true), []);
  assert.deepEqual(check(2700000, true), ['eyes', 'stretch']);
});
test('reminders: simultaneous reminders and no duplicates', () => {
  const check = createReadingReminders();
  assert.deepEqual(check(5400000, true), ['eyes', 'stretch']);
  assert.deepEqual(check(5400000, true), []);
});
test('reminders: both types disabled', () =>
  assert.deepEqual(
    createReadingReminders({
      eyesEnabled: false,
      eyesMinutes: 1,
      stretchEnabled: false,
      stretchMinutes: 1,
    })(120000, true),
    [],
  ));
test('reminders: settings start from current elapsed time', () => {
  const check = createReadingReminders(
    {
      eyesEnabled: true,
      eyesMinutes: 1,
      stretchEnabled: false,
      stretchMinutes: 1,
    },
    120000,
  );
  assert.deepEqual(check(179999, true), []);
  assert.deepEqual(check(180000, true), ['eyes']);
});
test('migration v2 to v3 preserves profile, book, notes, sessions and converts avatar to TEXT', () => {
  const filename = path.join(
    os.tmpdir(),
    `readflow-migration-${crypto.randomUUID()}.db`,
  );
  let db;
  try {
    const legacy = new DatabaseSync(filename);
    legacy.exec(
      schema.replace('avatar TEXT', 'avatar BLOB') +
        '; ALTER TABLE profile ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_completed IN (0, 1)); PRAGMA user_version = 2;',
    );
    legacy
      .prepare(
        'UPDATE profile SET name = ?, avatar = ?, daily_goal_minutes = 45, onboarding_completed = 1',
      )
      .run('Migration', Buffer.from('moon'));
    legacy.exec(
      "INSERT INTO books(id,title,total_pages) VALUES(1,'Preserved',100); INSERT INTO notes(book_id,content,created_at,updated_at) VALUES(1,'Preserved note',1,1); INSERT INTO reading_sessions(book_id,started_at,ended_at,duration_ms,start_page,end_page) VALUES(1,1,1001,1000,1,2);",
    );
    legacy.close();
    db = openDatabase(filename);
    assert.deepEqual(db.getAccount().profile, {
      name: 'Migration',
      avatar: 'moon',
      dailyGoalMinutes: 45,
    });
    assert.equal(db.listBooks()[0].title, 'Preserved');
    assert.equal(db.listBookNotes(1)[0].content, 'Preserved note');
    assert.equal(db.listBookSessions(1).length, 1);
    db.close();
    db = undefined;
    const probe = new DatabaseSync(filename);
    try {
      assert.equal(probe.prepare('PRAGMA user_version').get().user_version, 3);
      assert.equal(
        probe
          .prepare('PRAGMA table_info(profile)')
          .all()
          .find((x) => x.name === 'avatar').type,
        'TEXT',
      );
      assert.equal(
        probe.prepare('SELECT typeof(avatar) AS type FROM profile').get().type,
        'text',
      );
      assert.equal(
        probe.prepare('PRAGMA integrity_check').get().integrity_check,
        'ok',
      );
    } finally {
      probe.close();
    }
    db = openDatabase(filename);
    assert.equal(db.getAccount().profile.avatar, 'moon');
  } finally {
    db?.close();
    fs.rmSync(filename, { force: true });
  }
});
test('migration: a future schema version is rejected without modifying data', () => {
  const filename = path.join(
    os.tmpdir(),
    `readflow-future-${crypto.randomUUID()}.db`,
  );
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA user_version=4');
  db.close();
  try {
    assert.throws(() => openDatabase(filename), /новішою версією/);
    const probe = new DatabaseSync(filename);
    try {
      assert.equal(probe.prepare('PRAGMA user_version').get().user_version, 4);
    } finally {
      probe.close();
    }
  } finally {
    fs.rmSync(filename, { force: true });
  }
});
