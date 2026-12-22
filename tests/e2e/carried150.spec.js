import { test, expect } from '@playwright/test';

// 1.5.0 deep test: screens fixed from the 1.3 report (the store side is in
// tests/unit/carried150.test.js, savings goals in tests/unit/goals150.test.js).
test.describe('Fixed from the 1.3 report (1.5.0)', () => {
  const boot = async (page, { language } = {}) => {
    await page.clock.setFixedTime(new Date('2026-12-12T10:00:00'));
    await page.goto('/');
    await page.evaluate((lang) => {
      localStorage.clear();
      localStorage.setItem('stackd_v1_setup_done', '1');
      localStorage.setItem('stackd_v1_currency', '"EUR"');
      localStorage.setItem('stackd_v1_homeWidgets', '[]');
      if (lang) localStorage.setItem('stackd_v1_language', JSON.stringify(lang));
    }, language);
    await page.reload();
    await page.waitForFunction(() => !!window.Store && !!document.querySelector('#bottom-nav'));
    return page.evaluate(() => {
      const S = window.Store;
      S.dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 1000, openingDate: '2026-09-01' });
      S.dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 0, openingDate: '2026-09-01' });
      const id = n => S.getState().accounts.find(a => a.name === n).id;
      S.dispatch('ADD_TRANSACTION', { type: 'expense', amount: 40, accountId: id('Main'), categoryId: 'cat_groceries', date: '2026-12-02' });
      return { main: id('Main'), savings: id('Savings') };
    });
  };
  const go = (page, hash) => page.evaluate(h => window.Router.navigate(h), hash);

  test('BUG-117: day totals of one account add up to its net change', async ({ page }) => {
    const ids = await boot(page);
    await page.evaluate(({ main, savings }) => {
      const S = window.Store;
      S.dispatch('ADD_TRANSFER', { expenseAccountId: main, incomeAccountId: savings, amount: 500, date: '2026-12-02' });
      S.dispatch('ADD_TRANSACTION', { type: 'expense', amount: 45.3, accountId: savings, categoryId: 'cat_groceries', date: '2026-12-02' });
      S.dispatch('UPDATE_FILTERS', { page: 'history', filters: { accounts: [savings] } });
    }, ids);
    await go(page, '#transactions');
    await expect(page.locator('#router-view')).toContainText('+€454.70');
    await expect(page.locator('#router-view')).toContainText('sum: €454.70');
  });

  test('BUG-48: a new currency on an account with amounts is asked once', async ({ page }) => {
    const { main } = await boot(page);
    await go(page, '#edit-account?id=' + main);
    await page.waitForSelector('#edit-acc-name');
    const pick = () => page.evaluate(() => {
      const s = document.getElementById('edit-acc-currency');
      if (![...s.options].some(o => o.value === 'USD')) s.add(new Option('USD', 'USD'));
      s.value = 'USD';
    });
    const saved = () => page.evaluate(id => window.Store.getState().accounts.find(a => a.id === id).currency, main);
    await pick();
    await page.click('#btn-edit-acc-save');
    await expect(page.locator('#active-modal')).toContainText('The 2 amounts on this account stay the same');
    await page.click('#modal-cancel-btn');
    expect(await saved()).toBe('EUR');
    await page.click('#btn-edit-acc-save');
    await page.click('#modal-save-btn');
    await expect.poll(saved).toBe('USD');
  });

  test('BUG-178/155: a half-filled log survives a look at Pro', async ({ page }) => {
    await boot(page);
    await go(page, '#add');
    await page.fill('#tx-amount', '42');
    await page.click('#tx-category');
    await page.click('#csm-add-new');
    await page.click('#pro-lock-cta');
    await expect(page).toHaveURL(/#purchases/);
    await page.click('#purchases-close');
    await expect(page).toHaveURL(/#add/);
    await expect(page.locator('#tx-amount')).toHaveValue('42');
  });

  test('BUG-82: the selection bar fits a 360 px phone in French', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await boot(page, { language: 'fr' });
    await go(page, '#transactions');
    await page.evaluate(() => window.Store.dispatch('TOGGLE_SELECTION_MODE', { active: true }));
    const right = await page.locator('#btn-bulk-delete-header').evaluate(b => b.closest('.contextual-header-bar').getBoundingClientRect().right - b.getBoundingClientRect().right);
    expect(right).toBeGreaterThanOrEqual(0);
  });

  test('BUG-207: a period step keeps the ring on Income', async ({ page }) => {
    await boot(page);
    await go(page, '#analytics');
    const income = page.locator('.category-donut-card .chart-toggle-btn[data-type="income"]');
    await income.click();
    await page.click('#period-prev-analytics');
    await expect(income).toHaveClass(/active/);
  });
});
