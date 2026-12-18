import { test, expect } from '@playwright/test';

// 1.5.0 (GL-1, docs/goals-plan.md Phase 1): six tabs. When the pill would give a
// tab less than the 48 px target size, the track scrolls sideways: N and a half
// tabs show, a fade sits on each edge that hides tabs, the current tab is kept
// in view, and the arrow keys / Home / End move between tabs.
test.describe('Tab bar with six tabs', () => {
  const bootstrap = async (page, width, height) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('stackd_v1_setup_done', '1');
      localStorage.setItem('stackd_v1_homeWidgets', '[]');
    });
    await page.reload();
    await page.waitForSelector('#bottom-nav .nav-item');
    await page.waitForSelector('#splash-screen', { state: 'detached' });
  };
  const track = (page) => page.locator('#bottom-nav #nav-track');
  const pill = (page) => page.locator('#bottom-nav .nav-pill');
  const widths = (page) => page.locator('#bottom-nav .nav-item').evaluateAll(els => els.map(e => e.getBoundingClientRect().width));
  // is the tab wholly inside the visible part of the track?
  const inView = (page, view) => page.evaluate((v) => {
    const t = document.getElementById('nav-track').getBoundingClientRect();
    const r = document.querySelector(`#nav-track .nav-item[data-view="${v}"]`).getBoundingClientRect();
    return r.left >= t.left - 1 && r.right <= t.right + 1;
  }, view);

  test('six tabs in the default order: Home, History, Budget, Goals, Analytics, Smart Insights', async ({ page }) => {
    await bootstrap(page, 430, 932);
    const views = await page.locator('#bottom-nav .nav-item').evaluateAll(els => els.map(e => [e.dataset.view, e.getAttribute('aria-label')]));
    expect(views).toEqual([['dashboard', 'Dashboard'], ['transactions', 'History'], ['budget', 'Budget'], ['goals', 'Goals'], ['analytics', 'Analytics'], ['insights', 'Smart Insights']]);
  });

  test('at 430 px the six tabs fit: no scrolling, each at least 48 px', async ({ page }) => {
    await bootstrap(page, 430, 932);
    await expect(pill(page)).not.toHaveClass(/nav-pill--scroll/);
    for (const w of await widths(page)) expect(w).toBeGreaterThanOrEqual(48);
    await expect(track(page)).not.toHaveAttribute('data-fade-l', /.*/);
    await expect(track(page)).not.toHaveAttribute('data-fade-r', /.*/);
  });

  for (const [w, h] of [[390, 844], [360, 780]]) {
    test(`at ${w} px the bar scrolls, shows a half tab and fades the hidden side`, async ({ page }) => {
      await bootstrap(page, w, h);
      await expect(pill(page)).toHaveClass(/nav-pill--scroll/);
      const sizes = await widths(page);
      sizes.forEach(s => expect(s).toBeGreaterThanOrEqual(48));
      // N and a half tabs: the track width over one tab ends in .5
      const ratio = await page.evaluate(() => {
        const t = document.getElementById('nav-track');
        return t.clientWidth / t.querySelector('.nav-item').getBoundingClientRect().width;
      });
      expect(Math.abs((ratio % 1) - 0.5)).toBeLessThan(0.02);
      // the pill never grows past the screen: the + button stays inside it
      const fabRight = await page.locator('#nav-fab-toggle').evaluate(e => e.getBoundingClientRect().right);
      expect(fabRight).toBeLessThanOrEqual(w);
      // on Home the hidden tabs are on the right
      await expect(track(page)).toHaveAttribute('data-fade-r', '');
      await expect(track(page)).not.toHaveAttribute('data-fade-l', /.*/);

      // opening the last tab brings it into view; now the hidden side is the left
      await page.evaluate(() => { location.hash = '#insights'; });
      await page.waitForFunction(() => window.Store.getState().activeView === 'insights');
      await expect.poll(() => inView(page, 'insights')).toBe(true);
      await expect(track(page)).toHaveAttribute('data-fade-l', '');

      // tapping a half-hidden tab works: Playwright scrolls it in, as a finger would swipe
      await page.locator('#bottom-nav .nav-item[data-view="dashboard"]').click();
      await page.waitForFunction(() => window.Store.getState().activeView === 'dashboard');
      await expect.poll(() => inView(page, 'dashboard')).toBe(true);
    });
  }

  test('keyboard: arrows, Home and End move between tabs and keep the focused one in view', async ({ page }) => {
    await bootstrap(page, 390, 844);
    await page.locator('#bottom-nav .nav-item[data-view="dashboard"]').focus();
    await page.keyboard.press('End');
    await expect(page.locator('#bottom-nav .nav-item[data-view="insights"]')).toBeFocused();
    await expect.poll(() => inView(page, 'insights')).toBe(true);
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#bottom-nav .nav-item[data-view="analytics"]')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(page.locator('#bottom-nav .nav-item[data-view="dashboard"]')).toBeFocused();
    await expect.poll(() => inView(page, 'dashboard')).toBe(true);
  });

  test('the Goals tab opens the Goals page with its empty state', async ({ page }) => {
    await bootstrap(page, 390, 844);
    await page.locator('#bottom-nav .nav-item[data-view="goals"]').click();
    await page.waitForFunction(() => window.Store.getState().activeView === 'goals');
    await expect(page.locator('#goals-page h1')).toHaveText('Goals');
    await expect(page.locator('#goals-empty')).toContainText('No goals yet');
    await expect(page.locator('#bottom-nav .nav-item[data-view="goals"]')).toHaveAttribute('aria-current', 'page');
  });
});
