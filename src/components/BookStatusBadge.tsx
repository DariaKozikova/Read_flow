import { bookStatusLabels, type ActiveReading, type Book } from '../shared';

export function BookStatusBadge({
  book,
  active,
}: {
  book: Book;
  active?: ActiveReading | null;
}) {
  const readingNow = active?.bookId === book.id;
  const status = readingNow
    ? active.runningSince === null
      ? 'paused'
      : 'reading'
    : book.status;
  return (
    <span className="book-status" data-status={status}>
      {readingNow && status === 'reading'
        ? 'Читаю зараз'
        : bookStatusLabels[status]}
    </span>
  );
}
