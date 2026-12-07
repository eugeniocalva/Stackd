import { test, expect } from '@playwright/test';

// 1.4.0 (MP, docs/money-pad-plan.md): the calculator pad on money fields.
const boot = async (page, { pad = true, lang = 'en' } = {}) => {
  await page.addInitScript((on) => { window.__STACKD_MONEYPAD__ = on; }, pad);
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
    window.Store.dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 100, openingDate: '2026-01-01' });
    window.Router.navigate('#add');
  });
  await page.waitForSelector('#btn-save-tx');
  await page.selectOption('#tx-category', 'cat_dining');
};
const pad = (page) => page.locator('#money-pad');
const press = async (page, ...ks) => { for (const k of ks) await page.click(`#money-pad [data-k="${k}"]`); };
const savedAmounts = (page) => page.evaluate(() => window.Store.getState().transactions.filter(t => t.type === 'expense').map(t => Math.abs(t.amount)));

test.describe('Money pad (1.4.0 MP)', () => {
  test('two rounds of drinks: 12.50 + 8 × 2 shows its result and Save keeps the sum', async ({ page }) => {
    await boot(page);
    await page.click('#tx-amount');
    await expect(pad(page)).toBeVisible();
    await expect(page.locator('#tx-amount')).toHaveAttribute('inputmode', 'none');
    await press(page, '1', '2', 'dec', '5', '0', '+', '8', '×', '2');
    await expect(page.locator('#tx-amount')).toHaveValue('12.50 + 8 × 2');
    await expect(page.locator('.amount-input-group + .mp-result')).toHaveText('= 28.50');
    await expect(page.locator('#money-pad [data-k="enter"]')).toHaveText('=');
    await page.click('#btn-save-tx');
    await expect(page).toHaveURL(/#transactions$/);
    expect(await savedAmounts(page)).toEqual([28.5]);
    await expect(pad(page)).toBeHidden();
  });

  test('= puts the result in; ✓ closes the pad', async ({ page }) => {
    await boot(page);
    await page.click('#tx-amount');
    await press(page, '(', '4', '+', '6', ')', '÷', '4', 'enter');
    await expect(page.locator('#tx-amount')).toHaveValue('2.50');
    await expect(page.locator('#money-pad [data-k="enter"]')).toHaveText('✓');
    await press(page, 'enter');
    await expect(pad(page)).toBeHidden();
    await expect(page.locator('#tx-amount')).toHaveAttribute('inputmode', 'decimal');
  });

  test('÷ 0 says so and Save is refused', async ({ page }) => {
    await boot(page);
    await page.click('#tx-amount');
    await press(page, '9', '÷', '0');
    await expect(page.locator('.mp-result')).toHaveText("Can't divide by 0");
    await page.click('#btn-save-tx');
    await expect(page).toHaveURL(/#add/);
    expect(await savedAmounts(page)).toEqual([]);
  });

  test('Android Back closes the pad first and keeps the result', async ({ page }) => {
    await boot(page);
    await page.click('#tx-amount');
    await press(page, '3', '+', '4');
    const step = await page.evaluate(() => window.Router.handleBack());
    expect(step).toBe('pad');
    await expect(pad(page)).toBeHidden();
    await expect(page.locator('#tx-amount')).toHaveValue('7');
  });

  test('Italian: the comma key and an Italian sum', async ({ page }) => {
    await boot(page, { lang: 'it' });
    await page.click('#tx-amount');
    await expect(page.locator('#money-pad [data-k="dec"]')).toHaveText(',');
    await press(page, '1', '0', 'dec', '5', '+', '2');
    await expect(page.locator('.mp-result')).toHaveText('= 12,50');
    await page.click('#btn-save-tx');
    await expect(page).toHaveURL(/#transactions$/);
    expect(await savedAmounts(page)).toEqual([12.5]);
  });

  test('on a computer there is no pad: a typed sum shows its result and saves', async ({ page }) => {
    await boot(page, { pad: false });
    await page.click('#tx-amount');
    await page.keyboard.type('20+5*2');
    await expect(pad(page)).toHaveCount(0);
    await expect(page.locator('.mp-result')).toHaveText('= 30');
    await page.click('#btn-save-tx');
    await expect(page).toHaveURL(/#transactions$/);
    expect(await savedAmounts(page)).toEqual([30]);
  });

  test('the Goals limit takes a sum too', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.Router.navigate('#budget'));
    await page.click('.budget-cat-row[data-id="cat_groceries"]');
    await page.waitForSelector('#bdg-amount');
    await page.click('#bdg-amount');
    await press(page, '2', '0', '0', '+', '5', '0');
    await expect(page.locator('#bdg-amount')).toHaveValue('200 + 50');
    await press(page, 'enter');
    await expect(page.locator('#bdg-amount')).toHaveValue('250');
  });
});
