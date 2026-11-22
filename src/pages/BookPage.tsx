import { useEffect, useState, type ReactNode } from 'react';
import { BookNotes } from '../components/BookNotes';
import type { Book, CalendarEntry } from '../shared';
import { BookStatusBadge } from '../components/BookStatusBadge';
import { estimateReadingTime } from '../readingEstimate';

const dateFormat = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const minutesFormat = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 1,
});

export function BookPage({
  book,
  onBack,
  readingControls,
  dailyGoal,
}: {
  book: Book;
  onBack: () => void;
  readingControls: ReactNode;
  dailyGoal: number;
}) {
  const [tab, setTab] = useState<'overview' | 'notes' | 'history'>('overview');
  const [sessions, setSessions] = useState<CalendarEntry[] | null>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    window.api
      .listBookSessions(book.id)
      .then((items) => {
        if (current) setSessions(items);
      })
      .catch(() => {
        if (current) setSessions(null);
      });
    return () => {
      current = false;
    };
  }, [book.id, book, attempt]);
  const estimate = sessions
    ? estimateReadingTime(book, sessions, dailyGoal)
    : null;

  return (
    <section className="py-6" aria-label={book.title}>
      <button
        type="button"
        className="mb-4 rounded-control border border-border bg-surface px-3 py-2 text-[13px]"
        onClick={onBack}
      >
        ← До бібліотеки
      </button>
      <div className="border-b border-border bg-surface p-4 @min-[800px]:p-7">
        <div className="flex flex-wrap items-start gap-6 @min-[800px]:gap-10">
          {book.coverUrl && (
            <div className="w-[min(100%,260px)] shrink-0 self-start @min-[800px]:w-[320px]">
              <img
                src={book.coverUrl}
                alt=""
                className="block aspect-[2/3] w-full object-contain"
              />
            </div>
          )}
          <div className="min-w-0 max-w-[640px] flex-1 basis-[300px]">
            <h2 className="mb-2 wrap-anywhere text-[26px] leading-tight font-bold @min-[800px]:text-[32px]">
              {book.title}
            </h2>
            {book.author && <p className="mb-3 wrap-anywhere">{book.author}</p>}
            <div className="mb-2">
              <BookStatusBadge book={book} />
            </div>
            <label className="grid gap-2 text-[13px]">
              {book.current_page} із {book.total_pages} сторінок
              <progress
                max={book.total_pages}
                value={book.current_page}
                className="h-2 w-full accent-accent"
              />
            </label>
            <div
              className="mt-4 border-y border-border py-3"
              aria-label="Прогноз завершення книги"
            >
              {sessions === undefined ? (
                <p className="m-0 text-[13px]" role="status">
                  Розраховуємо час до завершення…
                </p>
              ) : sessions === null ? (
                <div>
                  <p className="m-0 text-[13px]">
                    Не вдалося завантажити дані для прогнозу.
                  </p>
                  <button
                    type="button"
                    className="mt-1 text-[13px]"
                    onClick={() => {
                      setSessions(undefined);
                      setAttempt((value) => value + 1);
                    }}
                  >
                    Повторити
                  </button>
                </div>
              ) : estimate?.remainingPages === 0 ? (
                <p className="m-0 text-[14px] font-semibold text-success">
                  Книгу прочитано
                </p>
              ) : estimate ? (
                <>
                  <p className="m-0 text-[16px] font-bold text-ink">
                    До завершення ≈{' '}
                    {Math.floor(estimate.minutes / 60) > 0
                      ? `${Math.floor(estimate.minutes / 60)} год `
                      : ''}
                    {estimate.minutes % 60 > 0
                      ? `${estimate.minutes % 60} хв`
                      : ''}
                  </p>
                  <p className="mb-0 mt-1 text-[13px]">
                    Приблизно {estimate.days} дн. за умови читання цієї книги по{' '}
                    {dailyGoal} хв щодня.
                  </p>
                  <p className="mb-0 mt-1 text-[12px]">
                    Залишилося {estimate.remainingPages} стор. Середня швидкість
                    за завершеними сесіями цієї книги —{' '}
                    {minutesFormat.format(estimate.pagesPerHour!)} стор./год.
                  </p>
                </>
              ) : (
                <p className="m-0 text-[13px]">
                  Заверши сесію з прочитаними сторінками, щоб побачити прогноз
                  часу.
                </p>
              )}
            </div>
            {readingControls}
          </div>
        </div>
        <div
          className="mt-5 flex gap-4 border-b border-border"
          role="group"
          aria-label="Розділи книги"
        >
          {(['overview', 'notes', 'history'] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={tab === value}
              className="border-0 border-b-2 border-solid border-transparent bg-transparent px-0 py-2 aria-pressed:border-accent aria-pressed:font-bold"
              onClick={() => setTab(value)}
            >
              {
                {
                  overview: 'Огляд',
                  notes: 'Нотатки',
                  history: 'Історія читання',
                }[value]
              }
            </button>
          ))}
        </div>
        {tab === 'overview' ? (
          <p className="mb-0 mt-4 whitespace-pre-wrap wrap-anywhere text-[14px]">
            {book.description || 'Опис ще не додано.'}
          </p>
        ) : tab === 'notes' ? (
          <BookNotes
            key={book.id}
            bookId={book.id}
            totalPages={book.total_pages}
          />
        ) : sessions === undefined ? (
          <p role="status" className="mt-4">
            Завантажуємо історію…
          </p>
        ) : sessions === null ? (
          <div className="mt-4">
            <p role="alert">Не вдалося завантажити історію.</p>
            <button
              type="button"
              onClick={() => {
                setSessions(undefined);
                setAttempt((value) => value + 1);
              }}
            >
              Повторити
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <p className="mb-0 mt-4">Завершених сесій ще немає.</p>
        ) : (
          <ul className="m-0 mt-4 grid list-none gap-3 p-0">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="border-b border-border pb-3 text-[13px]"
              >
                <time dateTime={new Date(session.startsAt).toISOString()}>
                  {dateFormat.format(session.startsAt)}
                </time>
                <p className="m-0 mt-1">
                  Сторінки {session.startPage}–{session.endPage} ·{' '}
                  {minutesFormat.format(session.minutes)} хв
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
