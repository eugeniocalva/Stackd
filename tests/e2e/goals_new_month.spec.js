import { test, expect } from '@playwright/test';

// 1.5.0 (GL-6, docs/goals-plan.md Phase 6): the new-month sheet on Home and the
// Goals section of Smart Insights. The clock is pinned to 3 January 2027; the
// goals were set up in December (createdAt rewritten before the reload).
test.describe('New month on Home and goals in Smart Insights', () => {
  const boot = async (page, opts = {}) => {
    await page.clock.install({ time: new Date(2027, 0, 3, 12, 0, 0) });
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('stackd_v1_setup_done', '1');
      localStorage.setItem('stackd_v1_homeWidgets', '[]');
    });
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
    await page.evaluate((o) => {
      const S = window.Store;
      S.dispatch('SET_PRO', { active: true });
      S.dispatch('ADD_ACCOUNT', { name: 'Main Bank', openingBalance: 3000, openingDate: '2026-06-01' });
      S.dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 6000, openingDate: '2026-06-01', type: 'Savings' });
      const acc = Object.fromEntries(S.getState().accounts.map(a => [a.name, a.id]));
      if (o.noGoals) return;
      const mk = (name, icon, from, n, monthly, paid) => {
        const plan = Array.from({ length: n }, (_, i) => ({ ym: S._goalYmAdd(from, i), amount: monthly }));
        S.dispatch('ADD_GOAL', { kind: 'date', name, icon, target: n * monthly, fromAccountId: acc['Main Bank'], intoAccountId: acc.Savings, level: 'ok', plan });
        const g = S.getGoal(S.lastGoalId);
        paid.forEach(i => S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[i].id }));
      };
      mk('Car fund', 'car', '2026-11', 10, 300, [0, 1, 2]);   // Nov, Dec, Jan paid: on track
      mk('New laptop', 'laptop', '2026-10', 6, 200, [0, 2]);       // Oct + Dec paid, Nov + Jan due: 400 behind
      if (o.hide) S.dispatch('SET_PRIVACY', { hide: true });
      const created = o.thisMonth ? '2027-01-02T10:00:00.000Z' : '2026-12-05T10:00:00.000Z';
      window.StackdDB.save('goals', S.getGoals().map(g => Object.assign({}, g, { createdAt: created })));
    }, opts);
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
  };
  const sheet = (page) => page.locator('#goal-month-sheet');

  test('the first Home of the month shows the goals checked again, once', async ({ page }) => {
    await boot(page);
    await expect(sheet(page)).toBeVisible();
    await expect(page.locator('#modal-title')).toHaveText('January has started');
    await expect(sheet(page)).toContainText('December is over, so your goals were checked again');
    await expect(sheet(page)).toContainText('1 goal needs a look.');
    await expect(sheet(page).locator('.gm-row', { hasText: 'New laptop' })).toContainText('$400.00 behind');
    await expect(sheet(page).locator('.gm-row', { hasText: 'Car fund' })).toContainText('On track');
    await page.locator('#modal-save-btn').click(); // Review goals
    await expect(page.locator('#goals-page')).toBeVisible();
    // not again this month
    await page.evaluate(() => { window.location.hash = '#dashboard'; });
    await page.waitForTimeout(1200);
    await expect(sheet(page)).toHaveCount(0);
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
    await page.waitForTimeout(1200);
    await expect(sheet(page)).toHaveCount(0);
  });

  test('Later closes it for the month', async ({ page }) => {
    await boot(page);
    await expect(sheet(page)).toBeVisible();
    await page.locator('#modal-cancel-btn').click();
    await expect(sheet(page)).toHaveCount(0);
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
    await page.waitForTimeout(1200);
    await expect(sheet(page)).toHaveCount(0);
  });

  test('no sheet without goals, nor for goals set up this month', async ({ page }) => {
    await boot(page, { noGoals: true });
    await page.waitForTimeout(1200);
    await expect(sheet(page)).toHaveCount(0);
    await boot(page, { thisMonth: true });
    await page.waitForTimeout(1200);
    await expect(sheet(page)).toHaveCount(0);
  });

  test('Hidden balances mask its amounts', async ({ page }) => {
    await boot(page, { hide: true });
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('.gm-row', { hasText: 'New laptop' })).toContainText('••••');
    await expect(sheet(page)).not.toContainText('$400.00');
  });

  test('Smart Insights lists the goals: behind first, each opening its goal', async ({ page }) => {
    await boot(page);
    await page.locator('#modal-cancel-btn').click();
    await page.evaluate(() => { window.location.hash = '#insights'; });
    const sec = page.locator('section', { has: page.locator('#insights-sec-goals') });
    await expect(sec.locator('#insights-sec-goals')).toHaveText('Goals');
    const behind = sec.locator('a[data-insight="goalBehind"]');
    await expect(behind).toContainText('New laptop is $400 behind');
    await behind.click();
    await expect(page.locator('#goal-page')).toContainText('New laptop');
    await expect(page.locator('#goal-catch')).toBeVisible(); // the fix lives on the goal page
  });
});
