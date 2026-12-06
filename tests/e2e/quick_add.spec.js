import { test, expect } from '@playwright/test';

// 1.4.0 (QA-7) Quick add in the + menu (docs/quick-add-plan.md, Q1–Q14, A1–A7):
// one typed line → a one-line preview → Save (toast + Undo) or Open in form.
const boot = async (page, { lang = 'en', hide = false } = {}) => {
  await page.goto('/');
  await page.evaluate(({ lang, hide }) => {
    localStorage.clear();
    localStorage.setItem('stackd_v1_setup_done', '1');
    localStorage.setItem('stackd_v1_homeWidgets', '[]');
    localStorage.setItem('stackd_v1_currency', JSON.stringify('EUR'));
    localStorage.setItem('stackd_v1_language', JSON.stringify(lang));
    if (hide) localStorage.setItem('stackd_v1_privacy', JSON.stringify({ hide: true, shake: false }));
    const acc = (id, name, currency) => ({ id, name, type: 'Bank', currency: currency || 'EUR', icon: 'wallet', color: '#0075EB' });
    localStorage.setItem('stackd_v1_accounts', JSON.stringify([acc('a1', 'Main Bank'), acc('a2', 'Revolut'), acc('a3', 'Savings'), acc('a4', 'US Card', 'USD')]));
    localStorage.setItem('stackd_v1_defaultAccountId', JSON.stringify('a1'));
    localStorage.setItem('stackd_v1_transactions', JSON.stringify(['a1', 'a2', 'a3', 'a4'].map((a, i) =>
      ({ id: 'ob' + i, type: 'opening_balance', amount: 500, accountId: a, categoryId: 'cat_balance', date: '2026-01-01', time: '00:00' }))));
  }, { lang, hide });
  await page.reload();
  await page.waitForSelector('#bottom-nav');
  await expect(page.locator('#splash-screen')).toHaveCount(0);
};
const openMenu = async (page) => {
  await page.click('#nav-fab-toggle');
  await expect(page.locator('#nav-fab-toggle')).toHaveAttribute('aria-expanded', 'true');
};
const rows = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('stackd_v1_transactions')).filter(t => t.type !== 'opening_balance'));

test.describe('Quick add (1.4.0)', () => {
  test('the line waits for a tap; the closed menu is out of reach', async ({ page }) => {
    await boot(page);
    // closed: not focusable
    await expect(page.locator('#nav-action-menu')).toHaveAttribute('aria-hidden', 'true');
    await openMenu(page);
    await expect(page.locator('#qa-line')).toBeVisible();
    await expect(page.locator('#qa-line')).not.toBeFocused(); // Q10
    await expect(page.locator('.qa-tiles')).toBeVisible();
    await expect(page.locator('.qa-example')).not.toHaveCount(0);
    // an example fills the preview without opening the keyboard
    await page.locator('.qa-example').first().click();
    await expect(page.locator('.qa-preview')).toBeVisible();
    await expect(page.locator('#qa-line')).not.toBeFocused();
    await expect(page.locator('.qa-tiles')).toBeHidden(); // a typed line hides the tiles
  });

  test('type, preview, Save, toast, Undo', async ({ page }) => {
    await boot(page);
    await openMenu(page);
    await page.fill('#qa-line', '12.50 groceries revolut');
    await expect(page.locator('.qa-type')).toHaveText('Expense');
    await expect(page.locator('.qa-amount')).toHaveText('€12.50');
    await expect(page.locator('.qa-chip').nth(0)).toHaveText('Groceries');
    await expect(page.locator('.qa-chip').nth(1)).toHaveText('Revolut');
    await expect(page.locator('#qa-save')).toHaveAttribute('aria-disabled', 'false');
    await page.click('#qa-save');
    await expect(page.locator('#nav-fab-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#app-toast')).toContainText('Saved — Expense €12.50 · Groceries');
    let saved = await rows(page);
    expect(saved.length).toBe(1);
    expect(saved[0]).toMatchObject({ type: 'expense', amount: 12.5, accountId: 'a2', categoryId: 'cat_groceries' });
    await page.click('.app-toast-action');
    await expect(page.locator('#app-toast')).toContainText('Undone');
    saved = await rows(page);
    expect(saved.length).toBe(0);
  });

  test('no account named → the Default account; a new tag is named in the toast and leaves with Undo', async ({ page }) => {
    await boot(page);
    await openMenu(page);
    await page.fill('#qa-line', 'dinner 80 yesterday #friends');
    await expect(page.locator('.qa-chip').nth(1)).toHaveText('Main Bank · default');
    await expect(page.locator('.qa-chip', { hasText: '#friends · new' })).toBeVisible();
    await expect(page.locator('.qa-guess')).toHaveText('Dining Out, guessed from “dinner”');
    await page.click('#qa-save');
    await expect(page.locator('.app-toast-sub')).toHaveText('New tag #friends created');
    const saved = await rows(page);
    expect(saved[0]).toMatchObject({ accountId: 'a1', categoryId: 'cat_dining', tags: ['friends'], comment: 'Dinner' });
    await page.click('.app-toast-action');
    await expect(page.locator('#app-toast')).toContainText('the new tag were removed');
    expect((await rows(page)).length).toBe(0);
  });

  test('no category understood → pick one of three', async ({ page }) => {
    await boot(page);
    await openMenu(page);
    await page.fill('#qa-line', 'got 50 from mum');
    await expect(page.locator('.qa-type')).toHaveText('Income');
    await expect(page.locator('.qa-chip--missing')).toHaveText('Category?');
    await expect(page.locator('#qa-save')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('.qa-pick')).toHaveCount(3);
    await page.locator('.qa-pick', { hasText: 'Salary' }).click();
    await expect(page.locator('#qa-save')).toHaveAttribute('aria-disabled', 'false');
    await page.click('#qa-save');
    const saved = await rows(page);
    expect(saved[0]).toMatchObject({ type: 'income', amount: 50, categoryId: 'cat_salary', comment: 'Mum' });
  });

  test('a transfer saves both legs; Undo removes both', async ({ page }) => {
    await boot(page);
    await openMenu(page);
    await page.fill('#qa-line', '200 from main bank to savings');
    await expect(page.locator('.qa-type')).toHaveText('Transfer');
    await expect(page.locator('.qa-chip').first()).toHaveText('Main Bank → Savings');
    await page.click('#qa-save');
    let saved = await rows(page);
    expect(saved.length).toBe(2);
    expect(saved.find(t => t.type === 'expense').accountId).toBe('a1');
    expect(saved.find(t => t.type === 'income').accountId).toBe('a3');
    await page.click('.app-toast-action');
    saved = await rows(page);
    expect(saved.length).toBe(0);
  });

  test('the rule cases explain themselves and Open in form carries everything', async ({ page }) => {
    await boot(page);
    await openMenu(page);
    for (const [line, text] of [
      ['coffee 3 and lunch 12', 'One entry at a time'],
      ['taxi 20 tomorrow', 'today or earlier'],
      ['50 from us card to savings', 'Different currencies (USD → EUR)']
    ]) {
      await page.fill('#qa-line', line);
      await expect(page.locator('.qa-rule')).toContainText(text);
      await expect(page.locator('#qa-save')).toHaveAttribute('aria-disabled', 'true');
    }
    await page.fill('#qa-line', 'rent 900 every month #home');
    await expect(page.locator('.qa-rule')).toContainText('Repeating entries');
    await page.click('#qa-open-form');
    await expect(page).toHaveURL(/#add$/);
    await expect(page.locator('#tx-amount')).toHaveValue('900.00');
    await expect(page.locator('#tx-category')).toHaveValue('cat_rent');
    await expect(page.locator('#tx-account')).toHaveValue('a1');
    await expect(page.locator('#tx-is-recurrent')).toBeChecked();
    await expect(page.locator('#tx-recurrence-freq')).toHaveValue('months');
    await expect(page.locator('#router-view .tag-chip[data-tag="home"]')).toHaveCount(1);
    // the filled form counts as changed: its close asks first (Q14)
    await page.click('#router-view a.page-close');
    await expect(page.locator('#active-modal')).toContainText('Discard changes?');
  });

  test('while balances are hidden the toast leaves the amount out (Q13)', async ({ page }) => {
    await boot(page, { hide: true });
    await openMenu(page);
    await page.fill('#qa-line', 'lunch 12 cash');
    await expect(page.locator('.qa-amount')).toHaveText('€12.00'); // what is typed shows
    await page.click('#qa-save');
    await expect(page.locator('#app-toast')).toContainText('Saved — Expense · Dining Out');
    await expect(page.locator('#app-toast')).not.toContainText('12');
  });

  test('Italian: words, decimal comma, the texts', async ({ page }) => {
    await boot(page, { lang: 'it' });
    await openMenu(page);
    await expect(page.locator('.qa-label')).toHaveText('Aggiunta rapida');
    await page.fill('#qa-line', 'spesa 12,50 revolut ieri');
    await expect(page.locator('.qa-type')).toHaveText('Spesa');
    await expect(page.locator('.qa-chip').nth(0)).toHaveText('Groceries');
    await expect(page.locator('.qa-guess')).toContainText('dedotta da “spesa”');
    await page.click('#qa-save');
    await expect(page.locator('#app-toast')).toContainText('Salvato — Spesa');
    const saved = await rows(page);
    expect(saved[0]).toMatchObject({ amount: 12.5, accountId: 'a2', categoryId: 'cat_groceries' });
  });

  test('the menu fits a phone and reflows at 200 % text', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await boot(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await openMenu(page);
    await page.fill('#qa-line', 'dinner 80 yesterday #friends with the team');
    const box = await page.locator('#nav-action-menu').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    const scrollW = await page.locator('.qa-card').evaluate(el => el.scrollWidth - el.clientWidth);
    expect(scrollW).toBeLessThanOrEqual(1);
    await expect(page.locator('#qa-save')).toBeVisible();
  });
});
