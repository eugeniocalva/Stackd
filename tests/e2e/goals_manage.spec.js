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
      S.dispatch('ADD_ACCOUNT', { name: 'Revolut', openingBalance: 800, openingDate: '2026-01-01' });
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

  test('Mark paid asks where it came from, adds one transfer and catches up; Undo takes it back', async ({ page }) => {
    await boot(page);
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    await expect(page.locator('#goal-status')).toHaveText('$200.00 behind');
    const before = await goalTx(page);
    await page.locator('[data-pay]').first().click(); // the missed month (3 months ago + 1)
    // 1.5.0 (GL-9): the sheet — the account last used first, the month's amount filled in
    await expect(page.locator('#goal-pay-sheet')).toBeVisible();
    await expect(page.locator('#gp-from-0 option:checked')).toHaveText('Main Bank');
    await expect(page.locator('#gp-amt-0')).toHaveValue('200');
    await expect(page.locator('#gp-from-0 option').last()).toHaveText('Already in Savings');
    await page.locator('#modal-save-btn').click();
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

  // 1.5.0 (GL-9, owner 2026-12-21): one month from several accounts; less
  // than the month leaves it part-paid, the rest added later
  test('a month paid from two accounts, part-paid first, then the rest', async ({ page }) => {
    await boot(page);
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    const before = await goalTx(page);
    await page.locator('[data-pay]').first().click();
    await page.locator('#gp-amt-0').fill('120');
    await page.locator('#gp-add').click();
    await expect(page.locator('#gp-from-1 option:checked')).toHaveText('Revolut');
    await page.locator('#gp-amt-1').fill('50');
    await page.locator('#modal-save-btn').click();
    await expect(page.locator('.goal-line--part')).toContainText('$170.00 of $200.00');
    await expect(page.locator('.goal-line--part')).toContainText('Main Bank, Revolut');
    await expect(page.locator('#goal-status')).toHaveText('$30.00 behind');
    expect(await goalTx(page)).toBe(before + 4);
    await page.locator('.goal-line--part [data-pay]').click();
    await expect(page.locator('#goal-pay-sheet')).toContainText('$170.00 is in already. $30.00 is still to pay this month.');
    await expect(page.locator('#gp-from-0 option:checked')).toHaveText('Revolut'); // the account used last
    await expect(page.locator('#gp-amt-0')).toHaveValue('30');
    await page.locator('#modal-save-btn').click();
    await expect(page.locator('#goal-status')).toHaveText('On track');
    await expect(page.locator('.goal-line--part')).toHaveCount(0);
    expect(await goalTx(page)).toBe(before + 6);
    // Mark as not paid takes every payment of the month out
    await page.locator('[data-unpay]').nth(1).click();
    await expect(page.locator('#goal-unpay-sheet li')).toHaveCount(3);
    await page.locator('#modal-delete-btn').click();
    await expect(page.locator('#goal-status')).toHaveText('$200.00 behind');
    expect(await goalTx(page)).toBe(before);
  });

  test('a transfer already in History can count for a month, and only loses the goal when unpaid', async ({ page }) => {
    await boot(page);
    const ref = await page.evaluate(() => {
      const S = window.Store;
      const id = n => S.getState().accounts.find(a => a.name === n).id;
      S.dispatch('ADD_TRANSFER', { amount: 200, expenseAccountId: id('Revolut'), incomeAccountId: id('Savings'), date: S._todayYMD(), note: 'Moved by hand', tags: [] });
      return S._lastTransferRef;
    });
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    const all = () => page.evaluate(() => window.Store.getState().transactions.length);
    const n0 = await all();
    await page.locator('[data-pay]').first().click();
    // GL-10: nothing to empty by hand — the ticked transfer is the payment
    await expect(page.locator('#gp-amt-0')).toHaveValue('200');
    await page.locator(`[data-gp-link="${ref}"]`).check();
    await expect(page.locator('[data-gp-row]')).toHaveCount(0);
    await page.locator('#modal-save-btn').click();
    await expect(page.locator('#goal-status')).toHaveText('On track');
    expect(await all()).toBe(n0); // nothing new in History
    expect(await page.evaluate((r) => window.Store.getState().transactions.filter(t => t.transferRef === r).every(t => t.goalId), ref)).toBe(true);
    await page.locator('[data-unpay]').nth(1).click();
    await expect(page.locator('#goal-unpay-sheet')).toContainText('A transfer you logged yourself stays there');
    await page.locator('#modal-delete-btn').click();
    expect(await all()).toBe(n0);
    expect(await page.evaluate((r) => window.Store.getState().transactions.filter(t => t.transferRef === r).some(t => t.goalId), ref)).toBe(false);
  });

  // GL-10 (owner 2026-12-23): a ticked transfer larger than the month is split
  test('a larger transfer is split: the month is paid, the rest stays plain, and Undo makes it whole', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const S = window.Store;
      const id = n => S.getState().accounts.find(a => a.name === n).id;
      [[1000, 0], [120, -1]].forEach(([amount, d]) => {
        const day = new Date(); day.setDate(day.getDate() + d);
        S.dispatch('ADD_TRANSFER', { amount, expenseAccountId: id('Revolut'), incomeAccountId: id('Savings'), date: S._localYMD(day), note: 'Moved by hand', tags: [] });
      });
    });
    const hand = () => page.evaluate(() => window.Store.getState().transactions.filter(t => t.type === 'expense' && t.comment === 'Moved by hand').map(t => [t.amount, !!t.goalId]).sort((a, b) => b[0] - a[0]));
    const money = () => page.evaluate(() => window.Store.getState().accounts.map(a => Math.round(window.Store.getAccountBalance(a.id) * 100)));
    const m0 = await money();
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    await page.locator('[data-pay]').first().click();
    const from = await page.locator('#gp-from-0').boundingBox();
    const amt = await page.locator('#gp-amt-0').boundingBox();
    expect([amt.y, amt.height]).toEqual([from.y, from.height]);
    const big = page.locator('.gf-src', { hasText: '$1,000.00' }).locator('input');
    const small = page.locator('.gf-src', { hasText: '$120.00' }).locator('input');
    // a smaller one: what is missing is offered, never added by itself
    const y = (await small.boundingBox()).y;
    await small.check();
    expect(Math.abs((await small.boundingBox()).y - y)).toBeLessThan(1);
    await expect(page.locator('#gp-sum')).toContainText('$80.00 is still missing.');
    await expect(page.locator('[data-gp-row]')).toHaveCount(0);
    await page.locator('#gp-add').click();
    await expect(page.locator('[data-gp-amt]')).toHaveValue('80');
    await small.uncheck();
    await expect(page.locator('#gp-sum')).toBeEmpty();
    await expect(page.locator('[data-gp-amt]')).toHaveValue('200');
    await big.check();
    await expect(page.locator('#gp-sum')).toContainText('$800.00 stays a plain transfer.');
    await expect(page.locator('#gp-add')).toBeHidden();
    await expect(small).toBeDisabled();
    await page.locator('#modal-save-btn').click();
    await expect(page.locator('#app-toast')).toContainText('$200.00 marked paid');
    expect(await hand()).toEqual([[800, false], [200, true], [120, false]]);
    expect(await money()).toEqual(m0);
    await page.locator('#app-toast .app-toast-action').click();
    expect(await hand()).toEqual([[1000, false], [120, false]]);
    expect(await money()).toEqual(m0);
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

  // 1.5.0 (GL-9): Cancel goes back to the list (Undo there); a cancelled goal
  // is one short row in Completed, with Restart and Delete
  test('Cancel asks once and goes back to the list; the cancelled goal is a short row that can be deleted', async ({ page }) => {
    await boot(page);
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    const before = await goalTx(page);
    await page.locator('[data-goal-act="cancel"]').click();
    await expect(page.locator('#active-modal')).toContainText('Cancel New laptop?');
    await page.locator('#modal-delete-btn').click();
    await expect(page.locator('#goals-page')).toBeVisible();
    await expect(page.locator('#app-toast')).toContainText('Goal cancelled');
    expect(await goalTx(page)).toBe(before);
    await expect(page.locator('#goals-tab-done')).toHaveText('Completed · 1');
    await page.locator('#goals-tab-done').click();
    const row = page.locator('.goal-row', { hasText: 'New laptop' });
    await expect(row).toContainText('Cancelled · $600.00 saved');
    await expect(page.locator('.goal-card', { hasText: 'New laptop' })).toHaveCount(0);
    await row.click();
    await expect(page.locator('#goal-cancelled-sheet')).toBeVisible();
    await page.locator('#modal-delete-btn').click();
    await expect(page.locator('#goals-tab-done')).toHaveText('Completed · 0');
    expect(await goalTx(page)).toBe(before); // its transfers stay in History
  });

  test('Restart re-plans a cancelled goal from next month through the review card; the free plan asks first', async ({ page }) => {
    await boot(page);
    await page.locator('.goal-card', { hasText: 'New laptop' }).click();
    await page.locator('[data-goal-act="cancel"]').click();
    await page.locator('#modal-delete-btn').click();
    await page.evaluate(() => window.Store.dispatch('SET_PRO', { active: false }));
    await page.locator('#goals-tab-done').click();
    await page.locator('.goal-row', { hasText: 'New laptop' }).click();
    await page.locator('#modal-save-btn').click(); // Restart
    // Car fund is active and the free plan has one: pause it and restart this one
    await expect(page.locator('#goal-resume-sheet')).toBeVisible();
    await expect(page.locator('#goal-swap')).toHaveText('Pause Car fund and restart this one');
    await page.locator('#goal-swap').click();
    await expect(page.locator('#goal-flow h1')).toHaveText('Restart goal');
    await expect(page.locator('#gf-review')).toBeVisible();
    await page.locator('#gf-approve').click();
    await expect(page.locator('#goal-page')).toBeVisible();
    await expect(page.locator('#app-toast')).toContainText('Goal restarted');
    const r = await page.evaluate(() => {
      const S = window.Store;
      const g = S.getGoal(window.__ids.lap);
      const next = S._goalYmAdd(S._todayYMD().slice(0, 7), 1);
      const fresh = g.plan.filter(l => !l.paid);
      return { status: g.status, saved: S.goalProgress(g).saved, rest: fresh.reduce((s, l) => s + l.amount, 0), first: fresh[0].ym, next, car: S.getGoal(window.__ids.car).status };
    });
    expect(r.status).toBe('active');
    expect(r.saved).toBe(600);
    expect(r.rest).toBe(600);
    expect(r.first).toBe(r.next);
    expect(r.car).toBe('paused');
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
    await page.locator('#modal-save-btn').click();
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
    // 1.5.0 (BUG-247): the saved amount stays on one line
    const lines = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('goal-saved')); return new Set([...r.getClientRects()].map(b => Math.round(b.top))).size; });
    expect(lines).toBe(1);
    o = await overflow('#goal-page');
    expect(o.el).toBeLessThanOrEqual(1);
    expect(o.doc).toBeLessThanOrEqual(1);
  });
});
