import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.5.0 (GL-7, docs/goals-plan.md Phase 7, Q5): goals travel in the backup.
// The bundle gains goals.csv (the record as JSON) and the transactions CSV a
// GoalId column. A restore re-keys transfers, so a paid line follows its
// transfer through the restore's ref map, or — a goals file restored on its
// own — by its leg's GoalId and month. Merge keeps a goal already here,
// Replace restores it as it was. The clock is pinned to 18 December 2026.
const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};
const makeLocalStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); }
  };
};
let bootNo = 0;
const boot = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
  let uid = 0;
  const prefix = 'g' + (++bootNo) + '-';
  const ls = makeLocalStorage();
  global.window = { crypto: { randomUUID: () => prefix + (++uid) }, localStorage: ls, StackdHydrateIcons: vi.fn() };
  global.localStorage = ls;
  ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js', 'export.js', 'import.js', 'backup.js'].forEach(executeFile);
  global.window.Components = { NoticeSheet: { show: vi.fn() } };
  global.window.Store.init();
  global.window.Store.dispatch('SET_CURRENCY', 'EUR');
};
const S = () => global.window.Store;
const I = () => global.window.StackdImport;
const E = () => global.window.StackdExport;
const acc = (name) => S().getState().accounts.find(a => a.name === name);
const restore = (text, o = {}) => {
  let result = null;
  let error = null;
  I().importText(text, Object.assign({ mode: 'restore' }, o), (r) => { result = r; }, (e) => { error = e; });
  return { result, error };
};
const files = () => {
  const out = {};
  const spy = vi.spyOn(E(), '_download').mockImplementation((name, content) => { out[name] = content; return Promise.resolve(true); });
  const st = S().getState();
  E().exportTransactions(st); E().exportGoals(st);
  spy.mockRestore();
  return out;
};

// Main Bank + Savings. "New laptop" (Main Bank → Savings): Oct–Mar at 200,
// Oct and Nov paid, a one-off of 84. "Rainy day" saves inside Main Bank: one
// set-aside month, no transfer.
const seed = () => {
  S().dispatch('ADD_ACCOUNT', { name: 'Main Bank', openingBalance: 3000, openingDate: '2026-06-01' });
  S().dispatch('ADD_ACCOUNT', { name: 'Savings', openingBalance: 6000, openingDate: '2026-06-01', type: 'Savings' });
  const plan = (from, n, amount) => Array.from({ length: n }, (_, i) => ({ ym: S()._goalYmAdd(from, i), amount }));
  S().dispatch('ADD_GOAL', { kind: 'date', name: 'New laptop', icon: 'laptop', target: 1200, fromAccountId: acc('Main Bank').id, intoAccountId: acc('Savings').id, level: 'ok', plan: plan('2026-10', 6, 200) });
  const lap = S().getGoal(S().lastGoalId);
  [0, 1].forEach(i => S().dispatch('MARK_GOAL_PAID', { goalId: lap.id, lineId: lap.plan[i].id }));
  S().dispatch('ADD_GOAL_ONE_OFF', { goalId: lap.id, amount: 84, note: 'Budget leftover, November 2026' });
  S().dispatch('ADD_GOAL', { kind: 'date', name: 'Rainy day', icon: 'umbrella', target: 600, fromAccountId: acc('Main Bank').id, intoAccountId: acc('Main Bank').id, level: 'ok', plan: plan('2026-12', 3, 200) });
  const rain = S().getGoal(S().lastGoalId);
  S().dispatch('MARK_GOAL_PAID', { goalId: rain.id, lineId: rain.plan[0].id });
  return { lap: lap.id, rain: rain.id };
};
const view = () => S().getGoals().map(g => ({
  id: g.id, name: g.name, status: g.status,
  saved: S().goalProgress(g).saved,
  paid: g.plan.filter(l => l.paid).map(l => [l.kind, l.ym, l.amount, !!(l.txRef || (l.parts || []).some(x => x.txRef))]).sort()
})).sort((a, b) => (a.name < b.name ? -1 : 1));
const legsLinked = () => {
  const refs = new Set(S().getState().transactions.filter(t => t.transferRef).map(t => t.transferRef));
  return S().getGoals().every(g => g.plan.every(l => (!l.txRef || refs.has(l.txRef)) && (l.parts || []).every(x => !x.txRef || refs.has(x.txRef))));
};

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('goals in the backup (GL-7)', () => {
  it('the transactions CSV names each leg\'s goal; the goals file holds the whole record', () => {
    boot();
    const ids = seed();
    const f = files();
    const tx = I().parseCSV(f['stackd_transactions.csv']).filter(r => r.goalid);
    expect(tx.length).toBe(6); // three transfers, two legs each
    expect(new Set(tx.map(r => r.goalid))).toEqual(new Set([ids.lap]));
    const g = I().parseCSV(f['stackd_goals.csv']);
    expect(g.map(r => r.name).sort()).toEqual(['New laptop', 'Rainy day']);
    expect(JSON.parse(g.find(r => r.name === 'New laptop').goaldata).plan.length).toBe(7);
  });

  it('a bundle restored on a new install brings every goal back, each paid line on its transfer', () => {
    boot();
    seed();
    const before = view();
    const text = JSON.stringify(global.window.StackdBackup.buildBundle(S().getState()));
    boot();
    const { result, error } = restore(text);
    expect(error).toBeNull();
    expect(result.files.goals.importedCount).toBe(2);
    expect(view()).toEqual(before);
    expect(legsLinked()).toBe(true);
    expect(view().find(g => g.name === 'New laptop').saved).toBe(484);
  });

  it('Merge keeps the goals here; Replace puts them back as they were', () => {
    boot();
    const ids = seed();
    const before = view();
    const text = JSON.stringify(global.window.StackdBackup.buildBundle(S().getState()));
    // a change after the backup: rename one goal
    S().dispatch('UPDATE_GOAL', { goalId: ids.rain, name: 'Rainy days' });
    const merged = restore(text).result;
    expect(merged.files.goals.importedCount).toBe(0);
    expect(merged.files.goals.duplicateCount).toBe(2);
    expect(merged.differCount).toBeGreaterThanOrEqual(1);
    expect(S().getGoal(ids.rain).name).toBe('Rainy days');
    expect(S().getState().transactions.filter(t => t.goalId).length).toBe(6); // no second copy
    const replaced = restore(text, { replace: true });
    expect(replaced.error).toBeNull();
    expect(view()).toEqual(before);
    expect(legsLinked()).toBe(true);
  });

  it('a goals file restored on its own after the transactions file finds its transfers by goal and month', () => {
    boot();
    seed();
    const before = view();
    const f = files();
    const accounts = (() => {
      const out = {};
      const spy = vi.spyOn(E(), '_download').mockImplementation((name, content) => { out[name] = content; return Promise.resolve(true); });
      E().exportAccounts(S().getState());
      spy.mockRestore();
      return out['stackd_accounts.csv'];
    })();
    boot();
    expect(restore(accounts).error).toBeNull();
    expect(restore(f['stackd_transactions.csv']).error).toBeNull();
    const r = restore(f['stackd_goals.csv']);
    expect(r.error).toBeNull();
    expect(r.result.kind).toBe('goals');
    expect(view()).toEqual(before);
    expect(legsLinked()).toBe(true);
  });

  it('a goal whose accounts are not here is paused, and its transfers are not counted', () => {
    boot();
    seed();
    const f = files();
    boot();
    const r = restore(f['stackd_goals.csv']);
    expect(r.error).toBeNull();
    const lap = S().getGoals().find(g => g.name === 'New laptop');
    expect(lap.status).toBe('paused');
    expect(lap.pausedReason).toBe('account');
    expect(S().goalProgress(lap).saved).toBe(0); // its transfers are not in this install
  });

  it('a goals file with a row that does not read skips that row', () => {
    boot();
    seed();
    const text = files()['stackd_goals.csv'].replace(/\n.*$/, '\n"Broken","active","100","{not json"');
    boot();
    const r = restore(text);
    expect(r.result.skippedCount).toBe(1);
  });
});
