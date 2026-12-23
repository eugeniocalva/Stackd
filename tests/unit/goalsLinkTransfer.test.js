import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.5.0 (GL-10, owner 2026-12-23): a transfer already in History that is
// counted for a month IS the payment. It never adds a second transfer, it
// never pays more than the month needs — a larger one is split — and taking
// the payment back makes it one transfer again. Balances never move.
const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};
let boots = 0;
const boot = () => {
  const bag = new Map();
  const run = ++boots;
  let uid = 0;
  global.window = {
    crypto: { randomUUID: () => `r${run}-${++uid}` },
    localStorage: { get length() { return bag.size; }, key: i => [...bag.keys()][i] ?? null, getItem: k => (bag.has(k) ? bag.get(k) : null), setItem: (k, v) => { bag.set(k, String(v)); }, removeItem: k => { bag.delete(k); } },
    StackdHydrateIcons: vi.fn(), Router: { getParams: () => ({}), navigate: vi.fn() }
  };
  global.localStorage = global.window.localStorage;
  ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js', 'export.js', 'import.js', 'backup.js'].forEach(executeFile);
  global.window.Components = { NoticeSheet: { show: vi.fn() } };
  S = global.window.Store;
  S.init();
  S.dispatch('SET_CURRENCY', 'EUR');
};
let S, ab, tr, gid;
const goal = () => S.getGoal(gid);
const jan = () => goal().plan[0];
const txs = () => S.getState().transactions.filter(t => t.type !== 'opening_balance');
const pairs = () => txs().filter(t => t.type === 'expense').map(t => [t.amount, t.goalId || null, t.date]).sort((a, b) => b[0] - a[0]);
const balances = () => [ab, tr].map(id => Math.round(S.getAccountBalance(id) * 100) / 100);
const move = (amount, extra = {}) => {
  S.dispatch('ADD_TRANSFER', { amount, expenseAccountId: ab, incomeAccountId: tr, date: '2026-12-23', time: '08:30:00', note: 'By hand', tags: ['trip'], ...extra });
  return S._lastTransferRef;
};
const pay = (link, parts) => { S.dispatch('MARK_GOAL_PAID', { goalId: gid, lineId: jan().id, link, parts }); return S.lastGoalPartIds.slice(); };
const unpay = (partIds) => S.dispatch('UNMARK_GOAL_PAID', { goalId: gid, lineId: goal().plan[0].id, partIds });
const stored = () => JSON.parse(global.window.localStorage.getItem('stackd_v1_transactions')).filter(t => t.type === 'expense').map(t => t.amount).sort((a, b) => b - a);
const addGoal = (name = 'Holiday') => {
  S.dispatch('ADD_GOAL', { name, target: 8000, fromAccountId: ab, intoAccountId: tr, plan: Array.from({ length: 10 }, (_, i) => ({ ym: S._goalYmAdd('2027-01', i), amount: 800 })) });
  return S.lastGoalId;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 23, 9, 14, 0));
  boot();
  ['Main', 'Savings'].forEach(name => S.dispatch('ADD_ACCOUNT', { name, openingBalance: 9000, openingDate: '2026-01-01' }));
  [ab, tr] = ['Main', 'Savings'].map(n => S.getState().accounts.find(a => a.name === n).id);
  gid = addGoal();
});
afterEach(() => { vi.useRealTimers(); });

describe('a transfer already in History pays a month (GL-10)', () => {
  it('1,000 for an 800 month becomes 800 for the goal and a plain 200', () => {
    const ref = move(1000);
    const before = balances();
    pay([ref]);
    expect(pairs()).toEqual([[800, gid, '2026-12-23'], [200, null, '2026-12-23']]);
    expect(S.goalProgress(goal()).saved).toBe(800);
    expect(jan().paid).toBe(true);
    expect(S.goalLineAmount(jan())).toBe(800);
    expect(balances()).toEqual(before);
    expect(stored()).toEqual([800, 200]);
    // the rest is a full copy: day, time, note, tags, both legs
    const rest = txs().filter(t => t.amount === 200);
    expect(rest).toHaveLength(2);
    rest.forEach(t => expect([t.date, t.time, t.comment, t.tags, t.goalId, t.transferRef]).toEqual(['2026-12-23', '08:30:00', 'By hand', ['trip'], undefined, jan().parts[0].restRef]));
  });
  it('taking it back, or Undo, makes it the one transfer it was', () => {
    const ref = move(1000);
    const before = JSON.stringify(txs().map(t => [t.id, t.type, t.amount, t.comment]).sort());
    const ids = pay([ref]);
    unpay(ids);
    expect(JSON.stringify(txs().map(t => [t.id, t.type, t.amount, t.comment]).sort())).toBe(before);
    expect(txs().some(t => t.goalId)).toBe(false);
    expect(jan().paid).toBe(false);
    expect(stored()).toEqual([1000]);
    // paid the same way again (the Undo of "Mark as not paid")
    pay([ref], []);
    expect(pairs().map(p => p[0])).toEqual([800, 200]);
  });
  it('an exact or smaller transfer is not split; what is missing is never made up by itself', () => {
    const exact = move(800);
    pay([exact]);
    expect(pairs()).toEqual([[800, gid, '2026-12-23']]);
    expect(jan().parts[0].restRef).toBeUndefined();
    unpay();
    S.dispatch('DELETE_TRANSACTION', { id: txs()[0].id });
    pay([move(600)]);
    expect(pairs()).toEqual([[600, gid, '2026-12-23']]);
    expect(jan().paid).toBe(false);
    expect(S.goalLinePaid(jan())).toBe(600);
    // the rest of the month from a larger one: only 200 of it
    pay([move(500)]);
    expect(jan().paid).toBe(true);
    expect(pairs().map(p => [p[0], !!p[1]])).toEqual([[600, true], [300, false], [200, true]]);
  });
  it('several fill the month in the order given; only the last is split, one too many is left alone', () => {
    const a = move(500), b = move(600), c = move(50);
    pay([b, a, c]);
    expect(jan().parts.map(p => p.amount)).toEqual([600, 200]);
    expect(pairs().map(p => [p[0], !!p[1]])).toEqual([[600, true], [300, false], [200, true], [50, false]]);
    expect(S.goalProgress(goal()).saved).toBe(800);
  });
  it('with an account row for the missing part', () => {
    pay([move(600)], [{ fromAccountId: ab, amount: 200 }]);
    expect(jan().paid).toBe(true);
    expect(pairs().map(p => [p[0], !!p[1]])).toEqual([[600, true], [200, true]]);
    unpay();
    expect(pairs().map(p => [p[0], !!p[1]])).toEqual([[600, false]]); // the one Stack'd made is gone
  });
  it('the plain rest can pay another goal, and then the halves stay apart', () => {
    pay([move(1000)]);
    const other = addGoal('Car');
    expect(S.goalLinkable(other, 9).map(x => x.amount)).toEqual([200]);
    S.dispatch('MARK_GOAL_PAID', { goalId: other, lineId: S.getGoal(other).plan[0].id, link: [S.goalLinkable(other, 9)[0].txRef] });
    expect(S._goalCanJoin(jan().parts[0])).toBe(false);
    unpay();
    expect(pairs()).toEqual([[800, null, '2026-12-23'], [200, other, '2026-12-23']]);
    expect(S.goalProgress(S.getGoal(other)).saved).toBe(200);
  });
  it('a half edited or deleted since is never overwritten', () => {
    const start = balances();
    pay([move(1000)]);
    const rest = () => txs().find(t => t.type === 'expense' && !t.goalId);
    S.dispatch('UPDATE_TRANSFER', { transferRef: rest().transferRef, amount: 150, expenseAccountId: ab, incomeAccountId: tr, date: '2026-12-23', note: 'By hand', tags: ['trip'] });
    unpay();
    expect(pairs().map(p => p[0])).toEqual([800, 150]);
    expect(balances()).toEqual([start[0] - 950, start[1] + 950]);
    pay([S.goalLinkable(gid, 9).find(x => x.amount === 800).txRef]);
    unpay();
    expect(pairs().map(p => p[0])).toEqual([800, 150]);
  });
  it('the bank identity, receipts and series stay on the payment, not on the rest', () => {
    const ref = move(1000);
    const out = txs().find(t => t.transferRef === ref && t.type === 'expense');
    out.importKey = 'ref:x|1';
    out.attachments = [{ id: 'a1', kind: 'pdf', name: 'x.pdf', ext: 'pdf', mime: 'application/pdf', size: 1, addedAt: '' }];
    pay([ref]);
    const paid = txs().find(t => t.type === 'expense' && t.goalId), rest = txs().find(t => t.type === 'expense' && !t.goalId);
    expect([paid.importKey, paid.attachments.length]).toEqual(['ref:x|1', 1]);
    expect([rest.importKey, rest.attachments, rest.recurrence]).toEqual([undefined, undefined, undefined]);
  });
  it('one payment of a repeating transfer is split alone; the series keeps its amount', () => {
    move(1000, { date: '2026-12-01', recurrence: { frequency: 'months', interval: 1, startDate: '2026-12-01', endDate: '2027-03-01' } });
    const n = txs().length;
    const first = S.goalLinkable(gid, 99).find(x => x.date === '2026-12-01');
    pay([first.txRef]);
    expect(txs().length).toBe(n + 2);
    expect(pairs().map(p => p[0])).toEqual([1000, 1000, 1000, 800, 200]);
    unpay();
    expect(pairs().map(p => p[0])).toEqual([1000, 1000, 1000, 1000]);
  });
  it('the list offers what has already moved first, newest first, then the soonest to come', () => {
    move(1000, { date: '2026-11-05', recurrence: { frequency: 'months', interval: 1, startDate: '2026-11-05', endDate: '2028-10-05' } });
    move(70, { date: '2026-12-20' });
    expect(S.goalLinkable(gid, 5).map(x => x.date)).toEqual(['2026-12-20', '2026-12-05', '2026-11-05', '2027-01-05', '2027-02-05']);
  });
  it('a restored split only points at a transfer that exists', () => {
    pay([move(1000)]);
    const g = JSON.parse(JSON.stringify(goal()));
    S.dispatch('DELETE_GOAL', { goalId: gid });
    g.plan[0].parts[0].restRef = 'constructor';
    S.dispatch('RESTORE_GOALS', { goals: [g], refMap: {}, keep: false });
    expect(goal().plan[0].parts[0].restRef).toBe('constructor');
    expect(S._goalCanJoin(goal().plan[0].parts[0])).toBe(false);
    unpay();
    expect(pairs().map(p => p[0])).toEqual([800, 200]);
  });
  it('a split survives a reload and a backup, and can still be made whole', () => {
    pay([move(1000)]);
    S._loadGoals && expect(S._loadGoals().find(g => g.id === gid).plan[0].parts[0].whole).toBe(1000);
    const text = JSON.stringify(global.window.StackdBackup.buildBundle(S.getState()));
    boot();
    let error = null;
    global.window.StackdImport.importText(text, { mode: 'restore' }, () => {}, e => { error = e; });
    expect(error).toBeNull();
    [ab, tr] = ['Main', 'Savings'].map(n => S.getState().accounts.find(a => a.name === n).id);
    expect(pairs().map(p => [p[0], !!p[1]])).toEqual([[800, true], [200, false]]);
    expect(S.goalProgress(goal()).saved).toBe(800);
    unpay();
    expect(pairs()).toEqual([[1000, null, '2026-12-23']]);
  });
});
