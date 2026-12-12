import { app, BrowserWindow, dialog, ipcMain, Notification } from 'electron';
import {
  createReadingReminders,
  type ReadingReminder,
} from './readingReminders';
import type { NewBookNote } from './shared';
import type { ReminderPreferences } from './shared';
import path from 'node:path';
import { appendFileSync, mkdirSync } from 'node:fs';
import { developmentAppId, isVirtualBoxLinux } from './desktopRuntime';
import started from 'electron-squirrel-startup';
import { openDatabase } from './database';
import type { BookDetailsInput, NewBook, ProfileInput, Theme } from './shared';

let database: ReturnType<typeof openDatabase> | undefined;
let reminderTimer: ReturnType<typeof setInterval> | undefined;
let checkReminders = createReadingReminders();
const pendingReminders: ReadingReminder[] = [];
if (process.env.READINGFLOW_USER_DATA)
  app.setPath('userData', process.env.READINGFLOW_USER_DATA);
if (process.env.READINGFLOW_DISABLE_GPU === '1' || isVirtualBoxLinux())
  app.disableHardwareAcceleration();
function logFailure(message: string) {
  console.error(message);
  try {
    const directory = app.getPath('userData');
    mkdirSync(directory, { recursive: true });
    appendFileSync(
      path.join(directory, 'startup.log'),
      `${new Date().toISOString()} ${message}\n`,
    );
  } catch {}
}
function createWindow() {
  const window = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 700,
    minHeight: 600,
    title: 'ReadingFlow',
    backgroundColor: '#fbf9ed',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.removeMenu();
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('preload-error', (_event, _preload, error) =>
    logFailure(`Preload: ${String(error)}`),
  );
  window.webContents.on('render-process-gone', (_event, details) => {
    logFailure(`Renderer exited: ${details.reason} (${details.exitCode})`);
    dialog.showErrorBox(
      'ReadingFlow: вікно завершило роботу',
      'Перезапусти застосунок. Подробиці записано у startup.log у каталозі даних програми.',
    );
  });
  window.webContents.on('console-message', (event) => {
    if (event.level === 'error') logFailure(`Renderer: ${event.message}`);
  });
  const reportLoadFailure = (error: unknown) => {
    logFailure(`Window load: ${String(error)}`);
    dialog.showErrorBox(
      'Не вдалося відкрити ReadingFlow',
      'Не вдалося завантажити інтерфейс. Перезапусти застосунок. Подробиці записано у startup.log.',
    );
  };
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL)
    void window
      .loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL)
      .catch(reportLoadFailure);
  else
    void window
      .loadFile(
        path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
      )
      .catch(reportLoadFailure);
}
if (started) app.quit();
else {
  if (process.platform === 'win32' && !app.isPackaged)
    app.setAppUserModelId(developmentAppId);
  app
    .whenReady()
    .then(() => {
      const filename =
        process.env.READINGFLOW_DATABASE ??
        path.join(
          app.isPackaged ? app.getPath('userData') : app.getAppPath(),
          'readingflow.db',
        );
      database = openDatabase(filename);
      database.recoverReading();
      checkReminders = createReadingReminders(
        database.getReminderPreferences(),
      );
      reminderTimer = setInterval(() => {
        database?.checkpointReading();
        const session = database?.getActiveReading();
        if (!session) return;
        const elapsed =
          session.accumulatedMs +
          (session.runningSince === null
            ? 0
            : Math.max(0, Date.now() - session.runningSince));
        for (const reminder of checkReminders(
          elapsed,
          session.runningSince !== null,
        )) {
          if (!pendingReminders.includes(reminder))
            pendingReminders.push(reminder);
          if (
            !BrowserWindow.getAllWindows().some((window) =>
              window.isFocused(),
            ) &&
            Notification.isSupported()
          ) {
            const notification = new Notification({
              title: 'ReadingFlow',
              body:
                reminder === 'eyes'
                  ? 'Час дати очам відпочинок.'
                  : 'Час зробити коротку розминку.',
            });
            notification.on('failed', (_event, error) => {
              logFailure(
                `Не вдалося показати системне нагадування: ${String(error)}`,
              );
            });
            notification.show();
          }
        }
      }, 1000);
      const verify = (event: Electron.IpcMainInvokeEvent) => {
        const window = BrowserWindow.fromWebContents(event.sender);
        if (!window || event.senderFrame !== event.sender.mainFrame)
          throw new Error('Недозволений запит.');
      };
      ipcMain.handle('reading:reminder', (event) => {
        verify(event);
        return pendingReminders[0] ?? null;
      });
      ipcMain.handle('reminders:get', (event) => {
        verify(event);
        return database!.getReminderPreferences();
      });
      ipcMain.handle('reminders:set', (event, input: ReminderPreferences) => {
        verify(event);
        database!.setReminderPreferences(input);
        const session = database!.getActiveReading();
        const elapsed = session
          ? session.accumulatedMs +
            (session.runningSince === null
              ? 0
              : Math.max(0, Date.now() - session.runningSince))
          : 0;
        checkReminders = createReadingReminders(input, elapsed);
        pendingReminders.length = 0;
      });
      ipcMain.handle(
        'reading:dismiss-reminder',
        (event, reminder: ReadingReminder) => {
          verify(event);
          const index = pendingReminders.indexOf(reminder);
          if (index >= 0) pendingReminders.splice(index, 1);
        },
      );
      ipcMain.handle('books:list', (event) => {
        verify(event);
        return database!.listBooks();
      });
      ipcMain.handle('books:current', (event) => {
        verify(event);
        return database!.getCurrentBook();
      });
      ipcMain.handle('notes:list', (event, bookId: number) => {
        verify(event);
        return database!.listBookNotes(bookId);
      });
      ipcMain.handle(
        'notes:add',
        (event, bookId: number, input: NewBookNote) => {
          verify(event);
          return database!.addBookNote(bookId, input);
        },
      );
      ipcMain.handle('books:sessions', (event, bookId: number) => {
        verify(event);
        return database!.listBookSessions(bookId);
      });
      ipcMain.handle('reading:active', (event) => {
        verify(event);
        return database!.getActiveReading();
      });
      ipcMain.handle('reading:cancel', (event) => {
        verify(event);
        database!.cancelReading();
        pendingReminders.length = 0;
      });
      ipcMain.handle(
        'reading:start',
        (event, bookId: number, startPage: number) => {
          verify(event);
          const session = database!.startReading(bookId, startPage);
          checkReminders = createReadingReminders(
            database!.getReminderPreferences(),
          );
          pendingReminders.length = 0;
          return session;
        },
      );
      ipcMain.handle('reading:finish', (event, endPage: number) => {
        verify(event);
        const book = database!.finishReading(endPage);
        pendingReminders.length = 0;
        return book;
      });
      ipcMain.handle('reading:pause', (event) => {
        verify(event);
        return database!.pauseReading();
      });
      ipcMain.handle('reading:resume', (event) => {
        verify(event);
        return database!.resumeReading();
      });
      ipcMain.handle('account:get', (event) => {
        verify(event);
        return database!.getAccount();
      });
      ipcMain.handle('account:create', (event, input: ProfileInput) => {
        verify(event);
        return database!.createProfile(input);
      });
      ipcMain.handle(
        'account:update',
        (
          event,
          input: Parameters<
            ReturnType<typeof openDatabase>['updateProfile']
          >[0],
        ) => {
          verify(event);
          return database!.updateProfile(input);
        },
      );
      ipcMain.handle('settings:theme', (event, theme: Theme) => {
        verify(event);
        database!.setTheme(theme);
      });
      ipcMain.handle('books:add', (event, input: NewBook) => {
        verify(event);
        return database!.addBook(input);
      });
      ipcMain.handle('books:delete', (event, id: number) => {
        verify(event);
        database!.deleteBook(id);
      });
      ipcMain.handle(
        'books:update-details',
        (event, id: number, input: BookDetailsInput) => {
          verify(event);
          return database!.updateBookDetails(id, input);
        },
      );
      ipcMain.handle(
        'books:update-cover',
        (event, id: number, cover: Uint8Array | null) => {
          verify(event);
          return database!.updateBookCover(id, cover);
        },
      );
      ipcMain.handle('calendar:list', (event, start: number, end: number) => {
        verify(event);
        return database!.listCalendarEntries(start, end);
      });
      ipcMain.handle('database:info', (event) => {
        verify(event);
        return database!.info();
      });
      createWindow();
      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
      });
    })
    .catch((error: unknown) => {
      dialog.showErrorBox('Не вдалося запустити ReadingFlow', String(error));
      app.quit();
    });
}
app.on('before-quit', () => {
  if (reminderTimer) clearInterval(reminderTimer);
  database?.checkpointReading();
  database?.close();
  database = undefined;
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
