import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.5.0 deep test: bugs carried over from the 1.3 report and fixed in this
// round (the store / engine side; screens are in tests/e2e/carried150.spec.js).
const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};
const boot = () => {
  const bag = { stackd_v1_homeWidgets: '[]' };
  global.window = {
    crypto: { randomUUID: () => 'uuid-' + Math.random().toString(36).slice(2) },
    localStorage: { getItem: k => (k in bag ? bag[k] : null), setItem: (k, v) => { bag[k] = String(v); }, removeItem: k => { delete bag[k]; } },
    requestAnimationFrame: (cb) => cb(),
    StackdHydrateIcons: vi.fn(),
    Router: { getParams: () => ({}), navigate: vi.fn() }
  };
  global.localStorage = global.window.localStorage;
  ['db.js', 'i18n.js', 'i18n/en.js', 'i18n/it.js', 'loan-engine.js', 'store.js', 'components.js', 'widgets.js', 'insights.js', 'export.js', 'import.js'].forEach(executeFile);
  global.window.Store.init();
  return global.window.Store;
};
const at = (y, m, d) => vi.setSystemTime(new Date(y, m - 1, d, 12, 0, 0));

let S, bank;
const add = (o) => S.dispatch('ADD_TRANSACTION', { type: 'expense', amount: 10, accountId: bank, categoryId: 'cat_groceries', date: '2026-12-10', ...o });
const importText = (text) => {
  let result = null, error = null;
  global.window.StackdImport.importText(text, { mode: 'restore' }, r => { result = r; }, e => { error = e; });
  return { result, error };
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(2026, 12, 13);
  S = boot();
  S.dispatch('ADD_ACCOUNT', { name: 'Bank', openingBalance: 1000, openingDate: '2026-01-01' });
  bank = S.getState().accounts[0].id;
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('store', () => {
  it('BUG-83: the page says which language it is in', () => {
    global.window.I18n.setLang('it');
    expect(document.documentElement.lang).toBe('it');
    global.window.I18n.setLang('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('BUG-116: a deleted category leaves no limit, rule or Home filter behind', () => {
    S.dispatch('ADD_CATEGORY', { name: 'Hobby', icon: 'pin', typeHint: 'expense' });
    const id = S.getState().categories.find(c => c.name === 'Hobby').id;
    S.dispatch('SAVE_BUDGET', { categoryId: id, amount: 50, startDate: '', endDate: null, isCumulative: false });
    S.dispatch('ADD_HOME_WIDGET', { type: 'budgets', size: 'small', config: { mode: 'selected', categoryIds: [id, 'cat_groceries'] } });
    S.state.importRules = [{ id: 'r1', categoryId: id, pattern: 'club' }, { id: 'r2', categoryId: 'cat_groceries', pattern: 'market' }];
    S.dispatch('UPDATE_FILTERS', { page: 'history', filters: { categories: [id] } });
    S.dispatch('DELETE_CATEGORY', { id });
    const st = S.getState();
    expect(st.budgets.some(b => b.categoryId === id)).toBe(false);
    expect(st.importRules.map(r => r.id)).toEqual(['r2']);
    expect(st.homeWidgets[0].config.categoryIds).toEqual(['cat_groceries']);
    expect(st.historyFilters.categories).toEqual([]);
  });

  it('BUG-144: the net-flow bars follow the type, tag and Uncategorized filters', () => {
    add({ amount: 40, tags: ['trip'] });
    add({ amount: 5 });
    add({ amount: 7, categoryId: null });
    add({ type: 'income', amount: 300, categoryId: 'cat_salary' });
    const base = { period: { type: 'month', value: '2026-12-01' }, types: [], accounts: [], categories: [], tags: [] };
    const last = (f) => { const b = S.computeNetFlowData({ ...base, ...f }).find(x => x.start === '2026-12-01'); return [b.income, b.expense]; };
    expect(last({})).toEqual([300, 52]);
    expect(last({ types: ['expense'] })).toEqual([0, 52]);
    expect(last({ tags: ['trip'] })).toEqual([0, 40]);
    expect(last({ tags: ['__untagged__'] })).toEqual([300, 12]);
    expect(last({ categories: ['uncategorized'] })).toEqual([0, 7]);
  });

  it('BUG-202: Budget left open over the month end moves to the new month; a paged one stays', () => {
    const roll = (shown) => {
      at(2026, 12, 31);
      S.state.activeView = 'budget';
      S.dispatch('SET_MONTH_FILTER', shown);
      S.emit({ sync: true });
      at(2027, 1, 1);
      S.dispatch('ROLL_PERIODS');
      return S.getState().activeMonthFilter;
    };
    expect(roll('2026-12')).toBe('2027-01');
    expect(roll('2026-10')).toBe('2026-10');
  });

  it('BUG-246: a repeating transfer that pays a goal once does not tag its copies', () => {
    S.dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 0, openingDate: '2026-01-01' });
    const into = S.getState().accounts.find(a => a.name === 'Savings').id;
    S.dispatch('ADD_TRANSFER', { expenseAccountId: bank, incomeAccountId: into, amount: 100, date: '2026-12-10', goalId: 'g1', recurrence: { interval: 1, frequency: 'months', startDate: '2026-12-10', endDate: '2027-03-10', nextDate: '2027-01-10' } });
    S.getState().transactions.filter(t => t.transferRef).forEach(t => { t.goalId = 'g1'; });
    const later = S.getState().transactions.filter(t => t.transferRef && t.date > '2026-12-10');
    expect(later.length).toBeGreaterThan(0);
    // a rebuild copies from the tagged member
    const first = S.getState().transactions.find(t => t.transferRef && t.date === '2026-12-10' && t.type === 'expense');
    S.dispatch('UPDATE_TRANSFER', { id: first.id, transferRef: first.transferRef, expenseAccountId: bank, incomeAccountId: into, amount: 100, date: '2026-12-11', recurrence: first.recurrence, updateFuture: true });
    expect(S.getState().transactions.filter(t => t.date > '2026-12-31' && t.goalId)).toEqual([]);
  });

  it('BUG-168: a transfer still to come counts as one transaction', () => {
    S.dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 0, openingDate: '2026-01-01' });
    const into = S.getState().accounts.find(a => a.name === 'Savings').id;
    add({ amount: 20, date: '2026-12-20' });
    S.dispatch('ADD_TRANSFER', { expenseAccountId: bank, incomeAccountId: into, amount: 100, date: '2026-12-25' });
    expect(S.computeUpcomingImpact('2026-12-31')).toEqual({ count: 2, net: -20 });
    expect(S.computeUpcomingImpact('2026-12-31', [into])).toEqual({ count: 1, net: 100 });
  });
});

describe('Home and Smart Insights', () => {
  it('BUG-146: Upcoming lists every instalment of an untracked loan in its window', () => {
    S.dispatch('ADD_LOAN', { name: 'Car', kind: 'active', config: { type: 'personal', principal: 6000, downPayment: 0, duration: 24, durationUnit: 'months', annualRate: 5, firstPaymentDate: '2026-12-20', amortization: 'french', rateChanges: [], earlyRepayments: [], additionalExpenses: [] } });
    const loan = S.getState().loans[0];
    const dates = S.getLoanProgress(loan).simulation.schedule.map(r => r.date).filter(d => d > '2026-12-13' && d <= '2027-02-11');
    expect(dates.length).toBeGreaterThan(1);
    const m = global.window.Widgets.registry.upcoming._matches({ config: { horizonDays: '60', accountIds: [] } }, S.getState());
    expect(m.loanRows.map(r => r.date)).toEqual(dates);
  });

  it('BUG-205: money still to come is not called spent', () => {
    S.dispatch('SAVE_BUDGET', { categoryId: 'cat_groceries', amount: 60, startDate: '', endDate: null, isCumulative: false });
    add({ amount: 35 });
    add({ amount: 40, date: '2026-12-28' });
    const I = global.window.Insights;
    const rule = I.rules.find(r => r.id === 'budgetOver');
    const item = rule.compute(I._facts(S.getState()), S.getState());
    expect(item.head).toBe('Groceries will go over its budget');
    expect(item.body).toContain('$35 spent and $40 still to come');
  });
});

describe('files', () => {
  it('BUG-215: a damaged or foreign JSON file says so', () => {
    expect(importText('{"format":"other","rows":[').error.message).toBe(global.window.I18n.t('backup.badBundle'));
    // an MT940 statement also opens with a brace: it is not JSON
    const mt = importText('{1:F01TESTXXXX}{4:\n:20:X\n:25:DE00\n:28C:1\n:60F:C260101EUR1000,00\n:61:2601030103D45,90NMSC\n:86:Shop\n:62F:C260131EUR954,10\n-}');
    expect(mt.error && mt.error.message).not.toBe(global.window.I18n.t('backup.badBundle'));
  });

  it('BUG-218: accented and German debit / credit columns make the split mode', () => {
    const I = global.window.StackdImport;
    [['Date', 'Libellé', 'Débit', 'Crédit'], ['Datum', 'Text', 'Belastung', 'Gutschrift']].forEach(h => {
      const a = I.analyzeBankCSV(`${h.join(';')}\n01/12/2026;Shop;12,50;\n02/12/2026;Pay;;900,00\n03/12/2026;Shop;8,00;\n`);
      const g = a.guess || a.mapping || a;
      expect(JSON.stringify(g)).toContain('"amountMode":"split"');
    });
  });

  it('BUG-172: a renamed default category comes back as that default', () => {
    S.dispatch('UPDATE_CATEGORY', { id: 'cat_groceries', name: 'Food shop', icon: 'shopping-cart', typeHint: 'expense' });
    const csv = (() => { let out; const E = global.window.StackdExport; E._sink = (n, t) => { out = t; }; E.exportCategories(S.getState()); E._sink = null; return out; })();
    S = boot();
    const n = S.getState().categories.length;
    importText(csv);
    const cats = S.getState().categories;
    expect(cats.length).toBe(n);
    expect(cats.find(c => c.id === 'cat_groceries').name).toBe('Food shop');
  });

  it('BUG-175: an account type in any case or language maps to ours, other text is kept', () => {
    global.window.I18n.setLang('it');
    const I = global.window.StackdImport;
    expect(I._accountType('savings')).toBe('Savings');
    expect(I._accountType(S.accountTypeLabel('Cash'))).toBe('Cash');
    expect(I._accountType('Brokerage')).toBe('Brokerage');
  });
});

describe('sheets and fields', () => {
  it('BUG-194: the currency search takes local letters', () => {
    const f = global.window.Components.CurrencyList._fold;
    expect(f('Złoty')).toBe('zloty');
    expect(f('đồng')).toBe('dong');
  });

  it('BUG-126: the icon search knows group names in the app language and says when nothing fits', () => {
    const P = global.window.Components.IconPicker;
    global.window.I18n.setLang('it');
    expect(P._renderGroups(P.CATEGORY_GROUPS, '')).toContain('Cibo e bevande');
    expect(P._renderGroups(P.CATEGORY_GROUPS, 'salute')).toContain('data-icon="pill"');
    expect(P._renderGroups(P.CATEGORY_GROUPS, 'zzzz')).toContain('Nessuna icona trovata');
  });
});

describe('BUG-248: the backup texts name goals', () => {
  // The backup holds goals and "Replace" removes them; every language must say so.
  it.each([['en', 'goals'], ['fr', 'objectifs'], ['it', 'obiettivi'], ['es', 'objetivos'], ['pt', 'objetivos']])('%s', (lang, word) => {
    const text = readFileSync(resolve(__dirname, '../../src/i18n', `${lang}.js`), 'utf8');
    ['backup.autoDesc', 'backup.replace.body'].forEach((key) => {
      const line = text.split('\n').find(l => l.includes(`'${key}'`) || l.includes(`"${key}"`));
      expect(line).toContain(word);
    });
  });
});
