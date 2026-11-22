import { contextBridge, ipcRenderer } from 'electron';
import type { NewBook, ReadingFlowApi } from './shared';

const api: ReadingFlowApi = {
  getReminderPreferences: () => ipcRenderer.invoke('reminders:get'),
  setReminderPreferences: (input) => ipcRenderer.invoke('reminders:set', input),
  getReadingReminder: () => ipcRenderer.invoke('reading:reminder'),
  dismissReadingReminder: (reminder) =>
    ipcRenderer.invoke('reading:dismiss-reminder', reminder),
  getActiveReading: () => ipcRenderer.invoke('reading:active'),
  startReading: (bookId, startPage) =>
    ipcRenderer.invoke('reading:start', bookId, startPage),
  finishReading: (endPage) => ipcRenderer.invoke('reading:finish', endPage),
  cancelReading: () => ipcRenderer.invoke('reading:cancel'),
  pauseReading: () => ipcRenderer.invoke('reading:pause'),
  resumeReading: () => ipcRenderer.invoke('reading:resume'),
  getAccount: () => ipcRenderer.invoke('account:get'),
  createProfile: (input) => ipcRenderer.invoke('account:create', input),
  updateProfile: (input) => ipcRenderer.invoke('account:update', input),
  setTheme: (theme) => ipcRenderer.invoke('settings:theme', theme),
  listBooks: () => ipcRenderer.invoke('books:list'),
  getCurrentBook: () => ipcRenderer.invoke('books:current'),
  listBookNotes: (bookId) => ipcRenderer.invoke('notes:list', bookId),
  addBookNote: (bookId, input) =>
    ipcRenderer.invoke('notes:add', bookId, input),
  listBookSessions: (bookId) => ipcRenderer.invoke('books:sessions', bookId),
  addBook: (book: NewBook) => ipcRenderer.invoke('books:add', book),
  deleteBook: (id) => ipcRenderer.invoke('books:delete', id),
  updateBookDetails: (id, input) =>
    ipcRenderer.invoke('books:update-details', id, input),
  updateBookCover: (id, cover) =>
    ipcRenderer.invoke('books:update-cover', id, cover),
  listCalendarEntries: (start, end) =>
    ipcRenderer.invoke('calendar:list', start, end),
  databaseInfo: () => ipcRenderer.invoke('database:info'),
};
contextBridge.exposeInMainWorld('api', api);
