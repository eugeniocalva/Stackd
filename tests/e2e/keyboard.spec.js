import { test, expect } from '@playwright/test';

// 1.4.0 (KB, docs/keyboard-plan.md): the keyboard stays out of the way.
const boot = async (page, theme = 'light') => {
  await page.goto('/');
  await page.evaluate((th) => {
    localStorage.clear();
    localStorage.setItem('stackd_v1_setup_done', '1');
    localStorage.setItem('stackd_v1_homeWidgets', '[]');
    localStorage.setItem('stackd_v1_currency', JSON.stringify('EUR'));
    localStorage.setItem('stackd_v1_theme', JSON.stringify(th));
  }, theme);
  await page.reload();
  await page.waitForFunction(() => !!window.Store && !!window.Views && !document.getElementById('splash-screen'));
  await page.evaluate(() => window.Store.dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 100, openingDate: '2026-01-01' }));
};
const focused = (page) => page.evaluate(() => document.activeElement && document.activeElement.id);

test.describe('Keyboard out of the way (1.4.0 KB)', () => {
  test('New log still focuses the amount; opening Category closes the keyboard and the list reaches its end', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await expect.poll(() => focused(page)).toBe('tx-amount'); // K1: kept
    await page.click('#tx-category');
    await expect(page.locator('#category-selection-modal')).toBeVisible();
    await expect.poll(() => focused(page)).not.toBe('tx-amount');
    const last = page.locator('#csm-category-list > *').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });

  test('the Tags picker closes the keyboard too; its own search raises it only on a tap', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await page.focus('#tx-comment');
    await page.click('#tx-tags-input');
    await expect(page.locator('#tag-picker-sheet')).toBeVisible();
    await expect.poll(() => focused(page)).not.toBe('tx-comment');
    await page.click('#tps-search');
    await expect.poll(() => focused(page)).toBe('tps-search');
  });

  test('the keyboard follows the app theme, not the phone', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await boot(page, 'light');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
    await page.evaluate(() => window.Store.dispatch('SET_THEME', 'dark'));
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
  });
});

test.describe('Keyboard on a touch screen (1.4.0 KB-2)', () => {
  test.use({ hasTouch: true });
  test('a tap outside any control closes it; a tap on a control still lands', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await expect.poll(() => focused(page)).toBe('tx-amount');
    // a tap on a label-free, control-free spot of the form
    const box = await page.locator('.form-group').first().boundingBox();
    await page.touchscreen.tap(box.x + box.width - 4, box.y + 2);
    await expect.poll(() => focused(page)).not.toBe('tx-amount');
    await page.focus('#tx-comment');
    const toggle = page.locator('#group-recurring .toggle-switch');
    const t = await toggle.boundingBox();
    await page.touchscreen.tap(t.x + t.width / 2, t.y + t.height / 2);
    // the control's own tap lands (the keyboard was not pulled away under it)
    await expect(page.locator('#tx-is-recurrent')).toBeChecked();
  });
});
