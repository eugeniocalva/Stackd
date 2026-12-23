import { test, expect } from '@playwright/test';

// 1.5.0 (GL-5c, docs/goals-plan.md Phase 5): what the Goals screens suggest —
// last month's budget leftover and irregular income, catch-up, the monthly
// re-check — and the free plan's one active goal (Q10 / Q15). Every change is
// shown before Confirm and keeps Undo. The clock is pinned to 18 December 2026.
// Ledger: Main Bank + Savings, recurring salary 3,850, rent 1,100 and utilities
// 312 since July; Sep–Nov flexible spending (groceries 420, dining 260,
// transport 180, shopping 340); a 750 invoice on 25 November. Room to save 1,238.
test.describe('Goals suggestions and the free plan', () => {
  const boot = async (page, setup) => {
    await page.clock.install({ time: new Date(2026, 11, 18, 12, 0, 0) });
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('stackd_v1_setup_done', '1');
      localStorage.setItem('stackd_v1_homeWidgets', '[]');
    });
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
    await page.evaluate(() => {
      const S = window.Store;
      S.dispatch('ADD_ACCOUNT', { name: 'Main Bank', openingBalance: 3000, openingDate: '2026-06-01' });
      S.dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 6000, openingDate: '2026-06-01', type: 'Savings' });
      const a = S.getState().accounts.find(x => x.name === 'Main Bank').id;
      const tx = S.getState().transactions.slice();
      const row = (type, amount, categoryId, date, comment, recurrence) => tx.push(Object.assign({
        id: window.StackdDB.generateId(), type, amount, accountId: a, categoryId, date, isPaid: true,
        comment: comment || '', tags: [], time: '09:00:00', createdAt: '2026-06-01T09:00:00.000Z'
      }, recurrence ? { recurrence } : {}));
      const months = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
      const series = (type, amount, cat, day) => {
        const seriesId = window.StackdDB.generateId();
        // 1.5.0 (GL-9): the series run on into next year, as the app materializes them
        months.concat(['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'])
          .forEach(m => row(type, amount, cat, `${m}-${day}`, '', { seriesId, frequency: 'months', interval: 1, startDate: `2026-07-${day}`, endDate: `2027-06-${day}`, anchorDay: Number(day) }));
      };
      series('income', 3850, 'cat_salary', '01');
      series('expense', 1100, 'cat_rent', '02');
      series('expense', 312, 'cat_utilities', '05');
      ['2026-09', '2026-10', '2026-11'].forEach(m => [['cat_groceries', 420], ['cat_dining', 260], ['cat_transport', 180], ['cat_shopping', 340]]
        .forEach(([c, v]) => row('expense', v, c, `${m}-12`)));
      row('income', 750, 'cat_other_income', '2026-11-25', 'Invoice');
      window.StackdDB.save('transactions', tx);
    });
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
    await page.evaluate(setup || (() => {}));
    await page.evaluate(() => { window.location.hash = '#goals'; });
    await page.waitForSelector('#goals-page');
  };
  const ids = (page) => page.evaluate(() => Object.fromEntries(window.Store.getState().accounts.map(a => [a.name, a.id])));
  // a goal straight through the store: n months of `monthly` from January 2027
  const addGoal = (page, o) => page.evaluate((o) => {
    const S = window.Store;
    const acc = Object.fromEntries(S.getState().accounts.map(a => [a.name, a.id]));
    const plan = Array.from({ length: o.n }, (_, i) => ({ ym: S._goalYmAdd(o.from || '2027-01', i), amount: o.monthly }));
    S.dispatch('ADD_GOAL', { kind: 'date', name: o.name, icon: o.icon || 'goal', target: o.monthly * o.n, fromAccountId: acc['Main Bank'], intoAccountId: acc.Savings, level: o.level || 'ok', plan });
    if (o.paid) { const g = S.getGoal(S.lastGoalId); o.paid.forEach(i => S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[i].id })); }
    if (o.pause) S.dispatch('PAUSE_GOAL', { goalId: S.lastGoalId });
    return S.lastGoalId;
  }, o);
  const open = async (page, id) => { await page.evaluate((id) => { window.location.hash = '#goal?id=' + encodeURIComponent(id); }, id); await page.waitForSelector('#goal-page'); };

  test('free plan: a second active goal shows the Pro lock; pausing the first frees the slot', async ({ page }) => {
    await boot(page);
    const id = await addGoal(page, { name: 'Car fund', n: 10, monthly: 300 });
    await page.evaluate(() => { window.location.hash = '#goals'; });
    await page.locator('#btn-goal-new').click();
    await expect(page.locator('#pro-locked')).toBeVisible();
    await expect(page.locator('#pro-locked')).toContainText('One active goal on the free plan');
    await page.locator('#pro-locked-back').click();
    await open(page, id);
    await page.locator('[data-goal-act="pause"]').click();
    await page.evaluate(() => { window.location.hash = '#goal-new'; });
    await expect(page.locator('#gf-text')).toBeVisible();
  });

  test('free plan: resuming while another goal is active offers Pro or a swap; Undo swaps back', async ({ page }) => {
    await boot(page);
    const paused = await addGoal(page, { name: 'New laptop', n: 6, monthly: 200, pause: true });
    await addGoal(page, { name: 'Car fund', n: 10, monthly: 300 });
    await open(page, paused);
    await page.locator('[data-goal-act="resume"]').click();
    await expect(page.locator('#goal-resume-sheet')).toContainText('Car fund is active now');
    await expect(page.locator('#modal-save-btn')).toHaveText("See Stack'd Pro");
    await page.locator('#goal-swap').click();
    await expect(page.locator('#goal-status')).not.toHaveText('Paused');
    const st = () => page.evaluate(() => window.Store.getGoals().map(g => g.name + ':' + g.status).sort().join(','));
    expect(await st()).toBe('Car fund:paused,New laptop:active');
    await page.locator('#app-toast .app-toast-action').click();
    expect(await st()).toBe('Car fund:active,New laptop:paused');
  });

  test('catch-up: see the change, Confirm spreads the missed month, Undo puts it back', async ({ page }) => {
    await boot(page, () => window.Store.dispatch('SET_PRO', { active: true }));
    // Oct, Nov, Dec, Jan, Feb at 200: Oct missed, Nov + Dec paid
    const id = await addGoal(page, { name: 'New laptop', n: 5, monthly: 200, from: '2026-10', paid: [1, 2] });
    await open(page, id);
    await expect(page.locator('#goal-status')).toHaveText('$200.00 behind');
    await expect(page.locator('#goal-catch')).toContainText('Spread it over the 2 months left?');
    await page.locator('[data-gv-see="catch"]').click();
    await expect(page.locator('#goal-catch .goal-change')).toContainText('$200.00 → $300.00');
    await expect(page.locator('#goal-catch')).toContainText('New plans get $100.00 a month less room to save.');
    await page.locator('[data-gv-confirm="catch"]').click();
    await expect(page.locator('#goal-status')).toHaveText('On track');
    await expect(page.locator('#goal-catch')).toHaveCount(0);
    await page.locator('#app-toast .app-toast-action').click();
    await expect(page.locator('#goal-status')).toHaveText('$200.00 behind');
  });

  test('monthly re-check: a goal that got worse offers Move, Lower or Keep, each previewed', async ({ page }) => {
    await boot(page);
    // 1,200 a month leaves 38 of the 1,238 room: At risk, set up as Comfortable
    const id = await addGoal(page, { name: 'Car fund', n: 4, monthly: 1200, level: 'ok' });
    await open(page, id);
    await expect(page.locator('#goal-recheck')).toContainText('Car fund is now At risk');
    await expect(page.locator('#goal-recheck')).toContainText('It was Comfortable when you set it up.');
    await page.locator('[data-gv-pick="keep"]').click();
    await expect(page.locator('#goal-recheck')).toContainText('flagged again only if it gets worse');
    await page.locator('[data-gv-pick="move"]').click();
    await expect(page.locator('#goal-recheck .goal-change')).toContainText('Each month: $1,200.00 →');
    await expect(page.locator('#goal-recheck .goal-level')).toHaveText('Comfortable');
    await page.locator('[data-gv-confirm="move"]').click();
    await expect(page.locator('#goal-recheck')).toHaveCount(0);
    const g = await page.evaluate((id) => { const x = window.Store.getGoal(id); return [x.level, x.target, x.plan.filter(l => !l.paid).length]; }, id);
    expect(g[0]).toBe('ok');
    expect(g[1]).toBe(4800);
    expect(g[2]).toBeGreaterThan(4);
    await page.locator('#app-toast .app-toast-action').click();
    await expect(page.locator('#goal-recheck')).toBeVisible();
  });

  test('last month: the budget leftover and irregular income go to a goal with a preview and Undo', async ({ page }) => {
    await boot(page, () => {
      window.Store.dispatch('SAVE_BUDGET', { categoryId: 'cat_groceries', amount: 500 });
      window.Store.dispatch('SAVE_BUDGET', { categoryId: 'cat_dining', amount: 264 });
    });
    const id = await addGoal(page, { name: 'Summer holiday', icon: 'plane', n: 8, monthly: 375 });
    await page.evaluate(() => { window.location.hash = '#goals'; });
    const lo = page.locator('#goal-sugg-leftover');
    // GL-10: one small row until it is tapped
    await expect(lo).toContainText('$84.00 under your budgets');
    await expect(lo.locator('[data-sg-see]')).toHaveCount(0);
    expect((await lo.boundingBox()).height).toBeLessThan(90);
    await lo.locator('.goal-sugg-toggle').click();
    await expect(lo.locator('.goal-sugg-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(lo.locator('.goal-sugg-toggle')).toBeFocused();
    await expect(page.locator('#goal-sugg-irregular [data-sg-see]')).toHaveCount(0);
    await expect(lo).toContainText('You stayed $84.00 under your budgets in November 2026.');
    await lo.locator('summary').click();
    await expect(lo).toContainText('Only a month that has ended counts');
    await lo.locator('[data-sg-see]').click();
    await expect(lo.locator('.goal-change')).toContainText('$0.00 → $84.00');
    await expect(lo).toContainText('One transfer of $84.00 from Main Bank to Savings, dated today.');
    await lo.locator('[data-sg-confirm]').click();
    await expect(page.locator('#goal-sugg-leftover')).toHaveCount(0);
    await expect(page.locator('.goal-card', { hasText: 'Summer holiday' })).toContainText('$84.00 of $3,000.00');
    const legs = await page.evaluate((id) => window.Store.getState().transactions.filter(t => t.goalId === id).length, id);
    expect(legs).toBe(2);
    await page.locator('#app-toast .app-toast-action').click();
    await expect(page.locator('#goal-sugg-leftover')).toBeVisible();
    await expect(page.locator('.goal-card', { hasText: 'Summer holiday' })).toContainText('$0.00 of $3,000.00');
    // irregular income: Half, then Not now hides it for this month
    const ir = page.locator('#goal-sugg-irregular');
    await expect(ir).toContainText('$750.00 of irregular income');
    await ir.locator('.goal-sugg-toggle').click();
    await expect(ir).toContainText('In November 2026, $750.00 of irregular income came in.');
    await ir.getByRole('button', { name: 'Half · $375.00' }).click();
    await ir.locator('[data-sg-see]').click();
    await expect(page.locator('#goal-sugg-irregular .goal-change')).toContainText('$0.00 → $375.00');
    await page.locator('#goal-sugg-irregular [data-sg-close]').click();
    // closed again by its header, and small again on the next visit
    await ir.locator('.goal-sugg-toggle').click();
    await expect(ir.locator('[data-sg-dismiss]')).toHaveCount(0);
    await ir.locator('.goal-sugg-toggle').click();
    await page.evaluate(() => { window.location.hash = '#settings'; });
    await expect(page.locator('#goals-page')).toHaveCount(0);
    await page.evaluate(() => { window.location.hash = '#goals'; });
    await expect(ir.locator('.goal-sugg-toggle')).toHaveAttribute('aria-expanded', 'false');
    await ir.locator('.goal-sugg-toggle').click();
    await page.locator('#goal-sugg-irregular [data-sg-dismiss]').click();
    await expect(page.locator('#goal-sugg-irregular')).toHaveCount(0);
  });
});
