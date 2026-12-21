import { test, expect } from '@playwright/test';

// 1.5.0 (GL-5, docs/goals-plan.md Phase 5a): the Goals list and one goal's page.
// Goals are seeded through the store (the new-goal flow has its own spec);
// everything after that goes through the screens: Mark paid + Undo, the
// "Mark as not paid" sheet, Pause / Resume, Cancel and Delete.
test.describe('Goals list and goal page', () => {
  const boot = async (page) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('stackd_v1_setup_done', '1');
      localStorage.setItem('stackd_v1_homeWidgets', '[]');
    });
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
    // Two accounts and two goals: Car fund (6 months paid of 12, on track) and
    // New laptop (Sep, Nov, Dec paid, Oct missed: 200 behind). Two active goals
    // need Pro (Q15); the free-plan gates have their own spec.
    await page.evaluate(() => {
      const S = window.Store;
      S.dispatch('SET_PRO', { active: true });
      S.dispatch('ADD_ACCOUNT', { name: 'Main Bank', openingBalance: 4000, openingDate: '2026-01-01' });
      S.dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 6000, openingDate: '2026-01-01', type: 'Savings' });
      const id = n => S.getState().accounts.find(a => a.name === n).id;
      const cur = S._todayYMD().slice(0, 7);
      const months = (from, n, amount) => Array.from({ length: n }, (_, i) => ({ ym: S._goalYmAdd(from, i), amount }));
      S.dispatch('ADD_GOAL', { kind: 'date', name: 'Car fund', icon: 'car', target: 4800, fromAccountId: id('Main Bank'), intoAccountId: id('Savings'), level: 'ok', plan: months(S._goalYmAdd(cur, -5), 12, 400) });
      const car = S.getGoal(S.lastGoalId);
      car.plan.slice(0, 6).forEach(l => S.dispatch('MARK_GOAL_PAID', { goalId: car.id, lineId: l.id }));
      S.dispatch('ADD_GOAL', { kind: 'date', name: 'New laptop', icon: 'laptop', target: 1200, fromAccountId: id('Main Bank'), intoAccountId: id('Savings'), level: 'ok', plan: months(S._goalYmAdd(cur, -3), 6, 200) });
      const lap = S.getGoal(S.lastGoalId);
      [0, 2, 3].forEach(i => S.dispatch('MARK_GOAL_PAID', { goalId: lap.id, lineId: lap.plan[i].id }));
      window.__ids = { car: car.id, lap: lap.id };
    });
    await page.evaluate(() => { window.location.hash = '#goals'; });
    await page.waitForSelector('#goals-list');
  };
  const goalTx = (page) => page.evaluate(() => window.Store.getState().transactions.filter(t => t.goalId).length);

  test('the list: total set aside, a card per goal, ahead / behind in words, the account card', async ({ page }) => {
    await boot(page);
    await expect(page.locator('.goals-sub')).toHaveText('$3,000.00 set aside across 2 goals');
    await expect(page.locator('#goals-tab-active')).toHaveText('Active · 2');
    const car = page.locator('.goal-card', { hasText: 'Car fund' });
    await expect(car).toContainText('$2,400.00 of $4,800.00');
    await expect(car).toContainText('On track');
    await expect(car).toContainText('6-month streak');
    const lap = page.locator('.goal-card', { hasText: 'New laptop' });
    await expect(lap).toContainText('$200.00 behind');
    const acc = page.locator('.goals-account');
    await expect(acc).toContainText('$9,000.00');
    await expect(acc).toContainText('Set aside in goals');
    await expect(acc).toContainText('$6,000.00');
    // the Goals tab stays lit on a goal's own page
    await lap.click();
    await expect(page.locator('#goal-page')).toBeVisible();
    await expect(page.locator('#bottom-nav .nav-item[data-view="goals"]')).toHaveClass(/active/);
  });

  test('Mark paid adds one transfer and catches up; Undo takes it back', async ({ page }) => {
    await boot(page);
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    await expect(page.locator('#goal-status')).toHaveText('$200.00 behind');
    const before = await goalTx(page);
    await page.locator('[data-pay]').first().click(); // the missed month (3 months ago + 1)
    await expect(page.locator('#goal-status')).toHaveText('On track');
    await expect(page.locator('#goal-saved')).toHaveText('$800.00');
    expect(await goalTx(page)).toBe(before + 2); // the two legs of one transfer
    await expect(page.locator('#app-toast')).toContainText('$200.00 marked paid');
    await page.locator('#app-toast .app-toast-action').click();
    await expect(page.locator('#goal-status')).toHaveText('$200.00 behind');
    expect(await goalTx(page)).toBe(before);
  });

  test('a paid month opens a sheet: Keep it changes nothing, Mark as not paid removes the transfer', async ({ page }) => {
    await boot(page);
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    const before = await goalTx(page);
    await page.locator('[data-unpay]').first().click();
    await expect(page.locator('#goal-unpay-sheet')).toContainText('New laptop: $600.00 → $400.00');
    await page.locator('#modal-save-btn').click(); // Keep it
    await expect(page.locator('#active-modal')).toHaveCount(0);
    expect(await goalTx(page)).toBe(before);
    await page.locator('[data-unpay]').first().click();
    await page.locator('#modal-delete-btn').click();
    await expect(page.locator('#goal-saved')).toHaveText('$400.00');
    expect(await goalTx(page)).toBe(before - 2);
    await expect(page.locator('#app-toast')).toContainText('marked as not paid');
  });

  test('Pause removes the months ahead, Resume adds them back from next month', async ({ page }) => {
    await boot(page);
    await page.locator('.goal-card', { hasText: 'Car fund' }).click();
    await page.locator('[data-goal-act="pause"]').click();
    await expect(page.locator('#goal-status')).toHaveText('Paused');
    await expect(page.locator('.goal-line-planned')).toHaveCount(0);
    await expect(page.locator('[data-goal-act="resume"]')).toBeVisible();
    await page.locator('[data-goal-act="resume"]').click();
    await expect(page.locator('#goal-status')).not.toHaveText('Paused');
    const unpaid = await page.evaluate(() => window.Store.getGoal(window.__ids.car).plan.filter(l => !l.paid).length);
    expect(unpaid).toBe(6);
  });

  test('Cancel asks once and keeps what was saved; a cancelled goal moves to Completed and can be deleted', async ({ page }) => {
    await boot(page);
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    const before = await goalTx(page);
    await page.locator('[data-goal-act="cancel"]').click();
    await expect(page.locator('#active-modal')).toContainText('Cancel New laptop?');
    await page.locator('#modal-delete-btn').click();
    await expect(page.locator('#goal-status')).toHaveText('Cancelled');
    expect(await goalTx(page)).toBe(before);
    await page.locator('#goal-page a.page-close').click();
    await expect(page.locator('#goals-tab-done')).toHaveText('Completed · 1');
    await page.locator('#goals-tab-done').click();
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    await page.locator('[data-goal-act="delete"]').click();
    await page.locator('#modal-delete-btn').click();
    await expect(page.locator('#goals-page')).toBeVisible();
    await expect(page.locator('#goals-tab-done')).toHaveText('Completed · 0');
    expect(await goalTx(page)).toBe(before); // its transfers stay in History
  });

  test('paying the last month completes the goal: Done stamp and Completed tab', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const S = window.Store;
      const g = S.getGoal(window.__ids.lap);
      g.plan.filter(l => !l.paid && l.ym !== g.plan[g.plan.length - 1].ym).forEach(l => S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: l.id }));
      window.location.hash = '#goal?id=' + encodeURIComponent(g.id);
    });
    await page.locator('[data-pay]').click();
    await expect(page.locator('.goal-banner')).toContainText('New laptop is done');
    await expect(page.locator('.goal-hero .goal-stamp')).toHaveText('Done');
    await page.locator('#goal-page a.page-close').click();
    await expect(page.locator('#goals-tab-done')).toHaveText('Completed · 1');
  });

  test('History names the goal on its transfer; the edit form links back to the goal', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => { window.location.hash = '#transactions'; });
    const row = page.locator('.tx-item-title-text', { hasText: 'New laptop' }).first();
    await expect(row).toBeVisible();
    // 1.5.0 (GL-8): the row wears the goal's own icon in the goal's colour
    const face = await page.evaluate(() => {
      const g = window.Store.getGoals().find(x => x.name === 'New laptop');
      const el = Array.from(document.querySelectorAll('.swipe-content')).find(r => r.textContent.includes('New laptop'));
      const f = el && el.querySelector('.tx-face-front');
      return f ? { ok: !!f.querySelector('.lucide-laptop, [data-lucide="laptop"]'), color: f.style.color, want: g.color } : null;
    });
    expect(face.ok).toBe(true);
    expect(face.color).not.toBe('');
    await row.click();
    await expect(page.locator('#tx-goal-link')).toContainText('Part of New laptop');
    await page.locator('#tx-goal-link a').click();
    await expect(page.locator('#goal-page')).toContainText('New laptop');
  });

  test('reflows at 200 % text at 360 px: no sideways scroll on the list or the goal page', async ({ page }) => {
    await boot(page);
    await page.setViewportSize({ width: 360, height: 780 });
    const overflow = (sel) => page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return { el: el.scrollWidth - el.clientWidth, doc: document.documentElement.scrollWidth - window.innerWidth };
    }, sel);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(200);
    let o = await overflow('#goals-page');
    expect(o.el).toBeLessThanOrEqual(1);
    expect(o.doc).toBeLessThanOrEqual(1);
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    await page.waitForSelector('#goal-page');
    o = await overflow('#goal-page');
    expect(o.el).toBeLessThanOrEqual(1);
    expect(o.doc).toBeLessThanOrEqual(1);
  });
});
