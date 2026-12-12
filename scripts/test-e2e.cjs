const { _electron: electron, expect } = require('playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');

test(
  'Electron UI: create profile and book, pause/resume/save, history/calendar and restart',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'readingflow-e2e-'),
    );
    let app;
    const errors = [];
    const launch = async () => {
      app = await electron.launch({
        args: [path.resolve('.vite/e2e/build/main.cjs')],
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: undefined,
          READINGFLOW_DATABASE: path.join(directory, 'test.db'),
          READINGFLOW_USER_DATA: directory,
          READINGFLOW_DISABLE_GPU: '1',
        },
        timeout: 30000,
      });
      const page = await app.firstWindow();
      page.on('pageerror', (error) => errors.push(String(error)));
      return page;
    };
    try {
      let page = await launch();
      await page.getByLabel('Як тебе звати?').fill('E2E Reader');
      await page.getByRole('button', { name: /Створити профіль/ }).click();
      await expect(
        page.getByRole('heading', { name: 'Моя бібліотека' }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: '+ Додати книгу', exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Назва', { exact: true }).fill('E2E Book');
      await dialog.getByLabel('Сторінок', { exact: true }).fill('100');
      await dialog.getByRole('button', { name: 'Зберегти книгу' }).click();
      await expect(
        page.getByRole('heading', { name: 'E2E Book' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Читати', exact: true }).click();
      await page.getByLabel('Початкова сторінка').fill('1');
      await page
        .getByRole('button', { name: 'Почати читання', exact: true })
        .click();
      await expect(page.getByRole('timer')).toBeVisible();
      await page.getByRole('button', { name: 'Пауза', exact: true }).click();
      await expect(
        page.getByText('Сесія на паузі.', { exact: false }),
      ).toBeVisible();
      const paused = await page.getByRole('timer').textContent();
      await new Promise((resolve) => setTimeout(resolve, 1100));
      assert.equal(await page.getByRole('timer').textContent(), paused);
      await page
        .getByRole('button', { name: 'Продовжити читання', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Завершити читання', exact: true })
        .click();
      await page.getByLabel('На якій сторінці ти зупинився?').fill('5');
      await page
        .getByRole('button', { name: 'Зберегти сесію', exact: true })
        .click();
      await expect(page.getByRole('timer')).toHaveCount(0);
      await page
        .getByRole('button', { name: 'Історія читання', exact: true })
        .click();
      await expect(page.getByText(/Сторінки 1–5/)).toBeVisible();
      await page.getByRole('button', { name: 'Календар', exact: true }).click();
      await expect(
        page.getByRole('heading', { name: 'Календар', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText('E2E Book', { exact: true }).first(),
      ).toBeVisible();
      await app.close();
      app = undefined;
      page = await launch();
      await page.getByRole('button', { name: 'Увійти', exact: true }).click();
      await expect(
        page.getByRole('heading', { name: 'E2E Book' }),
      ).toBeVisible();
      assert.deepEqual(errors, []);
    } finally {
      if (app) await app.close();
      fs.rmSync(directory, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    }
  },
);
