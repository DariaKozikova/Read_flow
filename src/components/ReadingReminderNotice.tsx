import { useEffect, useState } from 'react';
import type { ReadingReminder } from '../readingReminders';

export function ReadingReminderNotice() {
  const [reminder, setReminder] = useState<ReadingReminder | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    async function refresh() {
      try {
        const value = await window.api.getReadingReminder();
        if (current) setReminder(value);
      } catch {
        if (current) setReminder(null);
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1000);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, []);

  async function dismiss() {
    if (!reminder || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await window.api.dismissReadingReminder(reminder);
      setReminder(null);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (!reminder) return null;
  return (
    <aside
      className="fixed bottom-5 right-5 z-20 w-[340px] max-w-[calc(100%_-_40px)] rounded-panel border border-border bg-surface p-4 shadow-lg"
      aria-label="Нагадування про перерву"
    >
      <div role="status">
        <h2 className="mb-2 text-[17px] font-bold">
          {reminder === 'eyes' ? 'Перерва для очей' : 'Час розім’ятися'}
        </h2>
        <p className="mb-3 text-[13px]">
          {reminder === 'eyes'
            ? 'Відведи погляд від екрана на 20 секунд. Подивися на віддалений об’єкт.'
            : 'Зроби коротку перерву, встань і трохи порухайся.'}
        </p>
      </div>
      <button
        type="button"
        className="primary-button py-2"
        disabled={busy}
        onClick={() => void dismiss()}
      >
        Добре
      </button>
      {failed && (
        <p role="alert" className="mb-0 mt-2 text-[13px]">
          Не вдалося закрити нагадування. Спробуй ще раз.
        </p>
      )}
    </aside>
  );
}
