import { useState, type FormEvent } from 'react';
import type { ActiveReading, Book } from '../shared';
import { ReadingTimer } from './ReadingTimer';

export function ReadingControls({
  book,
  active,
  expanded,
  busy,
  error,
  onSubmit,
  onTogglePause,
  onDiscard,
  onCancel,
  onOpen,
  onOpenActive,
}: {
  book: Book;
  active: ActiveReading | null;
  expanded: boolean;
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onTogglePause: () => Promise<boolean>;
  onDiscard: () => void;
  onCancel: () => void;
  onOpen: () => void;
  onOpenActive: () => void;
}) {
  const [finishing, setFinishing] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  if (active && active.bookId !== book.id)
    return (
      <div className="mt-3 grid gap-2">
        <p className="m-0 text-[13px]" role="status">
          Уже є незавершена сесія іншої книги. Заверши або скасуй її, щоб почати
          нову.
        </p>
        <button
          type="button"
          className="primary-button"
          disabled={busy}
          onClick={onOpenActive}
        >
          Перейти до поточної сесії
        </button>
      </div>
    );
  return (
    <>
      {expanded ? (
        <form
          key={active ? 'finish' : 'start'}
          className="mt-3 grid gap-2"
          onSubmit={(event) => void onSubmit(event)}
        >
          {active && <ReadingTimer session={active} />}
          {active?.runningSince === null && !finishing && (
            <p className="m-0 text-[13px]">
              Сесія на паузі. Можна продовжити або завершити читання.
            </p>
          )}
          {active &&
            (confirmDiscard ? (
              <div className="grid gap-2 border border-border p-3">
                <p className="m-0 text-[13px]">
                  Скасувати сесію? Її час і сторінки не потраплять до
                  статистики.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onDiscard();
                    setConfirmDiscard(false);
                    setFinishing(false);
                  }}
                >
                  Так, скасувати сесію
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDiscard(false)}
                >
                  Назад
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="text-[13px]"
                disabled={busy}
                onClick={() => setConfirmDiscard(true)}
              >
                Скасувати сесію
              </button>
            ))}
          {active && !finishing && (
            <button
              type="button"
              className="rounded-control border border-border bg-canvas px-3 py-2 text-[13px] hover:bg-soft"
              disabled={busy}
              onClick={onTogglePause}
            >
              {active.runningSince === null ? 'Продовжити читання' : 'Пауза'}
            </button>
          )}
          {active && !finishing && (
            <button
              type="button"
              className="primary-button"
              disabled={busy}
              onClick={async () => {
                if (active.runningSince !== null && !(await onTogglePause()))
                  return;
                setFinishing(true);
              }}
            >
              Завершити читання
            </button>
          )}
          {(!active || finishing) && (
            <>
              <label className="grid gap-1 text-[13px]">
                {active
                  ? 'На якій сторінці ти зупинився?'
                  : 'Початкова сторінка'}
                <input
                  name="page"
                  type="number"
                  min={active?.startPage ?? 1}
                  max={book.total_pages}
                  defaultValue={
                    active ? undefined : Math.max(1, book.current_page)
                  }
                  autoFocus
                  required
                  disabled={busy}
                />
              </label>
              <button className="primary-button" disabled={busy}>
                {active ? 'Зберегти сесію' : 'Почати читання'}
              </button>
            </>
          )}
          {active && finishing && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setFinishing(false)}
            >
              Повернутися до таймера
            </button>
          )}
          {!active && (
            <button type="button" disabled={busy} onClick={() => onCancel()}>
              Скасувати
            </button>
          )}
          {error && (
            <p className="error m-0" role="alert">
              {error}
            </p>
          )}
        </form>
      ) : (
        <button
          type="button"
          className="primary-button mt-3"
          disabled={busy}
          onClick={() => {
            setFinishing(false);
            onOpen();
          }}
        >
          {active ? 'Продовжити читання' : 'Читати'}
        </button>
      )}
    </>
  );
}
