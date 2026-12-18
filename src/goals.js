// 1.5.0 (GL-3, docs/goals-plan.md Phase 3): the plan engine for savings goals.
//
// Pure reads over the store's state: nothing here dispatches. The screens
// (Phase 5), Smart Insights and the new-month sheet (Phase 6) ask it for:
//   typical(state)        the typical month: money in, fixed, flexible, one-offs
//   room(state, typ, id)  what is left to save once fixed, flexible and the
//                         other active goals are paid
//   level(monthly, room)  Comfortable / Tight / At risk (decision E14)
//   plan(draft, ctx)      the monthly amount, the lines, the fixes (E16)
//   recheck(goal, state)  the monthly comfort re-check (review round 13)
//   leftover(state)       last month's budget leftover (F17, Q16)
//   irregular(state)      last month's irregular income (review round 3)
//
// The rows that count follow the app-wide aggregate rule: paid rows only, the
// main currency only, no transfer legs, nothing dated before its account
// opened, never the opening-balance category. "Fixed" = rows of a recurring
// series; "flexible" = every other expense. Money in = recurring income only
// (owner, point 7): irregular income never funds a monthly plan.
window.Goals = {
  WINDOW: 3,             // complete months a typical month averages
  REGULAR_TOLERANCE: 0.1, // a non-recurring income within ±10 % every month is "regular" (a salary logged by hand)
  ONE_OFF_FACTOR: 2,     // a single expense over 2× its category's usual month is a one-off…
  ONE_OFF_FLOOR: 0.1,    // …and at least 10 % of the average flexible month
  COMFORT_OK: 0.25,      // ≥ 25 % of the room left: Comfortable
  COMFORT_TIGHT: 0.1,    // 10–25 %: Tight; below: At risk
  MAX_MONTHS: 48,
  RANK: { ok: 0, tight: 1, risk: 2 },

  _S() { return window.Store; },
  _round(v) { return Math.round((Number(v) || 0) * 100) / 100; },
  _ymAdd(ym, n) { return this._S()._goalYmAdd(ym, n); },
  _today(opts) { return (opts && opts.today) || this._S()._todayYMD(); },
  _monthsBetween(a, b) { // whole months from ym a to ym b (b ≥ a)
    return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  },

  // the rows every figure here reads (the aggregate rule above)
  _counted(t, S) {
    return !!t && !!t.date && (t.type === 'income' || t.type === 'expense') && !t.transferRef &&
      t.isPaid !== false && t.categoryId !== S.SYSTEM_CATEGORY &&
      S._isPrimaryAccount(t.accountId) && !S._isTxBeforeOpeningDate(t);
  },
  _byMonth(state) {
    const S = this._S();
    const by = Object.create(null);
    (state.transactions || []).forEach(t => {
      if (!this._counted(t, S)) return;
      const ym = t.date.slice(0, 7);
      (by[ym] = by[ym] || []).push(t);
    });
    return by;
  },
  _sum(list, f) { return (list || []).reduce((s, t) => (f(t) ? s + (Number(t.amount) || 0) : s), 0); },

  // The last WINDOW months that are over and were covered from their first day
  // by an open main-currency account (an account opened mid-month makes the
  // next month the first complete one). Oldest first.
  completeMonths(state, opts) {
    const S = this._S();
    const cur = this._today(opts).slice(0, 7);
    let start = null;
    (state.accounts || []).forEach(a => {
      if (!S._isPrimaryAccount(a.id)) return;
      const d = S.getAccountOpeningDate(a.id);
      if (d && (!start || d < start)) start = d;
    });
    if (!start) (state.transactions || []).forEach(t => { if (t.date && (!start || t.date < start)) start = t.date; });
    if (!start) return [];
    const first = start.slice(8, 10) === '01' ? start.slice(0, 7) : this._ymAdd(start.slice(0, 7), 1);
    const out = [];
    for (let ym = this._ymAdd(cur, -1); ym >= first && out.length < this.WINDOW; ym = this._ymAdd(ym, -1)) out.push(ym);
    return out.reverse();
  },

  // Non-recurring income that came in every month of the window at a steady
  // amount (±10 %): a salary logged by hand. Offered as the typed income; never
  // irregular. [{categoryId, average, since}]
  _regular(months, by) {
    if (months.length < 2) return [];
    const cats = new Set();
    months.forEach(ym => (by[ym] || []).forEach(t => { if (t.type === 'income' && !t.recurrence) cats.add(t.categoryId || ''); }));
    const out = [];
    cats.forEach(c => {
      const per = months.map(ym => this._sum(by[ym], t => t.type === 'income' && !t.recurrence && (t.categoryId || '') === c));
      const lo = Math.min(...per), hi = Math.max(...per);
      if (lo > 0 && hi / lo <= 1 + this.REGULAR_TOLERANCE) {
        out.push({ categoryId: c || null, average: this._round(per.reduce((a, b) => a + b, 0) / per.length), since: months[0] });
      }
    });
    return out.sort((a, b) => b.average - a.average);
  },

  // The typical month (decision E13, owner point 7, E15).
  //   months    the complete months averaged (oldest first)
  //   rough     fewer than WINDOW complete months (the figure is rough, E15)
  //   typed     money in comes from the income the user gave (rough, or no
  //             recurring income at all: a salary logged by hand)
  //   income    money in, or null when it must be asked
  //   fixed, flexible, irregular   monthly averages
  //   oneOffs   the expenses left out of flexible (shown under "Why this number?")
  //   regular   regular non-recurring income (the typed-income suggestion)
  //   suggestion  a figure to offer when income must be typed
  typical(state, opts) {
    const S = this._S();
    const today = this._today(opts);
    const months = this.completeMonths(state, opts);
    const by = this._byMonth(state);
    const k = months.length;
    const prefs = (opts && opts.prefs) || (S.getGoalPrefs ? S.getGoalPrefs() : {});
    let fixed = 0, flexible = 0, recIncome = 0, irregular = 0, oneOffs = [], regular = [];
    if (k) {
      const isFlex = t => t.type === 'expense' && !t.recurrence;
      const flexAvgAll = months.reduce((s, ym) => s + this._sum(by[ym], isFlex), 0) / k;
      if (k >= 2) {
        const catMonth = Object.create(null);
        months.forEach(ym => (by[ym] || []).forEach(t => {
          if (!isFlex(t)) return;
          const c = t.categoryId || '';
          (catMonth[c] = catMonth[c] || Object.create(null))[ym] = (catMonth[c][ym] || 0) + (Number(t.amount) || 0);
        }));
        months.forEach(ym => (by[ym] || []).forEach(t => {
          if (!isFlex(t)) return;
          const c = t.categoryId || '';
          const others = months.filter(m => m !== ym).map(m => catMonth[c][m] || 0);
          const usual = others.reduce((a, b) => a + b, 0) / others.length;
          const amt = Number(t.amount) || 0;
          if (amt > this.ONE_OFF_FACTOR * usual && amt >= this.ONE_OFF_FLOOR * flexAvgAll) oneOffs.push(t);
        }));
      }
      const one = new Set(oneOffs);
      const avg = f => months.reduce((s, ym) => s + this._sum(by[ym], f), 0) / k;
      fixed = avg(t => t.type === 'expense' && !!t.recurrence);
      flexible = avg(t => isFlex(t) && !one.has(t));
      recIncome = avg(t => t.type === 'income' && !!t.recurrence);
      regular = this._regular(months, by);
      const reg = new Set(regular.map(r => r.categoryId || ''));
      irregular = avg(t => t.type === 'income' && !t.recurrence && !reg.has(t.categoryId || ''));
    } else {
      // no complete month yet: this month so far, flexible scaled to a whole month
      const cur = today.slice(0, 7);
      const list = by[cur] || [];
      const day = Number(today.slice(8, 10));
      const dim = new Date(Number(cur.slice(0, 4)), Number(cur.slice(5, 7)), 0).getDate();
      fixed = this._sum(list, t => t.type === 'expense' && !!t.recurrence);
      flexible = this._sum(list, t => t.type === 'expense' && !t.recurrence) * dim / Math.max(1, day);
      recIncome = this._sum(list, t => t.type === 'income' && !!t.recurrence);
    }
    const rough = k < this.WINDOW;
    const typed = rough || !(recIncome > 0);
    const income = typed ? (prefs && prefs.income ? prefs.income : null) : recIncome;
    let suggestion = null;
    if (regular.length) suggestion = regular[0].average;
    else if (recIncome > 0) suggestion = recIncome;
    else {
      const recent = (state.transactions || []).filter(t => this._counted(t, S) && t.type === 'income' && t.date <= today && t.date >= this._ymAdd(today.slice(0, 7), -1) + today.slice(7));
      if (recent.length) suggestion = Math.max(...recent.map(t => Number(t.amount) || 0));
    }
    return {
      months, rough, typed,
      income: income == null ? null : this._round(income),
      fixed: this._round(fixed), flexible: this._round(flexible), irregular: this._round(irregular),
      oneOffs: oneOffs.map(t => ({ id: t.id, date: t.date, amount: Number(t.amount) || 0, categoryId: t.categoryId || null, note: t.comment || '' })),
      regular, suggestion: suggestion == null ? null : this._round(suggestion)
    };
  },

  // What the other active goals take each month: each one's next unpaid month.
  // Paused, finished and cancelled goals take nothing.
  others(state, exceptId, opts) {
    const S = this._S();
    const ym = this._today(opts).slice(0, 7);
    return this._round((state.goals || []).filter(g => g.status === 'active' && g.id !== exceptId).reduce((s, g) => {
      const next = S.goalProgress(g, ym).next;
      return s + (next ? next.amount : 0);
    }, 0));
  },

  // Room to save = money in − fixed − flexible − other goals (null when money in must be asked)
  room(state, typ, exceptId, opts) {
    const t = typ || this.typical(state, opts);
    if (t.income == null) return null;
    return this._round(t.income - t.fixed - t.flexible - this.others(state, exceptId, opts));
  },

  // Comfortable / Tight / At risk: the share of the room still left (E14)
  level(monthly, room) {
    if (!(room > 0)) return 'risk';
    const share = (room - monthly) / room;
    return share >= this.COMFORT_OK ? 'ok' : share >= this.COMFORT_TIGHT ? 'tight' : 'risk';
  },

  // a round step for suggested amounts, whatever the currency: 5, 50, 500…
  step(room) {
    const r = Math.abs(Number(room) || 0);
    if (r < 10) return 1;
    return 5 * Math.pow(10, Math.floor(Math.log10(r)) - 1);
  },

  // monthly lines: n months from firstYm, the last one carrying the rounding
  lines(firstYm, n, monthly, need) {
    const out = [];
    for (let i = 0; i < n; i++) out.push({ ym: this._ymAdd(firstYm, i), amount: monthly });
    if (n) out[n - 1].amount = this._round(need - monthly * (n - 1));
    return out.filter(l => l.amount > 0);
  },

  // The plan for a draft (E16).
  //   draft: {kind: 'date'|'emergency', target?, months?, base (saved already
  //           or the start amount), firstYm, lastYm? (date), monthly? (emergency)}
  //   ctx:   {room, fixed}
  // → {target, need, n, monthly, lastAmount, lastYm, level, left, earliest, lower, lines}
  plan(draft, ctx) {
    const d = draft || {};
    const room = ctx.room;
    const base = this._round(d.base || 0);
    const target = d.kind === 'emergency' ? Math.round((Number(d.months) || 0) * (ctx.fixed || 0)) : this._round(d.target);
    const need = Math.max(0, this._round(target - base));
    const step = this.step(room);
    let n, monthly, lastYm;
    if (d.kind === 'emergency') {
      monthly = d.monthly > 0 ? d.monthly : Math.max(step, Math.floor((room > 0 ? room : 0) * (1 - this.COMFORT_OK) / step) * step);
      n = need > 0 ? Math.min(this.MAX_MONTHS * 2, Math.ceil(need / monthly)) : 0;
      lastYm = n ? this._ymAdd(d.firstYm, n - 1) : d.firstYm;
    } else {
      lastYm = d.lastYm < d.firstYm ? d.firstYm : d.lastYm;
      n = this._monthsBetween(d.firstYm, lastYm) + 1;
      monthly = need > 0 ? Math.ceil(need / n) : 0;
      if (!need) n = 0;
    }
    const level = monthly > 0 ? this.level(monthly, room) : 'ok';
    let earliest = null;
    if (d.kind !== 'emergency' && need > 0 && room > 0) {
      for (let k = 1; k <= this.MAX_MONTHS; k++) {
        if (this.level(Math.ceil(need / k), room) === 'ok') { earliest = this._ymAdd(d.firstYm, k - 1); break; }
      }
    }
    let lower = null;
    if (n > 0 && room > 0) {
      const a = Math.floor((Math.floor(room * (1 - this.COMFORT_OK)) * n + base) / step) * step;
      if (a > base && a < target) lower = a;
    }
    return {
      target, need, n, monthly, lastYm, level,
      left: room == null ? null : this._round(room - monthly),
      lastAmount: n ? this._round(need - monthly * (n - 1)) : 0,
      earliest: earliest && earliest !== lastYm ? earliest : null,
      lower,
      lines: n ? this.lines(d.firstYm, n, monthly, need) : []
    };
  },

  // The monthly comfort re-check: the goal measured again against the latest
  // typical month, room taken without the goal itself. Only active goals with
  // months still to pay. `worse` when the level fell below the one stored at
  // setup. Each fix carries the new unpaid lines for UPDATE_GOAL.
  recheck(goal, state, opts) {
    if (!goal || goal.status !== 'active') return null;
    const S = this._S();
    const ym = this._today(opts).slice(0, 7);
    const ahead = goal.plan.filter(l => l.kind === 'month' && !l.paid && l.ym >= ym);
    if (!ahead.length) return null;
    const typ = (opts && opts.typical) || this.typical(state, opts);
    const room = this.room(state, typ, goal.id, opts);
    if (room == null) return null;
    const monthly = ahead[0].amount;
    const now = this.level(monthly, room);
    const saved = S.goalProgress(goal, ym).saved;
    const need = Math.max(0, this._round(goal.target - saved));
    const firstYm = ahead[0].ym, n = ahead.length;
    const step = this.step(room);
    let move = null;
    if (room > 0 && need > 0) {
      for (let k = 1; k <= this.MAX_MONTHS; k++) {
        const m = Math.ceil(need / k);
        if (this.level(m, room) === 'ok') {
          const lastYm = this._ymAdd(firstYm, k - 1);
          if (lastYm !== ahead[n - 1].ym) move = { lastYm, monthly: m, n: k, lines: this.lines(firstYm, k, m, need) };
          break;
        }
      }
    }
    let lower = null;
    if (room > 0) {
      const a = Math.floor((Math.floor(room * (1 - this.COMFORT_OK)) * n + saved) / step) * step;
      if (a > saved && a < goal.target) {
        const m = Math.ceil((a - saved) / n);
        lower = { target: a, monthly: m, lines: this.lines(firstYm, n, m, this._round(a - saved)) };
      }
    }
    return {
      room, monthly, now, was: goal.level || null,
      worse: !!goal.level && this.RANK[now] > this.RANK[goal.level],
      left: this._round(room - monthly), saved, need, firstYm, lastYm: ahead[n - 1].ym, n, move, lower, typical: typ
    };
  },

  // Last month's budget leftover (F17, Q16): each expense budget's own limit
  // that month (never money a rollover budget carried in) minus what was spent.
  // A month in progress never counts. Offered only when the total is positive.
  leftover(state, opts) {
    const S = this._S();
    const ym = this._ymAdd(this._today(opts).slice(0, 7), -1);
    const cats = Object.create(null);
    (state.categories || []).forEach(c => { cats[c.id] = c; });
    const rows = [];
    (state.budgets || []).forEach(b => {
      if (!b || !b.categoryId || b.categoryId === S.SYSTEM_CATEGORY) return;
      const c = cats[b.categoryId];
      if (c && c.typeHint === 'income') return;
      if (b.startDate && ym < b.startDate) return;
      if (b.endDate && ym > b.endDate) return;
      const limit = S._budgetAmountFor(b, ym);
      if (!(limit > 0)) return;
      const spent = this._round(S._categoryMonthSpend(b.categoryId, ym));
      rows.push({ categoryId: b.categoryId, limit: this._round(limit), spent, diff: this._round(limit - spent) });
    });
    return { ym, rows, total: this._round(rows.reduce((s, r) => s + r.diff, 0)) };
  },

  // Last month's irregular income: non-recurring income that is not regular
  // (a salary logged by hand is regular). Never part of a monthly plan.
  irregular(state, opts) {
    const ym = this._ymAdd(this._today(opts).slice(0, 7), -1);
    const by = this._byMonth(state);
    const months = this.completeMonths(state, opts);
    const reg = new Set(this._regular(months, by).map(r => r.categoryId || ''));
    const list = (by[ym] || []).filter(t => t.type === 'income' && !t.recurrence && !reg.has(t.categoryId || ''));
    return {
      ym,
      total: this._round(this._sum(list, () => true)),
      rows: list.map(t => ({ id: t.id, date: t.date, amount: Number(t.amount) || 0, categoryId: t.categoryId || null, note: t.comment || '' }))
    };
  }
};
