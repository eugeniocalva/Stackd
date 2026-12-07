import { test, expect } from '@playwright/test';

// 1.2.0 (UX-9, docs/ux-review-1.2-plan.md §C.2/§C.3): the transaction form's
// Tags field opens the category-scoped TagPickerSheet. A tag created there
// lands on the transaction and is linked to the chosen category.
test.describe('Tag picker (1.2.0 UX-9)', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 9, 1, 12, 0, 0) });
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('stackd_v1_setup_done', '1');
      localStorage.setItem('stackd_v1_homeWidgets', '[]');
      localStorage.setItem('stackd_v1_currency', JSON.stringify('EUR'));
    });
    await page.reload();
    await page.waitForSelector('#bottom-nav');
    await page.waitForFunction(() => !!window.Store && !!window.Views && !!window.Components.TagPickerSheet);
    await page.evaluate(() => {
      const S = window.Store;
      S.dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 100, openingDate: '2026-01-01' });
      const acc = S.getState().accounts[0].id;
      S.dispatch('ADD_TRANSACTION', { type: 'expense', amount: 3, accountId: acc, categoryId: 'cat_groceries', date: '2026-09-20', tags: ['milk'] });
      S.dispatch('ADD_TRANSACTION', { type: 'expense', amount: 9, accountId: acc, categoryId: 'cat_dining', date: '2026-09-21', tags: ['pizza'] });
    });
  });

  test('create a tag in the picker, apply, save: the row carries it and the category is linked', async ({ page }) => {
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await page.fill('#tx-amount', '12.40');
    await page.selectOption('#tx-category', { label: 'Groceries' });

    await page.click('#tx-tags-input');
    const sheet = page.locator('#tag-picker-sheet');
    await expect(sheet).toBeVisible();
    // The category's tags first, then the rest.
    await expect(page.locator('#tps-section-category .tps-row')).toHaveText(['#milk']);
    await expect(page.locator('#tps-section-all .tps-row')).toHaveText(['#pizza']);

    await page.fill('#tps-search', 'Weekly Shop');
    await page.click('#tps-create');
    await expect(page.locator('#tps-search')).toHaveValue('');
    await expect(page.locator('#tps-section-category .tps-row[data-tag="weekly shop"]')).toHaveAttribute('aria-checked', 'true');
    await page.click('#tps-section-category .tps-row[data-tag="milk"]');
    await page.click('#tps-apply');
    await expect(sheet).toHaveCount(0);

    await expect(page.locator('#tx-tags-container .tag-chip')).toHaveCount(2);
    await expect(page.locator('#tx-amount')).toHaveValue('12.40'); // the form was not re-rendered

    await page.click('#btn-save-tx');
    await expect(page).toHaveURL(/#transactions$/);
    const out = await page.evaluate(() => {
      const st = window.Store.getState();
      const tx = st.transactions.find(t => Array.isArray(t.tags) && t.tags.includes('weekly shop'));
      return { tags: tx && tx.tags, links: st.tagLinks, stored: JSON.parse(localStorage.getItem('stackd_v1_tagLinks') || '{}') };
    });
    expect(out.tags).toEqual(['weekly shop', 'milk']);
    expect(out.links['weekly shop']).toEqual(['cat_groceries']);
    expect(out.links.milk).toBeUndefined(); // already linked through a saved row
    expect(out.stored['weekly shop']).toEqual(['cat_groceries']);
  });

  // 1.4.0: the "Initial Tag Scope" sheet is gone (owner, 2026-12-07) — a new
  // recurring entry with tags saves at once and every payment carries them.
  test('a new recurring entry with a tag saves without a sheet; every payment is tagged', async ({ page }) => {
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await page.fill('#tx-amount', '9.99');
    await page.selectOption('#tx-category', { label: 'Groceries' });
    await page.click('#tx-tags-input');
    await page.click('#tps-section-category .tps-row[data-tag="milk"]');
    await page.click('#tps-apply');
    await page.locator('#group-recurring .toggle-switch').click();
    await expect(page.locator('#tx-is-recurrent')).toBeChecked();

    await page.click('#btn-save-tx');
    await expect(page).toHaveURL(/#transactions$/);
    await expect(page.locator('#modal-container .modal-backdrop')).toHaveCount(0);
    const out = await page.evaluate(() => {
      const rows = window.Store.getState().transactions.filter(t => t.amount === 9.99 || t.amount === -9.99);
      return { n: rows.length, series: new Set(rows.map(t => t.recurrence && t.recurrence.seriesId)).size, tags: rows.map(t => (t.tags || []).join(',')) };
    });
    expect(out.n).toBeGreaterThan(1);
    expect(out.series).toBe(1);
    expect(new Set(out.tags)).toEqual(new Set(['milk']));
  });

  // 1.4.0 (TP, docs/tag-picker-plan.md): + opens a New tag box; a long press
  // manages a tag without losing what the form already holds.
  test('+ opens the New tag box with the keyboard on its field; Save ticks the new tag', async ({ page }) => {
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await page.selectOption('#tx-category', { label: 'Groceries' });
    await page.click('#tx-tags-input');
    await page.click('#tps-add');
    await expect(page.locator('#tps-new-name')).toBeFocused();
    await expect(page.locator('#tps-new-save')).toBeDisabled();
    await page.keyboard.type('Farmers market');
    await page.click('#tps-new-save');
    await expect(page.locator('.tps-layer')).toHaveCount(0);
    const row = page.locator('#tps-section-category .tps-row[data-tag="farmers market"]');
    await expect(row).toHaveAttribute('aria-checked', 'true');
    await expect(row.locator('.tps-row-new')).toHaveText('New');
    await page.click('#tps-apply');
    await expect(page.locator('#tx-tags-container .tag-chip')).toContainText('farmers market');
  });

  test('a long press opens the menu; Delete asks, removes the tag and keeps the form', async ({ page }) => {
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await page.fill('#tx-amount', '4.20');
    await page.selectOption('#tx-category', { label: 'Groceries' });
    await page.click('#tx-tags-input');
    const milk = page.locator('#tps-section-category .tps-row[data-tag="milk"]');
    // the sheet slides up (a real CSS transition): press only once it rests
    await page.waitForFunction(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('#tag-picker-sheet .tps-content')).transform); return m.m42 === 0; });
    const box = await milk.boundingBox();
    await page.mouse.move(box.x + 40, box.y + box.height / 2);
    await page.mouse.down();
    await page.clock.runFor(600); // the spec's clock is installed: time moves only when told
    await page.mouse.up();
    await expect(page.locator('.tps-menu')).toBeVisible();
    await expect(milk).toHaveAttribute('aria-checked', 'false'); // the release did not tick it
    await expect(page.locator('.tps-menu-item')).toHaveText(['Edit', 'Remove from Groceries', 'Delete']);
    await page.click('.tps-menu-item[data-act="delete"]');
    await expect(page.locator('#tps-del-body')).toHaveText('It is removed from 1 transaction. The transaction stays.');
    await page.click('#tps-del-yes');
    await expect(milk).toHaveCount(0);
    await page.click('#tps-close');
    await expect(page.locator('#tx-amount')).toHaveValue('4.20'); // the form was not re-rendered
    const left = await page.evaluate(() => window.Store.getAllUniqueTags());
    expect(left).not.toContain('milk');
  });

  test('Edit from the menu renames the tag the entry already holds', async ({ page }) => {
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await page.fill('#tx-amount', '2');
    await page.selectOption('#tx-category', { label: 'Groceries' });
    await page.click('#tx-tags-input');
    await page.click('#tps-section-category .tps-row[data-tag="milk"]');
    await page.click('#tps-apply');
    await page.click('#tx-tags-input');
    await page.locator('#tps-section-category .tps-row[data-tag="milk"]').click({ button: 'right' });
    await page.click('.tps-menu-item[data-act="edit"]');
    await page.fill('#tag-name', 'dairy');
    await page.click('#tes-save');
    await page.click('#tes-confirm');
    await expect(page.locator('#tps-section-category .tps-row[data-tag="dairy"]')).toHaveAttribute('aria-checked', 'true');
    await page.click('#tps-close'); // even without ✓ the form follows the rename
    await expect(page.locator('#tx-tags-container .tag-chip')).toHaveCount(1);
    await expect(page.locator('#tx-tags-container .tag-chip')).toContainText('dairy');
    await expect(page.locator('#tx-amount')).toHaveValue('2');
    await page.click('#btn-save-tx');
    await expect(page).toHaveURL(/#transactions$/);
    const tags = await page.evaluate(() => window.Store.getState().transactions.filter(t => t.amount === 2 || t.amount === -2).map(t => t.tags));
    expect(tags).toEqual([['dairy']]);
  });

  test('closing the picker changes nothing', async ({ page }) => {
    await page.evaluate(() => window.Router.navigate('#add'));
    await page.waitForSelector('#btn-save-tx');
    await page.click('#tx-tags-input');
    await expect(page.locator('#tag-picker-sheet')).toBeVisible();
    await page.fill('#tps-search', 'never');
    await page.click('#tps-create');
    await page.click('#tps-close');
    await expect(page.locator('#tag-picker-sheet')).toHaveCount(0);
    await expect(page.locator('#tx-tags-container .tag-chip')).toHaveCount(0);
    const links = await page.evaluate(() => window.Store.getState().tagLinks);
    expect(links).toEqual({});
  });
});
