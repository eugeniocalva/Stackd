// Store screenshots for Google Play and the App Store (v1.15, launch-plan A-05).
//
//   npm run dev                 # this repo, serving :3000
//   node tools/store/screens.cjs
//   node tools/store/screens.cjs --lang en --platform apple-6.5  # a subset
//
// Output: tools/store/out/<platform>/<lang>/NN-name.png, numbered in the
// order they should be uploaded. The folder is gitignored — these are build
// artefacts, and the store consoles are where they live.
//
// Sizes (verified against the official specs on 2026-09-09):
//   apple-6.9  1290x2796  iPhone 6.9" portrait. (Was the key `apple` until
//                     2026-09-27; renamed so the 6.9" and 6.5" output folders
//                     cannot be told apart only by a missing suffix.) Apple also accepts 1260x2736 and
//                     1320x2868; 1290x2796 is 430x932 @3x, a real device
//                     logical size, so nothing is scaled.
//                     https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications/
//   apple-6.5  1284x2778  iPhone 6.5" portrait, 428x926 @3x (also a real
//                     device logical size). ADDED 2026-09-27: the spec page
//                     reads as if 6.9" alone suffices, but the live App Store
//                     Connect record for Stack'd Finance showed ONLY a 6.5"
//                     slot and rejected the 1290x2796 set with "must be
//                     1242x2688, 2688x1242, 1284x2778 or 2778x1284". Trust
//                     the console over the spec page. Generate both; upload
//                     whichever slots the console actually offers.
//   play   1080x1920  9:16. Play requires the longest side to be at most
//                     twice the shortest, which 1290x2796 (2.17) fails — so
//                     Play genuinely needs its own size, it cannot reuse
//                     Apple's. https://support.google.com/googleplay/android-developer/answer/9866151
//
// Both stores refuse an alpha channel ("Images can't include alpha channels
// or transparencies"), and a Playwright PNG carries one even when every pixel
// is opaque — hence the flatten pass at the end.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const SEED = require('../seed.cjs');

const BASE = process.env.STACKD_URL || 'http://localhost:3000';
const OUT_ROOT = path.resolve(__dirname, 'out');

// The app ships in five languages and each store listing is localized, so a
// reviewer comparing the listing with the binary sees the same words.
const LANGS = ['en', 'fr', 'it', 'es', 'pt'];

const TARGETS = {
  // 2026-11-10: App Store Connect now offers only "iPhone com Dynamic Island
  // (ecrã médio)" — the 6.1"/6.3" slot, accepting 1179x2556 or 1206x2622 —
  // and refused both the 6.5" and the 6.9" sets. 402x874 @3x is the 6.3"
  // iPhone's own logical size, so nothing is scaled.
  'apple-6.3': { w: 402, h: 874, scale: 3 },   // -> 1206 x 2622 (6.3", upload this)
  'apple-6.9': { w: 430, h: 932, scale: 3 },   // -> 1290 x 2796 (6.9")
  'apple-6.5': { w: 428, h: 926, scale: 3 },   // -> 1284 x 2778 (6.5")
  play: { w: 360, h: 640, scale: 3 }           // -> 1080 x 1920
};

// Dark, to match the marketing site's hero and the link-preview image: the
// store page and stackdplatform.com should look like one product. Set
// STACKD_SHOT_THEME=light to switch.
const THEME = process.env.STACKD_SHOT_THEME === 'light' ? 'light' : 'dark';
// 1.4.0: the dark theme sits on pure black (docs/dark-black-plan.md).
const BG = THEME === 'dark' ? '#000000' : '#f4f7f9';
const BG_LIGHT = '#f4f7f9';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

// Deliberately NOT the purchases screen. Apple 2.3.2 asks the DESCRIPTION to
// make clear what needs buying (docs/store-listing.md §1 does), and a
// screenshot with a hard-coded price goes stale in every other storefront.
// Bank Connect is absent from this build (A-04), so nothing here shows it.
// 1.4.0 (owner, 2026-12-13): + Quick add, the money pad and one light-theme
// Home. Apple takes all nine (max 10); Play allows 8 phone screenshots, so
// its upload is 01–08 (the loan simulator, 09, is Apple-only).
const SCREENS = [
  { name: 'home', hash: '#dashboard', drive: 'range6m' },
  { name: 'quick-add', hash: '#dashboard', drive: 'quickAdd' },
  { name: 'goals', hash: '#budget', drive: 'goalsRows' },
  { name: 'analytics', hash: '#analytics', drive: 'ring' },
  { name: 'history', hash: '#transactions', settle: 1200 },
  { name: 'money-pad', hash: '#add', drive: 'moneyPad' },
  // 1.2.2 (HG-7): the 5th tab.
  { name: 'insights', hash: '#insights' },
  { name: 'home-light', hash: '#dashboard', drive: 'range6m', theme: 'light' },
  { name: 'debt', hash: '#debt-sim', drive: 'debt' }
];

// Quick add's line, in each language's own words (QuickAdd.W / CAT_WORDS).
const QA_LINE = {
  en: '24.80 lunch revolut yesterday',
  fr: '24,80 déjeuner revolut hier',
  it: '24,80 pranzo revolut ieri',
  es: '24,80 comida revolut ayer',
  pt: '24,80 almoço revolut ontem'
};


(async () => {
  const langs = arg('lang') ? [arg('lang')] : LANGS;
  const platforms = arg('platform') ? [arg('platform')] : Object.keys(TARGETS);
  const sharp = require('sharp');
  const browser = await chromium.launch();
  const written = [];

  for (const platform of platforms) {
    const t = TARGETS[platform];
    const ctx = await browser.newContext({
      viewport: { width: t.w, height: t.h },
      deviceScaleFactor: t.scale,
      colorScheme: THEME,
      // Store screenshots must not carry a caret or a focus ring.
      reducedMotion: 'reduce'
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error('  pageerror:', e.message));

    await page.goto(BASE + '/');
    await page.evaluate((theme) => {
      localStorage.clear();
      localStorage.setItem('stackd_v1_setup_done', '1');
      localStorage.setItem('stackd_v1_currency', JSON.stringify('EUR'));
      localStorage.setItem('stackd_v1_theme', JSON.stringify(theme));
    }, THEME);
    await page.reload();
    await page.waitForSelector('#bottom-nav');
    await page.waitForFunction(() => !!window.Store && !!window.Widgets);
    // Chart.js animates on every mount, and a screenshot taken mid-animation
    // catches the line part-way to its final position — which reads as a
    // clipped or broken chart. Turn animation off so a capture is the settled
    // frame, deterministically, rather than a race against a timer.
    await page.evaluate(() => {
      if (window.Chart && window.Chart.defaults) {
        window.Chart.defaults.animation = false;
        window.Chart.defaults.animations = {};
        if (window.Chart.defaults.transitions) window.Chart.defaults.transitions.active = { animation: { duration: 0 } };
      }
    });
    console.log(platform, 'seed', await page.evaluate(SEED));
    await page.waitForTimeout(800);

    for (const lang of langs) {
      const dir = path.join(OUT_ROOT, platform, lang);
      fs.mkdirSync(dir, { recursive: true });
      await page.evaluate(l => window.Store.dispatch('SET_LANGUAGE', l), lang);
      await page.waitForTimeout(600);

      for (let i = 0; i < SCREENS.length; i++) {
        const s = SCREENS[i];
        if (s.theme) {
          await page.evaluate(th => window.Store.dispatch('SET_THEME', th), s.theme);
          await page.waitForTimeout(400);
        }
        await page.evaluate(h => window.Router.navigate(h), s.hash);
        await page.waitForTimeout(900);

        if (s.drive === 'quickAdd') {
          await page.click('#nav-fab-toggle');
          await page.waitForTimeout(500);
          await page.fill('#qa-line', QA_LINE[lang]);
          await page.waitForSelector('.qa-preview');
          await page.waitForTimeout(400);
        }
        if (s.drive === 'moneyPad') {
          await page.evaluate(() => { window.__STACKD_MONEYPAD__ = true; });
          await page.waitForSelector('#tx-amount');
          await page.selectOption('#tx-category', 'cat_dining');
          // New Log focused the amount on open, before the pad was on: refocus it
          await page.evaluate(() => document.activeElement && document.activeElement.blur());
          await page.click('#tx-amount');
          for (const k of ['1', '2', 'dec', '5', '0', '+', '8', '×', '2']) await page.click(`#money-pad [data-k="${k}"]`);
          await page.waitForTimeout(300);
        }
        if (s.drive === 'goalsRows') {
          // the rows (bar with the %, today's tick, the rollover line) under the summary ring
          // one rollover budget, so the ↻ line shows (the seed's are monthly)
          await page.evaluate(() => {
            const S = window.Store;
            if (!S.getState().budgets.some(b => b.categoryId === 'cat_dining' && b.isCumulative)) S.dispatch('SAVE_BUDGET', { categoryId: 'cat_dining', isCumulative: true });
          });
          await page.waitForTimeout(300);
          await page.waitForSelector('.budget-cat-row .bdg-bar');
          // the Expenses / Income switch just under the sticky bar: the rows fill the shot
          await page.evaluate(() => {
            const row = document.querySelector('.budget-cat-row');
            const tabs = row.parentElement && row.parentElement.previousElementSibling;
            const anchor = (tabs && tabs.getBoundingClientRect().height < 90) ? tabs : row;
            const bar = document.querySelector('.history-header-sticky');
            const top = bar ? bar.getBoundingClientRect().bottom : 0;
            const want = anchor.getBoundingClientRect().top - top - 16;
            document.getElementById('router-view').scrollTop += want;
            document.scrollingElement.scrollTop += want;
          });
          await page.waitForTimeout(400);
        }

        if (s.drive === 'debt') {
          // The simulator is empty until it has run, and an empty form makes
          // a poor screenshot — drive it to the schedule.
          await page.fill('#dsim-principal', '18000');
          await page.fill('#dsim-duration', '5');
          await page.fill('#dsim-rate', '4.05');
          await page.click('#btn-dsim-calculate');
          await page.waitForFunction(() => window.Store.getState().activeView === 'debt-results');
        }
        if (s.drive === 'range6m') {
          // The example data spans six months, so 1Y would draw half a year
          // of flat line before it; 6M fills the chart.
          await page.click('.home-range-chips [data-range="6m"]');
          await page.waitForTimeout(400);
        }
        if (s.drive === 'ring') {
          // Scroll the ring card up to just under the sticky title + period bar.
          await page.waitForSelector('#analytics-ring-box canvas');
          await page.evaluate(() => {
            const card = document.querySelector('#analytics-ring-box').closest('.card, .glass-card, section') || document.querySelector('#analytics-ring-box');
            const bar = document.querySelector('.history-header-sticky');
            const scroller = document.getElementById('router-view');
            const top = bar ? bar.getBoundingClientRect().bottom : 0;
            scroller.scrollTop += card.getBoundingClientRect().top - top - 12;
          });
          await page.waitForTimeout(400);
        }
        if (s.settle) {
          // History restores its scroll position; start at the top.
          await page.waitForTimeout(s.settle);
          await page.evaluate(() => {
            document.scrollingElement.scrollTop = 0;
            document.querySelectorAll('*').forEach(el => {
              if (el.scrollHeight > el.clientHeight + 4 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = 0;
            });
          });
        }
        // keep the pad's field focused (the pad hides on blur); blur everything else
        if (s.drive !== 'moneyPad') await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
        await page.waitForTimeout(1200); // charts animate in

        const file = path.join(dir, `${String(i + 1).padStart(2, '0')}-${s.name}.png`);
        const buf = await page.screenshot();
        // flatten() drops the alpha channel both stores refuse.
        await sharp(buf).flatten({ background: s.theme === 'light' ? BG_LIGHT : BG }).png({ compressionLevel: 9 }).toFile(file);
        written.push(file);
        // leave each shot as the next one expects to find the app
        if (s.drive === 'quickAdd') {
          await page.fill('#qa-line', '');
          await page.evaluate(() => document.getElementById('nav-overlay').click()); // the overlay closes the menu
          await page.waitForTimeout(400);
        }
        if (s.drive === 'moneyPad') {
          await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); window.__STACKD_MONEYPAD__ = false; });
          await page.evaluate(() => window.Router.leave ? window.Router.leave('#dashboard') : window.Router.navigate('#dashboard'));
          await page.waitForTimeout(500);
          const dlg = await page.$('#modal-container .modal-backdrop');
          if (dlg) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
        }
        if (s.theme) {
          await page.evaluate(th => window.Store.dispatch('SET_THEME', th), THEME);
          await page.waitForTimeout(400);
        }
      }
      console.log(' ', platform, lang, 'ok');
    }
    await ctx.close();
  }
  await browser.close();

  const meta = await require('sharp')(written[0]).metadata();
  console.log(`\n${written.length} files -> ${OUT_ROOT}`);
  console.log(`first image ${meta.width}x${meta.height}, alpha: ${meta.hasAlpha}`);
})().catch(e => { console.error(e); process.exit(1); });
