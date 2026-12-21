import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.5.0 (GL-2, docs/goals-plan.md Phase 2): savings goals keep their own plan
// of monthly lines; a real transfer exists only for a line marked paid. Goals
// never use the recurring engine. History is followed: a goal transfer that
// leaves History (any path) puts its month back to unpaid (Q4). Pause / Resume
// move the end later by the paused months at the same amounts (Q2). A goal may
// save into its own "From" account: then a paid line is only a set-aside (Q3, Q14).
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
  ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js'].forEach(executeFile);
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

// 1.5.0 (GL-9): a month's transfer sits on its payment (parts); a one-off keeps its own
const ref = l => l.txRef || ((l.parts || [])[0] || {}).txRef;

describe('ADD_GOAL', () => {
  it('writes the goal and its unpaid months; nothing goes into History', () => {
    const before = S.getState().transactions.length;
    const g = addHoliday();
    expect(g.plan.map(l => [l.ym, l.amount, l.paid, l.kind])).toEqual(months('2027-01', 8, 375).map(m => [m.ym, 375, false, 'month']));
    expect(S.getState().transactions.length).toBe(before);
    expect(stored('goals')).toHaveLength(1);
    expect(S.goalProgress(g)).toMatchObject({ saved: 0, expected: 0, diff: 0, streak: 0, pct: 0 });
    expect(S.goalProgress(g).next.ym).toBe('2027-01');
  });

  it('a start amount is a paid line already; the goal account must exist, From is only the account last used', () => {
    const g = addHoliday({ startWith: 1000 });
    expect(g.plan[0]).toMatchObject({ kind: 'start', amount: 1000, paid: true });
    expect(S.goalProgress(g).saved).toBe(1000);
    S.dispatch('ADD_GOAL', { kind: 'date', name: 'Ghost', target: 100, fromAccountId: bank, intoAccountId: 'nope', plan: months('2027-01', 1, 100) });
    expect(S.getGoals()).toHaveLength(1);
    S.dispatch('ADD_GOAL', { kind: 'date', name: 'Bike', target: 100, fromAccountId: 'nope', intoAccountId: savings, plan: months('2027-01', 1, 100) });
    expect(S.getGoal(S.lastGoalId)).toMatchObject({ name: 'Bike', fromAccountId: null, intoAccountId: savings });
  });

  it('cleans what it stores: plain-text name, an icon from the goal list, no duplicate months', () => {
    S.dispatch('ADD_GOAL', {
      kind: 'date', name: '  <b>New\nbike</b>  ', icon: '<img>', target: 600, fromAccountId: bank, intoAccountId: savings,
      plan: [{ ym: '2027-01', amount: 100 }, { ym: '2027-01', amount: 100 }, { ym: 'bad', amount: 5 }, { ym: '2027-02', amount: -3 }]
    });
    const g = S.getGoal(S.lastGoalId);
    expect(g.name).toBe('<b>New bike</b>'); // escaped where it is shown, like every stored text
    expect(g.icon).toBe('goal');
    expect(g.plan.map(l => l.ym)).toEqual(['2027-01']);
  });
});

describe('MARK_GOAL_PAID / UNMARK_GOAL_PAID', () => {
  it('into another account: one ordinary transfer, linked, dated the 1st of its month or today', () => {
    const g = addHoliday({ plan: [{ ym: '2026-12', amount: 375 }, { ym: '2027-01', amount: 375 }] });
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[1].id }); // early: dated today
    const legs = transfers();
    expect(legs).toHaveLength(4);
    legs.forEach(t => { expect(t.goalId).toBe(g.id); expect(t.recurrence).toBeFalsy(); expect(t.comment).toBe('Summer holiday'); });
    expect(legs.filter(t => t.type === 'expense').map(t => [t.accountId, t.date]).sort())
      .toEqual([[bank, '2026-12-01'], [bank, '2026-12-13']]);
    const after = goal(g.id);
    expect(after.plan.every(l => l.paid && ref(l))).toBe(true);
    expect(S.goalProgress(after)).toMatchObject({ saved: 750, expected: 375, diff: 375, streak: 1 });
    expect(S.getAccountBalance(savings)).toBe(6750);
  });

  it('into its own "From" account: only a set-aside, nothing in History (Q14)', () => {
    const g = addHoliday({ intoAccountId: bank });
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    expect(transfers()).toHaveLength(0);
    const line = goal(g.id).plan[0];
    expect(line.paid).toBe(true);
    expect(ref(line)).toBeUndefined();
    expect(S.goalProgress(goal(g.id)).saved).toBe(375);
    S.dispatch('UNMARK_GOAL_PAID', { goalId: g.id, lineId: line.id });
    expect(goal(g.id).plan[0].paid).toBe(false);
  });

  it('Mark as not paid deletes that one transfer and the month is unpaid again', () => {
    const g = addHoliday();
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    expect(transfers()).toHaveLength(2);
    S.dispatch('UNMARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    expect(transfers()).toHaveLength(0);
    expect(goal(g.id).plan[0]).toMatchObject({ paid: false });
    expect(ref(goal(g.id).plan[0])).toBeUndefined();
    expect(goal(g.id).plan).toHaveLength(8);
  });

  it('reaching the target makes the goal done (unpaid months kept aside); unpaying reopens it', () => {
    const g = addHoliday({ target: 750, plan: months('2027-01', 4, 375) });
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[1].id });
    let after = goal(g.id);
    expect(after.status).toBe('done');
    expect(after.plan).toHaveLength(2);
    expect(after.trimmed.map(l => l.ym)).toEqual(['2027-03', '2027-04']);
    S.dispatch('UNMARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[1].id });
    after = goal(g.id);
    expect(after.status).toBe('active');
    expect(after.plan.map(l => [l.ym, l.paid])).toEqual([['2027-01', true], ['2027-02', false], ['2027-03', false], ['2027-04', false]]);
    expect(after.trimmed).toBeUndefined();
  });
});

describe('History is followed (Q4)', () => {
  const paidHoliday = () => {
    const g = addHoliday();
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[1].id });
    return goal(g.id);
  };

  it('a goal transfer deleted in History puts its month back to unpaid', () => {
    const g = paidHoliday();
    const leg = transfers().find(t => t.transferRef === ref(g.plan[0]) && t.type === 'income');
    S.dispatch('DELETE_TRANSACTION', { id: leg.id });
    const after = goal(g.id);
    expect(after.plan[0].paid).toBe(false);
    expect(after.plan[1].paid).toBe(true);
    expect(stored('goals')[0].plan[0].paid).toBe(false);
  });

  it('so does a bulk delete', () => {
    const g = paidHoliday();
    S.dispatch('DELETE_BULK_TRANSACTIONS', { ids: transfers().map(t => t.id) });
    expect(goal(g.id).plan.filter(l => l.paid)).toHaveLength(0);
  });

  it('an amount changed in History is what the goal counts', () => {
    const g = paidHoliday();
    transfers().filter(t => t.transferRef === ref(g.plan[0])).forEach(t => { t.amount = 400; });
    S._goalLegIdx = null;
    expect(S.goalProgress(goal(g.id)).saved).toBe(775);
  });

  it('a one-off whose transfer is deleted leaves the plan', () => {
    const g = addHoliday();
    S.dispatch('ADD_GOAL_ONE_OFF', { goalId: g.id, amount: 84, note: 'Budget leftover, November' });
    const one = goal(g.id).plan.find(l => l.kind === 'oneOff');
    expect(one).toMatchObject({ amount: 84, paid: true, note: 'Budget leftover, November' });
    const leg = transfers().find(t => t.transferRef === one.txRef);
    expect(leg.date).toBe('2026-12-13');
    S.dispatch('DELETE_TRANSACTION', { id: leg.id });
    expect(goal(g.id).plan.some(l => l.kind === 'oneOff')).toBe(false);
  });

  it('at boot, a paid line whose transfer is gone is unpaid again', () => {
    const g = paidHoliday();
    const saved = JSON.parse(JSON.stringify(bag()));
    const txs = JSON.parse(saved.stackd_v1_transactions).filter(t => t.transferRef !== ref(g.plan[0]));
    saved.stackd_v1_transactions = JSON.stringify(txs);
    S = boot(saved);
    expect(S.getGoal(g.id).plan.map(l => l.paid).slice(0, 2)).toEqual([false, true]);
  });
});

describe('Pause, Resume, Edit, Cancel', () => {
  it('Pause removes the unpaid months from this one on; Resume puts them back from next month, end moved later (Q2)', () => {
    const g = addHoliday({ plan: months('2026-11', 8, 375) }); // Nov 2026 … Jun 2027
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id }); // November paid
    S.dispatch('PAUSE_GOAL', { goalId: g.id });
    let after = goal(g.id);
    expect(after.status).toBe('paused');
    expect(after.pausedFrom).toBe('2026-12');
    expect(after.plan.map(l => l.ym)).toEqual(['2026-11']);
    expect(after.pausedLines).toHaveLength(7);

    today(2027, 2, 10); // two months later
    S.dispatch('RESUME_GOAL', { goalId: g.id });
    after = goal(g.id);
    expect(after.status).toBe('active');
    expect(after.pausedLines).toBeUndefined();
    const ym = after.plan.filter(l => !l.paid).map(l => l.ym);
    expect(ym).toEqual(months('2027-03', 7, 0).map(m => m.ym)); // Mar … Sep 2027: same 7 payments, end 3 months later
    expect(after.plan.filter(l => !l.paid).every(l => l.amount === 375)).toBe(true);
  });

  it('Edit replaces the unpaid months only; paid ones stay', () => {
    const g = addHoliday();
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    S.dispatch('UPDATE_GOAL', { goalId: g.id, target: 3500, plan: months('2027-02', 6, 520) });
    const after = goal(g.id);
    expect(after.target).toBe(3500);
    expect(after.plan.map(l => [l.ym, l.amount, l.paid])).toEqual(
      [['2027-01', 375, true]].concat(months('2027-02', 6, 520).map(m => [m.ym, 520, false])));
  });

  it('a catch-up never moves a paid month: a new line on a paid month is ignored', () => {
    const g = addHoliday();
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    S.dispatch('UPDATE_GOAL', { goalId: g.id, plan: months('2027-01', 3, 900) });
    expect(goal(g.id).plan.map(l => [l.ym, l.amount, l.paid])).toEqual([['2027-01', 375, true], ['2027-02', 900, false], ['2027-03', 900, false]]);
  });

  it('Cancel drops the unpaid months and keeps what was saved', () => {
    const g = addHoliday();
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    S.dispatch('CANCEL_GOAL', { goalId: g.id });
    const after = goal(g.id);
    expect(after.status).toBe('cancelled');
    expect(after.plan).toHaveLength(1);
    expect(transfers()).toHaveLength(2); // the money moved: History keeps it
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[1].id });
    expect(transfers()).toHaveLength(2);
  });

  it('Delete removes the goal; its transfers stay in History', () => {
    const g = addHoliday();
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    S.dispatch('DELETE_GOAL', { goalId: g.id });
    expect(S.getGoals()).toHaveLength(0);
    expect(transfers()).toHaveLength(2);
  });

  it('the comfort level is stored for the monthly re-check', () => {
    const g = addHoliday();
    S.dispatch('SET_GOAL_LEVEL', { goalId: g.id, level: 'tight' });
    expect(goal(g.id).level).toBe('tight');
    S.dispatch('SET_GOAL_LEVEL', { goalId: g.id, level: 'bogus' });
    expect(goal(g.id).level).toBe('tight');
  });
});

describe('Accounts and the recurring engine', () => {
  it('deleting the goal account pauses the goal and says why; the saved money stays counted', () => {
    const g = addHoliday();
    S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: g.plan[0].id });
    S.dispatch('DELETE_ACCOUNT', { id: savings });
    const after = goal(g.id);
    expect(after).toMatchObject({ status: 'paused', pausedReason: 'account', intoAccountId: null, fromAccountId: bank });
    expect(after.plan[0]).toMatchObject({ paid: true, amount: 375 });
    expect(ref(after.plan[0])).toBeUndefined();
    expect(S.goalProgress(after).saved).toBe(375);
    S.dispatch('RESUME_GOAL', { goalId: g.id }); // no account to save into: stays paused
    expect(goal(g.id).status).toBe('paused');
  });

  it('goal transfers are never recurring and no recurring series is created', () => {
    const g = addHoliday();
    g.plan.forEach(l => S.dispatch('MARK_GOAL_PAID', { goalId: g.id, lineId: l.id }));
    expect(S.getState().transactions.some(t => t.recurrence)).toBe(false);
    expect(transfers()).toHaveLength(16);
  });
});

describe('Storage, reset and settings', () => {
  it('a new boot reads the goals back; a rolled-back change reloads both slices', () => {
    const g = addHoliday();
    S.dispatch('SET_GOAL_PREFS', { income: 3850, incomeAt: '2026-12-13' });
    S = boot(JSON.parse(JSON.stringify(bag())));
    expect(S.getGoal(g.id).name).toBe('Summer holiday');
    expect(S.getGoalPrefs().income).toBe(3850);
    S.state.goals = [];
    S.state.goalPrefs = null;
    expect(S._reloadSlice('goals')).toBe(true);
    expect(S._reloadSlice('goalPrefs')).toBe(true);
    expect(S.getGoals()).toHaveLength(1);
    expect(S.getGoalPrefs().income).toBe(3850);
  });

  it('stored goals are cleaned on read: a bad id is dropped, a bad icon replaced, an old emoji mapped', () => {
    const seed = JSON.parse(JSON.stringify(bag()));
    seed.stackd_v1_goals = JSON.stringify([
      { id: 'ok-1', name: 'Bike', icon: '"><script>', target: 600, status: 'active', plan: [{ id: 'l1', ym: '2027-01', amount: 100, txRef: 'x"y' }] },
      { id: '<bad>', name: 'X', target: 10, plan: [] },
      { id: 'ok-2', name: 'Car', emoji: '🚗', target: 900, status: 'active', plan: [] }
    ]);
    S = boot(seed);
    expect(S.getGoals().map(g => g.id)).toEqual(['ok-1', 'ok-2']);
    expect(S.getGoal('ok-1').icon).toBe('goal');
    // 1.5.0 (GL-8): an emoji from TestFlight 10500 becomes its icon; every goal gets its own colour
    expect(S.getGoal('ok-2').icon).toBe('car');
    expect(S.getGoal('ok-2').emoji).toBeUndefined();
    const colors = S.getGoals().map(g => g.color);
    expect(colors.every(c => S.GOAL_COLORS.includes(c))).toBe(true);
    expect(new Set(colors).size).toBe(2);
    expect(ref(S.getGoal('ok-1').plan[0])).toBeUndefined();
  });

  it('RESET_APP wipes goals and their settings; CLEAR_LEDGER empties goals', () => {
    addHoliday();
    S.dispatch('SET_GOAL_PREFS', { monthSheetYm: '2026-12' });
    S.dispatch('RESET_APP', {});
    expect(S.getGoals()).toEqual([]);
    expect(stored('goals')).toEqual([]);
    expect(global.window.localStorage.getItem('stackd_v1_goalPrefs')).toBeNull();
    S = boot();
    bank = addAccount('Main Bank'); savings = addAccount('Savings');
    addHoliday();
    S.dispatch('CLEAR_LEDGER', {});
    expect(S.getGoals()).toEqual([]);
  });

  it('settings keep the dismissed suggestions of the last three months only', () => {
    ['2026-09', '2026-10', '2026-11', '2026-12'].forEach(ym => S.dispatch('SET_GOAL_PREFS', { dismiss: { ym, what: 'leftover' } }));
    S.dispatch('SET_GOAL_PREFS', { dismiss: { ym: '2026-12', what: 'irregular' } });
    expect(S.getGoalPrefs().dismissed).toEqual({ '2026-10': ['leftover'], '2026-11': ['leftover'], '2026-12': ['leftover', 'irregular'] });
  });
});
