import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.5.0 deep test: what savings goals got wrong with money, and stay right on
// (BUG-222 … BUG-241). Today is 13 December 2026 unless a test moves it.
const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};
const mapStorage = (seed = {}) => {
  const bag = { ...seed };
  return {
    getItem: k => (k in bag ? bag[k] : null),
    setItem: (k, v) => { bag[k] = String(v); },
    removeItem: k => { delete bag[k]; },
    _bag: bag
  };
};
const boot = (seed = { stackd_v1_homeWidgets: '[]' }) => {
  global.window = {
    crypto: { randomUUID: () => 'uuid-' + Math.random().toString(36).slice(2) },
    localStorage: mapStorage(seed),
    requestAnimationFrame: (cb) => cb(),
    StackdHydrateIcons: vi.fn(),
    Router: { getParams: () => ({}), navigate: vi.fn() }
  };
  global.localStorage = global.window.localStorage;
  ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js', 'quick-add.js', 'goals.js'].forEach(executeFile);
  global.window.Store.init();
  return global.window.Store;
};
const stored = (key) => JSON.parse(global.window.localStorage.getItem('stackd_v1_' + key));
const bag = () => global.window.localStorage._bag;
const today = (y, m, d) => vi.setSystemTime(new Date(y, m - 1, d, 12, 0, 0));

let S, bank, savings;
const addAccount = (name, extra = {}) => {
  S.dispatch('ADD_ACCOUNT', { name, openingBalance: 0, openingDate: '2026-07-01', ...extra });
  return S.getState().accounts.find(a => a.name === name).id;
};
const months = (from, n, amount) => Array.from({ length: n }, (_, i) => ({ ym: S._goalYmAdd(from, i), amount }));
const addHoliday = (extra = {}) => {
  S.dispatch('ADD_GOAL', {
    kind: 'date', name: 'Summer holiday', icon: 'plane', target: 3000, fromAccountId: bank, intoAccountId: savings,
    level: 'ok', plan: months('2027-01', 8, 375), ...extra
  });
  return S.getGoal(S.lastGoalId);
};
const goal = (id) => S.getGoal(id);
const transfers = () => S.getState().transactions.filter(t => t.transferRef);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  today(2026, 12, 13);
  S = boot();
  bank = addAccount('Main Bank', { openingBalance: 4000 });
  savings = addAccount('Savings', { openingBalance: 6000, type: 'Savings' });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
const pay = (g, i, parts) => S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: goal(g.id).plan[i].id, parts });
// what is saved plus what the plan still asks for: always the target
const covers = (id) => { const g = goal(id); return Math.round(g.plan.reduce((s, l) => s + Math.max(l.kind === 'month' ? l.amount : 0, S.goalLinePaid(l)), 0) * 100) / 100; };
const rows = (id) => goal(id).plan.map(l => [l.ym, l.amount, l.paid]);
const legs = () => ({ out: transfers().find(t => t.type === 'expense'), in: transfers().find(t => t.type === 'income') });

describe('money never disappears', () => {
  it('BUG-222: an account opened mid-month gets the money (dated its opening day)', () => {
    const cash = addAccount('Jar', { openingBalance: 0, openingDate: '2027-01-10' });
    const g = addHoliday({ intoAccountId: cash });
    today(2027, 1, 12);
    pay(g, 0);
    expect(transfers().every(t => t.date === '2027-01-10')).toBe(true);
    expect(S.getAccountBalance(cash)).toBe(375);
    expect(S.getAccountBalance(bank)).toBe(3625);
  });
  it('BUG-227: an extra keeps the account it came from', () => {
    const cash = addAccount('Cash', { openingBalance: 300 });
    const g = addHoliday();
    S.dispatch('ADD_GOAL_ONE_OFF', { goalId: g.id, amount: 80, note: 'Left' });
    today(2027, 1, 12);
    pay(g, 0, [{ amount: 20, fromAccountId: cash }]);
    const line = () => goal(g.id).plan.find(l => l.kind === 'oneOff');
    expect(line().fromAccountId).toBe(bank);
    S.dispatch('DELETE_ACCOUNT', { id: cash });
    expect([line().fromAccountId, !!line().txRef, S.goalLinePaid(line())]).toEqual([bank, true, 80]);
  });
  it('BUG-228: with no account to take it from, nothing is recorded', () => {
    const cash = addAccount('Cash', { openingBalance: 300 });
    const g = addHoliday({ fromAccountId: cash });
    S.dispatch('DELETE_ACCOUNT', { id: cash });
    S.dispatch('ADD_GOAL_ONE_OFF', { goalId: g.id, amount: 80 });
    expect(goal(g.id).plan.some(l => l.kind === 'oneOff')).toBe(false);
    S.dispatch('ADD_GOAL_ONE_OFF', { goalId: g.id, amount: 80, fromAccountId: bank });
    expect(S.getAccountBalance(bank)).toBe(3920);
  });
  it('an extra put back by Undo keeps its day', () => {
    const g = addHoliday();
    S.dispatch('ADD_GOAL_ONE_OFF', { goalId: g.id, amount: 80, fromAccountId: bank, date: '2026-11-20' });
    expect(legs().out.date).toBe('2026-11-20');
    expect(goal(g.id).plan.find(l => l.kind === 'oneOff').ym).toBe('2026-11');
  });
});

describe('the plan always adds up to the target', () => {
  it('BUG-224: catching up a part-paid month does not inflate the plan', () => {
    const g = addHoliday({ target: 1200, plan: months('2027-01', 6, 200) });
    today(2027, 2, 12);
    pay(g, 0, [{ amount: 50, fromAccountId: bank }]);
    S.dispatch('UPDATE_GOAL', { goalId: g.id, plan: months('2027-02', 5, 230) });
    expect(rows(g.id)[0]).toEqual(['2027-01', 50, true]);
    expect(covers(g.id)).toBe(1200);
  });
  it('BUG-225: re-planning over a part-paid current month keeps its share', () => {
    const g = addHoliday({ target: 1200, plan: months('2027-01', 6, 200) });
    today(2027, 1, 12);
    pay(g, 0, [{ amount: 40, fromAccountId: bank }]);
    S.dispatch('UPDATE_GOAL', { goalId: g.id, plan: [{ ym: '2027-01', amount: 194 }].concat(months('2027-02', 4, 194), { ym: '2027-06', amount: 190 }) });
    expect(rows(g.id)[0]).toEqual(['2027-01', 234, false]);
    expect(covers(g.id)).toBe(1200);
  });
  it('BUG-237: a target raised while paused comes back whole on Resume', () => {
    const g = addHoliday({ target: 1200, plan: months('2027-01', 6, 200) });
    today(2027, 1, 12);
    pay(g, 0);
    S.dispatch('PAUSE_GOAL', { goalId: g.id });
    S.dispatch('UPDATE_GOAL', { goalId: g.id, target: 2200, plan: months('2027-02', 5, 400) });
    expect(goal(g.id).status).toBe('paused');
    S.dispatch('RESUME_GOAL', { goalId: g.id });
    expect(covers(g.id)).toBe(2200);
  });
  it('BUG-223: a paused goal still knows when it would end', () => {
    const g = addHoliday({ target: 1200, plan: months('2027-01', 6, 200) });
    S.dispatch('PAUSE_GOAL', { goalId: g.id });
    expect(S.goalPlannedEnd(goal(g.id))).toBe('2027-06');
    today(2027, 3, 5);
    expect(S.goalPlannedEnd(goal(g.id))).toBe('2027-09');
  });
});

describe('History stays in charge', () => {
  const paid = () => { const g = addHoliday({ target: 600, plan: months('2027-01', 3, 200) }); today(2027, 1, 12); pay(g, 0); return g; };
  it('BUG-232: a transfer marked not paid adds nothing until it is paid again', () => {
    const g = paid();
    S.dispatch('TOGGLE_TRANSACTION_PAID', { id: legs().out.id });
    expect([S.goalProgress(goal(g.id)).saved, goal(g.id).plan[0].paid, S.goalLinePending(goal(g.id).plan[0]).length]).toEqual([0, false, 1]);
    S.dispatch('TOGGLE_TRANSACTION_PAID', { id: legs().out.id });
    expect([S.goalProgress(goal(g.id)).saved, goal(g.id).plan[0].paid]).toEqual([200, true]);
    expect(transfers().length).toBe(2);
  });
  it('BUG-233: a payment raised to the target finishes the goal, lowered reopens it', () => {
    const g = paid();
    const edit = (amount) => S.dispatch('UPDATE_TRANSFER', { transferRef: legs().out.transferRef, amount, expenseAccountId: bank, incomeAccountId: savings, date: '2027-01-01', note: '', tags: [] });
    edit(600);
    expect(goal(g.id).status).toBe('done');
    edit(200);
    expect([goal(g.id).status, goal(g.id).plan.length]).toEqual(['active', 3]);
  });
  it('BUG-234: transfers of a deleted goal can be counted again', () => {
    const g = paid();
    S.dispatch('DELETE_GOAL', { goalId: g.id });
    const n = addHoliday();
    expect(S.goalLinkable(n.id).map(x => x.amount)).toEqual([200]);
  });
  it('BUG-238: a transfer sent to another account leaves the goal', () => {
    const g = paid();
    const cash = addAccount('Cash', { openingBalance: 300 });
    S.dispatch('UPDATE_TRANSFER', { transferRef: legs().out.transferRef, amount: 200, expenseAccountId: bank, incomeAccountId: cash, date: '2027-01-01', note: '', tags: [] });
    expect(S.goalProgress(goal(g.id)).saved).toBe(0);
    expect(transfers().some(t => t.goalId)).toBe(false);
    expect(S.getAccountBalance(cash)).toBe(500);
  });
  it('BUG-240: a goal paused by hand says when its account was deleted, and Edit answers it', () => {
    const g = paid();
    S.dispatch('PAUSE_GOAL', { goalId: g.id });
    S.dispatch('DELETE_ACCOUNT', { id: savings });
    expect(goal(g.id).pausedReason).toBe('account');
    S.dispatch('UPDATE_GOAL', { goalId: g.id, intoAccountId: bank });
    expect(goal(g.id).pausedReason).toBeUndefined();
  });
});

describe('reading the money', () => {
  it('BUG-241: what is left of a deleted account’s transfers is not income', () => {
    const cash = addAccount('Cash', { openingBalance: 300 });
    S.dispatch('ADD_TRANSFER', { amount: 100, expenseAccountId: cash, incomeAccountId: savings, date: '2026-11-20', note: '', tags: [] });
    S.dispatch('DELETE_ACCOUNT', { id: cash });
    expect(global.window.Goals.irregular(S.getState()).total).toBe(0);
  });
  it('BUG-229: a base-currency switch leaves a goal in its own currency', () => {
    const g = addHoliday();
    S.dispatch('SET_CURRENCY', 'JPY');
    expect(S.goalCurrency(goal(g.id))).not.toBe('JPY');
    expect(global.window.Goals.recheck(goal(g.id), S.getState())).toBeNull();
  });
  it('BUG-235: a typed emergency amount keeps its cents', () => {
    expect(global.window.Goals.plan({ kind: 'emergency', target: 1234.56, base: 0, firstYm: '2027-01' }, { room: 1000, fixed: 500 }).target).toBe(1234.56);
  });
  it('BUG-158: a prefilled amount uses the language’s decimal separator', () => {
    expect(S.amountInputText(1500.5)).toBe('1500.5');
    global.window.I18n.lang = 'it';
    expect([S.amountInputText(1500.5), S.amountInputText(333.34), S.amountInputText(''), S.amountInputText(1200)]).toEqual(['1500,5', '333,34', '', '1200']);
  });
});
