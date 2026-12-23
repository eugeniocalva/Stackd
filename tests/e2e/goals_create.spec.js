import { test, expect } from '@playwright/test';

// 1.5.0 (GL-5b, docs/goals-plan.md Phase 5): the new-goal flow. The clock is
// pinned to 18 December 2026; the ledger holds Main Bank + Savings, a recurring
// salary (3,850), rent (1,100) and utilities (312) since July, and three months
// of flexible spending with one car repair (a one-off) and one invoice
// (irregular income). Typical month: in 3,850, fixed 1,412, flexible 1,200,
// room to save 1,238.
test.describe('New goal flow', () => {
  const boot = async (page, opts = {}) => {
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
    await page.evaluate((o) => {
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
      if (!o.noSalary) series('income', 3850, 'cat_salary', '01');
      else months.forEach(m => row('income', 3850, 'cat_salary', `${m}-01`));
      series('expense', 1100, 'cat_rent', '02');
      series('expense', 312, 'cat_utilities', '05');
      ['2026-09', '2026-10', '2026-11'].forEach(m => [['cat_groceries', 420], ['cat_dining', 260], ['cat_transport', 180], ['cat_shopping', 340]]
        .forEach(([c, v]) => row('expense', v, c, `${m}-12`)));
      row('expense', 480, 'cat_transport', '2026-10-20', 'Car repair');
      row('income', 600, 'cat_other_income', '2026-10-25', 'Invoice');
      window.StackdDB.save('transactions', tx);
    }, opts);
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
    await page.evaluate(() => { window.location.hash = '#goals'; });
    await page.locator('#btn-goal-new').click();
    await expect(page.locator('#goal-flow')).toBeVisible();
  };
  const goalTx = (page) => page.evaluate(() => window.Store.getState().transactions.filter(t => t.goalId).length);

  test('one line, the missing pieces as chips, the plan, review and Approve', async ({ page }) => {
    await boot(page);
    await page.locator('[data-gf-ex="0"]').click(); // $3,000 for a holiday next summer
    await expect(page.locator('#gf-read')).toContainText('$3,000.00');
    await expect(page.locator('#gf-read')).toContainText('Summer holiday');
    // a season leaves the month to pick
    await expect(page.locator('#gf-q')).toContainText('Which one?');
    await page.getByRole('button', { name: 'August 2027' }).click();
    // Savings-type accounts come first
    await expect(page.locator('[data-gf-into]').first()).toHaveText('Savings');
    await page.locator('[data-gf-into]').first().click();
    await expect(page.locator('#gf-typical')).toContainText('income that repeats or arrives every month');
    await expect(page.locator('#gf-room')).toHaveText('$1,238.00');
    await expect(page.locator('#gf-monthly')).toHaveText('$375.00 a month for 8 months');
    await expect(page.locator('#gf-suggested .goal-level')).toHaveText('Comfortable');
    // Why this number: the one-off and the irregular income it left out
    await page.locator('#gf-why summary').click();
    await expect(page.locator('#gf-why')).toContainText('Car repair');
    await expect(page.locator('#gf-why')).toContainText('irregular income, about $200.00 a month');
    await page.locator('#gf-setup').click();
    await expect(page.locator('#gf-note')).toHaveText('Stack’d plans 8 monthly payments. Each time you mark one paid, you say which account the money came from.');
    await expect(page.locator('#gf-r-from')).toHaveCount(0); // GL-9: one account, Saved in
    await page.locator('#gf-approve').click();
    await expect(page.locator('#goal-page')).toBeVisible();
    await expect(page.locator('#goal-page')).toContainText('Summer holiday');
    await expect(page.locator('#app-toast')).toContainText('Summer holiday is set up');
    expect(await goalTx(page)).toBe(0); // nothing reaches History before Mark paid
    const g = await page.evaluate(() => { const x = window.Store.getGoals()[0]; return [x.target, x.level, x.plan.length, x.plan[0].ym, x.plan[x.plan.length - 1].ym]; });
    expect(g).toEqual([3000, 'ok', 8, '2027-01', '2027-08']);
  });

  test('a plan that does not fit offers Move and Lower; Move makes it Comfortable', async ({ page }) => {
    await boot(page);
    await page.locator('#gf-text').fill('5000 for a new car by March 2027');
    await page.locator('#gf-continue').click();
    await page.locator('[data-gf-into]').first().click();
    await expect(page.locator('#gf-monthly')).toHaveText('$1,667.00 a month for 3 months');
    await expect(page.locator('#gf-suggested .goal-level')).toHaveText('At risk');
    await expect(page.locator('#gf-fix-lower')).toHaveText('Lower to $2,500.00');
    await page.locator('#gf-fix-move').click();
    await expect(page.locator('#gf-suggested .goal-level')).toHaveText('Comfortable');
    await expect(page.locator('#gf-read')).toContainText('By June 2027');
  });

  test('Emergency fund: months of fixed costs, full by a month', async ({ page }) => {
    await boot(page);
    await page.locator('#gf-emergency').click();
    await page.getByRole('button', { name: '3 months · $4,236.00' }).click();
    await page.locator('[data-gf-into]').first().click();
    await expect(page.locator('#gf-monthly')).toContainText('a month, full by');
    await page.locator('#gf-setup').click();
    await page.locator('#gf-approve').click();
    await expect(page.locator('#goal-page')).toContainText('Emergency fund');
    const g = await page.evaluate(() => { const x = window.Store.getGoals()[0]; return [x.kind, x.months, x.target]; });
    expect(g).toEqual(['emergency', 3, 4236]);
  });

  // 1.5.0 (GL-8, owner 2026-12-21): a steady income counts without a
  // question; Change lists the income categories with a switch each
  test('a salary logged by hand counts without asking; Change lists income categories; switched off, it asks', async ({ page }) => {
    await boot(page, { noSalary: true });
    await page.locator('[data-gf-ex="1"]').click(); // laptop in 6 months
    await page.locator('[data-gf-into]').first().click();
    await expect(page.locator('#gf-q')).toHaveCount(0);
    await expect(page.locator('#gf-typical')).toContainText('income that repeats or arrives every month');
    await expect(page.locator('#gf-room')).toHaveText('$1,238.00');
    await page.locator('#gf-why summary').click();
    await expect(page.locator('#gf-why-sources')).toContainText('Salary · $3,850.00');
    // Change: the categories, Salary on (every month), Other income off (varies)
    await page.locator('#gf-income-change').click();
    await expect(page.locator('#gf-q')).toContainText('What counts as money in?');
    const salary = page.locator('.gf-src', { hasText: 'Salary' });
    await expect(salary).toContainText('every month');
    await expect(salary.locator('input')).toBeChecked();
    await expect(page.locator('.gf-src', { hasText: 'varies' }).locator('input')).not.toBeChecked();
    // Salary off: nothing counts, so the figure must be typed
    await salary.locator('input').uncheck();
    await expect(page.locator('#gf-income-use')).toHaveCount(0);
    await page.locator('#gf-income').fill('3500');
    await page.locator('[data-gf-ok="gf-income"]').click();
    await expect(page.locator('#gf-typical')).toContainText('the income you gave');
    await expect(page.locator('#gf-room')).toHaveText('$888.00');
    const prefs = await page.evaluate(() => window.Store.getGoalPrefs());
    expect([prefs.income, prefs.incomeTyped, prefs.incomeCats.cat_salary]).toEqual([3500, true, false]);
  });

  test('a new install with no income at all asks for the monthly income', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 18, 12, 0, 0) });
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto('/');
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('stackd_v1_setup_done', '1'); localStorage.setItem('stackd_v1_homeWidgets', '[]'); });
    await page.reload();
    await page.waitForSelector('#splash-screen', { state: 'detached' });
    await page.evaluate(() => {
      window.Store.dispatch('ADD_ACCOUNT', { name: 'Main Bank', openingBalance: 500, openingDate: '2026-12-10' });
      window.Store.dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 0, openingDate: '2026-12-10', type: 'Savings' });
      window.location.hash = '#goal-new';
    });
    await page.locator('[data-gf-ex="1"]').click();
    await page.locator('[data-gf-into]').first().click();
    await expect(page.locator('#gf-q')).toContainText('What comes in each month, after tax?');
    await page.locator('#gf-income').fill('2000');
    await page.locator('[data-gf-ok="gf-income"]').click();
    await expect(page.locator('#gf-typical')).toContainText('the income you gave');
  });

  test('"8000 Honeymoon": the own word names it; Edit changes name, icon and colour inside the card', async ({ page }) => {
    await boot(page);
    await page.locator('#gf-text').fill('8000 Honeymoon');
    await page.locator('#gf-continue').click();
    await expect(page.locator('#gf-read .gf-pill--name')).toHaveText('Honeymoon');
    await expect(page.locator('#gf-read .gf-pill--name [data-lucide="plane"], #gf-read .gf-pill--name svg')).toHaveCount(1);
    await page.locator('#gf-edit').click();
    await expect(page.locator('#gf-e-name')).toHaveValue('Honeymoon');
    await page.locator('#gf-e-name').fill('Honeymoon in Bali');
    await page.locator('#gf-e-icon').click();
    await page.locator('#active-icon-picker [data-icon="palmtree"]').click();
    await page.locator('#ip-confirm').click();
    await page.locator('[data-gf-e-color]').nth(4).click();
    const color = await page.locator('[data-gf-e-color]').nth(4).getAttribute('data-gf-e-color');
    await page.locator('#gf-e-amount').fill('9000');
    await page.locator('#gf-edit-done').click();
    await expect(page.locator('#gf-read .gf-pill--name')).toHaveText('Honeymoon in Bali');
    await expect(page.locator('#gf-read')).toContainText('$9,000.00');
    // the month through the app's own picker (never the system wheel)
    await page.locator('#gf-month').click();
    await expect(page.locator('#active-month-picker')).toBeVisible();
    // it opens on January 2027, the first month a new goal can end; this year is out of reach
    await expect(page.locator('#mp-year-label')).toHaveText('2027');
    await expect(page.locator('#mp-prev-year')).toBeDisabled();
    await page.locator('#active-month-picker .mp-month-btn[data-month="8"]').click(); // September 2027
    await page.locator('#mp-done').click();
    await expect(page.locator('#gf-read')).toContainText('By September 2027');
    await page.locator('[data-gf-into]').first().click();
    await page.locator('#gf-setup').click();
    await page.locator('#gf-approve').click();
    await expect(page.locator('#goal-page')).toContainText('Honeymoon in Bali');
    const g = await page.evaluate(() => { const x = window.Store.getGoals()[0]; return [x.name, x.icon, x.color, x.target, x.plan[x.plan.length - 1].ym]; });
    expect(g).toEqual(['Honeymoon in Bali', 'palmtree', color, 9000, '2027-09']);
  });

  test('a line with only an amount asks what it is for, never names the goal "8000"', async ({ page }) => {
    await boot(page);
    await page.locator('#gf-text').fill('8000');
    await page.locator('#gf-continue').click();
    await expect(page.locator('#gf-q')).toContainText('What is it for?');
    await page.locator('#gf-name').fill('Wedding');
    await page.locator('#gf-name-ok').click();
    await expect(page.locator('#gf-read .gf-pill--name')).toHaveText('Wedding');
    await expect(page.locator('#gf-q')).toContainText('By when?');
  });

  // 1.5.0 (GL-9, owner 2026-12-21): a goal has one account, "Saved in"; a
  // bank's savings pot inside Main Bank is paid as "Already in Main Bank"
  test('a goal saved in Main Bank (a savings pot): Mark paid records money already there, nothing moves', async ({ page }) => {
    await boot(page);
    await page.locator('[data-gf-ex="1"]').click();
    await page.getByRole('button', { name: 'Main Bank' }).click();
    await page.locator('#gf-setup').click();
    await expect(page.locator('#gf-r-from')).toHaveCount(0);
    await expect(page.locator('label[for="gf-r-into"]')).toHaveText('Saved in');
    await page.locator('#gf-approve').click();
    const n0 = await page.evaluate(() => window.Store.getState().transactions.length);
    await page.locator('[data-pay]').first().click();
    await page.locator('#gp-from-0').selectOption({ label: 'Already in Main Bank' });
    await page.locator('#modal-save-btn').click();
    await expect(page.locator('.goal-line--paid').first()).toContainText('Set aside');
    expect(await page.evaluate(() => window.Store.getState().transactions.length)).toBe(n0);
  });

  test('leaving the flow drops the draft; New goal starts clean', async ({ page }) => {
    await boot(page);
    await page.locator('#gf-emergency').click();
    await expect(page.locator('#gf-q')).toBeVisible();
    await page.locator('#bottom-nav .nav-item[data-view="dashboard"]').click();
    await expect(page.locator('#goal-flow')).toHaveCount(0);
    await page.evaluate(() => { window.location.hash = '#goals'; });
    await page.locator('#btn-goal-new').click();
    await expect(page.locator('#gf-text')).toBeVisible();
    await expect(page.locator('#gf-emergency')).toBeVisible();
    await expect(page.locator('#gf-q')).toHaveCount(0);
  });

  test('a step shows the page first: focus goes to its question, never into a field', async ({ page }) => {
    await boot(page);
    await page.locator('#gf-emergency').click();
    await expect(page.locator('#gf-q-title')).toBeFocused();
    expect(await page.evaluate(() => document.activeElement && document.activeElement.matches('input, textarea, select'))).toBe(false);
  });

  test('Review checks the name; ✕ after an answer asks before discarding', async ({ page }) => {
    await boot(page);
    await page.locator('[data-gf-ex="1"]').click();
    await page.locator('[data-gf-into]').first().click();
    await page.locator('#gf-setup').click();
    await page.locator('#gf-r-name').fill('');
    // the page scrolls a focused field into view after 300 ms: let it, or it
    // moves Approve away in the middle of the click
    await page.clock.runFor(400);
    await page.locator('#gf-approve').click();
    await expect(page.locator('#gf-r-name-error')).toHaveText('Give the goal a name.');
    await page.locator('#goal-flow a.page-close').click();
    await expect(page.locator('#active-modal')).toBeVisible();
    expect(await page.evaluate(() => window.Store.getGoals().length)).toBe(0);
  });

  test('Edit re-plans the unpaid months and keeps the paid ones', async ({ page }) => {
    await boot(page);
    await page.locator('[data-gf-ex="0"]').click();
    await page.getByRole('button', { name: 'August 2027' }).click();
    await page.locator('[data-gf-into]').first().click();
    await page.locator('#gf-setup').click();
    await page.locator('#gf-approve').click();
    await page.locator('[data-pay]').first().click(); // January, paid early
    await page.locator('#modal-save-btn').click(); // GL-9: from the account last used
    await page.locator('[data-goal-act="edit"]').click();
    await expect(page.locator('#gf-review')).toBeVisible();
    await page.locator('#gf-r-target').fill('3750');
    await page.locator('#gf-r-target').blur();
    await page.locator('#gf-approve').click();
    await expect(page.locator('#goal-page')).toBeVisible();
    const g = await page.evaluate(() => { const x = window.Store.getGoals()[0]; return { target: x.target, paid: x.plan.filter(l => l.paid).map(l => [l.ym, l.amount]), unpaid: x.plan.filter(l => !l.paid).length }; });
    expect(g.target).toBe(3750);
    expect(g.paid).toEqual([['2027-01', 375]]);
    expect(g.unpaid).toBe(7);
  });

  test('reflows at 200 % text at 360 px: the plan and the review never scroll sideways', async ({ page }) => {
    await boot(page);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.locator('#gf-text').fill('5000 for a new car by March 2027');
    await page.locator('#gf-continue').click();
    await page.locator('[data-gf-into]').first().click();
    const overflow = () => page.evaluate(() => {
      const el = document.getElementById('goal-flow');
      return Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - window.innerWidth);
    });
    await expect(page.locator('#gf-suggested')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
    await page.locator('#gf-setup').click();
    await expect(page.locator('#gf-review')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
  });
});
