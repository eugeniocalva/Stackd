// 1.5.0 (GL-6, docs/goals-plan.md Phase 6): the Smart Insights goals family.
// Each item only points (the goal or the Goals page) and acts on nothing.
// The clock is pinned to 18 December 2026.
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
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), clear: () => map.clear() };
};

let uuid = 0;
const boot = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
  uuid = 0;
  document.body.innerHTML = '<div id="router-view"></div>';
  global.window = {
    crypto: { randomUUID: () => `uuid-${++uuid}` },
    localStorage: makeLocalStorage(),
    addEventListener: () => {},
    matchMedia: () => ({ matches: false, addEventListener: () => {}, addListener: () => {} }),
    Router: { navigate: vi.fn(), getParams: () => ({}) }
  };
  global.localStorage = global.window.localStorage;
  global.window.localStorage.setItem('stackd_v1_homeWidgets', '[]');
  ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js', 'quick-add.js', 'goals.js', 'components.js', 'widgets.js', 'insights.js'].forEach(executeFile);
  global.window.Store.init();
  const S = global.window.Store;
  S.dispatch('ADD_ACCOUNT', { name: 'Main Bank', openingBalance: 3000, openingDate: '2026-06-01' });
  S.dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 6000, openingDate: '2026-06-01', type: 'Savings' });
  // a few counted rows so the page is past its starter tier
  const main = S.getState().accounts.find(a => a.name === 'Main Bank').id;
  ['2026-09', '2026-10', '2026-11'].forEach(m => {
    S.dispatch('ADD_TRANSACTION', { type: 'income', amount: 3000, accountId: main, categoryId: 'cat_salary', date: `${m}-01`, isPaid: true, comment: '' });
    S.dispatch('ADD_TRANSACTION', { type: 'expense', amount: 420, accountId: main, categoryId: 'cat_groceries', date: `${m}-12`, isPaid: true, comment: '' });
  });
};
const acc = (name) => global.window.Store.getState().accounts.find(a => a.name === name).id;
const goal = (o) => {
  const S = global.window.Store;
  const plan = Array.from({ length: o.n }, (_, i) => ({ ym: S._goalYmAdd(o.from, i), amount: o.monthly }));
  S.dispatch('ADD_GOAL', { kind: 'date', name: o.name, icon: 'goal', target: o.monthly * o.n, fromAccountId: acc('Main Bank'), intoAccountId: acc('Savings'), level: 'ok', plan });
  const g = S.getGoal(S.lastGoalId);
  (o.paid || []).forEach(i => S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[i].id }));
  return g.id;
};
const items = () => global.window.Insights.compute(global.window.Store.getState()).filter(i => i.family === 'goals');
const byId = (id) => items().find(i => i.id === id);

beforeEach(() => boot());
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('Smart Insights: goals', () => {
  it('no goals, no goal items', () => {
    expect(items()).toEqual([]);
  });

  it('behind: the goal furthest behind, opening its page', () => {
    const id = goal({ name: 'New laptop', from: '2026-10', n: 5, monthly: 200, paid: [1, 2] });
    const c = byId('goalBehind');
    expect(c).toMatchObject({ figure: '$200', tone: 'bad', group: 'goals', href: '#goal?id=' + encodeURIComponent(id) });
    expect(c.head).toBe('New laptop is $200 behind');
    expect(c.actions).toBeUndefined(); // it points, it never acts
    expect(byId('goalOnTrack')).toBeUndefined();
  });

  it('on track, then ahead', () => {
    goal({ name: 'Car fund', from: '2026-11', n: 6, monthly: 300, paid: [0, 1] });
    expect(byId('goalOnTrack')).toMatchObject({ head: 'Your goal is on track', figure: '1', tone: 'good' });
    const S = global.window.Store;
    const g = S.getGoals()[0];
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[2].id }); // January, paid early
    expect(byId('goalOnTrack')).toMatchObject({ head: 'Car fund is $300 ahead', figure: '$300' });
  });

  it('a goal that has not started yet says nothing', () => {
    goal({ name: 'Holiday', from: '2027-01', n: 6, monthly: 300 });
    expect(byId('goalOnTrack')).toBeUndefined();
    expect(byId('goalBehind')).toBeUndefined();
  });

  it('last month\'s budget leftover points to Goals until it is answered', () => {
    goal({ name: 'Holiday', from: '2027-01', n: 6, monthly: 300 });
    const S = global.window.Store;
    S.dispatch('SAVE_BUDGET', { categoryId: 'cat_groceries', amount: 504 });
    expect(byId('goalLeftover')).toMatchObject({ figure: '$84', href: '#goals' });
    expect(byId('goalLeftover').head).toBe('$84 left under your budgets in November');
    S.dispatch('SET_GOAL_PREFS', { dismiss: { ym: '2026-11', what: 'leftover' } });
    expect(byId('goalLeftover')).toBeUndefined();
  });

  it('last month\'s irregular income points to Goals', () => {
    goal({ name: 'Holiday', from: '2027-01', n: 6, monthly: 300 });
    const S = global.window.Store;
    S.dispatch('ADD_TRANSACTION', { type: 'income', amount: 750, accountId: acc('Main Bank'), categoryId: 'cat_other_income', date: '2026-11-25', isPaid: true, comment: 'Invoice' });
    expect(byId('goalIrregular')).toMatchObject({ figure: '$750', href: '#goals' });
    expect(byId('goalIrregular').head).toBe('$750 of irregular income in November');
  });

  it('the goals section sits right after Needs attention', () => {
    expect(global.window.Insights.SECTIONS.slice(0, 2)).toEqual(['attention', 'goals']);
  });
});
