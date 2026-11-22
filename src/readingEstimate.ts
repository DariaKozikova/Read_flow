import type { Book, CalendarEntry } from './shared';

export function estimateReadingTime(
  book: Book,
  sessions: CalendarEntry[],
  dailyGoal: number,
) {
  const remainingPages = Math.max(0, book.total_pages - book.current_page);
  if (remainingPages === 0)
    return { remainingPages: 0, minutes: 0, days: 0, pagesPerHour: null };
  let pages = 0;
  let minutes = 0;
  for (const session of sessions) {
    if (
      session.bookId !== book.id ||
      session.status !== 'read' ||
      session.endPage === null ||
      session.endPage <= session.startPage ||
      !Number.isFinite(session.minutes) ||
      session.minutes <= 0
    )
      continue;
    pages += session.endPage - session.startPage;
    minutes += session.minutes;
  }
  if (pages === 0) return null;
  const estimatedMinutes = (remainingPages * minutes) / pages;
  return {
    remainingPages,
    minutes: Math.ceil(estimatedMinutes),
    days: Math.ceil(estimatedMinutes / dailyGoal),
    pagesPerHour: (pages / minutes) * 60,
  };
}
