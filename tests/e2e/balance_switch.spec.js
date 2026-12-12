import { test, expect } from '@playwright/test';

// 1.4.0 (CU, docs/balance-switch-plan.md): on Analytics, switching Today ↔
// period end counts the big balance, the Net change and the % pill from their
// old values to the new ones in 0.7 s. Reduced motion switches at once.
const boot = async (page) => {
  await page.clock.install({ time: new Date('2026-12-07T10:00:00') });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('stackd_v1_setup_done', '1');
    localStorage.setItem('stackd_v1_homeWidgets', '[]');
    localStorage.setItem('stackd_v1_currency', JSON.stringify('EUR'));
    localStorage.setItem('stackd_v1_language', JSON.stringify('en'));
  });
  await page.reload();
  await page.clock.runFor(3000);
  await page.waitForFunction(() => !!window.Store && !!window.Views && !document.getElementById('splash-screen'));
  await page.evaluate(() => {
    const S = window.Store;
    S.dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 21869.72, openingDate: '2026-11-01' });
    const id = S.getState().accounts[0].id;
    const add = (date, type, amount) => S.dispatch('ADD_TRANSACTION', { accountId: id, date, type, amount, categoryId: type === 'income' ? 'cat_salary' : 'cat_groceries', note: '' });
    add('2026-12-02', 'expense', 300.02);
    for (let d = 10; d <= 28; d++) add(`2026-12-${d}`, d === 25 ? 'income' : 'expense', d === 25 ? 5000 : 70.5);
    S.dispatch('SET_ANALYTICS_BALANCE_MODE', 'today');
    window.Router.navigate('#analytics');
  });
  await page.clock.runFor(500);
  await page.waitForSelector('#analytics-hero-value');
};
const amount = (s) => Number(String(s).replace(/[^0-9.-]/g, ''));
const hero = (page) => page.locator('#analytics-hero-value');

test.describe('Analytics Today ↔ period end counts its figures (1.4.0 CU)', () => {
  test('the figures count to the period-end values and back', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await boot(page);
    await expect(hero(page)).toHaveText('€21,569.70');
    await page.click('#balance-mode-toggle [data-mode="end"]');
    await page.clock.runFor(150);
    const mid = amount(await hero(page).textContent());
    expect(mid).toBeGreaterThan(21569.70);
    expect(mid).toBeLessThan(25300.70);
    await expect(hero(page)).toHaveAttribute('aria-label', '€25,300.70');
    await page.clock.runFor(800);
    await expect(hero(page)).toHaveText('€25,300.70');
    await expect(hero(page)).not.toHaveAttribute('aria-label');
    await expect(page.locator('#analytics-net-value')).toHaveText('+€3,430.98');

    await page.click('#balance-mode-toggle [data-mode="today"]');
    await page.clock.runFor(150);
    const back = amount(await hero(page).textContent());
    expect(back).toBeGreaterThan(21569.70);
    expect(back).toBeLessThan(25300.70);
    await page.clock.runFor(800);
    await expect(hero(page)).toHaveText('€21,569.70');
    await expect(page.locator('#analytics-net-value')).toHaveText('-€300.02');
  });

  test('with reduced motion the figures switch at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page);
    await page.click('#balance-mode-toggle [data-mode="end"]');
    await page.clock.runFor(20);
    await expect(hero(page)).toHaveText('€25,300.70');
    await expect(hero(page)).not.toHaveAttribute('aria-label');
  });
});
