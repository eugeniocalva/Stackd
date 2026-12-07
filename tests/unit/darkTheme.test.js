// @vitest-environment node
// 1.4.0 (DB-4, docs/dark-black-plan.md) — the dark theme sits on pure black
// with neutral greys: the token block, readable contrast on the new surfaces,
// and no navy / slate surface colour left anywhere the dark theme is drawn.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve, join } from 'path';

const ROOT = resolve(__dirname, '../..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

// the dark block of variables.css as a token map
const darkTokens = () => {
  const css = read('src/styles/variables.css');
  const start = css.indexOf(':root[data-theme="dark"]');
  const block = css.slice(start, css.indexOf('\n}', start));
  const map = {};
  for (const m of block.matchAll(/(--[\w-]+):\s*([^;]+);/g)) map[m[1]] = m[2].trim();
  return map;
};

const lum = (hex) => {
  const v = hex.replace('#', '');
  const c = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255)
    .map(x => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// the navy theme's surfaces and lines (before 1.4.0), in any spelling
const NAVY = /#0b0f19|#161e2e|#1f293d|#111827|0x161E2E|0x1F293D|rgba\(\s*(51,\s*65,\s*85|22,\s*30,\s*46|11,\s*15,\s*25)\s*,/i;
// comments may still name the old colours (history notes). CSS and HTML lose
// their block comments; in JS and Swift (where strings such as '*/*' look like
// comments) only comment lines and trailing // comments are dropped.
const codeOnly = (text, file) => {
  if (/\.(css|html|xml)$/.test(file)) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '');
  }
  return text.split('\n').filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l))
    .map(l => l.replace(/\s\/\/\s.*$/, '')).join('\n');
};

describe('Dark theme on black (1.4.0 DB)', () => {
  it('the page is pure black, cards and sheets #161616, greys neutral', () => {
    const t = darkTokens();
    expect(t['--bg-base']).toBe('#000000');
    expect(t['--bg-surface']).toBe('#161616');
    expect(t['--bg-surface-sunken']).toBe('#0c0c0c');
    expect(t['--bg-surface-dim']).toBe('#262626');
    expect(t['--text-on-primary']).toBe('#000000');
    expect(t['--bg-header']).toBe('rgba(0, 0, 0, 0.85)');
    // neutral: red = green = blue (within a step) for every grey token
    for (const k of ['--bg-surface', '--bg-surface-sunken', '--bg-surface-dim', '--text-primary', '--text-secondary', '--text-tertiary', '--text-placeholder']) {
      const v = t[k].replace('#', '');
      const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16));
      expect(Math.max(r, g, b) - Math.min(r, g, b), `${k} ${t[k]} has a tint`).toBeLessThanOrEqual(10);
    }
  });

  it('text and amounts stay readable (≥ 4.5:1) on the page, the cards and the inner tiles', () => {
    const t = darkTokens();
    const grounds = [t['--bg-base'], t['--bg-surface'], t['--bg-surface-sunken']];
    const texts = ['--text-primary', '--text-secondary', '--text-tertiary', '--color-income-val', '--color-expense-val', '--color-warning', '--color-transfer-val'];
    for (const k of texts) {
      for (const g of grounds) expect(contrast(t[k], g), `${k} on ${g}`).toBeGreaterThanOrEqual(4.5);
    }
    // the primary (light) buttons carry black text
    expect(contrast(t['--color-primary'], t['--text-on-primary'])).toBeGreaterThanOrEqual(4.5);
  });

  it('no navy or slate surface colour is left where the dark theme is drawn', () => {
    const files = [
      ...readdirSync(resolve(ROOT, 'src')).filter(f => f.endsWith('.js')).map(f => join('src', f)),
      ...readdirSync(resolve(ROOT, 'src/styles')).map(f => join('src/styles', f)),
      'index.html',
      'ios/App/StackdWidgets/Snapshot.swift',
      'plugins/stackd-widgets/android/src/main/res/values-night/stackd_widget_colors.xml'
    ];
    for (const f of files) {
      const hit = codeOnly(read(f), f).match(NAVY);
      expect(hit ? `${f}: ${hit[0]}` : null).toBe(null);
    }
  });

  it('the phone widgets use the card grey and neutral greys in dark mode', () => {
    const swift = read('ios/App/StackdWidgets/Snapshot.swift');
    expect(swift).toContain('static let bg = dyn(0xFFFFFF, 0x161616)');
    expect(swift).toContain('static let track = dyn(0xE2E8F0, 0x262626)');
    const xml = read('plugins/stackd-widgets/android/src/main/res/values-night/stackd_widget_colors.xml');
    expect(xml).toContain('<color name="stackd_widget_bg">#161616</color>');
    expect(xml).toContain('<color name="stackd_widget_track">#262626</color>');
  });
});
