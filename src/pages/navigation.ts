export type PageId = 'library' | 'calendar' | 'profile';

export const pages: Record<PageId, { title: string }> = {
  library: {
    title: 'Моя бібліотека',
  },
  calendar: {
    title: 'Календар',
  },
  profile: {
    title: 'Мій профіль',
  },
};
