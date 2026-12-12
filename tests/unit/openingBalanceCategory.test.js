import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

// 1.4.0 (OB, docs/opening-balance-plan.md): the opening-balance category
// (cat_balance, stored name "Adjustment") belongs to the account: never in the
// Categories list, Goals, New Log's list or the filters; never budgeted; an old
// hand-made entry in it reads "Balance correction".
const executeFile = (relativePath) => {
  const content = fs.readFileSync(path.resolve(__dirname, '../../src', relativePath), 'utf8');
  new Function('window', 'localStorage', 'crypto', content)(global.window, global.window.localStorage, global.window.crypto);
};
const S = () => window.Store;
const V = () => window.Views;
const $ = (id) => document.getElementById(id);
const rv = () => $('router-view');
const render = (view) => { rv().innerHTML = view.render(S().getState()); };

const boot = (budgets) => {
  document.body.innerHTML = '<main id="router-view"></main><nav id="bottom-nav"></nav><div id="modal-container"></div>';
  window.localStorage.clear();
  window.localStorage.setItem('stackd_v1_homeWidgets', '[]');
  if (budgets) window.localStorage.setItem('stackd_v1_budgets', JSON.stringify(budgets));
  global.window.StackdHydrateIcons = vi.fn();
  global.window.Chart = function (canvas, config) { this.config = config; this.destroy = () => {}; };
  ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js', 'components.js', 'views.js', 'router.js'].forEach(executeFile);
  S().init();
  S().state.currency = 'EUR';
  S().dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 500, openingDate: '2026-01-01' });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 12, 12, 0, 0));
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('Opening-balance category (1.4.0 OB)', () => {
  it('is kept in the store (the opening balance uses it) but never offered to pick', () => {
    boot();
    expect(S().getState().categories.some(c => c.id === 'cat_balance')).toBe(true);
    expect(S().getState().transactions.find(t => t.type === 'opening_balance').categoryId).toBe('cat_balance');
    expect(S().pickableCategories().some(c => c.id === 'cat_balance')).toBe(false);
    expect(S().pickableCategories().length).toBe(S().getState().categories.length - 1);
  });

  it('is not in the Categories list and the count leaves it out', () => {
    boot();
    S().dispatch('SET_VIEW', 'categories');
    render(V().CategoriesView);
    expect(rv().textContent).not.toContain('Adjustment');
    expect(rv().textContent).toContain('Other');
  });

  it('is not in Goals, cannot be budgeted, and a limit left from before is dropped at boot', () => {
    boot([{ id: 'b1', categoryId: 'cat_balance', amount: 100, startDate: '2026-01', endDate: null, isCumulative: false },
      { id: 'b2', categoryId: 'cat_dining', amount: 300, startDate: '2026-01', endDate: null, isCumulative: false }]);
    expect(S().getState().budgets.map(b => b.categoryId)).toEqual(['cat_dining']);
    expect(JSON.parse(window.localStorage.getItem('stackd_v1_budgets')).map(b => b.categoryId)).toEqual(['cat_dining']);
    S().dispatch('SAVE_BUDGET', { categoryId: 'cat_balance', amount: 50, startDate: '2026-12', endDate: null, isCumulative: false });
    expect(S().getState().budgets.some(b => b.categoryId === 'cat_balance')).toBe(false);
    S().dispatch('SET_VIEW', 'budget');
    for (const f of ['expense', 'income']) {
      V().BudgetView.currentBudgetFilter = f;
      V().BudgetView.editCategoryId = null;
      render(V().BudgetView);
      expect(rv().querySelector('.budget-cat-row[data-id="cat_balance"]')).toBeNull();
    }
  });

  it('an old hand-made entry in it reads "Balance correction", the opening balance "Opening balance"', () => {
    boot();
    const acc = S().getState().accounts[0].id;
    S().dispatch('ADD_TRANSACTION', { type: 'expense', amount: 12, accountId: acc, categoryId: 'cat_balance', date: '2026-12-01' });
    const rows = S().getState().transactions;
    const cat = (t) => S().getState().categories.find(c => c.id === t.categoryId);
    const html = rows.map(t => window.Components.TransactionItem.render(t, cat(t), S().getState().accounts.find(a => a.id === t.accountId))).join('');
    expect(html).toContain('Balance correction');
    expect(html).toContain('Opening balance');
    expect(html).not.toContain('Adjustment');
    expect(S().categoryLabel(S().getState().categories.find(c => c.id === 'cat_balance'))).toBe('Balance correction');
  });
});
