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
// opened, never the opening-balance category. "Fixed" = the repeating
// expenses as they are set up today (GL-9); "flexible" = every other expense
// of the window. Money in = repeating or steady income by category (GL-8):
// irregular income never funds a monthly plan.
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
      // 1.5.0 (BUG-241): what is left of a transfer whose other account was
      // deleted is money that only moved, until the user files it somewhere
      !t.goalId && !(t.wasTransfer && !t.categoryId) &&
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

  // 1.5.0 (GL-9, owner 2026-12-21): the repeating entries as they are set up
  // today. A series counts while it still runs (a member dated from next
  // month on, or an armed tail with no end before then), at the amount of its
  // next member (else its latest) turned into a monthly figure. Rows dated in
  // the window that the user logged by hand before setting the series up
  // match it (same type, category and account, amount within ±10 %, at most
  // as many per month as the series has), so they are not counted twice.
  // Transfer series and other currencies never count (the aggregate rule).
  //   [{id, type, categoryId, accountId, amount, perMonth, monthly}]
  _perMonth(frequency, interval) {
    const f = String(frequency || ''), n = Math.max(1, Number(interval) || 1);
    if (/day/.test(f)) return 30.4375 / n;
    if (/week/.test(f)) return 52 / 12 / n;
    if (/year/.test(f)) return 1 / (12 * n);
    return 1 / n;
  },
  _series(state, opts) {
    const S = this._S();
    const today = this._today(opts);
    const next = this._ymAdd(today.slice(0, 7), 1) + '-01';
    const by = new Map();
    (state.transactions || []).forEach(t => {
      const r = t.recurrence;
      if (!r || !r.seriesId || !t.date || t.transferRef) return;
      if (t.type !== 'income' && t.type !== 'expense') return;
      if (t.categoryId === S.SYSTEM_CATEGORY || !S._isPrimaryAccount(t.accountId)) return;
      if (!by.has(r.seriesId)) by.set(r.seriesId, []);
      by.get(r.seriesId).push(t);
    });
    const out = [];
    by.forEach((list, id) => {
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      const armed = list.filter(t => t.recurrence.nextDate).pop();
      const end = armed && armed.recurrence.endDate;
      const runs = list.some(t => t.date >= next) || (armed && (!end || end >= next));
      if (!runs) return;
      const ref = list.find(t => t.date >= today) || list[list.length - 1];
      const r = (armed || ref).recurrence;
      const perMonth = this._perMonth(r.frequency, r.interval);
      const amount = Number(ref.amount) || 0;
      if (!(amount > 0)) return;
      out.push({ id, type: ref.type, categoryId: ref.categoryId || '', accountId: ref.accountId, amount, perMonth, monthly: this._round(amount * perMonth) });
    });
    return out;
  },
  // the window rows a running series stands for (see _series): a Set of rows
  _matched(series, months, by) {
    const out = new Set();
    months.forEach(ym => {
      const rows = (by[ym] || []).filter(t => !t.recurrence);
      series.forEach(x => {
        const tol = x.amount * this.REGULAR_TOLERANCE;
        const cand = rows.filter(t => !out.has(t) && t.type === x.type && (t.categoryId || '') === x.categoryId &&
          t.accountId === x.accountId && Math.abs((Number(t.amount) || 0) - x.amount) <= tol + 0.005)
          .sort((a, b) => Math.abs(a.amount - x.amount) - Math.abs(b.amount - x.amount));
        cand.slice(0, Math.max(1, Math.ceil(x.perMonth - 0.01))).forEach(t => out.add(t));
      });
    });
    return out;
  },

  // 1.5.0 (GL-8, owner 2026-12-21): money in, one row per income category.
  // A category counts when it repeats (a recurring income) or is steady (came
  // in every month of the window within ±10 %: a salary logged by hand); the
  // user can switch any category on or off (prefs.incomeCats), so a steady
  // "Reimbursement" can stay out and a payslip in. Every main-currency
  // account is read; the goal's own account plays no part.
  //   [{categoryId, average, recurring, steady, counted}] biggest first
  //   GL-9: a category's running income series count at their monthly
  //   amount (`repeat`), whenever they started; its other rows (`rest`, past
  //   rows matched to a series left out) count when steady. `extra` = the
  //   part of a counted category that does not (it varies): irregular.
  _sources(months, by, prefs, cur, series, matched) {
    const over = (prefs && prefs.incomeCats) || {};
    const cats = new Map();
    const list = months.length ? months : [cur];
    const entry = c => { if (!cats.has(c)) cats.set(c, { per: {}, repeat: 0 }); return cats.get(c); };
    (series || []).forEach(x => { if (x.type === 'income') entry(x.categoryId).repeat += x.monthly; });
    list.forEach(ym => (by[ym] || []).forEach(t => {
      if (t.type !== 'income' || (matched && matched.has(t))) return;
      // a row of a series that no longer runs is an ordinary row
      if (t.recurrence && (series || []).some(x => x.id === t.recurrence.seriesId)) return;
      const e = entry(t.categoryId || '');
      e.per[ym] = (e.per[ym] || 0) + (Number(t.amount) || 0);
    }));
    const out = [];
    cats.forEach((e, c) => {
      const per = list.map(ym => e.per[ym] || 0);
      const lo = Math.min(...per), hi = Math.max(...per);
      const rest = this._round(per.reduce((a, b) => a + b, 0) / list.length);
      const steady = rest > 0 && months.length >= 2 && lo > 0 && hi / lo <= 1 + this.REGULAR_TOLERANCE;
      const recurring = e.repeat > 0;
      const set = Object.prototype.hasOwnProperty.call(over, c);
      const counted = set ? over[c] === true : (recurring || steady);
      const partial = counted && !set && recurring && !steady && rest > 0;
      const average = this._round(e.repeat + (partial ? 0 : rest));
      if (!(average > 0) && !(rest > 0)) return;
      out.push({ categoryId: c || null, average, recurring, steady, counted, extra: partial ? rest : 0 });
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
    // 1.5.0 (GL-9): fixed = the repeating expenses as set up today
    const series = this._series(state, opts);
    const matched = this._matched(series, k ? months : [today.slice(0, 7)], by);
    const sources = this._sources(months, by, prefs, today.slice(0, 7), series, matched);
    fixed = series.filter(x => x.type === 'expense').reduce((a, x) => a + x.monthly, 0);
    recIncome = series.filter(x => x.type === 'income').reduce((a, x) => a + x.monthly, 0);
    if (k) {
      const isFlex = t => t.type === 'expense' && !t.recurrence && !matched.has(t);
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
      flexible = avg(t => isFlex(t) && !one.has(t));
      regular = this._regular(months, by);
      irregular = this._round(sources.reduce((a, x) => a + (x.counted ? x.extra : x.average), 0));
    } else {
      // no complete month yet: this month so far, flexible scaled to a whole month
      const cur = today.slice(0, 7);
      const list = by[cur] || [];
      const day = Number(today.slice(8, 10));
      const dim = new Date(Number(cur.slice(0, 4)), Number(cur.slice(5, 7)), 0).getDate();
      flexible = this._sum(list, t => t.type === 'expense' && !t.recurrence && !matched.has(t)) * dim / Math.max(1, day);
    }
    const rough = k < this.WINDOW;
    // 1.5.0 (GL-8): money in = the counted categories; a short history only
    // makes the figure rough. The typed figure is used when the user chose it
    // or when nothing counts (a new install, income that varies).
    const seen = this._round(sources.filter(x => x.counted).reduce((a, x) => a + x.average, 0));
    const typedPref = prefs && prefs.income ? prefs.income : null;
    const typed = !!(prefs && prefs.incomeTyped && typedPref) || !(seen > 0);
    const income = typed ? typedPref : seen;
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
      sources,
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
    return this._round((state.goals || []).filter(g => g.status === 'active' && g.id !== exceptId && S.goalCurrency(g) === state.currency).reduce((s, g) => {
      const next = S.goalProgress(g, ym).next;
      return s + (next ? Math.max(0, next.amount - S.goalLinePaid(next)) : 0);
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
  // `skip` = months already paid early: never planned again (1.5.0, BUG-225)
  lines(firstYm, n, monthly, need, skip) {
    const out = [];
    for (let i = 0, ym = firstYm; i < n; ym = this._ymAdd(ym, 1)) {
      if (skip && skip.has(ym)) continue;
      out.push({ ym, amount: monthly });
      i++;
    }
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
    const target = d.kind === 'emergency' ? (d.target > 0 ? this._round(d.target) : Math.round((Number(d.months) || 0) * (ctx.fixed || 0))) : this._round(d.target);
    const need = Math.max(0, this._round(target - base));
    const step = this.step(room);
    let n, monthly, lastYm;
    if (d.kind === 'emergency') {
      monthly = d.monthly > 0 ? d.monthly : Math.max(step, Math.floor((room > 0 ? room : 0) * (1 - this.COMFORT_OK) / step) * step);
      n = need > 0 ? Math.min(this.MAX_MONTHS * 2, Math.ceil(need / monthly)) : 0;
      lastYm = n ? this._ymAdd(d.firstYm, n - 1) : d.firstYm;
    } else {
      lastYm = !d.lastYm || d.lastYm < d.firstYm ? d.firstYm : d.lastYm;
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
    if (S.goalCurrency(goal) !== S.getState().currency) return null; // BUG-229: the typical month is in the main currency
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
    const skip = new Set(goal.plan.filter(l => l.kind === 'month' && l.paid).map(l => l.ym));
    let move = null;
    if (room > 0 && need > 0) {
      for (let k = 1; k <= this.MAX_MONTHS; k++) {
        const m = Math.ceil(need / k);
        if (this.level(m, room) === 'ok') {
          const lines = this.lines(firstYm, k, m, need, skip);
          const lastYm = lines[lines.length - 1].ym;
          if (lastYm !== ahead[n - 1].ym) move = { lastYm, monthly: m, n: k, lines };
          break;
        }
      }
    }
    let lower = null;
    if (room > 0) {
      const a = Math.floor((Math.floor(room * (1 - this.COMFORT_OK)) * n + saved) / step) * step;
      if (a > saved && a < goal.target) {
        const m = Math.ceil((a - saved) / n);
        lower = { target: a, monthly: m, lines: this.lines(firstYm, n, m, this._round(a - saved), skip) };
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
    const S = this._S();
    const prefs = (opts && opts.prefs) || (S.getGoalPrefs ? S.getGoalPrefs() : {});
    // 1.5.0 (GL-8): irregular = income in a category that does not count as money in
    const series = this._series(state, opts);
    const matched = this._matched(series, months.length ? months : [ym], by);
    const counted = new Set(this._sources(months, by, prefs, this._today(opts).slice(0, 7), series, matched).filter(x => x.counted && !x.extra).map(x => x.categoryId || ''));
    const list = (by[ym] || []).filter(t => t.type === 'income' && !t.recurrence && !matched.has(t) && !counted.has(t.categoryId || ''));
    return {
      ym,
      total: this._round(this._sum(list, () => true)),
      rows: list.map(t => ({ id: t.id, date: t.date, amount: Number(t.amount) || 0, categoryId: t.categoryId || null, note: t.comment || '' }))
    };
  },
  // ── 1.5.0 (GL-4, docs/goals-plan.md Phase 4): the goal reader ──────────
  // Goals.read(text, {lang, today, region}) reads one line ("€3,000 for a
  // holiday next summer") on the device into a draft:
  //   {text, lang, amount, kind: 'date'|'emergency', purpose, name, icon,
  //    nameFrom: 'word'|'own'|'text'|null, time: {kind: 'month'|'season'|'none',
  //    lastYm?, options?, season?}}
  // What it cannot read stays null and is asked, never guessed. Words are
  // matched accent- and case-folded; English is always read too (people mix).
  // The word lists are in GW below; docs/goals-words.md is the review copy.

  _fold(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase(); },
  _lang(opts) {
    const l = (opts && opts.lang) || (window.I18n && window.I18n.lang) || 'en';
    return this.GW[l] ? l : 'en';
  },
  // the device region (Q7: seasons follow the hemisphere); 'BR', 'IT', '' …
  region(opts) {
    if (opts && typeof opts.region === 'string') return opts.region;
    try {
      const nav = window.navigator;
      const tags = nav ? [].concat(nav.languages && nav.languages.length ? Array.from(nav.languages) : [], nav.language || []) : [];
      for (const tag of tags) { const r = tag && new Intl.Locale(tag).region; if (r) return r; }
      if (tags[0]) return new Intl.Locale(tags[0]).maximize().region || '';
    } catch (e) { /* no Intl.Locale: northern seasons */ }
    return '';
  },
  SOUTH: ['AR', 'AU', 'BO', 'BR', 'BW', 'CL', 'FJ', 'LS', 'MG', 'MU', 'MZ', 'NA', 'NZ', 'PE', 'PY', 'SZ', 'UY', 'ZA', 'ZM', 'ZW'],

  // word lists, per language; matched folded. names/icons of a purpose come
  // from the dictionaries (goals.purpose.*), never from here
  GW: {
    en: {
      purposes: {
        holiday: ['holiday', 'holidays', 'vacation', 'getaway', 'trip', 'travel', 'honeymoon'],
        car: ['car'], bike: ['bike', 'bicycle', 'motorbike', 'scooter'],
        laptop: ['laptop', 'computer', 'macbook', 'pc'], phone: ['phone', 'iphone', 'smartphone'],
        home: ['house', 'home', 'flat', 'apartment', 'deposit', 'mortgage'], wedding: ['wedding'],
        gifts: ['gift', 'gifts', 'present', 'presents', 'christmas', 'xmas'], course: ['course', 'school', 'study', 'tuition', 'degree'],
        baby: ['baby'], renovation: ['renovation', 'home renovation', 'house renovation', 'kitchen', 'bathroom', 'furniture', 'sofa']
      },
      emergency: ['emergency', 'emergencies', 'rainy day', 'safety net', 'buffer', 'cushion'],
      forCue: ['for', 'towards', 'toward'],
      byCue: ['by', 'in', 'until', 'before', 'for', 'at'],
      within: [/\bin (\d+|a|one|two|three|four|five|six|nine|twelve|eighteen) (month|months|year|years)\b/],
      numberWords: { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, nine: 9, twelve: 12, eighteen: 18 },
      monthUnits: ['month', 'months'], yearUnits: ['year', 'years'],
      thousand: ['k', 'thousand', 'grand'],
      currency: ['eur', 'euro', 'euros', 'usd', 'dollar', 'dollars', 'gbp', 'pound', 'pounds'],
      next: ['next', 'this'],
      seasons: { summer: ['summer'], spring: ['spring'], autumn: ['autumn', 'fall'], winter: ['winter'] },
      nextYear: ['next year'], christmas: ['christmas', 'xmas'],
      skipAfterFor: ['a', 'an', 'the', 'my', 'our', 'some', 'new'],
      ambiguousMonths: ['may', 'march']
    },
    fr: {
      purposes: {
        holiday: ['vacances', 'voyage', 'sejour', 'escapade', 'lune de miel'],
        car: ['voiture', 'auto'], bike: ['velo', 'moto', 'scooter'],
        laptop: ['ordinateur', 'ordi', 'portable', 'macbook', 'pc'], phone: ['telephone', 'smartphone', 'iphone'],
        home: ['maison', 'appartement', 'logement', 'apport', 'immobilier'], wedding: ['mariage'],
        gifts: ['cadeau', 'cadeaux', 'noel'], course: ['formation', 'etudes', 'cours', 'ecole'],
        baby: ['bebe'], renovation: ['travaux', 'renovation', 'cuisine', 'salle de bain', 'meubles', 'canape']
      },
      emergency: ['urgence', 'urgences', 'imprevus', 'coup dur', 'matelas de securite', 'epargne de precaution', 'fonds de secours'],
      forCue: ['pour', 'pour un', 'pour une'],
      byCue: ["d'ici", 'avant', 'en', 'pour', 'jusqu', 'a'],
      within: [/\b(?:dans|d'ici) (\d+|un|une|deux|trois|six|neuf|douze|dix-huit) (mois|an|ans|annee|annees)\b/],
      numberWords: { un: 1, une: 1, deux: 2, trois: 3, six: 6, neuf: 9, douze: 12, 'dix-huit': 18 },
      monthUnits: ['mois'], yearUnits: ['an', 'ans', 'annee', 'annees'],
      thousand: ['k', 'mille'],
      currency: ['eur', 'euro', 'euros'],
      next: ['prochain', 'prochaine', 'cet', 'cette'],
      seasons: { summer: ['ete'], spring: ['printemps'], autumn: ['automne'], winter: ['hiver'] },
      nextYear: ["l'annee prochaine", "l'an prochain", 'annee prochaine', 'an prochain'], christmas: ['noel'],
      skipAfterFor: ['un', 'une', 'le', 'la', 'les', "l'", 'mon', 'ma', 'mes', 'nouveau', 'nouvelle', 'des'],
      ambiguousMonths: []
    },
    it: {
      purposes: {
        holiday: ['vacanza', 'vacanze', 'viaggio', 'ferie', 'luna di miele', 'weekend'],
        car: ['auto', 'macchina', 'automobile'], bike: ['bici', 'bicicletta', 'moto', 'scooter', 'motorino'],
        laptop: ['portatile', 'computer', 'pc', 'macbook'], phone: ['telefono', 'cellulare', 'smartphone', 'iphone'],
        home: ['casa', 'appartamento', 'anticipo', 'mutuo'], wedding: ['matrimonio', 'nozze'],
        gifts: ['regalo', 'regali', 'natale'], course: ['corso', 'studi', 'universita', 'master', 'scuola'],
        baby: ['bambino', 'bebe', 'neonato'], renovation: ['ristrutturazione', 'lavori', 'cucina', 'bagno', 'mobili', 'divano']
      },
      emergency: ['emergenza', 'emergenze', 'imprevisti', 'fondo di emergenza', 'cuscinetto', 'fondo cassa'],
      forCue: ['per', 'per un', 'per una', 'per la', 'per il'],
      byCue: ['entro', 'per', 'a', 'ad', 'in', 'prima di', 'fino a'],
      within: [/\b(?:tra|fra) (\d+|un|uno|una|due|tre|sei|nove|dodici|diciotto) (mese|mesi|anno|anni)\b/],
      numberWords: { un: 1, uno: 1, una: 1, due: 2, tre: 3, sei: 6, nove: 9, dodici: 12, diciotto: 18 },
      monthUnits: ['mese', 'mesi'], yearUnits: ['anno', 'anni'],
      thousand: ['k', 'mila', 'mille'],
      currency: ['eur', 'euro'],
      next: ['prossimo', 'prossima', 'questo', 'questa'],
      seasons: { summer: ['estate'], spring: ['primavera'], autumn: ['autunno'], winter: ['inverno'] },
      nextYear: ["l'anno prossimo", 'anno prossimo', 'il prossimo anno', "l'anno che viene"], christmas: ['natale'],
      skipAfterFor: ['un', 'uno', 'una', 'il', 'lo', 'la', 'i', 'gli', 'le', "l'", 'mio', 'mia', 'nuovo', 'nuova', 'delle', 'dei'],
      ambiguousMonths: []
    },
    es: {
      purposes: {
        holiday: ['vacaciones', 'viaje', 'escapada', 'luna de miel'],
        car: ['coche', 'auto', 'carro'], bike: ['bici', 'bicicleta', 'moto', 'patinete'],
        laptop: ['portatil', 'ordenador', 'computadora', 'pc', 'macbook'], phone: ['telefono', 'movil', 'celular', 'iphone'],
        home: ['casa', 'piso', 'apartamento', 'entrada', 'hipoteca'], wedding: ['boda'],
        gifts: ['regalo', 'regalos', 'navidad'], course: ['curso', 'estudios', 'master', 'universidad', 'escuela'],
        baby: ['bebe'], renovation: ['reforma', 'obras', 'cocina', 'bano', 'muebles', 'sofa']
      },
      emergency: ['emergencia', 'emergencias', 'imprevistos', 'colchon', 'fondo de emergencia'],
      forCue: ['para', 'para un', 'para una', 'para el', 'para la'],
      byCue: ['para', 'en', 'antes de', 'hasta', 'a'],
      within: [/\b(?:en|dentro de) (\d+|un|uno|una|dos|tres|seis|nueve|doce|dieciocho) (mes|meses|ano|anos)\b/],
      numberWords: { un: 1, uno: 1, una: 1, dos: 2, tres: 3, seis: 6, nueve: 9, doce: 12, dieciocho: 18 },
      monthUnits: ['mes', 'meses'], yearUnits: ['ano', 'anos'],
      thousand: ['k', 'mil'],
      currency: ['eur', 'euro', 'euros'],
      next: ['proximo', 'proxima', 'que viene', 'este', 'esta'],
      seasons: { summer: ['verano'], spring: ['primavera'], autumn: ['otono'], winter: ['invierno'] },
      nextYear: ['el ano que viene', 'ano que viene', 'el proximo ano', 'proximo ano'], christmas: ['navidad', 'navidades'],
      skipAfterFor: ['un', 'una', 'el', 'la', 'los', 'las', 'mi', 'mis', 'nuevo', 'nueva', 'unas', 'unos'],
      ambiguousMonths: []
    },
    pt: {
      purposes: {
        holiday: ['ferias', 'viagem', 'escapadinha', 'lua de mel'],
        car: ['carro', 'automovel'], bike: ['bicicleta', 'bike', 'mota', 'moto', 'trotinete'],
        laptop: ['portatil', 'computador', 'notebook', 'pc', 'macbook'], phone: ['telemovel', 'telefone', 'celular', 'iphone'],
        home: ['casa', 'apartamento', 'entrada', 'credito habitacao'], wedding: ['casamento'],
        gifts: ['presente', 'presentes', 'prenda', 'prendas', 'natal'], course: ['curso', 'estudos', 'mestrado', 'universidade', 'escola'],
        baby: ['bebe'], renovation: ['obras', 'remodelacao', 'cozinha', 'casa de banho', 'moveis', 'sofa']
      },
      emergency: ['emergencia', 'emergencias', 'imprevistos', 'fundo de emergencia', 'almofada', 'reserva'],
      forCue: ['para', 'pra', 'para um', 'para uma', 'para o', 'para a'],
      byCue: ['ate', 'em', 'antes de', 'para', 'no', 'na'],
      within: [/\b(?:em|daqui a) (\d+|um|uma|dois|duas|tres|seis|nove|doze|dezoito) (mes|meses|ano|anos)\b/],
      numberWords: { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, seis: 6, nove: 9, doze: 12, dezoito: 18 },
      monthUnits: ['mes', 'meses'], yearUnits: ['ano', 'anos'],
      thousand: ['k', 'mil'],
      currency: ['eur', 'euro', 'euros', 'reais', 'real'],
      next: ['proximo', 'proxima', 'este', 'esta'],
      seasons: { summer: ['verao'], spring: ['primavera'], autumn: ['outono'], winter: ['inverno'] },
      nextYear: ['o proximo ano', 'proximo ano', 'para o ano', 'ano que vem'], christmas: ['natal'],
      skipAfterFor: ['um', 'uma', 'o', 'a', 'os', 'as', 'meu', 'minha', 'novo', 'nova', 'uns', 'umas'],
      ambiguousMonths: []
    }
  },
  // 1.5.0 (GL-8): Lucide icons (Store.GOAL_ICONS), not emoji
  PURPOSE_ICON: { holiday: 'plane', car: 'car', bike: 'bike', laptop: 'laptop', phone: 'smartphone', home: 'home', wedding: 'gem', gifts: 'gift', course: 'graduation-cap', baby: 'baby', renovation: 'paint-bucket', emergency: 'umbrella' },

  // 1.5.0 (GL-8, owner 2026-12-21): the user's own word names the goal
  // ("8000 honeymoon" → "Honeymoon", not "Holiday"), unless it is the purpose's
  // own word ("holiday", "car") — then the purpose's name ("Holiday", "New car").
  // the words typed for the purpose, as typed: the matched word plus the
  // purpose words right after it ("Christmas gifts", "house deposit")
  _ownWords(raw, w, keyWords) {
    const words = raw.split(/\s+/).filter(Boolean);
    const folded = words.map(x => this._fold(x).replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''));
    const want = w.split(' ');
    for (let i = 0; i + want.length <= folded.length; i++) {
      if (want.every((x, j) => folded[i + j] === x)) {
        let end = i + want.length;
        while (end < folded.length && keyWords.indexOf(folded[end]) !== -1) end++;
        const name = words.slice(i, end).map(x => x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).join(' ');
        return { name: name.charAt(0).toUpperCase() + name.slice(1), folded: folded.slice(i, end).join(' ') };
      }
    }
    return null;
  },
  _isPurposeWord(w, standard) {
    const like = (a, b) => { const n = Math.min(a.length, b.length, 5); return n >= 3 && a.slice(0, n) === b.slice(0, n); };
    const sw = this._fold(standard).split(/[^a-z0-9]+/).filter(Boolean);
    return w.split(' ').some(x => sw.some(y => like(x, y)));
  },

  // the language's list for key, plus English, folded
  _gw(lang, key) {
    const out = [];
    [lang, 'en'].forEach((l, i) => {
      if (i === 1 && l === lang) return;
      const v = this.GW[l][key];
      (Array.isArray(v) ? v : []).forEach(w => { const f = typeof w === 'string' ? this._fold(w) : w; if (out.indexOf(f) < 0) out.push(f); });
    });
    return out;
  },
  // month names of a language (Intl), folded: [{full, short}] January first
  _monthNames(lang) {
    this._mn = this._mn || {};
    if (this._mn[lang]) return this._mn[lang];
    const out = [];
    for (let m = 0; m < 12; m++) {
      const d = new Date(2026, m, 15, 12);
      let full = '';
      try { full = new Intl.DateTimeFormat(lang, { month: 'long' }).format(d); } catch (e) { full = ''; }
      full = this._fold(full).replace(/\.$/, '');
      out.push({ full, short: full.slice(0, 3) });
    }
    return (this._mn[lang] = out);
  },
  _esc(w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); },
  _has(t, words) { return words.some(w => new RegExp(`(^|[^a-z0-9])${this._esc(w)}($|[^a-z0-9])`).test(t)); },
  _find(t, words) { // first word found and where
    let best = null;
    words.forEach(w => {
      const m = new RegExp(`(^|[^a-z0-9])(${this._esc(w)})($|[^a-z0-9])`).exec(t);
      if (m && (!best || m.index < best.index || (m.index === best.index && w.length > best.w.length))) best = { w, index: m.index + m[1].length };
    });
    return best;
  },

  // the amount: the first number that is not a count of months/years, a day of
  // a month ("15 Aug"), a year or a model ("iPhone 17"), with "k"/"thousand"/
  // "mila"/"mil" multiplying it. 1.5.0 (BUG-230/231/236): signs and codes of
  // any currency are read by Quick add's own marker ("¤"), and 1900–2100 is a
  // year only where a year can stand.
  _readAmount(raw, lang, today) {
    const QA = window.QuickAdd;
    const marked0 = QA && QA._markMoney ? QA._markMoney(raw) : raw;
    // "3 000" (fr), "3 000" with a no-break space: one number
    const toks = marked0.replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, '$1').split(/\s+/).filter(Boolean);
    const thousand = this._gw(lang, 'thousand');
    const units = this._gw(lang, 'monthUnits').concat(this._gw(lang, 'yearUnits'));
    const currency = this._gw(lang, 'currency');
    const fors = this._gw(lang, 'forCue');
    const thisYear = Number(String(today || this._today()).slice(0, 4));
    const months = [];
    [lang, 'en'].forEach(l => this._monthNames(l).forEach(m => { if (m.full) months.push(m.full, m.short); }));
    const purposes = [];
    [lang, 'en'].forEach(l => Object.values(this.GW[l].purposes || {}).forEach(ws => ws.forEach(w => purposes.push(this._fold(w)))));
    const word = i => this._fold(toks[i] || '').replace(/^[^a-z0-9]+|[,.;:!?]+$/g, '');
    let spare = null;
    for (let i = 0; i < toks.length; i++) {
      const m = /^([€$£¥¤]|r\$)?(\d[\d.,]*)(k)?([€$£¥¤])?[,.;:!?]?$/i.exec(toks[i]);
      if (!m) continue;
      const next = word(i + 1), prev = word(i - 1);
      if (units.indexOf(next) !== -1) continue;
      // a goal is never in thousandths: "5.000" / "3,000" are thousands in every language
      let v = /^\d{1,3}([.,])\d{3}(\1\d{3})*$/.test(m[2]) ? Number(m[2].replace(/[.,]/g, ''))
        : (QA && QA._amount ? QA._amount(m[2]) : Number(String(m[2]).replace(',', '.')));
      if (!(v > 0)) continue;
      const marked = !!(m[1] || m[4] || currency.indexOf(next) !== -1 || currency.indexOf(prev) !== -1);
      let k = !!m[3];
      if (!k && thousand.indexOf(next) !== -1) k = true;
      if (!marked && !k && Number.isInteger(v)) {
        const byMonth = months.indexOf(prev) !== -1 || (/^(de|del|do)$/.test(prev) && months.indexOf(word(i - 2)) !== -1);
        if (v >= 1900 && v <= 2100 && (byMonth || (v >= thisYear && v <= thisYear + 15 && i > 0 && fors.indexOf(next) === -1))) continue; // a year
        if (v <= 31 && (byMonth || months.indexOf(next) !== -1 || (/^(de|di)$/.test(next) && months.indexOf(word(i + 2)) !== -1))) continue; // a day
      }
      if (k) v = v * 1000;
      if (!marked && !k && v < 10) continue; // "in 3", "2 bikes"…
      v = Math.round(v * 100) / 100;
      if (!marked && !k && v < 100 && purposes.indexOf(prev) !== -1) { if (spare == null) spare = v; continue; } // "iPhone 17"
      return v;
    }
    return spare;
  },

  // the time: a month ("by May", "in March 2028"), "in N months", a season
  // (asks which month), "next year", Christmas, or nothing (asks)
  _readTime(t, lang, today, opts) {
    const cur = today.slice(0, 7);
    // 1.5.0 (BUG-236): a month that is over (or this one) can't end a goal: ask
    const month = (lastYm, said) => (lastYm > cur ? { kind: 'month', lastYm, said } : { kind: 'none' });
    const nextOcc = (m, y) => {
      if (y) return `${y}-${String(m + 1).padStart(2, '0')}`;
      const thisYear = `${cur.slice(0, 4)}-${String(m + 1).padStart(2, '0')}`;
      return thisYear > cur ? thisYear : `${Number(cur.slice(0, 4)) + 1}-${String(m + 1).padStart(2, '0')}`;
    };
    // in N months / years
    for (const l of [lang, 'en']) {
      for (const rx of this.GW[l].within) {
        const m = rx.exec(t);
        if (m) {
          const nw = this.GW[l].numberWords;
          const n = /^\d+$/.test(m[1]) ? Number(m[1]) : nw[m[1]];
          const years = this.GW[l].yearUnits.map(w => this._fold(w)).indexOf(m[2]) !== -1;
          if (n > 0) return { kind: 'month', lastYm: this._ymAdd(cur, n * (years ? 12 : 1)), said: 'within' };
        }
      }
    }
    // a month name, with an optional year
    const cues = this._gw(lang, 'byCue');
    const langs = lang === 'en' ? ['en'] : [lang, 'en'];
    for (const l of langs) {
      const names = this._monthNames(l);
      const amb = this.GW[l].ambiguousMonths;
      for (let m = 0; m < 12; m++) {
        const { full, short } = names[m];
        const forms = [full];
        for (const f of forms) {
          if (!f) continue;
          const rx = new RegExp(`(^|[^a-z0-9])(?:(${cues.map(c => this._esc(c)).join('|')})\\s+)?${this._esc(f)}(?:\\s+(?:de\\s+|del\\s+)?(20\\d\\d))?($|[^a-z0-9])`);
          const mm = rx.exec(t);
          if (!mm) continue;
          if (amb.indexOf(f) !== -1 && !mm[2] && !mm[3]) continue; // "may" alone is not May
          return month(nextOcc(m, mm[3] ? Number(mm[3]) : null), 'month');
        }
        // a short form only after a cue: "by Aug", "entro ago"
        if (short && short.length >= 3) {
          const rx = new RegExp(`(^|[^a-z0-9])(?:${cues.map(c => this._esc(c)).join('|')})\\s+${this._esc(short)}\\.?(?:\\s+(20\\d\\d))?($|[^a-z0-9])`);
          const mm = rx.exec(t);
          if (mm) return month(nextOcc(m, mm[2] ? Number(mm[2]) : null), 'month');
        }
      }
    }
    // Christmas: December (next one that is still ahead)
    if (this._has(t, this._gw(lang, 'christmas'))) return { kind: 'month', lastYm: nextOcc(11, null), said: 'christmas' };
    // a season: three months to choose from, in the hemisphere of the device region
    const south = this.SOUTH.indexOf(this.region(opts)) !== -1;
    const START = south ? { summer: 11, autumn: 2, winter: 5, spring: 8 } : { summer: 5, autumn: 8, winter: 11, spring: 2 };
    for (const key of ['summer', 'spring', 'autumn', 'winter']) {
      const words = [];
      [lang, 'en'].forEach(l => (this.GW[l].seasons[key] || []).forEach(w => words.push(this._fold(w))));
      if (!this._has(t, words)) continue;
      const first = nextOcc(START[key], null);
      return { kind: 'season', season: key, options: [first, this._ymAdd(first, 1), this._ymAdd(first, 2)], said: 'season' };
    }
    if (this._has(t, this._gw(lang, 'nextYear'))) return { kind: 'month', lastYm: `${Number(cur.slice(0, 4)) + 1}-12`, said: 'nextYear' };
    return { kind: 'none' };
  },

  // the name when no purpose word matched: the words after "for" up to a time
  // or amount word, as typed (plain text, escaped where shown)
  _readName(raw, t, lang) {
    const fors = this._gw(lang, 'forCue');
    const skip = this._gw(lang, 'skipAfterFor');
    const words = raw.split(/\s+/).filter(Boolean);
    const folded = words.map(w => this._fold(w).replace(/[,.;:!?]+$/, ''));
    const stopAt = new Set(this._gw(lang, 'byCue').concat(this._gw(lang, 'next'), ['next', 'by', 'in', 'within', 'tra', 'fra', 'dans', 'en', 'em', 'daqui']));
    for (let i = 0; i < folded.length; i++) {
      if (fors.indexOf(folded[i]) === -1) continue;
      const out = [];
      for (let j = i + 1; j < folded.length && out.length < 4; j++) {
        if (stopAt.has(folded[j]) || /\d/.test(folded[j])) break;
        if (!out.length && skip.indexOf(folded[j]) !== -1) continue;
        out.push(words[j].replace(/[,.;:!?]+$/, ''));
      }
      if (out.length) {
        const name = out.join(' ');
        return name.charAt(0).toUpperCase() + name.slice(1);
      }
    }
    return null;
  },

  read(text, opts) {
    const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    const lang = this._lang(opts);
    const today = this._today(opts);
    const t = this._fold(raw);
    const I = window.I18n;
    const tr = (k) => (I ? I.t(k) : k);
    const out = { text: raw, lang, amount: null, kind: 'date', purpose: null, name: null, icon: 'goal', nameFrom: null, time: { kind: 'none' } };
    if (!raw) return out;
    out.amount = this._readAmount(raw, lang, today);
    if (this._has(t, this._gw(lang, 'emergency'))) {
      out.kind = 'emergency';
      out.purpose = 'emergency';
      out.name = tr('goals.purpose.emergency');
      out.icon = this.PURPOSE_ICON.emergency;
      out.nameFrom = 'word';
      return out; // no end date: the target is months of fixed costs
    }
    out.time = this._readTime(t, lang, today, opts);
    // purpose: the earliest purpose word in the line wins ("a car for the trip" → car)
    let best = null;
    const keys = Object.keys(this.GW.en.purposes);
    keys.forEach(key => {
      const words = [];
      [lang, 'en'].forEach(l => ((this.GW[l].purposes || {})[key] || []).forEach(w => words.push(this._fold(w))));
      const f = this._find(t, words);
      // the earliest purpose word wins; at the same place the longer phrase ("home renovation")
      if (f && (!best || f.index < best.index || (f.index === best.index && f.w.length > best.len))) best = { key, index: f.index, len: f.w.length, w: f.w };
    });
    if (best) {
      out.purpose = best.key;
      out.icon = this.PURPOSE_ICON[best.key] || 'goal';
      const standard = tr(best.key === 'holiday' && out.time.kind === 'season' && out.time.season === 'summer' ? 'goals.purpose.holidaySummer' : 'goals.purpose.' + best.key);
      const keyWords = [];
      [lang, 'en'].forEach(l => ((this.GW[l].purposes || {})[best.key] || []).forEach(x => keyWords.push(this._fold(x))));
      const run = this._ownWords(raw, best.w, keyWords);
      const own = run && !run.folded.split(' ').every(x => this._isPurposeWord(x, tr('goals.purpose.' + best.key))) ? run.name : null;
      out.name = own ? own.slice(0, 40) : standard;
      out.nameFrom = own ? 'own' : 'word';
    } else {
      const n = this._readName(raw, t, lang);
      if (n) { out.name = n.slice(0, 40); out.nameFrom = 'text'; }
    }
    return out;
  }
};
