export type ReadingReminder = 'eyes' | 'stretch';

export function createReadingReminders() {
  let nextEyes = 20 * 60_000;
  let nextStretch = 45 * 60_000;

  return (elapsedMs: number, running: boolean): ReadingReminder[] => {
    if (!running) return [];
    const reminders: ReadingReminder[] = [];
    if (elapsedMs >= nextEyes) {
      reminders.push('eyes');
      nextEyes = (Math.floor(elapsedMs / (20 * 60_000)) + 1) * 20 * 60_000;
    }
    if (elapsedMs >= nextStretch) {
      reminders.push('stretch');
      nextStretch = (Math.floor(elapsedMs / (45 * 60_000)) + 1) * 45 * 60_000;
    }
    return reminders;
  };
}
