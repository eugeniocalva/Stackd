import { test, expect } from '@playwright/test';

// 1.4.0 (GR, docs/goals-rows-plan.md): Goals rows have no small ring; a 24 px
// bar carries the usage % inside its fill, today's tick sits on the bar in the
// current month only, and rollover budgets wear ↻ + a "carried over" line.
const boot = async (page) => {
  await page.clock.setFixedTime(new Date('2026-12-13T10:00:00'));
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
  await page.waitForFunction(() => !!window.Store && !!window.Views && !document.getElementById('splash-screen'));
  await page.evaluate(() => {
    const S = window.Store;
    S.dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 5000, openingDate: '2026-10-01' });
    const id = S.getState().accounts[0].id;
    const tx = (date, c, a) => S.dispatch('ADD_TRANSACTION', { accountId: id, date, type: 'expense', amount: a, categoryId: c, note: '' });
    tx('2026-11-10', 'cat_dining', 200);
    tx('2026-12-05', 'cat_dining', 90);
    tx('2026-12-04', 'cat_groceries', 280);
    tx('2026-12-02', 'cat_entertainment', 19);
    tx('2026-12-08', 'cat_transport', 140);
    const save = (categoryId, amount, startDate, isCumulative) => S.dispatch('SAVE_BUDGET', { categoryId, amount, startDate, endDate: null, isCumulative });
    save('cat_dining', 275, '2026-11', true);
    save('cat_groceries', 450, '2026-11', false);
    save('cat_entertainment', 45, '2026-11', false);
    save('cat_health', 100, '2026-12', true);
    save('cat_transport', 120, '2026-11', false);
    window.Router.navigate('#budget');
  });
  await page.waitForSelector('.budget-cat-row .bdg-bar');
};

// label / fill / tick boxes of one row, in px from the bar's left edge
const geometry = (page, id) => page.evaluate((id) => {
  const bar = document.querySelector(`.budget-cat-row[data-id="${id}"] .bdg-bar`);
  const b = bar.getBoundingClientRect();
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left - b.left, r: r.right - b.left }; };
  const label = bar.querySelector('.bdg-bar-label');
  return {
    height: b.height,
    fill: box(bar.querySelector('.bdg-bar-fill')),
    label: box(label),
    text: label ? label.textContent : null,
    outside: label ? label.classList.contains('is-outside') : null,
    tick: box(bar.querySelector('.bdg-bar-today'))
  };
}, id);

test.describe('Goals rows (1.4.0 GR)', () => {
  test('no row ring; the % sits inside the fill, clear of today\'s tick, or outside a short fill', async ({ page }) => {
    await boot(page);
    await expect(page.locator('.budget-row-ring, .budget-row-ring-wrap')).toHaveCount(0);

    // Groceries 62%: inside, at the fill's right end, right of the tick (13/31 = 42%)
    const g = await geometry(page, 'cat_groceries');
    expect(g.height).toBe(24);
    expect(g.text).toBe('62%');
    expect(g.outside).toBe(false);
    expect(g.label.r).toBeLessThanOrEqual(g.fill.r - 6);
    expect(g.label.l).toBeGreaterThan(g.tick.r);

    // Entertainment 42%: the fill ends at the tick, so the label sits left of it
    const e = await geometry(page, 'cat_entertainment');
    expect(e.text).toBe('42%');
    expect(e.outside).toBe(false);
    expect(e.label.r).toBeLessThan(e.tick.l);
    expect(e.label.l).toBeGreaterThanOrEqual(e.fill.l);

    // Health 0%: outside, in the secondary colour
    const h = await geometry(page, 'cat_health');
    expect(h.text).toBe('0%');
    expect(h.outside).toBe(true);

    // the tick sits at 13 Dec of 31 days
    const bw = await page.locator('.budget-cat-row[data-id="cat_groceries"] .bdg-bar').evaluate(el => el.clientWidth);
    expect(Math.abs((g.tick.l + g.tick.r) / 2 - bw * 13 / 31)).toBeLessThan(1.5);

    // Transport 117%: full red bar, label inside
    const t = await geometry(page, 'cat_transport');
    expect(t.text).toBe('117%');
    expect(t.outside).toBe(false);
  });

  test('rollover rows wear ↻ and a carried line; monthly rows have neither', async ({ page }) => {
    await boot(page);
    const dining = page.locator('.budget-cat-row[data-id="cat_dining"]');
    await expect(dining.locator('.bdg-rollover-icon')).toHaveCount(1);
    await expect(dining.locator('.bdg-rollover-line')).toHaveText('€275.00 + €75.00 carried over');
    const health = page.locator('.budget-cat-row[data-id="cat_health"]');
    await expect(health.locator('.bdg-rollover-line')).toHaveText('Rollover · nothing carried yet');
    const groceries = page.locator('.budget-cat-row[data-id="cat_groceries"]');
    await expect(groceries.locator('.bdg-rollover-icon, .bdg-rollover-line')).toHaveCount(0);
  });

  test('another month has no tick', async ({ page }) => {
    await boot(page);
    await page.click('#bdg-prev-month');
    await expect(page.locator('#bdg-month-picker-btn')).toContainText('November');
    await expect(page.locator('.bdg-bar')).not.toHaveCount(0);
    await expect(page.locator('.bdg-bar-today')).toHaveCount(0);
  });
});
