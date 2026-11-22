export type ReadingReminder = 'eyes' | 'stretch';
import type { ReminderPreferences } from './shared';

export function createReadingReminders(
  preferences: ReminderPreferences = {
    eyesEnabled: true,
    eyesMinutes: 20,
    stretchEnabled: true,
    stretchMinutes: 45,
  },
  elapsed = 0,
) {
  const eyesInterval = preferences.eyesMinutes * 60_000;
  const stretchInterval = preferences.stretchMinutes * 60_000;
  let nextEyes = elapsed + eyesInterval;
  let nextStretch = elapsed + stretchInterval;

  return (elapsedMs: number, running: boolean): ReadingReminder[] => {
    if (!running) return [];
    const reminders: ReadingReminder[] = [];
    if (preferences.eyesEnabled && elapsedMs >= nextEyes) {
      reminders.push('eyes');
      nextEyes = elapsedMs + eyesInterval;
    }
    if (preferences.stretchEnabled && elapsedMs >= nextStretch) {
      reminders.push('stretch');
      nextStretch = elapsedMs + stretchInterval;
    }
    return reminders;
  };
}
