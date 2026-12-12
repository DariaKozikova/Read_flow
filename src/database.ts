import { DatabaseSync } from 'node:sqlite';
import type { ReminderPreferences } from './shared';
import type { BookNote, NewBookNote } from './shared';
import type { BookDetailsInput } from './shared';
import schema from '../database/schema.sql?raw';
import type { ActiveReading, Book, CalendarEntry, NewBook } from './shared';
import {
  avatars,
  maxBookCoverBytes,
  bookStatusLabels,
  maxBookDescriptionLength,
  type AccountState,
  type ProfileInput,
  type Theme,
} from './shared';

const bookColumns =
  'id, title, author, total_pages, current_page, status, cover, description';
type BookRow = Omit<Book, 'coverUrl'> & { cover: Uint8Array | null };
const activeReadingColumns =
  'book_id AS bookId, start_page AS startPage, accumulated_ms AS accumulatedMs, running_since AS runningSince';

function coverType(bytes: Uint8Array) {
  const header = Buffer.from(bytes.subarray(0, 12));
  if (header.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
    return 'image/png';
  if (header.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (
    header.toString('ascii', 0, 4) === 'RIFF' &&
    header.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'image/webp';
}

function toBook({ cover, ...book }: BookRow): Book {
  const type = cover && coverType(cover);
  return {
    ...book,
    coverUrl:
      cover && type
        ? `data:${type};base64,${Buffer.from(cover).toString('base64')}`
        : null,
  };
}

function validateCover(cover: Uint8Array | null) {
  if (
    cover !== null &&
    (!(cover instanceof Uint8Array) ||
      cover.length > maxBookCoverBytes ||
      !coverType(cover))
  )
    throw new Error('Вибери обкладинку JPG, PNG або WebP до 5 МіБ.');
}

function validateDescription(description: unknown) {
  if (
    description !== undefined &&
    (typeof description !== 'string' ||
      description.length > maxBookDescriptionLength)
  )
    throw new Error('Опис має містити до 5000 символів.');
}

function validProfileDetails(
  input: Pick<ProfileInput, 'name' | 'dailyGoalMinutes'>,
) {
  return (
    input &&
    typeof input.name === 'string' &&
    input.name.trim().length > 0 &&
    input.name.trim().length <= 60 &&
    Number.isInteger(input.dailyGoalMinutes) &&
    input.dailyGoalMinutes >= 1 &&
    input.dailyGoalMinutes <= 1440
  );
}

export function openDatabase(filename: string) {
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    const version = db.prepare('PRAGMA user_version').get() as {
      user_version: number;
    };
    if (version.user_version > 3)
      throw new Error('Цю базу створено новішою версією ReadingFlow.');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(schema);
      if (version.user_version < 2) {
        db.exec(
          'ALTER TABLE profile ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_completed IN (0, 1));',
        );
      }
      if (version.user_version < 3) {
        db.exec(`
          CREATE TABLE profile_v3 (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            name TEXT NOT NULL DEFAULT 'Читач',
            avatar TEXT,
            daily_goal_minutes INTEGER NOT NULL DEFAULT 30 CHECK (daily_goal_minutes > 0),
            onboarding_completed INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_completed IN (0, 1))
          );
          INSERT INTO profile_v3 (id, name, avatar, daily_goal_minutes, onboarding_completed)
            SELECT id, name, CAST(avatar AS TEXT), daily_goal_minutes, onboarding_completed FROM profile;
          DROP TABLE profile;
          ALTER TABLE profile_v3 RENAME TO profile;
        `);
      }
      db.exec('PRAGMA user_version = 3;');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } catch (error) {
    db.close();
    throw error;
  }
  function getAccount(): AccountState {
    const row = db
      .prepare(
        'SELECT name, avatar, daily_goal_minutes, onboarding_completed FROM profile WHERE id = 1',
      )
      .get()!;
    const avatar =
      typeof row.avatar === 'string' &&
      avatars.includes(row.avatar as ProfileInput['avatar'])
        ? (row.avatar as ProfileInput['avatar'])
        : 'leaf';
    return {
      profile:
        row.onboarding_completed === 1
          ? {
              name: String(row.name),
              avatar,
              dailyGoalMinutes: Number(row.daily_goal_minutes),
            }
          : null,
      theme: db.prepare('SELECT theme FROM settings WHERE id = 1').get()!
        .theme as Theme,
    };
  }
  function getActiveReading() {
    return (
      (db
        .prepare(
          `SELECT ${activeReadingColumns} FROM active_session WHERE id = 1`,
        )
        .get() as ActiveReading | undefined) ?? null
    );
  }
  return {
    getReminderPreferences: (): ReminderPreferences => {
      const row = db
        .prepare(
          'SELECT eye_reminders_enabled, eye_interval_minutes, stretch_reminders_enabled, stretch_interval_minutes FROM settings WHERE id = 1',
        )
        .get()!;
      return {
        eyesEnabled: row.eye_reminders_enabled === 1,
        eyesMinutes: Number(row.eye_interval_minutes),
        stretchEnabled: row.stretch_reminders_enabled === 1,
        stretchMinutes: Number(row.stretch_interval_minutes),
      };
    },
    setReminderPreferences: (input: ReminderPreferences) => {
      if (
        !input ||
        typeof input.eyesEnabled !== 'boolean' ||
        typeof input.stretchEnabled !== 'boolean' ||
        !Number.isInteger(input.eyesMinutes) ||
        input.eyesMinutes < 1 ||
        input.eyesMinutes > 1440 ||
        !Number.isInteger(input.stretchMinutes) ||
        input.stretchMinutes < 1 ||
        input.stretchMinutes > 1440
      )
        throw new Error('Вкажи інтервали від 1 до 1440 хвилин.');
      db.prepare(
        'UPDATE settings SET eye_reminders_enabled = ?, eye_interval_minutes = ?, stretch_reminders_enabled = ?, stretch_interval_minutes = ? WHERE id = 1',
      ).run(
        Number(input.eyesEnabled),
        input.eyesMinutes,
        Number(input.stretchEnabled),
        input.stretchMinutes,
      );
    },
    getAccount,
    createProfile: (input: ProfileInput) => {
      if (!validProfileDetails(input) || !avatars.includes(input.avatar))
        throw new Error(
          'Вкажи ім’я до 60 символів, аватар і ціль від 1 до 1440 хвилин.',
        );
      const result = db
        .prepare(
          'UPDATE profile SET name = ?, avatar = ?, daily_goal_minutes = ?, onboarding_completed = 1 WHERE id = 1 AND onboarding_completed = 0',
        )
        .run(input.name.trim(), input.avatar, input.dailyGoalMinutes);
      if (result.changes !== 1) throw new Error('Профіль уже створено.');
      return getAccount();
    },
    updateProfile: (input: ProfileInput) => {
      if (!validProfileDetails(input) || !avatars.includes(input.avatar))
        throw new Error(
          'Вкажи ім’я до 60 символів, аватар і ціль від 1 до 1440 хвилин.',
        );
      const result = db
        .prepare(
          'UPDATE profile SET name = ?, avatar = ?, daily_goal_minutes = ? WHERE id = 1 AND onboarding_completed = 1',
        )
        .run(input.name.trim(), input.avatar, input.dailyGoalMinutes);
      if (result.changes !== 1) throw new Error('Профіль ще не створено.');
      return getAccount().profile!;
    },
    setTheme: (theme: Theme) => {
      if (!['light', 'dark', 'system'].includes(theme))
        throw new Error('Невідома тема.');
      db.prepare('UPDATE settings SET theme = ? WHERE id = 1').run(theme);
    },
    close: () => db.close(),
    getCurrentBook: () => {
      const row = db
        .prepare(
          `SELECT ${bookColumns} FROM books
         WHERE id IN (SELECT book_id FROM active_session)
            OR (status IN ('reading', 'paused') AND current_page < total_pages)
         ORDER BY EXISTS (SELECT 1 FROM active_session WHERE book_id = books.id) DESC,
           (SELECT MAX(started_at) FROM reading_sessions WHERE book_id = books.id) DESC,
           id DESC LIMIT 1`,
        )
        .get();
      return row ? toBook(row as unknown as BookRow) : null;
    },
    listBooks: () =>
      db
        .prepare(`SELECT ${bookColumns} FROM books ORDER BY id DESC`)
        .all()
        .map((row) => toBook(row as unknown as BookRow)),
    addBook: (input: NewBook) => {
      if (
        !input ||
        typeof input.title !== 'string' ||
        !input.title.trim() ||
        input.title.trim().length > 300 ||
        typeof input.author !== 'string' ||
        input.author.length > 300 ||
        !Number.isSafeInteger(input.total_pages) ||
        input.total_pages < 1 ||
        input.total_pages > 1000000
      ) {
        throw new Error(
          'Перевір назву, автора та кількість сторінок (від 1 до 1 000 000).',
        );
      }
      const { cover } = input;
      validateDescription(input.description);
      validateCover(cover ?? null);
      const result = db
        .prepare(
          'INSERT INTO books (title, author, total_pages, cover, description) VALUES (?, ?, ?, ?, ?)',
        )
        .run(
          input.title.trim(),
          input.author.trim(),
          input.total_pages,
          cover ?? null,
          input.description?.trim() ?? '',
        );
      return toBook(
        db
          .prepare(`SELECT ${bookColumns} FROM books WHERE id = ?`)
          .get(result.lastInsertRowid) as unknown as BookRow,
      );
    },
    deleteBook: (id: number) => {
      if (!Number.isSafeInteger(id) || id < 1)
        throw new Error('Некоректна книга.');
      const result = db
        .prepare(
          `DELETE FROM books WHERE id = ?
         AND NOT EXISTS (SELECT 1 FROM active_session WHERE book_id = books.id)`,
        )
        .run(id);
      if (result.changes !== 1)
        throw new Error('Книгу не знайдено або для неї триває сесія читання.');
    },
    updateBookDetails: (id: number, input: BookDetailsInput) => {
      if (
        !Number.isSafeInteger(id) ||
        id < 1 ||
        !input ||
        typeof input.title !== 'string' ||
        !input.title.trim() ||
        input.title.trim().length > 300 ||
        typeof input.author !== 'string' ||
        input.author.length > 300
      )
        throw new Error('Вкажи назву та автора до 300 символів.');
      if (input.cover !== undefined) validateCover(input.cover);
      validateDescription(input.description);
      if (
        input.status !== undefined &&
        (typeof input.status !== 'string' ||
          !Object.hasOwn(bookStatusLabels, input.status))
      )
        throw new Error('Невідомий статус книги.');
      if (
        input.total_pages !== undefined &&
        (!Number.isSafeInteger(input.total_pages) ||
          input.total_pages < 1 ||
          input.total_pages > 1000000)
      )
        throw new Error('Вкажи кількість сторінок від 1 до 1 000 000.');
      const row = db
        .prepare(
          `UPDATE books SET title = ?, author = ?, description = COALESCE(?, description),
           cover = CASE WHEN ? THEN ? ELSE cover END,
           total_pages = COALESCE(?, total_pages),
           current_page = CASE WHEN ? = 'finished' THEN COALESCE(?, total_pages) ELSE current_page END,
           status = CASE
             WHEN ? IS NOT NULL THEN ?
             WHEN ? IS NULL THEN status
             WHEN current_page = ? THEN 'finished'
             WHEN status = 'finished' THEN 'reading'
             ELSE status END
           WHERE id = ?
             AND (? IS NULL OR ? = status OR NOT EXISTS (
               SELECT 1 FROM active_session WHERE book_id = books.id
             ))
             AND COALESCE(?, total_pages) >= current_page
             AND NOT EXISTS (
               SELECT 1 FROM reading_sessions
               WHERE book_id = books.id
                 AND MAX(start_page, end_page) > COALESCE(?, books.total_pages)
             )
             AND NOT EXISTS (
               SELECT 1 FROM active_session
               WHERE book_id = books.id AND start_page > COALESCE(?, books.total_pages)
             )
           RETURNING ${bookColumns}`,
        )
        .get(
          input.title.trim(),
          input.author.trim(),
          input.description?.trim() ?? null,
          Number(input.cover !== undefined),
          input.cover ?? null,
          input.total_pages ?? null,
          input.status ?? null,
          input.total_pages ?? null,
          input.status ?? null,
          input.status ?? null,
          input.total_pages ?? null,
          input.total_pages ?? null,
          id,
          input.status ?? null,
          input.status ?? null,
          input.total_pages ?? null,
          input.total_pages ?? null,
          input.total_pages ?? null,
        );
      if (!row)
        throw new Error(
          'Книгу не знайдено або кількість сторінок менша за збережені сторінки читання.',
        );
      return toBook(row as unknown as BookRow);
    },
    updateBookCover: (id: number, cover: Uint8Array | null) => {
      if (!Number.isSafeInteger(id) || id < 1)
        throw new Error('Некоректна книга.');
      validateCover(cover);
      const row = db
        .prepare(
          `UPDATE books SET cover = ? WHERE id = ? RETURNING ${bookColumns}`,
        )
        .get(cover, id);
      if (!row) throw new Error('Книгу не знайдено.');
      return toBook(row as unknown as BookRow);
    },
    listBookNotes: (bookId: number) => {
      if (!Number.isSafeInteger(bookId) || bookId < 1)
        throw new Error('Некоректна книга.');
      return db
        .prepare(
          'SELECT id, book_id AS bookId, content, page_number AS pageNumber, created_at AS createdAt FROM notes WHERE book_id = ? ORDER BY created_at DESC, id DESC',
        )
        .all(bookId) as unknown as BookNote[];
    },
    addBookNote: (bookId: number, input: NewBookNote) => {
      if (
        !Number.isSafeInteger(bookId) ||
        bookId < 1 ||
        !input ||
        typeof input.content !== 'string' ||
        !input.content.trim() ||
        input.content.length > 10000 ||
        (input.pageNumber !== null &&
          (!Number.isSafeInteger(input.pageNumber) || input.pageNumber < 1))
      )
        throw new Error('Перевір текст нотатки та номер сторінки.');
      const now = Date.now();
      const row = db
        .prepare(
          `INSERT INTO notes (book_id, content, page_number, created_at, updated_at)
         SELECT id, ?, ?, ?, ? FROM books WHERE id = ? AND (? IS NULL OR total_pages >= ?)
         RETURNING id, book_id AS bookId, content, page_number AS pageNumber, created_at AS createdAt`,
        )
        .get(
          input.content.trim(),
          input.pageNumber,
          now,
          now,
          bookId,
          input.pageNumber,
          input.pageNumber,
        );
      if (!row)
        throw new Error('Книгу не знайдено або сторінка виходить за її межі.');
      return row as unknown as BookNote;
    },
    listBookSessions: (bookId: number) => {
      if (!Number.isSafeInteger(bookId) || bookId < 1)
        throw new Error('Некоректна книга.');
      return db
        .prepare(
          `SELECT s.id, s.book_id AS bookId, b.title AS bookTitle,
                s.started_at AS startsAt, s.duration_ms / 60000.0 AS minutes,
                'read' AS status, s.start_page AS startPage, s.end_page AS endPage
         FROM reading_sessions s JOIN books b ON b.id = s.book_id
         WHERE s.book_id = ? ORDER BY s.started_at DESC, s.id DESC`,
        )
        .all(bookId) as unknown as CalendarEntry[];
    },
    listCalendarEntries: (start: number, end: number) => {
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start >= end
      )
        throw new Error('Некоректний діапазон календаря.');
      return db
        .prepare(
          `SELECT id, bookId, bookTitle, startsAt, minutes, status, startPage, endPage FROM (
             SELECT s.id AS id, s.book_id AS bookId, b.title AS bookTitle,
                    s.started_at AS startsAt, s.duration_ms / 60000.0 AS minutes,
                    'read' AS status, s.start_page AS startPage, s.end_page AS endPage
             FROM reading_sessions s JOIN books b ON b.id = s.book_id
             WHERE s.started_at >= ? AND s.started_at < ?
             UNION ALL
             SELECT a.id, a.book_id, b.title, a.started_at, 0, a.state, a.start_page, NULL
             FROM active_session a JOIN books b ON b.id = a.book_id
             WHERE a.started_at >= ? AND a.started_at < ?
           )
           ORDER BY startsAt, status, id`,
        )
        .all(start, end, start, end) as unknown as CalendarEntry[];
    },
    getActiveReading,
    checkpointReading: () => {
      const now = Date.now();
      db.prepare(
        `UPDATE active_session
         SET accumulated_ms = accumulated_ms + MAX(?, updated_at) - running_since,
             running_since = MAX(?, updated_at), updated_at = MAX(?, updated_at)
         WHERE id = 1 AND state = 'reading'`,
      ).run(now, now, now);
    },
    recoverReading: () => {
      db.prepare(
        `UPDATE active_session SET state = 'paused',
           accumulated_ms = accumulated_ms + updated_at - running_since,
           running_since = NULL
         WHERE id = 1 AND state = 'reading'`,
      ).run();
      return getActiveReading();
    },
    cancelReading: () => {
      db.prepare('DELETE FROM active_session WHERE id = 1').run();
    },
    pauseReading: () => {
      const row = db.prepare(
        `UPDATE active_session
         SET state = 'paused', accumulated_ms = accumulated_ms + MAX(?, updated_at) - running_since,
             running_since = NULL, updated_at = MAX(?, updated_at)
         WHERE id = 1 AND state = 'reading'
         RETURNING ${activeReadingColumns}`,
      );
      const now = Date.now();
      const session = row.get(now, now) as ActiveReading | undefined;
      if (!session) throw new Error('Немає активного читання для паузи.');
      return session;
    },
    resumeReading: () => {
      const now = Date.now();
      const session = db
        .prepare(
          `UPDATE active_session
         SET state = 'reading', running_since = MAX(?, updated_at), updated_at = MAX(?, updated_at)
         WHERE id = 1 AND state = 'paused'
         RETURNING ${activeReadingColumns}`,
        )
        .get(now, now) as ActiveReading | undefined;
      if (!session) throw new Error('Немає призупиненого читання.');
      return session;
    },
    startReading: (bookId: number, startPage: number): ActiveReading => {
      if (
        !Number.isSafeInteger(bookId) ||
        !Number.isSafeInteger(startPage) ||
        startPage < 1
      )
        throw new Error('Перевір початкову сторінку.');
      const now = Date.now();
      const result = db
        .prepare(
          `INSERT INTO active_session (id, book_id, state, started_at, start_page, running_since, updated_at)
         SELECT 1, id, 'reading', ?, ?, ?, ? FROM books
         WHERE id = ? AND total_pages >= ? AND NOT EXISTS (SELECT 1 FROM active_session)`,
        )
        .run(now, startPage, now, now, bookId, startPage);
      if (result.changes !== 1)
        throw new Error('Не вдалося розпочати читання.');
      return { bookId, startPage, accumulatedMs: 0, runningSince: now };
    },
    finishReading: (endPage: number) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const session = db
          .prepare(
            `SELECT a.book_id, a.start_page, a.started_at, a.running_since, a.updated_at,
                  a.accumulated_ms, b.total_pages
           FROM active_session a JOIN books b ON b.id = a.book_id WHERE a.id = 1`,
          )
          .get() as
          | {
              book_id: number;
              start_page: number;
              started_at: number;
              running_since: number | null;
              updated_at: number;
              accumulated_ms: number;
              total_pages: number;
            }
          | undefined;
        if (
          !session ||
          !Number.isSafeInteger(endPage) ||
          endPage < session.start_page ||
          endPage > session.total_pages
        )
          throw new Error('Перевір кінцеву сторінку.');
        const end = Math.max(Date.now(), session.updated_at);
        const duration = Math.min(
          end - session.started_at,
          session.accumulated_ms +
            (session.running_since === null ? 0 : end - session.running_since),
        );
        db.prepare(
          'INSERT INTO reading_sessions (book_id, started_at, ended_at, duration_ms, start_page, end_page) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(
          session.book_id,
          session.started_at,
          end,
          duration,
          session.start_page,
          endPage,
        );
        const book = toBook(
          db
            .prepare(
              `UPDATE books SET current_page = ?, status = ? WHERE id = ? RETURNING ${bookColumns}`,
            )
            .get(
              endPage,
              endPage === session.total_pages ? 'finished' : 'reading',
              session.book_id,
            ) as unknown as BookRow,
        );
        db.prepare('DELETE FROM active_session WHERE id = 1').run();
        db.exec('COMMIT');
        return book;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    info: () => ({
      path: filename,
      tables: Number(
        db
          .prepare(
            "SELECT count(*) AS count FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
          )
          .get()!.count,
      ),
    }),
  };
}
