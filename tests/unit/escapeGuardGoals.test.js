// 1.5.0 (security review) — the sink crawl for Savings Goals.
//
// escapeGuard.test.js sweeps every other screen; this is the same sweep for the
// Goals ones, in a file of its own so both run side by side. A marker goes into
// every field of a goal through every way it reaches the store — typed
// (dispatch, the New goal line), a goals.csv, a stored record, a route param —
// and into the accounts, categories and transactions the Goals screens name.
// Then every Goals screen, every tappable element on it and every sheet that
// opens is rendered, and every string that reaches innerHTML / outerHTML /
// insertAdjacentHTML is recorded. A raw '<x-FIELD' anywhere is an unescaped sink.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};
// A goal's name and note keep 40 characters: a field name of up to 9 letters
// leaves the opening tag whole.
const P = (k) => `${k}"'><x-${k}></x-${k}>`;
const NL = String.fromCharCode(10);
const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;
const W = () => global.window;
const S = () => W().Store;
const V = () => W().Views;

let recorded = [];
let step = 'boot';
let restoreSpies = () => {};
const spyHtmlSinks = () => {
  const EP = global.Element.prototype;
  const ih = Object.getOwnPropertyDescriptor(EP, 'innerHTML');
  const oh = Object.getOwnPropertyDescriptor(EP, 'outerHTML');
  const iah = EP.insertAdjacentHTML;
  Object.defineProperty(EP, 'innerHTML', { configurable: true, get() { return ih.get.call(this); }, set(v) { recorded.push({ step, html: String(v) }); ih.set.call(this, v); } });
  Object.defineProperty(EP, 'outerHTML', { configurable: true, get() { return oh.get.call(this); }, set(v) { recorded.push({ step, html: String(v) }); oh.set.call(this, v); } });
  EP.insertAdjacentHTML = function (pos, v) { recorded.push({ step, html: String(v) }); return iah.call(this, pos, v); };
  return () => {
    Object.defineProperty(EP, 'innerHTML', ih);
    Object.defineProperty(EP, 'outerHTML', oh);
    EP.insertAdjacentHTML = iah;
  };
};
// 'field @ step :: markup around it', at most 4 per field
const leaks = () => {
  const out = {};
  recorded.forEach(r => {
    const re = /<x-([a-z0-9]+)/g;
    let m;
    while ((m = re.exec(r.html))) {
      const list = (out[m[1]] = out[m[1]] || []);
      if (list.length < 4) list.push(`${r.step} :: ${r.html.slice(Math.max(0, m.index - 110), m.index + 20).replace(/\s+/g, ' ')}`);
    }
  });
  return out;
};
const seen = () => {
  const out = new Set();
  recorded.forEach(r => { for (const m of r.html.matchAll(/&lt;x-([a-z0-9]+)&gt;/g)) out.add(m[1]); });
  return out;
};
const ran = () => new Set(recorded.map(r => r.step));

// a goal record whose every text, id, icon, colour and stamp is hostile
const hostileGoal = (id, name, extra) => Object.assign({
  id, name, kind: 'date', icon: P('icon'), emoji: P('emoji'), color: P('color'), target: 600, level: P('level'),
  status: 'active', createdAt: '2026-08-01T00:00:00.000Z', plan: [
    { id: P('line'), ym: '2026-09', amount: 100, kind: 'month', paidAt: P('paidat'), parts: [{ id: P('part'), amount: 100, fromAccountId: P('from') }] },
    { id: 'one', ym: '2026-09', amount: 40, kind: 'oneOff', note: P('goalnote'), paidAt: P('paidat'), fromAccountId: 'cur' },
    { id: 'late', ym: '2026-10', amount: 60, kind: 'month' },
    { id: 'm1', ym: '2026-11', amount: 200, kind: 'month' },
    { id: 'm2', ym: '2026-12', amount: 200, kind: 'month' }]
}, extra);

const importCsv = (text) => W().StackdImport.importText(text, { mode: 'restore' }, () => {}, (e) => { throw e; });

let typedId, fileGoalId;
const boot = () => {
  const w = W();
  let uid = 0;
  w.crypto.randomUUID = () => 'uuid-' + (++uid);
  w.localStorage.clear();
  const tx = (id, o) => ({ id, type: 'expense', amount: 100, accountId: 'cur', categoryId: 'mycat', time: '10:00:00', isPaid: true, ...o });
  const rows = [
    tx('ob1', { type: 'opening_balance', amount: 3000, categoryId: 'cat_balance', date: '2026-01-01' }),
    tx('ob2', { type: 'opening_balance', amount: 500, accountId: 'sav', categoryId: 'cat_balance', date: '2026-01-01' })
  ];
  ['2026-07', '2026-08', '2026-09', '2026-10'].forEach(ym => {
    rows.push(tx('i' + ym, { type: 'income', amount: 2000, categoryId: 'mycat', date: ym + '-02', comment: P('paynote') }));
    rows.push(tx('e' + ym, { amount: 300, date: ym + '-03', comment: P('buynote') }));
  });
  rows.push(tx('bonus', { type: 'income', amount: 700, categoryId: 'inccat', date: '2026-10-12', comment: P('bonusnote') }));
  // GL-10: transfers the payment sheet offers to count
  [['mv1', 1000], ['mv2', 30]].forEach(([ref, amount]) => ['expense', 'income'].forEach(type => rows.push(tx(ref + type, { type, amount, transferRef: ref, accountId: type === 'expense' ? 'cur' : 'sav', categoryId: '', date: '2026-11-03', comment: P('movenote') }))));
  const ls = {
    accounts: [
      { id: 'cur', name: P('accname'), type: 'Bank', color: '#0075EB', icon: 'wallet', currency: 'EUR', createdAt: '2026-01-01T00:00:00.000Z', openingDate: '2026-01-01' },
      { id: 'sav', name: P('savname'), type: 'Savings', color: '#0075EB', icon: 'landmark', currency: 'EUR', createdAt: '2026-01-01T00:00:00.000Z', openingDate: '2026-01-01' }
    ],
    categories: [{ id: 'mycat', name: P('catname'), icon: 'pin', isDefault: false, typeHint: 'both' }, { id: 'inccat', name: P('inccat'), icon: 'pin', isDefault: false, typeHint: 'income' }],
    transactions: rows,
    budgets: [{ id: 'b1', categoryId: 'mycat', amount: 900 }],
    goals: [
      hostileGoal('g-act', P('oldgoal'), { intoAccountId: 'sav', fromAccountId: 'cur' }),
      hostileGoal('g-pause', P('pausegoal'), { intoAccountId: 'sav', status: 'paused', pausedFrom: '2026-10', pausedLines: [100, 100] }),
      hostileGoal('g-gone', P('gonegoal'), { intoAccountId: 'nowhere', status: 'paused', pausedReason: 'account', pausedLines: [100] }),
      hostileGoal('g-done', P('donegoal'), { intoAccountId: 'sav', status: 'done', target: 140, doneAt: P('doneat'), plan: hostileGoal('x', 'x').plan.slice(0, 2) }),
      hostileGoal('g-canc', P('cancgoal'), { intoAccountId: 'sav', status: 'cancelled', cancelledAt: P('cancat'), plannedEnd: '2027-03' })
    ],
    homeWidgets: [], currency: 'EUR', setup_done: true, catDebtSeeded: true
  };
  Object.keys(ls).forEach(k => w.localStorage.setItem('stackd_v1_' + k, JSON.stringify(ls[k])));
  ['db.js', 'i18n.js', 'i18n/en.js', 'utils/scroll.js', 'utils/keyboard.js', 'attachments.js', 'loan-engine.js', 'store.js', 'quick-add.js', 'goals.js',
    'components.js', 'widgets.js', 'insights.js', 'views.js', 'export.js', 'import.js', 'bank-connect.js', 'pro.js'].forEach(executeFile);
  S().init();
  S().dispatch('SET_PRO', { active: true });
  // typed
  S().dispatch('ADD_GOAL', { name: P('typedgoal'), target: 300, intoAccountId: 'sav', fromAccountId: 'cur', plan: [{ ym: '2026-10', amount: 150 }, { ym: '2026-12', amount: 150 }] });
  typedId = S().lastGoalId;
  S().dispatch('ADD_GOAL_ONE_OFF', { goalId: typedId, amount: 20, fromAccountId: 'cur', note: P('typednote') });
  // a goals backup
  importCsv('Name,Status,Target,GoalData' + NL
    + [P('filegoal'), 'active', '600', JSON.stringify(hostileGoal(P('fileid'), P('filegoal'), { intoAccountId: 'sav', fromAccountId: P('from') }))].map(csvCell).join(',') + NL);
  fileGoalId = (S().getGoals().find(g => g.name.startsWith('filegoal')) || {}).id;
};

const root = () => document.getElementById('router-view');
let current = null;
const paint = () => {
  if (!current) return;
  const view = V()[current.mod];
  W().__params = current.params;
  root().innerHTML = view.render(S().getState());
  if (view.attachEvents) view.attachEvents(root(), S().getState(), false);
};
const flush = (ms = 400) => vi.advanceTimersByTimeAsync(ms);
let snapshot;
const reset = () => {
  current = null;
  Array.from(document.body.children).forEach(el => { if (el.id !== 'app' && el.id !== 'modal-container') el.remove(); });
  document.getElementById('modal-container').innerHTML = '';
  const o = JSON.parse(snapshot);
  Object.keys(S().state).forEach(k => { if (!(k in o)) delete S().state[k]; });
  Object.assign(S().state, o);
  S()._openingIdx = null;
  S()._budgetSpendIdx = null;
  S()._goalLegIdx = null;
  V().GoalFlowView.d = null;
  V().GoalsView.tab = 'active';
  V().GoalsView._suggOpen = null;
  V().GoalView._open = null;
};
const open = async (active, mod, params, prepare) => {
  reset();
  S().state.activeView = active;
  current = { mod, params: params || {} };
  if (prepare) prepare();
  paint();
  await flush(0);
};
const TAPPABLE = 'button, [role="button"], [role="switch"], [role="tab"], a[href], label, select, input[type="checkbox"], summary';
const tap = (el) => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  if (el.tagName === 'SELECT' || el.type === 'checkbox') el.dispatchEvent(new Event('change', { bubbles: true }));
};
const typeLine = (text) => () => {
  paint();
  document.getElementById('gf-text').value = text;
  document.getElementById('gf-continue').click();
};
const SCREENS = () => [
  ['Goals', 'goals', 'GoalsView'],
  ['Goals, suggestions open', 'goals', 'GoalsView', {}, () => { V().GoalsView._suggOpen = { leftover: true, irregular: true }; }],
  ['Goals finished', 'goals', 'GoalsView', {}, () => { V().GoalsView.tab = 'done'; }],
  ['goal typed', 'goal', 'GoalView', { id: typedId }],
  ['goal from a file', 'goal', 'GoalView', { id: fileGoalId }],
  ['goal stored', 'goal', 'GoalView', { id: 'g-act' }],
  ['goal paused', 'goal', 'GoalView', { id: 'g-pause' }],
  ['goal without its account', 'goal', 'GoalView', { id: 'g-gone' }],
  ['goal done', 'goal', 'GoalView', { id: 'g-done' }],
  ['goal just done', 'goal', 'GoalView', { id: 'g-done' }, () => { V().GoalView._celebrate = 'g-done'; }],
  ['goal cancelled', 'goal', 'GoalView', { id: 'g-canc' }],
  ['new goal', 'goal-new', 'GoalFlowView'],
  ['new goal, name read', 'goal-new', 'GoalFlowView', {}, typeLine('1200 for ' + P('linegoal') + ' by June 2027')],
  ['new goal, only text', 'goal-new', 'GoalFlowView', {}, typeLine(P('linetext'))],
  ['new goal, Edit box', 'goal-new', 'GoalFlowView', {}, () => { typeLine('1200 for ' + P('linegoal') + ' by June 2027')(); paint(); document.getElementById('gf-edit').click(); }],
  ['edit goal', 'goal-new', 'GoalFlowView', { edit: 'g-act' }],
  ['restart goal', 'goal-new', 'GoalFlowView', { edit: 'g-canc', restart: '1' }],
  ['goal, hostile link', 'goal', 'GoalView', { id: P('hashid') }],
  ['edit, hostile link', 'goal-new', 'GoalFlowView', { edit: P('hashid') }],
  ['insights', 'insights', 'InsightsView'],
  ['history', 'transactions', 'TransactionsView']
];
// Every free text the Goals screens show must have been rendered, escaped.
const REACHED = ['typedgoal', 'typednote', 'filegoal', 'oldgoal', 'goalnote', 'pausegoal', 'gonegoal', 'donegoal', 'cancgoal',
  'linetext', 'linegoal', 'accname', 'savname', 'catname', 'inccat', 'bonusnote'];

describe('Escape guard: Savings Goals (1.5.0 security review)', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    vi.setSystemTime(new Date(2026, 10, 5, 12, 0, 0));
    const w = W();
    document.body.innerHTML = '<div id="app"><div id="router-view"></div><nav id="bottom-nav"></nav><div id="modal-container"></div></div>';
    w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    ['scrollTo', 'scrollBy', 'scrollIntoView'].forEach(k => { global.Element.prototype[k] = function () {}; });
    w.scrollTo = () => {};
    w.HTMLCanvasElement.prototype.getContext = () => null;
    w.Chart = function () { this.destroy = () => {}; this.update = () => {}; this.data = { datasets: [] }; this.options = {}; };
    w.Chart.getChart = () => null;
    w.StackdHydrateIcons = () => {};
    w.lucide = { createIcons() {} };
    w.Router = { navigate() {}, replace() {}, leave() {}, getParams: () => w.__params || {}, handleRouteChange() {}, handleBack() {}, markPrefilled() {} };
    // a handler that throws on a half-torn-down sheet is not a sink
    w.addEventListener('error', (e) => e.preventDefault());
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    restoreSpies = spyHtmlSinks();
    boot();
    S().subscribe(() => paint()); // the render loop of main.js
    snapshot = JSON.stringify(S().state);
  });
  afterAll(() => {
    restoreSpies();
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('ids, icons and colours of a stored or restored goal are cleaned', () => {
    expect(S().getGoals()).toHaveLength(7);
    S().getGoals().forEach(g => {
      [g.id, ...g.plan.map(l => l.id), ...g.plan.flatMap(l => (l.parts || []).map(x => x.id))].forEach(id => expect(id).toMatch(/^[A-Za-z0-9_.:-]{1,64}$/));
      expect(S().GOAL_ICONS).toContain(g.icon);
      if (g.color) expect(S().GOAL_COLORS).toContain(g.color);
    });
    // names every object has are no emoji: the icon stays one of the list
    ['constructor', '__proto__', 'toString', 'hasOwnProperty'].forEach(e => expect(S()._goalIcon(undefined, e)).toBe('goal'));
    expect(S()._goalIcon(undefined, '🚗')).toBe('car');
  });

  // the import refuses such a date (LoanEngine), so only a stored loan could hold it
  it('a loan date is escaped wherever it is printed', () => {
    const D = V()._DebtShared;
    expect(D.fmtDate('2027-01-09')).toBe('09/01/27');
    expect(D.fmtDate('')).toBe('');
    expect(D.fmtDate('20<b>-01-<img src=x>')).toBe('&lt;img src=x&gt;/01/&lt;b&gt;');
  });

  it('every Goals screen, tap and sheet renders seeded text as text', async () => {
    recorded = [];
    const failed = [];
    let sheets = 0;
    for (const [name, active, mod, params, prepare] of SCREENS()) {
      step = name;
      // a screen that crashes would hide its sinks: that fails the guard
      try { await open(active, mod, params, prepare); } catch (e) { failed.push(`${name}: ${e.message}`); continue; }
      if (mod === 'TransactionsView') continue; // its taps are escapeGuard.test.js's
      const n = root().querySelectorAll(TAPPABLE).length;
      for (let i = 0; i < n; i++) {
        step = name;
        await open(active, mod, params, prepare);
        const el = root().querySelectorAll(TAPPABLE)[i];
        if (!el) continue;
        step = `${name} > ${el.id || el.className || el.tagName}`;
        tap(el);
        await flush();
        const layer = document.getElementById('modal-container');
        if (!layer.children.length) continue;
        sheets++;
        const outer = step;
        for (const b of Array.from(layer.querySelectorAll(TAPPABLE)).slice(0, 25)) {
          if (!b.isConnected) continue;
          step = `${outer} > ${b.id || b.className || b.tagName}`;
          tap(b);
          await flush(100);
        }
      }
    }
    // the new-month sheet on Home
    reset();
    step = 'new month';
    V()._GoalMonthSheet.show();
    await flush();
    reset();

    expect(failed).toEqual([]);
    expect(leaks()).toEqual({});
    // the guard is only as good as its reach
    const reached = seen();
    expect(REACHED.filter(f => !reached.has(f))).toEqual([]);
    expect(SCREENS().map(s => s[0]).concat('new month').filter(s => !ran().has(s))).toEqual([]);
    expect(sheets).toBeGreaterThan(10);
    expect([...ran()].some(s => /data-pay|goal-pay/.test(s))).toBe(true); // the payment sheet was crawled
  }, 60000);
});
