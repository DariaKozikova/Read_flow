import { useEffect, useState, type FormEvent } from 'react';
import type { ReminderPreferences } from '../shared';

export function ReminderSettings() {
  const [preferences, setPreferences] = useState<ReminderPreferences | null>();
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<'saved' | 'error'>();

  useEffect(() => {
    let current = true;
    window.api
      .getReminderPreferences()
      .then((value) => {
        if (current) setPreferences(value);
      })
      .catch(() => {
        if (current) setPreferences(null);
      });
    return () => {
      current = false;
    };
  }, [attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preferences || saving) return;
    const fields = new FormData(event.currentTarget);
    setSaving(true);
    setResult(undefined);
    try {
      const updated = {
        eyesEnabled: fields.has('eyesEnabled'),
        eyesMinutes: Number(fields.get('eyesMinutes')),
        stretchEnabled: fields.has('stretchEnabled'),
        stretchMinutes: Number(fields.get('stretchMinutes')),
      };
      await window.api.setReminderPreferences(updated);
      setPreferences(updated);
      setResult('saved');
    } catch {
      setResult('error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="min-w-0" aria-labelledby="reminder-settings-title">
      <h2
        id="reminder-settings-title"
        className="mb-3 text-[18px] font-semibold"
      >
        Нагадування під час читання
      </h2>
      {preferences === undefined ? (
        <p role="status">Завантажуємо налаштування…</p>
      ) : preferences === null ? (
        <>
          <p role="alert">Не вдалося завантажити налаштування.</p>
          <button
            type="button"
            onClick={() => {
              setPreferences(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            Повторити
          </button>
        </>
      ) : (
        <form onSubmit={submit} onChange={() => setResult(undefined)}>
          <fieldset disabled={saving} className="grid gap-0">
            {(
              [
                {
                  label: 'Перерва для очей',
                  enabled: 'eyesEnabled',
                  minutes: 'eyesMinutes',
                },
                {
                  label: 'Розминка',
                  enabled: 'stretchEnabled',
                  minutes: 'stretchMinutes',
                },
              ] as const
            ).map(({ label, enabled, minutes }) => (
              <div
                key={enabled}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4"
              >
                <label className="flex items-center gap-2 text-[14px]">
                  <input
                    type="checkbox"
                    name={enabled}
                    defaultChecked={preferences[enabled]}
                    className="size-5 shrink-0 accent-accent"
                  />
                  {label}
                </label>
                <label className="grid gap-1 text-[12px]">
                  Інтервал, хв
                  <input
                    name={minutes}
                    type="number"
                    min={1}
                    max={1440}
                    step={1}
                    required
                    defaultValue={preferences[minutes]}
                    className="w-[110px] px-3 py-2"
                  />
                </label>
              </div>
            ))}
            <button className="primary-button mt-5 w-auto justify-self-start px-4 py-2">
              {saving ? 'Зберігаємо…' : 'Зберегти нагадування'}
            </button>
          </fieldset>
          <p className="mb-0 mt-3 text-[12px]">
            Після збереження інтервал відлічується від поточного активного часу.
            Пауза зупиняє відлік.
          </p>
          {result && (
            <p
              role={result === 'saved' ? 'status' : 'alert'}
              className={`mb-0 mt-2 text-[13px] ${result === 'saved' ? 'text-success' : 'text-accent'}`}
            >
              {result === 'saved'
                ? 'Налаштування збережено.'
                : 'Не вдалося зберегти налаштування. Спробуй ще раз.'}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
