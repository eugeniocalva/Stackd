// 1.2.2 (HG-8, docs/category-rings-plan.md): one stable, accessible palette
// for every category ring; the Others fold (at most 6 slices); and the Goals
// ring's tap-to-focus — the tapped arc thickens, the centre shows the slice,
// a badge shows its icon then its share of spending. Keyboard and
// screen-reader path through real buttons; nothing is dispatched.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};

let reduce = false;
let charts;
let seq = 0;

const boot = () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(2026, 9, 15, 12, 0, 0)); // 15 Oct 2026
  document.body.innerHTML = '<div id="app"><main id="router-view"></main><div id="modal-container"></div></div>';
  const map = new Map([['stackd_v1_homeWidgets', '[]']]);
  global.window = {
    crypto: { randomUUID: () => `uuid-${++seq}` },
    localStorage: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k)
    },
    addEventListener: () => {},
    matchMedia: (q) => ({ matches: reduce && /reduce/.test(q), addEventListener: () => {}, addListener: () => {} }),
    StackdHydrateIcons: vi.fn(),
    document,
    Router: { getParams: () => ({}), navigate: vi.fn() }
  };
  global.localStorage = global.window.localStorage;
  ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js', 'components.js', 'widgets.js', 'views.js'].forEach(executeFile);
  charts = [];
  global.window.Chart = function (canvas, config) {
    this.canvas = canvas;
    this.config = config;
    this.destroy = () => {};
    charts.push(this);
  };
  global.window.Chart.getChart = () => null;
  S().init();
  S().dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 9000, openingDate: '2020-01-01' });
};

afterEach(() => { vi.useRealTimers(); reduce = false; });

const S = () => global.window.Store;
const C = () => global.window.Components;
const rv = () => document.getElementById('router-view');
const acc = () => S().getState().accounts[0].id;
const spend = (amount, cat) => S().dispatch('ADD_TRANSACTION', { type: 'expense', amount, accountId: acc(), categoryId: cat, date: '2026-10-05' });
const budget = (cat, amount) => S().dispatch('SAVE_BUDGET', { categoryId: cat, amount, startDate: '', endDate: null, isCumulative: false });
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`; };
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('CategoryPalette', () => {
  beforeEach(boot);

  it('every slot holds 3:1 on both cards and both icon discs, white icons hold 3:1 on every slot, and red is not a slot', () => {
    const P = C().CategoryPalette;
    expect(P.SLOTS).toHaveLength(12); // 1.3.2 (AB-3)
    expect(new Set(P.SLOTS).size).toBe(12);
    for (const slot of P.SLOTS) {
      // cards and icon discs, light and dark (1.4.0 DB: the black theme's #161616 / #0c0c0c)
      for (const bg of ['#ffffff', '#161616', '#eef2f5', '#0c0c0c']) {
        expect(contrast(slot, bg), `${slot} on ${bg}`).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(slot, '#ffffff'), `white icon on ${slot}`).toBeGreaterThanOrEqual(3);
    }
    expect(P.SLOTS).not.toContain('#ef4444');
    expect(P.SLOTS).not.toContain('#f87171');
    expect(P.OTHERS).toBe('#64748b');
  });

  it('the default categories keep fixed colours, whatever the order', () => {
    const P = C().CategoryPalette;
    const a = P.assign(['cat_rent', 'cat_groceries', 'cat_dining', 'cat_health']);
    const b = P.assign(['cat_health', 'cat_dining', 'cat_groceries', 'cat_rent']);
    expect(a).toEqual(b);
    expect(a).toEqual({ cat_rent: '#3b82f6', cat_groceries: '#059669', cat_dining: '#ea580c', cat_health: '#c026d3' });
  });

  it('never repeats a colour on one ring of up to 8 categories, and a hashed user category is stable', () => {
    const P = C().CategoryPalette;
    const ids = ['cat_rent', 'cat_debt', 'cat_freelance', 'u-1', 'u-2', 'u-3', 'cat_other', 'cat_utilities'];
    const map = P.assign(ids);
    expect(new Set(Object.values(map)).size).toBe(8);
    expect(P.assign(['u-1']).u1).toBeUndefined();
    expect(P.assign(['u-1'])['u-1']).toBe(P.SLOTS[P.slotOf('u-1')]);
    expect(P.assign(['u-1'])['u-1']).toBe(P.assign(['u-1'])['u-1']);
    expect(P.assign(['__others__'])).toEqual({});
  });

  it('Analytics and the Home widget read the same palette through _assignColors', () => {
    const out = C().CategoryDonutChart._assignColors([
      { id: 'cat_dining', amount: 9 }, { id: 'cat_groceries', amount: 5 }, { id: '__others__', isOthers: true, amount: 1 }
    ]);
    expect(out.map(o => o._color)).toEqual(['#ea580c', '#059669', '#64748b']);
    expect(out.every(o => o._hoverColor === o._color)).toBe(true);
  });
});

describe('CategoryRing.fold, geometry and tap zones', () => {
  beforeEach(boot);
  const items = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, value: 100 - i }));

  // 1.4.0 (RC-1, docs/ring-clip-plan.md): the focused slice never leaves the canvas
  it('every ring size keeps room for its focused slice; Goals keeps its 7 px', () => {
    const CR = C().CategoryRing;
    expect(CR.padFor(180)).toBe(7);
    for (let box = 160; box <= 320; box += 4) {
      const ring = CR.layout([{ id: 'a', value: 3 }, { id: 'b', value: 1 }], null, box, { cutout: 0.58 });
      const focusedOuter = ring.geo.outer + CR.FOCUS_IN.dOut * ring.scale;
      expect(focusedOuter, `box ${box}`).toBeLessThanOrEqual(box / 2 - 1);
      expect(ring.geo.outer, `box ${box}`).toBeGreaterThan(box / 2 - 14); // the ring stays the box's size
    }
  });

  it('up to 6 categories keep their own slice; from 7 the 5 biggest do and the rest fold into Others (never one member)', () => {
    const CR = C().CategoryRing;
    expect(CR.fold(items(6)).named).toHaveLength(6);
    expect(CR.fold(items(6)).others).toBeNull();
    const f = CR.fold(items(7));
    expect(f.named.map(i => i.id)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4']);
    expect(f.others.members.map(m => m.id)).toEqual(['c5', 'c6']);
    expect(f.others.value).toBe(95 + 94);
  });

  it('ranks biggest first, ties by palette priority then id; zero values are left out', () => {
    const CR = C().CategoryRing;
    const f = CR.fold([{ id: 'zzz', value: 5 }, { id: 'cat_health', value: 5 }, { id: 'cat_rent', value: 5 }, { id: 'none', value: 0 }]);
    expect(f.named.map(i => i.id)).toEqual(['cat_rent', 'cat_health', 'zzz']);
  });

  it('keeps the 1.2.0 resting size in the 180 px box: outer 82, inner 54.12', () => {
    const g = C().CategoryRing.geometry([1, 3]);
    expect(g.outer).toBe(82);
    expect(g.inner).toBeCloseTo(54.12, 2);
    expect(g.arcs[0].span).toBeCloseTo(Math.PI / 2, 6);
    expect(g.arcs[1].start).toBeCloseTo(Math.PI / 2, 6);
  });

  // A tap at an angle (degrees) on the middle of the band.
  const tapAt = (CR, g, zones, deg) => {
    const p = CR.point(g, (deg * Math.PI) / 180, 68);
    return CR.hitTest(zones, p.x, p.y, g, [44, 92]);
  };
  const deg = (z) => ((z.end - z.start) * 180) / Math.PI;

  it('a small slice next to the track reaches 24° with a halo over the track only; the big slice keeps all of its arc', () => {
    const CR = C().CategoryRing;
    const g = CR.geometry([60, 1, 39]); // Rent 216°, a 3.6° slice, the track 140.4°
    const zones = CR.hitZones(g.arcs, [true, true, false]);
    expect(deg(zones[1])).toBeCloseTo(24, 6);
    expect(zones[1].start).toBeCloseTo(g.arcs[1].start, 9); // no halo over Rent
    expect(deg(zones[0])).toBeCloseTo(216, 6);
    expect(tapAt(CR, g, zones, 214)).toBe(0); // Rent's edge is still Rent
    expect(tapAt(CR, g, zones, 228)).toBe(1); // on the track, inside the halo
    expect(tapAt(CR, g, zones, 300)).toBe(2); // the rest of the track: not a slice
  });

  it('tiny slices side by side keep their drawn size; a tap on each drawn slice is always that slice', () => {
    const CR = C().CategoryRing;
    const g = CR.geometry([60, 1, 1, 38]);
    const zones = CR.hitZones(g.arcs, [true, true, true, false]);
    expect(deg(zones[1])).toBeCloseTo(3.6, 6); // between two slices: no halo
    expect(deg(zones[2])).toBeCloseTo(24, 6); // next to the track: the halo
    g.arcs.slice(0, 3).forEach((a, i) => expect(tapAt(CR, g, zones, (a.mid * 180) / Math.PI), `slice ${i}`).toBe(i));
  });

  it('early in the month (a huge track, every slice thin): the first and last slices gain halos, none drifts', () => {
    const CR = C().CategoryRing;
    const g = CR.geometry([150, 40, 25, 10, 2775]); // Rent 18°, then 4.9°, 3°, 1.2°, the track
    const zones = CR.hitZones(g.arcs, [true, true, true, true, false]);
    g.arcs.slice(0, 4).forEach((a, i) => expect(tapAt(CR, g, zones, (a.mid * 180) / Math.PI), `slice ${i}`).toBe(i));
    expect(deg(zones[0])).toBeCloseTo(24, 6); // Rent: a halo before it, over the end of the track
    expect(deg(zones[3])).toBeCloseTo(24, 6); // the last slice: a halo after it
    expect(tapAt(CR, g, zones, 355)).toBe(0);
  });

  it('fuzz: on 5,000 random rings a drawn slice never answers for another, and a halo never covers a slice', () => {
    const CR = C().CategoryRing;
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let n = 0; n < 5000; n++) {
      const k = 1 + Math.floor(rnd() * 6);
      const slices = Array.from({ length: k }, () => Math.pow(rnd(), 3) * 500 + 0.5).sort((a, b) => b - a);
      const withTrack = rnd() < 0.8;
      const values = withTrack ? slices.concat([rnd() * 3000]) : slices;
      const g = CR.geometry(values);
      const tappable = values.map((v, i) => i < k);
      const zones = CR.hitZones(g.arcs, tappable);
      for (let i = 0; i < k; i++) {
        const a = g.arcs[i];
        // five points across the drawn arc all answer for it
        for (const f of [0.02, 0.25, 0.5, 0.75, 0.98]) {
          expect(tapAt(CR, g, zones, ((a.start + a.span * f) * 180) / Math.PI), `ring ${n} slice ${i}`).toBe(i);
        }
      }
    }
  });

  it('hit-tests the band, not the hole or the outside', () => {
    const CR = C().CategoryRing;
    const g = CR.geometry([1, 1]);
    const zones = CR.hitZones(g.arcs, [true, true]);
    const p0 = CR.point(g, g.arcs[0].mid, 68);
    const p1 = CR.point(g, g.arcs[1].mid, 68);
    expect(CR.hitTest(zones, p0.x, p0.y, g, [44, 92])).toBe(0);
    expect(CR.hitTest(zones, p1.x, p1.y, g, [44, 92])).toBe(1);
    expect(CR.hitTest(zones, 90, 90, g, [44, 92])).toBe(-1);
    expect(CR.hitTest(zones, 0, 0, g, [44, 92])).toBe(-1);
  });

  it('the focus plugin only moves radii while the dataset draws, then restores them', () => {
    const CR = C().CategoryRing;
    const plugin = CR.plugin();
    expect(plugin.id).toBe('stackdRingFocus');
    const els = [{ outerRadius: 82, innerRadius: 54.12 }, { outerRadius: 82, innerRadius: 54.12 }, { outerRadius: 82, innerRadius: 54.12 }];
    const chart = { $ringFocus: { from: CR._targets(3, 1), to: CR._targets(3, 1), t: 1 } };
    plugin.beforeDatasetDraw(chart, { meta: { data: els } });
    expect(els.map(e => [e.outerRadius, +e.innerRadius.toFixed(2)])).toEqual([[80, 58.12], [88, 50.12], [80, 58.12]]);
    plugin.afterDatasetDraw(chart, { meta: { data: els } });
    expect(els.map(e => [e.outerRadius, e.innerRadius])).toEqual([[82, 54.12], [82, 54.12], [82, 54.12]]);
    // at rest: untouched
    const rest = { $ringFocus: null };
    plugin.beforeDatasetDraw(rest, { meta: { data: els } });
    expect(els[0].outerRadius).toBe(82);
  });

  // 1.3.0: a frame without a timestamp ends the animation. The old
  // ((t0 + dur) - t0) / dur fallback rounds to 0.9999999999999999 for some
  // start times (this one among them), and a synchronous rAF then recursed
  // until the stack overflowed — the CI-only mixedCurrencyViews flake.
  it('a focus animation ends on a frame without a timestamp, whatever the start time', () => {
    const CR = C().CategoryRing;
    const t0 = 54.985611814273305;
    expect(((t0 + CR.DUR_IN) - t0) / CR.DUR_IN).toBeLessThan(1);
    const now = vi.spyOn(performance, 'now').mockReturnValue(t0);
    let frames = 0;
    global.requestAnimationFrame = (cb) => { frames++; if (frames > 50) throw new Error('runaway'); cb(); return frames; };
    try {
      const chart = { draw: vi.fn(), canvas: { isConnected: true }, ctx: {} };
      CR.focus(chart, 3, 1);
      expect(frames).toBe(1);
      expect(chart.$ringFocus.t).toBe(1);
    } finally {
      now.mockRestore();
      delete global.requestAnimationFrame;
    }
  });
});

// 1.2.2 (HG-8 review C3/C5/C7): a focused pill is fitted to the card that
// clips it — the outward growth is scaled down (--push-k) to the room there,
// and a pill that would cross the edge even centred is nudged back in.
describe('CategoryRing._fitBadge and the large-text cutoff', () => {
  beforeEach(boot);

  // a 300 px card (clips), a 220 px ring box at boxLeft inside it, one badge
  // border: the card's border width (clientLeft); scale: a transform on the
  // way up (rects scaled, offset/client sizes not)
  const mk = ({ left, push, cardW = 300, boxLeft = 40, border = 0, scale = 1 }) => {
    const clip = document.createElement('div');
    clip.style.overflowX = 'hidden';
    const box = document.createElement('div');
    const badge = document.createElement('span');
    badge.style.left = `${left}px`;
    badge.style.setProperty('--push', String(push));
    box.appendChild(badge);
    clip.appendChild(box);
    document.body.appendChild(clip);
    clip.getBoundingClientRect = () => ({ left: 0, right: cardW * scale, width: cardW * scale });
    Object.defineProperty(clip, 'clientLeft', { value: border });
    Object.defineProperty(clip, 'clientWidth', { value: cardW - 2 * border });
    box.getBoundingClientRect = () => ({ left: boxLeft * scale, width: 220 * scale });
    Object.defineProperty(box, 'offsetWidth', { value: 220 });
    return badge;
  };
  const k = (b) => b.style.getPropertyValue('--push-k');
  const nudge = (b) => b.style.getPropertyValue('--nudge');
  beforeEach(() => { global.window.getComputedStyle = (el) => globalThis.getComputedStyle(el); });

  it('a pill with room grows all the way out', () => {
    // 3 o'clock, 74 px pill: needs 37 + 23 px right of its point; the card leaves 23 + 37
    const b = mk({ left: 196, push: 1 });
    C().CategoryRing._fitBadge(b, 74);
    expect(k(b)).toBe('');
    expect(nudge(b)).toBe('');
  });

  it('a pill near the card edge grows out only as far as the room (both sides)', () => {
    const right = mk({ left: 196, push: 1, cardW: 280 }); // 3 px past a centred pill
    C().CategoryRing._fitBadge(right, 74);
    expect(k(right)).toBe((3 / 23).toFixed(3));
    expect(nudge(right)).toBe('');
    const leftSide = mk({ left: 24, push: -1, boxLeft: 20 });
    C().CategoryRing._fitBadge(leftSide, 74);
    expect(k(leftSide)).toBe((3 / 23).toFixed(3));
  });

  it('a pill that crosses the edge even centred is centred and nudged back in', () => {
    const b = mk({ left: 196, push: 1, cardW: 270 });
    C().CategoryRing._fitBadge(b, 74);
    expect(k(b)).toBe('0.000');
    expect(nudge(b)).toBe('-7.0px');
    const l = mk({ left: 24, push: -1, boxLeft: 2 });
    C().CategoryRing._fitBadge(l, 74);
    expect(nudge(l)).toBe('15.0px');
  });

  it("measures inside the card's border, in unscaled px", () => {
    const bordered = mk({ left: 196, push: 1, border: 10 }); // padding box 10..290
    C().CategoryRing._fitBadge(bordered, 74);
    expect(k(bordered)).toBe((13 / 23).toFixed(3));
    const scaled = mk({ left: 196, push: 1, cardW: 280, scale: 2 });
    C().CategoryRing._fitBadge(scaled, 74);
    expect(k(scaled)).toBe((3 / 23).toFixed(3)); // as unscaled
  });

  it('a refit starts clean, and a failed layout read leaves the pill unfitted', () => {
    const b = mk({ left: 196, push: 1, cardW: 270 });
    C().CategoryRing._fitBadge(b, 74);
    expect(nudge(b)).not.toBe('');
    global.window.getComputedStyle = () => { throw new Error('no layout'); };
    C().CategoryRing._fitBadge(b, 74);
    expect(k(b)).toBe('');
    expect(nudge(b)).toBe('');
  });

  it('large text from a 20 px root: Android 115 % (18.4 px) keeps the hole, 130 % (20.8 px) moves the readout below', () => {
    const at = (fontSize) => { global.window.getComputedStyle = () => ({ fontSize }); return C().CategoryRing.bigText(); };
    expect(at('16px')).toBe(false);
    expect(at('18.4px')).toBe(false);
    expect(at('20px')).toBe(true);
    expect(at('20.8px')).toBe(true);
  });
});

describe('the Goals ring', () => {
  beforeEach(() => {
    boot();
    S().dispatch('SET_VIEW', 'budget');
    const V = global.window.Views.BudgetView;
    V.editCategoryId = null;
    V.currentBudgetFilter = 'expense';
    V._ringFocus = null;
  });

  const V = () => global.window.Views.BudgetView;
  const render = (isEntry) => {
    rv().innerHTML = V().render(S().getState());
    V().attachEvents(rv(), S().getState(), isEntry);
    return charts[charts.length - 1];
  };
  // 7 budgeted categories with spending: the 5 biggest + Others (2)
  const seven = () => {
    [['cat_rent', 900], ['cat_groceries', 300], ['cat_dining', 120], ['cat_transport', 80], ['cat_utilities', 60], ['cat_health', 40], ['cat_shopping', 20]]
      .forEach(([c, a]) => { budget(c, a + 100); spend(a, c); });
    budget('cat_entertainment', 50); // budgeted, nothing spent: not on the ring
  };
  // tap the slice where it is drawn (the middle of its painted arc)
  const tapSlice = (id) => {
    const ring = V()._passTotals.ring;
    const i = V()._passTotals.slices.findIndex(s => s.id === id);
    const p = C().CategoryRing.point(ring.geo, ring.geo.arcs[i].mid, 68);
    rv().querySelector('#budget-ring-box').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: p.x, clientY: p.y }));
  };
  const box = () => rv().querySelector('#budget-ring-box');

  it('7 spending categories: 5 slices + Others, biggest first, then the track; Chart.js events off, padding 7, the focus plugin', () => {
    seven();
    const chart = render(false);
    const ds = chart.config.data.datasets[0];
    // allocated 2,270 (each budget = its spend + 100, Entertainment 50), spent 1,520
    expect(ds.data).toEqual([900, 300, 120, 80, 60, 60, 750]);
    expect(ds.backgroundColor).toEqual(['#3b82f6', '#059669', '#ea580c', '#0891b2', '#a16207', '#64748b', '#e2e8f0']);
    expect(ds.hoverOffset).toBe(0);
    expect(chart.config.options.events).toEqual([]);
    expect(chart.config.options.layout).toEqual({ padding: 7 });
    expect(chart.config.plugins.map(p => p.id)).toEqual(['stackdRingFocus']);
  });

  it('row icons: the slice colour, slate inside Others, none off the ring', () => {
    seven();
    render(false);
    const icon = (id) => rv().querySelector(`.budget-cat-row[data-id="${id}"] .list-item-icon`).style.color;
    expect(icon('cat_rent')).toBe(hexToRgb('#3b82f6'));
    expect(icon('cat_health')).toBe(hexToRgb('#64748b'));
    expect(icon('cat_shopping')).toBe(hexToRgb('#64748b'));
    expect(icon('cat_entertainment')).toBe('');
    expect(icon('cat_other')).toBe(''); // no budget at all
  });

  it('one labelled button per slice (not the track), outside the centre, and the canvas is hidden from screen readers', () => {
    seven();
    render(false);
    const group = rv().querySelector('.ring-arc-group');
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Spending by category. Choose one to see its share.');
    const btns = [...group.querySelectorAll('button.ring-arc-btn')];
    expect(btns).toHaveLength(6);
    expect(btns[0].getAttribute('aria-label')).toMatch(/^Rent: .*900\.00, 59\.2% of spending$/);
    expect(btns[5].getAttribute('aria-label')).toMatch(/^Others \(2: Health, Shopping\): .*60\.00, 3\.9% of spending$/);
    expect(btns.every(b => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(rv().querySelector('.donut-chart-center .ring-arc-btn')).toBeNull();
    expect(rv().querySelector('#budgetChart').getAttribute('aria-hidden')).toBe('true');
  });

  it('a tap focuses the slice: centre, aria-pressed, the badge (icon, then the share at 0.9 s), the live region — no dispatch, no new chart', () => {
    seven();
    render(false);
    global.window.Components.Announcer.ensure();
    const dispatch = vi.spyOn(S(), 'dispatch');
    const before = charts.length;
    tapSlice('cat_groceries');
    expect(box().classList.contains('is-focused')).toBe(true);
    expect(box().querySelector('.ring-focus-name').textContent).toBe('Groceries');
    expect(box().querySelector('.ring-focus-amount').textContent).toMatch(/300\.00/);
    expect(box().querySelector('.ring-focus-caption').textContent).toMatch(/^of .*1,520\.00 spent$/);
    expect(box().querySelector('.ring-arc-btn[data-arc-id="cat_groceries"]').getAttribute('aria-pressed')).toBe('true');
    const badge = box().querySelector('.ring-badge[data-arc-id="cat_groceries"]');
    vi.advanceTimersByTime(60);
    expect(badge.classList.contains('is-on')).toBe(true);
    expect(badge.classList.contains('is-pct')).toBe(false);
    // review C9: the pill is measured with the icon and the share inside
    // (max-content), the disc width is committed, then it grows to the
    // measured width — max-content alone cannot animate
    const reads = [];
    Object.defineProperty(badge, 'offsetWidth', { configurable: true, get() { reads.push(badge.style.width); return badge.style.width === 'max-content' ? 66.4 : 28; } });
    vi.advanceTimersByTime(900);
    expect(badge.classList.contains('is-pct')).toBe(true);
    expect(reads).toEqual(['max-content', '28px']);
    expect(badge.style.width).toBe('67px');
    expect(badge.querySelector('.ring-badge-icon [data-lucide], .ring-badge-icon svg')).not.toBeNull();
    expect(badge.querySelector('.ring-badge-pct').textContent).toBe('19.7%');
    expect(document.getElementById('sr-announcer').textContent).toMatch(/^Groceries: .*300\.00, 19\.7% of spending$/);
    expect(dispatch).not.toHaveBeenCalled();
    expect(charts.length).toBe(before);
    expect(V()._ringFocus).toEqual({ tab: 'expense', id: 'cat_groceries' });
  });

  it('the same slice again, the track, the hole and Escape each clear the focus', () => {
    seven();
    render(false);
    tapSlice('cat_rent');
    tapSlice('cat_rent');
    expect(V()._ringFocus).toBeNull();
    expect(box().classList.contains('is-focused')).toBe(false);
    tapSlice('cat_rent');
    box().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 90, clientY: 90 })); // the hole
    expect(V()._ringFocus).toBeNull();
    // the track, away from any halo: the middle of the remaining-budget arc
    tapSlice('cat_rent');
    const ring = V()._passTotals.ring;
    const t = C().CategoryRing.point(ring.geo, ring.geo.arcs[6].mid, 68);
    box().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: t.x, clientY: t.y }));
    expect(V()._ringFocus).toBeNull();
    // anywhere else on the summary card, with the live region saying so
    global.window.Components.Announcer.ensure();
    tapSlice('cat_rent');
    vi.advanceTimersByTime(100);
    rv().querySelector('#budget-summary-card').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(V()._ringFocus).toBeNull();
    vi.advanceTimersByTime(100);
    expect(document.getElementById('sr-announcer').textContent).toBe('Showing the whole budget');
    tapSlice('cat_dining');
    const btn = box().querySelector('.ring-arc-btn[data-arc-id="cat_dining"]');
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(V()._ringFocus).toBeNull();
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('a button activation (keyboard, screen reader) focuses without the live region; a tap on another slice moves the focus', () => {
    seven();
    render(false);
    global.window.Components.Announcer.ensure();
    const btn = box().querySelector('.ring-arc-btn[data-arc-id="__others__"]');
    btn.click();
    expect(V()._ringFocus.id).toBe('__others__');
    expect(box().querySelector('.ring-focus-name').textContent).toBe('Others (2)');
    vi.advanceTimersByTime(200);
    expect(document.getElementById('sr-announcer').textContent).toBe('');
    tapSlice('cat_transport');
    expect(V()._ringFocus.id).toBe('cat_transport');
    expect(box().querySelector('.ring-arc-btn[data-arc-id="__others__"]').getAttribute('aria-pressed')).toBe('false');
  });

  it('a re-render restores the focus in its final state, with no timers; a month without that slice drops it; the tab switch drops it', () => {
    seven();
    render(false);
    tapSlice('cat_dining');
    vi.advanceTimersByTime(1000);
    render(false);
    expect(box().classList.contains('is-focused')).toBe(true);
    const badge = box().querySelector('.ring-badge[data-arc-id="cat_dining"]');
    expect([...badge.classList]).toEqual(expect.arrayContaining(['is-on', 'is-pct', 'is-static']));
    expect(vi.getTimerCount()).toBe(0);
    S().dispatch('SET_MONTH_FILTER', '2026-09'); // nothing spent that month
    render(false);
    expect(V()._ringFocus).toBeNull();
    S().dispatch('SET_MONTH_FILTER', '2026-10');
    render(false);
    tapSlice('cat_dining');
    rv().querySelector('#bdg-toggle-income').click();
    expect(V()._ringFocus).toBeNull();
  });

  it('leaving Goals drops the focus and every timer', () => {
    seven();
    render(false);
    tapSlice('cat_rent');
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    V().destroy();
    expect(V()._ringFocus).toBeNull();
    vi.advanceTimersByTime(70); // only the live region's own message was still due
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reduced motion: the badge shows the icon and the share together at once', () => {
    reduce = true;
    seven();
    render(false);
    const fit = vi.spyOn(C().CategoryRing, '_fitBadge');
    tapSlice('cat_rent');
    const badge = box().querySelector('.ring-badge[data-arc-id="cat_rent"]');
    expect([...badge.classList]).toEqual(expect.arrayContaining(['is-on', 'is-both']));
    expect(fit).toHaveBeenCalledWith(badge, expect.any(Number)); // fitted to its card
    vi.advanceTimersByTime(70); // the live region's message
    expect(vi.getTimerCount()).toBe(0); // no badge timers at all
  });

  it('every pill is fitted to its card: on the morph, on a restore and on a resize', () => {
    seven();
    render(false);
    const CR = C().CategoryRing;
    const fit = vi.spyOn(CR, '_fitBadge');
    tapSlice('cat_dining');
    const badge = () => box().querySelector('.ring-badge[data-arc-id="cat_dining"]');
    vi.advanceTimersByTime(960);
    expect(fit).toHaveBeenCalledWith(badge(), 64); // the measured width (jsdom: none → 64)
    fit.mockClear();
    const ow = Object.getOwnPropertyDescriptor(global.HTMLElement.prototype, 'offsetWidth');
    Object.defineProperty(global.HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return this.classList && this.classList.contains('ring-badge') ? 70 : 0; } });
    try {
      render(false); // a re-render restores the pill: fitted in place
      expect(fit).toHaveBeenCalledWith(badge(), 70);
      expect(badge().classList.contains('is-reset')).toBe(false);
      fit.mockClear();
      CR._refitFocused(); // what a resize runs
      expect(fit).toHaveBeenCalledWith(badge(), 70);
    } finally {
      if (ow) Object.defineProperty(global.HTMLElement.prototype, 'offsetWidth', ow);
    }
  });

  it('the pill that loses the focus fades out where it is; a re-tap starts it as a clean disc', () => {
    seven();
    render(false);
    tapSlice('cat_dining');
    vi.advanceTimersByTime(960);
    const badge = box().querySelector('.ring-badge[data-arc-id="cat_dining"]');
    badge.style.setProperty('--push-k', '0.5'); // as a fit would
    const width = badge.style.width;
    tapSlice('cat_rent'); // the focus moves
    expect(badge.classList.contains('is-on')).toBe(false);
    expect([...badge.classList]).toEqual(expect.arrayContaining(['is-leaving', 'is-pct'])); // same pill, fading
    expect(badge.style.width).toBe(width);
    expect(badge.style.getPropertyValue('--push-k')).toBe('0.5');
    tapSlice('cat_dining'); // back, while it may still be fading
    ['is-leaving', 'is-pct', 'is-static', 'is-both', 'is-reset', 'is-on'].forEach(c => expect(badge.classList.contains(c), c).toBe(false));
    expect(badge.style.width).toBe('');
    expect(badge.style.getPropertyValue('--push-k')).toBe('');
    vi.advanceTimersByTime(60);
    expect(badge.classList.contains('is-on')).toBe(true); // then pops in as the disc
  });

  it('an overspent month: the slices fill the circle, the centre still reads Overspent, and slices stay tappable', () => {
    budget('cat_groceries', 100);
    budget('cat_dining', 100);
    spend(150, 'cat_groceries');
    spend(80, 'cat_dining');
    const chart = render(false);
    expect(chart.config.data.datasets[0].data).toEqual([150, 80]);
    expect(rv().querySelector('.donut-chart-center').textContent).toContain('Overspent');
    tapSlice('cat_dining');
    expect(V()._ringFocus.id).toBe('cat_dining');
  });

  it('nothing spent: the bare track, no buttons, no badges', () => {
    budget('cat_groceries', 100);
    const chart = render(false);
    expect(chart.config.data.datasets[0].data).toEqual([1]);
    expect(rv().querySelector('.ring-arc-btn')).toBeNull();
    expect(rv().querySelector('.ring-badge')).toBeNull();
  });

  it('escapes the member names inside the Others button name too', () => {
    [['cat_rent', 900], ['cat_groceries', 300], ['cat_dining', 120], ['cat_transport', 80], ['cat_utilities', 60], ['cat_health', 40]]
      .forEach(([c, a]) => { budget(c, a + 100); spend(a, c); });
    S().dispatch('ADD_CATEGORY', { name: 'x" onfocus="alert(1)"><img src=x>', icon: 'tag', typeHint: 'expense' });
    const evil = S().getState().categories.find(c => c.name.startsWith('x"'));
    budget(evil.id, 100);
    spend(5, evil.id); // the smallest: folds into Others with Health
    render(false);
    expect(rv().querySelector('img')).toBeNull();
    expect(rv().querySelector('[onfocus]')).toBeNull();
    const others = rv().querySelector('.ring-arc-btn[data-arc-id="__others__"]');
    expect(others.getAttribute('aria-label')).toContain('x" onfocus="alert(1)"><img src=x>');
  });

  it('large text: the readout moves under the ring (in flow) with the share in its caption; the hole keeps the resting centre', () => {
    seven();
    vi.spyOn(V(), '_ringBigText').mockReturnValue(true);
    render(false);
    expect(box().classList.contains('ring--big-text')).toBe(true);
    expect(box().querySelector('.ring-focus-readout')).toBeNull();
    const below = box().nextElementSibling;
    expect(below.classList.contains('ring-focus-readout--below')).toBe(true);
    tapSlice('cat_groceries');
    expect(below.querySelector('.ring-focus-name').textContent).toBe('Groceries');
    expect(below.querySelector('.ring-focus-caption').textContent).toMatch(/^19\.7% of .*1,520\.00 spent$/);
    render(false); // the markup path writes the same
    expect(box().nextElementSibling.querySelector('.ring-focus-caption').textContent).toMatch(/^19\.7% of .*1,520\.00 spent$/);
  });

  it('escapes category names in the button names and the badges', () => {
    S().dispatch('ADD_CATEGORY', { name: '<img src=x onerror=alert(1)>', icon: 'tag', typeHint: 'expense' });
    const cat = S().getState().categories.find(c => c.name.startsWith('<img'));
    budget(cat.id, 100);
    spend(10, cat.id);
    render(false);
    expect(rv().querySelector('img')).toBeNull(); // nothing was injected anywhere
    expect(rv().querySelector('.ring-arc-btn').getAttribute('aria-label')).toContain('<img src=x onerror=alert(1)>');
    expect(rv().querySelector('.ring-badge-pct').textContent).toBe('100%');
  });
});

// 1.2.2 (HG-8 P2): the Analytics donut shares the fold and the tap-to-focus.
describe('the Analytics ring', () => {
  beforeEach(() => {
    boot();
    S().dispatch('SET_VIEW', 'analytics');
    const D = C().CategoryDonutChart;
    D._focus = null;
    D._currentType = 'expense';
    D._expandedCatId = null;
  });

  const A = () => global.window.Views.AnalyticsView;
  const D = () => C().CategoryDonutChart;
  const render = (isEntry) => {
    rv().innerHTML = A().render(S().getState());
    A().attachEvents(rv(), S().getState(), isEntry);
    return charts.filter(c => c.config.type === 'doughnut').pop();
  };
  const seven = () => {
    [['cat_rent', 900], ['cat_groceries', 300], ['cat_dining', 120], ['cat_transport', 80], ['cat_utilities', 60], ['cat_health', 40], ['cat_shopping', 20]]
      .forEach(([c, a]) => spend(a, c));
  };
  const abox = () => rv().querySelector('#analytics-ring-box');
  const tap = (id) => {
    const pass = D()._ringPass;
    const i = pass.slices.findIndex(s => s.id === id);
    const p = C().CategoryRing.point(pass.ring.geo, pass.ring.geo.arcs[i].mid, (pass.ring.geo.outer + pass.ring.geo.inner) / 2);
    abox().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: p.x, clientY: p.y }));
  };

  // 1.3.2 (AB-1/AB-2): every category has its slice and its row — no Others
  it('7 categories: 7 slices, no Others; no tooltip, no Chart.js events, the label and focus plugins, a 280 px ring', () => {
    seven();
    const chart = render(false);
    const ds = chart.config.data.datasets[0];
    expect(ds.data).toEqual([900, 300, 120, 80, 60, 40, 20]);
    expect(ds.backgroundColor).toEqual(['#3b82f6', '#059669', '#ea580c', '#0891b2', '#a16207', '#c026d3', '#db2777']);
    expect(ds.hoverOffset).toBe(0);
    expect(chart.config.options.events).toEqual([]);
    expect(chart.config.options.cutout).toBe('58%');
    expect(chart.config.options.plugins.tooltip).toEqual({ enabled: false });
    expect(chart.config.plugins.map(p => p.id)).toEqual(['stackdRingLabels', 'stackdRingFocus']);
    expect(abox().classList.contains('ring-box--xl')).toBe(true);
    expect(abox().style.width).toBe('280px');
    expect(D()._ringPass.ring.geo.outer).toBe(129); // (280 - 20 - 2) / 2: 1.4.0 (RC-1) padding 10 keeps the focused slice inside
    expect(rv().querySelectorAll('#analytics-ring-box .ring-arc-btn')).toHaveLength(7);
    expect(rv().querySelectorAll('#analytics-ring-box .ring-badge')).toHaveLength(0);
    expect(rv().querySelector('.ring-arc-group').getAttribute('aria-label')).toBe('Categories. Choose one to see its share.');
    const legend = [...rv().querySelectorAll('.cat-swipe')].map(r => r.dataset.catId);
    expect(legend).toEqual(['cat_rent', 'cat_groceries', 'cat_dining', 'cat_transport', 'cat_utilities', 'cat_health', 'cat_shopping']);
    expect(rv().querySelector('[data-cat-id="__others__"]')).toBeNull();
    // the share of each slice, whole numbers, ink chosen per colour
    expect(chart.$ringLabels.map(l => l.text)).toEqual(['59%', '20%', '8%', '5%', '4%', '3%', '1%']);
    expect(chart.$ringLabels.every(l => l.ink === '#ffffff')).toBe(true);
  });

  it('a tap focuses the slice: the readout (share of spending), the badge, the live region; the centre keeps its TOTAL markup', () => {
    seven();
    render(false);
    global.window.Components.Announcer.ensure();
    tap('cat_groceries');
    expect(abox().classList.contains('is-focused')).toBe(true);
    expect(abox().querySelector('.ring-focus-name').textContent).toBe('Groceries');
    expect(abox().querySelector('.ring-focus-caption').textContent).toMatch(/^of .*1,520\.00 spent$/);
    expect(abox().querySelector('.donut-total-label').textContent).toBe('Total');
    vi.advanceTimersByTime(1000);
    expect(abox().querySelector('.ring-badge')).toBeNull(); // 1.3.2 (D4): the slice carries its share
    expect(document.getElementById('sr-announcer').textContent).toMatch(/^Groceries: .*300\.00, 19\.7% of spending$/);
    // 1.3.2 (AB-8): the row of the tapped slice is marked
    const group = rv().querySelector('.donut-legend-group[data-cat-group="cat_groceries"]');
    expect(group.classList.contains('is-marked')).toBe(true);
    vi.advanceTimersByTime(1500);
    expect(group.classList.contains('is-marked')).toBe(false);
    // the smallest slice is a slice of its own
    tap('cat_shopping');
    expect(abox().querySelector('.ring-focus-name').textContent).toBe('Shopping');
    // a quick second tap moves the mark: one row marked, and it clears
    tap('cat_dining');
    expect([...rv().querySelectorAll('.donut-legend-group.is-marked')].map(g => g.dataset.catGroup)).toEqual(['cat_dining']);
    vi.advanceTimersByTime(1500);
    expect(rv().querySelectorAll('.donut-legend-group.is-marked')).toHaveLength(0);
  });

  it('income speaks of income; the type toggle drops the focus', () => {
    seven();
    S().dispatch('ADD_TRANSACTION', { type: 'income', amount: 2000, accountId: acc(), categoryId: 'cat_salary', date: '2026-10-03' });
    render(false);
    tap('cat_rent');
    expect(D()._focus).toEqual({ type: 'expense', id: 'cat_rent' });
    rv().querySelector('.chart-toggle-btn[data-type="income"]').click();
    expect(D()._focus).toBeNull();
    const btn = rv().querySelector('#analytics-ring-box .ring-arc-btn');
    expect(btn.getAttribute('aria-label')).toMatch(/^Salary: .*2,000\.00, 100% of income$/);
    btn.click();
    expect(abox().querySelector('.ring-focus-caption').textContent).toMatch(/^of .*2,000\.00 received$/);
  });

  it('a re-render restores the focus in its final state; leaving Analytics drops it and its timers', () => {
    seven();
    render(false);
    tap('cat_dining');
    vi.advanceTimersByTime(1000);
    render(false);
    expect(abox().classList.contains('is-focused')).toBe(true);
    expect(abox().querySelector('.ring-focus-name').textContent).toBe('Dining Out');
    tap('cat_rent');
    vi.advanceTimersByTime(1500); // the row mark
    A().destroy();
    expect(D()._focus).toBeNull();
    vi.advanceTimersByTime(70); // the live region's own message
    expect(vi.getTimerCount()).toBe(0);
  });

  it('the Today / period-end chips leave the ring alone (the donut binds only its own Expenses / Income buttons)', () => {
    seven();
    render(false);
    tap('cat_groceries');
    const chips = [...rv().querySelectorAll('#balance-mode-toggle .chart-toggle-btn')];
    expect(chips.length).toBe(2);
    const before = charts.filter(c => c.config.type === 'doughnut').length;
    chips.find(c => c.classList.contains('active')).click();
    expect(D()._focus).toEqual({ type: 'expense', id: 'cat_groceries' });
    expect(charts.filter(c => c.config.type === 'doughnut').length).toBe(before); // no donut rebuild
  });

  it('switching type from a donut with no data replaces the donut card, never the Net Flow card', () => {
    S().dispatch('ADD_TRANSACTION', { type: 'income', amount: 2000, accountId: acc(), categoryId: 'cat_salary', date: '2026-10-03' });
    render(false); // no expenses: the donut shows its empty state
    const netFlowCard = rv().querySelector('.category-donut-card').previousElementSibling;
    rv().querySelector('.category-donut-card .chart-toggle-btn[data-type="income"]').click();
    expect(rv().querySelectorAll('.category-donut-card')).toHaveLength(1);
    expect(rv().querySelector('#analytics-ring-box')).not.toBeNull();
    if (netFlowCard) expect(netFlowCard.isConnected).toBe(true);
  });

  it('large text: the readout sits under the ring', () => {
    seven();
    const spy = vi.spyOn(C().CategoryRing, 'bigText').mockReturnValue(true);
    render(false);
    tap('cat_rent');
    const below = abox().nextElementSibling;
    expect(below.classList.contains('ring-focus-readout--below')).toBe(true);
    expect(below.querySelector('.ring-focus-caption').textContent).toMatch(/^59\.2% of .*1,520\.00 spent$/);
    spy.mockRestore();
  });

  it('the hole clears; a legend row still opens its tag breakdown, independently of the ring', () => {
    seven();
    render(false);
    tap('cat_rent');
    const g = D()._ringPass.ring.geo;
    abox().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: g.cx, clientY: g.cy }));
    expect(D()._focus).toBeNull();
    const row = rv().querySelector('.cat-swipe[data-cat-id="cat_groceries"] .cat-swipe-content');
    row.click(); // 1.3.2 (AB-4): a tap opens the row's actions
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(D()._focus).toBeNull();
  });
});

// 1.3.2 (AB-1…AB-8, docs/analytics-breakdown-plan.md)
describe('the Analytics breakdown (1.3.2)', () => {
  beforeEach(() => {
    boot();
    global.requestAnimationFrame = (fn) => setTimeout(fn, 0); // the sheet's open class
    global.window.requestAnimationFrame = global.requestAnimationFrame;
    S().dispatch('SET_VIEW', 'analytics');
    const D = C().CategoryDonutChart;
    D._focus = null;
    D._currentType = 'expense';
    D._expandedCatId = null;
  });

  const A = () => global.window.Views.AnalyticsView;
  const D = () => C().CategoryDonutChart;
  const render = () => {
    rv().innerHTML = A().render(S().getState());
    A().attachEvents(rv(), S().getState(), false);
  };
  const tagged = (amount, cat, tags, date = '2026-10-05') =>
    S().dispatch('ADD_TRANSACTION', { type: 'expense', amount, accountId: acc(), categoryId: cat, date, tags });
  const swipe = (id) => rv().querySelector(`.cat-swipe[data-cat-id="${id}"]`);

  it('a tap opens Tags and Transactions; a second tap, or another row, closes it', () => {
    spend(50, 'cat_groceries');
    spend(20, 'cat_dining');
    render();
    const g = swipe('cat_groceries');
    const content = g.querySelector('.cat-swipe-content');
    expect([...g.querySelectorAll('.cat-act')].map(b => b.dataset.act)).toEqual(['tags', 'list']);
    expect(g.querySelector('.cat-act').getAttribute('tabindex')).toBe('-1');
    content.click();
    expect(g.classList.contains('is-open')).toBe(true);
    expect(content.style.transform).toBe('translateX(-132px)');
    expect(g.querySelector('.cat-act').getAttribute('tabindex')).toBe('0');
    expect(g.querySelector('.cat-act[data-act="tags"]').getAttribute('aria-label')).toBe('Tags of Groceries');
    swipe('cat_dining').querySelector('.cat-swipe-content').click();
    expect(content.getAttribute('aria-expanded')).toBe('false');
    expect(swipe('cat_dining').querySelector('.cat-swipe-content').getAttribute('aria-expanded')).toBe('true');
    swipe('cat_dining').querySelector('.cat-swipe-content').click();
    expect(swipe('cat_dining').querySelector('.cat-swipe-content').getAttribute('aria-expanded')).toBe('false');
  });

  it('Tags lists the category\'s tags under it: a count ring, the share and the amount; "No tag" last; Tags again closes', () => {
    tagged(60, 'cat_groceries', ['market']);
    tagged(30, 'cat_groceries', ['market', 'organic']);
    tagged(10, 'cat_groceries', []);
    render();
    swipe('cat_groceries').querySelector('.cat-act[data-act="tags"]').click();
    expect(D()._expandedCatId).toBe('cat_groceries');
    const rows = [...rv().querySelectorAll('[data-tag-panel="cat_groceries"] .donut-tag-row')];
    expect(rows.map(r => r.dataset.tagRow)).toEqual(['market', 'organic', '__untagged__']);
    expect(rows[0].querySelector('.donut-tag-name').textContent).toBe('#market');
    expect(rows[0].querySelector('.count-ring-text').textContent).toBe('2');
    expect(rows[0].querySelector('.donut-tag-pct').textContent).toBe('90.0%');
    expect(rows[0].getAttribute('aria-label')).toMatch(/^#market: 2 transactions, 90\.0%, .*90\.00$/);
    expect(rows[1].getAttribute('aria-label')).toMatch(/^#organic: 1 transaction, /);
    expect(rows[2].querySelector('.donut-tag-name').textContent).toBe('No tag');
    // the ring is filled by the share, in the category's colour
    const arc = rows[0].querySelector('.count-ring-arc');
    expect(arc.getAttribute('stroke')).toBe('#059669');
    expect(Number(arc.getAttribute('stroke-dasharray').split(' ')[0])).toBeCloseTo(2 * Math.PI * 15 * 0.9, 1);
    // the actions closed; a re-render keeps the panel; Tags again closes it
    expect(swipe('cat_groceries').querySelector('.cat-swipe-content').getAttribute('aria-expanded')).toBe('false');
    render();
    expect(rv().querySelectorAll('[data-tag-panel="cat_groceries"] .donut-tag-row')).toHaveLength(3);
    swipe('cat_groceries').querySelector('.cat-act[data-act="tags"]').click();
    expect(D()._expandedCatId).toBeNull();
    expect(rv().querySelectorAll('[data-tag-panel="cat_groceries"] .donut-tag-row')).toHaveLength(0);
    // a tap on the row of an open tag list closes the list (it does not slide)
    swipe('cat_groceries').querySelector('.cat-swipe-content').click();
    swipe('cat_groceries').querySelector('.cat-act[data-act="tags"]').click();
    expect(D()._expandedCatId).toBe('cat_groceries');
    const content = swipe('cat_groceries').querySelector('.cat-swipe-content');
    content.click();
    expect(D()._expandedCatId).toBeNull();
    expect(content.getAttribute('aria-expanded')).toBe('false');
    expect(rv().querySelectorAll('[data-tag-panel="cat_groceries"] .donut-tag-row')).toHaveLength(0);
    content.click(); // closed list: a tap slides the row again
    expect(content.getAttribute('aria-expanded')).toBe('true');
  });

  it('a tag opens a sheet of its transactions with the Σ total; a row opens the form, from Analytics', () => {
    tagged(60, 'cat_groceries', ['market'], '2026-10-04');
    tagged(30, 'cat_groceries', ['market', 'organic'], '2026-10-09');
    tagged(10, 'cat_groceries', []);
    tagged(99, 'cat_dining', ['market']); // another category: not in the sheet
    S().dispatch('ADD_TRANSACTION', { type: 'expense', amount: 7, accountId: acc(), categoryId: 'cat_groceries', date: '2026-10-06', tags: ['market'], isPaid: false });
    render();
    swipe('cat_groceries').querySelector('.cat-act[data-act="tags"]').click();
    rv().querySelector('[data-tag-panel="cat_groceries"] .donut-tag-row[data-tag-row="market"]').click();
    const sheet = document.getElementById('tx-list-sheet');
    expect(sheet).not.toBeNull();
    expect(sheet.querySelector('.tx-sheet-title').textContent).toBe('#market');
    expect(sheet.querySelector('.tx-sheet-sub').textContent).toMatch(/^Groceries · October 2026 · 2 transactions$/);
    const items = [...sheet.querySelectorAll('.tx-sheet-list .list-item')];
    expect(items.map(i => S().getState().transactions.find(t => t.id === i.dataset.id).amount)).toEqual([30, 60]); // newest first, the unpaid one left out
    expect(sheet.querySelector('.tx-sheet-total-amount').textContent).toMatch(/90\.00$/);
    expect(sheet.querySelector('[data-back-dismiss]')).not.toBeNull();
    items[1].click();
    expect(document.getElementById('tx-list-sheet')).toBeNull();
    expect(global.window.Router.navigate).toHaveBeenCalledWith('#edit?id=' + encodeURIComponent(items[1].dataset.id) + '&from=analytics');
  });

  it('List opens every transaction of the category; "No tag" opens the untagged ones', () => {
    tagged(60, 'cat_groceries', ['market']);
    tagged(10, 'cat_groceries', []);
    render();
    swipe('cat_groceries').querySelector('.cat-act[data-act="list"]').click();
    let sheet = document.getElementById('tx-list-sheet');
    expect(sheet.querySelector('.tx-sheet-title').textContent).toBe('Groceries');
    expect(sheet.querySelectorAll('.tx-sheet-list .list-item')).toHaveLength(2);
    expect(sheet.querySelector('.tx-sheet-total-amount').textContent).toMatch(/70\.00$/);
    sheet.remove();
    swipe('cat_groceries').querySelector('.cat-act[data-act="tags"]').click();
    rv().querySelector('.donut-tag-row[data-tag-row="__untagged__"]').click();
    sheet = document.getElementById('tx-list-sheet');
    expect(sheet.querySelector('.tx-sheet-title').textContent).toBe('No tag');
    expect(sheet.querySelectorAll('.tx-sheet-list .list-item')).toHaveLength(1);
  });

  it('income works the same way', () => {
    S().dispatch('ADD_TRANSACTION', { type: 'income', amount: 2000, accountId: acc(), categoryId: 'cat_salary', date: '2026-10-03', tags: ['acme'] });
    spend(5, 'cat_groceries');
    render();
    rv().querySelector('.chart-toggle-btn[data-type="income"]').click();
    swipe('cat_salary').querySelector('.cat-act[data-act="list"]').click();
    const sheet = document.getElementById('tx-list-sheet');
    expect(sheet.querySelectorAll('.tx-sheet-list .list-item')).toHaveLength(1);
    expect(sheet.querySelector('.tx-sheet-total-amount').textContent).toMatch(/2,000\.00$/);
  });

  it('a stored tag or category name is escaped in the rows and the sheet', () => {
    S().dispatch('ADD_CATEGORY', { id: 'u-x', name: '<img src=x onerror=alert(1)>', icon: 'pin', typeHint: 'expense' });
    tagged(10, 'u-x', ['<b>x</b>']);
    render();
    expect(rv().querySelector('img[src="x"]')).toBeNull();
    swipe('u-x').querySelector('.cat-act[data-act="tags"]').click();
    expect(rv().querySelector('.donut-tag-name').textContent).toBe('#<b>x</b>');
    expect(rv().querySelector('.donut-tag-panel b')).toBeNull();
    rv().querySelector('.donut-tag-row').click();
    const sheet = document.getElementById('tx-list-sheet');
    expect(sheet.querySelector('b')).toBeNull();
    expect(sheet.querySelector('.tx-sheet-sub').textContent).toMatch(/^<img src=x onerror=alert\(1\)> · /);
  });

  it('leaving Analytics removes the rows\' listeners and an open sheet', () => {
    spend(50, 'cat_groceries');
    render();
    expect(typeof rv()._donutRowsOff).toBe('function');
    swipe('cat_groceries').querySelector('.cat-act[data-act="list"]').click();
    A().destroy();
    expect(rv()._donutRowsOff).toBeNull();
    expect(document.getElementById('tx-list-sheet')).toBeNull();
  });

  it('labels: written only where the share fits the arc, never while the sweep is still growing it', () => {
    const CR = C().CategoryRing;
    const ctx = { font: '', measureText: (s) => ({ width: s.length * 7 }) };
    const el = (span) => ({ startAngle: 0, endAngle: span, innerRadius: 76, outerRadius: 132, x: 140, y: 140 });
    const wide = CR.labelFit(el(1), { text: '40%', span: 1 }, ctx);
    expect(wide).not.toBeNull();
    expect(wide.font).toMatch(/^700 12px /);
    expect(CR.labelFit(el(0.2), { text: '2%', span: 0.2 }, ctx)).toBeNull(); // chord ≈ 20.8 px < 14 + 8? fits the text? no: see below
    expect(CR.labelFit(el(0.5), { text: '8%', span: 1 }, ctx)).toBeNull(); // still sweeping
    expect(CR.labelFit({ ...el(1), innerRadius: 125 }, { text: '40%', span: 1 }, ctx)).toBeNull(); // a thin band
    expect(CR.labelInk('#3b82f6')).toBe('#ffffff');
    expect(CR.labelInk('#fde047')).toBe('#0f172a');
  });

  it('palette: the 12 biggest get 12 colours; past 12 no slice wears its neighbour\'s colour', () => {
    const P = C().CategoryPalette;
    const ids = Array.from({ length: 18 }, (_, i) => 'u-' + i);
    const map = P.assign(ids);
    expect(new Set(ids.slice(0, 12).map(id => map[id])).size).toBe(12);
    ids.forEach((id, i) => {
      const next = ids[(i + 1) % ids.length];
      expect(map[id], `${id} vs ${next}`).not.toBe(map[next]);
    });
    // up to 12: still the old rule (rank first, unique)
    expect(new Set(Object.values(P.assign(ids.slice(0, 12)))).size).toBe(12);
  });

  it('the transaction form leaves to Analytics only when it came from there', () => {
    const V = global.window.Views.AddTransactionView;
    global.window.Router.getParams = () => ({ id: 'x', from: 'analytics' });
    expect(V._exitRoute()).toBe('analytics');
    global.window.Router.getParams = () => ({ id: 'x', from: 'settings' });
    expect(V._exitRoute()).toBe('transactions');
    global.window.Router.getParams = () => ({ id: 'x' });
    expect(V._exitRoute()).toBe('transactions');
  });
});
