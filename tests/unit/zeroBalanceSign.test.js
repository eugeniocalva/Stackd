// 1.3.2 (BUG-221): an account emptied to zero by decimal amounts kept float
// dust (-1e-16 / +5e-17) and read as a red "-€0.00" or a green "€0.00". The
// sign of a figure is the sign of what it shows: Store.moneySign.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};

const makeLocalStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
};

let uuid = 0;

const boot = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
  uuid = 0;
  global.window = {
    crypto: { randomUUID: () => `uuid-${++uuid}` },
    localStorage: makeLocalStorage(),
    addEventListener: () => {},
    matchMedia: () => ({ matches: false, addEventListener: () => {}, addListener: () => {} }),
    document: { documentElement: { setAttribute: () => {}, classList: { add: () => {}, remove: () => {} } } }
  };
  global.localStorage = global.window.localStorage;
  global.window.localStorage.setItem('stackd_v1_homeWidgets', '[]');
  executeFile('db.js');
  executeFile('i18n.js');
  executeFile('i18n/en.js');
  executeFile('loan-engine.js');
  executeFile('store.js');
  executeFile('components.js');
  executeFile('widgets.js');
  global.window.Store.init();
};

afterEach(() => {
  vi.useRealTimers();
});

const Store = () => global.window.Store;
const W = () => global.window.Widgets;
const def = () => W().registry.accountBalances;

const account = (name, opening, extra = {}) => {
  Store().dispatch('ADD_ACCOUNT', { name, openingBalance: opening, openingDate: '2020-01-01', ...extra });
  return Store().getState().accounts.find(a => a.name === name).id;
};

const render = (config = {}) => {
  Store().dispatch('ADD_HOME_WIDGET', { type: 'accountBalances', size: 'large', config });
  const widgets = Store().getState().homeWidgets;
  const instance = widgets[widgets.length - 1];
  W()._passMemo = {};
  return { instance, html: def().render(instance, Store().getState()) };
};

const textOf = (html) => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};


const dust = () => {
  // 0.3 - 0.1 - 0.2 < 0 in either order; 0.1 + 0.2 - 0.3 > 0
  const neg = account('Cash', 0.3, { type: 'Cash' });
  const pos = account('Coverflex', 0.1, { type: 'Cash' });
  const tx = (id, accountId, type, amount) => Store().state.transactions.push(
    { id, accountId, categoryId: 'cat_groceries', type, amount, date: '2026-06-01', createdAt: '' });
  tx('d1', neg, 'expense', 0.1);
  tx('d2', neg, 'expense', 0.2);
  tx('d3', pos, 'income', 0.2);
  tx('d4', pos, 'expense', 0.3);
  return { neg, pos };
};

describe('BUG-221 — zero reads as zero', () => {
  beforeEach(boot);

  it('moneySign rounds to the digits a figure shows', () => {
    const S = Store();
    expect(S.moneySign(-1e-13, 'EUR')).toBe(0);
    expect(S.moneySign(5e-17, 'EUR')).toBe(0);
    expect(S.moneySign(-0.004, 'EUR')).toBe(0);
    expect(S.moneySign(-0.005, 'EUR')).toBe(-1);
    expect(S.moneySign(0.01, 'EUR')).toBe(1);
    expect(S.moneySign(-0.4, 'JPY')).toBe(0);
    expect(S.moneySign(-0.4, 'EUR', { whole: true })).toBe(0);
    expect(S.moneySign(NaN, 'EUR')).toBe(0);
  });

  it('formatCurrency never writes a minus on a figure that shows zero', () => {
    const S = Store();
    expect(S.formatCurrency(-1e-13, 'EUR')).toBe('€0.00');
    expect(S.formatCurrency(-0.004, 'EUR')).toBe('€0.00');
    expect(S.formatCurrency(-0.01, 'EUR')).toBe('-€0.01');
    expect(S.formatCurrency(-0.4, 'JPY')).toBe('¥0');
    expect(S.formatCurrency(-12.5, 'EUR')).toBe('-€12.50');
  });

  it('the Account balances widget shows an emptied account neutral, without a sign', () => {
    const { neg, pos } = dust();
    expect(Store().getAccountBalance(neg)).toBeLessThan(0);   // the dust is real
    expect(Store().getAccountBalance(pos)).not.toBe(0);
    const el = textOf(render().html);
    [neg, pos].forEach(id => {
      const v = el.querySelector(`[data-account-id="${id}"] .widget-balances-value`);
      expect(v.textContent).toBe('$0.00');
      expect(v.classList.contains('text-income')).toBe(false);
      expect(v.classList.contains('text-expense')).toBe(false);
    });
    const total = el.querySelector('.widget-balances-total-value');
    expect(total.textContent).toBe('$0.00');
    expect(total.className).not.toMatch(/text-(income|expense)/);
    const sub = el.querySelector('.widget-balances-group-sub');
    expect(sub.className).not.toMatch(/text-(income|expense)/);
  });

  it('real balances keep their colour', () => {
    const a = account('Main', 12.34);
    const b = account('Card', -0.01, { type: 'Credit card' });
    const el = textOf(render().html);
    expect(el.querySelector(`[data-account-id="${a}"] .widget-balances-value`).classList.contains('text-income')).toBe(true);
    const card = el.querySelector(`[data-account-id="${b}"] .widget-balances-value`);
    expect(card.textContent).toBe('-$0.01');
    expect(card.classList.contains('text-expense')).toBe(true);
  });

  it('Widgets._signClass is neutral on zero and on dust', () => {
    expect(W()._signClass(0, 'EUR')).toBe('');
    expect(W()._signClass(-1e-13, 'EUR')).toBe('');
    expect(W()._signClass(0.01, 'EUR')).toBe('text-income');
    expect(W()._signClass(-0.01, 'EUR')).toBe('text-expense');
  });
});
