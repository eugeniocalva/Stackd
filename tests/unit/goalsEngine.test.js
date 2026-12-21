import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.5.0 (GL-3, docs/goals-plan.md Phase 3): the plan engine (window.Goals).
// Checked on the POC's sample, Marco, with hand-worked figures: money in
// €3,850 (recurring salary), fixed €1,411.99, flexible €1,288 with October's
// €480 car repair left out, irregular €600 (freelance), other goals €600, so
// room to save €550.01. A €3,000 holiday is At risk by June, Tight by July,
// Comfortable by August; "Lower to" by June is €2,450.
const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};
const mapStorage = (seed = {}) => {
  const bag = { ...seed };
  return { getItem: k => (k in bag ? bag[k] : null), setItem: (k, v) => { bag[k] = String(v); }, removeItem: k => { delete bag[k]; }, _bag: bag };
};
const boot = () => {
  global.window = {
    crypto: { randomUUID: () => 'uuid-' + Math.random().toString(36).slice(2) },
    localStorage: mapStorage({ stackd_v1_homeWidgets: '[]' }),
    requestAnimationFrame: (cb) => cb(),
    StackdHydrateIcons: vi.fn(),
    Router: { getParams: () => ({}), navigate: vi.fn() }
  };
  global.localStorage = global.window.localStorage;
  ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js', 'goals.js'].forEach(executeFile);
  global.window.Store.init();
  return global.window.Store;
};

let S, G, bank, savings, rev, nextId;
const TODAY = '2026-12-13';
const addAccount = (name, openingDate = '2026-07-01') => {
  S.dispatch('ADD_ACCOUNT', { name, openingBalance: 1000, openingDate });
  return S.getState().accounts.find(a => a.name === name).id;
};
const ym = (g) => { const d = new Date(2026, 6 + g, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

// Marco, July–December 2026 (month index g: 0 = July … 5 = December; today 13 Dec)
const marco = ({ salaryRecurring = true, fromG = 0 } = {}) => {
  const rows = [];
  const add = (g, d, categoryId, type, amount, rec, comment) => {
    if (g === 5 && d > 13) return;
    if (g < fromG) return;
    rows.push({
      id: 't' + (++nextId), type, amount, categoryId, date: `${ym(g)}-${String(d).padStart(2, '0')}`,
      accountId: categoryId === 'cat_groceries' || categoryId === 'cat_dining' ? rev : bank, comment,
      ...(rec ? { recurrence: { seriesId: 's-' + categoryId, frequency: 'months', interval: 1 } } : {})
    });
  };
  const FIX = [['cat_salary', 'income', 3850, 1], ['cat_rent', 'expense', 1150, 3], ['cat_transport', 'expense', 39, 2],
    ['cat_gym', 'expense', 39, 5], ['cat_streaming', 'expense', 15.99, 7], ['cat_utilities', 'expense', 95, 8],
    ['cat_phone', 'expense', 25, 10], ['cat_insurance', 'expense', 48, 20]];
  const FREE = [500, 650, 600, 450, 750];
  const FLEX = {
    cat_groceries: [[460, 490, 455, 475, 480, 472], [4, 11, 18, 25]],
    cat_dining: [[200, 240, 230, 210, 190, 210], [6, 13, 20]],
    cat_shopping: [[150, 220, 160, 235, 175, 190], [9, 23]],
    cat_fuel: [[110, 130, 115, 120, 125, 120], [8, 22]],
    cat_entertainment: [[85, 92, 80, 88, 96, 88], [12, 26]],
    cat_health: [[60, 75, 85, 55, 70, 70], [17]],
    cat_other: [[120, 150, 140, 120, 130, 130], [5, 19]]
  };
  for (let g = 0; g <= 5; g++) {
    FIX.forEach(([c, t, a, d]) => add(g, d, c, t, a, c === 'cat_salary' ? salaryRecurring : true, c));
    if (g < 5) add(g, 15, 'cat_freelance', 'income', FREE[g], false, 'Invoice');
    Object.entries(FLEX).forEach(([c, [tot, days]]) => {
      const each = Math.round(tot[g] / days.length * 100) / 100;
      days.forEach((d, i) => add(g, d, c, 'expense', i === days.length - 1 ? Math.round((tot[g] - each * (days.length - 1)) * 100) / 100 : each, false, c));
    });
    if (g === 2 || g === 4) add(g, 14, 'cat_car', 'expense', 15, false, 'Car wash');
    if (g === 3) add(g, 16, 'cat_car', 'expense', 480, false, 'Car repair');
  }
  // GL-9: each series runs on — its latest member is the armed tail, as in the app
  const tails = {};
  rows.forEach(t => { if (t.recurrence && (!tails[t.recurrence.seriesId] || t.date >= tails[t.recurrence.seriesId].date)) tails[t.recurrence.seriesId] = t; });
  Object.values(tails).forEach(t => { t.recurrence.nextDate = S._goalYmAdd(t.date.slice(0, 7), 1) + t.date.slice(7); });
  S.state.transactions = S.state.transactions.concat(rows);
  S._openingIdx = null; S._primaryIdx = null; S._budgetSpendIdx = null; S._goalLegIdx = null;
};
const otherGoals = () => {
  S.dispatch('ADD_GOAL', { kind: 'date', name: 'Car fund', target: 4800, fromAccountId: bank, intoAccountId: savings, level: 'ok', plan: Array.from({ length: 12 }, (_, i) => ({ ym: S._goalYmAdd('2027-01', i), amount: 400 })) });
  const car = S.lastGoalId;
  S.dispatch('ADD_GOAL', { kind: 'date', name: 'New laptop', target: 1200, fromAccountId: bank, intoAccountId: savings, level: 'ok', plan: Array.from({ length: 6 }, (_, i) => ({ ym: S._goalYmAdd('2027-01', i), amount: 200 })) });
  return car;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 13, 12, 0, 0));
  nextId = 0;
  S = boot();
  G = global.window.Goals;
  bank = addAccount('Main Bank');
  rev = addAccount('Revolut');
  savings = addAccount('Savings');
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('typical month', () => {
  it('averages the last three complete months: recurring income in, fixed, flexible without the one-off', () => {
    marco();
    const t = G.typical(S.getState(), { today: TODAY });
    expect(t.months).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(t).toMatchObject({ rough: false, typed: false, income: 3850, fixed: 1411.99, flexible: 1288, irregular: 600 });
    expect(t.oneOffs.map(o => [o.amount, o.date])).toEqual([[480, '2026-10-16']]);
    expect(t.regular).toEqual([]);
  });

  it('room to save takes the other active goals; paused ones take nothing', () => {
    marco();
    const car = otherGoals();
    const st = S.getState();
    expect(G.others(st, null, { today: TODAY })).toBe(600);
    expect(G.room(st, null, null, { today: TODAY })).toBe(550.01);
    expect(G.room(st, null, car, { today: TODAY })).toBe(950.01); // editing the car fund: its own amount is not "other"
    S.dispatch('PAUSE_GOAL', { goalId: car });
    expect(G.others(S.getState(), null, { today: TODAY })).toBe(200);
  });

  // 1.5.0 (GL-8, owner 2026-12-21): a steady income counts without asking;
  // money in is chosen by category, and a typed figure is the fallback
  it('a salary logged by hand counts as money in (steady); a category can be switched off or on', () => {
    marco({ salaryRecurring: false });
    const t = G.typical(S.getState(), { today: TODAY });
    expect(t).toMatchObject({ typed: false, income: 3850, irregular: 600, suggestion: 3850 });
    expect(t.regular).toEqual([{ categoryId: 'cat_salary', average: 3850, since: '2026-09' }]);
    const sal = t.sources.find(x => x.categoryId === 'cat_salary');
    expect(sal).toMatchObject({ average: 3850, recurring: false, steady: true, counted: true });
    // the salary switched off: nothing counts, so money in must be typed
    S.dispatch('SET_GOAL_PREFS', { incomeCat: { id: 'cat_salary', on: false } });
    const off = G.typical(S.getState(), { today: TODAY });
    expect(off).toMatchObject({ typed: true, income: null });
    expect(G.room(S.getState(), off, null, { today: TODAY })).toBeNull();
    expect(off.irregular).toBe(4450);
    S.dispatch('SET_GOAL_PREFS', { income: 3500, incomeTyped: true });
    expect(G.typical(S.getState(), { today: TODAY })).toMatchObject({ typed: true, income: 3500 });
    // switching a category back on drops the typed figure
    S.dispatch('SET_GOAL_PREFS', { incomeCat: { id: 'cat_salary', on: true } });
    expect(G.typical(S.getState(), { today: TODAY })).toMatchObject({ typed: false, income: 3850 });
  });

  it('a varying income category can be switched on; the goal\'s account plays no part', () => {
    marco();
    const t = G.typical(S.getState(), { today: TODAY });
    const varying = t.sources.find(x => !x.counted);
    expect(varying).toBeTruthy();
    S.dispatch('SET_GOAL_PREFS', { incomeCat: { id: varying.categoryId, on: true } });
    const on = G.typical(S.getState(), { today: TODAY });
    expect(on.income).toBeCloseTo(t.income + varying.average, 2);
    expect(on.irregular).toBeCloseTo(t.irregular - varying.average, 2);
  });

  it('a new install: no complete month, so this month so far (the recurring salary counts), flexible scaled to a whole month, rough (E15)', () => {
    S = boot(); G = global.window.Goals;
    bank = addAccount('Main Bank', '2026-12-01'); rev = addAccount('Revolut', '2026-12-01'); savings = addAccount('Savings', '2026-12-01');
    marco({ fromG: 5 });
    const t = G.typical(S.getState(), { today: TODAY });
    expect(t.months).toEqual([]);
    expect(t).toMatchObject({ rough: true, typed: false, income: 3850, suggestion: 3850 }); // GL-8: what it sees counts, rough
    expect(t.fixed).toBe(1363.99); // insurance (the 20th) was never logged
    const flexSoFar = S.getState().transactions.filter(x => x.type === 'expense' && !x.recurrence && x.categoryId !== 'cat_balance').reduce((s, x) => s + x.amount, 0);
    expect(t.flexible).toBeCloseTo(flexSoFar * 31 / 13, 1);
  });

  it('rows that never count: unpaid, transfer legs, other currencies, before an account opened', () => {
    marco();
    const before = G.typical(S.getState(), { today: TODAY });
    S.state.transactions.push(
      { id: 'x1', type: 'expense', amount: 999, categoryId: 'cat_shopping', date: '2026-10-10', accountId: bank, isPaid: false },
      { id: 'x2', type: 'expense', amount: 999, categoryId: '', date: '2026-10-10', accountId: bank, transferRef: 'r1' },
      { id: 'x3', type: 'expense', amount: 999, categoryId: 'cat_shopping', date: '2026-06-10', accountId: bank }
    );
    S._goalLegIdx = null;
    expect(G.typical(S.getState(), { today: TODAY })).toMatchObject({ fixed: before.fixed, flexible: before.flexible, income: before.income });
  });
});

describe('plan (E14, E16)', () => {
  const holiday = (lastYm) => G.plan({ kind: 'date', target: 3000, base: 0, firstYm: '2027-01', lastYm }, { room: 550.01 });

  it('June is At risk, July Tight, August Comfortable', () => {
    expect(holiday('2027-06')).toMatchObject({ n: 6, monthly: 500, level: 'risk', left: 50.01, earliest: '2027-08', lower: 2450 });
    expect(holiday('2027-07')).toMatchObject({ n: 7, monthly: 429, level: 'tight', lastAmount: 426 });
    expect(holiday('2027-08')).toMatchObject({ n: 8, monthly: 375, level: 'ok', earliest: null });
  });

  it('the lines carry the rounding on the last month', () => {
    const p = holiday('2027-07');
    expect(p.lines.map(l => l.amount)).toEqual([429, 429, 429, 429, 429, 429, 426]);
    expect(p.lines[0].ym).toBe('2027-01');
    expect(p.lines.reduce((s, l) => s + l.amount, 0)).toBe(3000);
  });

  it('a start amount lowers what is left to save', () => {
    expect(G.plan({ kind: 'date', target: 3000, base: 1000, firstYm: '2027-01', lastYm: '2027-08' }, { room: 550.01 }))
      .toMatchObject({ need: 2000, monthly: 250, level: 'ok' });
  });

  it('an emergency fund: N months of fixed costs, a comfortable monthly amount, and when it is full', () => {
    const p = G.plan({ kind: 'emergency', months: 3, base: 0, firstYm: '2027-01' }, { room: 550.01, fixed: 1411.99 });
    expect(p).toMatchObject({ target: 4236, monthly: 400, n: 11, lastYm: '2027-11', lastAmount: 236, level: 'ok' });
  });

  it('comfort is the share of the room left; no room is At risk', () => {
    expect(G.level(100, 1000)).toBe('ok');
    expect(G.level(800, 1000)).toBe('tight');
    expect(G.level(950, 1000)).toBe('risk');
    expect(G.level(10, 0)).toBe('risk');
    expect(G.level(10, -50)).toBe('risk');
  });

  it('suggested amounts round to a step that fits the currency', () => {
    expect(G.step(550)).toBe(50);
    expect(G.step(55000)).toBe(5000);
    expect(G.step(55)).toBe(5);
    expect(G.step(5)).toBe(1);
  });
});

describe('monthly re-check', () => {
  it('flags a goal whose level fell below the one stored at setup, with both fixes', () => {
    marco();
    const car = otherGoals();
    const st = S.getState();
    const calm = G.recheck(S.getGoal(car), st, { today: TODAY });
    expect(calm).toMatchObject({ room: 950.01, monthly: 400, now: 'ok', worse: false });

    const typ = G.typical(st, { today: TODAY });
    typ.flexible += 500; // spending rose €500 a month
    const r = G.recheck(S.getGoal(car), st, { today: TODAY, typical: typ });
    expect(r).toMatchObject({ room: 450.01, now: 'tight', was: 'ok', worse: true, need: 4800, n: 12 });
    expect(r.move).toMatchObject({ lastYm: '2028-03', monthly: 320, n: 15 });
    expect(r.lower).toMatchObject({ target: 4000, monthly: 334 });
    expect(r.move.lines.reduce((s, l) => s + l.amount, 0)).toBe(4800);
  });

  it('only active goals with months still to pay', () => {
    marco();
    const car = otherGoals();
    S.dispatch('PAUSE_GOAL', { goalId: car });
    expect(G.recheck(S.getGoal(car), S.getState(), { today: TODAY })).toBeNull();
  });
});

describe('last month: budget leftover and irregular income', () => {
  it('the leftover uses each budget\u2019s own limit last month, never a month in progress (F17, Q16)', () => {
    marco();
    [['cat_groceries', 500], ['cat_dining', 220], ['cat_shopping', 200], ['cat_fuel', 130], ['cat_entertainment', 90], ['cat_health', 80]]
      .forEach(([categoryId, amount]) => S.dispatch('SAVE_BUDGET', { categoryId, amount, startDate: '2026-07', endDate: null, isCumulative: true }));
    S._budgetSpendIdx = null;
    const lo = G.leftover(S.getState(), { today: TODAY });
    expect(lo.ym).toBe('2026-11');
    expect(lo.total).toBe(84);
    expect(lo.rows.find(r => r.categoryId === 'cat_entertainment')).toMatchObject({ limit: 90, spent: 96, diff: -6 });
    // a rollover budget's carried-over money is not offered again: only the month's own limit
    expect(lo.rows.find(r => r.categoryId === 'cat_groceries').limit).toBe(500);
  });

  it('irregular income is last month\u2019s non-recurring income, a salary logged by hand excluded', () => {
    marco({ salaryRecurring: false });
    expect(G.irregular(S.getState(), { today: TODAY })).toMatchObject({ ym: '2026-11', total: 750 });
    expect(G.irregular(S.getState(), { today: TODAY }).rows).toHaveLength(1);
  });
});

// 1.5.0 (GL-9, owner 2026-12-21): repeating entries set up recently, with the
// months before logged by hand — the owner's phone test of 10501.
describe('series set up recently (GL-9)', () => {
  const series = (id, categoryId, type, amount, day, fromYm, n, accountId) => {
    for (let i = 0; i < n; i++) {
      const m = S._goalYmAdd(fromYm, i);
      S.state.transactions.push({
        id: `${id}-${i}`, type, amount, categoryId, accountId, date: `${m}-${String(day).padStart(2, '0')}`,
        recurrence: { seriesId: id, frequency: 'months', interval: 1, startDate: `${fromYm}-${String(day).padStart(2, '0')}`, ...(i === n - 1 ? { nextDate: `${S._goalYmAdd(m, 1)}-${String(day).padStart(2, '0')}` } : {}) }
      });
    }
  };
  const hand = (categoryId, type, amount, day, yms, accountId) => yms.forEach((m, i) => S.state.transactions.push({
    id: `h-${categoryId}-${i}`, type, amount, categoryId, accountId, date: `${m}-${String(day).padStart(2, '0')}`
  }));
  const WIN = ['2026-09', '2026-10', '2026-11'];

  it('fixed costs are the repeating expenses as set up today; the rows logged by hand before are not counted twice', () => {
    hand('cat_rent', 'expense', 1150, 3, WIN, bank);
    hand('cat_utilities', 'expense', 97, 8, WIN, bank); // within ±10 % of the series
    hand('cat_groceries', 'expense', 400, 10, WIN, rev);
    series('s-rent', 'cat_rent', 'expense', 1150, 3, '2026-12', 12, bank);
    series('s-util', 'cat_utilities', 'expense', 95, 8, '2027-01', 12, bank);
    S._openingIdx = null; S._primaryIdx = null;
    const t = G.typical(S.getState(), { today: TODAY });
    expect(t.fixed).toBe(1245);
    expect(t.flexible).toBe(400);
  });

  it('a repeating income set up for later counts at its monthly amount, next to a steady income logged by hand', () => {
    hand('cat_salary', 'income', 2546, 25, WIN, bank);
    series('s-flex', 'cat_salary', 'income', 1414.56, 25, '2027-01', 60, bank);
    hand('cat_freelance', 'income', 300, 15, ['2026-10'], bank);
    S._openingIdx = null; S._primaryIdx = null;
    const t = G.typical(S.getState(), { today: TODAY });
    expect(t.income).toBeCloseTo(3960.56, 2);
    expect(t.sources.find(x => x.categoryId === 'cat_salary')).toMatchObject({ recurring: true, steady: true, counted: true });
    expect(t.irregular).toBe(100);
  });

  it('a series that has ended counts for nothing; a weekly one counts 52/12 times a month', () => {
    series('s-old', 'cat_gym', 'expense', 39, 5, '2026-01', 9, bank); // last one in September, no tail
    S.state.transactions.forEach(x => { if (x.recurrence && x.recurrence.seriesId === 's-old') delete x.recurrence.nextDate; });
    S.state.transactions.push({ id: 'w1', type: 'expense', amount: 12, categoryId: 'cat_dining', accountId: bank, date: '2027-01-04',
      recurrence: { seriesId: 's-week', frequency: 'weeks', interval: 1, nextDate: '2027-01-11' } });
    S._openingIdx = null; S._primaryIdx = null;
    expect(G.typical(S.getState(), { today: TODAY }).fixed).toBe(52);
  });
});
