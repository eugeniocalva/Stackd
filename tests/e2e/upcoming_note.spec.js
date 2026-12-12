import { test, expect } from '@playwright/test';

// 1.4.0 (UN, docs/upcoming-note-plan.md): Analytics' upcoming-transactions note
// is always two lines — info icon + sentence, then "Upcoming total: ±amount".
const boot = async (page, lang = 'en') => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00'));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.evaluate((lg) => {
    localStorage.clear();
    localStorage.setItem('stackd_v1_setup_done', '1');
    localStorage.setItem('stackd_v1_homeWidgets', '[]');
    localStorage.setItem('stackd_v1_currency', JSON.stringify('EUR'));
    localStorage.setItem('stackd_v1_language', JSON.stringify(lg));
  }, lang);
  await page.reload();
  await page.waitForFunction(() => !!window.Store && !!window.Views && !document.getElementById('splash-screen'));
  await page.evaluate(() => {
    const S = window.Store;
    S.dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 21869.72, openingDate: '2026-11-01' });
    const id = S.getState().accounts[0].id;
    const add = (date, type, amount) => S.dispatch('ADD_TRANSACTION', { accountId: id, date, type, amount, categoryId: type === 'income' ? 'cat_salary' : 'cat_groceries', note: '' });
    add('2026-12-02', 'expense', 300.02);
    for (let d = 10; d <= 28; d++) add(`2026-12-${d}`, d === 25 ? 'income' : 'expense', d === 25 ? 5000 : 70.5);
    window.Router.navigate('#analytics');
  });
  await page.waitForSelector('#analytics-upcoming-note');
};

const lines = (page) => page.evaluate(() => {
  const note = document.getElementById('analytics-upcoming-note');
  const lineH = parseFloat(getComputedStyle(note).lineHeight);
  return [...note.children].map(el => ({ text: el.textContent.trim(), rows: Math.round(el.getBoundingClientRect().height / lineH) }));
});

test.describe('Analytics upcoming note (1.4.0 UN)', () => {
  test('Today and the period end each show the sentence, then the labelled total, one line each', async ({ page }) => {
    await boot(page);
    const note = page.locator('#analytics-upcoming-note');
    await expect(note.locator('.upcoming-note-line [data-lucide="info"], .upcoming-note-line svg.lucide-info')).toHaveCount(1);
    expect(await lines(page)).toEqual([
      { text: 'Excludes 19 upcoming transactions', rows: 1 },
      { text: 'Upcoming total: +€3,731.00', rows: 1 }
    ]);
    await page.click('#balance-mode-toggle [data-mode="end"]');
    await expect(note.locator('.upcoming-note-line')).toHaveText('Includes 19 upcoming transactions');
    // 1.4.0 (CU-3): the period-end figure already holds the total — one line
    await expect(note.locator('.upcoming-note-total')).toHaveCount(0);
  });

  test('Italian: the same two lines in the app language', async ({ page }) => {
    await boot(page, 'it');
    expect((await lines(page)).map(l => l.text)).toEqual(['Esclude 19 movimenti futuri', 'Totale futuro: +€3731,00']);
  });

  test('at 200 % text the amount never splits', async ({ page }) => {
    await boot(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const amt = await page.evaluate(() => {
      const el = document.querySelector('.upcoming-note-amt');
      return el.getClientRects().length;
    });
    expect(amt).toBe(1);
  });
});
