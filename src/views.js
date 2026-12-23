// views.js - Application Views

// --- Generic Helpers ---
// v0.71: escapes a value destined for a double-quoted HTML attribute. Without
// it a note like `Bob's "Big" Loan` truncates at the quote and the remainder is
// parsed as further attributes.
// 1.0.2 (BUG-24): one implementation, I18n.esc. The fallback (the same table)
// only serves a WebView still holding a cached pre-1.0.2 i18n.js, which has no
// I18n.esc: the views keep rendering instead of throwing (U5 review round 1).
function escapeAttr(value) {
  const I = window.I18n;
  if (I && typeof I.esc === 'function') return I.esc(value);
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// v0.99: HTML-escaper for element CONTENT — user-derived text (bank statement
// descriptions, file names) landing in innerHTML. Same table as escapeAttr;
// the distinct name keeps call sites honest about context.
function esc(text) {
  return escapeAttr(text);
}

// 1.0.2 (live-U1-N3): one tag-chip template for the first render and the
// attach-time re-render, which used to drop the remover's <button> and its
// aria-label (screen readers could not name or reach it).
function tagChipHtml(t) {
  return `<span class="tag-chip" data-tag="${escapeAttr(t)}" style="background: var(--bg-surface-sunken); padding: 4px 8px; border-radius: 12px; font-size: 13px; display: inline-flex; align-items: center; gap: 4px;">#${esc(t)} <button type="button" style="cursor: pointer; color: var(--text-tertiary); background: transparent; border: none; padding: 0 4px;" class="remove-tag" aria-label="${escapeAttr(window.I18n.t('form.removeTag', { tag: t }))}">x</button></span>`;
}

// 1.0.1 (BUG-18): shared inline field validation. Replaces the old 1-second
// background flash, which happened off-screen when the field sat above the
// fold (#router-view is the only scroller). The message lands under the field
// (inside its .form-group, else its parent — e.g. #tx-recurrence-end-date has
// no .form-group and the error correctly goes into #tx-recurrence-end-group),
// or right after `opts.after` when given. The field is scrolled into view and
// focused unless `opts.focus === false`. Inline styles on purpose: stylesheets
// carry no ?v= cache-busting. Validation dispatches nothing, so no coalesced
// re-render wipes the message; the next real render replaces the whole form.
function clearFieldError(field) {
  if (!field) return;
  // A direct reference first, so detached DOM (unit tests, a sheet being
  // rebuilt) never stacks duplicates; the id lookup is the fallback.
  const err = field._fieldErrorEl || document.getElementById((field.id || 'field') + '-error');
  if (err && err.parentNode) err.parentNode.removeChild(err);
  field._fieldErrorEl = null;
  field.removeAttribute('aria-invalid');
  field.removeAttribute('aria-describedby');
}

// 1.3.0 (PL-2): an amount field whose currency sign is laid over its left
// edge. A sign can now be a word ('CHF', 'kr', 'Cg.'), so the field's left
// padding is the sign's real width, never less than `estimate` (the old fixed
// value — also what a host that cannot measure, jsdom or a hidden pane, keeps).
function fitAmountSign(input, sign, estimate) {
  if (!input) return;
  let pad = estimate;
  if (sign && typeof sign.getBoundingClientRect === 'function') {
    const box = sign.getBoundingClientRect();
    const host = input.getBoundingClientRect();
    if (box.width > 0) pad = Math.max(estimate, Math.ceil(box.right - host.left + 6));
  }
  input.style.paddingLeft = pad + 'px';
}

function showFieldError(field, message, opts) {
  if (!field) return null;
  const o = opts || {};
  clearFieldError(field);
  const err = document.createElement('div');
  err.className = 'field-error';
  err.id = (field.id || 'field') + '-error';
  err.setAttribute('role', 'alert');
  // The amount sits in .amount-input-group (48px vertical margins): pull the
  // message up under the figure instead of leaving it floating mid-gap.
  err.style.cssText = 'color: var(--color-expense); font-size: var(--text-sm); line-height: 1.4; margin-top: var(--space-2);'
    + (o.after ? ' text-align: center; margin-top: calc(var(--space-12) * -1 + var(--space-2)); margin-bottom: var(--space-6);' : '');
  err.textContent = message;
  if (o.after) o.after.insertAdjacentElement('afterend', err);
  else (field.closest('.form-group') || field.parentElement || document.body).appendChild(err);
  field._fieldErrorEl = err;
  field.setAttribute('aria-invalid', 'true');
  field.setAttribute('aria-describedby', err.id);
  const clear = () => { if (field._fieldErrorEl === err) clearFieldError(field); };
  field.addEventListener('input', clear, { once: true });
  field.addEventListener('change', clear, { once: true });
  if (o.focus !== false) {
    if (typeof field.scrollIntoView === 'function') {
      try { field.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* jsdom / old WebView */ }
    }
    try { field.focus({ preventScroll: true }); } catch (e) { try { field.focus(); } catch (e2) { /* not focusable */ } }
  }
  return err;
}

function clearFieldErrors(root) {
  const scope = root || document;
  scope.querySelectorAll('.field-error').forEach(e => e.remove());
  scope.querySelectorAll('[aria-invalid="true"]').forEach(f => {
    f._fieldErrorEl = null;
    f.removeAttribute('aria-invalid');
    f.removeAttribute('aria-describedby');
  });
}

// 1.0.2 (BUG-87): leave a form (save, delete, close) or a dead-end page
// without leaving its entry under the landing screen (navigate() pushes, so
// Back reopened the form just closed). Router.leave rewrites the entry in
// place and routes in the same pass. Router stubs in unit tests predate
// leave(), hence the navigate() fallback. A navigation helper like
// navigate(), not one of Router's Back helpers.
function leaveTo(path) {
  const R = window.Router;
  if (!R) return;
  if (typeof R.leave === 'function') R.leave(path);
  else R.navigate(path);
}

function createCategoryOptions(categories, selectedId, includeDefaultOption = true) {
  let options = [...categories]
    .sort((a, b) => window.Store.compareAlpha(a, b))
    .map(cat => 
      `<option value="${cat.id}" ${cat.id === selectedId ? 'selected' : ''}>${esc(window.Store.categoryLabel(cat))}</option>` // 1.0.2 (BUG-24); 1.4.0 (OB-2) label
    ).join('');

  if (includeDefaultOption) {
    options = `<option value="" ${!selectedId ? 'selected' : ''}>${window.I18n.t('form.noCategorySelected')}</option>` + options;
  }
  return options;
}

// 1.2.2 (HG-12): the user's account order (alphabetical until moved)
function createAccountOptions(accounts, selectedId) {
  return window.Store.orderedAccounts(accounts)
    .map(acc => 
      `<option value="${acc.id}" ${acc.id === selectedId ? 'selected' : ''}>${esc(acc.name)}</option>` // 1.0.2 (BUG-24)
    ).join('');
}

function captureDraftTxFormState(container) {
  const root = container || document.getElementById('router-view') || document;
  const typeInput = root.querySelector('#tx-type');
  const amountInput = root.querySelector('#tx-amount');
  const accountSelect = root.querySelector('#tx-account');
  const transferToSelect = root.querySelector('#tx-transfer-to');
  const categorySelect = root.querySelector('#tx-category');
  const dateInput = root.querySelector('#tx-date');
  const noteInput = root.querySelector('#tx-comment');
  const togglePaid = root.querySelector('#tx-is-paid');
  const toggleRecurrent = root.querySelector('#tx-is-recurrent');
  const endDateInput = root.querySelector('#tx-recurrence-end-date');
  const intervalInput = root.querySelector('#tx-recurrence-interval');
  const freqInput = root.querySelector('#tx-recurrence-freq');
  const seriesIdInput = root.querySelector('#tx-recurrence-series-id');
  const tagChips = Array.from(root.querySelectorAll('.tag-chip')).map(el => el.dataset.tag);
  const receivedInput = root.querySelector('#tx-received-amount'); // 1.0.2 (BUG-35)
  // 1.2.0 (UX-10): the attachment metas the form holds (files already stored)
  const attachmentsInput = root.querySelector('#tx-attachments-data');
  let attachments;
  if (attachmentsInput) {
    try { attachments = JSON.parse(attachmentsInput.value || '[]'); } catch (e) { attachments = undefined; }
    if (!Array.isArray(attachments)) attachments = undefined;
  }

  if (typeInput || amountInput) {
    window._draftTxFormState = {
      type: typeInput ? typeInput.value : 'expense',
      amount: amountInput ? amountInput.value : '',
      account: accountSelect ? accountSelect.value : '',
      transferTo: transferToSelect ? transferToSelect.value : '',
      category: categorySelect ? categorySelect.value : '',
      date: dateInput ? dateInput.value : '',
      note: noteInput ? noteInput.value : '',
      tags: tagChips,
      isPaid: togglePaid ? togglePaid.checked : true,
      isRecurrent: toggleRecurrent ? toggleRecurrent.checked : false,
      recurrenceEndDate: endDateInput ? endDateInput.value : '',
      recurrenceInterval: intervalInput ? intervalInput.value : '1',
      recurrenceFreq: freqInput ? freqInput.value : 'months',
      recurrenceSeriesId: seriesIdInput ? seriesIdInput.value : '',
      // 1.0.2 (BUG-35): a cross-currency transfer's "Amount received", with
      // the currency it was typed for (data-ccy) — a hidden figure keeps its
      // own currency through the round trip instead of taking the draft To's
      // (D-U8-12).
      receivedAmount: receivedInput ? receivedInput.value : undefined,
      receivedCcy: receivedInput ? (receivedInput.dataset.ccy || '') : '',
      attachments // 1.2.0 (UX-10)
    };
  }
}

// 1.5.0 (BUG-174): a stored day as the language writes it (bank import rows).
function fmtRowDate(ymd) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(ymd || '')) ? new Date(ymd + 'T12:00:00') : null;
  return esc(d && !isNaN(d) ? d.toLocaleDateString(window.Store.getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : String(ymd || ''));
}

window.Views = {
  // -------------------------
  // ANALYTICS VIEW
  // -------------------------
  AnalyticsView: {
    // v0.64 - Shared basis for the hero balance when the selected period extends past
    // today: 'today' clamps everything to the current date, 'end' keeps the projected
    // period-end view. Used by render() and attachEvents() so charts stay consistent.
    _getBalanceModeContext(state) {
      const filters = state.analyticsFilters;
      const activePeriod = filters.period;
      const bounds = window.Store._getPeriodBounds(activePeriod.type, activePeriod.value);
      const rangeStart = activePeriod.type === 'custom' ? activePeriod.start : bounds.start;
      const rangeEnd = activePeriod.type === 'custom' ? activePeriod.end : bounds.end;
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const straddlesToday = rangeStart <= todayStr && rangeEnd > todayStr;
      const balanceMode = straddlesToday ? (state.analyticsBalanceMode || 'today') : 'end';
      const clampToToday = straddlesToday && balanceMode === 'today';
      return {
        filters, activePeriod, bounds, rangeStart, rangeEnd, todayStr, straddlesToday, balanceMode, clampToToday,
        effectiveEnd: clampToToday ? todayStr : rangeEnd,
        effectiveFilters: clampToToday
          ? { ...filters, period: { type: 'custom', start: rangeStart, end: todayStr } }
          : filters,
        chartClampEnd: clampToToday ? todayStr : null
      };
    },

    render(state) {
      const ctx = this._getBalanceModeContext(state);
      const { filters, activePeriod, rangeStart, rangeEnd, todayStr, straddlesToday, balanceMode, clampToToday, effectiveEnd, effectiveFilters } = ctx;
      // 1.2.2 (HG-10 P3) the period pill + context row (was AdvancedFilterBar)
      const filterBarHtml = window.Components.PeriodBar.render('analytics', filters, state);

      const currentBalance = window.Store.getBalanceAtDate(effectiveEnd, filters.accounts);
      const summary = window.Store.computeAnalyticalSummary(effectiveFilters);
      // 1.0.2 (BUG-36): what the totals sum (a mixed selection keeps the base
      // accounts) and the currency they are formatted in.
      const aggSel = window.Store.aggregateSelection(filters.accounts);

      // v0.64 - Future-dated transactions inside the selected period (relative to today)
      const upcoming = rangeEnd > todayStr
        ? window.Store.computeUpcomingImpact(rangeEnd, filters.accounts)
        : { count: 0, net: 0 };
      // The hero is a projection only when it actually includes future transactions
      const isProjected = balanceMode === 'end' && upcoming.count > 0;

      const prevPeriod = window.Store._getPreviousPeriod(activePeriod);
      // v0.64 - In 'today' mode compare like-for-like: clamp the previous period to the
      // same number of elapsed days, so "vs last month" means month-to-date vs month-to-date.
      let prevCompareFilters = { ...filters, period: prevPeriod };
      if (clampToToday) {
        const prevBounds = prevPeriod.type === 'custom'
          ? { start: prevPeriod.start, end: prevPeriod.end }
          : window.Store._getPeriodBounds(prevPeriod.type, prevPeriod.value);
        const elapsedDays = Math.round((new Date(todayStr + 'T00:00:00') - new Date(rangeStart + 'T00:00:00')) / 86400000);
        const prevEndDt = new Date(prevBounds.start + 'T00:00:00');
        prevEndDt.setDate(prevEndDt.getDate() + elapsedDays);
        let prevEndClamped = `${prevEndDt.getFullYear()}-${String(prevEndDt.getMonth() + 1).padStart(2, '0')}-${String(prevEndDt.getDate()).padStart(2, '0')}`;
        if (prevEndClamped > prevBounds.end) prevEndClamped = prevBounds.end;
        prevCompareFilters = { ...filters, period: { type: 'custom', start: prevBounds.start, end: prevEndClamped } };
      }
      const prevSummary = window.Store.computeAnalyticalSummary(prevCompareFilters);
      
      const delta = summary.net;
      const prevNet = prevSummary.net;
      const prevBalance = window.Store.getBalanceAtDate(prevPeriod.type === 'custom' ? prevPeriod.end : window.Store._getPeriodBounds(prevPeriod.type, prevPeriod.value).end, filters.accounts);
      
      // 1.0.1 (BUG-12): when the previous period netted (under a cent of) zero
      // the ratio has no basis — no percentage at all, a neutral '—' pill (the
      // same rule as the savings widget and the dashboard hero). The v1.04 ±100%
      // fallback read '-100.0%' on every 1st of the month, when the like-for-like
      // comparison window is a single, usually empty, day. Sub-cent float
      // baselines (0.1 + 0.2 - 0.3) count as no basis too.
      const hasBasis = Math.round(prevNet * 100) !== 0;
      const pct = hasBasis ? ((delta - prevNet) / Math.abs(prevNet)) * 100 : null;

      // The NET CHANGE tile reports this period's own net flow, so its sign and
      // colour follow `delta` — rounded to cents so float dust never renders a
      // red '-€0.00'.
      const deltaC = Math.round(delta * 100) / 100;
      // 1.3.2 (BUG-221): a zero net reads neutral, never green
      const color = deltaC > 0 ? 'var(--color-income-val)' : (deltaC < 0 ? 'var(--color-expense)' : 'var(--text-primary)');

      // v1.04: the badge reports `pct` — the change AGAINST the previous period —
      // which is a different quantity and can have the opposite sign. Driving the
      // badge's sign from `delta` printed "+-2.5%" whenever net flow was positive
      // but below last period's, because `pct.toFixed` already carries the minus.
      // Sign, arrow and colour all follow `pct` so the pill reads consistently:
      // up and green means better than last period, down and red means worse.
      // 1.0.1 (BUG-09/12): the text is Store.formatPercent (locale decimals,
      // ASCII '-', '—' with no basis); a value that DISPLAYS as zero is never
      // painted as a fall.
      const pctText = window.Store.formatPercent(pct, { digits: 1, signed: true });
      const pctPositive = hasBasis && !pctText.startsWith('-');
      const pctIcon = (pctPositive ? 'trending-up' : 'trending-down');
      const bgColor = !hasBasis ? 'var(--bg-surface-sunken)' : (pctPositive ? 'var(--color-income-bg)' : 'var(--color-expense-bg)');
      const textColor = !hasBasis ? 'var(--text-secondary)' : (pctPositive ? 'var(--color-income-text)' : 'var(--color-expense)');
      const noBasisAttr = hasBasis ? '' : ` title="${window.I18n.t('analytics.noComparison')}" aria-label="${window.I18n.t('analytics.noComparison')}"`;
      
      // 1.2.2 (HG-10 P2) the badge names the window it compares with — the
      // same days last month so far ("vs Oct 1 – 7"), a whole month or year
      // ("vs September 2026"), the window before a custom range — one key for
      // every period (was 'vs last month to date' / 'vs last period'…).
      const deltaLabel = window.I18n.t('analytics.vsPeriod', { label: window.I18n.esc(window.Store.comparisonLabel(prevCompareFilters.period)) });

      const chartData = window.Store.computeNetFlowData(filters, ctx.chartClampEnd);
      const chartHtml = window.Components.NetFlowChart.render(chartData, false, aggSel.currency); // 1.0.2 (BUG-63); 1.2.2 (HG-10 P2) custom ranges have bars

      // v0.93: attachEvents runs right after render in the same synchronous
      // pass and needs the same context + bar-chart series — stash, don't
      // recompute (each computeNetFlowData is a 12-bucket scan).
      this._pass = { ctx, chartData, currency: aggSel.currency };
      // 1.4.0 (CU-2): the figures this render shows, and the ones it replaces
      // when only the Today / period-end switch moved (same period, accounts
      // and currency): attachEvents turns the old into the new.
      const figKey = JSON.stringify([filters.period, filters.accounts || [], aggSel.currency]);
      const last = this._figures;
      this._figures = { key: figKey, mode: balanceMode, hero: currentBalance, net: deltaC, pct, color };
      this._rollFrom = (last && last.key === figKey && last.mode !== balanceMode) ? last : null;

      // 1.5.0 (BUG-207): Income stays on while the period or a filter changes
      const donutType = window.Components.CategoryDonutChart._currentType === 'income' ? 'income' : 'expense';
      const donutData = window.Store.computeCategoryDistribution(effectiveFilters, donutType);
      const donutHtml = window.Components.CategoryDonutChart.render(donutData, donutType, aggSel.currency); // 1.0.2 (BUG-63)

      // v0.61 - Same autosizing as the History summary bar. The hero figure is its own
      // group; the two tiles beneath it share a size with each other.
      // 1.0.2 (BUG-36): formatted in the selection's currency
      const balanceStr = window.Store.formatCurrency(currentBalance, aggSel.currency);
      // 1.0.1 (BUG-12): a real minus on a net outflow (formatCurrency prefixes
      // '-'), '+' only above zero — the History summary convention.
      const deltaStr   = `${deltaC > 0 ? '+' : ''}${window.Store.formatCurrency(deltaC, aggSel.currency)}`;
      const prevStr    = window.Store.formatCurrency(prevBalance, aggSel.currency);

      // Card content width: container inner width less the card's 32px side padding.
      const heroWidth = '(min(600px, 100vw) - 96px)';
      // Each tile: that width less the 12px grid gap, halved, less 16px side padding and
      // a small margin, so the estimate stays under the real width rather than over it.
      const statWidth = '((min(600px, 100vw) - 108px) / 2 - 38px)';

      const heroFontSize = window.Components.fitNumericFontSize([balanceStr], 2.5, 1.4, heroWidth);
      const statFontSize = window.Components.fitNumericFontSize([deltaStr, prevStr], 1.05, 0.65, statWidth);
      const statValueStyle = `font-weight: 700; font-size: ${statFontSize}; white-space: nowrap; font-variant-numeric: tabular-nums;`;

      // 1.2.2 (HG-10 P3) the red "Partial accounts shown" became the accounts
      // chip of the period bar; the other-currency caption (1.0.2 BUG-36: a
      // mixed explicit selection leaves accounts out too) heads the hero card.
      const otherCcyCaptionHtml = aggSel.excluded > 0 // v1.02
        ? `<p class="period-hero-note">${window.I18n.t('common.otherCurrencyExcluded', { count: aggSel.excluded })}</p>`
        : '';

      // v0.64 - Projection caveat + Today/period-end toggle
      const endShortLabel = new Date(rangeEnd + 'T00:00:00').toLocaleDateString(window.Store.getLocale(), { month: 'short', day: 'numeric' });
      const upcomingSign = window.Store.moneySign(upcoming.net, aggSel.currency); // 1.3.2 (BUG-221)
      const upcomingNetStr = `${upcomingSign > 0 ? '+' : (upcomingSign < 0 ? '-' : '')}${window.Store.formatCurrency(Math.abs(upcoming.net), aggSel.currency)}`;
      // 1.4.0 (UN-1, docs/upcoming-note-plan.md): always two lines — the
      // sentence (info icon first), then "Upcoming total: ±amount", the
      // amount never split.
      const upcomingNoteHtml = (upcoming.count > 0 && rangeEnd > todayStr) ? `
            <div class="upcoming-note" id="analytics-upcoming-note">
              <div class="upcoming-note-line"><i data-lucide="info" aria-hidden="true"></i><span>${window.I18n.t(balanceMode === 'end' ? 'analytics.upcomingIncluded' : 'analytics.upcomingExcluded', { count: upcoming.count })}</span></div>
              ${balanceMode === 'end' ? '' : `<div class="upcoming-note-total">${window.I18n.t('analytics.upcomingTotal', { net: `<span class="upcoming-note-amt">${esc(upcomingNetStr)}</span>` })}</div>`}
            </div>` : ''; // 1.4.0 (CU-3): the period-end view's figure already holds the total
      const balanceModeToggleHtml = straddlesToday ? `
            <div style="display: flex; justify-content: center; margin-bottom: var(--space-4);">
              <div class="chart-toggle-group" id="balance-mode-toggle">
                <button class="chart-toggle-btn ${balanceMode === 'today' ? 'active' : ''}" data-mode="today">${window.I18n.t('filter.today')}</button>
                <button class="chart-toggle-btn ${balanceMode === 'end' ? 'active' : ''}" data-mode="end">${endShortLabel}</button>
              </div>
            </div>` : '';

      return `
        <div class="container" style="padding-bottom: 100px;">
          <!-- STICKY HEADER -->
          <div class="history-header-sticky">
            <div class="page-header">
              <h1 class="page-header-title">${window.I18n.t('nav.analytics')}</h1>
              <div class="page-header-actions">${window.Components.PeriodBar.filterButton('analytics', filters, state)}</div>
            </div>
            ${filterBarHtml}
          </div>

          <div class="card card-elevated" style="padding: var(--space-8); text-align: center; border-radius: var(--radius-2xl); margin-top: var(--space-6); position: relative; overflow: hidden;">
            ${otherCcyCaptionHtml}
            <!-- DECORATIVE BACKGROUND GRADIENT -->
            <div style="position: absolute; top: -50px; right: -50px; width: 150px; height: 150px; background: var(--color-primary); opacity: 0.05; border-radius: 30px; filter: blur(40px);"></div>
            
            <p class="section-title" style="margin-bottom: var(--space-1); text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.75rem; opacity: 0.8;">${isProjected ? window.I18n.t('analytics.projectedBalance', { date: endShortLabel }) : (clampToToday ? window.I18n.t('analytics.totalNetBalanceToday') : window.I18n.t('analytics.totalNetBalance'))}</p>
            <h2 style="font-family: var(--font-family-display); font-size: ${heroFontSize}; font-weight: 800; margin-bottom: ${upcomingNoteHtml ? 'var(--space-2)' : 'var(--space-4)'}; color: var(--text-primary); letter-spacing: -0.02em; white-space: nowrap; font-variant-numeric: tabular-nums;" id="analytics-hero-value">${balanceStr}</h2>
            ${upcomingNoteHtml}

            <!-- DYNAMIC DELTA BADGE -->
            <div style="display: inline-flex; align-items: center; gap: var(--space-1); padding: 6px 12px; border-radius: 20px; background: ${bgColor}; color: ${textColor}; font-weight: 700; font-size: 0.85rem; margin-bottom: var(--space-6);">
              ${hasBasis ? `<i data-lucide="${pctIcon}" style="width: 14px; height: 14px;"></i>` : '' /* 1.5.0 (BUG-209): '—' says it alone */}
              <span id="analytics-pct-value"${noBasisAttr}>${pctText}</span>
              <span style="opacity: 0.8; font-weight: 500; margin-left: 2px;">${deltaLabel}</span>
            </div>
            ${balanceModeToggleHtml}
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr)); gap: var(--space-3); margin-top: var(--space-2);">${/* 1.5.0 (BUG-187): one under the other at large text */ ''}
              <div style="display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-1); padding: var(--space-4); background: var(--bg-surface-sunken); border-radius: var(--radius-lg); min-width: 0;">
                <span class="text-secondary" style="font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; opacity: 0.7;">${window.I18n.t('history.netChange')}</span>
                <span id="analytics-net-value" style="${statValueStyle} color: ${color};">${deltaStr}</span>
              </div>
              <div style="display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-1); padding: var(--space-4); background: var(--bg-surface-sunken); border-radius: var(--radius-lg); min-width: 0;">
                <span class="text-secondary" style="font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; opacity: 0.7;">${window.I18n.t('analytics.previous')}</span>
                <span style="${statValueStyle} color: var(--text-primary);">${prevStr}</span>
              </div>
            </div>
          </div>

          ${chartHtml}
          ${donutHtml}
        </div>
      `;
    },
    // 1.2.0 (UX-7): isEntry (main.js render loop) = the first render of an
    // Analytics visit — the one render whose donut sweeps in.
    attachEvents(container, state, isEntry) {
      window.Components.PeriodBar.attachEvents(container, 'analytics'); // 1.2.2 (HG-10 P3)

      // v0.64 - Use the same today/period-end basis as render() so chart interactions match.
      // v0.93: render() stashed both moments ago in this same pass — reuse them.
      const pass = this._pass;
      const ctx = (pass && pass.ctx) || this._getBalanceModeContext(state);
      const filters = ctx.filters;
      const chartData = (pass && pass.chartData !== undefined)
        ? pass.chartData
        : window.Store.computeNetFlowData(filters, ctx.chartClampEnd);
      // 1.0.2 (BUG-63): the charts format in the selection's currency
      const currency = (pass && pass.currency) || window.Store.aggregateSelection(filters.accounts).currency;
      // 1.2.2 (HG-10 P2) a custom range has bars too (it skipped the mount)
      if (chartData && chartData.length) {
        window.Components.NetFlowChart.attachEvents(container, chartData, filters, currency);
      }

      window.Components.CategoryDonutChart.attachEvents(container, ctx.effectiveFilters, currency, { animate: !!isEntry });

      this._rollFigures(container);

      // v0.64 - Today / period-end balance mode toggle
      container.querySelectorAll('#balance-mode-toggle .chart-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.mode;
          if (mode !== ctx.balanceMode) {
            window.Store.dispatch('SET_ANALYTICS_BALANCE_MODE', mode);
          }
        });
      });

      window.StackdHydrateIcons();
    },

    // 1.4.0 (CU-2, docs/balance-switch-plan.md): after a Today / period-end
    // switch the big balance, the Net change and the % pill count from their
    // old values to the new ones; the Net change colour turns with its sign.
    _rollFigures(container) {
      const from = this._rollFrom;
      this._rollFrom = null;
      const to = this._figures;
      const CU = window.Components && window.Components.CountUp;
      if (!from || !to || !CU) return;
      const S = window.Store;
      const ccy = (this._pass && this._pass.currency) || undefined;
      const money = (v) => S.formatCurrency(v, ccy);
      const signed = (v) => { const c = Math.round(v * 100) / 100; return `${c > 0 ? '+' : ''}${S.formatCurrency(c, ccy)}`; };
      const pctFmt = (v) => S.formatPercent(v, { digits: 1, signed: true });
      const go = (id, a, b, format) => {
        if (a === null || b === null || a === undefined || b === undefined) return;
        CU.run(container.querySelector('#' + id), { from: a, to: b, format });
      };
      go('analytics-hero-value', from.hero, to.hero, money);
      go('analytics-net-value', from.net, to.net, signed);
      go('analytics-pct-value', from.pct, to.pct, pctFmt);
      const net = container.querySelector('#analytics-net-value');
      if (net && from.color !== to.color && !CU.reduced()) {
        net.style.transition = 'none';
        net.style.color = from.color;
        void net.offsetWidth;
        net.style.transition = `color ${CU.MS}ms ease`;
        net.style.color = to.color;
      }
    },

    // v0.80: the bar chart and donut are tracked on their components; release
    // them when leaving Analytics so no detached-canvas instance lingers.
    destroy() {
      const nf = window.Components && window.Components.NetFlowChart;
      if (nf && nf._chartInstance) {
        try { nf._chartInstance.destroy(); } catch (e) { /* already gone */ }
        nf._chartInstance = null;
      }
      const donut = window.Components && window.Components.CategoryDonutChart;
      if (donut && typeof donut.dropFocus === 'function') donut.dropFocus(); // 1.2.2 (HG-8 P2)
      if (donut) donut._currentType = 'expense'; // 1.5.0 (BUG-207): each visit opens on Expenses
      // 1.3.2 (AB-4): the category rows' scroll / tap-outside listeners
      const rv = document.getElementById('router-view');
      if (rv && rv._donutRowsOff) { rv._donutRowsOff(); rv._donutRowsOff = null; }
      const sheet = document.getElementById('tx-list-sheet');
      if (sheet) sheet.remove();
      if (donut && donut._chartInstance) {
        try { donut._chartInstance.destroy(); } catch (e) { /* already gone */ }
        donut._chartInstance = null;
      }
    }
  },

  // -------------------------
  // DASHBOARD VIEW (Phase 6)
  // -------------------------
  DashboardView: {
    // 1.2.0 (UX-1/UX-3): session-only view state. `_range` = the Home curve's
    // range chip (default 1Y; survives re-renders and navigation, reset only
    // by an app restart — the saved expandedGraphFilters.interval drives the
    // expanded sheet only, Decision 3). `_pane` = the pager's visible pane
    // (0 curve, 1 monthly net), kept across same-view re-renders and reset
    // when Home is left (destroy).
    RANGES: ['1w', '1m', '6m', 'ytd', '1y', 'max'],
    _range: '1y',
    _pane: 0,

    // 1.2.0 (UX-1): the graph inputs every pass shares. The curve sums the
    // explicit base-account list ([] saved = the primary-currency accounts);
    // pane 2 gets the SAVED list, where [] keeps its "every base account"
    // meaning for computeNetFlowData (BUG-36).
    _graphInputs(state) {
      const savedFilters = state.expandedGraphFilters || { interval: 'monthly', accounts: [], categories: [] };
      const savedAccounts = savedFilters.accounts || [];
      const selectedAccountIds = savedAccounts.length > 0
        ? savedAccounts
        : window.Store.primaryAccountIds(); // v1.02: default aggregate = primary-currency accounts only
      const selectedCategoryIds = savedFilters.categories || [];
      const range = this.RANGES.includes(this._range) ? this._range : '1y';
      return {
        savedFilters, savedAccounts, selectedAccountIds, selectedCategoryIds, range,
        key: `${range}|${selectedAccountIds.join(',')}|${selectedCategoryIds.join(',')}|${savedAccounts.join(',')}`
      };
    },

    _netBuckets(inp) {
      return window.Store.computeNetFlowData({
        period: { type: 'month', value: window.Store._todayYMD(), start: '', end: '' },
        types: [],
        accounts: inp.savedAccounts,
        categories: inp.selectedCategoryIds,
        sortOrder: 'desc'
      }) || []; // EOM buckets (no clampEnd) — Decision 4, 'End of month' caption
    },

    render(state) {
      const inp = this._graphInputs(state);
      const { savedAccounts, selectedAccountIds, selectedCategoryIds, range } = inp;
      // 1.0.2 (BUG-36): what the header total sums and its currency. A saved
      // list equal to the base accounts reads as the default view (caption).
      const aggSel = window.Store.aggregateSelection(window.Store.isPrimarySelection(savedAccounts) ? [] : savedAccounts);

      // v0.93 / 1.2.0 (UX-1/UX-3): attachEvents needs these exact series for
      // both charts and runs in the same synchronous pass — stash them.
      const series = window.Store.computeBalanceSeries({
        range,
        accountIds: selectedAccountIds,
        categoryIds: selectedCategoryIds
      });
      const netBuckets = this._netBuckets(inp);
      this._passGraph = { key: inp.key, series, netBuckets };
      const points = (series && series.points) ? series.points : [];
      // every range ends on today, so the total is today's balance
      const globalBalance = points.length > 0 ? points[points.length - 1].balance : 0;
      const formattedBalance = window.Store.formatCurrency(globalBalance, aggSel.currency); // 1.0.2 (BUG-36)
      // 1.2.2 (HG-4): hidden balances — every amount below formats masked
      // (Store.isMoneyMasked); the pill on top opens the Show / Done sheet.
      const hidden = window.Store.isMoneyMasked();

      let walletsHtml = `
        <div class="wallets-scroll-wrapper">
          ${(() => {
            // v0.93: one balance per account, computed before the sort — the
            // comparator used to recompute full-scan balances O(A·logA) times.
            const balancesById = {};
            state.accounts.forEach(acc => { balancesById[acc.id] = window.Store.getAccountBalance(acc.id); });
            // 1.2.2 (HG-12, D1): the user's order (alphabetical until moved);
            // a long press drags a tile. No DEFAULT chip (D2).
            const sortedAccounts = window.Store.orderedAccounts();

              return sortedAccounts.map(acc => {
                const balance = balancesById[acc.id];
                const formattedBal = window.Store.formatCurrency(balance, acc.currency); // v1.02
                const balSign = window.Store.moneySign(balance, acc.currency); // 1.3.2 (BUG-221): signs follow what is shown (Store.moneySign)
                const balColor = balSign > 0 ? 'var(--color-income)' : (balSign < 0 ? 'var(--color-expense)' : 'var(--text-primary)');
                const balClass = balSign > 0 ? 'text-income' : (balSign < 0 ? 'text-expense' : '');

                return `
                  <div class="wallet-card touch-target" data-id="${acc.id}" style="--acc-color: ${escapeAttr(acc.color)};">
                    <div class="wallet-card-accent-bar"></div>

                    <div class="wallet-card-header">
                      <div class="wallet-card-icon-box" style="color: ${escapeAttr(acc.color)};">
                        <i data-lucide="${acc.icon || 'wallet'}" style="width: 20px; height: 20px;"></i>
                      </div>
                      <div class="account-edit-trigger touch-target" data-id="${acc.id}" style="width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; opacity: 0.8;" aria-label="${window.I18n.t('common.editAccount')}">
                        <i data-lucide="more-horizontal" style="width: 18px; height: 18px;"></i>
                      </div>
                    </div>

                    <div class="wallet-card-info">
                      <div class="wallet-card-type">${!acc.type || window.Store.ACCOUNT_TYPES.includes(acc.type) ? window.Store.accountTypeLabel(acc.type) : esc(acc.type)}</div>
                      <div class="wallet-card-name">${esc(acc.name)}</div>
                      <div class="wallet-card-balance ${balClass}" style="color: ${balColor}; font-size: ${window.Components.fitNumericFontSize([formattedBal], 1.2, 0.7, 'clamp(120px, 42vw - 34px, 156px)') /* 1.5.0 (BUG-93/206) */};">${formattedBal}</div>
                    </div>
                  </div>
                `;
              }).join('');
          })()}
          <div class="btn-add-wallet-card touch-target" id="btn-dashboard-add-wallet">
            <i data-lucide="plus" style="width: 24px; height: 24px;"></i>
            <span style="font-size: 11px; font-weight: 700; text-transform: uppercase;">${window.I18n.t('dash.addWallet')}</span>
          </div>
        </div>
      `;

      // Calculate MoM % variations (as of today and as of EOM)
      const forecast = window.Store.computeBalanceForecast(selectedAccountIds);
      
      const _fmtVariation = (absVal, pct) => {
        if (pct === null || pct === undefined || absVal === null || absVal === undefined) {
          return { abs: '—', pct: '', color: 'var(--text-tertiary)' };
        }
        let color;
        if (absVal > 0 || pct > 0) color = 'var(--color-income-val)';
        else if (absVal < 0 || pct < 0) color = 'var(--color-expense)';
        else color = 'var(--text-primary)';

        const formattedAbs = window.Store.formatCurrency(absVal, aggSel.currency); // 1.0.2 (BUG-36)
        const signedAbs = absVal > 0 ? `+${formattedAbs}` : formattedAbs;
        const signedPct = window.Store.formatPercent(pct, { digits: 1, signed: true }); // 1.0.1 (BUG-09)

        return { abs: signedAbs, pct: window.I18n.t('dash.vsStartOfMonth', { pct: signedPct }), color };
      };
      
      const todayVar = _fmtVariation(forecast.todayAbsDiff, forecast.todayVariation);
      const eomVar = _fmtVariation(forecast.eomAbsDiff, forecast.eomVariation);
      
      // v0.72 Phase 5: the Recent Activities section moved into the widget area
      // (the 'latest' widget, seeded on upgrade for never-configured users).

      // 1.2.0 (UX-1): only an account/category subset is a "filtered view" on
      // Home now — the saved interval is the expanded sheet's business, and
      // the label names the range chip on screen.
      const hasCustomFilters =
        (savedAccounts.length > 0 && savedAccounts.length < state.accounts.length) ||
        selectedCategoryIds.length > 0;
      const intervalLabel = window.I18n.t('dash.range.' + range);
      const pane = this._pane === 1 ? 1 : 0;
      const rangeChips = this.RANGES.map(r => `
                <button type="button" class="chart-toggle-btn hit-target${r === range ? ' active' : ''}" data-range="${r}" aria-pressed="${r === range ? 'true' : 'false'}">${window.I18n.t('dash.range.' + r)}</button>`).join('');
      const pagerDot = (i, labelKey) =>
        `<button type="button" class="home-pager-dot${pane === i ? ' is-active' : ''}" data-pane="${i}" aria-pressed="${pane === i ? 'true' : 'false'}" aria-label="${window.I18n.t(labelKey)}"></button>`;

      return `
        <div class="container" style="padding-top: ${hidden ? 'var(--space-4)' : 'var(--space-8)'}; padding-bottom: 100px;">
          ${hidden ? `<div class="privacy-pill-row">
            <button type="button" class="privacy-pill" id="privacy-pill" aria-haspopup="dialog">
              <span class="privacy-pill-icon" aria-hidden="true"><i data-lucide="eye-off"></i></span>
              <span>${window.I18n.t('privacy.pill')}</span>
            </button>
          </div>` : ''}
          <div class="dash-head" id="dash-head" style="margin-bottom: var(--space-8);">
            <p class="section-title">${window.I18n.t('dash.totalBalance')}</p>
            <h1 class="header-title" id="dash-total" style="margin: 0 0 var(--space-3);">${formattedBalance}</h1>
            ${aggSel.excluded > 0 // v1.02: honest totals; 1.0.2 (BUG-36): a saved mixed selection too
              ? `<p style="margin: 0 0 var(--space-2); font-size: var(--text-xs); color: var(--text-tertiary);">${window.I18n.t('common.otherCurrencyExcluded', { count: aggSel.excluded })}</p>`
              : ''}
            <div style="display: flex; gap: var(--space-4); align-items: center; flex-wrap: wrap;">
              <div class="dash-var-today" style="display: flex; flex-direction: column; gap: 1px;">
                <span class="dash-var-abs" style="font-family: var(--font-family-display); font-size: var(--text-sm); font-weight: 700; color: ${todayVar.color};">${todayVar.abs}</span>
                <span class="dash-var-pct" style="font-family: var(--font-family-display); font-size: var(--text-sm); font-weight: 700; color: ${todayVar.color};"${todayVar.pct ? '' : ' hidden'}>${todayVar.pct}</span>
                <span class="dash-var-cap" style="font-size: var(--text-xs); color: var(--text-tertiary); font-weight: 500;">${window.I18n.t('dash.asOfToday')}</span>
              </div>
              <div class="dash-head-divider" style="width: 1px; align-self: stretch; background: var(--color-border); flex-shrink: 0;"></div>
              <div class="dash-var-eom" style="display: flex; flex-direction: column; gap: 1px;">
                <span style="font-family: var(--font-family-display); font-size: var(--text-sm); font-weight: 700; color: ${eomVar.color};">${eomVar.abs}</span>
                ${eomVar.pct ? `<span style="font-family: var(--font-family-display); font-size: var(--text-sm); font-weight: 700; color: ${eomVar.color};">${eomVar.pct}</span>` : ''}
                <span style="font-size: var(--text-xs); color: var(--text-tertiary); font-weight: 500;">${window.I18n.t('dash.projectedEom')}</span>
              </div>
            </div>
          </div>
          
          ${hasCustomFilters ? `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--space-2);">
              <span id="dash-filtered-label" style="font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; color: var(--color-primary); letter-spacing: 0.05em;">
                ${window.I18n.t('dash.filteredView', { interval: intervalLabel })}
              </span>
              <button id="btn-reset-graph-filters" style="background: none; border: none; font-size: 0.75rem; font-weight: 700; color: var(--color-expense, #ef4444); cursor: pointer; display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 6px;" aria-label="${window.I18n.t('dash.resetViewAria')}">
                <i data-lucide="rotate-ccw" style="width: 14px; height: 14px;"></i>
                <span>${window.I18n.t('dash.resetView')}</span>
              </button>
            </div>
          ` : ''}

          <!-- 1.2.0 (UX-1/UX-3): two-pane pager — the balance curve with its
               range chips, then the monthly net bars (End of month). -->
          <div class="home-pager" id="home-pager" data-horizontal-scroll>
            <section class="home-pane" data-pane="0">
              <div class="home-range-chips chart-toggle-group" role="group" aria-label="${window.I18n.t('dash.rangeAria')}">${rangeChips}
              </div>
              <div id="chart-card-container" style="height: 160px; position: relative; cursor: pointer;" title="${window.I18n.t('dash.expandGraphTitle')}" role="button" aria-label="${window.I18n.t('dash.expandGraphAria')}">
                <canvas id="balanceChart"></canvas>
                <div class="home-scrub-zone" id="balance-scrub-zone" aria-hidden="true"></div>
              </div>
            </section>
            <section class="home-pane" data-pane="1" id="netflow-pane" role="button" aria-label="${window.I18n.t('dash.paneNetAria')}">
              <div class="home-pane-head">
                <span class="section-title">${window.I18n.t('dash.monthlyNet')}</span>
                <span class="widget-card-caption">${window.I18n.t('widget.eomCaption')}</span>
              </div>
              <div class="home-netflow-wrap" style="height: 160px; position: relative;">
                <canvas id="netflowChart"></canvas>
                <div class="home-scrub-zone" id="netflow-scrub-zone" aria-hidden="true"></div>
              </div>
            </section>
          </div>
          <div class="home-pager-dots" role="group" aria-label="${window.I18n.t('dash.pagerAria')}">
            ${pagerDot(0, 'dash.paneBalanceAria')}
            ${pagerDot(1, 'dash.paneNetAria')}
          </div>
          
          <div style="margin-top: var(--space-8);">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--space-1);">
              <p class="section-title" style="margin-bottom: 0;">${window.I18n.t('dash.wallets')}</p>
            </div>
            ${walletsHtml}
          </div>

          ${window.Widgets ? window.Widgets.renderSection(state) : ''}
        </div>
      `;
    },
    attachEvents(container, state, isEntry) {
      window.StackdHydrateIcons();

      // 1.2.2 (HG-7): Smart Insights left Home for their own page (#insights).

      // v0.72: home widget area (replaced the static Financial Milestone card)
      // 1.2.0 (UX-7): isEntry (main.js render loop) tells the widgets this is
      // the first pass after navigation, so ring charts may play their sweep.
      if (window.Widgets) window.Widgets.attachSection(container, state, { isEntry: !!isEntry });

      // 1.2.2 (HG-12): the tile row keeps its sideways scroll across
      // re-renders (a drop re-renders Home), and a long press drags a tile
      this._wireTileDrag(container, isEntry);

      // Wallet Card Interactions
      container.querySelectorAll('.wallet-card').forEach(card => {
        card.addEventListener('click', (e) => {
          // If sub-controls (3-dots) were clicked, don't navigate to history
          if (e.target.closest('.account-edit-trigger')) return;
          // 1.2.2 (HG-12): the click that ends a long press / drag
          if (this._swallowTileClick && e.detail !== 0) { this._swallowTileClick = false; return; }
          
          const id = card.dataset.id;
          // Navigate with account param — the router resets History filters to
          // defaults + this account (v0.94 replace semantics). The old
          // SET_PERIOD_TYPE dispatch here wrote activePeriod, which History
          // never reads — pure wasted render.
          window.Router.navigate(`#transactions?account=${id}`);
        });
      });

      container.querySelectorAll('.account-edit-trigger').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.dataset.id;
          window.Router.navigate(`#edit-account?id=${id}`);
        });
      });

      const btnDashboardAddWallet = container.querySelector('#btn-dashboard-add-wallet');
      if (btnDashboardAddWallet) {
        btnDashboardAddWallet.addEventListener('click', () => {
          window.Router.navigate('#edit-account');
        });
      }

      // Expand Chart Modal Interaction
      const chartContainer = container.querySelector('#chart-card-container');
      if (chartContainer) {
        chartContainer.addEventListener('click', () => {
          if (window.Components && window.Components.ExpandedGraphModal) {
            window.Components.ExpandedGraphModal.show(state);
          }
        });
      }

      // Reset Graph Filters button
      const resetGraphBtn = container.querySelector('#btn-reset-graph-filters');
      if (resetGraphBtn) {
        resetGraphBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.Store.dispatch('RESET_EXPANDED_GRAPH_FILTERS');
        });
      }

      // 1.2.0 (UX-1): range chips. A tap rebuilds ONLY the balance chart —
      // no dispatch (a dispatch would re-render the whole dashboard).
      container.querySelectorAll('.home-range-chips [data-range]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const r = btn.dataset.range;
          if (!this.RANGES.includes(r) || r === this._range) return;
          this._range = r;
          container.querySelectorAll('.home-range-chips [data-range]').forEach(b => {
            const on = b.dataset.range === r;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          const label = container.querySelector('#dash-filtered-label');
          if (label) label.textContent = window.I18n.t('dash.filteredView', { interval: window.I18n.t('dash.range.' + r) });
          this._mountBalanceChart(container, state);
        });
      });

      // 1.2.0 (UX-3): pane 2 opens Analytics
      const netflowPane = container.querySelector('#netflow-pane');
      if (netflowPane) {
        netflowPane.addEventListener('click', () => window.Router.navigate('#analytics'));
      }

      // 1.2.0 (UX-3): the pager. Every dispatch replaces this DOM, so the
      // visible pane is restored synchronously (no smooth scroll) BEFORE the
      // charts mount; a pane change is view state only, never a dispatch.
      this._wirePager(container);

      // 1.2.2 (HG-1): drag-to-read on both graphs (header / pane-head readout)
      this._wireScrubs(container);

      // 1.2.2 (HG-4): hidden balances — the pill's sheet, and shake to flip
      this._wirePrivacy(container);

      // 1.5.0 (GL-6): once a month, the goals checked again
      if (window.Views._GoalMonthSheet) window.Views._GoalMonthSheet.arm();

      if (!container.querySelector('#balanceChart')) return;
      if (!window.Chart) {
        console.error('DashboardView: window.Chart is NOT available.');
        return;
      }
      this._mountBalanceChart(container, state);
      this._mountNetflowChart(container, state);
    },

    _wirePager(container) {
      if (this._paneTimer) { clearTimeout(this._paneTimer); this._paneTimer = null; }
      const pager = container.querySelector('#home-pager');
      if (!pager) return;
      const dots = container.querySelectorAll('.home-pager-dot');
      const sync = (idx) => {
        this._pane = idx;
        dots.forEach(d => {
          const on = Number(d.dataset.pane) === idx;
          d.classList.toggle('is-active', on);
          d.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      };
      if (this._pane) pager.scrollLeft = this._pane * pager.clientWidth;
      sync(this._pane === 1 ? 1 : 0);

      pager.addEventListener('scroll', () => {
        if (this._paneTimer) clearTimeout(this._paneTimer);
        this._paneTimer = setTimeout(() => {
          this._paneTimer = null;
          // a re-render inside the debounce detached this pager: its
          // scrollLeft no longer means anything
          if (pager.isConnected === false) return;
          const w = pager.clientWidth;
          if (!w) return;
          sync(Math.max(0, Math.min(1, Math.round(pager.scrollLeft / w))));
        }, 80);
      }, { passive: true });

      dots.forEach(dot => {
        dot.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(dot.dataset.pane) === 1 ? 1 : 0;
          const reduce = typeof window.matchMedia === 'function' &&
            !!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          const left = idx * pager.clientWidth;
          if (typeof pager.scrollTo === 'function') {
            pager.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' });
          } else {
            pager.scrollLeft = left;
          }
          sync(idx);
        });
      });
    },

    // 1.2.2 (HG-1): drag-to-read. Each graph has a .home-scrub-zone laid over
    // its PLOT AREA only (placed by _scrubPlugin after every layout), so a
    // swipe on the range chips, the axis labels, the pane head or the
    // gutters still pages the pager, while a sideways drag on the plot reads
    // values instead. The zone carries touch-action: pan-y and, once a drag
    // is locked sideways, cancels its touchmoves — belt and braces, so
    // neither WebKit nor Chrome hands the drag to the pager. A drag that
    // starts up/down scrolls the page as before; a press held still for
    // HOLD_MS reads the point under the finger; a plain tap is left alone
    // (the curve's click still opens the expanded sheet, the bars' opens
    // Analytics). A mouse reads on hover. Callbacks get (…, isTouch).
    SCRUB_HOLD_MS: 280,
    SCRUB_SLOP: 6,

    _wireScrub(zone, { indexAt, onStart, onIndex, onEnd }) {
      if (!zone) return;
      let touch = null; // { x0, y0, x, mode: null | 'scrub' | 'scroll', hold }
      let scrubbing = false;
      let byTouch = false;
      let lastIdx = -1;
      let suppressUntil = 0;
      let lastTouchAt = 0;

      const move = (clientX) => {
        if (!scrubbing || !zone.isConnected) return;
        const idx = indexAt(clientX);
        if (idx === null || idx === undefined || idx === lastIdx) return;
        lastIdx = idx;
        onIndex(idx, byTouch);
      };
      const begin = (clientX, isTouch) => {
        if (scrubbing || !zone.isConnected) return;
        scrubbing = true;
        byTouch = isTouch;
        lastIdx = -1;
        onStart(isTouch);
        move(clientX);
      };
      const end = () => {
        if (!scrubbing) return;
        scrubbing = false;
        lastIdx = -1;
        onEnd(byTouch, zone.isConnected);
      };
      const finishTouch = () => {
        lastTouchAt = Date.now();
        if (!touch) return;
        clearTimeout(touch.hold);
        // a held or dragged press must not also count as a tap
        if (touch.mode === 'scrub') suppressUntil = Date.now() + 600;
        touch = null;
        end();
      };

      zone.addEventListener('touchstart', (e) => {
        lastTouchAt = Date.now();
        if (!e.touches || e.touches.length !== 1) { finishTouch(); return; }
        const p = e.touches[0];
        touch = { x0: p.clientX, y0: p.clientY, x: p.clientX, mode: null, hold: null };
        const t = touch;
        t.hold = setTimeout(() => {
          if (touch !== t || t.mode) return;
          t.mode = 'scrub';
          begin(t.x, true);
        }, this.SCRUB_HOLD_MS);
      }, { passive: true });

      zone.addEventListener('touchmove', (e) => {
        lastTouchAt = Date.now();
        if (!touch || !e.touches || !e.touches[0]) return;
        const p = e.touches[0];
        touch.x = p.clientX;
        if (!touch.mode) {
          const dx = Math.abs(p.clientX - touch.x0);
          const dy = Math.abs(p.clientY - touch.y0);
          if (dx < this.SCRUB_SLOP && dy < this.SCRUB_SLOP) return;
          clearTimeout(touch.hold);
          touch.mode = dx > dy ? 'scrub' : 'scroll';
          if (touch.mode === 'scrub') begin(p.clientX, true);
        }
        if (touch.mode === 'scrub') {
          if (e.cancelable) e.preventDefault();
          move(p.clientX);
        }
      }, { passive: false });

      zone.addEventListener('touchend', finishTouch, { passive: true });
      zone.addEventListener('touchcancel', finishTouch, { passive: true });

      // Mouse: read on hover. Compatibility mouse events after a tap carry
      // no pointerType 'mouse', and a recent touch rules them out anyway.
      zone.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse' || touch || Date.now() - lastTouchAt < 800) return;
        if (!scrubbing) begin(e.clientX, false); else move(e.clientX);
      });
      zone.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'mouse' || touch) return;
        end();
      });

      zone.addEventListener('click', (e) => {
        if (Date.now() < suppressUntil) {
          e.stopPropagation();
          e.preventDefault();
        }
      }, true);
    },

    // The point index under clientX on a laid-out chart (null before layout).
    _scrubIndexAt(chart, clientX, count) {
      if (!chart || !count || !chart.canvas || !chart.scales || !chart.scales.x) return null;
      const x = chart.scales.x;
      if (typeof x.getValueForPixel !== 'function') return null;
      const r = chart.canvas.getBoundingClientRect();
      const v = x.getValueForPixel(clientX - r.left);
      if (typeof v !== 'number' || !Number.isFinite(v)) return null;
      return Math.max(0, Math.min(count - 1, Math.round(v)));
    },

    // A Chart.js plugin that keeps `zone` over the plot area and lets
    // `drawMark(chart, idx)` paint the read point.
    _scrubPlugin(zone, drawMark) {
      return {
        id: 'stackdScrub',
        afterLayout: (chart) => {
          const a = chart && chart.chartArea;
          if (!zone || !a) return;
          zone.style.left = Math.round(a.left) + 'px';
          zone.style.width = Math.max(0, Math.round(a.right - a.left)) + 'px';
          zone.style.top = '0px';
          zone.style.height = Math.max(0, Math.round(a.bottom)) + 'px';
        },
        afterDatasetsDraw: (chart) => {
          if (drawMark && chart && chart.$scrubIdx !== null && chart.$scrubIdx !== undefined) {
            drawMark(chart, chart.$scrubIdx);
          }
        }
      };
    },

    _wireScrubs(container) {
      const H = window.Components && window.Components.Haptics;
      const t = (k, p) => window.I18n.t(k, p);
      // 1.3.2 (BUG-221): sign and colour follow what is shown
      const signColor = (n, cur) => {
        const sg = window.Store.moneySign(n, cur);
        return sg > 0 ? 'var(--color-income-val)' : (sg < 0 ? 'var(--color-expense)' : 'var(--text-primary)');
      };
      const signed = (n, cur) => {
        const s = window.Store.formatCurrency(n, cur);
        return window.Store.moneySign(n, cur) > 0 ? '+' + s : s;
      };
      const redraw = (chart) => {
        if (chart && typeof chart.update === 'function') {
          try { chart.update('none'); } catch (e) { /* a destroyed chart */ }
        }
      };

      // ── The balance curve → the header total and its variation column ──
      const head = container.querySelector('#dash-head');
      const total = container.querySelector('#dash-total');
      const vAbs = container.querySelector('.dash-var-today .dash-var-abs');
      const vPct = container.querySelector('.dash-var-today .dash-var-pct');
      const vCap = container.querySelector('.dash-var-today .dash-var-cap');
      let saved = null;
      this._wireScrub(container.querySelector('#balance-scrub-zone'), {
        indexAt: (clientX) => {
          const m = this._balanceMeta;
          return this._scrubIndexAt(this._balanceChart, clientX, m ? m.points.length : 0);
        },
        onStart: (isTouch) => {
          if (head && total && vAbs && vPct && vCap) {
            saved = {
              total: total.textContent,
              abs: vAbs.textContent, absColor: vAbs.style.color,
              pct: vPct.textContent, pctColor: vPct.style.color, pctHidden: vPct.hidden,
              cap: vCap.textContent
            };
            head.classList.add('is-scrubbing');
          }
          if (isTouch && H) H.start();
        },
        onIndex: (idx, isTouch) => {
          const m = this._balanceMeta;
          const p = m && m.points[idx];
          if (!p) return;
          const chart = this._balanceChart;
          if (chart) { chart.$scrubIdx = idx; redraw(chart); }
          if (saved) {
            const diff = Math.round((p.balance - m.baseline) * 100) / 100;
            const color = signColor(diff, m.currency);
            total.textContent = window.Store.formatCurrency(p.balance, m.currency);
            vAbs.textContent = signed(diff, m.currency);
            vAbs.style.color = color;
            if (m.baseline !== 0) {
              const pct = window.Store.formatPercent((diff / Math.abs(m.baseline)) * 100, { digits: 1, signed: true });
              vPct.textContent = t('dash.scrubSince', { pct, date: m.points[0].fullLabel || m.points[0].label || '' });
              vPct.style.color = color;
              vPct.hidden = false;
            } else {
              vPct.textContent = '';
              vPct.hidden = true;
            }
            vCap.textContent = idx === m.points.length - 1 ? t('dash.asOfToday') : (p.fullLabel || p.label || '');
          }
          if (isTouch && H) H.tick();
        },
        onEnd: (isTouch, connected) => {
          const chart = this._balanceChart;
          if (chart && chart.$scrubIdx !== null && chart.$scrubIdx !== undefined) { chart.$scrubIdx = null; redraw(chart); }
          if (saved && connected) {
            total.textContent = saved.total;
            vAbs.textContent = saved.abs; vAbs.style.color = saved.absColor;
            vPct.textContent = saved.pct; vPct.style.color = saved.pctColor; vPct.hidden = saved.pctHidden;
            vCap.textContent = saved.cap;
            head.classList.remove('is-scrubbing');
          }
          saved = null;
          if (isTouch && H) H.end();
        }
      });

      // ── The monthly net bars → the pane head's caption ──
      const cap = container.querySelector('#netflow-pane .home-pane-head .widget-card-caption');
      let savedCap = null;
      this._wireScrub(container.querySelector('#netflow-scrub-zone'), {
        indexAt: (clientX) => {
          const m = this._netflowMeta;
          return this._scrubIndexAt(this._netflowChart, clientX, m ? m.nets.length : 0);
        },
        onStart: (isTouch) => {
          if (cap) {
            savedCap = { text: cap.textContent, color: cap.style.color };
            cap.classList.add('is-scrubbing');
          }
          if (isTouch && H) H.start();
        },
        onIndex: (idx, isTouch) => {
          const m = this._netflowMeta;
          if (!m || idx >= m.nets.length) return;
          const chart = this._netflowChart;
          const ds = chart && chart.data && chart.data.datasets && chart.data.datasets[0];
          if (ds) {
            ds.backgroundColor = m.nets.map((n, i) =>
              'rgba(' + (n >= 0 ? m.upRgb : m.downRgb) + ',' + (i === idx ? '0.95' : '0.22') + ')');
            redraw(chart);
          }
          if (savedCap) {
            const n = m.nets[idx];
            cap.textContent = (m.labels[idx] || '') + ' · ' + signed(n, m.currency);
            cap.style.color = signColor(n, m.currency);
          }
          if (isTouch && H) H.tick();
        },
        onEnd: (isTouch, connected) => {
          const m = this._netflowMeta;
          const chart = this._netflowChart;
          const ds = chart && chart.data && chart.data.datasets && chart.data.datasets[0];
          if (ds && m) { ds.backgroundColor = m.colors.slice(); redraw(chart); }
          if (savedCap && connected) {
            cap.textContent = savedCap.text;
            cap.style.color = savedCap.color;
            cap.classList.remove('is-scrubbing');
          }
          savedCap = null;
          if (isTouch && H) H.end();
        }
      });
    },

    // 1.2.0 (UX-1): the Trade Republic-style curve — one trend-coloured
    // smooth line (green when the range ends at or above where it started,
    // red below), a fading gradient fill, a dotted baseline at the range's
    // starting value and a dot on today. No per-account lines on Home
    // (Decision 2: the expanded sheet keeps them).
    _mountBalanceChart(container, state) {
      const canvas = container.querySelector('#balanceChart');
      if (!canvas || !window.Chart) return;
      try {
        const inp = this._graphInputs(state);
        // v0.93: render() computed this exact series moments ago in the same
        // synchronous pass — reuse it (the key guards against range/filter drift).
        const series = (this._passGraph && this._passGraph.key === inp.key && this._passGraph.series)
          ? this._passGraph.series
          : window.Store.computeBalanceSeries({
              range: inp.range,
              accountIds: inp.selectedAccountIds,
              categoryIds: inp.selectedCategoryIds
            });
        if (this._passGraph && this._passGraph.key !== inp.key) {
          this._passGraph = { key: inp.key, series, netBuckets: this._passGraph.netBuckets };
        }
        const points = (series && series.points) ? series.points : [];
        const tickLabels = (series && series.tickLabels) ? series.tickLabels : [];
        const last = Math.max(0, points.length - 1);
        const baseline = series ? series.baseline : 0;
        const tickIdx = tickLabels.map((l, i) => (l ? i : -1)).filter(i => i >= 0);

        const pal = window.Components.NetFlowChart._themeColors();
        const up = points.length === 0 || points[last].balance >= baseline;
        const trend = up ? pal.trendUp : pal.trendDown;
        const rgb = up ? pal.trendUpRgb : pal.trendDownRgb;
        const flatFill = 'rgba(' + rgb + ',0.12)';

        // 1.0.2 (BUG-36): the total's currency (as in render)
        const totalCurrency = window.Store.aggregateSelection(
          window.Store.isPrimarySelection(inp.savedAccounts) ? [] : inp.savedAccounts).currency;

        // 1.2.2 (HG-1): what drag-to-read needs (see _wireScrubs)
        this._balanceMeta = { points, baseline, currency: totalCurrency };
        const scrubbing = (c) => !!(c && c.chart && c.chart.$scrubIdx !== null && c.chart.$scrubIdx !== undefined);
        const dimTrend = 'rgba(' + rgb + ',0.3)';
        const drawMark = (chart, idx) => {
          const meta = chart.getDatasetMeta(0);
          const pt = meta && meta.data && meta.data[idx];
          const a = chart.chartArea;
          if (!pt || !a) return;
          const g2d = chart.ctx;
          g2d.save();
          g2d.strokeStyle = pal.baseline;
          g2d.lineWidth = 1;
          g2d.beginPath();
          g2d.moveTo(pt.x, a.top);
          g2d.lineTo(pt.x, a.bottom);
          g2d.stroke();
          g2d.fillStyle = trend;
          g2d.strokeStyle = pal.surface;
          g2d.lineWidth = 2.5;
          g2d.beginPath();
          g2d.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
          g2d.fill();
          g2d.stroke();
          g2d.restore();
        };

        const datasets = [{
          label: window.I18n.t('dash.totalBalance'),
          data: points,
          currency: totalCurrency,
          borderColor: trend,
          borderWidth: 2.5,
          cubicInterpolationMode: 'monotone',
          fill: 'start',
          // The gradient needs the laid-out chart area: the first option
          // resolution (and the unit-test mocks) get a flat fill. Cached on
          // the chart by area geometry so hovering never allocates one.
          backgroundColor: (c) => {
            const chart = c && c.chart;
            const area = chart && chart.chartArea;
            const g2d = chart && chart.ctx;
            if (!area || !g2d || typeof g2d.createLinearGradient !== 'function') return flatFill;
            const memo = chart.$stackdFill;
            if (memo && memo.top === area.top && memo.bottom === area.bottom && memo.rgb === rgb) return memo.g;
            const g = g2d.createLinearGradient(0, area.top, 0, area.bottom);
            g.addColorStop(0, 'rgba(' + rgb + ',0.28)');
            g.addColorStop(1, 'rgba(' + rgb + ',0)');
            chart.$stackdFill = { top: area.top, bottom: area.bottom, rgb, g };
            return g;
          },
          // the end dot on today, hidden while a drag reads another point
          pointRadius: (c) => (c && c.dataIndex === last && !scrubbing(c) ? 4 : 0),
          pointHoverRadius: 6,
          // 1.2.2 (HG-1): while reading, the curve after the finger fades
          segment: {
            borderColor: (s) => (scrubbing(s) && s.p0DataIndex >= s.chart.$scrubIdx ? dimTrend : undefined)
          },
          pointBackgroundColor: trend,
          pointBorderColor: pal.surface,
          pointBorderWidth: 2.5,
          order: 0
        }, {
          // the dotted baseline: the range's starting value, end to end
          label: '',
          // one point per curve point, so 'index' tooltips line up
          data: points.map(p => ({ x: p.x, y: baseline })),
          borderColor: pal.baseline,
          borderWidth: 1,
          borderDash: [2, 4],
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: false,
          order: 1,
          _baseline: true
        }];

        // v0.80: destroy the previous instance first. Every dispatch re-renders
        // the view and replaces this canvas; a bare `new Chart` leaked one
        // instance (pinned to its detached canvas) into Chart.instances per
        // dispatch, which exhausted the Android WebView canvas memory budget
        // and made freshly-mounted widget canvases paint blank.
        if (this._balanceChart) {
          try { this._balanceChart.destroy(); } catch (e) { /* already gone */ }
          this._balanceChart = null;
        }
        this._balanceChart = new window.Chart(canvas, {
          type: 'line',
          data: { datasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 0 },
            // v1.15: without padding the plot runs flush to the canvas and
            // half of the stroke is clipped on the largest iPhones. 1.2.0
            // (UX-1): a little more on the right for today's end dot.
            layout: { padding: { top: 8, right: 10, left: 2 } },
            interaction: { mode: 'index', intersect: false },
            // 1.2.2 (HG-1): no Chart.js pointer handling — the scrub zone
            // reads values into the header (no floating tooltip)
            events: [],
            plugins: {
              legend: { display: false },
              tooltip: {
                enabled: false,
                filter: (item) => !item.dataset._baseline,
                backgroundColor: pal.tooltipBg,
                titleColor: pal.tooltipTitle,
                bodyColor: pal.tooltipBody,
                bodyFont: { family: "Manrope, system-ui, -apple-system, sans-serif", size: 13, weight: 'bold' },
                displayColors: false,
                borderColor: pal.tooltipBorder,
                borderWidth: 1,
                padding: 10,
                callbacks: {
                  title: (items) => items[0]?.raw?.fullLabel || items[0]?.raw?.label || '',
                  // 1.0.2 (BUG-36): in the total's currency
                  label: (ctx) => ` ${window.Store.formatCurrency(ctx.parsed.y, ctx.dataset.currency)}`
                }
              }
            },
            scales: {
              x: {
                type: 'linear',
                min: 0,
                max: last,
                grid: { display: false },
                border: { display: false },
                // only the labelled indexes become ticks (1M: one a week, 6M/YTD:
                // one a month, Max: at most 12), then autoSkip thins further
                afterBuildTicks: (axis) => { axis.ticks = tickIdx.map(v => ({ value: v })); },
                ticks: {
                  stepSize: 1,
                  autoSkip: true,
                  autoSkipPadding: 6,
                  maxRotation: 45,
                  minRotation: 0,
                  font: (context) => {
                    const width = context.chart ? context.chart.width : 360;
                    return {
                      size: width < 360 ? 9 : 10,
                      family: "Manrope, system-ui, -apple-system, sans-serif",
                      weight: '600'
                    };
                  },
                  color: pal.tickColor,
                  callback: (val) => {
                    const idx = Math.round(val);
                    if (Math.abs(val - idx) < 0.001 && idx >= 0 && idx < tickLabels.length) {
                      return tickLabels[idx] || '';
                    }
                    return '';
                  }
                }
              },
              y: { display: false, beginAtZero: false }
            }
          },
          plugins: [this._scrubPlugin(container.querySelector('#balance-scrub-zone'), drawMark)]
        });
      } catch (err) {
        console.error('DashboardView: FAILED to initialize Chart:', err);
      }
    },

    // 1.2.0 (UX-3): pane 2 — the last 12 months' net (income − expense, no
    // transfer legs or opening balances) as bars, End of month like the
    // header's "projected EOM"; the current month at full strength.
    _mountNetflowChart(container, state) {
      const canvas = container.querySelector('#netflowChart');
      if (!canvas || !window.Chart) return;
      try {
        const inp = this._graphInputs(state);
        const buckets = (this._passGraph && this._passGraph.key === inp.key && this._passGraph.netBuckets)
          ? this._passGraph.netBuckets
          : this._netBuckets(inp);
        const pal = window.Components.NetFlowChart._themeColors();
        const nets = buckets.map(b => Math.round((Number(b.net) || 0) * 100) / 100);
        // 1.2.2 (HG-6): the shared bar look (NetFlowChart.barStyle), newest strong
        const bars = window.Components.NetFlowChart.barStyle(nets, { emphasizeLast: true });
        const colors = bars.backgroundColor;
        const currency = window.Store.aggregateSelection(
          window.Store.isPrimarySelection(inp.savedAccounts) ? [] : inp.savedAccounts).currency;
        // 1.2.2 (HG-1): what drag-to-read needs (see _wireScrubs)
        this._netflowMeta = {
          labels: buckets.map(b => b.label), nets, colors: colors.slice(), currency,
          upRgb: pal.trendUpRgb, downRgb: pal.trendDownRgb
        };

        if (this._netflowChart) {
          try { this._netflowChart.destroy(); } catch (e) { /* already gone */ }
          this._netflowChart = null;
        }
        this._netflowChart = new window.Chart(canvas, {
          type: 'bar',
          data: {
            labels: buckets.map(b => b.label),
            datasets: [Object.assign({
              label: window.I18n.t('dash.monthlyNet'),
              data: nets,
              currency
            }, bars, { backgroundColor: colors.slice() })]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 0 },
            layout: { padding: { top: 8, right: 4, left: 2 } },
            // 1.2.2 (HG-1): the scrub zone reads bars into the pane head
            events: [],
            plugins: {
              legend: { display: false },
              tooltip: {
                enabled: false,
                backgroundColor: pal.tooltipBg,
                titleColor: pal.tooltipTitle,
                bodyColor: pal.tooltipBody,
                bodyFont: { family: "Manrope, system-ui, -apple-system, sans-serif", size: 13, weight: 'bold' },
                displayColors: false,
                borderColor: pal.tooltipBorder,
                borderWidth: 1,
                padding: 10,
                callbacks: {
                  label: (ctx) => ` ${window.Store.formatCurrency(ctx.parsed.y, ctx.dataset.currency)}`
                }
              }
            },
            scales: {
              x: {
                grid: { display: false },
                border: { display: false },
                ticks: {
                  autoSkip: true,
                  autoSkipPadding: 6,
                  maxRotation: 45,
                  minRotation: 0,
                  font: (context) => {
                    const width = context.chart ? context.chart.width : 360;
                    return { size: width < 360 ? 9 : 10, family: "Manrope, system-ui, -apple-system, sans-serif", weight: '600' };
                  },
                  color: pal.tickColor
                }
              },
              y: {
                display: true,
                ticks: { display: false },
                border: { display: false },
                // only the zero line is drawn
                grid: {
                  color: (c) => (c && c.tick && c.tick.value === 0 ? pal.baseline : 'transparent'),
                  drawTicks: false
                }
              }
            }
          },
          plugins: [this._scrubPlugin(container.querySelector('#netflow-scrub-zone'), null)]
        });
      } catch (err) {
        console.error('DashboardView: FAILED to initialize the net-flow chart:', err);
      }
    },

    // v0.72: main.js calls this on transition to another view. Widget charts are
    // tracked by widget id (not by canvas), so they must be released explicitly
    // or they keep detached canvases alive for the rest of the session.
    // v0.80: the balance line chart rides the same rule; 1.2.0 (UX-3): so does
    // the net-flow pane. The range chip survives; the pane resets.
    // 1.2.2 (HG-4): the pill opens the Show / Done sheet; with Shake to hide
    // on, a shake flips hidden balances (with a firm haptic tap). The detector
    // runs only while Home is on screen — destroy() stops it.
    _wirePrivacy(container) {
      // 1.2.2 (HG-13): the render that follows a hide/show finishes its motion
      // here, in the same task as innerHTML (before the first paint).
      const entry = this._privacyEntry;
      this._privacyEntry = null;
      if (entry) this._privacyAfter(container, entry);
      const pill = container.querySelector('#privacy-pill');
      if (pill) pill.addEventListener('click', () => window.Components.HiddenBalancesSheet.show());
      const P = window.Components && window.Components.PrivacyShake;
      if (!P) return;
      if (window.Store.getPrivacy().shake && P.supported()) {
        // 1.2.2 (HG-13 fix): iOS forgets the motion grant at every launch —
        // the first tap asks again (silently, the shell grants it)
        if (typeof P.armPermission === 'function') P.armPermission();
        P.start(() => {
          if (window.Store.getState().activeView !== 'dashboard') return;
          this.setHidden(!window.Store.getPrivacy().hide);
        });
      } else {
        P.stop();
        if (typeof P.disarmPermission === 'function') P.disarmPermission(); // 1.3.0 (PL-1)
      }
    },

    // 1.2.2 (HG-13, docs/hidden-balances-motion-plan.md): hide / show with
    // motion while Home is on screen. Hide: four balls pop in left → right
    // over each amount (the real '•' glyphs, laid exactly where the masked
    // text will sit) while the digits blur away, cascading top → bottom, with
    // a light tap per ball and a heavy seal; then SET_PRIVACY re-renders to
    // the same picture. Show: the balls shrink out right → left with the same
    // taps and seal as the hide, then the digits sharpen in. DOM-only until the one dispatch;
    // Reduce Motion = the same steps and taps, as fades (CSS). Off Home it
    // is a plain dispatch.
    _motion: null,
    _privacyEntry: null,
    MOTION: { CASCADE: 160, STEP: 60, POP: 200, SHRINK: 120, OUT_STEP: 40, OUT: 150, OUT_CASCADE: 100 },
    _reducedMotion() {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    },
    setHidden(hide) {
      const S = window.Store;
      hide = !!hide;
      if (!!S.getPrivacy().hide === hide || this._motion) return;
      const root = document.getElementById('router-view');
      const H = window.Components && window.Components.Haptics;
      if (S.getState().activeView !== 'dashboard' || !root) {
        S.dispatch('SET_PRIVACY', { hide });
        return;
      }
      const reduce = this._reducedMotion();
      const M = this.MOTION;
      const m = this._motion = { timers: [], done: false };
      const at = (ms, fn) => { m.timers.push(setTimeout(fn, ms)); };
      // Haptics run on their own timers: the commit clears the motion's timers,
      // and it must never cancel a tap still to come. (TestFlight 10204: with
      // Reduce Motion on, the commit came first and every tap was dropped.)
      const buzz = (ms, fn) => { if (H) setTimeout(fn, ms); };
      m.commit = (leaving) => {
        if (m.done) return;
        m.done = true;
        m.timers.forEach(clearTimeout);
        if (this._motion === m) this._motion = null;
        if (!leaving) this._privacyEntry = { hide, reduce };
        S.dispatch('SET_PRIVACY', { hide });
        if (window.Components && window.Components.refreshHomeSheets) window.Components.refreshHomeSheets(); // 1.3.1 (BUG-185)
        if (window.Components && window.Components.Announcer) {
          window.Components.Announcer.say(window.I18n.t(hide ? 'privacy.hiddenTitle' : 'privacy.shownAnnounce'));
        }
      };

      // One tap pattern both ways (owner's call after the 10205 check): a
      // light tap per ball of the first figure, then the heavy seal, on the
      // hide's clock — the reveal plays the very same milliseconds.
      const taps = (maxD) => {
        const land = Math.round(M.POP * 0.6);
        for (let i = 0; i < 4; i++) buzz(land + i * M.STEP, () => H.light());
        buzz(maxD + 3 * M.STEP + M.POP, () => H.heavy());
      };

      if (hide) {
        // Reduce Motion plays the same sequence; the CSS makes each ball fade
        // in instead of popping and the digits fade instead of blurring.
        const items = this._cloak(root, 'real').filter(it => it.visible);
        const maxD = this._cascade(items, M.CASCADE);
        items.forEach(it => it.el.classList.add('is-covering'));
        const end = maxD + 3 * M.STEP + M.POP;
        taps(maxD);
        at(end, () => {
          // close each figure's gap so a right-aligned amount slides into place
          items.forEach(it => {
            const balls = it.el.querySelector('.money-balls');
            it.el.style.width = it.el.offsetWidth + 'px';
            void it.el.offsetWidth;
            it.el.classList.add('is-shrinking');
            it.el.style.width = (balls ? balls.offsetWidth : 0) + 'px';
          });
        });
        at(end + M.SHRINK + 10, () => m.commit());
      } else {
        const items = this._cloak(root, 'mask').filter(it => it.visible);
        const maxD = this._cascade(items, M.OUT_CASCADE);
        // the hide's cascade over the same figures (linear in the span)
        taps(Math.round(maxD * M.CASCADE / M.OUT_CASCADE));
        items.forEach(it => it.el.classList.add('is-uncovering'));
        const row = root.querySelector('.privacy-pill-row');
        if (row) row.classList.add('is-leaving');
        // the digits start sharpening while the last balls are still shrinking
        at(maxD + 3 * M.OUT_STEP + Math.round(M.OUT * 0.5), () => m.commit());
      }
    },

    // Called by destroy(): a motion still running lands its dispatch at once,
    // with no entry animation (Home is going away).
    _flushMotion() {
      if (this._motion) this._motion.commit(true);
      this._privacyEntry = null;
    },

    // After the re-render: hide → the pill row opens; show → the digits
    // sharpen in, cascading (Reduce Motion: the CSS turns both into fades).
    _privacyAfter(container, entry) {
      const row = container.querySelector('.privacy-pill-row');
      if (entry.hide) {
        if (row) row.classList.add('is-entering');
        return;
      }
      // the wrappers are only for the animation: the text goes back to plain
      // once it has played (screen readers and tests read the figure itself)
      const all = this._cloak(container, 'real', { balls: false });
      const items = all.filter(it => it.visible);
      const span = this._cascade(items, this.MOTION.OUT_CASCADE) + 240;
      items.forEach(it => it.el.classList.add('is-sharpening'));
      setTimeout(() => all.forEach(it => this._uncloak(it.el)), span + 20);
    },

    _uncloak(el) {
      if (!el || !el.parentNode) return;
      const parent = el.parentNode;
      parent.replaceChild(document.createTextNode(el.textContent), el);
      parent.normalize();
    },

    // The amounts on screen, top → bottom: mode 'real' = sign? symbol digits
    // (Store.formatCurrency always puts the symbol first), 'mask' = symbol +
    // MONEY_MASK. Each figure's number part is wrapped in a .money-cloak:
    // real → the digits plus an overlay of four balls; mask → the four balls
    // in flow. Every wrapped figure is returned; `visible` = in the viewport
    // (only those animate — the rest swap on the re-render). The symbol stays as it is: the masked text keeps it.
    _cloak(root, mode, opts) {
      const withBalls = !(opts && opts.balls === false);
      const mask = window.Store.MONEY_MASK;
      // 1.3.0 (PL-2): the signs in use (base + each account's), not just $ € ¥ £
      const signs = window.Store.moneySymbolPattern();
      const re = mode === 'mask'
        ? new RegExp('(' + signs + ')(\\u2022{4})', 'g')
        : new RegExp('(' + signs + ")(\\d+(?:[.,'\\u00a0\\u202f\\u2009 ]\\d{3})*(?:[.,]\\d{1,2})?)", 'g');
      // a sign made of letters ('R', 'kr') only counts at the start of a word
      const midWord = (text, mt) => mt.index > 0 && /^\p{L}/u.test(mt[1]) && /[\p{L}\p{N}]/u.test(text[mt.index - 1]);
      // NodeFilter's constants, also where a host window does not expose them
      const NF = window.NodeFilter || { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 };
      const nodes = [];
      const walker = document.createTreeWalker(root, NF.SHOW_TEXT, {
        acceptNode: (n) => {
          const p = n.parentElement;
          if (!p || p.closest('.money-cloak, svg, canvas, script, style, .visually-hidden, [aria-hidden="true"]')) return NF.FILTER_REJECT;
          re.lastIndex = 0;
          return re.test(n.nodeValue) ? NF.FILTER_ACCEPT : NF.FILTER_REJECT;
        }
      });
      while (walker.nextNode()) nodes.push(walker.currentNode);
      const balls = (cls) => `<span class="money-balls${cls}" aria-hidden="true">${[0, 1, 2, 3].map(i => `<span class="money-ball" style="--i:${i}">\u2022</span>`).join('')}</span>`;
      const vh = window.innerHeight || document.documentElement.clientHeight || 0;
      const out = [];
      nodes.forEach(node => {
        const text = node.nodeValue;
        const frag = document.createDocumentFragment();
        let last = 0;
        const made = [];
        re.lastIndex = 0;
        let mt;
        while ((mt = re.exec(text))) {
          if (midWord(text, mt)) continue;
          const start = mt.index + mt[1].length;
          frag.appendChild(document.createTextNode(text.slice(last, start)));
          const el = document.createElement('span');
          el.className = 'money-cloak';
          if (!withBalls) el.textContent = mt[2];
          else el.innerHTML = mode === 'mask'
            ? balls(' money-balls--flow')
            : `<span class="money-digits">${window.I18n.esc(mt[2])}</span>${balls('')}`;
          if (withBalls && mode === 'mask') el.setAttribute('aria-label', mask);
          if (!withBalls && mode === 'real') el.innerHTML = `<span class="money-digits">${window.I18n.esc(mt[2])}</span>`;
          frag.appendChild(el);
          made.push(el);
          last = start + mt[2].length;
        }
        frag.appendChild(document.createTextNode(text.slice(last)));
        node.parentNode.replaceChild(frag, node);
        made.forEach(el => {
          const r = el.getBoundingClientRect();
          out.push({ el, y: r.top, visible: !(vh && (r.bottom < 0 || r.top > vh)) });
        });
      });
      return out;
    },

    // Delay per figure by its height on screen (top first), spread over at
    // most `span` ms however many figures there are. Returns the largest.
    _cascade(items, span) {
      if (!items.length) return 0;
      const top = Math.min(...items.map(i => i.y));
      const vh = window.innerHeight || 800;
      let max = 0;
      items.forEach(it => {
        const d = Math.round(Math.min(1, Math.max(0, (it.y - top) / vh)) * span);
        it.el.style.setProperty('--d', d + 'ms');
        if (d > max) max = d;
      });
      return max;
    },

    destroy() {
      if (window.Views._GoalMonthSheet) window.Views._GoalMonthSheet.disarm(); // 1.5.0 (GL-6)
      if (window.Components && window.Components.PrivacyShake) window.Components.PrivacyShake.stop(); // 1.2.2 (HG-4)
      this._flushMotion(); // 1.2.2 (HG-13)
      if (window.Widgets) window.Widgets.destroyCharts();
      if (this._balanceChart) {
        try { this._balanceChart.destroy(); } catch (e) { /* already gone */ }
        this._balanceChart = null;
      }
      if (this._netflowChart) {
        try { this._netflowChart.destroy(); } catch (e) { /* already gone */ }
        this._netflowChart = null;
      }
      if (this._paneTimer) { clearTimeout(this._paneTimer); this._paneTimer = null; }
      this._pane = 0;
      this._balanceMeta = null;
      this._netflowMeta = null;
      this._tileScrollX = 0; // 1.2.2 (HG-12)
      this._swallowTileClick = false;
      if (this._tileDrag) { this._tileDrag(); this._tileDrag = null; }
    },

    // 1.2.2 (HG-12, docs/account-order-plan.md D3/D8): hold a tile 0.45 s and
    // drag it sideways to reorder. Until the hold fires the row scrolls
    // natively (a move past the slop cancels the hold). Once lifted, one
    // non-passive touchmove cancels the browser's scroll (Chromium would
    // otherwise run its own gesture), the tile follows the finger, crossing a
    // neighbour's centre swaps them (the neighbour slides, FLIP), the row
    // scrolls by itself near its edges, and the release dispatches
    // SET_ACCOUNT_ORDER once — DOM only until then. Positions are compared in
    // offset coordinates (the row is position: relative), so transforms in
    // flight never skew a swap. The click that ends the press is swallowed.
    _wireTileDrag(container, isEntry) {
      const row = container.querySelector('.wallets-scroll-wrapper');
      if (!row) return;
      const view = this;
      if (this._tileDrag) { this._tileDrag(); this._tileDrag = null; }
      // the row keeps its sideways scroll across re-renders (a drop re-renders)
      if (isEntry) this._tileScrollX = 0;
      else if (this._tileScrollX) row.scrollLeft = this._tileScrollX;
      row.addEventListener('scroll', () => { view._tileScrollX = row.scrollLeft; }, { passive: true });

      const HOLD_MS = 450, SLOP = 8, EDGE = 48, SPEED = 10;
      const H = () => window.Components && window.Components.Haptics;
      const isNative = () => !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
      const tiles = () => Array.from(row.querySelectorAll('.wallet-card'));
      let g = null;

      const place = () => {
        const visual = g.startLeft + (g.x - g.startX) + (row.scrollLeft - g.startScroll);
        g.visual = visual;
        g.card.style.transform = `translateX(${visual - g.card.offsetLeft}px) scale(1.04)`;
      };
      const swap = () => {
        const list = tiles();
        const i = list.indexOf(g.card);
        const centre = g.visual + g.card.offsetWidth / 2;
        const mid = (el) => el.offsetLeft + el.offsetWidth / 2;
        let other = null, before = false;
        if (list[i - 1] && centre < mid(list[i - 1])) { other = list[i - 1]; before = true; }
        else if (list[i + 1] && centre > mid(list[i + 1])) { other = list[i + 1]; }
        if (!other) return;
        const first = other.offsetLeft;
        row.insertBefore(g.card, before ? other : other.nextSibling);
        const dx = first - other.offsetLeft;
        other.style.transition = 'none';
        other.style.transform = `translateX(${dx}px)`;
        void other.offsetWidth; // commit the inverted position
        other.style.transition = 'transform 0.18s ease';
        other.style.transform = '';
        if (isNative() && H()) H().tick();
        place();
      };
      const edgeScroll = () => {
        if (!g || !g.lifted) return;
        const r = row.getBoundingClientRect();
        const step = g.x < r.left + EDGE ? -SPEED : (g.x > r.right - EDGE ? SPEED : 0);
        if (step) {
          const was = row.scrollLeft;
          row.scrollLeft = was + step;
          if (row.scrollLeft !== was) { place(); swap(); }
        }
        g.raf = requestAnimationFrame(edgeScroll);
      };
      const lift = () => {
        if (!g) return;
        g.lifted = true;
        view._swallowTileClick = true;
        g.startLeft = g.card.offsetLeft;
        g.startX = g.x;
        g.startScroll = row.scrollLeft;
        g.card.style.transition = 'none';
        g.card.classList.add('is-lifted');
        row.classList.add('is-reordering');
        try { row.setPointerCapture(g.pointerId); } catch (_) { /* synthetic events */ }
        if (isNative() && H()) H().light();
        else if (window.navigator && typeof window.navigator.vibrate === 'function') {
          try { window.navigator.vibrate(30); } catch (_) { /* optional */ }
        }
        place();
        g.raf = requestAnimationFrame(edgeScroll);
      };
      const drop = () => {
        const d = g;
        g = null;
        clearTimeout(d.timer);
        if (!d.lifted) return;
        cancelAnimationFrame(d.raf);
        d.card.classList.remove('is-lifted');
        row.classList.remove('is-reordering');
        d.card.style.transition = 'transform 0.2s ease';
        d.card.style.transform = '';
        const ids = tiles().map(t => t.dataset.id);
        const before = window.Store.orderedAccounts().map(a => a.id);
        if (ids.join('|') !== before.join('|')) window.Store.dispatch('SET_ACCOUNT_ORDER', ids);
      };

      const onDown = (e) => {
        if (e.button > 0) return;
        const card = e.target.closest('.wallet-card');
        if (!card || e.target.closest('.account-edit-trigger')) return;
        view._swallowTileClick = false;
        if (g) drop();
        g = { card, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, lifted: false };
        g.timer = setTimeout(lift, HOLD_MS);
      };
      const onMove = (e) => {
        if (!g || e.pointerId !== g.pointerId) return;
        g.x = e.clientX;
        if (!g.lifted) {
          if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > SLOP) { clearTimeout(g.timer); g = null; }
          return;
        }
        place();
        swap();
      };
      const onUp = (e) => { if (g && e.pointerId === g.pointerId) drop(); };
      const onTouchMove = (e) => { if (g && g.lifted && e.cancelable) e.preventDefault(); };
      const onMenu = (e) => { if (g) e.preventDefault(); };

      row.addEventListener('pointerdown', onDown);
      row.addEventListener('pointermove', onMove);
      row.addEventListener('pointerup', onUp);
      row.addEventListener('pointercancel', onUp);
      row.addEventListener('touchmove', onTouchMove, { passive: false });
      row.addEventListener('contextmenu', onMenu);
      // teardown for the next render / destroy(): only a pending hold or a
      // lifted tile outlives the node, and only through its timers
      this._tileDrag = () => { if (g) { clearTimeout(g.timer); cancelAnimationFrame(g.raf); g = null; } };
    }
  },

  // ACCOUNTS VIEW has been deleted entirely per v0.8

  // -------------------------
  // TRANSACTIONS VIEW (v0.5)
  // -------------------------
  TransactionsView: {
    _scrollListener: null,

    // NOTE: scrollToToday lives further down in this object literal (the
    // sticky-header-aware version). An older duplicate used to sit here and was
    // silently shadowed by it — removed, no behavior change.

    render(state) {
      const filters = state.historyFilters;
      // 1.0.3 (BUG-41, D2): rows dated before their account's opening date are
      // listed (dimmed, "not counted"), never summed — see signedRowAmount.
      const visibleTx = window.Store.getFilteredTransactions('history', null, { keepBeforeOpening: true });

      const isSelectionMode = state.isSelectionMode === true;
      const selectedIds = Array.isArray(state.selectedTransactionIds) ? state.selectedTransactionIds : [];
      const selectedCount = selectedIds.length;
      // 1.3.1 (BUG-179): an opening balance is never selected
      const visibleTxIds = visibleTx.filter(t => t.type !== 'opening_balance').map(t => t.id);
      const allVisibleSelected = visibleTxIds.length > 0 && visibleTxIds.every(id => selectedIds.includes(id));

      // 1.2.2 (HG-11): a row whose selection changed since the last render
      // turns its icon over ('in' to the check, 'out' back). The first render
      // of a visit (_selRendered null, reset by destroy) animates nothing.
      const prevSel = this._selRendered;
      const nowSel = new Set(isSelectionMode ? selectedIds : []);
      this._selRendered = nowSel;
      const flipOf = (id) => {
        if (!prevSel) return '';
        if (nowSel.has(id) && !prevSel.has(id)) return 'in';
        if (!nowSel.has(id) && prevSel.has(id)) return 'out';
        return '';
      };

      // 1.2.2 (HG-10 P3) the period pill + context row (was AdvancedFilterBar)
      const filterBarHtml = window.Components.PeriodBar.render('history', filters, state);

      const bounds = window.Store._getPeriodBounds(filters.period.type, filters.period.value);
      // For custom, bounds might be empty, so we use start/end from period
      const rangeStart = filters.period.type === 'custom' ? filters.period.start : bounds.start;
      const rangeEnd = filters.period.type === 'custom' ? filters.period.end : bounds.end;

      // 1.0.2 (BUG-36): the sums' accounts and currency — a mixed explicit
      // filter keeps the base accounts (v1.02 guarded only []).
      const histSel = window.Store.aggregateSelection(filters.accounts);
      const inSums = window.Store.aggregatePredicate(filters.accounts);

      // 1.0.1 (BUG-04) A category, type or tag filter narrows the LIST to a
      // subset of rows, so account balances (Start/End) would answer a
      // different question than the list below. Those filters switch the card
      // to In / Out / Net of the visible rows; an account-only filter keeps
      // Start/End. Guarded like getFilteredTransactions (tags may be absent).
      const isRowFiltered = (filters.categories || []).length > 0 ||
        (filters.types || []).length > 0 ||
        (Array.isArray(filters.tags) && filters.tags.length > 0);

      // 1.0.1 (BUG-04) One rule for the day footers AND the filtered summary:
      // unpaid rows, transfer legs and foreign-currency rows never count;
      // opening_balance rows are signed by their amount.
      const signedRowAmount = (tx) => {
        if (tx.isPaid === false) return 0;
        if (window.Store._isTxBeforeOpeningDate(tx)) return 0; // 1.0.3 (BUG-41, D2): listed, not counted
        // v1.02 / 1.0.2 (BUG-36): rows the sums leave out (foreign-currency
        // accounts) stay VISIBLE in the list but out of the sums.
        if (!inSums(tx.accountId)) return 0;
        if (tx.transferRef || tx.type === 'transfer' || tx.type === 'transfer_in' || tx.type === 'transfer_out') {
          // 1.5.0 (BUG-117): on an account view the legs listed count like any
          // row, so the day totals add up to NET CHANGE (two legs cancel out)
          if (isRowFiltered) return 0;
          return window.Store._isPositiveTx(tx) ? Math.abs(tx.amount) : -Math.abs(tx.amount);
        }
        const isOpeningBalance = tx.type === 'opening_balance';
        if (tx.type === 'income' || (isOpeningBalance && tx.amount >= 0)) return Math.abs(tx.amount);
        if (tx.type === 'expense' || (isOpeningBalance && tx.amount < 0)) return -Math.abs(tx.amount);
        return 0;
      };

      let cell1Label, cell1Value, cell1Color, cell2Label, cell2Value, cell2Color, netChange;
      if (isRowFiltered) {
        let inSum = 0;
        let outSum = 0;
        visibleTx.forEach(tx => {
          const v = signedRowAmount(tx);
          if (v > 0) inSum += v;
          else if (v < 0) outSum += -v;
        });
        netChange  = inSum - outSum; // = the sum of the visible day footers
        cell1Label = window.I18n.t('history.in');
        cell1Value = inSum;
        cell1Color = inSum > 0 ? 'var(--color-income)' : 'var(--color-balance-val)';
        cell2Label = window.I18n.t('history.out');
        cell2Value = -outSum;
        cell2Color = outSum > 0 ? 'var(--color-expense)' : 'var(--color-balance-val)';
      } else {
        // 1.0.1 (BUG-05) One rule app-wide: getBalanceAtDate drops unpaid rows
        // and rows dated before an account's opening date; [] = primary-currency
        // accounts (v1.02). START is exclusive of rangeStart, so it is the
        // balance at the day before (Store's noon-anchored stepper; a non-date
        // falls back to the old lexical behaviour).
        const startCutoff  = rangeStart ? (window.Store._calculateNextRecurrenceDate(rangeStart, -1, 'days') || rangeStart) : '';
        const startBalance = startCutoff ? window.Store.getBalanceAtDate(startCutoff, filters.accounts) : 0;
        const endBalance   = rangeEnd ? window.Store.getBalanceAtDate(rangeEnd, filters.accounts) : 0;
        netChange  = endBalance - startBalance;
        cell1Label = window.I18n.t('history.start');
        cell1Value = startBalance;
        const sgn = (v) => window.Store.moneySign(v, histSel.currency); // 1.3.2 (BUG-221)
        cell1Color = sgn(startBalance) > 0 ? 'var(--color-income)' : (sgn(startBalance) < 0 ? 'var(--color-expense)' : 'var(--color-balance-val)');
        cell2Label = window.I18n.t('history.end');
        cell2Value = endBalance;
        cell2Color = sgn(endBalance) > 0 ? 'var(--color-income)' : (sgn(endBalance) < 0 ? 'var(--color-expense)' : 'var(--color-balance-val)');
      }
      const netLabel = window.I18n.t(isRowFiltered ? 'history.net' : 'history.netChange');

      const netSg = window.Store.moneySign(netChange, histSel.currency); // 1.3.2 (BUG-221)
      const netChangeColor = netSg > 0 ? 'var(--color-income)' : (netSg < 0 ? 'var(--color-expense)' : 'var(--color-balance-val)');
      const netChangeSign  = netSg > 0 ? '+' : '';

      // v0.61 - Autosize the three figures as one group so they stay the same size as
      // each other. Net Change was the first to wrap because its leading '+' costs a
      // whole character the other two never pay.
      // 1.0.2 (BUG-36): in the selection's currency (a USD tile opens in $)
      const startStr = window.Store.formatCurrency(cell1Value, histSel.currency);
      const endStr   = window.Store.formatCurrency(cell2Value, histSel.currency);
      const netStr   = `${netChangeSign}${window.Store.formatCurrency(netChange, histSel.currency)}`;

      // Usable width of one cell: container inner width (capped at 600px, less its 16px
      // side padding), split three ways, less this cell's 12px padding, its divider, and
      // a small margin so the estimate stays under the real width rather than over it.
      const summaryCellWidth = '((min(600px, 100vw) - 32px) / 3 - 28px)';
      const summaryFontSize  = window.Components.fitNumericFontSize([startStr, endStr, netStr], 0.95, 0.6, summaryCellWidth);

      // min-width:0 keeps each column at exactly one third; without it the nowrapped
      // value would widen its own column and overflow the card.
      const summaryCellStyle  = 'padding: var(--space-3); min-width: 0;';
      const summaryLabelStyle = 'font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-secondary); margin-bottom: 4px;';
      const summaryValueStyle = `font-family: var(--font-family-display); font-weight: 700; font-size: ${summaryFontSize}; white-space: nowrap; font-variant-numeric: tabular-nums;`;

      // v1.02: the summary bar and day footers exclude foreign-currency rows
      // (1.0.2 BUG-36: for a mixed explicit filter too)
      const foreignNote = histSel.excluded > 0
        ? `<div style="font-size: 0.72rem; color: var(--text-tertiary); margin: 0 2px var(--space-2);">${window.I18n.t('common.otherCurrencyExcluded', { count: histSel.excluded })}</div>`
        : '';
      // 1.0.1 (BUG-04) caption so In / Out / Net read as a total of the filtered rows
      const filteredNote = isRowFiltered
        ? `<div style="font-size: 0.72rem; color: var(--text-tertiary); margin: 0 2px var(--space-2);">${window.I18n.t('history.filteredTotal')}</div>`
        : '';
      const balanceSummaryHtml = filteredNote + foreignNote + `
        <div style="
          background: var(--bg-surface);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-lg);
          box-shadow: 0 2px 8px rgba(15,23,42,0.04);
          margin-bottom: var(--space-4);
          overflow: hidden;
        ">
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; border-bottom: 1px solid var(--color-border);">

            <!-- Start Balance -->
            <div style="${summaryCellStyle} border-right: 1px solid var(--color-border);">
              <div style="${summaryLabelStyle}">${cell1Label}</div>
              <div style="${summaryValueStyle} color: ${cell1Color};">${startStr}</div>
            </div>

            <!-- End Balance -->
            <div style="${summaryCellStyle} border-right: 1px solid var(--color-border);">
              <div style="${summaryLabelStyle}">${cell2Label}</div>
              <div style="${summaryValueStyle} color: ${cell2Color};">${endStr}</div>
            </div>

            <!-- Net Change -->
            <div style="${summaryCellStyle} background: var(--bg-surface-sunken);">
              <div style="${summaryLabelStyle}">${netLabel}</div>
              <div style="${summaryValueStyle} color: ${netChangeColor};">${netStr}</div>
            </div>

          </div>
        </div>`;

      let txListHtml = balanceSummaryHtml;
      const isAsc = filters.sortOrder === 'asc';

      if (visibleTx.length === 0) {
        txListHtml += `
          <div style="text-align: center; padding: 60px 20px;">
            <div style="font-size: 3rem; margin-bottom: 16px; opacity: 0.5;">📅</div>
            <p style="color: var(--text-secondary); font-weight: 500;">${window.I18n.t('history.emptyPeriod')}</p>
          </div>
        `;
      } else {
        const groups = visibleTx.reduce((acc, tx) => {
          if (!acc[tx.date]) acc[tx.date] = [];
          acc[tx.date].push(tx);
          return acc;
        }, {});

        const sortedDates = Object.keys(groups).sort((a,b) => isAsc ? a.localeCompare(b) : b.localeCompare(a));

        // 1.5.0 (BUG-114): a list that spans years names the year on each day
        const manyYears = sortedDates.length > 1 && sortedDates[0].slice(0, 4) !== sortedDates[sortedDates.length - 1].slice(0, 4);
        sortedDates.forEach(date => {
          const dayTxs = groups[date];
          const displayDate = new Date(date + 'T00:00:00').toLocaleDateString(window.Store.getLocale(), {
            weekday: 'short', month: 'short', day: 'numeric', ...(manyYears ? { year: 'numeric' } : {})
          });

          // 1.0.1 (BUG-04) same rule as the filtered summary (signedRowAmount)
          const daySum = dayTxs.reduce((sum, tx) => sum + signedRowAmount(tx), 0);

          // 1.2.2 (HG-11 D6): a day that spent reads neutral, like its rows
          const sumColor = window.Store.moneySign(daySum, histSel.currency) > 0 ? 'var(--color-income)' : 'var(--text-secondary)'; // 1.3.2 (BUG-221)
          const formattedSum = window.Store.formatCurrency(daySum, histSel.currency); // 1.0.2 (BUG-36)

          txListHtml += `
            <div id="tx-${date}" class="date-group-container">
              <div class="date-group-header">${displayDate}</div>
              <div class="list-group">
                ${dayTxs.map(tx => {
                  const category = state.categories.find(c => c.id === tx.categoryId);
                  const account = state.accounts.find(a => a.id === tx.accountId);
                  const isSelected = selectedIds.includes(tx.id);
                  return window.Components.TransactionItem.render(tx, category, account, {
                    isSelectionMode,
                    isSelected,
                    flip: flipOf(tx.id),
                    hideDate: true, // 1.2.2 (HG-11 D8): the day header says it
                    allowSwipeReveal: true,
                    beforeOpening: window.Store._isTxBeforeOpeningDate(tx) // 1.0.3 (BUG-41, D2)
                  });
                }).join('')}
              </div>
              <div class="day-summary-footer" style="color: ${sumColor};">
                ${window.I18n.t('history.daySum', { amount: formattedSum })}
              </div>
            </div>
          `;
        });
      }

      // 1.2.2 (HG-10 P3) the account, tag and sort lines left the header: the
      // filters are chips of the period bar, the order lives in the Filter
      // and sort sheet.
      const headerContentHtml = isSelectionMode
        ? `
            <div class="page-header contextual-header-bar" style="display: flex; justify-content: space-between; align-items: center; background: var(--bg-surface); padding: 8px 10px; border-radius: var(--radius-lg); border: 1px solid var(--color-border); box-shadow: 0 4px 14px rgba(15,23,42,0.06); width: 100%; box-sizing: border-box; overflow: hidden; gap: 6px;">
              <button id="btn-cancel-selection" class="btn-selection-action" style="background: var(--bg-surface-sunken); border-color: var(--color-border);" aria-label="${window.I18n.t('history.cancelSelectionAria')}">${/* 1.5.0 (BUG-82): an icon, so Delete always fits */ ''}
                <i data-lucide="x" aria-hidden="true" style="width: 16px; height: 16px;"></i>
              </button>
              <div class="selection-count-label" style="font-family: var(--font-family-display); font-weight: 700; font-size: 0.85rem; color: var(--text-primary); white-space: nowrap; flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis;">
                ${window.I18n.t('history.selectedCount', { count: selectedCount })}
              </div>
              <div style="display: flex; gap: 6px; align-items: center; flex-shrink: 0; min-width: 0;">
                <button id="btn-toggle-select-all" class="btn-selection-action">
                  ${allVisibleSelected ? window.I18n.t('history.deselectAll') : window.I18n.t('history.selectAll')}
                </button>
                <button id="btn-bulk-delete-header" class="btn-selection-action btn-selection-delete" ${selectedCount === 0 ? 'disabled' : ''}>
                  ${selectedCount > 0 ? window.I18n.t('history.deleteWithCount', { count: selectedCount }) : window.I18n.t('common.delete')}
                </button>
              </div>
            </div>
          `
        : `
            <div class="page-header">
              <h1 class="page-header-title">${window.I18n.t('history.title')}</h1>
              <div class="page-header-actions">
                <!-- 1.2.2 (HG-11, D1): no Select button — a long press on a
                     row starts selecting -->
                ${window.Components.PeriodBar.filterButton('history', filters, state)}
              </div>
            </div>
          `;

      return `
        <div class="container" style="padding-bottom: 120px;">
          <!-- FIXED STICKY HEADER -->
          <div class="history-header-sticky" id="history-sticky-header">
            ${headerContentHtml}
            ${filterBarHtml}
          </div>

          <!-- Transactions List Container -->
          <div id="history-list" class="history-list${isSelectionMode ? ' is-selecting' : ''}" style="margin-top: var(--space-4);">
            ${txListHtml}
          </div>

          <!-- v0.94: floating back-to-top. Visibility is CSS-driven by
               #router-view.is-deep-scrolled (boot scroll listener in main.js);
               position:fixed escapes .container's overflow-x clip. -->
          <button type="button" id="btn-history-to-top" class="history-to-top" aria-label="${window.I18n.t('history.backToTop')}">
            <i data-lucide="chevron-up" style="width: 22px; height: 22px;"></i>
          </button>
        </div>
      `;
    },

    attachEvents(container, state, isEntry) {
      window.StackdHydrateIcons();

      // 1.2.2 (HG-10 P3) the period pill, its context chips and the Filter
      // button (the account and tag chips are context chips now)
      window.Components.PeriodBar.attachEvents(container, 'history');

      // v0.94: back-to-top — native smooth scroll on the app's only scroller
      // (never ScrollUtils' multi-target sweep). Fresh node per render, so a
      // bare listener is fine; visibility is handled by CSS.
      const toTopBtn = container.querySelector('#btn-history-to-top');
      if (toTopBtn) {
        toTopBtn.addEventListener('click', () => {
          container.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }

      const handleCancelSelection = () => {
        window.Store.dispatch('TOGGLE_SELECTION_MODE', { active: false });
      };

      const btnCancelSelection = container.querySelector('#btn-cancel-selection');
      if (btnCancelSelection) btnCancelSelection.addEventListener('click', handleCancelSelection);

      const btnToggleSelectAll = container.querySelector('#btn-toggle-select-all');
      if (btnToggleSelectAll) {
        btnToggleSelectAll.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const currentStoreState = window.Store.getState();
          const visibleTx = window.Store.getFilteredTransactions('history', null, { keepBeforeOpening: true }); // 1.0.3 (BUG-41): = the list
          const visibleTxIds = visibleTx.filter(t => t.type !== 'opening_balance').map(t => t.id); // 1.3.1 (BUG-179)
          const selectedIds = currentStoreState.selectedTransactionIds || [];
          const allSelected = visibleTxIds.length > 0 && visibleTxIds.every(id => selectedIds.includes(id));
          window.Store.dispatch('SET_ALL_TRANSACTIONS_SELECTION', { selectAll: !allSelected, ids: visibleTxIds });
        });
      }

      const handleBulkDelete = () => {
        const currentStoreState = window.Store.getState();
        const selectedIds = currentStoreState.selectedTransactionIds || [];
        if (selectedIds.length === 0) return;

        const selectedTxs = currentStoreState.transactions.filter(t => selectedIds.includes(t.id));
        const hasRecurring = selectedTxs.some(t => t.recurrence && t.recurrence.seriesId);

        if (!hasRecurring) {
          const count = selectedIds.length;

          window.Components.Modal.show({
            title: window.I18n.t('history.bulkDelete.title', { count }),
            content: `<p style="color: var(--text-secondary); margin-bottom: 8px;">${window.I18n.t('history.bulkDelete.confirm', { count })} <strong>${window.I18n.t('common.cannotUndo')}</strong></p>`,
            saveText: window.I18n.t('common.cancel'),
            showDelete: true,
            // 1.0.1 (BUG-20): labelled up front (was a 10ms setTimeout relabel
            // that flashed the generic "Delete" first).
            deleteText: window.I18n.t('history.bulkDelete.button', { count }),
            onSave: (closeModal) => closeModal(),
            onDelete: (closeModal) => {
              window.Store.dispatch('DELETE_BULK_TRANSACTIONS', { ids: selectedIds, deleteFuture: false });
              closeModal();
            }
          });
        } else {
          window.Components.Modal.show({
            title: window.I18n.t('history.bulkRecurring.title'),
            content: `
              <p style="margin-bottom: 16px; color: var(--text-secondary);">${window.I18n.t('history.bulkRecurring.body')}</p>
              <div style="display: flex; flex-direction: column; gap: 10px;">
                <button id="btn-delete-only-selected" class="btn btn-secondary" style="width: 100%; text-align: left; justify-content: flex-start; padding: 12px 16px; font-weight: 600;">
                  📌 ${window.I18n.t('history.bulkRecurring.onlySelected', { count: selectedIds.length })}
                </button>
                <button id="btn-delete-selected-future" class="btn" style="width: 100%; text-align: left; justify-content: flex-start; padding: 12px 16px; font-weight: 600; color: var(--color-expense); background: var(--color-expense-bg); border: 1px solid var(--color-expense);">
                  🔄 ${window.I18n.t('history.bulkRecurring.withFuture')}
                </button>
              </div>
            `,
            saveText: window.I18n.t('common.cancel'),
            showDelete: false,
            // 1.0.1 (BUG-20): saveText is already the "Cancel" — no second
            // footer Cancel, and it stays secondary under the in-content
            // destructive options.
            showCancel: false,
            saveClass: 'btn-secondary',
            onSave: (closeModal) => closeModal()
          });

          setTimeout(() => {
            const btnOnlySelected = document.getElementById('btn-delete-only-selected');
            const btnSelectedFuture = document.getElementById('btn-delete-selected-future');

            if (btnOnlySelected) {
              btnOnlySelected.addEventListener('click', () => {
                window.Store.dispatch('DELETE_BULK_TRANSACTIONS', { ids: selectedIds, deleteFuture: false });
                if (window.Components.Modal.hide) window.Components.Modal.hide();
              });
            }
            if (btnSelectedFuture) {
              btnSelectedFuture.addEventListener('click', () => {
                window.Store.dispatch('DELETE_BULK_TRANSACTIONS', { ids: selectedIds, deleteFuture: true });
                if (window.Components.Modal.hide) window.Components.Modal.hide();
              });
            }
          }, 10);
        }
      };

      const btnBulkDeleteHeader = container.querySelector('#btn-bulk-delete-header');
      if (btnBulkDeleteHeader) btnBulkDeleteHeader.addEventListener('click', handleBulkDelete);

      // Paid action buttons handler
      container.querySelectorAll('.swipe-action-btn.paid').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const txId = btn.dataset.id;
          if (txId) {
            window.Store.dispatch('TOGGLE_TRANSACTION_PAID', { id: txId });
          }
        });
      });

      // Edit action buttons handler
      container.querySelectorAll('.swipe-action-btn.edit').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const txId = btn.dataset.id;
          if (txId) {
            window.Router.navigate('#edit?id=' + txId);
          }
        });
      });

      // Delete action buttons handler
      container.querySelectorAll('.swipe-action-btn.delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const txId = btn.dataset.id;
          if (!txId) return;
          const currentStoreState = window.Store.getState();
          const txToDelete = currentStoreState.transactions.find(t => t.id === txId);
          if (!txToDelete) return;

          if (txToDelete.recurrence && txToDelete.recurrence.seriesId) {
            // 1.0.3 (BUG-103): the same three-scope sheet as the edit screen
            // (was an inline two-option sheet with no 'All')
            window.Components.RecurringDeleteModal.show({
              onlyThis: () => window.Store.dispatch('DELETE_TRANSACTION', { id: txId }),
              thisAndFuture: () => window.Store.dispatch('DELETE_TRANSACTION', { id: txId, deleteFuture: true }),
              allTransactions: () => window.Store.dispatch('DELETE_TRANSACTION', { id: txId, deleteAll: true })
            });
          } else {
            window.Components.Modal.show({
              title: window.I18n.t('history.deleteOne.title'),
              content: `<p style="color: var(--text-secondary);">${window.I18n.t('history.bulkDelete.confirm', { count: 1 })} <strong>${window.I18n.t('common.cannotUndo')}</strong></p>`,
              saveText: window.I18n.t('common.cancel'),
              showDelete: true,
              onSave: (closeModal) => closeModal(),
              onDelete: (closeModal) => {
                window.Store.dispatch('DELETE_TRANSACTION', { id: txId });
                closeModal();
              }
            });
          }
        });
      });

      // 1.2.2 (HG-11): one gesture controller for the rows (was a touch
      // handler per row and a separate long-press timer, which fought).
      this._wireRows(container);
      // D10: #router-view outlives the render, so its listeners are swapped
      // (not stacked) on every attach and removed in destroy()
      if (container._historyCloseRows) {
        container.removeEventListener('scroll', container._historyCloseRows);
        container.removeEventListener('pointerdown', container._historyTapOutside);
      }
      container._historyCloseRows = () => { if (this._closeOpenRows) this._closeOpenRows(); };
      container._historyTapOutside = (e) => {
        if (!e.target.closest || !e.target.closest('.swipe-container')) container._historyCloseRows();
      };
      container.addEventListener('scroll', container._historyCloseRows, { passive: true });
      container.addEventListener('pointerdown', container._historyTapOutside);

      // v0.80: re-tapping the History nav item while already on History fires
      // this router event (it previously had no listener — dead code); it is
      // now the explicit "take me back to today" gesture alongside the pill.
      if (container._historyReTapHandler) {
        window.removeEventListener('scroll-history-to-today', container._historyReTapHandler);
      }
      container._historyReTapHandler = () => this.scrollToToday(container);
      window.addEventListener('scroll-history-to-today', container._historyReTapHandler);

      // v0.80: scroll to today only when ENTERING History. On same-view
      // re-renders (selection mode, checkbox taps, paid/filter toggles) the
      // unconditional call yanked the list back to today and lost the user's
      // place — main.js now preserves scrollTop across those renders instead.
      if (isEntry !== false) this.scrollToToday(container);
    },

    // 1.2.2 (HG-11): the row gestures of History — swipe to reveal the
    // actions, long press to start selecting, tap to open or (while
    // selecting) to pick. Pointer events on the list, and the rows carry
    // touch-action: pan-y: a vertical drag is the browser's own scroll (it
    // sends pointercancel), only a sideways drag is ours. The old per-row
    // non-passive touchmove made every scroll wait on the main thread, and
    // the :active scale fought the drag's transform. The action buttons stay
    // hidden until a row opens (.is-open): a fast scroll showed them through
    // rows WebKit had not painted yet.
    _wireRows(container) {
      const list = container.querySelector('#history-list');
      if (!list) return;
      const view = this;
      const OPEN_LEFT = -110;   // Edit + Delete
      const OPEN_LEFT_ONE = -62; // 1.3.1 (BUG-179): an opening balance has Edit only
      const OPEN_RIGHT = 70;    // Paid
      const SLOP = 8;
      const HOLD_MS = 450;      // D11 (was 500)
      const FLICK = 0.35;       // px per ms
      let g = null;             // the gesture in progress
      let holdTimer = null;

      const contentOf = (row) => row.querySelector('.swipe-content');
      const offsetOf = (row) => Number(row.dataset.offset || 0);
      const hasPaid = (row) => !!row.querySelector('.swipe-action-btn.paid');
      const openLeft = (row) => row.querySelector('.swipe-action-btn.delete') ? OPEN_LEFT : OPEN_LEFT_ONE;
      const cancelHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };

      const setX = (row, x) => {
        const c = contentOf(row);
        if (!c) return;
        c.style.transition = 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1)';
        c.style.transform = x ? `translateX(${x}px)` : '';
        row.dataset.offset = String(x);
        if (x) { row.classList.add('is-open'); return; }
        // closing: the buttons go only once the card covers them again
        const done = () => { if (offsetOf(row) === 0) row.classList.remove('is-open'); };
        c.addEventListener('transitionend', done, { once: true });
        setTimeout(done, 340);
      };
      const openRows = () => Array.from(list.querySelectorAll('.swipe-container.is-open'));
      const closeAll = (except) => openRows().forEach(r => { if (r !== except && offsetOf(r) !== 0) setX(r, 0); });
      // D10: the list's scroll and a tap outside the rows close an open row
      // (attachEvents' container listeners call this; a sideways drag never
      // scrolls, so it cannot close the row it is moving)
      view._closeOpenRows = () => { if (!g || g.axis !== 'x') closeAll(); };

      list.addEventListener('pointerdown', (e) => {
        if (!e.isPrimary || e.button !== 0) return;
        if (e.target.closest('.swipe-action-btn')) return;
        const content = e.target.closest('.swipe-content');
        const row = content && content.closest('.swipe-container');
        if (!row) return;
        view._swallowClick = false;
        cancelHold();
        const selecting = window.Store.getState().isSelectionMode === true;
        const anyOpen = openRows().some(r => offsetOf(r) !== 0);
        g = { row, id: row.dataset.id, x0: e.clientX, y0: e.clientY, start: offsetOf(row), x: offsetOf(row),
              axis: null, pid: e.pointerId, lastX: e.clientX, lastT: e.timeStamp, v: 0, selecting };
        if (selecting || anyOpen) return;
        if (row.dataset.opening) return; // 1.3.1 (BUG-179): a long press never selects an opening balance
        holdTimer = setTimeout(() => {
          holdTimer = null;
          if (!g || g.axis) return;
          g.held = true;
          // the click that ends this press must not toggle the row back
          view._swallowClick = true;
          const H = window.Components.Haptics;
          if (H && H._plugin && H._plugin()) H.light();
          else if (window.navigator && typeof window.navigator.vibrate === 'function') {
            try { window.navigator.vibrate(30); } catch (_) { /* optional */ }
          }
          window.Store.dispatch('TOGGLE_SELECTION_MODE', { active: true });
          window.Store.dispatch('TOGGLE_TRANSACTION_SELECTION', { id: g.id });
        }, HOLD_MS);
      });

      list.addEventListener('pointermove', (e) => {
        if (!g || e.pointerId !== g.pid) return;
        const dx = e.clientX - g.x0;
        const dy = e.clientY - g.y0;
        if (!g.axis) {
          if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
          cancelHold();
          if (g.selecting || g.held || Math.abs(dy) >= Math.abs(dx)) { g.axis = 'y'; return; }
          g.axis = 'x';
          closeAll(g.row);
          g.row.classList.add('is-open');
          try { contentOf(g.row).setPointerCapture(e.pointerId); } catch (_) { /* capture is a nicety */ }
        }
        if (g.axis !== 'x') return;
        const maxRight = hasPaid(g.row) ? 90 : 0;
        let x = g.start + dx;
        const limitLeft = openLeft(g.row) - 20;
        if (x < limitLeft) x = limitLeft + (x - limitLeft) * 0.2;
        if (x > maxRight) x = maxRight + (x - maxRight) * 0.2;
        const dt = e.timeStamp - g.lastT;
        if (dt > 0) g.v = (e.clientX - g.lastX) / dt;
        g.lastX = e.clientX;
        g.lastT = e.timeStamp;
        g.x = x;
        const c = contentOf(g.row);
        c.style.transition = 'none';
        c.style.transform = `translateX(${x}px)`;
      });

      const finish = (e) => {
        if (!g || e.pointerId !== g.pid) return;
        cancelHold();
        const cur = g;
        g = null;
        if (cur.axis !== 'x') return;
        view._swallowClick = true; // a drag is not a tap
        const paid = hasPaid(cur.row);
        let target = 0;
        const left = openLeft(cur.row);
        if (cur.v < -FLICK) target = cur.start > 0 ? 0 : left;
        else if (cur.v > FLICK) target = cur.start < 0 ? 0 : (paid ? OPEN_RIGHT : 0);
        else if (cur.x <= left / 2) target = left;
        else if (paid && cur.x >= OPEN_RIGHT / 2) target = OPEN_RIGHT;
        setX(cur.row, target);
      };
      list.addEventListener('pointerup', finish);
      list.addEventListener('pointercancel', finish);

      // Once a drag is sideways, the browser's own gesture is cancelled:
      // Chromium (Android WebView) otherwise runs it as a scroll that goes
      // nowhere and then eats the next tap — the first tap on Edit or Delete
      // after a swipe did nothing. A vertical drag is never cancelled, and
      // once the browser scrolls, its touchmoves are not blocking anyway.
      list.addEventListener('touchmove', (e) => {
        if (g && g.axis === 'x' && e.cancelable) e.preventDefault();
      }, { passive: false });

      // a press held for selection must not open the browser's menu
      list.addEventListener('contextmenu', (e) => {
        if (e.target.closest('.swipe-content') && (holdTimer || view._swallowClick)) e.preventDefault();
      });

      list.addEventListener('click', (e) => {
        if (e.target.closest('.swipe-action-btn')) return; // their own handlers
        const item = e.target.closest('.list-item[data-id]');
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        // e.detail 0 = a keyboard activation (main.js el.click()), never swallowed
        if (view._swallowClick && e.detail !== 0) { view._swallowClick = false; return; }
        view._swallowClick = false;
        const txId = item.dataset.id;
        if (window.Store.getState().isSelectionMode) {
          window.Store.dispatch('TOGGLE_TRANSACTION_SELECTION', { id: txId });
          return;
        }
        // a tap while a row is open only closes it
        if (openRows().some(r => offsetOf(r) !== 0)) { closeAll(); return; }
        window.Router.navigate('#edit?id=' + txId);
      });
    },

    scrollToToday(container) {
      // v0.80: local-time date parts — render() groups days in local time, and
      // the old toISOString() (UTC) targeted the wrong day near midnight.
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const dateGroups = Array.from(container.querySelectorAll('.date-group-container[id^="tx-"]'));
      const targetGroup = dateGroups.find(g => g.id === `tx-${today}`) || 
                          dateGroups.filter(g => g.id < `tx-${today}`).sort((a,b) => b.id.localeCompare(a.id))[0];

      if (targetGroup) {
        requestAnimationFrame(() => {
          const stickyHeader = document.getElementById('history-sticky-header');
          const headerHeight = stickyHeader ? stickyHeader.offsetHeight : 180;
          // Calculate the target Y with a padding offset to ensure date header is visible
          const targetY = targetGroup.offsetTop - headerHeight - 16;
          container.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
        });
      } else {
        requestAnimationFrame(() => {
          container.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
    },

    destroy() {
      this._selRendered = null; // 1.2.2 (HG-11): no flips on the next visit's first render
      this._swallowClick = false;
      this._closeOpenRows = null;
      // Cleanup window-level listeners
      const routerView = document.getElementById('router-view');
      if (routerView && routerView._historyCloseRows) {
        routerView.removeEventListener('scroll', routerView._historyCloseRows);
        routerView.removeEventListener('pointerdown', routerView._historyTapOutside);
        routerView._historyCloseRows = null;
        routerView._historyTapOutside = null;
      }
      if (routerView && routerView._historyReTapHandler) {
        window.removeEventListener('scroll-history-to-today', routerView._historyReTapHandler);
      }
    }
  },

  // -------------------------
  // ADD TRANSACTION VIEW (Phase 4)
  // -------------------------
  AddTransactionView: {
    // 1.2.0 (UX-10): one attachment tile of the form's strip. An image gets
    // its thumbnail src in attachEvents (Attachments.displayUrl is async).
    _attachmentTileHtml(meta) {
      const name = String(meta.name || '');
      const id = String(meta.id || '');
      const thumb = meta.kind === 'pdf'
        ? '<span class="tx-attachment-pdf"><i data-lucide="file-text" aria-hidden="true"></i></span>'
        : `<img class="tx-attachment-img" alt="" data-att-img="${escapeAttr(id)}">`;
      return `<div class="tx-attachment" data-attachment="${escapeAttr(id)}">`
        + `<button type="button" class="tx-attachment-open" data-attachment-open="${escapeAttr(id)}" aria-label="${escapeAttr(window.I18n.t('attach.open', { name }))}">${thumb}<span class="tx-attachment-name">${esc(name)}</span></button>`
        + `<button type="button" class="tx-attachment-remove" data-attachment-remove="${escapeAttr(id)}" aria-label="${escapeAttr(window.I18n.t('attach.remove', { name }))}"><i data-lucide="x" aria-hidden="true"></i></button>`
        + '</div>';
    },
    _attAdded: null, // Map id → meta: files stored by this visit, not saved yet
    _attUrls: null, // thumbnail URLs handed out by Attachments.displayUrl
    _attFormKey: null,

    // 1.0.2 (BUG-25): an opening balance is owned by its account (UPDATE_ACCOUNT).
    // The form has no opening-balance mode: it showed a -€450 card opening as
    // "Income 450" and an untouched Update stored income +450. This read-only
    // panel has no form fields, so attachEvents bails (no #tx-type) and the
    // Router's dirty-form check stays false (Back is plain).
    // 1.3.2 (AB-7): an edit opened from Analytics' transaction sheet
    // (#edit?id=…&from=analytics) saves, deletes and closes back to Analytics;
    // every other edit to History. A whitelist: no other value is read.
    _exitRoute() {
      const p = window.Router && typeof window.Router.getParams === 'function' ? window.Router.getParams() : {};
      return p && p.from === 'analytics' ? 'analytics' : 'transactions';
    },

    _renderOpeningBalancePanel(tx, state) {
      const acc = state.accounts.find(a => a.id === tx.accountId);
      const amount = window.Store.formatCurrency(Number(tx.amount) || 0, acc && acc.currency); // signed
      let dateLabel = '';
      try {
        dateLabel = new Intl.DateTimeFormat(window.Store.getLocale(), { dateStyle: 'long' }).format(new Date(tx.date + 'T12:00:00'));
      } catch (e) { /* undated or invalid row: no date line */ }
      const meta = [acc ? acc.name : '', dateLabel].filter(Boolean).map(esc).join(' · ');
      return `
        <div class="container" id="ob-panel" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
            <h1 class="header-title" style="margin: 0;">${esc(window.I18n.t('account.openingBalance'))}</h1>
            <a href="#transactions" data-router-leave aria-label="${escapeAttr(window.I18n.t('common.close'))}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>
          <div class="card" style="text-align: center; margin-bottom: var(--space-6);">
            <div class="${Number(tx.amount) < 0 ? 'text-expense' : 'text-balance'}" style="font-family: var(--font-family-display); font-size: var(--text-4xl); font-weight: 800; margin: var(--space-4) 0 var(--space-2);">${esc(amount)}</div>
            ${meta ? `<p class="text-secondary" style="margin: 0 0 var(--space-4);">${meta}</p>` : ''}
            <p style="font-size: var(--text-sm); color: var(--text-secondary); margin: 0;">${esc(window.I18n.t('form.openingBalanceInfo'))}</p>
          </div>
          ${acc ? `<a id="btn-ob-edit-account" class="btn btn-primary" href="#edit-account?id=${escapeAttr(encodeURIComponent(acc.id))}" style="display: block; width: 100%; padding: var(--space-4); font-size: 1.1rem; border-radius: var(--radius-lg); text-align: center; text-decoration: none;">${esc(window.I18n.t('account.editTitle'))}</a>` : ''}
        </div>
      `;
    },

    render(state) {
      if (state.accounts.length === 0) {
        return `
          <div class="container" style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; text-align: center;">
            <div style="font-size: 3rem; margin-bottom: 16px;">🏦</div>
            <h2 style="margin-bottom: 8px;">${window.I18n.t('form.needAccountTitle')}</h2>
            <p class="text-secondary" style="margin-bottom: 24px;">${window.I18n.t('form.needAccountBody')}</p>
            <a href="#accounts" class="btn btn-primary" style="width: auto;">${window.I18n.t('form.goToAccounts')}</a>
          </div>
        `;
      }
      
      const params = window.Router ? window.Router.getParams() : {};
      const editId = params.id;
      const txToEdit = editId ? state.transactions.find(t => t.id === editId) : null;
      
      if (editId && !txToEdit) { // 1.0.2 (BUG-87): Go Back leaves this dead end (data-router-leave), no loop
        return `<div class="container" style="padding-top: 40px; text-align: center;"><p>${window.I18n.t('form.txNotFound')}</p><a href="#transactions" data-router-leave class="btn btn-primary" style="display: inline-block; width: auto; padding: 8px 16px;">${window.I18n.t('common.goBack')}</a></div>`;
      }
      
      const isEdit = !!txToEdit;
      // 1.0.2 (BUG-25): one guard for every entry point (History tap,
      // swipe-edit, category detail).
      if (txToEdit && txToEdit.type === 'opening_balance') {
        return window.Views.AddTransactionView._renderOpeningBalancePanel(txToEdit, state);
      }

      // Setup initial values
      let initialType = 'expense';
      let initialAmount = '';
      let initialDate = window.Store._todayYMD(); // 1.0.2 (BUG-38): the LOCAL day that balances and History use
      let initialTime = (window.Store && typeof window.Store._getSystemTimeString === 'function')
        ? window.Store._getSystemTimeString().substring(0, 5)
        : new Date().toTimeString().substring(0, 5);
      let initialNote = '';
      let initialTags = [];
      let initialAccount = '';
      let initialCategory = window._pendingCategorySelection || '';
      let initialToAccount = '';
      let initialIsRecurrent = false;
      // v0.82: paid by default — absence of isPaid means paid app-wide.
      let initialIsPaid = true;
      let initialRecurrenceEndDate = '';
      let initialRecurrenceInterval = '1';
      let initialRecurrenceFreq = 'months';
      let initialRecurrenceSeriesId = '';
      let initialReceived = ''; // 1.0.2 (BUG-35): a cross-currency transfer's received side
      let initialReceivedCcy = ''; // 1.0.2 (BUG-35): its currency, when a draft says so (D-U8-12)

      if (txToEdit) {
        // 1.0.2 (BUG-50): cents only. Under it/es a legacy 1.234 would be re-read as 1234.
        const storedAmount = Number(txToEdit.amount);
        initialAmount = Number.isFinite(storedAmount) ? window.Store.amountInputText(Math.abs(storedAmount)) : ''; // 1.5.0 (BUG-158): the language's own decimal mark
        initialIsPaid = txToEdit.isPaid !== false;
        initialDate = txToEdit.date;
        initialTime = txToEdit.time ? txToEdit.time.substring(0, 5) : initialTime;
        initialNote = txToEdit.comment || txToEdit.note || '';
        initialTags = txToEdit.tags || [];
        initialAccount = txToEdit.accountId;
        if (!initialCategory) initialCategory = txToEdit.categoryId || '';
        
        if (txToEdit.transferRef) {
          initialType = 'transfer';
          // Find the counterpart to know the other account.
          // v0.70: transferRef is the SHARED pair key, not the counterpart's id
          // (see ADD_TRANSFER — both legs are stamped with the same generated
          // ref). Matching it against t.id never hit, so initialToAccount stayed
          // '' and the select fell back to the first account alphabetically —
          // saving then sent the wrong incomeAccountId to UPDATE_TRANSFER, or
          // tripped the "Cannot transfer to the same account" alert. Match the
          // way the store does (store.js UPDATE_TRANSACTION).
          const counterpart = state.transactions.find(t => t.transferRef === txToEdit.transferRef && t.id !== txToEdit.id);
          if (counterpart) {
            // "Expense" side of a transfer is the "From" account
            if (txToEdit.type === 'expense') {
              initialAccount = txToEdit.accountId;
              initialToAccount = counterpart.accountId;
            } else {
              // We tapped the "Income" side. Flip it so the form shows cleanly.
              initialAccount = counterpart.accountId;
              initialToAccount = txToEdit.accountId;
            }
            // 1.0.2 (BUG-35): the amount field is the SENT side (From's
            // symbol); the received side has its own field. Equal legs across
            // currencies = the pre-1.0.2 1:1 signature → open EMPTY so a save
            // needs what arrived (D-U8-4).
            const sent = txToEdit.type === 'expense' ? txToEdit : counterpart;
            const got = txToEdit.type === 'expense' ? counterpart : txToEdit;
            initialAmount = window.Store.amountInputText(Math.abs(sent.amount)); // 1.5.0 (BUG-158)
            if (!window.Store._sameCurrency(sent.accountId, got.accountId) && Math.abs(sent.amount) !== Math.abs(got.amount)) {
              initialReceived = String(Math.round(Math.abs(got.amount) * 100) / 100);
            }
          }
        } else {
          initialType = txToEdit.type === 'opening_balance' ? 'income' : txToEdit.type;
        }

        if (txToEdit.recurrence) {
          initialIsRecurrent = true;
          // 1.0.2 (BUG-26): the SERIES' schedule (armed member, or the last
          // payment of a stopped series) — never this member's stale copy
          const sched = (window.Store && typeof window.Store.getSeriesSchedule === 'function'
            && window.Store.getSeriesSchedule(txToEdit.recurrence.seriesId)) || txToEdit.recurrence;
          initialRecurrenceEndDate = sched.endDate || '';
          initialRecurrenceInterval = sched.interval || '1';
          initialRecurrenceFreq = sched.frequency || 'months';
          initialRecurrenceSeriesId = txToEdit.recurrence.seriesId || '';
        }
      }

      // 1.2.0 (UX-10): the row's attachments (a transfer's live on its
      // expense leg; a leg restored from elsewhere is read as a fallback)
      let initialAttachments = [];
      if (txToEdit) {
        const legs = txToEdit.transferRef ? state.transactions.filter(t => t.transferRef === txToEdit.transferRef) : [txToEdit];
        const has = (t) => Array.isArray(t.attachments) && t.attachments.length > 0;
        const holder = legs.find(t => t.type === 'expense' && has(t)) || legs.find(has);
        if (holder) initialAttachments = holder.attachments.slice();
      }

      // 1.2.2 (HG-15 WG-2): a phone widget's Quick add opens New log on its
      // type (#add?type=income). A new log only; the draft below still wins.
      if (!isEdit && ['expense', 'income', 'transfer'].includes(params.type)) initialType = params.type;

      // Apply temporary draft form state if available (e.g. while adding a new category)
      if (window._draftTxFormState) {
        const draft = window._draftTxFormState;
        if (Array.isArray(draft.attachments)) initialAttachments = draft.attachments; // 1.2.0 (UX-10)
        if (draft.type) initialType = draft.type;
        if (draft.amount !== undefined) initialAmount = draft.amount;
        if (draft.date) initialDate = draft.date;
        if (draft.time) initialTime = draft.time;
        if (draft.note !== undefined) initialNote = draft.note;
        if (draft.tags) initialTags = draft.tags;
        if (draft.account) initialAccount = draft.account;
        if (draft.transferTo) initialToAccount = draft.transferTo;
        if (draft.receivedAmount !== undefined) initialReceived = draft.receivedAmount; // 1.0.2 (BUG-35)
        if (draft.receivedCcy) initialReceivedCcy = draft.receivedCcy; // 1.0.2 (BUG-35, D-U8-12)
        if (draft.category) initialCategory = draft.category;
        if (draft.isRecurrent !== undefined) initialIsRecurrent = draft.isRecurrent;
        if (draft.isPaid !== undefined) initialIsPaid = draft.isPaid;
        if (draft.recurrenceEndDate !== undefined) initialRecurrenceEndDate = draft.recurrenceEndDate;
        if (draft.recurrenceInterval !== undefined) initialRecurrenceInterval = draft.recurrenceInterval;
        if (draft.recurrenceFreq !== undefined) initialRecurrenceFreq = draft.recurrenceFreq;
        if (draft.recurrenceSeriesId !== undefined) initialRecurrenceSeriesId = draft.recurrenceSeriesId;
        // 1.4.0 (QA-5, Q14): a form Quick add filled in counts as changed
        if (draft.quickAdd && window.Router && typeof window.Router.markPrefilled === 'function') window.Router.markPrefilled();
        delete window._draftTxFormState;
      }

      // 1.3.1 (BUG-75): the form a loan's "Track this payment?" opened says
      // which loan it tracks and what that loan expects.
      const loanTrack = (!isEdit && state.pendingLoanLink && initialRecurrenceSeriesId &&
        initialRecurrenceSeriesId === state.pendingLoanLink.seriesId) ? window.Views._loanTrack() : null;
      const loanTrackBanner = loanTrack ? `
          <p id="tx-loan-track" style="display: flex; align-items: center; justify-content: center; gap: 6px; margin: 0 0 var(--space-3); font-size: var(--text-sm); color: var(--text-secondary); text-align: center; overflow-wrap: anywhere;">
            <i data-lucide="link" aria-hidden="true" style="width: 14px; height: 14px; flex-shrink: 0;"></i>
            <span>${window.I18n.t('debt.track.banner', { name: esc(loanTrack.name), amount: window.Store.formatCurrency(loanTrack.amountC / 100) })}</span>
          </p>` : '';

      // 1.5.0 (GL-5d, Q4): a goal's transfer says which goal it pays into; an
      // edit here is followed by the goal (Store._syncGoalLinks)
      const txGoal = txToEdit && txToEdit.goalId ? window.Store.getGoal(txToEdit.goalId) : null;
      const goalBanner = txGoal ? `
          <p id="tx-goal-link" style="display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px; margin: 0 0 var(--space-3); font-size: var(--text-sm); color: var(--text-secondary); text-align: center; overflow-wrap: anywhere;">
            <i data-lucide="piggy-bank" aria-hidden="true" style="width: 14px; height: 14px; flex-shrink: 0;"></i>
            <span>${esc(window.I18n.t('goals.tx.partOf', { name: txGoal.name }))}</span>
            <a href="#goal?id=${encodeURIComponent(txGoal.id)}" data-router-leave style="color: var(--text-primary); font-weight: 600;">${window.I18n.t('goals.tx.open')}</a>
          </p>` : '';

      if (window._pendingCategorySelection) {
        initialCategory = window._pendingCategorySelection;
        delete window._pendingCategorySelection;
      }

      // 1.0.2 (BUG-39): a NEW log starts on the Default Wallet; if none is set or
      // it was deleted, on the first account of the list (createAccountOptions'
      // order — the user's order since 1.2.2 HG-12).
      // Placed after the draft so the add-category round trip keeps the user's
      // pick. It also repairs a draft or loan prefill carrying a deleted id.
      // The currency prefix and the transfer From/To follow initialAccount.
      if (!isEdit && !state.accounts.some(a => a.id === initialAccount)) {
        const def = state.accounts.find(a => a.id === state.defaultAccountId);
        const first = window.Store.orderedAccounts(state.accounts)[0];
        initialAccount = (def || first).id; // accounts is non-empty here (the empty state returned above)
      }

      const disableToggles = ''; // Allow switching even in edit mode now that save logic is improved
      
      return `
        <div class="container" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
            <h1 class="header-title" style="margin: 0;">${isEdit ? window.I18n.t('form.editLog') : window.I18n.t('form.newLog')}</h1>
            <a href="#${isEdit ? window.Views.AddTransactionView._exitRoute() : 'dashboard'}" data-router-leave aria-label="${window.I18n.t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>
          
          <!-- Type Toggle -->
          <div style="display: flex; background: var(--bg-surface); border-radius: var(--radius-sm); padding: 4px; margin-bottom: var(--space-8); ${disableToggles}">
            <button id="toggle-expense" class="btn ${initialType === 'expense' ? 'btn-danger' : ''}" style="flex: 1; border-radius: var(--radius-sm); padding: 8px 4px; font-size: 13px; color: ${initialType === 'expense' ? '' : 'var(--text-secondary)'}; background: ${initialType === 'expense' ? '' : 'transparent'};">${window.I18n.t('form.expense')}</button>
            <button id="toggle-income" class="btn ${initialType === 'income' ? 'btn-income' : ''}" style="flex: 1; border-radius: var(--radius-sm); padding: 8px 4px; font-size: 13px; color: ${initialType === 'income' ? '' : 'var(--text-secondary)'}; background: ${initialType === 'income' ? '' : 'transparent'};">${window.I18n.t('form.income')}</button>
            <button id="toggle-transfer" class="btn ${initialType === 'transfer' ? 'btn-primary' : ''}" style="flex: 1; border-radius: var(--radius-sm); padding: 8px 4px; font-size: 13px; color: ${initialType === 'transfer' ? '' : 'var(--text-secondary)'}; background: ${initialType === 'transfer' ? '' : 'transparent'};">${window.I18n.t('common.transfer')}</button>
          </div>
          
          <input type="hidden" id="tx-type" value="${initialType}">
          ${isEdit ? `<input type="hidden" id="tx-edit-id" value="${editId}">` : ''}
          ${isEdit && initialType==='transfer' ? `<input type="hidden" id="tx-transfer-ref" value="${txToEdit.transferRef}">` : ''}
          
          ${loanTrackBanner}
          ${goalBanner}
          <!-- Large Amount Input -->
          <div class="amount-input-group">
            <span id="currency-symbol" style="color: var(--text-tertiary); font-size: var(--text-2xl); font-family: var(--font-family-display);" aria-hidden="true">${window.Store.getCurrencySymbol(window.Store.getAccountCurrency(initialAccount))}</span>
            <label for="tx-amount" class="visually-hidden">${window.I18n.t('form.amount')}</label>
            <input type="text" id="tx-amount" data-moneypad class="amount-input ${initialType === 'expense' ? 'text-expense' : (initialType === 'income' ? 'text-income' : 'text-transfer')}" placeholder="0.00" inputmode="decimal" autocomplete="off" value="${escapeAttr(initialAmount)}" style="width: auto; max-width: 200px;">
          </div>
          
          <div class="card" style="margin-bottom: var(--space-6);">
            <div class="form-group" id="group-account">
              <label class="form-label" id="label-account" for="tx-account">${initialType === 'transfer' ? window.I18n.t('form.fromAccount') : window.I18n.t('common.account')}</label>
              <select id="tx-account" class="form-control" style="appearance: none;">
                ${createAccountOptions(state.accounts, initialAccount)}
              </select>
            </div>
            
            <div class="form-group" id="group-transfer-to" style="display: ${initialType === 'transfer' ? 'block' : 'none'};">
              <label class="form-label" for="tx-transfer-to">${window.I18n.t('form.toAccount')}</label>
              <select id="tx-transfer-to" class="form-control" style="appearance: none;">
                ${createAccountOptions(state.accounts, initialToAccount)}
              </select>
            </div>

            <!-- 1.0.2 (BUG-35): only for a transfer between two currencies -->
            <div class="form-group" id="group-received" style="display: none;">
              <label class="form-label" id="label-received" for="tx-received-amount"></label>
              <div style="display: flex; align-items: center; gap: var(--space-2);">
                <span id="received-currency-symbol" aria-hidden="true" style="color: var(--text-tertiary); font-weight: 700;"></span>
                <input type="text" id="tx-received-amount" data-moneypad class="form-control" placeholder="0.00" inputmode="decimal" autocomplete="off"
                       data-ccy="${escapeAttr(initialReceivedCcy || window.Store.getAccountCurrency(initialToAccount))}" value="${escapeAttr(initialReceived)}">
              </div>
              <p id="tx-received-hint" style="margin: var(--space-2) 0 0; font-size: var(--text-xs); color: var(--text-tertiary);"></p>
            </div>

            <div class="form-group" id="group-category" style="display: ${initialType === 'transfer' ? 'none' : 'block'};">
              <div class="form-label" style="display:flex; justify-content: space-between;">
                <label for="tx-category">${window.I18n.t('form.category')}</label>
                <button id="btn-add-category" class="btn-text" style="color: var(--color-accent); cursor: pointer; border: none; background: transparent; font-weight: 600; font-size: inherit; padding: 16px 0 8px; margin: -16px 0 -8px;">${window.I18n.t('form.addCustom')}</button>
              </div>
              <select id="tx-category" class="form-control" style="appearance: none;" data-initial="${initialCategory}">
                <!-- Will be populated via JS based on type -->
              </select>
            </div>
            
            <div class="form-group">
              <label class="form-label" for="tx-date">${window.I18n.t('form.date')}</label>
              <input type="date" id="tx-date" class="form-control" value="${initialDate}">
            </div>
            ${state.enableTimeInput ? `
            <div class="form-group" id="group-time">
              <label class="form-label" for="tx-time">${window.I18n.t('form.time')}</label>
              <input type="time" id="tx-time" class="form-control" value="${initialTime}">
            </div>
            ` : ''}
            
            <div class="form-group" style="position: relative;">
              <label class="form-label" for="tx-tags-input">${window.I18n.t('form.tags')}</label>
              <div id="tx-tags-container" class="form-control" style="display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 8px; min-height: 44px; align-items: center; border: 1px solid var(--color-border); border-radius: var(--radius-md); width: 100%; max-width: 100%; box-sizing: border-box;">
                ${initialTags.map(tagChipHtml).join('')}
                <input type="text" id="tx-tags-input" readonly inputmode="none" aria-haspopup="dialog" placeholder="${window.I18n.t('form.addTagPlaceholder')}" autocomplete="off" style="border: none; background: transparent; outline: none; flex: 1; min-width: 100px; font-family: inherit; font-size: inherit; color: var(--text-primary);">
                <span class="tx-tags-chevron" aria-hidden="true">›</span>
              </div>
            </div>

            <div class="form-group" style="margin-bottom: 0; position: relative;">
              <label class="form-label" for="tx-comment">${window.I18n.t('form.noteOptional')}</label>
              <input type="text" id="tx-comment" class="form-control" placeholder="${window.I18n.t('form.notePlaceholder')}" value="${escapeAttr(initialNote)}" autocomplete="off">
              <div id="tx-comment-autocomplete" style="display: none; position: absolute; top: calc(100% + 4px); left: 0; right: 0; background: var(--bg-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); max-height: 150px; overflow-y: auto; z-index: 100; box-shadow: 0 4px 12px rgba(0,0,0,0.1);" role="listbox"></div>
            </div>

            <div class="card card-elevated" style="padding: var(--space-3); margin-top: var(--space-4); display: flex; flex-direction: column; gap: 12px; background: transparent; border: 1px solid var(--color-border); box-shadow: none;" id="group-paid">
              <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
                <div style="flex: 1;">
                  <strong id="label-tx-paid" style="display: block; font-family: var(--font-family-body); font-size: 1rem; color: var(--text-primary); margin-bottom: 2px;">${window.I18n.t('form.paid')}</strong>
                  <span id="tx-paid-text" style="font-size: var(--text-sm); color: var(--text-secondary);">${initialIsPaid ? window.I18n.t('form.paidOn') : window.I18n.t('form.paidOff')}</span>
                </div>
                <label class="toggle-switch">
                  <input type="checkbox" id="tx-is-paid" aria-labelledby="label-tx-paid" ${initialIsPaid ? 'checked' : ''}>
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <div class="card card-elevated" style="padding: var(--space-3); margin-top: var(--space-4); display: flex; flex-direction: column; gap: 12px; background: transparent; border: 1px solid var(--color-border); box-shadow: none;" id="group-recurring">
              <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
                <div style="flex: 1;">
                  <strong id="label-tx-recurrent" style="display: block; font-family: var(--font-family-body); font-size: 1rem; color: var(--text-primary); margin-bottom: 2px;">${window.I18n.t('form.recurrent')}</strong>
                  <span id="tx-recurrent-text" style="font-size: var(--text-sm); color: var(--text-secondary); cursor: pointer;">${window.I18n.t('form.recurrentDisabled')}</span>
                </div>
                <label class="toggle-switch">
                  <input type="checkbox" id="tx-is-recurrent" aria-labelledby="label-tx-recurrent" ${initialIsRecurrent ? 'checked' : ''}>
                  <span class="slider"></span>
                </label>
              </div>
              <div id="tx-recurrence-end-group" style="display: none; border-top: 1px solid var(--color-border); padding-top: 12px; margin-top: 4px;">
                <label class="form-label" for="tx-recurrence-end-date" style="font-size: 0.9rem; color: var(--text-secondary); margin-bottom: 6px;">${window.I18n.t('form.endDate')}</label>
                <input type="date" id="tx-recurrence-end-date" class="form-control" value="${initialRecurrenceEndDate}">
              </div>
              <input type="hidden" id="tx-recurrence-interval" value="${initialRecurrenceInterval}">
              <input type="hidden" id="tx-recurrence-freq" value="${initialRecurrenceFreq}">
              <input type="hidden" id="tx-recurrence-series-id" value="${escapeAttr(initialRecurrenceSeriesId)}">
            </div>

            <!-- 1.2.0 (UX-10): receipts (photos / PDFs). The row opens the
                 attachment sheet; the three hidden inputs are what it clicks;
                 #tx-attachments-data mirrors the metas (draft + dirty check). -->
            <div class="card card-elevated" style="padding: var(--space-3); margin-top: var(--space-4); display: flex; flex-direction: column; gap: 12px; background: transparent; border: 1px solid var(--color-border); box-shadow: none;" id="group-attachments">
              <div id="tx-attachments-row" class="touch-target" role="button" tabindex="0" aria-label="${escapeAttr(window.I18n.t('attach.title'))}" style="display: flex; align-items: center; justify-content: space-between; width: 100%; cursor: pointer;">
                <div style="flex: 1; min-width: 0;">
                  <strong style="display: block; font-family: var(--font-family-body); font-size: 1rem; color: var(--text-primary); margin-bottom: 2px;">${window.I18n.t('form.attachments')}</strong>
                  <span id="tx-attachments-text" style="font-size: var(--text-sm); color: var(--text-secondary);">${window.I18n.t('form.attachments.count', { count: initialAttachments.length })}</span>
                </div>
                <i data-lucide="paperclip" aria-hidden="true" style="width: 20px; height: 20px; color: var(--text-tertiary); flex-shrink: 0;"></i>
              </div>
              <div id="tx-attachments-strip" class="tx-attachments-strip"${initialAttachments.length ? '' : ' hidden'}>${initialAttachments.map(m => window.Views.AddTransactionView._attachmentTileHtml(m)).join('')}</div>
              <input type="hidden" id="tx-attachments-data" value="${escapeAttr(JSON.stringify(initialAttachments))}">
              <input type="file" id="tx-att-camera" accept="image/*" capture="environment" hidden tabindex="-1" aria-hidden="true">
              <input type="file" id="tx-att-library" accept="image/*" hidden tabindex="-1" aria-hidden="true">
              <input type="file" id="tx-att-pdf" accept="application/pdf,.pdf" hidden tabindex="-1" aria-hidden="true">
            </div>
          </div>
          
          <button id="btn-save-tx" class="btn btn-primary" style="width: 100%; padding: var(--space-4); font-size: 1.1rem; border-radius: var(--radius-lg); margin-bottom: 8px;">${isEdit ? window.I18n.t('form.updateTx') : window.I18n.t('form.saveTx')}</button>

          ${isEdit ? `
            <button id="btn-delete-tx" class="btn" style="width: 100%; padding: var(--space-4); color: var(--color-expense); background: var(--color-expense-bg); border-radius: var(--radius-lg); font-weight: 600;">${window.I18n.t('form.deleteTx')}</button>
          ` : ''}
        </div>
      `;
    },
    attachEvents(container, state) {
      window.StackdHydrateIcons();
      if (state.accounts.length === 0) return;
      // v0.67: render() may emit the "Transaction not found" screen (e.g. the
      // edited tx was just deleted, which re-renders this view before the
      // delete flow navigates away). That markup has no form: bail out instead
      // of crashing on null elements — the crash aborted dispatch mid-flight
      // and stranded the user on the dead edit screen.
      if (!document.getElementById('tx-type')) return;

      const btnExpense = document.getElementById('toggle-expense');
      const btnIncome = document.getElementById('toggle-income');
      const btnTransfer = document.getElementById('toggle-transfer');
      const typeInput = document.getElementById('tx-type');
      const amountInput = document.getElementById('tx-amount');
      // 1.2.0 (UX-8): our own caret (iOS leaves the system one behind on scroll)
      if (amountInput && window.Components.AmountCaret) window.Components.AmountCaret.attach(amountInput);
      const categorySelect = document.getElementById('tx-category');
      const groupCategory = document.getElementById('group-category');
      const groupTransferTo = document.getElementById('group-transfer-to');
      const labelAccount = document.getElementById('label-account');
      // v0.82: live subtitle for the Paid toggle
      const paidToggleEl = document.getElementById('tx-is-paid');
      if (paidToggleEl) {
        paidToggleEl.addEventListener('change', () => {
          const txt = document.getElementById('tx-paid-text');
          if (txt) txt.textContent = paidToggleEl.checked ? window.I18n.t('form.paidOn') : window.I18n.t('form.paidOff');
        });
      }

      const btnSave = document.getElementById('btn-save-tx');
      const btnDelete = document.getElementById('btn-delete-tx');
      const btnAddCategory = document.getElementById('btn-add-category');
      
      // 1.0.1 (BUG-08): the row being edited, to keep its stored category
      // selectable after that category was re-typed (e.g. 'both' → 'expense'
      // while income rows still use it). Without this the typeHint filter
      // resolved the select to '' — which used to wipe the category silently on
      // save and would now block the save with "Choose a category."
      const editIdEl = document.getElementById('tx-edit-id');
      const editedTx = editIdEl ? (state.transactions || []).find(t => t.id === editIdEl.value) : null;
      const editedType = editedTx
        ? (editedTx.transferRef ? 'transfer' : (editedTx.type === 'opening_balance' ? 'income' : editedTx.type))
        : null;

      // Update categories based on Type
      const updateCategories = () => {
        const type = typeInput.value;
        const latestCategories = window.Store.getState().categories;
        // 1.4.0 (OB-2): never the opening-balance category (an edited old correction keeps it below)
        let filteredCategories = window.Store.pickableCategories(latestCategories).filter(c => c.typeHint === type || c.typeHint === 'both');
        if (editedTx && editedTx.categoryId && type === editedType && !filteredCategories.some(c => c.id === editedTx.categoryId)) {
          const stored = latestCategories.find(c => c.id === editedTx.categoryId);
          if (stored) filteredCategories = filteredCategories.concat(stored);
        }
        // Retrieve initial selection constraint
        const initialSelected = categorySelect.getAttribute('data-initial') || categorySelect.value;
        categorySelect.innerHTML = createCategoryOptions(filteredCategories, initialSelected, true);
        // 1.5.0 (BUG-100): a category of the other type shows the placeholder, not a blank field
        if (initialSelected) categorySelect.value = filteredCategories.some(c => c.id === initialSelected) ? initialSelected : '';
      };

      // 1.0.2 (BUG-35): "Amount received" shows only for a transfer whose From
      // and To use different currencies. A received figure belongs to the To
      // currency it was typed for (the input's data-ccy): a To change parks it
      // and shows that currency's own (or an empty) field, restoring it on
      // return (D-U8-12) — 117 typed for USD is never saved as £117. data-ccy
      // (not a closure variable) holds it, so a draft round trip keeps it.
      const receivedInput = document.getElementById('tx-received-amount');
      const receivedMemo = {};
      const syncReceived = () => {
        const group = document.getElementById('group-received');
        // by id: the accountSelect/transferToSelect consts below are still in
        // their TDZ when updateUIVisibility first runs
        const from = document.getElementById('tx-account');
        const to = document.getElementById('tx-transfer-to');
        if (!group || !receivedInput || !from || !to) return;
        const fromCcy = window.Store.getAccountCurrency(from.value);
        const toCcy = to.value ? window.Store.getAccountCurrency(to.value) : fromCcy;
        const cross = typeInput.value === 'transfer' && fromCcy !== toCcy;
        group.style.display = cross ? 'block' : 'none';
        if (!cross) { clearFieldError(receivedInput); return; }
        const receivedCcy = receivedInput.dataset.ccy || '';
        if (toCcy !== receivedCcy) {
          receivedMemo[receivedCcy] = receivedInput.value;
          receivedInput.value = receivedMemo[toCcy] || '';
          receivedInput.dataset.ccy = toCcy;
          clearFieldError(receivedInput);
        }
        document.getElementById('label-received').textContent = window.I18n.t('form.amountReceived', { currency: toCcy });
        document.getElementById('received-currency-symbol').textContent = window.Store.getCurrencySymbol(toCcy);
        document.getElementById('tx-received-hint').textContent = window.I18n.t('form.crossCurrencyHint', { from: fromCcy, to: toCcy });
      };

      // Update UI visibility based on Type
      const updateUIVisibility = () => {
        const type = typeInput.value;
        
        // Reset styles for all buttons
        [btnExpense, btnIncome, btnTransfer].forEach(btn => {
          btn.className = 'btn';
          btn.style.color = 'var(--text-secondary)';
          btn.style.background = 'transparent';
        });
        
        // Apply active style
        if (type === 'expense') {
          btnExpense.className = 'btn btn-danger';
          btnExpense.style.color = ''; 
          btnExpense.style.background = '';
          amountInput.className = 'amount-input text-expense';
          groupCategory.style.display = 'block';
          groupTransferTo.style.display = 'none';
          labelAccount.textContent = window.I18n.t('common.account');
        } else if (type === 'income') {
          btnIncome.className = 'btn btn-income';
          btnIncome.style.color = '';
          btnIncome.style.background = '';
          amountInput.className = 'amount-input text-income';
          groupCategory.style.display = 'block';
          groupTransferTo.style.display = 'none';
          labelAccount.textContent = window.I18n.t('common.account');
        } else if (type === 'transfer') {
          btnTransfer.className = 'btn btn-primary';
          btnTransfer.style.color = '';
          btnTransfer.style.background = '';
          amountInput.className = 'amount-input text-transfer';
          groupCategory.style.display = 'none';
          groupTransferTo.style.display = 'block';
          labelAccount.textContent = window.I18n.t('form.fromAccount');
        }

        // 1.0.1 (BUG-08): a type switch rebuilds the options without a change
        // event — drop any stale message left in the (maybe hidden) groups.
        clearFieldError(categorySelect);
        clearFieldError(document.getElementById('tx-transfer-to'));
        syncReceived(); // 1.0.2 (BUG-35)
        updateCategories();
      };

      // Initial populate
      updateUIVisibility();

      // 1.0.1 (BUG-21): the To list never offers the From account. Rebuilding
      // the options (rather than option.hidden, which native mobile pickers
      // don't reliably honor) keeps the current To when it still differs from
      // From; moving From onto the current To swaps (To takes the old From).
      // Render HTML is untouched, so the initial `selected` markup stays.
      const accountSelect = document.getElementById('tx-account');
      const transferToSelect = document.getElementById('tx-transfer-to');
      let syncTo = null; // 1.0.3 (BUG-138): syncTransferTo, for the type toggles below
      if (accountSelect && transferToSelect) {
        let lastFrom = accountSelect.value;
        const syncTransferTo = (isInitial) => {
          const from = accountSelect.value;
          const cur = transferToSelect.value;
          const others = window.Store.getState().accounts.filter(a => a.id !== from);
          // A legacy/corrupt transfer whose two legs sit on the same account:
          // make the user pick To explicitly instead of silently rewriting the
          // counterpart's account; the save check catches the '' placeholder.
          if (isInitial && editIdEl && document.getElementById('tx-transfer-ref') && cur && cur === from && others.length) {
            transferToSelect.innerHTML = `<option value="" selected disabled>${esc(window.I18n.t('form.toAccount'))}</option>` + createAccountOptions(others, '');
            transferToSelect.value = '';
            lastFrom = from;
            return;
          }
          const keep = (cur && cur !== from) ? cur : (lastFrom !== from ? lastFrom : '');
          transferToSelect.innerHTML = createAccountOptions(others, keep);
          if (keep && others.some(a => a.id === keep)) transferToSelect.value = keep;
          lastFrom = from;
        };
        syncTo = syncTransferTo;
        syncTransferTo(true);
        syncReceived(); // 1.0.2 (BUG-35): after BUG-21's initial To fix-up
        accountSelect.addEventListener('change', () => {
          // 1.0.2 (BUG-35): read BEFORE syncTransferTo rebuilds To
          const prevFrom = lastFrom;
          const prevTo = transferToSelect.value;
          const groupReceived = document.getElementById('group-received');
          const wasCross = !!receivedInput && !!groupReceived && groupReceived.style.display !== 'none';
          syncTransferTo(false);
          // From moved onto To → the accounts swapped (BUG-21): each figure
          // follows its account and currency (D-U8-12).
          if (wasCross && accountSelect.value === prevTo && transferToSelect.value === prevFrom) {
            const s = amountInput.value;
            amountInput.value = receivedInput.value;
            receivedInput.value = s;
            receivedInput.dataset.ccy = window.Store.getAccountCurrency(transferToSelect.value);
          }
          clearFieldError(transferToSelect);
          // Adjacent nit: the amount's currency symbol follows the account.
          const sym = document.getElementById('currency-symbol');
          if (sym) sym.textContent = window.Store.getCurrencySymbol(window.Store.getAccountCurrency(accountSelect.value));
          syncReceived(); // 1.0.2 (BUG-35)
        });
        transferToSelect.addEventListener('change', syncReceived); // 1.0.2 (BUG-35)
      }
      
      // Focus amount on load if not edit
      if (!document.getElementById('tx-edit-id')) {
        // 1.2.0 (UX-8): after the view transition (--dur-view 250ms), so
        // WebKit does not paint the caret at the pre-animation rect.
        setTimeout(() => amountInput.focus(), 320);
      }
      
      // Recurrent Logic Display Setup
      const toggleRecurrent = document.getElementById('tx-is-recurrent');
      const recurrentText = document.getElementById('tx-recurrent-text');
      const intervalInput = document.getElementById('tx-recurrence-interval');
      const freqInput = document.getElementById('tx-recurrence-freq');
      
      const updateRecurrentText = () => {
        const endGroup = document.getElementById('tx-recurrence-end-group');
        const endDateInput = document.getElementById('tx-recurrence-end-date');
        
        if (toggleRecurrent && toggleRecurrent.checked) {
          const vInt = intervalInput.value;
          const vFreq = freqInput.value;
          // Whole-sentence key per frequency: word order and gender agreement
          // differ per language ("toutes les 2 semaines" vs "tous les 2 mois").
          recurrentText.textContent = window.I18n.t('form.repeatsEvery.' + vFreq, { count: parseInt(vInt) || 1 });
          recurrentText.style.color = 'var(--text-primary)';
          recurrentText.style.fontWeight = '600';
          recurrentText.style.background = 'var(--bg-surface-sunken)';
          recurrentText.style.padding = '4px 8px';
          recurrentText.style.borderRadius = 'var(--radius-sm)';
          if (endGroup) endGroup.style.display = 'block';
          
          if (!endDateInput.value) {
            const dateInput = document.getElementById('tx-date');
            if (dateInput && dateInput.value) {
              // 1.0.2 (BUG-38): noon-anchored local math. new Date('YYYY-MM-DD') +
              // toISOString() lost a day at DST edges (2026-10-26 -> 2031-10-25).
              endDateInput.value = window.Store._calculateNextRecurrenceDate(dateInput.value, 5, 'years') || '';
            }
          }
        } else if (recurrentText) {
          recurrentText.textContent = window.I18n.t('form.recurrentDisabled');
          recurrentText.style.color = 'var(--text-secondary)';
          recurrentText.style.fontWeight = 'normal';
          recurrentText.style.background = 'transparent';
          recurrentText.style.padding = '0';
          if (endGroup) endGroup.style.display = 'none';
        }
      };

      if (toggleRecurrent) {
        toggleRecurrent.addEventListener('change', updateRecurrentText);
        recurrentText.addEventListener('click', () => {
          if (!toggleRecurrent.checked) return;
          window.Components.FrequencyPicker.show({
            initialInterval: parseInt(intervalInput.value),
            initialFreq: freqInput.value,
            onSelect: (val) => {
              intervalInput.value = val.interval;
              freqInput.value = val.frequency;
              updateRecurrentText();
            }
          });
        });
        updateRecurrentText();
      }

      // 1.0.3 (BUG-138): editing an existing transfer, the type toggles move
      // the form between the pair's two sides. Income is the money that
      // ARRIVED (To account; same currency: the transfer amount, across
      // currencies: Amount received, or the stored income leg when that field
      // is empty — the D-U8-4 1:1 legacy pair); Expense is what LEFT (From and
      // the sent amount); Transfer restores the pair as it was last shown.
      // The snapshot is seeded from the stored pair (so an add-category draft
      // round trip still knows it) and refreshed from the form each time the
      // user leaves Transfer. Values are set directly — no synthetic 'change'
      // (it would run BUG-21's From/To swap). New logs: toggles only restyle.
      const moneyStr = (v) => { const n = Math.abs(Number(v)); return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : ''; };
      let pairSnap = null;
      if (editedTx && editedTx.transferRef) {
        const mate = (state.transactions || []).find(t => t.transferRef === editedTx.transferRef && t.id !== editedTx.id);
        if (mate) {
          const sent = editedTx.type === 'expense' ? editedTx : mate;
          const got = editedTx.type === 'expense' ? mate : editedTx;
          pairSnap = {
            from: sent.accountId,
            to: got.accountId,
            amount: moneyStr(sent.amount),
            gotAccountId: got.accountId,                             // the stored income leg's account
            received: moneyStr(got.amount),                          // the stored income leg
            receivedField: receivedInput ? receivedInput.value : '', // what the field showed
            receivedCcy: (receivedInput && receivedInput.dataset.ccy) || window.Store.getAccountCurrency(got.accountId)
          };
        }
      }
      // income <-> expense re-maps only while the user has not changed the
      // account or amount since the last toggle (set by THEIR events only).
      let pairTouched = false;
      if (pairSnap) {
        if (accountSelect) accountSelect.addEventListener('change', () => { pairTouched = true; });
        amountInput.addEventListener('input', () => { pairTouched = true; });
      }
      const setType = (next) => {
        const prev = typeInput.value;
        if (pairSnap && accountSelect && transferToSelect && prev !== next) {
          const snap = pairSnap;
          if (prev === 'transfer') {
            snap.from = accountSelect.value || snap.from;
            snap.to = transferToSelect.value || snap.to;
            snap.amount = amountInput.value;
            if (receivedInput) {
              snap.receivedField = receivedInput.value;
              snap.receivedCcy = receivedInput.dataset.ccy || snap.receivedCcy;
            }
            pairTouched = false;
          }
          if (next === 'transfer') {
            // all BEFORE updateUIVisibility, so syncReceived neither parks
            // nor clears the received figure
            accountSelect.value = snap.from;
            if (syncTo) syncTo(false);
            transferToSelect.value = snap.to;
            amountInput.value = snap.amount;
            if (receivedInput) {
              receivedInput.value = snap.receivedField || '';
              receivedInput.dataset.ccy = snap.receivedCcy || window.Store.getAccountCurrency(snap.to);
            }
            pairTouched = false;
          } else if (prev === 'transfer' || !pairTouched) {
            const toIncome = next === 'income';
            const same = window.Store._sameCurrency(snap.from, snap.to);
            accountSelect.value = toIncome ? snap.to : snap.from;
            if (syncTo) syncTo(false);
            if (toIncome && !same) {
              // BUG-35 rule: never carry a figure into another currency. The
              // received field counts only in To's currency, and the stored
              // income leg only while To is still the account it was booked on.
              const toCcy = window.Store.getAccountCurrency(snap.to);
              const field = snap.receivedField && snap.receivedCcy === toCcy ? snap.receivedField : '';
              amountInput.value = field || (snap.to === snap.gotAccountId ? snap.received : '');
            } else {
              amountInput.value = snap.amount;
            }
            pairTouched = false;
          }
          clearFieldError(amountInput);
          const sym = document.getElementById('currency-symbol');
          if (sym) sym.textContent = window.Store.getCurrencySymbol(window.Store.getAccountCurrency(accountSelect.value));
        }
        typeInput.value = next;
        updateUIVisibility();
      };

      // Type Toggle handlers
      btnExpense.addEventListener('click', () => setType('expense'));
      btnIncome.addEventListener('click', () => setType('income'));
      btnTransfer.addEventListener('click', () => setType('transfer'));
      

      // Category Creation Modal logic (reusable)
      let previousCategory = categorySelect.value;
      const showNewCategoryModal = (onCreatedCallback) => {
        captureDraftTxFormState(container);
        // v1.13 Stack'd Pro: custom categories are gated on the free plan —
        // the draft is captured above, so "See Pro" can leave safely.
        if (window.Pro && !window.Pro.canAddCategory(window.Store.getState())) {
          window.Components.ProLockModal.show({ feature: 'categories' });
          return;
        }
        let selectedIcon = 'pin';
        window.Components.Modal.show({
          title: window.I18n.t('form.newCategory'),
          content: `
            <div class="form-group">
              <label class="form-label" for="new-cat-name">${window.I18n.t('form.categoryName')}</label>
              <input type="text" id="new-cat-name" class="form-control" placeholder="${window.I18n.t('form.categoryNamePlaceholder')}">
            </div>
            <div class="form-group">
              <label class="form-label">${window.I18n.t('form.icon')}</label>
              <div id="new-cat-icon-selector" class="touch-target" style="cursor: pointer; display: flex; align-items: center; justify-content: space-between; padding: 12px; background: var(--bg-surface-sunken); border-radius: var(--radius-md); border: 1px solid var(--border-color);">
                <span id="selected-icon-display" style="color: var(--color-primary); display: flex; align-items: center; justify-content: center;"><i data-lucide="${selectedIcon}"></i></span>
                <span style="color: var(--text-tertiary); font-size: 0.8rem;">${window.I18n.t('form.changeIcon')}</span>
              </div>
            </div>
          `,
          saveText: window.I18n.t('form.createCategory'),
          onSave: (closeModal) => {
            const nameInput = document.getElementById('new-cat-name');
            const name = window.Store._collapseName(nameInput.value); // 1.0.3 (BUG-153)
            // 1.0.1 (BUG-18): an empty name used to be ignored silently (the
            // sheet just stayed open). 1.0.1 (BUG-11): names are unique across
            // every type, trimmed and case-insensitive — a duplicate broke the
            // by-name CSV restore. The sheet stays open on either error.
            if (!name) {
              showFieldError(nameInput, window.I18n.t('cat.nameRequired'));
              return;
            }
            const clash = window.Store.findCategoryByName(name);
            if (clash) {
              showFieldError(nameInput, window.I18n.t('cat.duplicateName', { name: clash.name }));
              return;
            }
            const newId = window.StackdDB.generateId();
            window._pendingCategorySelection = newId;
            const newCat = { 
              id: newId,
              name, 
              icon: selectedIcon, 
              typeHint: typeInput.value 
            };
            window.Store.dispatch('ADD_CATEGORY', newCat);

            updateCategories();
            categorySelect.value = newId;
            categorySelect.setAttribute('data-initial', newId);
            previousCategory = newId;
            clearFieldError(categorySelect);

            closeModal();

            if (typeof onCreatedCallback === 'function') {
              onCreatedCallback(newCat);
            }
          },
          onClose: () => {
            if (categorySelect.value === 'CREATE_NEW_CATEGORY') {
              categorySelect.value = previousCategory;
            }
          }
        });

        // Attach picker listener
        const iconSelector = document.getElementById('new-cat-icon-selector');
        if (iconSelector) {
          window.StackdHydrateIcons();
          iconSelector.addEventListener('click', () => {
            window.Components.IconPicker.show({
              initialIcon: selectedIcon,
              onSelect: (icon) => {
                selectedIcon = icon;
                const display = document.getElementById('selected-icon-display');
                if (display) {
                  display.innerHTML = `<i data-lucide="${icon}"></i>`;
                  window.StackdHydrateIcons();
                }
              }
            });
          });
        }

        setTimeout(() => {
          const catNameInput = document.getElementById('new-cat-name');
          if (catNameInput) catNameInput.focus();
        }, 100);
      };

      // Category Selection Modal trigger
      const openCategoryModal = () => {
        captureDraftTxFormState(container);
        const currentVal = categorySelect.value;
        const typeHint = typeInput.value;
        window.Components.CategorySelectionModal.show({
          selectedCategoryId: currentVal,
          typeHint: typeHint,
          onSelect: (cat) => {
            const catId = cat ? (cat.id !== undefined ? cat.id : cat) : '';
            categorySelect.value = catId;
            categorySelect.setAttribute('data-initial', catId);
            previousCategory = catId;
            // 1.0.1 (BUG-08): a programmatic .value fires no change event.
            clearFieldError(categorySelect);
            // v0.71: picking an existing category dispatches nothing, so no
            // re-render consumes the draft captured above. Left behind, it
            // would repopulate the NEXT #add visit — including a live
            // recurrence seriesId, which would splice an unrelated transaction
            // into that series. Only the create-category path needs the draft.
            delete window._draftTxFormState;
          },
          onAddNewCategory: (onCreated) => {
            showNewCategoryModal(onCreated);
          }
        });
      };

      categorySelect.addEventListener('mousedown', (e) => {
        e.preventDefault();
        categorySelect.blur();
        openCategoryModal();
      });
      categorySelect.addEventListener('click', (e) => {
        e.preventDefault();
        categorySelect.blur();
        openCategoryModal();
      });
      categorySelect.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openCategoryModal();
        }
      });

      // Add custom category button
      btnAddCategory.addEventListener('click', () => showNewCategoryModal());
      
      // Tagging Logic
      // 1.2.0 (UX-9): the field is a readonly trigger for
      // Components.TagPickerSheet (no typing in the form, so no space/comma
      // commit and no inline autocomplete). The chips stay removable inline.
      let currentTags = Array.from(container.querySelectorAll('.tag-chip')).map(el => el.dataset.tag);
      const tagsInput = document.getElementById('tx-tags-input');
      const tagsContainer = document.getElementById('tx-tags-container');

      const renderTags = () => {
        const chipsHtml = currentTags.map(tagChipHtml).join(''); // 1.0.2 (live-U1-N3)
        container.querySelectorAll('.tag-chip').forEach(el => el.remove());
        tagsInput.insertAdjacentHTML('beforebegin', chipsHtml);
        
        container.querySelectorAll('.remove-tag').forEach(btn => {
           btn.addEventListener('click', (e) => {
              e.stopPropagation(); // removing a chip does not open the picker
              const tag = btn.closest('.tag-chip').dataset.tag;
              currentTags = currentTags.filter(t => t !== tag);
              renderTags();
           });
        });
      };
      renderTags();

      const openTagPicker = () => {
        const isTransfer = typeInput.value === 'transfer';
        window.Components.TagPickerSheet.show({
          selectedTags: currentTags.slice(),
          categoryId: isTransfer ? '' : categorySelect.value,
          typeHint: typeInput.value,
          onApply: (tags) => {
            currentTags = tags.slice();
            renderTags();
          },
          // 1.4.0 (TP-4): a tag renamed / merged / deleted from the picker's
          // long-press menu follows on this form even if the picker is closed with ✕
          onTagsManaged: (map) => {
            currentTags = currentTags.reduce((acc, x) => {
              const v = Object.prototype.hasOwnProperty.call(map, x) ? map[x] : x;
              if (v && !acc.includes(v)) acc.push(v);
              return acc;
            }, []);
            renderTags();
          }
        });
      };

      tagsInput.addEventListener('pointerdown', (e) => {
        e.preventDefault(); // no focus, no keyboard: the sheet is the editor
        tagsInput.blur();
      });
      tagsContainer.addEventListener('click', (e) => {
        if (e.target.closest('.remove-tag')) return;
        e.preventDefault();
        tagsInput.blur();
        openTagPicker();
      });
      tagsInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openTagPicker();
        }
      });

      // Note Autocomplete Logic
      const noteInput = document.getElementById('tx-comment');
      const noteAutocomplete = document.getElementById('tx-comment-autocomplete');
      let noteDebounceTimer = null;

      noteInput.addEventListener('input', (e) => {
         const val = e.target.value.trim();
         clearTimeout(noteDebounceTimer);
         
         if (!val) {
            noteAutocomplete.style.display = 'none';
            return;
         }

         noteDebounceTimer = setTimeout(() => {
            const matches = window.Store.getAllUniqueNotes(val);
            if (matches.length > 0) {
               // 1.0.1 (BUG-14): stored notes are free text (now incl. the
               // "Transfer to deleted account …" note, which carries an account
               // name) — escape both the attribute and the text.
               noteAutocomplete.innerHTML = matches.map(n => `<div class="note-suggestion touch-target" data-note="${escapeAttr(n)}" style="padding: 12px; cursor: pointer; border-bottom: 1px solid var(--border-color); font-size: 14px;">${esc(n)}</div>`).join('');
               noteAutocomplete.style.display = 'block';
               
               container.querySelectorAll('.note-suggestion').forEach(item => {
                  item.addEventListener('click', () => {
                     noteInput.value = item.dataset.note;
                     noteAutocomplete.style.display = 'none';
                  });
               });
            } else {
               noteAutocomplete.style.display = 'none';
            }
         }, 300);
      });

      // Handle Enter for first suggestion
      noteInput.addEventListener('keydown', (e) => {
         if (e.key === 'Enter' && noteAutocomplete.style.display === 'block') {
            const firstSuggestion = noteAutocomplete.querySelector('.note-suggestion');
            if (firstSuggestion) {
               e.preventDefault();
               noteInput.value = firstSuggestion.dataset.note;
               noteAutocomplete.style.display = 'none';
            }
         }
      });

      document.addEventListener('click', (e) => {
         if (!noteInput.contains(e.target) && !noteAutocomplete.contains(e.target)) {
            noteAutocomplete.style.display = 'none';
         }
      });

      // 1.2.0 (UX-10): attachments. A picked file is stored at once (so its
      // thumbnail can show); currentAttachments (metas) mirrors currentTags
      // and rides on the save. Files added by THIS visit and removed again,
      // or left behind by a visit that ends without saving, are deleted here
      // / in destroy(); a stored receipt removed in the form goes when the
      // save lands (Store._dropDetachedAttachments).
      const attView = window.Views.AddTransactionView;
      const Att = window.Attachments;
      const attRow = document.getElementById('tx-attachments-row');
      const attStrip = document.getElementById('tx-attachments-strip');
      const attData = document.getElementById('tx-attachments-data');
      const attText = document.getElementById('tx-attachments-text');
      const attInputs = {
        camera: document.getElementById('tx-att-camera'),
        library: document.getElementById('tx-att-library'),
        pdf: document.getElementById('tx-att-pdf')
      };
      const attKey = (editIdEl && editIdEl.value) || 'new';
      if (attView._attFormKey !== attKey || !attView._attAdded) {
        if (attView._attAdded && attView._attAdded.size && Att) Att.removeAll(Array.from(attView._attAdded.values()));
        attView._attAdded = new Map();
        attView._attUrls = [];
        attView._attFormKey = attKey;
      }
      let currentAttachments = [];
      try { currentAttachments = JSON.parse((attData && attData.value) || '[]'); } catch (e) { currentAttachments = []; }
      if (!Array.isArray(currentAttachments)) currentAttachments = [];
      const attMax = (Att && Att.MAX_PER_TX) || 8;
      const attNotice = (key, params) => window.Components.NoticeSheet.show({
        id: 'attachment-notice', tone: 'error', title: window.I18n.t('form.attachments'), body: window.I18n.t(key, params)
      });
      const loadThumbs = () => {
        if (!Att || !attStrip) return;
        attStrip.querySelectorAll('img[data-att-img]').forEach(img => {
          const meta = currentAttachments.find(m => String(m.id) === img.getAttribute('data-att-img'));
          if (!meta) return;
          Promise.resolve(Att.displayUrl(meta)).then((url) => {
            if (!url) return;
            if (!attView._attUrls || !img.isConnected) { if (!attView._attUrls) Att.revoke(url); return; } // the form went away meanwhile
            attView._attUrls.push(url);
            img.src = url;
          });
        });
      };
      const renderAttachments = () => {
        if (!attStrip) return;
        attStrip.innerHTML = currentAttachments.map(m => attView._attachmentTileHtml(m)).join('');
        attStrip.hidden = currentAttachments.length === 0;
        if (attData) attData.value = JSON.stringify(currentAttachments);
        if (attText) attText.textContent = window.I18n.t('form.attachments.count', { count: currentAttachments.length });
        if (window.StackdHydrateIcons) window.StackdHydrateIcons(attStrip);
        loadThumbs();
      };
      const removeAttachment = (id) => {
        const meta = currentAttachments.find(m => String(m.id) === String(id));
        if (!meta) return;
        currentAttachments = currentAttachments.filter(m => m !== meta);
        if (attView._attAdded.has(meta.id)) { // never saved: its file goes now
          attView._attAdded.delete(meta.id);
          if (Att) Att.remove(meta);
        }
        renderAttachments();
      };
      const addFiles = async (files) => {
        if (!Att) { attNotice('attach.failed'); return; }
        for (const file of files) {
          if (currentAttachments.length >= attMax) { attNotice('attach.tooMany', { max: attMax }); return; }
          const prepared = await Att.prepare(file);
          if (!prepared || prepared.error) {
            const err = prepared && prepared.error;
            attNotice(err === 'tooLarge' ? 'attach.tooLarge' : err === 'unsupported' ? 'attach.unsupported' : err === 'unreadable' ? 'attach.unreadable' : 'attach.failed');
            continue;
          }
          const meta = await Att.add(editIdEl ? editIdEl.value : '', prepared);
          if (!meta) { attNotice('attach.failed'); continue; }
          if (!attStrip || !attStrip.isConnected) { Att.remove(meta); return; } // the form went away meanwhile
          attView._attAdded.set(meta.id, meta);
          currentAttachments.push(meta);
          renderAttachments();
        }
      };
      Object.keys(attInputs).forEach(k => {
        const input = attInputs[k];
        if (!input) return;
        input.addEventListener('change', () => {
          const files = Array.from(input.files || []);
          input.value = ''; // the same file can be picked again; the dirty check never sees a path
          if (files.length) addFiles(files);
        });
      });
      const openAttachmentSheet = () => {
        if (currentAttachments.length >= attMax) { attNotice('attach.tooMany', { max: attMax }); return; }
        window.Components.AttachmentSheet.show({
          onCamera: () => attInputs.camera && attInputs.camera.click(),
          onLibrary: () => attInputs.library && attInputs.library.click(),
          onPdf: () => attInputs.pdf && attInputs.pdf.click()
        });
      };
      if (attRow) {
        attRow.addEventListener('click', openAttachmentSheet);
        attRow.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAttachmentSheet(); } });
      }
      if (attStrip) {
        attStrip.addEventListener('click', (e) => {
          const rm = e.target.closest('[data-attachment-remove]');
          if (rm) { removeAttachment(rm.getAttribute('data-attachment-remove')); return; }
          const open = e.target.closest('[data-attachment-open]');
          if (!open) return;
          const meta = currentAttachments.find(m => String(m.id) === open.getAttribute('data-attachment-open'));
          if (meta) window.Components.AttachmentViewer.show({ meta, txId: editIdEl ? editIdEl.value : '', onDelete: (m) => removeAttachment(m.id) });
        });
        loadThumbs();
      }
      // what the save sends (no key on a new row without any, nor on an edit
      // of a row that never had one, so no empty arrays pile up)
      const hadAttachments = currentAttachments.length > 0;
      const attachmentsPayload = () => ((currentAttachments.length || hadAttachments) ? { attachments: currentAttachments.slice() } : {});
      // a save that landed owns this visit's files: destroy() keeps them
      const attLanded = (ok) => { if (ok !== false) attView._attAdded = new Map(); return ok; };

      // Save Transaction
      // 1.0.3 (BUG-41): a named handler, so the opening-date sheet can re-run
      // the save with the user's choice (opts.openingChoice: 'move' | 'anyway').
      const onSave = (opts = {}) => {
        // 1.0.1 (BUG-08/BUG-18): validate every required field in one pass —
        // inline messages under each field, focus (and scroll to) the first.
        // UI-only: the store stays ungated, imports legitimately insert ''
        // categories. Applies to edits of imported uncategorized rows too.
        clearFieldErrors(container);
        const type = typeInput.value;
        // 1.0.2 (BUG-50): the field is text; Store.parseAmount reads it in the UI
        // language (NaN = can't be read without guessing, null = empty).
        const amount = window.Store.parseMoneyInput(amountInput.value);
        const categoryId = categorySelect.value;
        // [field, i18n key, showFieldError opts, t() params] — first one gets focus.
        const invalid = [];
        const amountAfter = { after: amountInput.closest('.amount-input-group') };
        if (Number.isNaN(amount)) {
          invalid.push([amountInput, 'form.amountInvalid', amountAfter, { example: window.Store.amountExample() }]);
        } else if (amount === null || amount <= 0) {
          invalid.push([amountInput, 'form.amountRequired', amountAfter]);
        }
        if (type !== 'transfer' && !categoryId) {
          invalid.push([categorySelect, 'form.categoryRequired', {}]);
        }
        // 1.0.2 (BUG-35): "Amount received" is a plain required field of a
        // transfer between two currencies — validated in the same pass
        // (1.0.1 BUG-08/BUG-18). The same-account To check below keeps its own
        // later return (crossCurrency is false there, so no stray error).
        const receivedEl = document.getElementById('tx-received-amount');
        const fromSel = document.getElementById('tx-account').value;
        const toSel = document.getElementById('tx-transfer-to').value;
        const crossCurrency = type === 'transfer' && !!toSel && toSel !== fromSel && !window.Store._sameCurrency(fromSel, toSel);
        let receivedAmount;
        if (crossCurrency && receivedEl) {
          receivedAmount = window.Store.parseMoneyInput(receivedEl.value);
          if (Number.isNaN(receivedAmount)) invalid.push([receivedEl, 'form.amountInvalid', {}, { example: window.Store.amountExample() }]);
          else if (receivedAmount === null || receivedAmount <= 0) invalid.push([receivedEl, 'form.receivedRequired', {}]);
        }
        // 1.0.2 (BUG-38 rider): a cleared date (Android picker's Clear) used to
        // save an invisible row, or, for a series, throw RangeError on the end
        // default.
        const dateEl = document.getElementById('tx-date');
        if (!dateEl.value) {
          invalid.push([dateEl, 'form.dateRequired', {}]);
        }
        if (invalid.length) {
          invalid.forEach(([el, key, o, vars], i) => showFieldError(el, window.I18n.t(key, vars), Object.assign({ focus: i === 0 }, o)));
          return;
        }

        const accountId = document.getElementById('tx-account').value;
        const toAccountId = document.getElementById('tx-transfer-to').value;
        const date = document.getElementById('tx-date').value;
        const timeEl = document.getElementById('tx-time');
        const customTime = (timeEl && timeEl.value) ? (timeEl.value.length === 5 ? timeEl.value + ':00' : timeEl.value) : undefined;
        const comment = document.getElementById('tx-comment').value;
        const editIdInput = document.getElementById('tx-edit-id');
        const isEditSave = !!editIdInput;
        const targetId = isEditSave ? editIdInput.value : null;
        
        // Build recurrence data from DOM
        let recurrenceData = null;
        const toggleRec = document.getElementById('tx-is-recurrent');
        if (toggleRec && toggleRec.checked && type !== 'balance') {
          const sId = document.getElementById('tx-recurrence-series-id').value;
          const eDate = document.getElementById('tx-recurrence-end-date').value;
          const intervalVal = parseInt(document.getElementById('tx-recurrence-interval').value) || 1;
          const freqVal = document.getElementById('tx-recurrence-freq').value || 'months';
          recurrenceData = {
            seriesId: sId || window.StackdDB.generateId(),
            interval: intervalVal,
            frequency: freqVal,
            endDate: eDate || window.Store._calculateNextRecurrenceDate(date, 5, 'years'), // 1.0.2 (BUG-38): noon-anchored local math
            nextDate: (window.Store && typeof window.Store._calculateNextRecurrenceDate === 'function') ? window.Store._calculateNextRecurrenceDate(date, intervalVal, freqVal) : undefined
          };
        }

        // 1.0.2 (BUG-26): a series member's End Date / interval / frequency are
        // the SERIES' (pre-filled from Store.getSeriesSchedule) — compare the
        // form with them, never with this member's own copy.
        const editTx = isEditSave ? window.Store.getState().transactions.find(t => t.id === targetId) : null;
        const editRec = editTx && editTx.recurrence;
        const sched = editRec
          ? ((typeof window.Store.getSeriesSchedule === 'function' && window.Store.getSeriesSchedule(editRec.seriesId))
            || { ...editRec, lastDate: editTx.date })
          : null;
        // The End Date compares 60-month-clamped, as the store classifies it
        // (an end past the cap that clamps back to the series end rebuilds nothing).
        const endCmp = (sched && recurrenceData && typeof window.Store._clampRecurrenceEndDate === 'function')
          ? window.Store._clampRecurrenceEndDate({ ...editRec, ...recurrenceData }, date).endDate
          : (recurrenceData && recurrenceData.endDate);
        const scheduleChanged = !!(sched && recurrenceData && (endCmp !== sched.endDate ||
          String(recurrenceData.interval) !== String(sched.interval) || recurrenceData.frequency !== sched.frequency));

        // v0.67: validate the recurrence window before anything dispatches
        // 1.0.2 (BUG-26): only a window the user set — an untouched End Date on
        // a series member never blocks (a payment 'Only this' moved past the
        // series end is inert, and must stay editable).
        if (recurrenceData && recurrenceData.endDate && recurrenceData.endDate < date && (!sched || scheduleChanged)) {
          // 1.0.1 (BUG-21): inline, not a system alert()
          showFieldError(document.getElementById('tx-recurrence-end-date'), window.I18n.t('form.recurrenceEndBeforeDate'));
          return;
        }

        // 1.0.1 (BUG-21): the To check runs BEFORE the scope gate below, so the
        // Recurring{Update,Creation}Modal never precedes a refusal. The To list
        // already excludes From, so '' means a single-account user (nothing to
        // pick) or the legacy same-account placeholder (must pick).
        if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) {
          const hasOther = window.Store.getState().accounts.some(a => a.id !== accountId);
          showFieldError(document.getElementById('tx-transfer-to'),
            window.I18n.t(hasOther ? 'form.sameAccountTransfer' : 'form.transferNeedsTwoAccounts'));
          return;
        }

        // 1.3.1 (BUG-75): the loan's Track form saved with another amount or
        // cadence (or no repeat) used to link without a word. One sheet says
        // what the loan expects and what is being saved; "Save anyway" goes on
        // (the store links a repeating payment as before), "Go Back" keeps the form.
        const pendLink = !isEditSave ? window.Store.getState().pendingLoanLink : null;
        const sIdEl = document.getElementById('tx-recurrence-series-id');
        if (pendLink && !opts.loanTrackOk && sIdEl && sIdEl.value === pendLink.seriesId) {
          const lt = window.Views._loanTrack();
          const once = !recurrenceData;
          const differs = lt && (once || Math.round(amount * 100) !== lt.amountC ||
            Number(recurrenceData.interval) !== 1 || recurrenceData.frequency !== 'months');
          if (differs) {
            const T = (k, p) => window.I18n.t(k, p);
            const fmt = (v) => window.Store.formatCurrency(v);
            const repeat = once ? T('debt.track.once')
              : T('form.repeatsEvery.' + recurrenceData.frequency, { count: Number(recurrenceData.interval) || 1 });
            const line = (html, strong) => `<p style="margin: 0 0 var(--space-2); font-size: var(--text-sm); line-height: 1.55; color: var(--text-${strong ? 'primary' : 'secondary'}); overflow-wrap: anywhere;">${html}</p>`;
            window.Components.Modal.show({
              title: T('debt.track.mismatchTitle'),
              content: `<div id="loan-track-mismatch">
                ${line(T('debt.track.mismatchExpected', { name: esc(lt.name), amount: fmt(lt.amountC / 100) }))}
                ${line(T('debt.track.mismatchSaving', { amount: fmt(amount) }) + ' · ' + esc(repeat), true)}
                ${line(T(once ? 'debt.track.mismatchUnlinked' : 'debt.track.mismatchLinked'))}
              </div>`,
              saveText: T('openingDate.saveAnyway'),
              cancelText: T('common.goBack'),
              onSave: (closeModal) => {
                closeModal();
                window.Views._afterModalTeardown(() => onSave({ ...opts, loanTrackOk: true }));
              }
            });
            return;
          }
        }

        // 1.0.3 (BUG-41): a row dated before an account's opening date counts
        // in no balance, budget or chart. Say so BEFORE the scope sheet and let
        // the user move the opening date to this day (same Store.batch as the
        // save, see doDispatch) or save anyway; Cancel keeps the form as typed.
        // An edit that keeps the date and every leg's account never asks.
        const openingLegs = type === 'transfer'
          ? [{ accountId, date }, { accountId: toAccountId, date }]
          : [{ accountId, date }];
        let openingUnchanged = false;
        if (editTx) {
          const mateTx = editTx.transferRef
            ? window.Store.getState().transactions.find(t => t.transferRef === editTx.transferRef && t.id !== editTx.id)
            : null;
          const before = [editTx.accountId].concat(mateTx ? [mateTx.accountId] : []).sort().join('|');
          const after = openingLegs.map(l => l.accountId).sort().join('|');
          openingUnchanged = date === editTx.date && before === after;
        }
        const openingConflicts = openingUnchanged ? [] : window.Store.openingDateConflicts(openingLegs);
        if (!opts.openingChoice && openingConflicts.length) {
          const ODS = window.Components.OpeningDateSheet;
          const accName = (id) => { const a = window.Store.getState().accounts.find(x => x.id === id); return a ? a.name : ''; };
          ODS.show({
            title: window.I18n.t('openingDate.txTitle'),
            bodyHtml: openingConflicts.map(c => window.I18n.t('openingDate.txBody', { account: esc(accName(c.accountId)), date: esc(ODS.fmtDate(c.openingDate)) })),
            primaryHtml: window.I18n.t('openingDate.move', { date: esc(ODS.fmtDate(date)) }),
            onPrimary: () => onSave({ ...opts, openingChoice: 'move' }),
            anywayHtml: window.I18n.t('openingDate.saveAnyway'),
            onAnyway: () => onSave({ ...opts, openingChoice: 'anyway' })
          });
          return;
        }

        // --- v0.67: Recurring Edit Scope Gate (supersedes the v0.32 tag-only gate) ---
        // ANY save on a transaction that belongs to a recurrent series asks how
        // far the change should apply, mirroring the delete flow. Previously
        // only tag changes prompted (and the modal wiring was broken), so date
        // or amount edits silently re-armed the series and spawned duplicates.
        const txToEditCurrent = editTx; // 1.0.2 (BUG-26): looked up above
        const seriesId = (txToEditCurrent && txToEditCurrent.recurrence) ? txToEditCurrent.recurrence.seriesId : null;
        const dateChanged = !!(txToEditCurrent && date !== txToEditCurrent.date);
        const recurrenceRemoved = !!(seriesId && !recurrenceData);

        // v0.82: Paid toggle. Lean payload semantics — absence of isPaid on a
        // record means paid, so: unchecked → false; checked → true only when
        // flipping a currently-unpaid record back (UPDATE's merge deletes
        // undefined-valued keys, leaving untouched records untouched);
        // otherwise omitted. Transfer legs share one paid state, so checking
        // the tapped leg is enough.
        const paidToggle = document.getElementById('tx-is-paid');
        const paidChecked = paidToggle ? paidToggle.checked : true;
        const wasUnpaid = !!(txToEditCurrent && txToEditCurrent.isPaid === false);
        // 1.0.2 (BUG-27): an edit carries isPaid only when the user FLIPPED the
        // switch (a switch merely pre-filled from an unpaid record sends
        // nothing, so a scoped save can never un-pay the series); new rows
        // keep the switch's absolute state.
        const isPaidFlip = paidChecked === !wasUnpaid ? undefined : paidChecked; // UPDATE_*
        const isPaidNew = paidChecked ? undefined : false;                       // ADD_*
        const paidChanged = isPaidFlip !== undefined;

        // 1.0.2 (BUG-52, D-U3-5a): moving a series payment LATER with 'This and
        // future' / 'All' and an untouched End Date keeps the number of
        // payment SLOTS from the edited one to the series end: count the slots
        // from the old date up to the end, step as many from the new date, and
        // raise the end only when that last slot falls after it (the store's
        // 60-month window still applies). 'Only this' never moves the end.
        // Slots, not days (review r2): a day shift from an End Date between
        // payment days added a payment after the user's end.
        const seriesRec = (scope) => {
          if (!recurrenceData || !sched || scheduleChanged || scope === 'only' || !editTx || !(date > editTx.date)) return recurrenceData;
          // from the series END, not the latest member: a payment 'Only this'
          // moved past the end is inert and must not stretch the shift
          const limit = sched.endDate || sched.lastDate || editTx.date;
          // 1.0.3 (BUG-51): the old chain steps on its anchor day, the shifted
          // one on the new date's day (the store re-anchors a scoped date move)
          const oldAnchor = typeof window.Store._anchorDayOf === 'function' ? window.Store._anchorDayOf(editRec, editTx.date) : undefined;
          const newAnchor = Number(String(date).slice(8, 10)) || undefined;
          const step = (d, anchor) => window.Store._calculateNextRecurrenceDate(d, Number(sched.interval), sched.frequency, anchor);
          let n = 0;
          for (let d = editTx.date; d && d <= limit && n < 1000; d = step(d, oldAnchor)) n++;
          if (n < 1) return recurrenceData;
          let shifted = date;
          for (let i = 1; i < n && shifted; i++) shifted = step(shifted, newAnchor);
          return shifted && shifted > recurrenceData.endDate ? { ...recurrenceData, endDate: shifted } : recurrenceData;
        };

        // Build the actual dispatch logic as a callable function
        const doDispatch = (scope) => attLanded(window.Store.batch(() => { if (opts.openingChoice === 'move') openingConflicts.forEach(c => window.Store.dispatch('UPDATE_ACCOUNT', { id: c.accountId, openingDate: date })); applyChange(scope); })); // 1.2.0 (UX-10): attLanded; 1.0.2 (BUG-34): a type conversion lands whole or not at all; 1.0.3 (BUG-41): with the opening-date move
        const applyChange = (scope) => {
          // scope: 'only' | 'future' | 'all'
          if (type === 'transfer') {
            if (isEditSave) {
              const transferRefEl = document.getElementById('tx-transfer-ref');
              const transferRef = transferRefEl ? transferRefEl.value : null;
              if (transferRef) {
                window.Store.dispatch('UPDATE_TRANSFER', {
                  transferRef,
                  amount,
                  ...(crossCurrency ? { receivedAmount } : {}), // 1.0.2 (BUG-35)
                  expenseAccountId: accountId,
                  incomeAccountId: toAccountId,
                  date,
                  time: customTime,
                  note: comment,
                  recurrence: seriesRec(scope),
                  tags: currentTags,
                  ...attachmentsPayload(), // 1.2.0 (UX-10)
                  ...(isPaidFlip !== undefined ? { isPaid: isPaidFlip } : {}),
                  updateFuture: scope === 'future',
                  updateAll: scope === 'all'
                });
              } else {
                // Converting a regular tx into a transfer. v0.67: the chosen
                // scope decides how much of the old series the transfer
                // replaces, and the new transfer starts its OWN series —
                // reusing the old seriesId mixed transfer pairs into the
                // original expense/income chain. Past members are NEVER
                // deleted (the scope modal promises past history is safe), so
                // 'all' behaves like 'future' here.
                if (seriesId && (scope === 'future' || scope === 'all')) {
                  // 1.3.1 (BUG-136): with Recurrent switched off nothing is
                  // rebuilt, so payments that already happened must stay
                  window.Store.dispatch('DELETE_TRANSACTION', { id: targetId, deleteFuture: true, keepHappened: !recurrenceData, unlinkPast: !recurrenceData && scope === 'all' });
                } else {
                  window.Store.dispatch('DELETE_TRANSACTION', { id: targetId });
                }
                let transferRecurrence = null;
                if (recurrenceData) {
                  if (!seriesId) {
                    // Standalone tx converted to transfer: honor the recurrence
                    // exactly as configured (no scope modal was shown)
                    transferRecurrence = recurrenceData;
                  } else if (scope !== 'only') {
                    transferRecurrence = { ...seriesRec(scope), seriesId: window.StackdDB.generateId() };
                    // 1.0.3 (BUG-51, review): on its own day the transfer chain
                    // keeps the old chain's anchor (a 31st series converted at
                    // its 30 Nov payment stays on the 31st)
                    if (editTx && date === editTx.date && editTx.recurrence) {
                      const anchor = window.Store._anchorDayOf(editTx.recurrence, editTx.date);
                      if (anchor) transferRecurrence.anchorDay = anchor;
                    }
                  }
                }
                window.Store.dispatch('ADD_TRANSFER', {
                  amount,
                  ...(crossCurrency ? { receivedAmount } : {}), // 1.0.2 (BUG-35)
                  expenseAccountId: accountId,
                  incomeAccountId: toAccountId,
                  date,
                  time: customTime,
                  note: comment,
                  recurrence: transferRecurrence,
                  tags: currentTags,
                  ...attachmentsPayload(), // 1.2.0 (UX-10)
                  ...(isPaidNew !== undefined ? { isPaid: isPaidNew } : {})
                });
              }
            } else {
              window.Store.dispatch('ADD_TRANSFER', {
                amount,
                ...(crossCurrency ? { receivedAmount } : {}), // 1.0.2 (BUG-35)
                expenseAccountId: accountId,
                incomeAccountId: toAccountId,
                date,
                time: customTime,
                note: comment,
                recurrence: recurrenceData,
                tags: currentTags,
                ...attachmentsPayload(), // 1.2.0 (UX-10)
                ...(isPaidNew !== undefined ? { isPaid: isPaidNew } : {})
              });
            }
          } else if (isEditSave) {
            // v0.69: the user opened a transfer and switched the toggle to
            // Expense/Income. The store has to unlink this leg and delete the
            // counterpart — otherwise the other account keeps a phantom leg.
            const convertFromTransfer = !!(txToEditCurrent && txToEditCurrent.transferRef);
            window.Store.dispatch('UPDATE_TRANSACTION', {
              id: targetId,
              type: type,
              convertFromTransfer,
              amount: amount,
              accountId: accountId,
              categoryId: categoryId,
              date: date,
              time: customTime,
              comment: comment,
              recurrence: seriesRec(scope),
              tags: currentTags,
              ...attachmentsPayload(), // 1.2.0 (UX-10)
              // 1.0.2 (BUG-27): no key = leave the record's paid state alone
              ...(isPaidFlip !== undefined ? { isPaid: isPaidFlip } : {}),
              updateFuture: scope === 'future',
              updateAll: scope === 'all'
            });
          } else {
            window.Store.dispatch('ADD_TRANSACTION', {
              type: type,
              amount: amount,
              accountId: accountId,
              categoryId: categoryId,
              date: date,
              time: customTime,
              comment: comment,
              recurrence: recurrenceData,
              tags: currentTags,
              ...attachmentsPayload(), // 1.2.0 (UX-10)
              ...(isPaidNew !== undefined ? { isPaid: isPaidNew } : {})
            });
          }

          // 1.0.2 (BUG-34 x BUG-87): this runs inside doDispatch's Store.batch,
          // and Router.leave routes synchronously, so its SET_VIEW joins the
          // change. Harmless: SET_VIEW persists nothing, so a change that does
          // not land still leaves for History (D-U7-4).
          leaveTo('#' + window.Views.AddTransactionView._exitRoute()); // 1.0.2 (BUG-87): never leave the form's entry under History; 1.3.2 (AB-7) Analytics when it came from there
        };

        // 1.4.0: a new recurring entry with tags no longer asks "Initial Tag
        // Scope" — every payment of the series carries the tags (owner,
        // 2026-12-07). One payment drops a tag through an "Only this" edit.
        // A stored propagateTags === false on an older series still holds.
        // Editing a member of a recurrent series: always ask for the scope
        if (isEditSave && seriesId) {
          // 1.0.2 (BUG-27, D-U3-3a): a 'This and future' / 'All' save that
          // rebuilds the later payments (date or schedule changed) makes them
          // start as paid — say so when it matters (Paid flipped, or a later
          // payment is unpaid). Otherwise a Paid flip changes this one only.
          const rebuilds = (dateChanged || scheduleChanged) && !recurrenceRemoved;
          const from = date < txToEditCurrent.date ? date : txToEditCurrent.date;
          const unpaidAhead = rebuilds && window.Store.getState().transactions.some(t =>
            t.recurrence && t.recurrence.seriesId === seriesId && t.id !== targetId &&
            !(txToEditCurrent.transferRef && t.transferRef === txToEditCurrent.transferRef) &&
            t.date >= from && t.isPaid === false);
          const paidNote = rebuilds && (paidChanged || unpaidAhead) ? 'rebuild' : (paidChanged ? 'only' : null);
          // 1.0.2 (live-U3-N1): a rebuild clones this payment's amount onto the
          // later ones, so one with its own amount (a hand-edited loan payment,
          // BUG-74) takes this amount. Same-type legs only: a cross-currency
          // transfer's other leg always differs.
          const newAbs = Math.abs(Number(amount));
          const amountAhead = rebuilds && window.Store.getState().transactions.some(t =>
            t.recurrence && t.recurrence.seriesId === seriesId && t.id !== targetId &&
            t.type === txToEditCurrent.type && t.date >= from &&
            Math.abs(Math.abs(Number(t.amount)) - newAbs) > 0.0001);
          // 1.0.3 (BUG-139, D1): a rebuild keeps the payments deleted with
          // 'Only this' gone — except when the interval/frequency changes,
          // which cannot map them: then say they come back.
          const stepChanged = !!(sched && recurrenceData &&
            (String(recurrenceData.interval) !== String(sched.interval) || String(recurrenceData.frequency) !== String(sched.frequency)));
          const gapNote = rebuilds && stepChanged && typeof window.Store.seriesGapCount === 'function' &&
            window.Store.seriesGapCount(seriesId, targetId) > 0;
          // 1.3.1 (BUG-180, D2): a new interval/frequency cannot keep a
          // receipt on "its" payment — it moves to the nearest earlier one
          const receiptNote = rebuilds && stepChanged && window.Store.getState().transactions.some(t =>
            t.recurrence && t.recurrence.seriesId === seriesId && t.id !== targetId &&
            t.date >= from && Array.isArray(t.attachments) && t.attachments.length > 0);
          window.Components.RecurringUpdateModal.show({
            dateChanged,
            recurrenceRemoved,
            scheduleChanged, // 1.0.2 (BUG-26, D-U3-2a)
            paidNote,
            amountNote: amountAhead,
            gapNote,
            receiptNote,
            onSelection: (chosen) => doDispatch(chosen === 'single' ? 'only' : chosen)
          });
        } else {
          // Not part of a series — dispatch immediately
          doDispatch('only');
        }
      };
      btnSave.addEventListener('click', () => onSave());


      if (btnDelete) {
        btnDelete.addEventListener('click', () => {
          const editIdInput = document.getElementById('tx-edit-id');
          const targetId = editIdInput ? editIdInput.value : null;
          if (!targetId) return;

          const currentTx = window.Store.getState().transactions.find(t => t.id === targetId);
          const seriesId = (currentTx && currentTx.recurrence) ? currentTx.recurrence.seriesId : null;

          const executeDelete = (options) => {
            window.Store.dispatch('DELETE_TRANSACTION', { id: targetId, ...options });
            leaveTo('#' + window.Views.AddTransactionView._exitRoute()); // 1.0.2 (BUG-87); 1.3.2 (AB-7)
          };

          if (seriesId) {
            window.Components.RecurringDeleteModal.show({
              onlyThis:        () => executeDelete({}),
              thisAndFuture:   () => executeDelete({ deleteFuture: true }),
              allTransactions: () => executeDelete({ deleteAll: true })
            });
          } else {
            window.Components.Modal.show({
              title: window.I18n.t('history.bulkDelete.title', { count: 1 }),
              content: `<p>${window.I18n.t('form.deleteConfirmBody')}</p>`,
              saveText: window.I18n.t('form.keep'),
              showDelete: true,
              onSave: (closeModal) => closeModal(),
              onDelete: (closeModal) => {
                executeDelete({});
                closeModal();
              }
            });
          }
        });
      }
    },

    destroy() {
      // v0.71: the draft only exists to survive an in-place re-render (the
      // add-custom-category round trip). Leaving the form for another view
      // means it was abandoned — drop it so it can't repopulate a later visit
      // with stale values, including a live recurrence seriesId.
      // 1.5.0 (BUG-178): unless it goes to Stack'd Pro and back.
      const keep = this._keepDraft === true;
      this._keepDraft = false;
      if (keep && window._draftTxFormState) window._draftTxFormState.quickAdd = true; // "Discard changes?" on the way out
      else delete window._draftTxFormState;
      // 1.2.0 (UX-10): files this visit stored and never saved (Cancel, ✕,
      // Back/Discard, a save that did not land) go; thumbnail URLs are freed.
      const A = window.Attachments;
      if (!keep && A && this._attAdded && this._attAdded.size) A.removeAll(Array.from(this._attAdded.values()));
      if (A && this._attUrls) this._attUrls.forEach(u => A.revoke(u));
      this._attAdded = null;
      this._attUrls = null;
      this._attFormKey = null;
    }
  }
};// Extend Views with v0.3 screens
Object.assign(window.Views, {

  // -------------------------
  // CATEGORIES VIEW (v0.31 updated)
  // -------------------------
  CategoriesView: {
    render(state) {
      const renderGroup = (title, cats) => {
        if (!cats.length) return '';
        return `
          <div style="margin-bottom: var(--space-6);">
            <div class="section-title">${title}</div>
            <div class="list-group">
              ${cats.map(cat => {
                const txCount = state.transactions.filter(t => t.categoryId === cat.id).length;
                return `
                  <div class="list-item" style="padding: 0; overflow: hidden; display: flex; align-items: stretch;">
                    <div class="category-main-link touch-target" data-id="${cat.id}" style="display: flex; align-items: center; gap: var(--space-3); padding: var(--space-4); flex-grow: 1; cursor: pointer;">
                      <div class="list-item-icon"><i data-lucide="${cat.icon}"></i></div>
                      <div style="flex-grow: 1;">
                        <div class="list-item-title" style="margin-bottom: 2px;">${esc(cat.name)}</div>
                        <div class="list-item-subtitle">${window.I18n.t('cat.txCount', { count: txCount })}</div>
                      </div>
                      <div style="color: var(--text-tertiary); font-size: var(--text-sm);">›</div>
                    </div>
                    <button class="btn-edit-category" data-id="${cat.id}" style="background: transparent; border: none; padding: 0 var(--space-5); color: var(--text-tertiary); font-size: 1.4rem; cursor: pointer; display: flex; align-items: center; justify-content: center; border-left: 1px solid var(--border-color); margin: 8px 0;" aria-label="${window.I18n.t('cat.editSettingsAria')}">
                      ⋮
                    </button>
                  </div>`;
              }).join('')}
            </div>
          </div>`;
      };

      // 1.4.0 (OB-2): the opening-balance category is not a category you browse
      const listed = window.Store.pickableCategories(state.categories);
      const income = listed.filter(c => c.typeHint === 'income').sort((a, b) => window.Store.compareAlpha(a, b));
      const expense = listed.filter(c => c.typeHint === 'expense').sort((a, b) => window.Store.compareAlpha(a, b));
      const both = listed.filter(c => c.typeHint === 'both').sort((a, b) => window.Store.compareAlpha(a, b));

      return `
        <div class="container" style="padding-bottom: 100px;">
          <div class="page-header">
            <h1 class="page-header-title">${window.I18n.t('others.categories')}</h1>
            <button class="btn btn-primary" id="btn-create-category" aria-label="${window.I18n.t('cat.newAria')}"
              style="width: 36px; height: 36px; min-width: 36px; padding: 0; border-radius: 14px; font-size: 1.4rem; line-height: 1; flex-shrink: 0; display: flex; align-items: center; justify-content: center;">+</button>
          </div>
          ${renderGroup(window.I18n.t('form.income'), income)}
          ${renderGroup(window.I18n.t('form.expense'), expense)}
          ${renderGroup(window.I18n.t('cat.allTypes'), both)}
          ${state.categories.length === 0 ? `<p class="text-secondary" style="text-align: center; padding: 40px 0;">${window.I18n.t('cat.empty')}</p>` : ''}
        </div>`;
    },

    attachEvents(container, state) {
      window.StackdHydrateIcons();
      container.querySelectorAll('.category-main-link').forEach(link => {
        link.addEventListener('click', () => {
          window.Router.navigate('#category-detail?id=' + link.dataset.id);
        });
      });

      container.querySelectorAll('.btn-edit-category').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.Router.navigate('#edit-category?id=' + btn.dataset.id);
        });
      });

      const createCatBtn = document.getElementById('btn-create-category');
      if (createCatBtn) {
        createCatBtn.addEventListener('click', () => {
          window.Router.navigate('#edit-category');
        });
      }
    }
  },

  // -------------------------
  // CATEGORY DETAIL VIEW
  // -------------------------
  // 1.2.2 (HG-7): the Insights page — a tab-level page (5th tab). The page is
  // built by window.Insights (insights.js); render and attach run in one
  // synchronous pass, so attachPage reuses the items render ranked.
  InsightsView: {
    render(state) {
      return window.Insights ? window.Insights.renderPage(state) : '';
    },
    attachEvents(root) {
      if (window.Insights) window.Insights.attachPage(root);
    }
  },

  // 1.5.0 (GL-5, docs/goals-plan.md Phase 5): shared bits of the Goals screens.
  // A goal keeps its own plan of months (Store, GL-2); the figures come from
  // Store.goalProgress and window.Goals (GL-3). Every stored text goes through esc().
  _Goals: {
    t(k, p) { return window.I18n.t(k, p); },
    // 1.5.0 (BUG-229): a goal's figures are in its own account's currency; a
    // base-currency switch used to show €3,000 saved as $3,000
    money(v, g) { const S = window.Store; return S.formatCurrency(v, g && S.goalCurrency ? S.goalCurrency(g) : undefined); },
    // in the main currency: only these fit the typical month and the suggestions
    own(g) { const S = window.Store; return !S.goalCurrency || S.goalCurrency(g) === S.getState().currency; },
    // the account an extra comes from: the last one used, or the usual one when it is gone
    fromOf(g) {
      const accs = window.Store.getState().accounts || [];
      return accs.some(a => a.id === g.fromAccountId) ? g.fromAccountId : window.Views.GoalFlowView._defaultFrom(g.intoAccountId);
    },
    curYm() { return window.Store._todayYMD().slice(0, 7); },
    ymLabel(ym) {
      const [y, m] = String(ym).split('-').map(Number);
      try { return new Intl.DateTimeFormat(window.Store.getLocale(), { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 15)); } catch (e) { return ym; }
    },
    firstLabel(ym) { // the 1st of a month, short ("1 Jan 2027")
      const [y, m] = String(ym).split('-').map(Number);
      try { return new Intl.DateTimeFormat(window.Store.getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, 1)); } catch (e) { return ym; }
    },
    accountName(id) {
      const a = (window.Store.getState().accounts || []).find(x => x.id === id);
      return a ? a.name : '';
    },
    // 1.5.0 (GL-8): a goal's icon in its colour on the neutral circle
    // (the account tiles' look); never an emoji
    icon(g, size) {
      const S = window.Store;
      const name = g && S.GOAL_ICONS.includes(g.icon) ? g.icon : 'goal';
      const color = g && S._goalColor(g.color);
      return `<span class="goal-icon${size === 'lg' ? ' goal-icon--lg' : size === 'sm' ? ' goal-icon--sm' : ''}" aria-hidden="true"${color ? ` style="color: ${esc(color)}"` : ''}><i data-lucide="${esc(name)}"></i></span>`;
    },
    // the goal colours as a radio row (the account form's swatches)
    swatches(sel, attr) {
      const S = window.Store;
      return `<div class="goal-swatches" role="radiogroup" aria-label="${esc(this.t('goals.review.color'))}">${S.GOAL_COLORS.map(c => `<button type="button" class="goal-swatch${c === sel ? ' is-on' : ''}" ${attr}="${esc(c)}" role="radio" aria-checked="${c === sel}" aria-label="${esc(this.t('account.selectColorAria', { color: c }))}" style="background-color: ${esc(c)}"></button>`).join('')}</div>`;
    },
    // the status line: done, cancelled, paused, behind, ahead, starts, on track
    status(g, p) {
      const t = this.t.bind(this);
      if (g.status === 'done') return { text: t('goals.status.done', { date: this.ymLabel(g.doneAt ? window.Store._localYMD(new Date(g.doneAt)).slice(0, 7) : this.curYm()) }), cls: 'is-ahead' };
      if (g.status === 'cancelled') return { text: t('goals.status.cancelled'), cls: '' };
      if (g.status === 'paused') return { text: t(g.pausedReason === 'account' ? 'goals.status.pausedAccount' : 'goals.status.paused'), cls: 'is-paused' };
      const started = g.plan.some(l => l.kind === 'month' && l.ym <= this.curYm());
      if (p.diff < -0.004) return { text: t('goals.status.behind', { amount: this.money(-p.diff, g) }), cls: 'is-behind' };
      if (p.diff > 0.004) return { text: t('goals.status.ahead', { amount: this.money(p.diff, g) }), cls: 'is-ahead' };
      if (!started && p.next) return { text: t('goals.status.starts', { date: this.firstLabel(p.next.ym) }), cls: '' };
      return { text: t('goals.status.onTrack'), cls: 'is-ahead' };
    },
    bar(pct, labels) {
      const w = Math.max(0, Math.min(100, Math.round(pct * 1000) / 10));
      const marks = [25, 50, 75];
      return `<div class="goal-bar" role="img" aria-label="${esc(window.Store.formatPercent(pct * 100, { digits: 0 }))}"><span class="goal-bar-fill" style="width: ${w}%;"></span>${marks.map(m => `<i style="left: ${m}%;"></i>`).join('')}</div>` +
        (labels ? `<div class="goal-ms" aria-hidden="true">${marks.map(m => `<span style="left: ${m}%;" class="${w >= m ? 'is-hit' : ''}">${w >= m ? '✓ ' : ''}${m}%</span>`).join('')}</div>` : '');
    },
    pctText(pct) { return window.Store.formatPercent(Math.floor(pct * 100), { digits: 0 }); },
    // a toast with Undo, the app's own (Components.Toast)
    toast(text, sub, undo) {
      const C = window.Components;
      if (!C || !C.Toast) return;
      C.Toast.show(Object.assign({ text, sub }, undo ? { actionLabel: this.t('goals.undo'), onAction: undo } : {}));
    },
    dayLabel(ymd) {
      const [y, m, d] = String(ymd).split('-').map(Number);
      try { return new Intl.DateTimeFormat(window.Store.getLocale(), { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d)); } catch (e) { return ymd; }
    },
    // 1.5.0 (GL-5c): a suggestion already answered this month
    dismissed(ym, what) {
      const d = window.Store.getGoalPrefs().dismissed || {};
      return (d[ym] || []).includes(what);
    },
    // what a change does, before Confirm: [[label, from, to]…]
    changes(rows) {
      return `<ul class="goal-change">${rows.map(r => `<li>${esc(this.t('goals.change.row', { label: r[0], from: r[1], to: r[2] }))}</li>`).join('')}</ul>`;
    },
    // the recessed Suggested card (a suggestion, never an action by itself)
    // GL-10 (owner 2026-12-23): `fold` = {open, line, attr} makes it one row to
    // tap — the label and what it is about — that opens the card in place
    sugg(id, label, body, fold) {
      if (fold) {
        return `<section class="gf-suggested goal-sugg goal-sugg--fold${fold.open ? ' is-open' : ''}" id="${id}" aria-labelledby="${id}-h">
          <button type="button" class="goal-sugg-toggle" id="${id}-h" ${fold.attr} aria-expanded="${!!fold.open}" data-focus-key="${id}-h">
            <i data-lucide="sparkles" aria-hidden="true"></i>
            <span class="goal-sugg-what"><small>${esc(label)}</small>${fold.open ? '' : `<b>${esc(fold.line)}</b>`}</span>
            <i data-lucide="chevron-down" class="goal-sugg-chev" aria-hidden="true"></i>
          </button>${fold.open ? body : ''}</section>`;
      }
      return `<section class="gf-suggested goal-sugg" id="${id}" aria-labelledby="${id}-h"><div class="gf-sugg-head" id="${id}-h"><i data-lucide="sparkles" aria-hidden="true"></i>${esc(label)}</div>${body}</section>`;
    },
    actions(confirmAttr, closeAttr) {
      return `<div class="goal-sugg-actions"><button type="button" class="btn btn-primary" ${confirmAttr}>${this.t('goals.confirm')}</button><button type="button" class="btn btn-secondary" ${closeAttr}>${this.t('common.cancel')}</button></div>`;
    },
    snapshot(id) {
      const g = window.Store.getGoal(id);
      return g ? JSON.parse(JSON.stringify(g)) : null;
    },
    // 1.5.0 (GL-9, owner 2026-12-21): Restart a cancelled goal — the review
    // card, re-planned from next month (what was saved stays counted). On the
    // free plan it follows the one-active-goal rule, like Resume (Q15).
    restart(id) {
      const S = window.Store;
      const g = S.getGoal(id);
      if (!g || g.status !== 'cancelled') return;
      const go = () => window.Router.navigate(`#goal-new?edit=${encodeURIComponent(id)}&restart=1`);
      const Pro = window.Pro;
      const others = S.getGoals().filter(x => x.status === 'active' && x.id !== id);
      if (Pro && Pro.FREE_GOAL_LIMIT && !Pro.isActive(S.getState()) && others.length >= Pro.FREE_GOAL_LIMIT) {
        window.Views.GoalView._resumeGate(g, others[0], go);
        return;
      }
      go();
    },
    restore(goal) { if (goal) window.Store.dispatch('RESTORE_GOAL', { goal }); }
  },

  // 1.5.0 (GL-1, GL-5): the savings Goals area — a tab-level page (6th tab).
  // Active / Completed, a card per goal, the account card. The new-goal flow
  // (#goal-new) and the last-month suggestions arrive with GL-5b / GL-5c.
  GoalsView: {
    tab: 'active', // session only
    render(state) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const goals = S.getGoals();
      const act = goals.filter(g => g.status === 'active' || g.status === 'paused');
      const fin = goals.filter(g => g.status === 'done' || g.status === 'cancelled');
      // BUG-229: one sum, one currency (the main one when any goal is in it)
      const inSum = act.some(g => G.own(g)) ? act.filter(g => G.own(g)) : act.filter(g => S.goalCurrency(g) === S.goalCurrency(act[0]));
      const setAside = inSum.reduce((sum, g) => sum + S.goalProgress(g).saved, 0);
      const sub = inSum.length
        ? t(inSum.length === 1 ? 'goals.subtitle.one' : 'goals.subtitle.other', { amount: G.money(setAside, inSum[0]), count: inSum.length })
        : t('goals.subtitle.none');
      const head = `
        <h1 class="page-header-title" style="margin-top: var(--space-4); margin-bottom: var(--space-1);">${t('goals.title')}</h1>
        <div class="goals-head-row">
          <span class="goals-sub">${esc(sub)}</span>
          <a href="#goal-new" class="btn btn-primary goals-new-btn" id="btn-goal-new"><i data-lucide="plus" aria-hidden="true"></i><span>${t('goals.new')}</span></a>
        </div>`;
      if (!goals.length) {
        return `
        <div id="goals-page" class="container insights-page" style="padding-bottom: 100px;">
          ${head}
          <div class="insight-highlight insight-quiet" id="goals-empty">
            <span class="insight-head">${t('goals.empty.title')}</span>
            <span class="insight-body">${t('goals.empty.body')}</span>
          </div>
        </div>`;
      }
      const tab = this.tab === 'done' ? 'done' : 'active';
      const tabs = `
        <div class="goals-tabs" role="tablist" aria-label="${esc(t('goals.tabs.aria'))}">
          <button type="button" role="tab" id="goals-tab-active" data-goals-tab="active" aria-selected="${tab === 'active'}" class="${tab === 'active' ? 'is-on' : ''}">${esc(t('goals.tab.active', { count: act.length }))}</button>
          <button type="button" role="tab" id="goals-tab-done" data-goals-tab="done" aria-selected="${tab === 'done'}" class="${tab === 'done' ? 'is-on' : ''}">${esc(t('goals.tab.done', { count: fin.length }))}</button>
        </div>`;
      let body;
      if (tab === 'active') {
        body = this._suggestions(act) + act.map(g => this._card(g)).join('') + this._accounts(act);
      } else {
        body = fin.length
          ? fin.map(g => (g.status === 'cancelled' ? this._cancelledRow(g) : this._card(g))).join('') + `<p class="goals-note">${t('goals.completed.note')}</p>`
          : `<div class="card goals-quiet">${t('goals.completed.empty')}</div>`;
      }
      return `
        <div id="goals-page" class="container insights-page" style="padding-bottom: 100px;">
          ${head}
          ${tabs}
          <div class="goals-list" id="goals-list">${body}</div>
        </div>`;
    },
    // 1.5.0 (GL-9): a cancelled goal is one short row (icon, name, what it saved)
    _cancelledRow(g) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const saved = window.Store.goalProgress(g).saved;
      return `<button type="button" class="card goal-row is-cancelled" data-goal-cancelled="${esc(g.id)}" aria-haspopup="dialog">
          ${G.icon(g, 'sm')}
          <span class="goal-card-name"><b>${esc(g.name)}</b><small>${esc(t('goals.cancelled.row', { amount: G.money(saved, g) }))}</small></span>
          <i data-lucide="chevron-right" aria-hidden="true"></i>
        </button>`;
    },
    _cancelledSheet(id) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const g = S.getGoal(id);
      if (!g) return;
      window.Components.Modal.show({
        title: esc(g.name),
        content: `<div id="goal-cancelled-sheet"><p class="goals-sheet-p">${esc(t('goals.cancelled.body', { amount: G.money(S.goalProgress(g).saved, g) }))}</p></div>`,
        saveText: esc(t('goals.restart')),
        saveClass: 'btn-primary',
        showDelete: true,
        deleteText: esc(t('goals.manage.delete')),
        showCancel: true,
        onSave: (close) => { close(); G.restart(id); },
        onDelete: (close) => {
          close();
          const snap = G.snapshot(id);
          if (S.dispatch('DELETE_GOAL', { goalId: id }) === false) return;
          G.toast(t('goals.toast.deleted'), '', () => G.restore(snap));
        }
      });
    },
    _card(g) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const M = v => G.money(v, g); // BUG-229: the goal's own currency
      const p = window.Store.goalProgress(g);
      const st = G.status(g, p);
      // the next month still ahead (a missed one shows as "behind", not as next)
      const ahead = g.plan.find(l => l.kind === 'month' && !l.paid && l.ym >= G.curYm());
      const next = g.status === 'active' && ahead ? t('goals.next', { amount: M(ahead.amount), date: G.firstLabel(ahead.ym) }) : '';
      const streak = p.streak >= 3 && g.status === 'active'
        ? `<span class="goal-chip goal-chip--streak"><i data-lucide="flame" aria-hidden="true"></i>${esc(t(p.streak === 1 ? 'goals.streak.one' : 'goals.streak.other', { count: p.streak }))}</span>` : '';
      return `
        <a href="#goal?id=${encodeURIComponent(g.id)}" class="card goal-card${g.status === 'done' ? ' is-done' : ''}${g.status === 'cancelled' ? ' is-cancelled' : ''}" data-goal-id="${esc(g.id)}">
          ${g.status === 'done' ? `<span class="goal-stamp" aria-hidden="true">${esc(t('goals.done.stamp'))}</span>` : ''}
          <span class="goal-card-top">
            ${G.icon(g)}
            <span class="goal-card-name"><b>${esc(g.name)}</b><small>${esc(t('goals.card.of', { saved: M(p.saved), target: M(g.target) }))}</small></span>
            ${g.status === 'done' ? '' : `<span class="goal-card-pct">${esc(G.pctText(p.pct))}</span>`}
          </span>
          ${G.bar(p.pct)}
          <span class="goal-card-status"><span class="${st.cls}">${esc(st.text)}</span>${next ? `<span class="goal-card-next"> · ${esc(next)}</span>` : ''}</span>
          ${streak}
        </a>`;
    },
    // 1.5.0 (GL-5c, F17): last month's budget leftover and irregular income,
    // offered to a goal. Only a month that has ended counts; the change is shown
    // before Confirm and the result keeps Undo. Smart Insights only points here.
    _sugg: null, // {what, goalId, amount, open} (session only)
    _suggOpen: null, // GL-10: {leftover?, irregular?} cards opened on this visit
    _suggestions(act) {
      const W = window.Goals;
      const G = window.Views._Goals;
      const active = act.filter(g => g.status === 'active' && G.own(g));
      if (!active.length || !W) return '';
      const state = window.Store.getState();
      const out = [];
      const lo = W.leftover(state);
      if (lo.total > 0 && !G.dismissed(lo.ym, 'leftover')) out.push(this._suggCard('leftover', lo, active));
      const ir = W.irregular(state);
      if (ir.total > 0 && !G.dismissed(ir.ym, 'irregular')) out.push(this._suggCard('irregular', ir, active));
      return out.join('');
    },
    _suggCard(what, data, active) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const s = this._sugg && this._sugg.what === what ? this._sugg : { what };
      const goal = active.find(g => g.id === s.goalId) || active[0];
      const half = Math.round(data.total * 50) / 100;
      const amount = s.amount > 0 ? s.amount : data.total;
      const month = G.ymLabel(data.ym);
      const cat = id => { const k = (S.getState().categories || []).find(x => x.id === id); return k ? S.categoryLabel(k) : ''; };
      let body = `<p class="goals-sheet-p goal-sugg-text">${esc(t(what === 'leftover' ? 'goals.left.body' : 'goals.irr.body', { amount: G.money(data.total), month }))}</p>`;
      if (what === 'leftover') {
        body += `<details class="gf-why" id="goal-sugg-${what}-why"><summary>${esc(t('goals.left.why', { amount: G.money(data.total) }))}</summary>
          <ul class="gf-list">${data.rows.map(r => `<li>${esc(t('goals.left.row', { name: cat(r.categoryId), limit: G.money(r.limit), spent: G.money(r.spent), diff: G.money(r.diff) }))}</li>`).join('')}</ul>
          <p class="goals-sheet-p">${t('goals.left.only')}</p></details>`;
      } else {
        body += `<details class="gf-why" id="goal-sugg-${what}-why"><summary>${t('goals.irr.why')}</summary><p class="goals-sheet-p">${t('goals.irr.rule')}</p>
          <ul class="gf-list">${data.rows.map(r => `<li>${esc(t('goals.irr.row', { date: G.dayLabel(r.date), name: r.note || cat(r.categoryId), amount: G.money(r.amount) }))}</li>`).join('')}</ul></details>`;
      }
      if (active.length > 1) {
        body += `<div class="gf-label">${t('goals.pick.goal')}</div><div class="goal-chips">${active.map(g => `<button type="button" class="goal-chip" data-sg-what="${what}" data-sg-goal="${esc(g.id)}" aria-pressed="${g.id === goal.id}">${esc(g.name)}</button>`).join('')}</div>`;
      }
      if (what === 'irregular' && half > 0 && half < data.total) {
        body += `<div class="gf-label">${t('goals.pick.amount')}</div><div class="goal-chips">${[[data.total, 'goals.amt.all'], [half, 'goals.amt.half']].map(([v, k]) => `<button type="button" class="goal-chip" data-sg-what="${what}" data-sg-amount="${v}" aria-pressed="${v === amount}">${esc(t(k, { amount: G.money(v) }))}</button>`).join('')}</div>`;
      }
      if (s.open) {
        const p = S.goalProgress(goal);
        const from = G.fromOf(goal); // BUG-228: never a blank account
        const same = from === goal.intoAccountId;
        body += G.changes([[goal.name, G.money(p.saved), G.money(p.saved + amount)]]) +
          `<p class="goals-note">${esc(same
            ? t('goals.oneOff.setAside', { amount: G.money(amount), account: G.accountName(goal.intoAccountId) })
            : t('goals.oneOff.transfer', { amount: G.money(amount), from: G.accountName(from), into: G.accountName(goal.intoAccountId) }))}</p>` +
          G.actions(`data-sg-confirm="${what}"`, `data-sg-close="${what}"`);
      } else {
        body += `<div class="goal-sugg-actions"><button type="button" class="btn btn-primary" data-sg-see="${what}">${t('goals.see')}</button><button type="button" class="gf-link" data-sg-dismiss="${what}" data-sg-ym="${esc(data.ym)}">${t('goals.notNow')}</button></div>`;
      }
      return G.sugg('goal-sugg-' + what, t('goals.sugg.lastMonth'), body, {
        open: !!(this._suggOpen && this._suggOpen[what]),
        line: t(what === 'leftover' ? 'goals.left.short' : 'goals.irr.short', { amount: G.money(data.total) }),
        attr: `data-sg-toggle="${what}"`
      });
    },
    _confirmSugg(what) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const W = window.Goals;
      const state = S.getState();
      const data = what === 'leftover' ? W.leftover(state) : W.irregular(state);
      const active = S.getGoals().filter(g => g.status === 'active' && G.own(g));
      const s = this._sugg || {};
      const goal = active.find(g => g.id === s.goalId) || active[0];
      if (!goal || !(data.total > 0)) return;
      const amount = s.amount > 0 ? s.amount : data.total;
      const note = t(what === 'leftover' ? 'goals.note.leftover' : 'goals.note.irregular', { month: G.ymLabel(data.ym) });
      const before = new Set(goal.plan.map(l => l.id));
      if (S.dispatch('ADD_GOAL_ONE_OFF', { goalId: goal.id, amount, note, fromAccountId: G.fromOf(goal) }) === false) return;
      const after = S.getGoal(goal.id);
      const line = after && after.plan.find(l => !before.has(l.id));
      if (!line) return;
      S.dispatch('SET_GOAL_PREFS', { dismiss: { ym: data.ym, what } });
      this._sugg = null;
      G.toast(t('goals.toast.added', { amount: G.money(amount), name: goal.name }), '', () => {
        if (line) S.dispatch('UNMARK_GOAL_PAID', { goalId: goal.id, lineId: line.id });
        S.dispatch('SET_GOAL_PREFS', { undismiss: { ym: data.ym, what } });
      });
    },
    // each account an active goal saves into: its balance, what goals hold, what's left
    _accounts(act) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const ids = [...new Set(act.map(g => g.intoAccountId).filter(Boolean))];
      return ids.map(id => {
        const held = act.filter(g => g.intoAccountId === id).reduce((sum, g) => sum + S.goalProgress(g).saved, 0);
        const bal = S.getAccountBalance(id);
        const money = v => G.money(v, { intoAccountId: id });
        return `
          <section class="card goals-account" aria-label="${esc(G.accountName(id))}">
            <div class="goals-account-top"><span class="goal-emoji" aria-hidden="true"><i data-lucide="piggy-bank"></i></span><span class="goal-card-name"><b>${esc(G.accountName(id))}</b><small>${t('goals.savings.balance')}</small></span><span class="goal-card-pct">${esc(money(bal))}</span></div>
            <div class="goals-kv"><span>${t('goals.savings.setAside')}</span><b>${esc(money(held))}</b></div>
            <div class="goals-kv"><span>${t('goals.savings.available')}</span><b>${esc(money(Math.max(0, bal - held)))}</b></div>
          </section>`;
      }).join('');
    },
    attachEvents(root) {
      root.querySelectorAll('[data-goals-tab]').forEach(b => b.addEventListener('click', () => {
        this.tab = b.dataset.goalsTab;
        window.Store.emit();
      }));
      root.querySelectorAll('[data-goal-cancelled]').forEach(b => b.addEventListener('click', () => this._cancelledSheet(b.dataset.goalCancelled)));
      // 1.5.0 (GL-5c): the last-month suggestions
      const sg = (what) => { if (!this._sugg || this._sugg.what !== what) this._sugg = { what }; return this._sugg; };
      const each = (sel, fn) => root.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b)));
      each('[data-sg-toggle]', b => {
        const what = b.dataset.sgToggle;
        const on = !(this._suggOpen && this._suggOpen[what]);
        this._suggOpen = Object.assign({}, this._suggOpen, { [what]: on });
        if (!on && this._sugg && this._sugg.what === what) this._sugg = null; // closed = nothing half chosen
        window.Store.emit();
      });
      each('[data-sg-goal]', b => { sg(b.dataset.sgWhat).goalId = b.dataset.sgGoal; window.Store.emit(); });
      each('[data-sg-amount]', b => { sg(b.dataset.sgWhat).amount = Number(b.dataset.sgAmount); window.Store.emit(); });
      each('[data-sg-see]', b => { sg(b.dataset.sgSee).open = true; window.Store.emit(); });
      each('[data-sg-close]', b => { sg(b.dataset.sgClose).open = false; window.Store.emit(); });
      each('[data-sg-dismiss]', b => { this._sugg = null; window.Store.dispatch('SET_GOAL_PREFS', { dismiss: { ym: b.dataset.sgYm, what: b.dataset.sgDismiss } }); });
      each('[data-sg-confirm]', b => this._confirmSugg(b.dataset.sgConfirm));
      if (window.StackdHydrateIcons) window.StackdHydrateIcons(root);
    },
    destroy() { this._suggOpen = null; this._sugg = null; } // GL-10: every visit starts with the small rows
  },

  // 1.5.0 (GL-5): one goal (#goal?id=…): progress, its months, Mark paid with
  // Undo, a sheet to mark a month as not paid, Pause / Resume, Cancel, Delete.
  GoalView: {
    _celebrate: null, // the goal that just reached its target (session only)
    render(state) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const id = (window.Router && window.Router.getParams().id) || '';
      const g = S.getGoal(id);
      const M = v => G.money(v, g); // BUG-229: the goal's own currency
      const close = `<a href="#goals" data-router-leave class="page-close" aria-label="${esc(t('goals.page.back'))}"><i data-lucide="x" aria-hidden="true"></i></a>`;
      if (!g) {
        return `<div class="container" id="goal-page" style="padding-bottom: 100px;">
          <div class="bdg-editor-head"><h1 class="header-title bdg-editor-title"><span>${t('goals.title')}</span></h1>${close}</div>
          <div class="card goals-quiet" id="goal-missing">${t('goals.page.notFound')}</div></div>`;
      }
      const p = S.goalProgress(g);
      const st = G.status(g, p);
      const done = g.status === 'done';
      const last = p.last ? p.last.ym : null;
      const by = g.status === 'active' && last ? t(g.kind === 'emergency' ? 'goals.page.fullBy' : 'goals.page.by', { month: G.ymLabel(last) }) : '';
      const banner = done && this._celebrate === g.id
        ? `<div class="goal-banner" role="status"><span aria-hidden="true">🎉</span><span><b>${esc(t('goals.done.title', { name: g.name }))}</b>${esc(t('goals.done.body', { amount: M(p.saved) }))}</span></div>` : '';
      const pausedNote = g.status === 'paused' && g.pausedReason === 'account' && !(S.getState().accounts || []).some(a => a.id === g.intoAccountId)
        ? `<div class="card goals-quiet" id="goal-paused-account">${t('goals.page.pausedAccount')}</div>` : '';
      const hero = `
        <section class="card goal-hero${done ? ' is-done' : ''}" aria-label="${esc(g.name)}">
          ${done ? `<span class="goal-stamp${this._celebrate === g.id ? ' is-new' : ''}" aria-hidden="true">${esc(t('goals.done.stamp'))}</span>` : ''}
          <div class="goal-card-top">
            ${G.icon(g, 'lg')}
            <span class="goal-card-name"><b class="goal-hero-saved" id="goal-saved">${esc(M(p.saved))}</b><small>${esc(t('goals.page.target', { target: M(g.target) }))}</small></span>
            ${done ? '' : `<span class="goal-card-pct">${esc(G.pctText(p.pct))}</span>`}
          </div>
          ${G.bar(p.pct, true)}
          <div class="goal-card-status"><span class="${st.cls}" id="goal-status">${esc(st.text)}</span>${by ? `<span class="goal-card-next"> · ${esc(by)}</span>` : ''}</div>
          ${p.streak >= 3 && g.status === 'active' ? `<span class="goal-chip goal-chip--streak"><i data-lucide="flame" aria-hidden="true"></i>${esc(t(p.streak === 1 ? 'goals.streak.one' : 'goals.streak.other', { count: p.streak }))}</span>` : ''}
        </section>`;
      const lines = this._lines(g, p);
      const manage = this._manage(g);
      return `
        <div class="container" id="goal-page" data-goal-id="${esc(g.id)}" style="padding-bottom: 100px;">
          <div class="bdg-editor-head"><h1 class="header-title bdg-editor-title"><span>${esc(g.name)}</span></h1>${close}</div>
          ${banner}
          ${hero}
          ${pausedNote}
          ${this._recheckHtml(g)}
          ${this._catchHtml(g, p)}
          ${lines}
          ${manage}
        </div>`;
    },
    // 1.5.0 (GL-5c): which suggestion on this page is open (session only)
    _open: null, // {id, what: 'catch'|'move'|'lower'|'keep'}
    // Catch up: the missed months' money spread over the months still ahead
    _catchPlan(g) {
      const cur = window.Views._Goals.curYm();
      const S = window.Store;
      const months = g.plan.filter(l => l.kind === 'month' && !l.paid);
      const missed = months.filter(l => l.ym < cur);
      const fut = months.filter(l => l.ym >= cur);
      if (g.status !== 'active' || !missed.length || !fut.length) return null;
      const total = Math.round(missed.reduce((s, l) => s + l.amount - S.goalLinePaid(l), 0) * 100) / 100;
      const n = fut.length;
      const add = Math.floor(total / n * 100) / 100;
      // BUG-224: `rest` = what each month still has to bring in (UPDATE_GOAL's
      // plan); a month part-paid already keeps what is in it
      const cents = v => Math.round(v * 100) / 100;
      const lines = fut.map((l, i) => {
        const amount = cents(l.amount + (i === n - 1 ? total - add * (n - 1) : add));
        return { ym: l.ym, from: l.amount, amount, rest: cents(amount - S.goalLinePaid(l)) };
      });
      return { total, n, add, lines };
    },
    _catchHtml(g, p) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const M = v => G.money(v, g); // BUG-229: the goal's own currency
      const c = p.diff < -0.004 ? this._catchPlan(g) : null;
      if (!c) return '';
      const open = this._open && this._open.id === g.id && this._open.what === 'catch';
      let body = `<p class="goals-sheet-p goal-sugg-text">${esc(t(c.n === 1 ? 'goals.catch.body.one' : 'goals.catch.body.other', { amount: M(c.total), count: c.n }))}</p>`;
      body += open
        ? G.changes(c.lines.map(l => [G.firstLabel(l.ym), M(l.from), M(l.amount)])) +
          `<p class="goals-note">${esc(t('goals.catch.room', { amount: M(c.add) }))}</p>` + G.actions('data-gv-confirm="catch"', 'data-gv-close')
        : `<div class="goal-sugg-actions"><button type="button" class="btn btn-primary" data-gv-see="catch">${t('goals.see')}</button></div>`;
      return G.sugg('goal-catch', t('goals.sugg.catch'), body);
    },
    // the monthly re-check: only when the goal's level got worse than at setup
    _recheckHtml(g) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const W = window.Goals;
      if (g.status !== 'active' || !W) return '';
      const r = W.recheck(g, window.Store.getState());
      if (!r || !r.worse) return '';
      const lvl = k => t('goals.level.' + k);
      const sel = this._open && this._open.id === g.id && ['move', 'lower', 'keep'].includes(this._open.what) ? this._open.what : null;
      let body = `<p class="goals-sheet-p goal-sugg-text">${esc(t(r.left < 0 ? 'goals.recheck.bodyOver' : 'goals.recheck.body', { name: g.name, level: lvl(r.now), monthly: G.money(r.monthly), left: G.money(Math.max(0, r.left)), room: G.money(r.room), was: lvl(r.was) }))}</p>`;
      const opts = [];
      if (r.move) opts.push(['move', t('goals.recheck.move', { month: G.ymLabel(r.move.lastYm) })]);
      if (r.lower) opts.push(['lower', t('goals.recheck.lower', { amount: G.money(r.lower.target) })]);
      opts.push(['keep', t('goals.recheck.keep')]);
      body += `<div class="goal-chips">${opts.map(([k, l]) => `<button type="button" class="goal-chip" data-gv-pick="${k}" aria-pressed="${sel === k}">${esc(l)}</button>`).join('')}</div>`;
      if (sel) {
        let rows = [];
        let level = r.now;
        if (sel === 'move') { level = W.level(r.move.monthly, r.room); rows = [[t('goals.recheck.end'), G.ymLabel(r.lastYm), G.ymLabel(r.move.lastYm)], [t('goals.recheck.each'), G.money(r.monthly), G.money(r.move.monthly)]]; }
        if (sel === 'lower') { level = W.level(r.lower.monthly, r.room); rows = [[t('goals.recheck.target'), G.money(g.target), G.money(r.lower.target)], [t('goals.recheck.each'), G.money(r.monthly), G.money(r.lower.monthly)]]; }
        body += (rows.length
          ? G.changes(rows) + `<div class="gf-sugg-main">${window.Views.GoalFlowView._levelBadge(level)}</div>`
          : `<p class="goals-note">${t('goals.recheck.keepNote')}</p>`) + G.actions(`data-gv-confirm="${sel}"`, 'data-gv-close');
      }
      return G.sugg('goal-recheck', t('goals.sugg.recheck'), body);
    },
    _confirm(id, what) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const W = window.Goals;
      const g = S.getGoal(id);
      if (!g) return;
      const snap = G.snapshot(id);
      const undo = () => G.restore(snap);
      this._open = null;
      if (what === 'catch') {
        const c = this._catchPlan(g);
        if (!c || S.dispatch('UPDATE_GOAL', { goalId: id, plan: c.lines.map(l => ({ ym: l.ym, amount: l.rest })) }) === false) return;
        G.toast(t('goals.toast.caughtUp'), '', undo);
        return;
      }
      const r = W.recheck(g, S.getState());
      if (!r) return;
      let ok = false;
      if (what === 'keep') ok = S.dispatch('SET_GOAL_LEVEL', { goalId: id, level: r.now }) !== false;
      if (what === 'move' && r.move) ok = S.dispatch('UPDATE_GOAL', { goalId: id, plan: r.move.lines, level: W.level(r.move.monthly, r.room) }) !== false;
      if (what === 'lower' && r.lower) ok = S.dispatch('UPDATE_GOAL', { goalId: id, target: r.lower.target, months: null, plan: r.lower.lines, level: W.level(r.lower.monthly, r.room) }) !== false;
      if (ok) G.toast(t(what === 'keep' ? 'goals.toast.kept' : 'goals.toast.planChanged'), '', undo);
      else S.emit();
    },
    // Q15: resuming while another goal is active asks for Pro, or to pause that one
    _resumeGate(g, other, then) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      window.Components.Modal.show({
        title: esc(t('goals.resume.title', { name: g.name })),
        content: `<div id="goal-resume-sheet"><p class="goals-sheet-p">${esc(t('goals.resume.body', { active: other.name }))}</p><button type="button" class="btn btn-secondary goal-sheet-btn" id="goal-swap">${esc(t('goals.resume.swap', { active: other.name }))}</button></div>`,
        saveText: esc(t('pro.seePro')),
        saveClass: 'btn-primary',
        showCancel: true,
        cancelText: esc(t('goals.resume.keep')),
        onSave: (close) => { close(); window.Router.navigate('#purchases'); }
      });
      const swap = document.getElementById('goal-swap');
      if (then && swap) swap.textContent = t('goals.restart.swap', { active: other.name });
      if (swap) swap.addEventListener('click', () => {
        const a = G.snapshot(other.id);
        const b = G.snapshot(g.id);
        window.Components.Modal.hide();
        S.dispatch('PAUSE_GOAL', { goalId: other.id });
        if (then) { G.toast(t('goals.toast.pausedOther', { active: other.name }), '', () => G.restore(a)); then(); return; }
        S.dispatch('RESUME_GOAL', { goalId: g.id });
        G.toast(t('goals.toast.swapped', { name: g.name, active: other.name }), '', () => { G.restore(a); G.restore(b); });
      });
    },
    _lines(g, p) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const M = v => G.money(v, g); // BUG-229: the goal's own currency
      const S = window.Store;
      const cur = G.curYm();
      const into = G.accountName(g.intoAccountId);
      // 1.5.0 (GL-9): where a month's money came from (its payments' accounts)
      const fromOf = l => {
        const names = [];
        (l.parts || []).forEach(x => {
          const n = x.fromAccountId === g.intoAccountId ? into : G.accountName(x.fromAccountId);
          if (n && !names.includes(n)) names.push(n);
        });
        return names.length ? t('goals.line.from', { accounts: names.join(', ') }) : t('goals.line.into', { account: into });
      };
      const order = { start: 0, month: 1, oneOff: 1 };
      const list = g.plan.slice().sort((a, b) => (order[a.kind] - order[b.kind]) || (a.ym < b.ym ? -1 : a.ym > b.ym ? 1 : 0));
      if (!list.length) return '';
      const ahead = g.plan.find(l => l.kind === 'month' && !l.paid && l.ym > cur);
      const rows = list.map(l => {
        const title = l.kind === 'start' ? t('goals.line.start') : l.kind === 'oneOff' ? (l.note || t('goals.line.oneOff')) : G.ymLabel(l.ym);
        const amount = M(S.goalLineAmount(l));
        // BUG-227: an extra says where ITS money came from
        const src = l.kind === 'oneOff' ? (l.fromAccountId || (l.txRef ? g.fromAccountId : null)) : null;
        const sub = l.kind === 'month' ? fromOf(l) : src && src !== g.intoAccountId && G.accountName(src)
          ? `${G.accountName(src)} → ${into}` : into;
        const late = S.goalLinePending ? S.goalLinePending(l).length : 0;
        const inner = (state, amt) => `
          <span class="goal-line-main"><b>${esc(title)}</b><small>${esc(late ? t('goals.line.pending') : sub)}</small></span>
          <span class="goal-line-end"><span class="goal-line-amt">${esc(amt || amount)}</span>${state}</span>`;
        if (l.paid) {
          const word = l.kind === 'start' || (l.kind === 'month' ? !(l.parts || []).some(x => x.txRef) : !l.txRef) ? t('goals.line.setAside') : t('goals.line.paid');
          return `<button type="button" class="goal-line goal-line--paid" data-unpay="${esc(l.id)}" aria-label="${esc(t('goals.line.paidAria', { month: title, amount }))}">${inner(`<small class="is-ahead">✓ ${esc(word)}</small>`)}</button>`;
        }
        const part = l.kind === 'month' ? S.goalLinePaid(l) : 0;
        // due and missed months, plus the first month still ahead (paying early is fine)
        const canPay = g.status === 'active' && (part > 0 || l.ym <= cur || (ahead && ahead.id === l.id));
        if (part > 0) {
          const of = t('goals.line.partOf', { paid: M(part), amount });
          const state = canPay
            ? `<button type="button" class="goal-pay" data-pay="${esc(l.id)}" aria-label="${esc(t('goals.line.partAria', { month: title, paid: M(part), amount }))}">${esc(t('goals.line.addRest'))}</button>`
            : `<small class="goal-line-planned">${esc(t('goals.line.planned'))}</small>`;
          return `<div class="goal-line goal-line--part"><button type="button" class="goal-line-hit" data-unpay="${esc(l.id)}" aria-label="${esc(t('goals.line.partChange', { month: title }))}"></button>${inner(state, of)}</div>`;
        }
        const state = canPay
          ? `<button type="button" class="goal-pay" data-pay="${esc(l.id)}" aria-label="${esc(t('goals.line.markAria', { month: title, amount }))}">${esc(t('goals.line.markPaid'))}</button>`
          : `<small class="goal-line-planned">${esc(t('goals.line.planned'))}</small>`;
        return `<div class="goal-line">${inner(state)}</div>`;
      }).join('');
      return `<div class="section-title goals-section">${t('goals.page.months')}</div><div class="card goal-lines">${rows}</div>`;
    },
    _manage(g) {
      const t = window.Views._Goals.t.bind(window.Views._Goals);
      const b = (act, icon, label, cls) => `<button type="button" class="goal-chip${cls ? ' ' + cls : ''}" data-goal-act="${act}"><i data-lucide="${icon}" aria-hidden="true"></i>${esc(label)}</button>`;
      let chips = '';
      let note = '';
      if (g.status === 'active') {
        chips = b('edit', 'pencil', t('goals.manage.edit')) + b('pause', 'pause', t('goals.manage.pause')) + b('cancel', 'x-circle', t('goals.manage.cancel'), 'is-danger');
        note = t('goals.manage.pauseNote');
      } else if (g.status === 'paused') {
        // after an account was deleted, Resume comes back once Edit gave the goal accounts again
        const accs = window.Store.getState().accounts || [];
        const ready = accs.some(a => a.id === g.intoAccountId);
        chips = b('edit', 'pencil', t('goals.manage.edit')) + (ready ? b('resume', 'play', t('goals.manage.resume')) : '') + b('cancel', 'x-circle', t('goals.manage.cancel'), 'is-danger');
        note = ready ? t('goals.manage.resumeNote') : '';
      } else if (g.status === 'cancelled') {
        chips = b('restart', 'rotate-ccw', t('goals.restart')) + b('delete', 'trash-2', t('goals.manage.delete'), 'is-danger');
      } else {
        chips = b('delete', 'trash-2', t('goals.manage.delete'), 'is-danger');
      }
      return `<div class="section-title goals-section">${t('goals.manage.title')}</div><div class="goal-chips">${chips}</div>${note ? `<p class="goals-note">${esc(note)}</p>` : ''}`;
    },
    attachEvents(root) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const page = root.querySelector('#goal-page');
      const id = page && page.dataset.goalId;
      if (window.StackdHydrateIcons) window.StackdHydrateIcons(root);
      if (!id) return;
      const milestone = (before, after, target) => {
        const hit = [0.75, 0.5, 0.25].find(m => before / target < m && after / target >= m);
        return hit ? t('goals.milestone.' + Math.round(hit * 100)) : '';
      };
      this._milestone = milestone;
      root.querySelectorAll('[data-pay]').forEach(btn => btn.addEventListener('click', () => this._pay(id, btn.dataset.pay)));
      root.querySelectorAll('[data-unpay]').forEach(btn => btn.addEventListener('click', () => this._unpaySheet(id, btn.dataset.unpay)));
      root.querySelectorAll('[data-goal-act]').forEach(btn => btn.addEventListener('click', () => this._act(id, btn.dataset.goalAct)));
      // 1.5.0 (GL-5c): catch-up and re-check — see the change, then Confirm
      const open = (what) => { this._open = what ? { id, what } : null; S.emit(); };
      root.querySelectorAll('[data-gv-see]').forEach(b => b.addEventListener('click', () => open(b.dataset.gvSee)));
      root.querySelectorAll('[data-gv-pick]').forEach(b => b.addEventListener('click', () => open(b.dataset.gvPick)));
      root.querySelectorAll('[data-gv-close]').forEach(b => b.addEventListener('click', () => open(null)));
      root.querySelectorAll('[data-gv-confirm]').forEach(b => b.addEventListener('click', () => this._confirm(id, b.dataset.gvConfirm)));
    },
    // 1.5.0 (GL-9, owner 2026-12-21): "Where did it come from?" — a month is
    // paid from one or more accounts (the last one used comes first; the
    // goal's own account means the money is already there), or by counting a
    // transfer already in History. Less than the month leaves it part-paid.
    // BUG-232: a month whose transfer is only marked not paid in History is paid
    // by marking that transfer paid — never by making a second one
    _pay(id, lineId) {
      const S = window.Store;
      const G = window.Views._Goals;
      const g = S.getGoal(id);
      const line = g && g.plan.find(l => l.id === lineId);
      const refs = S.goalLinePending ? S.goalLinePending(line) : [];
      if (!refs.length) { this._paySheet(id, lineId); return; }
      const before = S.goalProgress(g).saved;
      const mark = (isPaid) => S.batch(() => refs.forEach(ref => {
        const x = (S.getState().transactions || []).find(y => y.transferRef === ref);
        if (x) S.dispatch('TOGGLE_TRANSACTION_PAID', { id: x.id, isPaid });
      }));
      if (mark(true) === false) return;
      const after = S.getGoal(id);
      if (after && after.status === 'done') this._celebrate = id;
      G.toast(G.t('goals.toast.paid', { amount: G.money(S.goalProgress(after).saved - before, g) }), '', () => { this._celebrate = null; mark(false); });
    },
    _paySheet(id, lineId) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const F = window.Views.GoalFlowView;
      const g = S.getGoal(id);
      const M = v => G.money(v, g); // BUG-229: the goal's own currency
      const line = g && g.plan.find(l => l.id === lineId);
      if (!line || line.kind !== 'month' || line.paid) return;
      const into = g.intoAccountId;
      const ccy = S.goalCurrency(g);
      const accs = F._accounts(ccy);
      const paidSoFar = S.goalLinePaid(line);
      const rest = Math.max(0, Math.round((line.amount - paidSoFar) * 100) / 100);
      const first = accs.some(a => a.id === g.fromAccountId) ? g.fromAccountId : F._defaultFrom(into, ccy);
      const opts = sel => accs.filter(a => a.id !== into).map(a => `<option value="${esc(a.id)}"${a.id === sel ? ' selected' : ''}>${esc(a.name)}</option>`).join('') +
        `<option value="${esc(into)}"${sel === into ? ' selected' : ''}>${esc(t('goals.pay.here', { account: G.accountName(into) }))}</option>`;
      let n = 0;
      const row = (from, amount) => {
        const i = n++;
        return `<div class="gp-row" data-gp-row>
          <div class="form-group"><label class="form-label" for="gp-from-${i}">${esc(t('goals.pay.from'))}</label><select id="gp-from-${i}" class="form-control" data-gp-from>${opts(from)}</select></div>
          <div class="form-group"><label class="form-label" for="gp-amt-${i}">${esc(t('goals.pay.amount'))}</label><input type="text" id="gp-amt-${i}" class="form-control" inputmode="decimal" data-moneypad data-gp-amt autocomplete="off" value="${amount ? esc(S.amountInputText(amount)) : ''}"></div>
          <button type="button" class="gp-remove" data-gp-remove aria-label="${esc(t('goals.pay.remove'))}"><i data-lucide="x" aria-hidden="true"></i></button>
        </div>`;
      };
      const links = S.goalLinkable(id, 6);
      const ticked = []; // refs, in the order they were ticked
      const linkHtml = links.length
        ? `<div class="gf-label gf-label--sp">${esc(t('goals.pay.linkTitle'))}</div><div class="gf-srcs" id="gp-links">${links.map(x => `<label class="gf-src"><input type="checkbox" data-gp-link="${esc(x.txRef)}">
            <span class="gf-src-name"><b>${esc(M(x.amount))}</b><small>${esc(t('goals.pay.linkRow', { date: G.dayLabel(x.date), account: G.accountName(x.fromAccountId) }))}</small></span></label>`).join('')}</div>` : '';
      const intro = paidSoFar > 0 ? t('goals.pay.left', { amount: M(rest), paid: M(paidSoFar) }) : t('goals.pay.hint');
      window.Components.Modal.show({
        title: esc(t('goals.pay.title', { month: G.ymLabel(line.ym) })),
        content: `<div id="goal-pay-sheet"><p class="goals-sheet-p">${esc(intro)}</p>
          <div id="gp-top"><p class="gp-sum" id="gp-sum" role="status"></p><div id="gp-rows">${row(first, rest)}</div>
          <button type="button" class="gf-link gp-add" id="gp-add"><i data-lucide="plus" aria-hidden="true"></i><span>${esc(t('goals.pay.add'))}</span></button></div>${linkHtml}</div>`,
        saveText: esc(t('goals.line.markPaid')),
        saveClass: 'btn-primary',
        showCancel: true,
        onSave: (close) => {
          const sheet = document.getElementById('goal-pay-sheet');
          if (!sheet) return;
          clearFieldErrors(sheet);
          const parts = [];
          let bad = null;
          sheet.querySelectorAll('[data-gp-row]').forEach(r => {
            const amt = r.querySelector('[data-gp-amt]');
            const raw = String(amt.value || '').trim();
            if (!raw) return;
            const v = S.parseMoneyInput(raw);
            if (!(v > 0)) { if (!bad) bad = amt; return; }
            parts.push({ fromAccountId: r.querySelector('[data-gp-from]').value, amount: Math.round(v * 100) / 100 });
          });
          const link = ticked.slice();
          if (bad) { showFieldError(bad, t('goals.review.amountInvalid')); return; }
          if (!parts.length && !link.length) { showFieldError(sheet.querySelector('[data-gp-amt]'), t('goals.pay.empty')); return; }
          const g0 = S.getGoal(id);
          const before = S.goalProgress(g0).saved;
          if (S.dispatch('MARK_GOAL_PAID', { goalId: id, lineId, parts, link }) === false) return;
          const added = (S.lastGoalPartIds || []).slice();
          if (!added.length) { showFieldError(sheet.querySelector('[data-gp-amt]'), t('goals.pay.failed')); return; }
          close();
          const g1 = S.getGoal(id);
          const after = S.goalProgress(g1).saved;
          if (g1 && g1.status === 'done') this._celebrate = id;
          const ms = g1 && g1.status !== 'done' && this._milestone ? this._milestone(before, after, g1.target) : '';
          G.toast(t('goals.toast.paid', { amount: M(after - before) }), ms,
            () => { this._celebrate = null; S.dispatch('UNMARK_GOAL_PAID', { goalId: id, lineId, partIds: added }); });
        }
      });
      const box = document.getElementById('goal-pay-sheet');
      if (!box) return;
      // 1.5.0 (GL-10, owner 2026-12-23): a ticked transfer IS the payment. It
      // takes the place of the account rows, so nothing is added on top of it;
      // a line says what it pays and what stays a plain transfer. What it
      // leaves missing is asked for only when the user taps for it.
      const top = box.querySelector('#gp-top');
      const rowsBox = box.querySelector('#gp-rows');
      const sum = box.querySelector('#gp-sum');
      const addBtn = box.querySelector('#gp-add');
      let missing = rest;
      const refresh = () => {
        missing = rest;
        let over = 0;
        ticked.forEach(ref => {
          const x = links.find(l => l.txRef === ref);
          const take = Math.min(x.amount, missing);
          over = Math.round((x.amount - take) * 100) / 100;
          missing = Math.round((missing - take) * 100) / 100;
        });
        const on = ticked.length > 0;
        // the list keeps its place under the finger
        if (on && !top.style.minHeight) top.style.minHeight = `${top.offsetHeight}px`;
        const p = { amount: M(rest - missing), month: G.ymLabel(line.ym) };
        sum.textContent = !on ? ''
          : missing > 0 ? t('goals.pay.short', { ...p, rest: M(missing) })
          : over > 0 ? t('goals.pay.split', { ...p, rest: M(over) }) : t('goals.pay.covers', p);
        rowsBox.innerHTML = on ? '' : row(first, rest);
        addBtn.hidden = on && !(missing > 0);
        addBtn.querySelector('span').textContent = on ? t('goals.pay.addRest', { amount: M(missing) }) : t('goals.pay.add');
        box.querySelectorAll('[data-gp-link]').forEach(c => { c.disabled = on && !(missing > 0) && !c.checked; });
        if (window.StackdHydrateIcons) window.StackdHydrateIcons(rowsBox);
        wireRemove();
      };
      box.querySelectorAll('[data-gp-link]').forEach(c => c.addEventListener('change', () => {
        const ref = c.dataset.gpLink;
        const at = ticked.indexOf(ref);
        if (at >= 0) ticked.splice(at, 1);
        if (c.checked) ticked.push(ref);
        refresh();
      }));
      const wireRemove = () => box.querySelectorAll('[data-gp-remove]').forEach(b => {
        b.hidden = box.querySelectorAll('[data-gp-row]').length < 2;
        b.onclick = () => { b.closest('[data-gp-row]').remove(); wireRemove(); };
      });
      wireRemove();
      addBtn.addEventListener('click', () => {
        const used = Array.from(box.querySelectorAll('[data-gp-from]')).map(x => x.value);
        const next = accs.find(a => a.id !== into && !used.includes(a.id));
        const fill = ticked.length && !used.length; // GL-10: the first row carries what the ticked transfers leave missing
        rowsBox.insertAdjacentHTML('beforeend', fill ? row(first, missing) : row(next ? next.id : into, ''));
        addBtn.querySelector('span').textContent = t('goals.pay.add');
        if (window.StackdHydrateIcons) window.StackdHydrateIcons(box);
        wireRemove();
        const sel = box.querySelectorAll('[data-gp-from]');
        if (sel.length) sel[sel.length - 1].focus();
      });
    },
    _unpaySheet(id, lineId) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const g = S.getGoal(id);
      const M = v => G.money(v, g); // BUG-229: the goal's own currency
      const line = g && g.plan.find(l => l.id === lineId);
      if (!line) return;
      const amount = S.goalLinePaid(line);
      const saved = S.goalProgress(g).saved;
      const title = line.kind === 'start' ? t('goals.line.start') : line.kind === 'oneOff' ? (line.note || t('goals.line.oneOff')) : G.ymLabel(line.ym);
      const parts = line.parts || [];
      const body = line.kind === 'month'
        ? (parts.some(x => x.linked) ? t('goals.unpay.bodyLinked') : parts.some(x => x.txRef) ? t('goals.unpay.bodyTransfer') : t('goals.unpay.bodySetAside'))
        : t('goals.unpay.bodyOneOff');
      const list = line.kind === 'month' && parts.length > 1
        ? `<ul class="goal-change">${parts.map(x => `<li>${esc(t('goals.unpay.part', { amount: M(S._goalPartAmount(x)), account: x.fromAccountId === g.intoAccountId ? t('goals.pay.here', { account: G.accountName(g.intoAccountId) }) : G.accountName(x.fromAccountId) }))}</li>`).join('')}</ul>` : '';
      window.Components.Modal.show({
        title: esc(title),
        content: `<div id="goal-unpay-sheet"><p class="goals-sheet-p">${esc(body)}</p>${parts.filter(x => S._goalCanJoin(x)).map(x => `<p class="goals-sheet-p">${esc(t('goals.unpay.join', { amount: M(x.whole) }))}</p>`).join('')}${list}<p class="goals-sheet-p"><b>${esc(t('goals.unpay.change', { name: g.name, from: M(saved), to: M(saved - amount) }))}</b></p></div>`,
        showDelete: true,
        deleteText: esc(line.kind === 'month' ? t('goals.unpay.cta') : t('goals.unpay.removeCta')),
        saveText: esc(t('goals.keep')),
        onSave: (close) => close(),
        onDelete: (close) => {
          // BUG-227: an extra put back keeps its day and the account it came from
          const row = line.txRef ? (S.getState().transactions || []).find(x => x.transferRef === line.txRef && x.type === 'expense') : null;
          const snap = { kind: line.kind, amount: line.kind === 'oneOff' ? amount : line.amount, note: line.note, date: row ? row.date : line.ym + '-01', fromAccountId: row ? row.accountId : (line.fromAccountId || g.intoAccountId) };
          // GL-9: Undo pays the month again the same way (made transfers again, linked ones linked again)
          const again = {
            parts: parts.filter(x => !x.linked).map(x => ({ fromAccountId: x.fromAccountId || g.fromAccountId || g.intoAccountId, amount: S._goalPartAmount(x) })),
            link: parts.filter(x => x.linked).map(x => x.txRef)
          };
          close();
          if (S.dispatch('UNMARK_GOAL_PAID', { goalId: id, lineId }) === false) return;
          this._celebrate = null;
          if (snap.kind === 'month') {
            G.toast(t('goals.toast.unpaid', { amount: M(amount) }), '', () => S.dispatch('MARK_GOAL_PAID', Object.assign({ goalId: id, lineId }, again)));
          } else if (snap.kind === 'oneOff') {
            G.toast(t('goals.toast.removed', { amount: M(amount) }), '', () => S.dispatch('ADD_GOAL_ONE_OFF', { goalId: id, amount: snap.amount, note: snap.note, date: snap.date, fromAccountId: snap.fromAccountId }));
          } else {
            G.toast(t('goals.toast.removed', { amount: M(amount) }));
          }
        }
      });
    },
    _act(id, act) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const g = S.getGoal(id);
      if (!g) return;
      const snap = G.snapshot(id);
      const undo = () => G.restore(snap);
      if (act === 'edit') { window.Router.navigate(`#goal-new?edit=${encodeURIComponent(id)}`); return; }
      if (act === 'restart') { G.restart(id); return; }
      if (act === 'pause') {
        if (S.dispatch('PAUSE_GOAL', { goalId: id }) !== false) G.toast(t('goals.toast.paused'), '', undo);
        return;
      }
      if (act === 'resume') {
        const Pro = window.Pro;
        const others = S.getGoals().filter(x => x.status === 'active' && x.id !== id);
        if (Pro && Pro.FREE_GOAL_LIMIT && !Pro.isActive(S.getState()) && others.length >= Pro.FREE_GOAL_LIMIT) { this._resumeGate(g, others[0]); return; }
        if (S.dispatch('RESUME_GOAL', { goalId: id }) !== false) G.toast(t('goals.toast.resumed'), '', undo);
        return;
      }
      const confirm = (titleKey, bodyKey, ctaKey, action, toastKey, after) => window.Components.Modal.show({
        title: esc(t(titleKey, { name: g.name })),
        content: `<p class="goals-sheet-p" id="goal-confirm-sheet">${esc(t(bodyKey))}</p>`,
        showDelete: true,
        deleteText: esc(t(ctaKey)),
        saveText: esc(t('goals.keep')),
        onSave: (close) => close(),
        onDelete: (close) => {
          close();
          if (S.dispatch(action, { goalId: id }) === false) return;
          if (after) after();
          G.toast(t(toastKey), '', undo);
        }
      });
      // GL-9 (owner 2026-12-21): Cancel and Delete go back to the list, Undo there
      if (act === 'cancel') confirm('goals.cancel.title', 'goals.cancel.body', 'goals.cancel.cta', 'CANCEL_GOAL', 'goals.toast.cancelled', () => leaveTo('#goals'));
      if (act === 'delete') confirm('goals.delete.title', 'goals.delete.body', 'goals.manage.delete', 'DELETE_GOAL', 'goals.toast.deleted', () => leaveTo('#goals'));
    },
    destroy() { this._celebrate = null; this._open = null; this._milestone = null; }
  },

  // 1.5.0 (GL-6, docs/goals-plan.md Phase 6): the new-month sheet on Home.
  // Once per month, the first time Home opens in it, and only for goals set
  // up before this month. It waits for the splash, the App lock and any open
  // sheet (first run, What's new), follows Hidden balances (formatCurrency
  // masks on Home) and only reports: every change happens on the Goals page.
  _GoalMonthSheet: {
    _timer: null,
    due() {
      const S = window.Store;
      if (!S.getGoals || !window.Goals) return false;
      const cur = window.Views._Goals.curYm();
      if (S.getGoalPrefs().monthSheetYm === cur) return false;
      const first = cur + '-01';
      return S.getGoals().some(g => (g.status === 'active' || g.status === 'paused') && g.createdAt && S._localYMD(new Date(g.createdAt)) < first);
    },
    arm() {
      if (this._timer || !this.due()) return;
      let tries = 0;
      const tick = () => {
        this._timer = null;
        const S = window.Store;
        if (!this.due() || S.getState().activeView !== 'dashboard') return;
        const AL = window.AppLock;
        const blocked = document.getElementById('splash-screen') || (AL && AL.isOpen && AL.isOpen()) || document.querySelector('#modal-container .modal-backdrop');
        if (blocked) { if (++tries < 240) this._timer = setTimeout(tick, 500); return; }
        this.show();
      };
      this._timer = setTimeout(tick, 400);
    },
    disarm() { if (this._timer) { clearTimeout(this._timer); this._timer = null; } },
    _month(ym) {
      const [y, m] = String(ym).split('-').map(Number);
      try { return new Intl.DateTimeFormat(window.Store.getLocale(), { month: 'long' }).format(new Date(y, m - 1, 15)); } catch (e) { return ym; }
    },
    show() {
      const S = window.Store;
      const W = window.Goals;
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const cur = G.curYm();
      const prev = S._goalYmAdd(cur, -1);
      S.dispatch('SET_GOAL_PREFS', { monthSheetYm: cur });
      const state = S.getState();
      const typ = W.typical(state);
      const goals = S.getGoals().filter(g => g.status === 'active' || g.status === 'paused');
      let need = 0;
      const rows = goals.map(g => {
        const p = S.goalProgress(g);
        const st = G.status(g, p);
        const r = g.status === 'active' ? W.recheck(g, state, { typical: typ }) : null;
        if ((g.status === 'active' && p.diff < -0.004) || (r && r.worse)) need++;
        return `<li class="gm-row">${G.icon(g, 'sm')}
          <span class="goal-card-name"><b>${esc(g.name)}</b><small class="${st.cls}">${esc(st.text)}</small>${r && r.worse ? `<small>${esc(t('goals.month.was', { level: t('goals.level.' + r.was) }))}</small>` : ''}</span>
          ${r ? window.Views.GoalFlowView._levelBadge(r.now) : ''}</li>`;
      }).join('');
      const pm = this._month(prev);
      const body = typ.months.length && !typ.rough
        ? t('goals.month.body', { prev: pm, from: this._month(typ.months[0]), to: this._month(typ.months[typ.months.length - 1]) })
        : t('goals.month.bodyShort', { prev: pm });
      const lo = W.leftover(state);
      const ir = W.irregular(state);
      const loOn = lo.total > 0 && !G.dismissed(lo.ym, 'leftover');
      const irOn = ir.total > 0 && !G.dismissed(ir.ym, 'irregular');
      const also = loOn && irOn ? t('goals.month.also.both', { prev: pm, leftover: G.money(lo.total), irregular: G.money(ir.total) })
        : loOn ? t('goals.month.also.leftover', { prev: pm, leftover: G.money(lo.total) })
        : irOn ? t('goals.month.also.irregular', { prev: pm, irregular: G.money(ir.total) }) : '';
      window.Components.Modal.show({
        title: esc(t('goals.month.title', { month: this._month(cur) })),
        content: `<div id="goal-month-sheet">
          <p class="goals-sheet-p">${esc(body)}</p>
          <p class="goals-sheet-p gm-need"><b>${esc(need ? t(need === 1 ? 'goals.month.need.one' : 'goals.month.need.other', { count: need }) : t('goals.month.allGood'))}</b></p>
          <ul class="gm-list">${rows}</ul>
          ${also ? `<p class="goals-sheet-p">${esc(also)}</p>` : ''}
        </div>`,
        saveText: esc(t('goals.month.review')),
        saveClass: 'btn-primary',
        showCancel: true,
        cancelText: esc(t('goals.month.later')),
        onSave: (close) => { close(); window.Router.navigate('#goals'); }
      });
    }
  },

  // 1.5.0 (GL-5b, docs/goals-plan.md Phase 5): the new-goal flow (#goal-new) and
  // Edit (#goal-new?edit=id). One scrolling page that reads like a conversation
  // with no message box: one typed line read on the device (Goals.read), one
  // question at a time for what it couldn't read, the typical month, a Suggested
  // plan with its comfort level and fixes, then a review card and Approve.
  // The draft lives on the view (session only); nothing is stored before Approve.
  GoalFlowView: {
    d: null,
    _scrollTo: null,
    _fresh(hash) {
      return { key: hash, editId: null, step: 'start', text: '', kind: 'date', purpose: null, name: '', icon: 'goal', color: null,
        target: null, lastYm: null, options: null, months: null, intoAccountId: null, fromAccountId: null,
        startWith: 0, askIncome: false, editing: false, restart: false };
    },
    _init() {
      const hash = window.location.hash;
      if (this.d && this.d.key === hash) return this.d;
      const S = window.Store;
      const params = (window.Router && window.Router.getParams()) || {};
      const d = this._fresh(hash);
      const g = params.edit ? S.getGoal(params.edit) : null;
      if (g) {
        Object.assign(d, {
          editId: g.id, step: 'review', kind: g.kind, name: g.name, icon: g.icon, color: g.color, target: g.target,
          months: g.months || null,
          // BUG-226: an emergency goal keeps its target until its months change
          keep: g.kind === 'emergency' && g.months > 0,
          lastYm: S.goalPlannedEnd(g),
          ccy: S.goalCurrency(g),
          intoAccountId: g.intoAccountId, fromAccountId: g.fromAccountId
        });
        this.d = d;
        // BUG-223: a paused goal, or one whose account is gone, has no months left
        if (!d.intoAccountId) { const a = this._accounts()[0]; d.intoAccountId = a ? a.id : null; }
        const first = this._firstYm();
        if (d.kind === 'date' && (!d.lastYm || d.lastYm < first)) d.lastYm = first;
        // 1.5.0 (GL-9, owner 2026-12-21): Restart re-plans the rest from next
        // month to the old end, or to the earliest comfortable month when that
        // no longer fits
        if (params.restart && g.status === 'cancelled') {
          d.restart = true;
          if (d.kind === 'date' && d.lastYm < this._firstYm()) d.lastYm = this._firstYm();
          if (d.kind === 'date') {
            const p = this._compute().plan;
            if (p.level !== 'ok' && p.earliest) d.lastYm = p.earliest;
            else d.lastYm = p.lastYm;
          }
        }
      }
      this.d = d;
      return d;
    },
    // main-currency accounts (Q6), Savings-type first (Q3), in the user's order
    // `ccy` (or the edited goal's): a goal of another currency lists that currency's
    _accounts(ccy) {
      const S = window.Store;
      const base = S.getState().currency;
      const cur = ccy || (this.d && this.d.ccy) || base;
      const prim = new Set(S.primaryAccountIds());
      const list = S.orderedAccounts().filter(a => (cur === base ? prim.has(a.id) : a.currency === cur));
      const isSav = a => /saving/i.test(String(a.type || ''));
      return list.filter(isSav).concat(list.filter(a => !isSav(a)));
    },
    _defaultFrom(into, ccy) {
      const S = window.Store;
      const accs = this._accounts(ccy);
      const def = S.getState().defaultAccountId;
      if (def && def !== into && accs.some(a => a.id === def)) return def;
      const other = accs.find(a => a.id !== into && !/saving/i.test(String(a.type || '')));
      return (other || accs.find(a => a.id !== into) || { id: into }).id;
    },
    // A new goal starts next month. An edit re-plans from the latest of: this
    // month, the month after the last paid one, the plan's own first month —
    // so a month paid early is never planned twice and missed months spread forward.
    _firstYm() {
      const S = window.Store;
      const cur = window.Views._Goals.curYm();
      const g = this.d.editId ? S.getGoal(this.d.editId) : null;
      if (!g || this.d.restart) return S._goalYmAdd(cur, 1);
      const months = g.plan.filter(l => l.kind === 'month');
      const paid = months.filter(l => l.paid).map(l => l.ym).sort();
      const cands = [g.status === 'paused' ? S._goalYmAdd(cur, 1) : cur]; // BUG-223: Resume starts next month
      if (paid.length) cands.push(S._goalYmAdd(paid[paid.length - 1], 1));
      if (months.length) cands.push(months.map(l => l.ym).sort()[0]);
      return cands.sort()[cands.length - 1];
    },
    // what is still missing, in the order it is asked
    _missing() {
      const d = this.d;
      if (d.kind === 'emergency') {
        if (!(d.target > 0) && !d.months) return 'months';
      } else {
        if (!(d.target > 0)) return 'amount';
        if (!d.name) return 'name'; // 1.5.0 (GL-8): never the typed line as a name
        if (!d.lastYm) return 'when';
      }
      if (!d.intoAccountId) return 'into';
      if (this._foreign()) return null;
      const typ = window.Goals.typical(window.Store.getState());
      if (typ.income == null || d.askIncome) return 'income';
      return null;
    },
    // BUG-229: editing a goal of another currency — no typical month to hold it against
    _foreign() { const d = this.d; return !!(d && d.ccy && d.ccy !== window.Store.getState().currency); },
    // the plan as it stands
    _compute() {
      const d = this.d;
      const S = window.Store;
      const W = window.Goals;
      const state = S.getState();
      const typ = W.typical(state);
      const room = this._foreign() ? null : W.room(state, typ, d.editId);
      const g = d.editId ? S.getGoal(d.editId) : null;
      const base = g ? S.goalProgress(g).saved : (Number(d.startWith) || 0);
      const firstYm = this._firstYm();
      const emergency = d.kind === 'emergency';
      const draft = emergency
        ? Object.assign({ kind: 'emergency', base, firstYm }, d.months && !d.keep ? { months: d.months } : { target: d.target })
        : { kind: 'date', target: d.target, base, firstYm, lastYm: d.lastYm };
      // no money in known: the edited goal keeps its own pace
      if (emergency && g && room == null) {
        const l = g.plan.find(x => x.kind === 'month' && !x.paid);
        const m = l ? l.amount : (g.pausedLines || [])[0];
        if (m > 0) draft.monthly = m;
      }
      const ctx = { room, fixed: typ.fixed };
      return { typ, room, base, firstYm, plan: W.plan(draft, ctx), others: W.others(state, d.editId) };
    },
    _dirty() { if (window.Router && window.Router.markPrefilled) window.Router.markPrefilled(); },
    _go(target) { this._scrollTo = target; window.Store.emit(); },
    _monthly(plan) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const M = v => window.Store.formatCurrency(v, this.d.ccy);
      return this.d.kind === 'emergency'
        ? t('goals.flow.monthlyEmergency', { amount: M(plan.monthly), month: G.ymLabel(plan.lastYm) })
        : t(plan.n === 1 ? 'goals.flow.monthly.one' : 'goals.flow.monthly.other', { amount: M(plan.monthly), count: plan.n });
    },

    render() {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const d = this._init();
      const accs = this._accounts();
      const back = d.editId ? `#goal?id=${encodeURIComponent(d.editId)}` : '#goals';
      const head = `<div class="bdg-editor-head"><h1 class="header-title bdg-editor-title"><span>${esc(t(d.restart ? 'goals.flow.restartTitle' : d.editId ? 'goals.flow.editTitle' : 'goals.new'))}</span></h1><a href="${back}" data-router-leave class="page-close" aria-label="${esc(t('goals.page.back'))}"><i data-lucide="x" aria-hidden="true"></i></a></div>`;
      if (!accs.length) {
        return `<div class="container" id="goal-flow" style="padding-bottom: 100px;">${head}
          <div class="card goals-quiet" id="gf-no-accounts"><p class="goals-sheet-p">${t('goals.review.noAccounts')}</p><a href="#edit-account" class="btn btn-primary">${t('goals.review.addAccount')}</a></div></div>`;
      }
      // 1.5.0 (GL-5c, Q15): one active goal on the free plan
      if (!d.editId && window.Pro && window.Pro.canAddGoal && !window.Pro.canAddGoal(S.getState())) return window.Views._proLockedPage('goals', '#goals');
      if (d.editId && !S.getGoal(d.editId)) {
        return `<div class="container" id="goal-flow">${head}<div class="card goals-quiet" id="goal-missing">${t('goals.page.notFound')}</div></div>`;
      }
      let html = '';
      if (d.step === 'start') html = this._startHtml();
      else if (!d.editId) html = this._threadHtml();
      if (d.step === 'review') html += this._reviewHtml();
      return `<div class="container" id="goal-flow" style="padding-bottom: 120px;">${head}${html}</div>`;
    },

    _startHtml() {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const amount = window.Store.formatCurrency(3000, undefined, { plain: true, whole: true });
      const ex = ['ex1', 'ex2', 'ex3'].map(k => t('goals.flow.' + k, { amount }));
      return `
        <section class="card gf-start" aria-labelledby="gf-ask">
          <h2 class="gf-ask" id="gf-ask">${t('goals.flow.ask')}</h2>
          <p class="goals-sheet-p">${t('goals.flow.hint')}</p>
          <div class="form-group">
            <label class="form-label" for="gf-text">${t('goals.flow.inputLabel')}</label>
            <input type="text" id="gf-text" class="form-control" value="${esc(this.d.text)}" autocomplete="off" enterkeyhint="go" data-focus-key="gf-text">
          </div>
          <button type="button" class="btn btn-primary" id="gf-continue">${t('goals.flow.continue')}</button>
          <div class="gf-label gf-label--sp">${t('goals.flow.examples')}</div>
          <div class="goal-chips">${ex.map((e, i) => `<button type="button" class="goal-chip" data-gf-ex="${i}">${esc(e)}</button>`).join('')}</div>
        </section>
        <div class="section-title goals-section">${t('goals.flow.safety')}</div>
        <button type="button" class="card gf-choice" id="gf-emergency">
          ${window.Views._Goals.icon({ icon: 'umbrella' })}
          <span class="goal-card-name"><b>${t('goals.purpose.emergency')}</b><small>${t('goals.flow.emergencySub')}</small></span>
          <i data-lucide="chevron-right" aria-hidden="true"></i>
        </button>`;
    },

    _threadHtml() {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const d = this.d;
      const said = d.text || t('goals.purpose.emergency');
      const known = [];
      if (d.target > 0) known.push(G.money(d.target));
      if (d.kind === 'emergency' && d.months) {
        const fixed = window.Goals.typical(window.Store.getState()).fixed;
        known.push(t(d.months === 1 ? 'goals.flow.monthsChip.one' : 'goals.flow.monthsChip.other', { count: d.months, amount: G.money(d.months * fixed) }));
      }
      if (d.lastYm) known.push(t('goals.page.by', { month: G.ymLabel(d.lastYm) }));
      if (d.intoAccountId) known.push(G.accountName(d.intoAccountId));
      const pills = (d.name ? `<span class="gf-pill gf-pill--name">${G.icon(d, 'sm')}${esc(d.name)}</span>` : '') + known.map(k => `<span class="gf-pill">${esc(k)}</span>`).join('');
      const html = `
        <div class="gf-said"><span class="gf-bubble">${esc(said)}</span></div>
        <section class="card gf-read" aria-labelledby="gf-read-title" id="gf-read">
          <div class="gf-label" id="gf-read-title">${t('goals.flow.read')}</div>
          ${d.editing ? this._editHtml() : `<div class="gf-known">${pills}</div>
          <div class="gf-read-actions">
            <button type="button" class="btn btn-secondary gf-edit-btn" id="gf-edit"><i data-lucide="pencil" aria-hidden="true"></i>${t('goals.flow.edit')}</button>
            <button type="button" class="gf-link" id="gf-restart">${t('goals.flow.startOver')}</button>
          </div>`}
        </section>`;
      const q = this._missing();
      if (q) return html + this._questionHtml(q);
      return html + this._planHtml(d.step === 'review');
    },

    // 1.5.0 (GL-8, owner Q1/Q2): Edit turns what Stack'd read into fields,
    // inside the card: name, icon and colour, amount, month, account
    _monthBtn(id, ym, labelledBy) {
      const G = window.Views._Goals;
      return `<button type="button" class="form-control gf-month-btn" id="${id}" data-value="${esc(ym || '')}" data-focus-key="${id}"${labelledBy ? ` aria-labelledby="${labelledBy} ${id}"` : ''}>
        <span>${esc(ym ? G.ymLabel(ym) : G.t('goals.flow.chooseMonth'))}</span><i data-lucide="calendar" aria-hidden="true"></i></button>`;
    },
    _editHtml() {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const d = this.d;
      const field = (id, label, input) => `<div class="form-group"><label class="form-label" for="${id}">${esc(label)}</label>${input}</div>`;
      const accs = this._accounts();
      return `<div class="gf-edit" id="gf-edit-box">
        <div class="gf-name-row">
          <div class="form-group"><span class="form-label" id="gf-e-icon-label">${t('goals.review.emoji')}</span>
            <button type="button" class="gf-icon-btn" id="gf-e-icon" aria-labelledby="gf-e-icon-label" data-focus-key="gf-e-icon">${G.icon(d)}</button></div>
          ${field('gf-e-name', t('goals.review.name'), `<input type="text" id="gf-e-name" class="form-control" maxlength="40" value="${esc(d.name)}" autocomplete="off" data-focus-key="gf-e-name">`)}
        </div>
        <div class="form-group"><span class="form-label">${t('goals.review.color')}</span>${G.swatches(d.color, 'data-gf-e-color')}</div>
        ${d.kind === 'emergency' && d.months ? '' : field('gf-e-amount', t('goals.review.target'), `<input type="text" id="gf-e-amount" class="form-control" inputmode="decimal" data-moneypad autocomplete="off" value="${esc(window.Store.amountInputText(d.target || ''))}" data-focus-key="gf-e-amount">`)}
        ${d.kind === 'date' ? `<div class="form-group"><span class="form-label" id="gf-e-by-label">${t('goals.review.by')}</span>${this._monthBtn('gf-e-by', d.lastYm, 'gf-e-by-label')}</div>` : ''}
        ${d.intoAccountId ? field('gf-e-into', t('goals.review.into'), `<select id="gf-e-into" class="form-control" data-focus-key="gf-e-into">${accs.map(a => `<option value="${esc(a.id)}"${a.id === d.intoAccountId ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`) : ''}
        <button type="button" class="btn btn-primary" id="gf-edit-done">${t('goals.flow.editDone')}</button>
      </div>`;
    },

    _questionHtml(q) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const d = this.d;
      const cur = G.curYm();
      const money = (id, value) => `<div class="gf-money-row"><input type="text" id="${id}" class="form-control" inputmode="decimal" data-moneypad autocomplete="off" aria-labelledby="gf-q-title" value="${value ? esc(S.amountInputText(value)) : ''}" data-focus-key="${id}"><button type="button" class="btn btn-primary gf-ok" data-gf-ok="${id}">${t('goals.flow.ok')}</button></div>`;
      let body = '';
      if (q === 'amount') {
        body = `<h2 class="gf-ask" id="gf-q-title">${t('goals.flow.qAmount')}</h2>${money('gf-amount')}`;
      } else if (q === 'name') {
        body = `<h2 class="gf-ask" id="gf-q-title">${t('goals.flow.qName')}</h2>
          <div class="gf-money-row"><input type="text" id="gf-name" class="form-control" maxlength="40" autocomplete="off" aria-labelledby="gf-q-title" data-focus-key="gf-name"><button type="button" class="btn btn-primary gf-ok" id="gf-name-ok">${t('goals.flow.ok')}</button></div>`;
      } else if (q === 'when') {
        const opts = d.options && d.options.length ? d.options : null;
        const chips = opts
          ? opts.map(ym => `<button type="button" class="goal-chip" data-gf-month="${ym}">${esc(G.ymLabel(ym))}</button>`).join('')
          : [6, 12, 18, 24].map(n => `<button type="button" class="goal-chip" data-gf-month="${S._goalYmAdd(cur, n)}">${esc(t('goals.flow.inMonths.other', { count: n }))}</button>`).join('');
        body = `<h2 class="gf-ask" id="gf-q-title">${t(opts ? 'goals.flow.qWhenPick' : 'goals.flow.qWhen')}</h2>
          <div class="goal-chips">${chips}</div>
          <div class="form-group gf-month-pick"><span class="form-label" id="gf-month-label">${t('goals.flow.pickMonth')}</span>
          ${this._monthBtn('gf-month', null, 'gf-month-label')}</div>`;
      } else if (q === 'months') {
        const fixed = window.Goals.typical(S.getState()).fixed;
        body = fixed > 0
          ? `<h2 class="gf-ask" id="gf-q-title">${t('goals.flow.qMonths')}</h2><div class="goal-chips">${[3, 6].map(n => `<button type="button" class="goal-chip" data-gf-months="${n}">${esc(t('goals.flow.monthsChip.other', { count: n, amount: G.money(n * fixed) }))}</button>`).join('')}</div>`
          : `<h2 class="gf-ask" id="gf-q-title">${t('goals.flow.qAmount')}</h2><p class="goals-sheet-p">${t('goals.flow.noFixed')}</p>${money('gf-amount')}`;
      } else if (q === 'into') {
        body = `<h2 class="gf-ask" id="gf-q-title">${t('goals.flow.qInto')}</h2><p class="goals-sheet-p">${t('goals.flow.qIntoHint')}</p>
          <div class="goal-chips">${this._accounts().map(a => `<button type="button" class="goal-chip" data-gf-into="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div>`;
      } else if (q === 'income') {
        // 1.5.0 (GL-8, owner Q6/Q7): money in = the income categories switched
        // on, from every account; a typed figure only when nothing counts or
        // the user prefers it
        const typ = window.Goals.typical(S.getState());
        const prefs = S.getGoalPrefs();
        const srcs = typ.sources || [];
        const catName = id => { const k = id ? (S.getState().categories || []).find(x => x.id === id) : null; return k ? S.categoryLabel(k) : t('common.uncategorized'); };
        const kind = x => t(x.recurring ? 'goals.flow.src.repeats' : x.steady ? 'goals.flow.src.steady' : 'goals.flow.src.varies');
        const rows = srcs.map(x => `<label class="gf-src"><input type="checkbox" data-gf-src="${esc(x.categoryId || '')}"${x.counted && !prefs.incomeTyped ? ' checked' : ''}>
            <span class="gf-src-name"><b>${esc(catName(x.categoryId))}</b><small>${esc(t('goals.flow.src.row', { amount: G.money(x.average), kind: kind(x) }))}</small></span></label>`).join('');
        const seen = srcs.filter(x => x.counted).reduce((a, x) => a + x.average, 0);
        body = srcs.length
          ? `<h2 class="gf-ask" id="gf-q-title">${t('goals.flow.qIncomeSources')}</h2>
            <p class="goals-sheet-p">${t('goals.flow.incomeSourcesHint')}</p>
            <div class="gf-srcs">${rows}</div>
            ${seen > 0 && !prefs.incomeTyped ? `<button type="button" class="btn btn-primary" id="gf-income-use">${esc(t('goals.flow.useIncome', { amount: G.money(seen) }))}</button>` : ''}
            <div class="gf-label gf-label--sp" id="gf-income-typed-label">${t('goals.flow.incomeTyped')}</div>
            ${money('gf-income', prefs.incomeTyped ? prefs.income : '').replace('aria-labelledby="gf-q-title"', 'aria-labelledby="gf-income-typed-label"')}`
          : `<h2 class="gf-ask" id="gf-q-title">${t(typ.rough ? 'goals.flow.qIncomeRough' : 'goals.flow.qIncomeNone')}</h2>
            ${money('gf-income', prefs.income || '')}`;
      }
      return `<section class="card gf-q" id="gf-q" data-q="${q}" aria-labelledby="gf-q-title">${body}</section>`;
    },

    _levelBadge(level) {
      const t = window.Views._Goals.t.bind(window.Views._Goals);
      return `<span class="goal-level goal-level--${level}">${esc(t('goals.level.' + level))}</span>`;
    },

    _planHtml(compact) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const c = this._compute();
      const { typ, room, plan } = c;
      const span = typ.months.length
        ? t('goals.flow.typical.span', { from: G.ymLabel(typ.months[0]), to: G.ymLabel(typ.months[typ.months.length - 1]) }) : '';
      const row = (label, value, note, extra) => `<div class="goals-kv gf-kv"><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}${extra || ''}</span><b>${esc(value)}</b></div>`;
      const typical = `
        <section class="card gf-typical" id="gf-typical" aria-labelledby="gf-typical-title">
          <div class="gf-label" id="gf-typical-title">${t('goals.flow.typical.title')}</div>
          <p class="goals-note gf-span">${esc(span)}${typ.rough ? `${span ? ' · ' : ''}${esc(t('goals.flow.typical.rough'))}` : ''}</p>
          ${row(t('goals.flow.typical.in'), G.money(typ.income), t(typ.typed ? 'goals.flow.typical.inTyped' : 'goals.flow.typical.inCounted'), `<button type="button" class="gf-link" id="gf-income-change">${t('goals.flow.change')}</button>`)}
          ${row(t('goals.flow.typical.fixed'), '− ' + G.money(typ.fixed))}
          ${row(t('goals.flow.typical.flexible'), '− ' + G.money(typ.flexible))}
          ${c.others > 0 ? row(t('goals.flow.typical.others'), '− ' + G.money(c.others)) : ''}
          <div class="goals-kv gf-kv gf-room"><span>${t('goals.flow.typical.room')}</span><b id="gf-room">${esc(G.money(room))}</b></div>
        </section>`;
      const cat = id => { const k = (S.getState().categories || []).find(x => x.id === id); return k ? S.categoryLabel(k) : ''; };
      const ones = typ.oneOffs.map(o => `<li>${esc(t('goals.flow.why.oneOffRow', { name: o.note || cat(o.categoryId), date: G.ymLabel(o.date.slice(0, 7)), amount: G.money(o.amount) }))}</li>`).join('');
      const why = `
        <details class="gf-why" id="gf-why"><summary>${t('goals.flow.why')}</summary>
          <p class="goals-sheet-p">${t('goals.flow.why.how')}</p>
          ${!typ.typed && (typ.sources || []).some(x => x.counted) ? `<p class="goals-sheet-p">${t('goals.flow.why.sources')}</p><ul class="gf-list" id="gf-why-sources">${typ.sources.filter(x => x.counted).map(x => { const k = x.categoryId ? (S.getState().categories || []).find(c => c.id === x.categoryId) : null; return `<li>${esc((k ? S.categoryLabel(k) : t('common.uncategorized')) + ' · ' + G.money(x.average))}</li>`; }).join('')}</ul>` : ''}
          ${ones ? `<p class="goals-sheet-p">${t('goals.flow.why.oneOffs')}</p><ul class="gf-list">${ones}</ul>` : ''}
          ${typ.irregular > 0 ? `<p class="goals-sheet-p">${esc(t('goals.flow.why.irregular', { amount: G.money(typ.irregular) }))}</p>` : ''}
          ${!ones && !(typ.irregular > 0) ? `<p class="goals-sheet-p">${t('goals.flow.why.none')}</p>` : ''}
        </details>`;
      const fixes = [];
      if (plan.level !== 'ok' && plan.earliest) fixes.push(`<button type="button" class="goal-chip" id="gf-fix-move" data-gf-fix="move">${esc(t('goals.flow.move', { month: G.ymLabel(plan.earliest) }))}</button>`);
      if (plan.level !== 'ok' && plan.lower) fixes.push(`<button type="button" class="goal-chip" id="gf-fix-lower" data-gf-fix="lower">${esc(t('goals.flow.lower', { amount: G.money(plan.lower) }))}</button>`);
      const suggested = `
        <section class="gf-suggested" id="gf-suggested" aria-labelledby="gf-sugg-title">
          <div class="gf-sugg-head" id="gf-sugg-title"><i data-lucide="sparkles" aria-hidden="true"></i>${t('goals.flow.suggested')}</div>
          ${room != null && room <= 0 ? `<p class="goals-sheet-p" id="gf-no-room">${t('goals.flow.noRoom')}</p>` : ''}
          <div class="gf-sugg-main"><b id="gf-monthly">${esc(this._monthly(plan))}</b>${this._levelBadge(plan.level)}</div>
          ${room != null && room > 0 ? `<p class="goals-note gf-left">${esc(t('goals.flow.left', { left: G.money(Math.max(0, plan.left)), room: G.money(room) }))}</p>` : ''}
          ${fixes.length ? `<div class="goal-chips">${fixes.join('')}</div>` : ''}
          ${why}
          ${compact ? '' : `<button type="button" class="btn btn-primary" id="gf-setup">${t('goals.flow.setUp')}</button>`}
        </section>`;
      return typical + suggested;
    },

    _reviewHtml() {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const d = this.d;
      const accs = this._accounts();
      const c = this._compute();
      const { plan } = c;
      const g = d.editId ? S.getGoal(d.editId) : null;
      const paused = g && g.status !== 'active' && !d.restart;
      const opt = (sel) => accs.map(a => `<option value="${esc(a.id)}"${a.id === sel ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
      const fixed = window.Goals.typical(S.getState()).fixed;
      const field = (id, label, input) => `<div class="form-group"><label class="form-label" for="${id}">${esc(label)}</label>${input}</div>`;
      // BUG-226: "3 months · €3,000" as it was set, then today's figures
      const foreign = this._foreign();
      const kept = d.editId && g && g.kind === 'emergency' && g.months > 0 && (foreign || Math.abs(g.months * fixed - g.target) > 0.5)
        ? `<option value="keep"${d.keep ? ' selected' : ''}>${esc(t(g.months === 1 ? 'goals.flow.monthsChip.one' : 'goals.flow.monthsChip.other', { count: g.months, amount: G.money(g.target, g) }))}</option>` : '';
      const targetField = d.kind === 'emergency' && d.months
        ? field('gf-r-months', t('goals.review.months'), `<select id="gf-r-months" class="form-control" data-focus-key="gf-r-months">${kept}${(foreign ? [] : [1, 2, 3, 4, 5, 6, 9, 12]).map(n => `<option value="${n}"${n === d.months && !(kept && d.keep) ? ' selected' : ''}>${esc(t(n === 1 ? 'goals.flow.monthsChip.one' : 'goals.flow.monthsChip.other', { count: n, amount: G.money(n * fixed) }))}</option>`).join('')}</select>`)
        : field('gf-r-target', t('goals.review.target'), `<input type="text" id="gf-r-target" class="form-control" inputmode="decimal" data-moneypad autocomplete="off" value="${esc(S.amountInputText(d.target || ''))}" data-focus-key="gf-r-target">`);
      const note = t(plan.n === 1 ? 'goals.review.note.one' : 'goals.review.note.other', { count: plan.n });
      return `
        ${!d.editId || foreign ? '' : d.askIncome || c.typ.income == null ? this._questionHtml('income') : this._planHtml(true)}
        <section class="card gf-review" id="gf-review" aria-labelledby="gf-review-title">
          <h2 class="gf-ask" id="gf-review-title">${t('goals.review.title')}</h2>
          <div class="gf-name-row">
            <div class="form-group"><span class="form-label" id="gf-r-icon-label">${t('goals.review.emoji')}</span>
              <button type="button" class="gf-icon-btn" id="gf-r-icon" aria-labelledby="gf-r-icon-label" data-focus-key="gf-r-icon">${G.icon(d)}</button></div>
            ${field('gf-r-name', t('goals.review.name'), `<input type="text" id="gf-r-name" class="form-control" maxlength="40" value="${esc(d.name)}" autocomplete="off" data-focus-key="gf-r-name">`)}
          </div>
          <div class="form-group"><span class="form-label">${t('goals.review.color')}</span>${G.swatches(d.color, 'data-gf-r-color')}</div>
          ${targetField}
          ${d.kind === 'date' ? `<div class="form-group"><span class="form-label" id="gf-r-by-label">${t('goals.review.by')}</span>${this._monthBtn('gf-r-by', d.lastYm, 'gf-r-by-label')}</div>` : ''}
          ${field('gf-r-into', t('goals.review.savedIn'), `<select id="gf-r-into" class="form-control" data-focus-key="gf-r-into">${opt(d.intoAccountId)}</select>`)}
          ${d.editId ? '' : field('gf-r-start', t('goals.review.start'), `<input type="text" id="gf-r-start" class="form-control" inputmode="decimal" data-moneypad autocomplete="off" value="${d.startWith ? esc(S.amountInputText(d.startWith)) : ''}" data-focus-key="gf-r-start">`)}
          ${paused ? '' : `<div class="goals-kv gf-kv gf-each"><span>${esc(this._monthly(plan))}</span>${c.room == null ? '' : this._levelBadge(plan.level)}</div>
          <p class="goals-note" id="gf-note">${esc(note)}</p>`}
          <button type="button" class="btn btn-primary" id="gf-approve" data-focus-key="gf-approve">${t(d.restart ? 'goals.review.restart' : d.editId ? 'goals.review.save' : 'goals.review.approve')}</button>
        </section>`;
    },

    _readLine(text) {
      const d = Object.assign(this._fresh(this.d.key), { text, step: 'flow' });
      const r = window.Goals.read(text, { lang: window.I18n.lang });
      if (r.kind === 'emergency') d.kind = 'emergency';
      d.purpose = r.purpose;
      d.name = r.name || ''; // 1.5.0 (GL-8): nothing read → "What is it for?"
      d.icon = r.icon || 'goal';
      d.color = window.Store.nextGoalColor();
      if (r.amount > 0) d.target = r.amount;
      if (r.time && r.time.kind === 'month') d.lastYm = r.time.lastYm;
      if (r.time && r.time.kind === 'season') d.options = r.time.options;
      this.d = d;
    },

    attachEvents(root) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const d = this.d;
      if (window.Views._attachProLocked(root, '#goals')) return;
      if (!d) return;
      if (window.StackdHydrateIcons) window.StackdHydrateIcons(root);
      const $ = sel => root.querySelector(sel);
      const on = (sel, ev, fn) => root.querySelectorAll(sel).forEach(el => el.addEventListener(ev, fn));
      // start
      const go = () => {
        const input = $('#gf-text');
        const text = ((input && input.value) || '').trim();
        if (!text) { showFieldError(input, t('goals.flow.inputLabel')); return; }
        this._readLine(text);
        this._dirty();
        this._go('#gf-read');
      };
      on('#gf-continue', 'click', go);
      on('#gf-text', 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      on('#gf-text', 'input', (e) => { d.text = e.target.value; });
      on('[data-gf-ex]', 'click', (e) => { $('#gf-text').value = e.currentTarget.textContent; go(); });
      on('#gf-emergency', 'click', () => {
        this.d = Object.assign(this._fresh(d.key), { step: 'flow', kind: 'emergency', purpose: 'emergency', name: t('goals.purpose.emergency'), icon: 'umbrella', color: S.nextGoalColor() });
        this._dirty();
        this._go('#gf-q');
      });
      on('#gf-restart', 'click', () => { this.d = this._fresh(d.key); this._go('#gf-text'); });
      // questions
      const readMoney = (id) => {
        const el = $('#' + id);
        const v = S.parseMoneyInput(el ? el.value : '');
        if (!(v > 0)) { showFieldError(el, t('goals.review.amountInvalid')); return null; }
        return Math.round(v * 100) / 100;
      };
      on('[data-gf-ok]', 'click', (e) => {
        const id = e.currentTarget.dataset.gfOk;
        const v = readMoney(id);
        if (v == null) return;
        if (id === 'gf-amount') d.target = v;
        if (id === 'gf-income') { S.dispatch('SET_GOAL_PREFS', { income: v, incomeTyped: true, incomeAt: S._todayYMD() }); d.askIncome = false; }
        this._go(this._missing() ? '#gf-q' : '#gf-typical');
      });
      on('.gf-money-row input', 'keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const b = e.target.parentNode.querySelector('[data-gf-ok]');
        if (b) b.click();
      });
      const next = () => this._go(this._missing() ? '#gf-q' : '#gf-typical');
      on('[data-gf-month]', 'click', (e) => { d.lastYm = e.currentTarget.dataset.gfMonth; next(); });
      // 1.5.0 (GL-8): the app's own month picker (iOS's wheel answered by itself)
      const pickMonth = (sel, done) => on(sel, 'click', (e) => {
        const btn = e.currentTarget;
        window.Components.MonthPicker.show({
          initialValue: btn.dataset.value || this._firstYm(), min: this._firstYm(),
          onSelect: (ym) => { if (/^\d{4}-\d{2}$/.test(ym) && ym >= this._firstYm()) done(ym, btn); }
        });
      });
      pickMonth('#gf-month', (ym) => { d.lastYm = ym; next(); });
      const setBtn = (btn, ym) => { btn.dataset.value = ym; btn.querySelector('span').textContent = G.ymLabel(ym); };
      pickMonth('#gf-e-by', (ym, btn) => setBtn(btn, ym));
      pickMonth('#gf-r-by', (ym, btn) => { setBtn(btn, ym); d.lastYm = ym; this._dirty(); if (!this._holding) window.Store.emit(); });
      const nameOk = () => {
        const el = $('#gf-name');
        const v = el ? String(el.value).trim().slice(0, 40) : '';
        if (!v) { showFieldError(el, t('goals.review.nameEmpty')); return; }
        d.name = v;
        this._dirty();
        next();
      };
      on('#gf-name-ok', 'click', nameOk);
      on('#gf-name', 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameOk(); } });
      // Edit inside the card
      on('#gf-edit', 'click', () => { d.editing = true; this._go('#gf-edit-box'); });
      const iconPick = (sel) => on(sel, 'click', () => window.Components.IconPicker.show({
        context: 'goal', initialIcon: d.icon,
        onSelect: (icon) => { if (S.GOAL_ICONS.includes(icon)) { d.icon = icon; this._dirty(); root.querySelectorAll('#gf-e-icon, #gf-r-icon').forEach(b => { b.innerHTML = G.icon(d); if (window.StackdHydrateIcons) window.StackdHydrateIcons(b); }); } }
      }));
      iconPick('#gf-e-icon');
      iconPick('#gf-r-icon');
      const colorPick = (attr) => on(`[${attr}]`, 'click', (e) => {
        const c = S._goalColor(e.currentTarget.getAttribute(attr));
        if (!c) return;
        d.color = c;
        this._dirty();
        root.querySelectorAll(`[${attr}]`).forEach(b => { const onIt = b === e.currentTarget; b.classList.toggle('is-on', onIt); b.setAttribute('aria-checked', String(onIt)); });
        root.querySelectorAll('#gf-e-icon .goal-icon, #gf-r-icon .goal-icon').forEach(x => { x.style.color = c; });
      });
      colorPick('data-gf-e-color');
      colorPick('data-gf-r-color');
      on('#gf-edit-done', 'click', () => {
        clearFieldErrors(root);
        const nameEl = $('#gf-e-name');
        const name = nameEl ? String(nameEl.value).trim().slice(0, 40) : d.name;
        if (!name) { showFieldError(nameEl, t('goals.review.nameEmpty')); return; }
        const amtEl = $('#gf-e-amount');
        if (amtEl) {
          const n = S.parseMoneyInput(amtEl.value);
          if (!(n > 0)) { showFieldError(amtEl, t('goals.review.amountInvalid')); return; }
          d.target = Math.round(n * 100) / 100;
          if (d.kind === 'emergency') d.months = null;
        }
        d.name = name;
        const by = $('#gf-e-by');
        if (by && /^\d{4}-\d{2}$/.test(by.dataset.value || '')) d.lastYm = by.dataset.value;
        const into = $('#gf-e-into');
        if (into && into.value && into.value !== d.intoAccountId) { d.intoAccountId = into.value; d.fromAccountId = this._defaultFrom(d.intoAccountId); }
        d.editing = false;
        this._dirty();
        this._go(this._missing() ? '#gf-q' : '#gf-read');
      });
      // money in: switch an income category on or off
      on('[data-gf-src]', 'change', (e) => {
        S.dispatch('SET_GOAL_PREFS', { incomeCat: { id: e.currentTarget.dataset.gfSrc, on: e.currentTarget.checked } });
        this._go('#gf-q');
      });
      on('#gf-income-use', 'click', () => { d.askIncome = false; next(); });
      on('[data-gf-months]', 'click', (e) => { d.months = Number(e.currentTarget.dataset.gfMonths); next(); });
      on('[data-gf-into]', 'click', (e) => { d.intoAccountId = e.currentTarget.dataset.gfInto; d.fromAccountId = this._defaultFrom(d.intoAccountId); next(); });
      on('#gf-income-change', 'click', () => { d.askIncome = true; if (d.step === 'review' && !d.editId) d.step = 'flow'; this._go('#gf-q'); });
      // plan
      on('[data-gf-fix]', 'click', (e) => {
        const p = this._compute().plan;
        if (e.currentTarget.dataset.gfFix === 'move' && p.earliest) d.lastYm = p.earliest;
        if (e.currentTarget.dataset.gfFix === 'lower' && p.lower) { d.target = p.lower; if (d.kind === 'emergency') { d.months = null; d.keep = false; } }
        this._dirty();
        this._go('#gf-suggested');
      });
      on('#gf-setup', 'click', () => { d.step = 'review'; if (!d.fromAccountId) d.fromAccountId = this._defaultFrom(d.intoAccountId); this._go('#gf-review'); });
      // review: a change re-plans (the render keeps the focused field through data-focus-key)
      // A press on Approve blurs the field first: its re-render would swallow
      // the tap, so it waits, and Approve reads every field itself.
      this._holding = false;
      on('#gf-approve', 'pointerdown', () => { this._holding = true; });
      const change = (sel, fn) => on(sel, 'change', (e) => { fn(e.target.value); this._dirty(); if (!this._holding) window.Store.emit(); });
      on('#gf-r-name', 'change', (e) => { d.name = e.target.value.trim().slice(0, 40); this._dirty(); });
      change('#gf-r-months', v => { d.keep = v === 'keep'; d.months = d.keep ? S.getGoal(d.editId).months : (Number(v) || d.months); });
      change('#gf-r-target', v => { const n = S.parseMoneyInput(v); if (n > 0) d.target = Math.round(n * 100) / 100; });
      change('#gf-r-into', v => { if (v !== d.intoAccountId && v === d.fromAccountId) d.fromAccountId = null; d.intoAccountId = v; });
      change('#gf-r-start', v => { const n = S.parseMoneyInput(v); d.startWith = n > 0 ? Math.round(n * 100) / 100 : 0; });
      on('#gf-approve', 'click', () => this._approve(root));
      // land on the newest part of the thread
      if (this._scrollTo) {
        const el = $(this._scrollTo);
        this._scrollTo = null;
        if (el) {
          const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          if (el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
          // 1.5.0 (GL-9, owner 2026-12-21): the page first, the keyboard only
          // on a tap — focus lands on the step's title, never in a field
          const focus = el.matches('h2') ? el : el.querySelector('h2') || el;
          if (focus && focus.focus) { if (!focus.hasAttribute('tabindex')) focus.setAttribute('tabindex', '-1'); focus.focus({ preventScroll: true }); }
        }
      }
    },

    _approve(root) {
      const G = window.Views._Goals;
      const t = G.t.bind(G);
      const S = window.Store;
      const d = this.d;
      this._holding = false;
      clearFieldErrors(root);
      const val = sel => { const el = root.querySelector(sel); return el ? el.value : null; };
      const months = Number(val('#gf-r-months'));
      if (months > 0 && !(d.keep && months === d.months)) { d.months = months; d.keep = false; }
      const byEl = root.querySelector('#gf-r-by');
      if (byEl && /^\d{4}-\d{2}$/.test(byEl.dataset.value || '')) d.lastYm = byEl.dataset.value;
      const into = val('#gf-r-into');
      if (into) { if (into !== d.intoAccountId && into === d.fromAccountId) d.fromAccountId = null; d.intoAccountId = into; }
      const start = val('#gf-r-start');
      if (start != null) { const n = S.parseMoneyInput(start); d.startWith = n > 0 ? Math.round(n * 100) / 100 : 0; }
      const nameEl = root.querySelector('#gf-r-name');
      if (nameEl) d.name = String(nameEl.value).trim().slice(0, 40);
      if (!d.name) { showFieldError(nameEl, t('goals.review.nameEmpty')); return; }
      const tf = root.querySelector('#gf-r-target');
      if (tf) {
        const n = S.parseMoneyInput(tf.value);
        if (!(n > 0)) { showFieldError(tf, t('goals.review.amountInvalid')); return; }
        d.target = Math.round(n * 100) / 100;
      }
      const now = this._compute();
      const p = now.plan;
      if (!d.editId && d.startWith > 0 && d.startWith >= p.target) { showFieldError(root.querySelector('#gf-r-start'), t('goals.review.startTooBig')); return; }
      const fields = {
        kind: d.kind, name: d.name, icon: d.icon, color: d.color || S.nextGoalColor(null, d.editId), target: p.target,
        months: d.kind === 'emergency' ? (d.months || null) : null,
        fromAccountId: d.fromAccountId || this._defaultFrom(d.intoAccountId), intoAccountId: d.intoAccountId,
        level: now.room == null && d.editId ? S.getGoal(d.editId).level : p.level // BUG-226: unknown money in is not "At risk"
      };
      if (d.editId) {
        const g = S.getGoal(d.editId);
        const snap = G.snapshot(d.editId);
        const payload = Object.assign({ goalId: d.editId }, fields);
        if (g && (g.status === 'active' || g.status === 'paused' || d.restart)) payload.plan = p.lines;
        if (d.restart) payload.restart = true;
        if (S.dispatch('UPDATE_GOAL', payload) === false) return;
        const id = d.editId;
        const restarted = d.restart;
        this.d = null;
        leaveTo(`#goal?id=${encodeURIComponent(id)}`);
        G.toast(t(restarted ? 'goals.toast.restarted' : 'goals.toast.saved'), '', () => G.restore(snap));
        return;
      }
      if (S.dispatch('ADD_GOAL', Object.assign({}, fields, { startWith: d.startWith || 0, plan: p.lines })) === false) return;
      const id = S.lastGoalId;
      this.d = null;
      leaveTo(`#goal?id=${encodeURIComponent(id)}`);
      G.toast(t('goals.toast.created', { name: fields.name }));
    },
    // 1.5.0 (GL-9, owner 2026-12-21): leaving the flow (the tab bar, Back)
    // drops the draft without asking; New goal starts clean next time
    destroy() { this.d = null; this._scrollTo = null; this._holding = false; }
  },

  CategoryDetailView: {
    render(state) {
      const params = window.Router ? window.Router.getParams() : {};
      const catId = params.id;
      const category = state.categories.find(c => c.id === catId);

      if (!category) {
        return `
          <div class="container" style="padding-top: 40px; text-align: center;">
            <p class="text-secondary">${window.I18n.t('cat.notFound')}</p>
            <a href="#categories" data-router-leave class="btn btn-primary" style="display: inline-block; width: auto; padding: 8px 16px; margin-top: 16px;">${window.I18n.t('common.goBack')}</a>
          </div>
        `;
      }

      // 1.5.0 (BUG-44): newest first, up to today; what is still to come sits
      // under its own heading (the list used to open on far-future rows).
      const txs = state.transactions.filter(tx => tx.categoryId === catId);
      const today = window.Store._todayYMD();
      const past = txs.filter(tx => tx.date <= today).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      const later = txs.filter(tx => tx.date > today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      const rowHtml = (tx) => window.Components.TransactionItem.render(tx, category, state.accounts.find(a => a.id === tx.accountId), '');

      let listHtml = '<div class="list-group">';
      if (txs.length === 0) {
        listHtml += `
          <div style="text-align: center; padding: 40px 20px;">
            <p class="text-secondary">${window.I18n.t('cat.noTx')}</p>
          </div>
        `;
      } else {
        listHtml += past.map(rowHtml).join('');
        if (later.length) {
          listHtml += `</div><h2 class="section-title" id="cat-later" style="margin-top: var(--space-6);">${window.I18n.t('cat.later')}</h2><div class="list-group">${later.map(rowHtml).join('')}`;
        }
      }
      listHtml += '</div>';

      return `
        <div class="container" style="padding-bottom: 100px;">
          <a href="#categories" class="touch-target" style="display: inline-flex; align-items: center; gap: 4px; color: var(--text-secondary); text-decoration: none; font-size: var(--text-sm); margin-bottom: var(--space-2); margin-top: var(--space-2);" aria-label="${window.I18n.t('cat.backAria')}"><i data-lucide="chevron-left" style="width: 16px; height: 16px;"></i> ${window.I18n.t('others.categories')}</a>
          
          <div style="margin-bottom: var(--space-6);">
            <div style="display: flex; align-items: center; gap: var(--space-3);">
              <div class="list-item-icon" style="color: var(--color-primary);"><i data-lucide="${category.icon}"></i></div>
              <h1 class="header-title" style="margin: 0;">${esc(category.name)}</h1>
            </div>
            <div style="color: var(--text-secondary); font-size: var(--text-sm); margin-top: var(--space-1); margin-left: 60px;">
              ${window.I18n.t('cat.txCount', { count: txs.length })}
            </div>
          </div>
          
          ${listHtml}
        </div>
      `;
    },
    attachEvents(container, state) {
      window.StackdHydrateIcons();
      container.querySelectorAll('.list-item[data-id]').forEach(item => {
        item.addEventListener('click', () => {
          const txId = item.dataset.id;
          if (txId) {
            window.Router.navigate('#edit?id=' + txId);
          }
        });
      });
    }
  },

  // -------------------------
  // EDIT CATEGORY VIEW
  // -------------------------
  EditCategoryView: {
    render(state) {
      const params = window.Router ? window.Router.getParams() : {};
      const catId = params.id;
      const isEdit = !!catId;
      const cat = isEdit ? state.categories.find(c => c.id === catId) : null;
      // 1.0.2 (BUG-87): an id that no longer exists (Back onto a deleted
      // category's editor, a stale link) is a dead end, never a blank editable
      // form whose Save silently does nothing.
      if (isEdit && !cat) return `
        <div class="container" style="padding-top: 40px; text-align: center;">
          <p class="text-secondary">${window.I18n.t('cat.notFound')}</p>
          <a href="#categories" data-router-leave class="btn btn-primary" style="display: inline-block; width: auto; padding: 8px 16px; margin-top: 16px;">${window.I18n.t('common.goBack')}</a>
        </div>`;
      // v1.13 Stack'd Pro: custom categories are a Pro feature.
      if (!isEdit && window.Pro && !window.Pro.canAddCategory(state)) return window.Views._proLockedPage('categories', '#categories');

      const title = isEdit ? window.I18n.t('cat.editTitle') : window.I18n.t('form.newCategory');
      const name = cat ? cat.name : '';
      const icon = cat ? cat.icon : 'pin';
      const type = cat ? cat.typeHint : 'expense';
      const txCount = isEdit ? state.transactions.filter(t => t.categoryId === catId).length : 0;

      return `
        <div class="container" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
            <h1 class="header-title" style="margin: 0;">${title}</h1>
            <a href="#categories" data-router-leave aria-label="${window.I18n.t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>

          <div class="card" style="margin-bottom: var(--space-6);">
            <div class="form-group">
              <label class="form-label" for="edit-cat-name">${window.I18n.t('form.categoryName')}</label>
              <input type="text" id="edit-cat-name" class="form-control" value="${escapeAttr(name)}" placeholder="${window.I18n.t('cat.namePlaceholder')}" autocomplete="off">
            </div>

            <div class="form-group">
              <label class="form-label" for="edit-cat-type">${window.I18n.t('account.type')}</label>
              <select id="edit-cat-type" class="form-control" style="appearance: none;">
                <option value="expense" ${type==='expense'?'selected':''}>${window.I18n.t('form.expense')}</option>
                <option value="income" ${type==='income'?'selected':''}>${window.I18n.t('form.income')}</option>
                <option value="both" ${type==='both'?'selected':''}>${window.I18n.t('cat.both')}</option>
              </select>
            </div>

            <div class="form-group" style="margin-bottom: 0;">
              <div class="form-label" id="label-cat-icon">${window.I18n.t('form.icon')}</div>
              <div id="icon-trigger-field" tabindex="0" role="button" aria-labelledby="label-cat-icon" aria-label="${window.I18n.t('cat.currentIconAria', { icon })}" style="display:flex;align-items:center;gap:16px;padding:16px;background:var(--bg-surface);border-radius:12px;cursor:pointer;transition:background 0.2s;">
                <div id="current-icon-display" style="width:64px;height:64px;border-radius:20px;background:var(--bg-surface-elevated);display:flex;align-items:center;justify-content:center;color:var(--color-primary);box-shadow:0 4px 12px rgba(45,51,56,0.08);flex-shrink:0;" aria-hidden="true"><i data-lucide="${icon}" style="width: 32px; height: 32px;"></i></div>
                <div style="flex:1;">
                  <div style="font-weight:700;color:var(--text-primary);font-size:1rem;">${window.I18n.t('cat.tapToChangeIcon')}</div>
                  <div style="font-size:0.75rem;color:var(--text-tertiary);font-weight:600;text-transform:uppercase;letter-spacing:0.05em;margin-top:2px;">${window.I18n.t('cat.opensPicker')}</div>
                </div>
                <div style="color:var(--text-tertiary);font-size:1rem;" aria-hidden="true">›</div>
              </div>
            </div>
          </div>

          <button id="btn-save-category" class="btn btn-primary" style="width: 100%;">${isEdit ? window.I18n.t('account.saveChanges') : window.I18n.t('form.createCategory')}</button>

          ${isEdit ? `
            <button id="btn-delete-category" class="btn" style="width: 100%; margin-top: var(--space-4); color: var(--color-expense); background: var(--color-expense-bg); border: none;" ${txCount > 0 ? 'disabled' : ''}>
              ${window.I18n.t('cat.deleteCategory')}
            </button>
            ${txCount > 0 ? `<p style="font-size: 0.8rem; color: var(--text-tertiary); text-align: center; margin-top: 8px;">${window.I18n.t('cat.cannotDelete')}</p>` : ''}
          ` : ''}
        </div>
      `;
    },
    attachEvents(container, state) {
      if (window.Views._attachProLocked(container, '#categories')) return; // v1.13
      const params = window.Router ? window.Router.getParams() : {};
      const catId = params.id;
      const isEdit = !!catId;
      const cat = isEdit ? state.categories.find(c => c.id === catId) : null;
      if (isEdit && !cat) return; // 1.0.2 (BUG-87): not-found page, nothing to bind

      let selectedEmoji = cat ? cat.icon : 'pin';

      const display = container.querySelector('#current-icon-display');
      const trigger = container.querySelector('#icon-trigger-field');

      window.StackdHydrateIcons();

      if (trigger) {
        trigger.addEventListener("click", () => {
          window.Components.IconPicker.show({
            initialIcon: selectedEmoji,
            onSelect: (icon) => {
              selectedEmoji = icon;
              if (display) {
                display.innerHTML = `<i data-lucide="${icon}" style="width: 32px; height: 32px;"></i>`;
                window.StackdHydrateIcons();
              }
            }
          });
        });
      }

      const saveCatBtn = document.getElementById('btn-save-category');
      if (saveCatBtn) {
        saveCatBtn.addEventListener('click', () => {
          const nameInput = document.getElementById('edit-cat-name');
          const name = window.Store._collapseName(nameInput.value); // 1.0.3 (BUG-153): whitespace runs collapsed
          // 1.0.1 (BUG-18): inline message + focus instead of a 1 s flash.
          if (!name) {
            showFieldError(nameInput, window.I18n.t('cat.nameRequired'));
            return;
          }
          // 1.0.1 (BUG-11): unique names across all types (trimmed, case-
          // insensitive). Checked only when the name actually changes, so a
          // pre-existing duplicate can still save an icon/type edit.
          const nameChanged = !cat || window.Store._nameKey(name) !== window.Store._nameKey(cat.name); // 1.0.3 (BUG-153)
          const clash = nameChanged ? window.Store.findCategoryByName(name, catId) : null;
          if (clash) {
            showFieldError(nameInput, window.I18n.t('cat.duplicateName', { name: clash.name }));
            return;
          }

          const type = document.getElementById('edit-cat-type').value;

          if (isEdit) {
            const save = () => window.Store.dispatch('UPDATE_CATEGORY', { id: catId, name, icon: selectedEmoji, typeHint: type });
            // 1.5.0 (BUG-60): a type that no longer fits the entries (or the
            // limit) already on the category asks first.
            if (type !== cat.typeHint && type !== 'both') {
              const st = window.Store.getState();
              const other = st.transactions.filter(t => t.categoryId === catId && !t.transferRef && (t.type === 'income' || t.type === 'expense') && t.type !== type).length;
              const limit = type === 'income' && (st.budgets || []).some(b => b.categoryId === catId && Number(b.amount) > 0);
              if (other || limit) {
                window.Components.Modal.show({
                  title: window.I18n.t('cat.typeChange.title'),
                  content: (other ? `<p style="margin: 0 0 var(--space-3);">${window.I18n.t('cat.typeChange.body', { count: other })}</p>` : '')
                    + (limit ? `<p style="margin: 0;">${window.I18n.t('cat.typeChange.limit')}</p>` : ''),
                  saveText: window.I18n.t('openingDate.changeAnyway'),
                  onSave: (close) => { close(); save(); leaveTo('#categories'); }
                });
                return;
              }
            }
            save();
          } else {
            window.Store.dispatch('ADD_CATEGORY', { name, icon: selectedEmoji, typeHint: type });
          }
          leaveTo('#categories'); // 1.0.2 (BUG-87)
        });
      }

      const deleteCatBtn = document.getElementById('btn-delete-category');
      if (deleteCatBtn) {
        deleteCatBtn.addEventListener('click', () => {
          window.Components.Modal.show({
            title: window.I18n.t('cat.deleteTitle'),
            content: `<p>${window.I18n.t('cat.deleteConfirm')}</p>`,
            saveText: window.I18n.t('form.keep'),
            showDelete: true,
            onSave: (close) => close(),
            onDelete: (close) => {
              window.Store.dispatch('DELETE_CATEGORY', { id: catId });
              close();
              leaveTo('#categories'); // 1.0.2 (BUG-87): no blank Edit Category left under Categories
            }
          });
        });
      }
    }
  },

  // -------------------------
  // BUDGET VIEW (v0.15)
  // -------------------------
  BudgetView: {
    editCategoryId: null,
    currentBudgetFilter: 'expense',
    _editBaseline: null, // 1.0.2 (BUG-86): the limit editor's values when it opened

    render(state) {
      if (this.editCategoryId) return this.renderEdit(state);
      return this.renderList(state);
    },

    renderList(state) {
      const today = new Date();
      const currentPhysicalMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
      const selectedMonth = state.activeMonthFilter || currentPhysicalMonthStr;
      
      const [yearStr, monthStr] = selectedMonth.split('-');
      const d = new Date(parseInt(yearStr), parseInt(monthStr) - 1, 1);
      const currMonthLabel = d.toLocaleDateString(window.Store.getLocale(), { month: 'long', year: 'numeric' });

      const hasPrevMonth = true;
      const hasNextMonth = true;

      let totalAllocated = 0;
      let totalSpent = 0;
      // 1.2.0 (UX-7): the summary ring is split per budgeted category.
      const segments = [];

      // 1.4.0 (OB-3): never a limit on the opening-balance category
      let displayedCategories = window.Store.pickableCategories(state.categories).filter(c => c.typeHint === this.currentBudgetFilter || c.typeHint === 'both');

      // Sort categories: Budgeted first, then alphabetical
      displayedCategories.sort((a, b) => {
        const bdgA = window.Store.getBudgetForMonth(a.id, selectedMonth);
        const bdgB = window.Store.getBudgetForMonth(b.id, selectedMonth);
        const hasBudgetA = bdgA.allocated > 0;
        const hasBudgetB = bdgB.allocated > 0;

        if (hasBudgetA && !hasBudgetB) return -1;
        if (!hasBudgetA && hasBudgetB) return 1;
        return window.Store.compareAlpha(a, b);
      });

      // 1.2.2 (HG-8, docs/category-rings-plan.md): the ring holds at most 6
      // slices (the 5 biggest + Others from 7 categories), biggest first, in
      // the stable CategoryPalette colours. A row icon wears its slice's
      // colour, slate when it sits inside Others, and no colour when it is
      // not on the ring (no budget or nothing spent): a colour always means
      // "this is your slice". One budget lookup per category for the pass.
      const bdgOf = new Map(displayedCategories.map(c => [c.id, window.Store.getBudgetForMonth(c.id, selectedMonth)]));
      const CR = window.Components.CategoryRing;
      const CP = window.Components.CategoryPalette;
      const folded = CR.fold(displayedCategories
        .filter(c => bdgOf.get(c.id).allocated > 0 && Math.round(bdgOf.get(c.id).spent * 100) > 0)
        .map(c => ({ id: c.id, value: bdgOf.get(c.id).spent, cat: c })));
      const sliceColors = CP.assign(folded.named.map(it => it.id));
      const ringColors = {};
      folded.named.forEach(it => { ringColors[it.id] = sliceColors[it.id]; });
      if (folded.others) folded.others.members.forEach(m => { ringColors[m.id] = CP.OTHERS; });
      const slices = folded.named.map(it => ({ id: it.id, name: it.cat.name, icon: it.cat.icon, value: it.value, color: sliceColors[it.id] }));
      if (folded.others) {
        slices.push({
          id: '__others__',
          name: window.I18n.t('budget.ring.othersLabel', { count: folded.others.members.length }),
          icon: 'more-horizontal',
          value: folded.others.value,
          color: CP.OTHERS,
          members: folded.others.members.map(m => m.cat.name)
        });
      }

      // 1.4.0 (GR-2, docs/goals-rows-plan.md): today's tick, current month only
      const todayYMD = window.Store._todayYMD();
      const todayPct = selectedMonth === todayYMD.slice(0, 7)
        ? (parseInt(todayYMD.slice(8, 10), 10) / new Date(parseInt(yearStr), parseInt(monthStr), 0).getDate()) * 100
        : null;
      // 1.4.0 (GR-4): budgets that carry (the same test as getBudgetForMonth)
      const rollingIds = new Set((state.budgets || []).filter(b => b.isCumulative && b.startDate).map(b => b.categoryId));

      const categoryCards = displayedCategories.map(cat => {
        const bdg = bdgOf.get(cat.id);
        const hasBudget = bdg.allocated > 0;

        if (hasBudget) {
          totalAllocated += bdg.finalLimit;
          totalSpent += bdg.spent;
          segments.push({ cat, spent: bdg.spent });
        }

        // 1.0.1 (BUG-13): the 100 cap is for the BAR only — the label shows the
        // real usage ('195%'), or '—' when the effective limit is not positive.
        // Over/rollover are decided in cents: spent and carryover are float
        // sums, and dust must never read 'Over by €0.00' or '-€0.00 rollover'.
        const usedPct = hasBudget && bdg.finalLimit > 0 ? (bdg.spent / bdg.finalLimit) * 100 : null;
        const overC = hasBudget ? Math.round((bdg.spent - bdg.finalLimit) * 100) : 0;
        const isOver = overC > 0;
        // bar width + colour thresholds. 1.0.3 (BUG-164): over a non-positive
        // limit the bar is full (it was empty while the row said "Over by").
        const pct = usedPct === null ? (isOver ? 100 : 0) : Math.min(usedPct, 100);
        const barColor = isOver ? 'var(--color-expense)' : 'var(--color-primary)';

        // 1.4.0 (GR-4): a rollover budget wears ↻ after its name and a line
        // under the amount: its own limit plus what it carries (signed both
        // ways, decided in cents — 1.0.1 BUG-13), or "nothing carried yet".
        // A monthly budget has neither. Replaces the "+€x rollover" chip.
        const rolling = hasBudget && rollingIds.has(cat.id);
        const coC = hasBudget ? Math.round(bdg.carryover * 100) : 0;
        const rolloverIcon = rolling
          ? `<span class="bdg-rollover-icon"><i data-lucide="repeat" aria-hidden="true"></i><span class="visually-hidden">${window.I18n.t('budget.rolloverAria')}</span></span>`
          : '';
        let rolloverLine = '';
        if (rolling) {
          const base = window.Store.formatCurrency(bdg.allocated);
          const amount = window.Store.formatCurrency(Math.abs(coC) / 100);
          const text = coC > 0 ? window.I18n.t('budget.carriedIn', { base, amount })
            : coC < 0 ? window.I18n.t('budget.carriedOut', { base, amount })
              : window.I18n.t('budget.rolloverNone');
          rolloverLine = `<div class="list-item-subtitle bdg-rollover-line${coC < 0 ? ' is-deficit' : ''}">${text}</div>`;
        }
        const overByHtml = isOver
          ? ` <span class="budget-over-by" style="color: var(--color-expense-val); font-weight: 600;">· ${window.I18n.t('budget.overBy', { amount: window.Store.formatCurrency(overC / 100) })}</span>`
          : '';

        if (hasBudget) {
          const limitFormatted = window.Store.formatCurrency(bdg.finalLimit);
          const spentFormatted = window.Store.formatCurrency(bdg.spent);
          return `
            <div class="list-item budget-cat-row touch-target" data-id="${cat.id}" style="cursor: pointer; flex-direction: column; align-items: stretch; gap: 10px; padding: 16px; width: 100%; box-sizing: border-box;" tabindex="0" role="button" aria-label="${window.I18n.t('budget.editForAria', { name: esc(cat.name) })}">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <div style="display: flex; align-items: center; gap: 12px;">
                  <div class="list-item-icon" style="color: ${escapeAttr(ringColors[cat.id] || '')};"><i data-lucide="${escapeAttr(cat.icon)}"></i></div>
                  <div>
                    <div class="list-item-title">${esc(cat.name)}${rolloverIcon}</div>
                    <div class="list-item-subtitle">${spentFormatted} <span style="color: var(--text-tertiary);">${window.I18n.t('budget.ofLimit', { limit: limitFormatted })}</span>${overByHtml}</div>
                    ${rolloverLine}
                  </div>
                </div>
              </div>
              ${this._barHtml(pct, barColor, usedPct === null ? '' : window.Store.formatPercent(usedPct), todayPct)}
            </div>
          `;
        } else {
          return `
            <div class="list-item budget-cat-row touch-target" data-id="${cat.id}" style="cursor: pointer; flex-direction: column; align-items: stretch; gap: 10px; padding: 16px; width: 100%; box-sizing: border-box; opacity: 0.5;" tabindex="0" role="button" aria-label="${window.I18n.t('budget.setForAria', { name: esc(cat.name) })}">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <div style="display: flex; align-items: center; gap: 12px;">
                  <div class="list-item-icon" style="color: ${escapeAttr(ringColors[cat.id] || '')};"><i data-lucide="${escapeAttr(cat.icon)}"></i></div>
                  <div>
                    <div class="list-item-title">${esc(cat.name)}</div>
                    <div class="list-item-subtitle" style="color: var(--text-tertiary);">${window.I18n.t('budget.noLimit')}</div>
                  </div>
                </div>
                <div style="font-size: 0.85rem; color: var(--text-secondary); font-weight: 600;">${window.I18n.t('budget.setBtn')}</div>
              </div>
              ${this._barHtml(0, '', '', null)}
            </div>
          `;
        }
      }).join('');

      // 1.0.3 (BUG-160) decided in cents: spending exactly the limit (float
      // dust) is neither "Overspent €0.00" nor "-€0.00" remaining. The ring
      // (attachEvents) reuses these totals: it used to sum every category,
      // the other tab and removed budgets' spend included.
      const overC = Math.round((totalSpent - totalAllocated) * 100);
      const overspent = overC > 0;
      const remC = -overC;
      // 1.2.2 (HG-8): the ring is the slices, then (unless overspent) the
      // remaining budget as the track; an overspent month shows the slices
      // over total spent and keeps the red OVERSPENT centre. Geometry and tap
      // zones are pure maths (CategoryRing), so the buttons and badges are
      // written here already where their arcs are. A focus survives any
      // re-render while its slice is still on this tab's ring.
      const trackValue = overspent ? null : Math.max(totalAllocated - totalSpent, 0);
      const ring = CR.layout(slices, trackValue, 180);
      const focus = this._ringFocus && this._ringFocus.tab === this.currentBudgetFilter &&
        slices.some(sl => sl.id === this._ringFocus.id) ? this._ringFocus.id : null;
      if (!focus) this._ringFocus = null;
      this._passTotals = {
        totalAllocated, totalSpent, overspent, segments, ringColors, slices,
        ring
      };

      return `
        <div class="container" style="padding-bottom: 100px;">
          <!-- STICKY HEADER -->
          <div class="history-header-sticky">
            <div class="page-header">
              <h1 class="page-header-title">${window.I18n.t('budget.title')}</h1>
              ${window.Store.foreignAccountCount() > 0 ? `<div class="page-header-note">${window.I18n.t('common.otherCurrencyExcluded', { count: window.Store.foreignAccountCount() })}</div>` : ''}
            </div>

            <!-- 1.2.2 (HG-10 follow-up): the month switcher wears History's
                 and Analytics' period bar — ‹ [label] › with primary arrows -->
            <div class="period-bar" data-page="budget">
              <div class="period-row">
                <button type="button" id="bdg-prev-month" class="period-arrow" data-focus-key="period-prev-budget" ${!hasPrevMonth ? 'disabled' : ''} aria-label="${window.I18n.t('budget.prevMonth')}">
                  <i data-lucide="chevron-left" aria-hidden="true"></i>
                </button>
                <div class="period-pill">
                  <div id="bdg-month-picker-btn" class="period-label" tabindex="0" role="button" aria-label="${window.I18n.t('budget.currentMonthAria', { month: currMonthLabel })}">
                    <span class="period-label-text">${currMonthLabel}</span>
                  </div>
                </div>
                <button type="button" id="bdg-next-month" class="period-arrow" data-focus-key="period-next-budget" ${!hasNextMonth ? 'disabled' : ''} aria-label="${window.I18n.t('budget.nextMonth')}">
                  <i data-lucide="chevron-right" aria-hidden="true"></i>
                </button>
              </div>
            </div>
          </div>

          <!-- Chart Area -->
          <div class="card card-elevated" id="budget-summary-card" style="margin-top: var(--space-6); margin-bottom: var(--space-6); padding: var(--space-5); text-align: center;">
            ${this._ringHtml({ slices, ring, focus, totalSpent, totalAllocated, overspent, overC })}
            <div style="display: flex; justify-content: space-between; font-size: var(--text-sm);">
              <div style="text-align: left;">
                <span style="color: var(--text-secondary);">${window.I18n.t('budget.totalSpent')}</span><br>
                <strong>${window.Store.formatCurrency(totalSpent)}</strong>
              </div>
              <div style="text-align: right;">
                <span style="color: var(--text-secondary);">${window.I18n.t('budget.remaining')}</span><br>
                <strong style="color: ${remC >= 0 ? 'var(--color-income-val)' : 'var(--color-expense-val)'};">${window.Store.formatCurrency(remC / 100 || 0)}</strong>
              </div>
            </div>
          </div>

          <!-- Type Toggle -->
          <div style="display: flex; background: var(--bg-surface); border-radius: var(--radius-sm); padding: 4px; margin-bottom: var(--space-4);">
            <button id="bdg-toggle-expense" class="${this.currentBudgetFilter === 'expense' ? 'btn btn-danger' : 'btn'}" style="flex: 1; border-radius: var(--radius-sm); padding: 8px 4px; font-size: 13px; ${this.currentBudgetFilter !== 'expense' ? 'color: var(--text-secondary); background: transparent;' : ''}">${window.I18n.t('charts.expenses')}</button>
            <button id="bdg-toggle-income" class="${this.currentBudgetFilter === 'income' ? 'btn btn-income' : 'btn'}" style="flex: 1; border-radius: var(--radius-sm); padding: 8px 4px; font-size: 13px; ${this.currentBudgetFilter !== 'income' ? 'color: var(--text-secondary); background: transparent;' : ''}">${window.I18n.t('form.income')}</button>
          </div>

          <!-- Category List -->
          <div class="list-group budget-list">
            ${categoryCards.length > 0 ? categoryCards : `<p class="text-secondary text-center" style="padding: 20px;">${window.I18n.t('budget.noCategories')}</p>`}
          </div>
        </div>
      `;
    },

    // 1.5.0 (BUG-199): a month outside the budget's Start / End Month has no
    // limit of its own — the editor says so instead of looking like a new one.
    _outsideRangeHtml(budget, viewed) {
      if (!(parseFloat(budget.amount) > 0)) return '';
      const before = !!budget.startDate && viewed < budget.startDate;
      const after = !!budget.endDate && viewed > budget.endDate;
      if (!before && !after) return '';
      return `<p id="bdg-outside" style="font-size: var(--text-sm); color: var(--text-secondary); margin: calc(-1 * var(--space-2)) 0 var(--space-5);">${window.I18n.t(before ? 'budget.beforeStart' : 'budget.afterEnd', {
        viewed: esc(this._monthLabel(viewed)), month: esc(this._monthLabel(before ? budget.startDate : budget.endDate)) })}</p>`;
    },

    renderEdit(state) {
      const cat = state.categories.find(c => c.id === this.editCategoryId);
      if (!cat) { this.editCategoryId = null; return this.renderList(state); }
      const budget = state.budgets.find(b => b.categoryId === cat.id) || {};
      const currSym = window.Store.getCurrencySymbol();
      // 1.0.3 (BUG-140, D3) the editor shows, and a changed limit applies
      // from, the month viewed in Goals; earlier months keep their limit.
      const viewed = this._viewedMonth(state);
      const shownLimit = window.Store._budgetAmountFor(budget, viewed);
      const hasLimit = parseFloat(budget.amount) > 0;

      // v0.95 (refactor-plan-2 P3.2): average-spend insight between the limit
      // field and the month selectors. Expense context only — suggesting a
      // lower budget for income would read as "reduce your salary". 'both'
      // categories count as expense only when reached from the expense tab.
      const isExpenseCtx = cat.typeHint === 'expense'
        || (cat.typeHint === 'both' && this.currentBudgetFilter === 'expense');
      const avg = isExpenseCtx ? window.Store.getCategoryMonthlyAverage(cat.id, 6) : null;
      // v0.96: currentMonth flag = young-dataset fallback (all data lives in
      // the current month) — different wording, no plural machinery.
      const insightText = !avg ? '' : (avg.currentMonth
        ? window.I18n.t('budget.avgSpendHintThisMonth', { amount: window.Store.formatCurrency(avg.average) })
        : window.I18n.t('budget.avgSpendHint', {
            amount: window.Store.formatCurrency(avg.average),
            count: avg.months
          }));
      const insightHtml = insightText ? `
            <div style="display: flex; gap: var(--space-3); align-items: flex-start; margin-top: calc(-1 * var(--space-2)); margin-bottom: var(--space-5); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--bg-surface-sunken);">
              <i data-lucide="trending-down" style="width: 18px; height: 18px; flex-shrink: 0; color: var(--text-secondary); margin-top: 2px;"></i>
              <span style="font-size: var(--text-sm); color: var(--text-secondary); min-width: 0;">
                ${insightText}
              </span>
            </div>` : '';

      return `
        <div class="absolute-pane animate-slide-up" style="background: var(--bg-body); z-index: 100;">
          <div class="container" style="padding-bottom: 100px;">
            <!-- 1.4.0 (GE-1, docs/goals-editor-header-plan.md): the edit pages' header —
                 the category's icon + name on one line (… when too long), the round ✕;
                 Save is the button at the end of the form (was ← name ✓) -->
            <div class="bdg-editor-head">
              <h1 class="header-title bdg-editor-title"><i data-lucide="${escapeAttr(cat.icon)}" aria-hidden="true"></i><span>${esc(cat.name)}</span></h1>
              <button type="button" class="page-close" id="btn-bdg-back" aria-label="${window.I18n.t('common.close')}"><i data-lucide="x" aria-hidden="true"></i></button>
            </div>
            <div class="form-group">
              <label class="form-label" for="bdg-amount">${window.I18n.t('budget.monthlyLimit')}</label>
              <div style="position: relative;">
                <span style="position: absolute; left: 16px; top: 50%; transform: translateY(-50%); color: var(--text-tertiary); font-size: 1.5rem; pointer-events: none;" aria-hidden="true">${currSym}</span>
                <input type="text" id="bdg-amount" data-moneypad class="form-control" placeholder="0.00" inputmode="decimal" autocomplete="off" value="${shownLimit ? window.Store.amountInputText(shownLimit) : ''}" style="font-size: 1.5rem; padding-left: ${40 + (Array.from(currSym).length - 1) * 15}px; font-weight: 600;">
              </div>
              ${hasLimit ? `<div id="bdg-applies-from" style="font-size: var(--text-sm); color: var(--text-secondary); margin-top: var(--space-2);"${this._appliesFromShown(budget.startDate, viewed) ? '' : ' hidden'}>${window.I18n.t('budget.appliesFrom', { month: esc(this._monthLabel(viewed)) })}</div>` : ''}
            </div>
            ${this._outsideRangeHtml(budget, viewed)}
            ${insightHtml}
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr)); gap: 0 var(--space-4);">${/* 1.5.0 (BUG-129): stacked where the words need the room */ ''}
              <div class="form-group">
                <label class="form-label" for="bdg-start">${window.I18n.t('budget.startMonth')}</label>
                <input type="text" id="bdg-start" class="form-control" value="${budget.startDate || ''}" readonly placeholder="${window.I18n.t('budget.selectMonth')}" style="cursor: pointer; background: var(--bg-surface-sunken); text-overflow: ellipsis;">
                <p id="bdg-start-auto" role="status" hidden style="font-size: var(--text-xs); color: var(--text-secondary); margin: 4px 0 0 2px;">${window.I18n.t('budget.startAuto', { month: esc(this._monthLabel(viewed)) })}</p>
              </div>
              <div class="form-group">
                <label class="form-label" for="bdg-end">${window.I18n.t('budget.endMonth')} <span style="font-weight: normal; color: var(--text-tertiary);">${window.I18n.t('common.optional')}</span></label>
                <input type="text" id="bdg-end" class="form-control" value="${budget.endDate || ''}" readonly placeholder="${window.I18n.t('budget.noEndDate')}" style="cursor: pointer; background: var(--bg-surface-sunken); text-overflow: ellipsis;">
              </div>
            </div>

            <div class="card card-elevated" style="margin-top: var(--space-6); padding: var(--space-4); display: flex; align-items: center; justify-content: space-between;">
              <div>
                <strong id="label-bdg-cumulative" style="display: block; margin-bottom: 4px;">${window.I18n.t('budget.cumulativeRollover')}</strong>
                <span style="font-size: var(--text-sm); color: var(--text-secondary);">${window.I18n.t('budget.cumulativeRolloverDesc')}</span>
              </div>
              <label class="toggle-switch">
                <input type="checkbox" id="bdg-cumulative" aria-labelledby="label-bdg-cumulative" ${budget.isCumulative ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>

            <button type="button" id="btn-bdg-save" class="btn btn-primary" style="width: 100%; margin-top: var(--space-6);">${window.I18n.t('account.saveChanges')}</button>

            ${budget.amount ? `
            <button id="btn-bdg-delete" class="btn" style="width: 100%; margin-top: var(--space-3); color: var(--color-expense); background: var(--color-expense-bg); border: none;">${window.I18n.t('budget.removeLimit')}</button>
            ` : ''}

            <style>
              .toggle-switch { position: relative; display: inline-block; width: 50px; height: 28px; flex-shrink: 0; }
              .toggle-switch input { opacity: 0; width: 0; height: 0; }
              .toggle-switch .slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: #ccc; transition: .3s; border-radius: 34px; }
              .toggle-switch .slider:before { position: absolute; content: ""; height: 20px; width: 20px; left: 4px; bottom: 4px; background-color: white; transition: .3s; border-radius: 50%; }
              .toggle-switch input:checked + .slider { background-color: #34c759; }
              .toggle-switch input:checked + .slider:before { transform: translateX(22px); }
            </style>
          </div>
        </div>
      `;
    },

    // 1.2.0 (UX-7): isEntry (main.js render loop) = the first render of a
    // Goals visit — the one render whose rings sweep in.
    attachEvents(container, state, isEntry) {
      window.StackdHydrateIcons();
      if (this.editCategoryId) {
        // Edit Mode Events — use container.querySelector for reliable binding
        const savedCategoryId = this.editCategoryId;
        // 1.0.2 (BUG-86): what the editor showed when it opened (before the
        // +100 ms autofocus), so Android Back can ask before dropping an edit.
        this._editBaseline = this._editorValues(container);

        const bdgBackBtn = container.querySelector('#btn-bdg-back');
        if (bdgBackBtn) bdgBackBtn.addEventListener('click', () => this.closeEditor()); // explicit discard

        // 1.3.0 (PL-2): room for a word sign in front of the limit
        const bdgAmt = container.querySelector('#bdg-amount');
        if (bdgAmt) fitAmountSign(bdgAmt, bdgAmt.previousElementSibling, parseFloat(bdgAmt.style.paddingLeft) || 40);

        setTimeout(() => {
          const amtInput = container.querySelector('#bdg-amount');
          if (amtInput) amtInput.focus();
        }, 100);

        const viewed = this._viewedMonth(state);
        const startInput = container.querySelector('#bdg-start');
        const endInput = container.querySelector('#bdg-end');
        const cumInput = container.querySelector('#bdg-cumulative');
        // 1.0.3 (BUG-140) the "applies from" caption follows the Start Month
        const caption = container.querySelector('#bdg-applies-from');
        const syncCaption = () => {
          if (caption) caption.hidden = !this._appliesFromShown(startInput ? startInput.value : '', viewed);
        };
        if (startInput) {
          startInput.addEventListener('click', () => {
            window.Components.MonthPicker.show({
              initialValue: startInput.value || viewed,
              onSelect: (val) => { startInput.value = val; clearFieldError(endInput); syncCaption(); }
            });
          });
        }

        if (endInput) {
          endInput.addEventListener('click', () => {
            window.Components.MonthPicker.show({
              initialValue: endInput.value || (startInput ? startInput.value : '') || viewed,
              onSelect: (val) => { endInput.value = val; clearFieldError(endInput); },
              // 1.0.3 (BUG-104) the optional End Month can be emptied again
              clearText: window.I18n.t('budget.noEndDate'),
              onClear: () => { endInput.value = ''; clearFieldError(endInput); }
            });
          });
        }

        // 1.0.3 (BUG-58) a cumulative rollover needs a start month (the carry
        // loop runs from it): switching it on with none starts on the viewed
        // month, and the save applies the same default.
        if (cumInput && startInput) {
          cumInput.addEventListener('change', () => {
            const note = container.querySelector('#bdg-start-auto');
            if (cumInput.checked && !startInput.value) {
              startInput.value = viewed;
              syncCaption();
              if (note) note.hidden = false; // 1.5.0 (BUG-200): say what the filled-in month does
            } else if (note) note.hidden = true;
          });
        }

        const bdgSaveBtn = container.querySelector('#btn-bdg-save');
        if (bdgSaveBtn) {
          bdgSaveBtn.addEventListener('click', () => {
            const amtElem = container.querySelector('#bdg-amount');
            // 1.0.2 (BUG-50): same reader as the transaction form; an error keeps
            // the editor open (D-U2-9: a negative limit is refused too). Empty
            // saves 0, the "no limit" sentinel Remove limit also sends.
            const amt = amtElem ? window.Store.parseMoneyInput(amtElem.value) : null;
            if (Number.isNaN(amt) || amt < 0) {
              showFieldError(amtElem, window.I18n.t('form.amountInvalid', { example: window.Store.amountExample() }));
              return;
            }
            // 1.3.1 (BUG-182): an empty or 0 limit used to save 0 — which
            // removes the budget and its limit history from every month, with
            // none of the confirmation Remove Budget Limit shows. On a budget
            // that exists it now IS that confirmation; on a new one, an error.
            if (!amt) {
              const delBtn = container.querySelector('#btn-bdg-delete');
              if (delBtn) delBtn.click();
              else showFieldError(amtElem, window.I18n.t('form.amountRequired'));
              return;
            }
            const isCum = cumInput ? cumInput.checked : false;
            let start = startInput ? startInput.value : '';
            if (isCum && !start) { // 1.0.3 (BUG-58), shown in case the end check below refuses
              start = viewed;
              if (startInput) { startInput.value = viewed; syncCaption(); }
            }
            const end = endInput ? endInput.value : '';
            // 1.0.3 (BUG-104) an End Month before the Start Month is refused
            if (start && end && end < start) {
              showFieldError(endInput, window.I18n.t('budget.endBeforeStart'));
              return;
            }

            // CRITICAL: Reset BEFORE dispatch so the store emit re-renders the list, not the edit pane
            this.editCategoryId = null;
            window.Store.dispatch('SAVE_BUDGET', {
              categoryId: savedCategoryId,
              amount: amt === null ? 0 : amt,
              startDate: start,
              endDate: end || null,
              isCumulative: isCum,
              effectiveFrom: viewed // 1.0.3 (BUG-140, D3)
            });
          });
        }

        // 1.0.3 (BUG-105) Remove asks first. A delete-style sheet: Cancel is
        // the safe button, a backdrop tap or Back closes it, and the editor
        // stays open until Remove is confirmed.
        const bdgDeleteBtn = container.querySelector('#btn-bdg-delete');
        if (bdgDeleteBtn) {
          bdgDeleteBtn.addEventListener('click', () => {
            const cat = (window.Store.getState().categories || []).find(c => c.id === savedCategoryId);
            window.Components.Modal.show({
              title: window.I18n.t('budget.removeConfirm.title', { name: esc(cat ? cat.name : '') }),
              content: `<p style="color: var(--text-secondary); margin-bottom: 8px;">${window.I18n.t('budget.removeConfirm.body')}</p>`,
              saveText: window.I18n.t('common.cancel'),
              showDelete: true,
              deleteText: window.I18n.t('budget.removeLimit'),
              onSave: (closeModal) => closeModal(),
              onDelete: (closeModal) => {
                closeModal();
                if (this.editCategoryId === savedCategoryId) { // before the emit: the list renders
                  this.editCategoryId = null;
                  this._editBaseline = null;
                }
                window.Store.dispatch('SAVE_BUDGET', {
                  categoryId: savedCategoryId,
                  amount: 0,
                  startDate: '',
                  endDate: null,
                  isCumulative: false
                });
              }
            });
          });
        }

      } else {
        // List Mode Events
        const today = new Date();
        const currentPhysicalMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
        const selectedMonth = state.activeMonthFilter || currentPhysicalMonthStr;
        const [y, m] = selectedMonth.split('-');

        const prevBtn = document.getElementById('bdg-prev-month');
        if (prevBtn) {
          prevBtn.addEventListener('click', () => {
            const prevD = new Date(parseInt(y), parseInt(m) - 2, 1);
            const nextVal = `${prevD.getFullYear()}-${String(prevD.getMonth() + 1).padStart(2, '0')}`;
            window.Components.PeriodBar.toTop(); // like History and Analytics
            window.Store.dispatch('SET_MONTH_FILTER', nextVal);
          });
        }
        const nextBtn = document.getElementById('bdg-next-month');
        if (nextBtn) {
          nextBtn.addEventListener('click', () => {
            const nextD = new Date(parseInt(y), parseInt(m), 1);
            const nextVal = `${nextD.getFullYear()}-${String(nextD.getMonth() + 1).padStart(2, '0')}`;
            window.Components.PeriodBar.toTop();
            window.Store.dispatch('SET_MONTH_FILTER', nextVal);
          });
        }

        // 1.2.2 (HG-8): switching tab drops the ring focus
        const toggleExpense = document.getElementById('bdg-toggle-expense');
        if (toggleExpense) {
          toggleExpense.addEventListener('click', () => {
            this.currentBudgetFilter = 'expense';
            this._ringFocus = null;
            this._ringClearTimers();
            window.Store.emit();
          });
        }
        const toggleIncome = document.getElementById('bdg-toggle-income');
        if (toggleIncome) {
          toggleIncome.addEventListener('click', () => {
            this.currentBudgetFilter = 'income';
            this._ringFocus = null;
            this._ringClearTimers();
            window.Store.emit();
          });
        }

        const monthPickerBtn = document.getElementById('bdg-month-picker-btn');
        if (monthPickerBtn) {
          monthPickerBtn.addEventListener('click', () => {
          const today = new Date();
          const currentPhysicalMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
          window.Components.MonthPicker.show({
            initialValue: state.activeMonthFilter || currentPhysicalMonthStr,
            onSelect: (val) => window.Store.dispatch('SET_MONTH_FILTER', val)
          });
          });
        }
        
        // Chart Render
        const ctx = document.getElementById('budgetChart');
        if (ctx) {
          // 1.0.3 (BUG-160) the summary's own totals (renderList, same pass):
          // the budgeted rows of this tab only, over decided in cents.
          const totals = this._passTotals || { totalAllocated: 0, totalSpent: 0, overspent: false, segments: [], slices: [] };
          const { totalAllocated, totalSpent } = totals;
          const slices = totals.slices || [];
          const isDark = state.activeTheme === 'dark';
          const trackColor = isDark ? '#262626' : '#e2e8f0'; // 1.4.0 (DB-2): black theme

          // 1.2.2 (HG-8): the slices (5 biggest + Others at most, biggest
          // first, palette colours), then the remaining budget as the track —
          // except in an overspent month, whose slices fill the circle over
          // total spent (the red OVERSPENT centre carries the alarm). Nothing
          // budgeted, or nothing spent yet, is the bare track.
          let chartData;
          let colors;
          if (!slices.length) {
            chartData = [1];
            colors = [trackColor];
          } else {
            chartData = slices.map(sl => sl.value);
            colors = slices.map(sl => sl.color);
            if (totals.ring && totals.ring.hasTrack) {
              chartData.push(Math.max(totalAllocated - totalSpent, 0));
              colors.push(trackColor);
            }
          }
          // v0.80: tracked + destroy-before-create — a bare `new Chart` here
          // leaked one instance per dispatch while on #budget (see the
          // dashboard balance chart note for the failure mode).
          if (this._budgetChart) {
            window.Components.CategoryRing.stop(this._budgetChart);
            try { this._budgetChart.destroy(); } catch (e) { /* already gone */ }
            this._budgetChart = null;
          }
          // The sweep plays on the Goals entry render only; every other
          // mount stays animation-free (v0.93). 1.2.2 (HG-8): no Chart.js
          // events (the box's one hit test owns taps), hoverOffset 0 and
          // padding 7 keep the 1.2.0 resting size (outer 82, inner 54.12) and
          // leave room for the focused arc; the focus plugin only moves radii.
          this._budgetChart = new window.Chart(ctx, window.Components.RingChart.config({
            type: 'doughnut',
            data: {
              datasets: [{
                data: chartData,
                backgroundColor: colors,
                hoverOffset: 0
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              events: [],
              layout: { padding: 7 },
              plugins: { tooltip: { enabled: false }, legend: { display: false } }
            },
            plugins: [window.Components.CategoryRing.plugin()]
          }, { animate: !!isEntry, delay: 250 }));

          // A focus restored by a re-render: final state, no tween.
          const ring = totals.ring;
          if (ring && this._ringFocus) {
            const idx = slices.findIndex(sl => sl.id === this._ringFocus.id);
            if (idx >= 0) window.Components.CategoryRing.focus(this._budgetChart, chartData.length, idx, true, ring.scale);
          }

          const box = container.querySelector('#budget-ring-box');
          if (box && ring && slices.length) {
            window.Components.CategoryRing.wire(this._ringHost(container));
            const card = container.querySelector('#budget-summary-card');
            if (card) {
              card.addEventListener('click', () => {
                if (this._ringFocus) this._ringSelect(container, null, true);
              });
            }
          }
        }

        // 1.2.0 (UX-7): the row rings sweep in with the summary ring (CSS,
        // same entry-only rule).
        const list = container.querySelector('.budget-list');
        if (list && isEntry) list.classList.add('is-entering');
        // 1.4.0 (GR-1): place the % labels now and on every resize
        this._layoutBars(container);
        if (!this._onBarsResize && typeof window.addEventListener === 'function') {
          this._onBarsResize = () => this._layoutBars(document.getElementById('router-view'));
          window.addEventListener('resize', this._onBarsResize);
        }

        container.querySelectorAll('.budget-cat-row').forEach(row => {
          row.addEventListener('click', () => {
            this.editCategoryId = row.dataset.id;
            window.Store.emit();
          });
        });
      }
    },

    // ── 1.2.2 (HG-8, docs/category-rings-plan.md §5): tap-to-focus ────────
    // The focus lives on the view (never dispatched): { tab, id } | null.
    _ringFocus: null,
    _ringTimers: [],

    _ringBigText() {
      return window.Components.CategoryRing.bigText();
    },

    _ringPct(value, totalSpent) {
      return window.Store.formatPercent(totalSpent > 0 ? (value / totalSpent) * 100 : 0, { digits: 0, maxDigits: 1 });
    },

    // The slice's accessible name. `plain` keeps the params raw for a
    // textContent sink (the live region); markup gets them escaped.
    _ringAria(s, totalSpent, plain) {
      const e = plain ? (v) => v : esc;
      const money = window.Store.formatCurrency(s.value);
      const pct = this._ringPct(s.value, totalSpent);
      return s.members
        ? window.I18n.t('budget.ring.othersAria', { count: s.members.length, names: e(s.members.join(', ')), amount: e(money), pct: e(pct) })
        : window.I18n.t('budget.ring.arcAria', { name: e(s.name), amount: e(money), pct: e(pct) });
    },

    // The summary ring's box: the canvas (aria-hidden), the resting centre,
    // the focused readout and the shared overlay (CategoryRing.overlayHtml:
    // a real button per slice for keyboards and screen readers, a badge per
    // slice). A focus is written in its final state: no replay.
    _ringHtml(p) {
      const t = (k, x) => window.I18n.t(k, x);
      const S = window.Store;
      const CR = window.Components.CategoryRing;
      const big = this._ringBigText();
      const focused = p.slices.find(sl => sl.id === p.focus) || null;
      const overlay = CR.overlayHtml(p.ring, p.slices, {
        focus: p.focus,
        groupLabel: t('budget.ring.groupAria'),
        ariaOf: (sl) => this._ringAria(sl, p.totalSpent),
        pctOf: (sl) => this._ringPct(sl.value, p.totalSpent)
      });
      // At large text (root ≥ 20 px) the readout leaves the 108 px hole and
      // sits under the ring in normal flow (WCAG 1.4.4); the hole keeps the
      // resting centre.
      const readout = CR.readoutHtml(focused ? this._ringReadout(focused, p.totalSpent, big) : null, big);
      return `
            <div class="ring-box${focused ? ' is-focused' : ''}${big ? ' ring--big-text' : ''}" id="budget-ring-box">
              <canvas id="budgetChart" aria-hidden="true"></canvas>
              <div class="donut-chart-center">
                <div class="donut-total-label">${p.overspent ? t('budget.overspent') : t('budget.allocated')}</div>
                <div class="donut-total-value" style="font-size: ${window.Components.fitNumericFontSize([S.formatCurrency(p.overspent ? p.overC / 100 : p.totalAllocated)], 1.2, 0.6, '108px')}; ${p.overspent ? 'color: var(--color-expense-val);' : ''}">${S.formatCurrency(p.overspent ? p.overC / 100 : p.totalAllocated)}</div>
              </div>
              ${big ? '' : readout}
              ${overlay}
            </div>${big ? readout : ''}`;
    },

    // The readout of a focused slice (raw strings; the controller escapes).
    _ringReadout(sl, totalSpent, big) {
      const S = window.Store;
      const amount = S.formatCurrency(totalSpent);
      return {
        name: sl.name,
        amount: S.formatCurrency(sl.value),
        caption: big
          ? window.I18n.t('budget.ring.pctOfSpent', { pct: this._ringPct(sl.value, totalSpent), amount })
          : window.I18n.t('budget.ring.ofSpent', { amount })
      };
    },

    _ringClearTimers() {
      window.Components.CategoryRing.clearTimers(this._ringTimers);
    },

    // The Goals side of the shared controller (CategoryRing.select / wire).
    _ringHost(root) {
      const box = root && root.querySelector ? root.querySelector('#budget-ring-box') : null;
      const totals = this._passTotals;
      if (!box || !totals || !totals.ring) return null;
      return {
        box,
        ring: totals.ring,
        slices: totals.slices || [],
        timers: this._ringTimers,
        chart: () => this._budgetChart,
        getFocus: () => (this._ringFocus ? this._ringFocus.id : null),
        setFocus: (id) => { this._ringFocus = id ? { tab: this.currentBudgetFilter, id } : null; },
        readout: (sl) => this._ringReadout(sl, totals.totalSpent, box.classList.contains('ring--big-text')),
        announce: (sl) => this._ringAria(sl, totals.totalSpent, true),
        cleared: window.I18n.t('budget.ring.cleared')
      };
    },

    _ringSelect(root, id, viaPointer) {
      const host = this._ringHost(root);
      if (host) window.Components.CategoryRing.select(host, id, viaPointer);
    },

    // v0.80: release the doughnut on view exit (same rule as DashboardView).
    destroy() {
      // 1.2.2 (HG-8): leaving Goals drops the focus and its timers
      this._ringFocus = null;
      this._ringClearTimers();
      if (this._onBarsResize) {
        if (typeof window.removeEventListener === 'function') window.removeEventListener('resize', this._onBarsResize);
        this._onBarsResize = null;
      }
      if (this._budgetChart) window.Components.CategoryRing.stop(this._budgetChart);
      if (this._budgetChart) {
        try { this._budgetChart.destroy(); } catch (e) { /* already gone */ }
        this._budgetChart = null;
      }
      // 1.0.2 (BUG-86): leaving Goals closes the limit editor. It used to
      // survive navigation and reopen, stale and autofocused (keyboard up,
      // bottom bar hidden), on the next visit.
      this.editCategoryId = null;
      this._editBaseline = null;
    },

    // 1.0.2 (BUG-86): the limit editor is a step inside #budget, not a route.
    // Router.handleBack closes it through these (guarded lookup there).
    closeEditor() {
      const a = document.activeElement;
      if (a && a !== document.body && typeof a.blur === 'function') a.blur(); // KeyboardManager drops keyboard-active
      this.editCategoryId = null;
      this._editBaseline = null;
      window.Store.emit();
    },

    // 1.4.0 (GR-1/2/3, docs/goals-rows-plan.md): a row's 24 px bar. pct is
    // the capped 0-100 fill width; label the usage text ('' = none); todayPct
    // the tick's position (null = not the current month). The label starts
    // inside the fill at its right end; _layoutBars moves it clear of the tick
    // or outside a fill too short to hold it (it needs measured widths).
    _barHtml(pct, color, label, todayPct) {
      const p = Math.max(0, Math.min(100, Number(pct) || 0));
      return `<div class="bdg-bar" aria-hidden="true" data-fill="${p}"${todayPct === null ? '' : ` data-today="${todayPct}"`}>` +
        `<div class="bdg-bar-fill" style="width: ${p}%;${color ? ` background: ${color};` : ''}"></div>` +
        (label ? `<span class="bdg-bar-label" style="right: calc(${100 - p}% + 8px);">${label}</span>` : '') +
        (todayPct === null ? '' : `<span class="bdg-bar-today" style="left: ${todayPct}%;"></span>`) +
        `</div>`;
    },

    _layoutBars(root) {
      (root || document).querySelectorAll('.bdg-bar').forEach(bar => {
        const label = bar.querySelector('.bdg-bar-label');
        if (!label) return;
        const w = bar.clientWidth;
        if (!w) return;
        const fillPx = w * (parseFloat(bar.dataset.fill) || 0) / 100;
        const todayPx = bar.dataset.today === undefined ? null : w * parseFloat(bar.dataset.today) / 100;
        const lw = label.offsetWidth;
        const GAP = 8;
        const clash = (l) => todayPx !== null && todayPx > l - 6 && todayPx < l + lw + 6;
        // inside, at the fill's right end; left of the tick when they would touch
        let left = fillPx - GAP - lw;
        if (clash(left)) left = todayPx - 7 - lw;
        let outside = left < GAP;
        if (outside) {
          left = fillPx + GAP;
          if (clash(left)) left = todayPx + 7;
        }
        label.style.right = 'auto';
        label.style.left = `${Math.round(left)}px`;
        label.classList.toggle('is-outside', outside);
      });
    },

    // 1.0.3 (BUG-140/58) the month viewed in Goals ('YYYY-MM')
    _viewedMonth(state) {
      return (state && state.activeMonthFilter) || window.Store._todayYMD().slice(0, 7);
    },

    _monthLabel(ym) {
      const [y, m] = ym.split('-').map(Number);
      return new Date(y, m - 1, 1).toLocaleDateString(window.Store.getLocale(), { month: 'long', year: 'numeric' });
    },

    // 1.0.3 (BUG-140) a change made while viewing `viewed` applies from that
    // month on only when it is after the start month (SAVE_BUDGET's rule);
    // at or before it, the change rewrites every month and needs no caption.
    _appliesFromShown(start, viewed) {
      return !start || viewed > start;
    },

    isEditorDirty(root) {
      return !!this.editCategoryId && this._editBaseline !== null && !!root &&
        this._editorValues(root) !== this._editBaseline;
    },

    _editorValues(root) {
      const amt = root.querySelector('#bdg-amount');
      const val = (id) => { const el = root.querySelector('#' + id); return el ? el.value : ''; };
      const cum = root.querySelector('#bdg-cumulative');
      // badInput: a type=number field holding '1,500' reports value '' (BUG-50 class)
      return JSON.stringify([amt ? amt.value : '', !!(amt && amt.validity && amt.validity.badInput),
        val('bdg-start'), val('bdg-end'), !!(cum && cum.checked)]);
    }
  },

  // -------------------------
  // TAGS VIEW
  // -------------------------
  TagsView: {
    render(state) {
      const tags = window.Store.getAllUniqueTags();
      // 1.2.2 (HG-14, docs/tags-page-plan.md): a row opens the edit sheet
      // (name + categories); History is one link inside it (openHistory).
      // 1.2.0 (UX-9): no prototype, so a tag named 'constructor' counts from 0
      const counts = Object.create(null);
      state.transactions.forEach(tx => {
        (Array.isArray(tx.tags) ? tx.tags : []).forEach(t => { counts[t] = (counts[t] || 0) + 1; });
      });
      // 1.2.0 (UX-9): each row names the categories the tag is linked to
      // (explicit ∪ derived).
      const catName = {};
      state.categories.forEach(c => { catName[c.id] = c.name; });
      let listHtml = tags.map(t => {
        const linkedNames = window.Store.getTagLinks(t).map(id => catName[id]).filter(Boolean);
        return `
        <div class="list-item touch-target" data-tag-open="${escapeAttr(t)}" role="button" tabindex="0" aria-haspopup="dialog" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
          <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
            <div class="list-item-icon" style="margin: 0; background: var(--bg-surface-sunken); border-radius: 8px;"><i data-lucide="hash"></i></div>
            <div style="min-width: 0;">
              <div class="list-item-title">#${escapeAttr(t)}</div>
              <div class="list-item-subtitle">${window.I18n.t('cat.txCount', { count: counts[t] || 0 })}</div>
              ${linkedNames.length ? `<div class="list-item-subtitle tags-linked-cats" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${linkedNames.map(n => esc(n)).join(', ')}</div>` : ''}
            </div>
          </div>
          <div style="color: var(--text-tertiary);">›</div>
        </div>
      `;
      }).join('');

      if (tags.length === 0) {
        listHtml = `
          <div style="text-align: center; padding: 40px 20px;">
            <div style="font-size: 3rem; margin-bottom: 16px;">🏷️</div>
            <h3 style="margin-bottom: 8px;">${window.I18n.t('tags.emptyTitle')}</h3>
            <p class="text-secondary" style="margin-bottom: 0;">${window.I18n.t('tags.emptyBody')}</p>
          </div>
        `;
      }

      return `
        <div class="container" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
            <h1 class="header-title" style="margin: 0;">${window.I18n.t('form.tags')}</h1>
            <div class="page-head-actions">
              <button type="button" id="tags-add" class="page-close" aria-haspopup="dialog" aria-label="${window.I18n.t('tags.add')}"><i data-lucide="plus" aria-hidden="true"></i></button>
              <a href="#settings" aria-label="${window.I18n.t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
            </div>
          </div>
          
          <div class="list-group">
            ${listHtml}
          </div>
        </div>
      `;
    },
    attachEvents(container) {
      window.StackdHydrateIcons();
      const add = container.querySelector && container.querySelector('#tags-add');
      if (add) add.addEventListener('click', () => window.Components.TagEditSheet.show({ tag: null }));
      container.querySelectorAll('[data-tag-open]').forEach(row => {
        const open = () => { if (row.dataset.tagOpen) window.Components.TagEditSheet.show({ tag: row.dataset.tagOpen }); };
        row.addEventListener('click', open);
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
        });
      });
    },

    // History filtered by the tag over all time (the sheet's "See N
    // transactions" link). A tag list is an all-time index, so the History
    // period must not hide older matches behind "This Month". 1.0.1 (BUG-04)
    // span the TAG's own rows, not every transaction (a far-future recurring
    // member of an unrelated series stretched the range by years).
    openHistory(tag) {
      if (!tag) return;
      const dates = window.Store.getState().transactions
        .filter(t => Array.isArray(t.tags) && t.tags.includes(tag))
        .map(t => t.date).filter(Boolean).sort();
      const todayStr = window.Store._todayYMD();
      const start = dates.length ? dates[0] : todayStr;
      const last = dates.length ? dates[dates.length - 1] : todayStr;
      const end = last > todayStr ? last : todayStr;
      // 1.2.2 (HG-10) through UPDATE_FILTERS, not a direct state write
      window.Store.dispatch('UPDATE_FILTERS', {
        page: 'history',
        filters: { period: { type: 'custom', value: '', start, end }, categories: [], types: [], accounts: [], tags: [tag] }
      });
      window.Router.navigate('#transactions');
    }
  },

  // -------------------------
  // TAG DETAIL VIEW
  // -------------------------
  // v0.85: TagDetailView was removed — Settings → Tags now opens History
  // filtered by the tag (all time), the same destination as the analytics
  // category→tag drilldown, with day grouping, swipe actions and selection
  // that the standalone list never had.

  // -------------------------
  // OTHERS VIEW (formerly Settings)
  // -------------------------
  OthersView: {
    // 1.2.2 (HG-7 P2, docs/smart-insights-plan.md §3.5): the tab bar order.
    // Home is locked first (it is also the start screen); every other tab
    // moves with Move up / Move down — the keyboard and assistive path, so
    // dragging stays optional (WCAG 2.5.7) — or by dragging its grip. After a
    // move, focus returns to the moved row's button and a polite live region
    // outside #router-view says where it went (4.1.3).
    _navFocus: null,

    _renderNavOrder() {
      const S = window.Store;
      const tabs = window.Components.BottomNav.TABS;
      const order = S.getNavOrder();
      const isDefault = order.join(',') === S.NAV_TABS.join(',');
      const rows = order.map((view, i) => {
        const tab = tabs[view];
        const name = window.I18n.t(tab.labelKey);
        return `
            <li class="nav-order-row" data-nav-view="${esc(view)}">
              <span class="nav-order-grip" aria-hidden="true"><i data-lucide="grip-vertical"></i></span>
              <span class="list-item-icon nav-order-icon" aria-hidden="true"><i data-lucide="${esc(tab.icon)}"></i></span>
              <span class="nav-order-text"><span class="list-item-title">${name}</span></span>
              <button type="button" class="nav-order-btn" data-nav-move="up" data-nav-view="${esc(view)}" aria-label="${window.I18n.t('navOrder.moveUp', { name: esc(name) })}"${i === 0 ? ' disabled' : ''}><i data-lucide="chevron-up"></i></button>
              <button type="button" class="nav-order-btn" data-nav-move="down" data-nav-view="${esc(view)}" aria-label="${window.I18n.t('navOrder.moveDown', { name: esc(name) })}"${i === order.length - 1 ? ' disabled' : ''}><i data-lucide="chevron-down"></i></button>
            </li>`;
      }).join('');
      return `
          <div class="section-title" id="nav-order-title">${window.I18n.t('navOrder.section')}</div>
          <div class="card card-elevated nav-order-card" style="margin-bottom: var(--space-6); padding: var(--space-2) var(--space-5);">
            <ol class="nav-order-list" id="nav-order-list" aria-labelledby="nav-order-title">
              <li class="nav-order-row nav-order-row--locked" data-nav-view="dashboard">
                <span class="nav-order-grip nav-order-grip--none" aria-hidden="true"></span>
                <span class="list-item-icon nav-order-icon" aria-hidden="true"><i data-lucide="home"></i></span>
                <span class="nav-order-text">
                  <span class="list-item-title">${window.I18n.t('nav.dashboard')}</span>
                  <span class="list-item-subtitle">${window.I18n.t('navOrder.homeLocked')}</span>
                </span>
                <span class="nav-order-lock" aria-hidden="true"><i data-lucide="lock"></i></span>
              </li>
              ${rows}
            </ol>
            ${isDefault ? '' : `<button type="button" class="nav-order-reset" id="btn-nav-order-reset">${window.I18n.t('navOrder.reset')}</button>`}
          </div>`;
    },

    // One move: the new order, the live-region message and where focus goes
    // once the view has re-rendered (attachEvents reads _navFocus).
    _moveNav(order, view, focusDir) {
      const S = window.Store;
      S.dispatch('SET_NAV_ORDER', order);
      const now = S.getNavOrder();
      const tab = window.Components.BottomNav.TABS[view];
      this._navFocus = { view, dir: focusDir };
      window.Components.Announcer.say(window.I18n.t('navOrder.moved', {
        name: window.I18n.t(tab.labelKey), pos: now.indexOf(view) + 2, total: now.length + 1
      }));
    },

    // 1.3.0 (PL-3, docs/privacy-currencies-plan.md §4): App lock, under the
    // Privacy card's two switches — only where it can work (the phone apps;
    // AppLock.available). While it is on: the biometrics switch (when the
    // phone has some enrolled), the lock delay and Change PIN. Every change
    // goes through window.AppLock, which asks for the PIN where it must.
    _renderAppLock() {
      const L = window.AppLock;
      if (!L || !L.available()) return '';
      const t = (k) => window.I18n.t(k);
      const cfg = L.config();
      const st = L.cachedStatus();
      const lead = (icon, labelId, title, desc) => `
              <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
                <div class="list-item-icon" style="margin: 0; flex-shrink: 0;" aria-hidden="true"><i data-lucide="${icon}"></i></div>
                <div style="min-width: 0;">
                  <div class="list-item-title" id="${labelId}">${title}</div>
                  ${desc ? `<div class="list-item-subtitle" id="${labelId}-desc" style="white-space: normal; line-height: 1.4;">${desc}</div>` : ''}
                </div>
              </div>`;
      const toggle = (id, labelId, on) => `
              <label class="toggle-switch" style="flex-shrink: 0;">
                <input type="checkbox" id="${id}" aria-labelledby="${labelId}" ${on ? 'checked' : ''}>
                <span class="slider"></span>
              </label>`;
      const chevron = '<i data-lucide="chevron-right" aria-hidden="true" style="color: var(--text-tertiary); width: 20px; height: 20px; flex-shrink: 0;"></i>';
      const more = !cfg.enabled ? '' : `
            ${st.enrolled ? `<div class="lock-row">${lead(L.bioIcon(st), 'label-app-lock-bio', t(L.bioLabelKey(st)), '')}${toggle('toggle-app-lock-bio', 'label-app-lock-bio', cfg.biometrics)}</div>` : ''}
            <button type="button" class="lock-row lock-row--button touch-target" id="btn-app-lock-delay" aria-haspopup="dialog">
              ${lead('timer', 'label-app-lock-delay', t('lock.after'), t('lock.after.' + cfg.delay))}${chevron}
            </button>
            <button type="button" class="lock-row lock-row--button touch-target" id="btn-app-lock-change">
              ${lead('key-round', 'label-app-lock-change', t('lock.changePin'), '')}${chevron}
            </button>
            <p class="lock-hint">${t('lock.widgetHint')}</p>`;
      return `
            <div class="lock-row lock-row--first">
              ${lead('lock', 'label-app-lock', t('lock.title'), t('lock.desc'))}${toggle('toggle-app-lock', 'label-app-lock', cfg.enabled)}
            </div>${more}`;
    },

    _attachAppLock(container) {
      const L = window.AppLock;
      if (!L || !L.available()) return;
      // A switch shows the outcome, not the tap: it goes back at once, and the
      // re-render that follows a real change sets it.
      const outcome = (id, run) => {
        const el = container.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', (e) => {
          const on = e.target.checked;
          e.target.checked = !on;
          run(on);
        });
      };
      outcome('toggle-app-lock', (on) => (on ? L.enable() : L.disable()));
      outcome('toggle-app-lock-bio', (on) => L.setBiometrics(on));
      const delayBtn = container.querySelector('#btn-app-lock-delay');
      if (delayBtn) {
        delayBtn.addEventListener('click', () => {
          window.Components.ListPicker.show({
            title: window.I18n.t('lock.after'),
            items: window.Store.APP_LOCK_DELAYS.map(d => ({ id: String(d), name: window.I18n.t('lock.after.' + d) })),
            selectedValue: String(L.config().delay),
            onSelect: (v) => window.Store.dispatch('SET_APP_LOCK', { delay: Number(v) })
          });
        });
      }
      const changeBtn = container.querySelector('#btn-app-lock-change');
      if (changeBtn) changeBtn.addEventListener('click', () => L.changePin());
      // biometrics enrolled in the phone's settings since the last look
      L.refreshStatus();
    },

    _attachNavOrder(container) {
      const list = container.querySelector('#nav-order-list');
      if (!list) return;
      window.Components.Announcer.ensure();
      const S = window.Store;

      list.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-nav-move]');
        if (!btn || btn.disabled) return;
        const order = S.getNavOrder();
        const view = btn.dataset.navView;
        const from = order.indexOf(view);
        const to = btn.dataset.navMove === 'up' ? from - 1 : from + 1;
        if (from === -1 || to < 0 || to >= order.length) return;
        [order[from], order[to]] = [order[to], order[from]];
        this._moveNav(order, view, btn.dataset.navMove);
      });

      const reset = container.querySelector('#btn-nav-order-reset');
      if (reset) {
        reset.addEventListener('click', () => {
          S.dispatch('SET_NAV_ORDER', S.NAV_TABS.slice());
          this._navFocus = { view: S.NAV_TABS[0], dir: 'down' };
          window.Components.Announcer.say(window.I18n.t('navOrder.resetDone'));
        });
      }

      // Back from a move: the moved row's button keeps the focus (the other
      // one when the row reached an end and this one is now disabled).
      if (this._navFocus) {
        const f = this._navFocus;
        this._navFocus = null;
        const pick = (dir) => list.querySelector(`button[data-nav-move="${dir}"][data-nav-view="${f.view}"]`);
        const other = f.dir === 'up' ? 'down' : 'up';
        const target = [pick(f.dir), pick(other)].find(b => b && !b.disabled);
        if (target) target.focus({ preventScroll: true });
      }

      // Drag by the grip (pointer events; the buttons above are the path for
      // everyone else). DOM-only until release, then one dispatch.
      list.addEventListener('pointerdown', (e) => {
        const grip = e.target.closest('.nav-order-grip:not(.nav-order-grip--none)');
        if (!grip || (e.button !== undefined && e.button !== 0)) return;
        const row = grip.closest('.nav-order-row');
        const rows = [...list.querySelectorAll('.nav-order-row:not(.nav-order-row--locked)')];
        const from = rows.indexOf(row);
        if (from === -1) return;
        e.preventDefault();
        const rects = rows.map(r => r.getBoundingClientRect());
        const pitch = rects.length > 1 ? rects[1].top - rects[0].top : rects[from].height;
        const startY = e.clientY;
        let to = from;
        if (grip.setPointerCapture) { try { grip.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ } }
        row.classList.add('is-dragging');
        list.classList.add('is-dragging');
        const onMove = (ev) => {
          const min = rects[0].top - rects[from].top;
          const max = rects[rects.length - 1].top - rects[from].top;
          const dy = Math.max(min, Math.min(max, ev.clientY - startY));
          row.style.transform = `translateY(${dy}px)`;
          const centre = rects[from].top + rects[from].height / 2 + dy;
          to = rects.filter((r, i) => i !== from && r.top + r.height / 2 < centre).length;
          rows.forEach((r, i) => {
            if (i === from) return;
            let shift = 0;
            if (from < to && i > from && i <= to) shift = -pitch;
            else if (from > to && i >= to && i < from) shift = pitch;
            r.style.transform = shift ? `translateY(${shift}px)` : '';
          });
        };
        const finish = (commit) => {
          grip.removeEventListener('pointermove', onMove);
          grip.removeEventListener('pointerup', onUp);
          grip.removeEventListener('pointercancel', onCancel);
          rows.forEach(r => { r.style.transform = ''; });
          row.classList.remove('is-dragging');
          list.classList.remove('is-dragging');
          if (!commit || to === from) return;
          const order = rows.map(r => r.dataset.navView);
          const [moved] = order.splice(from, 1);
          order.splice(to, 0, moved);
          this._moveNav(order, moved, to > from ? 'down' : 'up');
        };
        const onUp = () => finish(true);
        const onCancel = () => finish(false);
        grip.addEventListener('pointermove', onMove);
        grip.addEventListener('pointerup', onUp);
        grip.addEventListener('pointercancel', onCancel);
      });
    },

    // 1.2.2 (HG-12 P2, docs/account-order-plan.md D3): Manage accounts lists
    // the accounts in the user's order. Each row opens Edit Account; Move up
    // / Move down (the keyboard and assistive path, WCAG 2.5.7) and a grip
    // drag reorder them, like Settings → Tab bar. The sheet re-renders its
    // own list after a move (the view under it re-renders on the dispatch);
    // focus stays on the moved row's button and the live region says where
    // it went. The default account says so under its name (D2).
    _accountRowsHtml() {
      const S = window.Store;
      const t = (k, p) => window.I18n.t(k, p);
      const accs = S.orderedAccounts();
      const def = S.getState().defaultAccountId;
      return accs.map((acc, i) => `
              <li class="nav-order-row acc-order-row" data-acc-id="${escapeAttr(acc.id)}">
                <span class="nav-order-grip" aria-hidden="true"><i data-lucide="grip-vertical"></i></span>
                <button type="button" class="acc-order-open others-account-row" data-id="${escapeAttr(acc.id)}" aria-label="${t('others.editAccountAria', { name: esc(acc.name) })}">
                  <span class="account-icon"${acc.color ? ` style="color: ${escapeAttr(acc.color)};"` : ''} aria-hidden="true"><i data-lucide="${escapeAttr(acc.icon || 'wallet')}"></i></span>
                  <span class="nav-order-text">
                    <span class="list-item-title">${esc(acc.name)}</span>
                    ${acc.id === def ? `<span class="list-item-subtitle">${t('account.defaultTag')}</span>` : ''}
                  </span>
                </button>
                <button type="button" class="nav-order-btn" data-acc-move="up" data-acc-id="${escapeAttr(acc.id)}" aria-label="${t('navOrder.moveUp', { name: esc(acc.name) })}"${i === 0 ? ' disabled' : ''}><i data-lucide="chevron-up"></i></button>
                <button type="button" class="nav-order-btn" data-acc-move="down" data-acc-id="${escapeAttr(acc.id)}" aria-label="${t('navOrder.moveDown', { name: esc(acc.name) })}"${i === accs.length - 1 ? ' disabled' : ''}><i data-lucide="chevron-down"></i></button>
              </li>`).join('');
    },

    _showAccountsSheet() {
      const S = window.Store;
      const t = (k, p) => window.I18n.t(k, p);
      const has = S.getState().accounts.length > 0;
      window.Components.Modal.show({
        title: t('others.accounts'),
        content: `
              ${has
                ? `<p class="acc-order-hint">${t('account.orderHint')}</p>
                   <ol class="nav-order-list acc-order-list" id="acc-order-list" aria-label="${t('others.accounts')}">${this._accountRowsHtml()}</ol>`
                : `<p class="text-secondary text-center">${t('others.noAccounts')}</p>`}
              <button id="modal-btn-new-account" class="btn btn-primary" style="width: 100%; margin-top: var(--space-5);">${t('others.createNewAccount')}</button>
            `,
        saveText: t('common.done'),
        showCancel: false, // 1.0.1 (BUG-20): dismiss-only, no "Done / Cancel"
        onSave: (closeModal) => closeModal()
      });

      // Modal.show inserts the sheet synchronously: wire it at once (a 100 ms
      // wait left a dead moment where a quick tap on an arrow did nothing)
      {
        const innerBtn = document.getElementById('modal-btn-new-account');
        if (innerBtn) {
          innerBtn.addEventListener('click', () => {
            window.Components.Modal.hide();
            window.Router.navigate('#edit-account');
          });
        }
        const list = document.getElementById('acc-order-list');
        if (list) this._wireAccountOrder(list);
      }
    },

    _wireAccountOrder(list) {
      const S = window.Store;
      window.Components.Announcer.ensure();
      const ids = () => S.orderedAccounts().map(a => a.id);
      const nameOf = (id) => { const a = S.getState().accounts.find(x => x.id === id); return a ? a.name : ''; };
      const commit = (order, id, dir) => {
        S.dispatch('SET_ACCOUNT_ORDER', order);
        const now = ids();
        list.innerHTML = this._accountRowsHtml();
        if (window.StackdHydrateIcons) window.StackdHydrateIcons(list);
        const pick = (d) => Array.from(list.querySelectorAll(`button[data-acc-move="${d}"]`)).find(b => b.dataset.accId === id);
        const other = dir === 'up' ? 'down' : 'up';
        const target = [pick(dir), pick(other)].find(b => b && !b.disabled);
        if (target) target.focus({ preventScroll: true });
        window.Components.Announcer.say(window.I18n.t('navOrder.moved', { name: nameOf(id), pos: now.indexOf(id) + 1, total: now.length }));
      };

      list.addEventListener('click', (e) => {
        const move = e.target.closest('button[data-acc-move]');
        if (move) {
          if (move.disabled) return;
          const order = ids();
          const id = move.dataset.accId;
          const from = order.indexOf(id);
          const to = move.dataset.accMove === 'up' ? from - 1 : from + 1;
          if (from === -1 || to < 0 || to >= order.length) return;
          [order[from], order[to]] = [order[to], order[from]];
          commit(order, id, move.dataset.accMove);
          return;
        }
        const open = e.target.closest('.acc-order-open');
        if (open) {
          window.Components.Modal.hide();
          window.Router.navigate(`#edit-account?id=${open.dataset.id}`);
        }
      });

      // Drag by the grip (pointer events), DOM-only until release, then one
      // dispatch — the Tab bar's gesture.
      list.addEventListener('pointerdown', (e) => {
        const grip = e.target.closest('.nav-order-grip');
        if (!grip || (e.button !== undefined && e.button !== 0)) return;
        const row = grip.closest('.acc-order-row');
        const rows = Array.from(list.querySelectorAll('.acc-order-row'));
        const from = rows.indexOf(row);
        if (from === -1) return;
        e.preventDefault();
        const rects = rows.map(r => r.getBoundingClientRect());
        const pitch = rects.length > 1 ? rects[1].top - rects[0].top : rects[from].height;
        const startY = e.clientY;
        let to = from;
        if (grip.setPointerCapture) { try { grip.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ } }
        row.classList.add('is-dragging');
        list.classList.add('is-dragging');
        const onMove = (ev) => {
          const min = rects[0].top - rects[from].top;
          const max = rects[rects.length - 1].top - rects[from].top;
          const dy = Math.max(min, Math.min(max, ev.clientY - startY));
          row.style.transform = `translateY(${dy}px)`;
          const centre = rects[from].top + rects[from].height / 2 + dy;
          to = rects.filter((r, i) => i !== from && r.top + r.height / 2 < centre).length;
          rows.forEach((r, i) => {
            if (i === from) return;
            let shift = 0;
            if (from < to && i > from && i <= to) shift = -pitch;
            else if (from > to && i >= to && i < from) shift = pitch;
            r.style.transform = shift ? `translateY(${shift}px)` : '';
          });
        };
        const finish = (ok) => {
          grip.removeEventListener('pointermove', onMove);
          grip.removeEventListener('pointerup', onUp);
          grip.removeEventListener('pointercancel', onCancel);
          rows.forEach(r => { r.style.transform = ''; });
          row.classList.remove('is-dragging');
          list.classList.remove('is-dragging');
          if (!ok || to === from) return;
          const order = rows.map(r => r.dataset.accId);
          const [moved] = order.splice(from, 1);
          order.splice(to, 0, moved);
          commit(order, moved, to > from ? 'down' : 'up');
        };
        const onUp = () => finish(true);
        const onCancel = () => finish(false);
        grip.addEventListener('pointermove', onMove);
        grip.addEventListener('pointerup', onUp);
        grip.addEventListener('pointercancel', onCancel);
      });
    },

    render(state) {
      return `
        <div class="container" style="padding-bottom: 100px;">
          <h1 class="header-title" style="margin-top: var(--space-4); margin-bottom: var(--space-8);">${window.I18n.t('others.title')}</h1>

          <div class="section-title">${window.I18n.t('others.manage')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5);">
            <div id="btn-manage-accounts" class="touch-target" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer; border-bottom: 1px solid var(--border-color); padding-bottom: var(--space-4); margin-bottom: var(--space-4); width: 100%;" tabindex="0" role="button" aria-label="${window.I18n.t('others.manageAccountsAria')}">
              <div style="display: flex; align-items: center; gap: var(--space-3);">
                <div class="list-item-icon" style="margin: 0;"><i data-lucide="landmark"></i></div>
                <div>
                  <div class="list-item-title">${window.I18n.t('others.accounts')}</div>
                  <div class="list-item-subtitle">${window.I18n.t('others.accountCount', { count: state.accounts.length })}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px;"></i>
            </div>
            
            <a href="#categories" style="display: flex; align-items: center; justify-content: space-between; text-decoration: none;">
              <div style="display: flex; align-items: center; gap: var(--space-3);">
                <div class="list-item-icon" style="margin: 0;"><i data-lucide="tag"></i></div>
                <div>
                  <div class="list-item-title">${window.I18n.t('others.categories')}</div>
                  <div class="list-item-subtitle">${window.I18n.t('others.categoryCount', { count: window.Store.pickableCategories(state.categories).length })}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px;"></i>
            </a>
            
            <a href="#tags" style="display: flex; align-items: center; justify-content: space-between; text-decoration: none; border-top: 1px solid var(--border-color); padding-top: var(--space-4); margin-top: var(--space-4);">
              <div style="display: flex; align-items: center; gap: var(--space-3);">
                <div class="list-item-icon" style="margin: 0;"><i data-lucide="hash"></i></div>
                <div>
                  <div class="list-item-title">${window.I18n.t('form.tags')}</div>
                  <div class="list-item-subtitle">${window.I18n.t('others.tagCount', { count: window.Store.getAllUniqueTags().length })}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px;"></i>
            </a>
          </div>

          <!-- v1.13 Stack'd Pro (docs/pro-unlock.md): the in-app purchases
               entry — the one-time unlock and the Bank Connect subscription
               on one screen. Subtitle = current plan. -->
          <div class="section-title">${window.I18n.t('others.purchases')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5);">
            <a href="#purchases" id="btn-open-purchases" style="display: flex; align-items: center; justify-content: space-between; text-decoration: none;">
              <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
                <div class="list-item-icon" style="margin: 0; flex-shrink: 0;"><i data-lucide="${window.Pro && window.Pro.isActive(state) ? 'badge-check' : 'sparkles'}"></i></div>
                <div style="min-width: 0;">
                  <div class="list-item-title">${window.I18n.t('others.purchases')}</div>
                  <div class="list-item-subtitle" id="purchases-settings-subtitle" style="white-space: normal; line-height: 1.4;">${window.Pro && window.Pro.isActive(state) ? window.I18n.t('others.purchasesPro') : window.I18n.t('others.purchasesFree', { count: window.Pro ? window.Pro.FREE_ACCOUNT_LIMIT : 2 })}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px; flex-shrink: 0;"></i>
            </a>
          </div>

          <div class="section-title">${window.I18n.t('others.regionSetting')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5);">
            <div id="btn-open-currency" class="touch-target" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer; border-bottom: 1px solid var(--border-color); padding-bottom: var(--space-4); margin-bottom: var(--space-4); width: 100%;" tabindex="0" role="button" aria-label="${window.I18n.t('others.chooseCurrencyAria')}">
              <div style="display: flex; align-items: center; gap: var(--space-3);">
                <div class="list-item-icon" style="margin: 0;"><i data-lucide="coins"></i></div>
                <div>
                  <div class="list-item-title">${window.I18n.t('others.currency')}</div>
                  <div class="list-item-subtitle" id="current-currency-display">${esc(window.Store.currencyLabel(state.currency || 'USD'))}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px;"></i>
            </div>
            
            <div id="btn-open-language" class="touch-target" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer; width: 100%;" tabindex="0" role="button" aria-label="${window.I18n.t('others.chooseLanguageAria')}">
              <div style="display: flex; align-items: center; gap: var(--space-3);">
                <div class="list-item-icon" style="margin: 0;"><i data-lucide="globe"></i></div>
                <div>
                  <div class="list-item-title">${window.I18n.t('others.language')}</div>
                  <div class="list-item-subtitle" id="current-language-display">${(window.I18n.LANGUAGES.find(l => l.code === state.language) || { label: 'English' }).label}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px;"></i>
            </div>
          </div>

          <div class="section-title">${window.I18n.t('others.dataVisualization')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5);">
            <!-- 1.2.2 (HG-10 P4) the History sort row left Settings: it wrote
                 historySortOrder, which History never read. The order lives
                 at the top of History's Filter and sort sheet. -->
            <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
              <div style="display: flex; align-items: center; gap: var(--space-3);">
                <div class="list-item-icon" style="margin: 0;" aria-hidden="true"><i data-lucide="clock"></i></div>
                <div>
                  <div class="list-item-title" id="label-enable-time-input">${window.I18n.t('others.enableTimeInput')}</div>
                  <div class="list-item-subtitle">${window.I18n.t('others.enableTimeInputDesc')}</div>
                </div>
              </div>
              <label class="toggle-switch">
                <input type="checkbox" id="toggle-enable-time-input" ${state.enableTimeInput ? 'checked' : ''} aria-labelledby="label-enable-time-input">
                <span class="slider"></span>
              </label>
            </div>
          </div>

          <div class="section-title">${window.I18n.t('others.appearance')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5);">
            <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; flex-wrap: wrap; row-gap: var(--space-2);">
              <div style="display: flex; align-items: center; gap: var(--space-3);">
                <div class="list-item-icon" style="margin: 0;" aria-hidden="true"><i data-lucide="sun-moon"></i></div>
                <div>
                  <div class="list-item-title" id="label-theme-mode">${window.I18n.t('others.themePreference')}</div>
                  <div class="list-item-subtitle" id="current-theme-subtitle">${state.theme === 'light' ? window.I18n.t('others.themeLightActive') : (state.theme === 'dark' ? window.I18n.t('others.themeDarkActive') : window.I18n.t('others.themeSystemActive', { mode: window.I18n.t(state.activeTheme === 'dark' ? 'others.themeDark' : 'others.themeLight') }))}</div>
                </div>
              </div>
              <div style="display: flex; background: var(--bg-surface-sunken); border-radius: 20px; padding: 2px;" role="group" aria-labelledby="label-theme-mode">
                <button id="btn-theme-light" class="btn hit-target" style="width: auto; white-space: nowrap; padding: 4px 12px; font-size: 11px; min-height: 0; height: 28px; border-radius: 18px; ${state.theme === 'light' ? 'background: var(--color-accent); color: var(--text-on-accent);' : 'background: transparent; color: var(--text-secondary);'}" aria-pressed="${state.theme === 'light'}">${window.I18n.t('others.themeLight')}</button>
                <button id="btn-theme-dark" class="btn hit-target" style="width: auto; white-space: nowrap; padding: 4px 12px; font-size: 11px; min-height: 0; height: 28px; border-radius: 18px; ${state.theme === 'dark' ? 'background: var(--color-accent); color: var(--text-on-accent);' : 'background: transparent; color: var(--text-secondary);'}" aria-pressed="${state.theme === 'dark'}">${window.I18n.t('others.themeDark')}</button>
                <button id="btn-theme-system" class="btn hit-target" style="width: auto; white-space: nowrap; padding: 4px 12px; font-size: 11px; min-height: 0; height: 28px; border-radius: 18px; ${(!state.theme || state.theme === 'system') ? 'background: var(--color-accent); color: var(--text-on-accent);' : 'background: transparent; color: var(--text-secondary);'}" aria-pressed="${!state.theme || state.theme === 'system'}">${window.I18n.t('others.themeSystem')}</button>
              </div>
            </div>
          </div>

          ${this._renderNavOrder()}

          <!-- 1.2.2 (HG-4): hidden balances on Home, and shake to flip them -->
          <div class="section-title">${window.I18n.t('privacy.section')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5);">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); width: 100%; border-bottom: 1px solid var(--border-color); padding-bottom: var(--space-4); margin-bottom: var(--space-4);">
              <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
                <div class="list-item-icon" style="margin: 0; flex-shrink: 0;" aria-hidden="true"><i data-lucide="eye-off"></i></div>
                <div style="min-width: 0;">
                  <div class="list-item-title" id="label-hide-balances">${window.I18n.t('privacy.hideBalances')}</div>
                  <div class="list-item-subtitle" style="white-space: normal; line-height: 1.4;">${window.I18n.t('privacy.hideBalancesDesc')}</div>
                </div>
              </div>
              <label class="toggle-switch" style="flex-shrink: 0;">
                <input type="checkbox" id="toggle-hide-balances" aria-labelledby="label-hide-balances" ${window.Store.getPrivacy().hide ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); width: 100%;">
              <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
                <div class="list-item-icon" style="margin: 0; flex-shrink: 0;" aria-hidden="true"><i data-lucide="vibrate"></i></div>
                <div style="min-width: 0;">
                  <div class="list-item-title" id="label-shake-to-hide">${window.I18n.t('privacy.shakeToHide')}</div>
                  <div class="list-item-subtitle" style="white-space: normal; line-height: 1.4;">${window.I18n.t('privacy.shakeToHideDesc')}</div>
                </div>
              </div>
              <label class="toggle-switch" style="flex-shrink: 0;">
                <input type="checkbox" id="toggle-shake-to-hide" aria-labelledby="label-shake-to-hide" ${window.Store.getPrivacy().shake ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>
            ${this._renderAppLock()}
          </div>

          <!-- 1.1.0 (IE-5, docs/import-export-plan.md §3a): one Data card —
               Online banking (when enabled), Import and export (a sheet:
               Import file / Export file), Backup (the six Stack'd backup
               files and their restore) and Import rules. -->
          <div class="section-title">${window.I18n.t('others.data')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5);">
            ${(window.BankConnect && window.BankConnect.featureEnabled()) ? `
            <div id="btn-open-bank-connect" class="touch-target" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer; border-bottom: 1px solid var(--border-color); padding-bottom: var(--space-4); margin-bottom: var(--space-4); width: 100%;" tabindex="0" role="button" aria-label="${window.I18n.t('bank.title')}">
              <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
                <div class="list-item-icon" style="margin: 0; flex-shrink: 0;"><i data-lucide="landmark"></i></div>
                <div style="min-width: 0;">
                  <div class="list-item-title">${window.I18n.t('bank.title')}</div>
                  <div class="list-item-subtitle" id="bank-settings-subtitle" style="white-space: normal; line-height: 1.4;">${window.BankConnect ? window.BankConnect.settingsSubtitle(state) : window.I18n.t('bank.settingsDesc')}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px; flex-shrink: 0;"></i>
            </div>` : ''}
            ${[
              ['btn-open-import-export', 'arrow-up-down', 'others.importExport', 'others.importExportDesc'],
              ['btn-open-backup', 'shield-check', 'others.backup', 'others.backupDesc'],
              ['btn-import-rules', 'list', 'bankImport.rulesManage', 'others.importRulesDesc']
            ].map(([id, icon, title, sub], i, all) => `
            <div id="${id}" class="touch-target" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer; width: 100%;${i < all.length - 1 ? ' border-bottom: 1px solid var(--border-color); padding-bottom: var(--space-4); margin-bottom: var(--space-4);' : ''}" tabindex="0" role="button" aria-label="${escapeAttr(window.I18n.t(title))}">
              <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
                <div class="list-item-icon" style="margin: 0; flex-shrink: 0;"><i data-lucide="${icon}"></i></div>
                <div style="min-width: 0;">
                  <div class="list-item-title">${window.I18n.t(title)}</div>
                  <div class="list-item-subtitle" style="white-space: normal; line-height: 1.4;">${window.I18n.t(sub)}</div>
                </div>
              </div>
              <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px; flex-shrink: 0;"></i>
            </div>`).join('')}
          </div>

          <div class="section-title">${window.I18n.t('others.support')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-8); padding: var(--space-4) var(--space-5);">
            <div class="list-group">
              <div class="list-item" id="btn-open-faq" style="cursor: pointer;" tabindex="0" role="button" aria-label="${window.I18n.t('others.openFaqAria')}">
                <div class="list-item-content"><div class="list-item-title">${window.I18n.t('others.faq')}</div></div>
                <div style="color: var(--text-tertiary); font-size: var(--text-sm);">›</div>
              </div>
              <div class="list-item" id="btn-open-manual" style="cursor: pointer;" tabindex="0" role="button" aria-label="${window.I18n.t('others.openManualAria')}">
                <div class="list-item-content"><div class="list-item-title">${window.I18n.t('others.userManual')}</div></div>
                <div style="color: var(--text-tertiary); font-size: var(--text-sm);">›</div>
              </div>
              <div class="list-item" id="btn-send-feedback" style="cursor: pointer;" tabindex="0" role="button">
                <div class="list-item-content"><div class="list-item-title" style="color: var(--color-accent);">${window.I18n.t('others.sendFeedback')}</div></div>
                <div style="color: var(--text-tertiary); font-size: var(--text-sm);">›</div>
              </div>
              ${window.Views._storeUrl() ? `
              <div class="list-item" id="btn-rate-app" style="cursor: pointer;" tabindex="0" role="button">
                <div class="list-item-content"><div class="list-item-title" style="color: var(--color-accent);">${window.I18n.t('others.rateApp')}</div></div>
                <div style="color: var(--text-tertiary); font-size: var(--text-sm);">›</div>
              </div>` : ''}
              <div class="list-item" id="btn-open-terms" style="cursor: pointer;" tabindex="0" role="button" aria-label="${window.I18n.t('others.openTermsAria')}">
                <div class="list-item-content"><div class="list-item-title">${window.I18n.t('others.terms')}</div></div>
                <div style="color: var(--text-tertiary); font-size: var(--text-sm);">›</div>
              </div>
              <div class="list-item" id="btn-open-privacy" style="cursor: pointer;" tabindex="0" role="button">
                <div class="list-item-content"><div class="list-item-title">${window.I18n.t('others.privacyPolicy')}</div></div>
                <div style="color: var(--text-tertiary); font-size: var(--text-sm);">›</div>
              </div>
            </div>
          </div>
          
          <div class="section-title" style="color: var(--color-expense);">${window.I18n.t('others.dangerZone')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-8); padding: var(--space-4) var(--space-5); border: 1px solid rgba(239, 68, 68, 0.3);">
            <div id="btn-factory-reset" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;">
              <div style="display: flex; align-items: center; gap: var(--space-3);">
                <div class="list-item-icon" style="margin: 0; background: var(--color-expense-bg); color: var(--color-expense);"><i data-lucide="alert-triangle"></i></div>
                <div>
                  <div class="list-item-title" style="color: var(--color-expense); font-weight: 600;">${window.I18n.t('others.factoryReset')}</div>
                  <div class="list-item-subtitle text-secondary">${window.I18n.t('others.factoryResetDesc')}</div>
                </div>
              </div>
            </div>
          </div>

          <!-- v0.96: visible build marker. A stale synced web bundle inside
               the native shell (the b7afd6e failure mode, hit again today) is
               now detectable at a glance — document.title is the version
               source of truth (index.html <title>), so this never drifts. -->
          <p style="text-align: center; color: var(--text-tertiary); font-size: 0.72rem; margin: 0 0 var(--space-4);">${document.title}</p>

        </div>`;
    },
    attachEvents(container, state) {
      window.StackdHydrateIcons();
      // v1.05: Online banking hub entry
      const bankBtn = document.getElementById('btn-open-bank-connect');
      if (bankBtn) {
        const openBank = () => window.Router.navigate('#bank-connect');
        bankBtn.addEventListener('click', openBank);
        bankBtn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBank(); } });
      }
      const faqBtn = document.getElementById('btn-open-faq');
      if (faqBtn) {
        const openFaq = () => window.Components.FaqModal.show();
        faqBtn.addEventListener('click', openFaq);
        faqBtn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFaq(); } });
      }
      const manualBtn = document.getElementById('btn-open-manual');
      if (manualBtn) {
        const openManual = () => window.Components.ManualModal.show();
        manualBtn.addEventListener('click', openManual);
        manualBtn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openManual(); } });
      }
      const termsBtn = document.getElementById('btn-open-terms');
      if (termsBtn) {
        const openTerms = () => window.Components.TermsModal.show();
        termsBtn.addEventListener('click', openTerms);
        termsBtn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTerms(); } });
      }
      // v1.14: the privacy policy is reachable by name, not only inside a
      // sheet labelled "Terms and Conditions" (Apple 5.1.1(i) wants it
      // accessible in the app; reviewers look for the words).
      const privacyBtn = document.getElementById('btn-open-privacy');
      if (privacyBtn) {
        const openPrivacy = () => window.Components.TermsModal.show({ section: 'privacy' });
        privacyBtn.addEventListener('click', openPrivacy);
        privacyBtn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPrivacy(); } });
      }
      // v0.89 P8d: these two were inline onclick="alert('…')" with the message
      // baked into the attribute, which no amount of escaping makes safe to
      // interpolate a translation into. Wired here instead.
      // v1.14: they were still alert() placeholders — one of them literally
      // said "App Store rating flow coming soon", which is the kind of
      // unfinished content store review rejects. Feedback now opens a
      // prefilled mail draft (counts only, never the data itself) and Rate
      // opens the store page; the Rate row is not rendered at all when there
      // is no store URL for the platform.
      const feedbackBtn = document.getElementById('btn-send-feedback');
      if (feedbackBtn) {
        feedbackBtn.addEventListener('click', () => window.Views._openFeedbackMail(window.Store.getState()));
      }
      const rateBtn = document.getElementById('btn-rate-app');
      if (rateBtn) {
        rateBtn.addEventListener('click', () => {
          const url = window.Views._storeUrl();
          if (url) window.Views._openExternal(url);
        });
      }
      // 1.1.0 (IE-5): the Data card's rows. The six backup files and their
      // restore moved to #backup (BackupView); import rules stay here.
      const rowAction = (id, run) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('click', run);
        el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } });
      };
      rowAction('btn-open-import-export', () => window.Components.ImportExportSheet.show());
      rowAction('btn-open-backup', () => window.Router.navigate('#backup'));
      rowAction('btn-import-rules', () => window.Components.ImportRulesModal.show()); // v1.01

      this._attachNavOrder(container); // 1.2.2 (HG-7 P2): Tab bar
      this._attachAppLock(container); // 1.3.0 (PL-3)

      // 1.2.2 (HG-4): Privacy. Turning Shake to hide on asks iOS for motion
      // access from this tap; a refusal turns it back off and says why.
      const toggleHide = document.getElementById('toggle-hide-balances');
      if (toggleHide) {
        toggleHide.addEventListener('change', (e) => window.Store.dispatch('SET_PRIVACY', { hide: e.target.checked }));
      }
      const toggleShake = document.getElementById('toggle-shake-to-hide');
      if (toggleShake) {
        toggleShake.addEventListener('change', async (e) => {
          const on = e.target.checked;
          const P = window.Components.PrivacyShake;
          if (!on) {
            P.disarmPermission(); // 1.3.0 (PL-1): nothing left to ask for
            window.Store.dispatch('SET_PRIVACY', { shake: false });
            return;
          }
          const answer = await P.requestPermission();
          if (answer === 'denied') {
            e.target.checked = false;
            window.Components.NoticeSheet.show({ id: 'motion-denied-sheet', title: window.I18n.t('privacy.shakeToHide'), body: window.I18n.t('privacy.motionDenied') });
            return;
          }
          window.Store.dispatch('SET_PRIVACY', { shake: true });
        });
      }

      const toggleTimeInput = document.getElementById('toggle-enable-time-input');
      if (toggleTimeInput) {
        toggleTimeInput.addEventListener('change', (e) => {
          window.Store.dispatch('SET_ENABLE_TIME_INPUT', e.target.checked);
        });
      }

      const btnThemeSystem = document.getElementById('btn-theme-system');
      const btnThemeLight = document.getElementById('btn-theme-light');
      const btnThemeDark = document.getElementById('btn-theme-dark');
      if (btnThemeSystem) {
        btnThemeSystem.addEventListener('click', () => window.Store.dispatch('SET_THEME', 'system'));
      }
      if (btnThemeLight) {
        btnThemeLight.addEventListener('click', () => window.Store.dispatch('SET_THEME', 'light'));
      }
      if (btnThemeDark) {
        btnThemeDark.addEventListener('click', () => window.Store.dispatch('SET_THEME', 'dark'));
      }

      // Currency picker
      const btnCurrency = document.getElementById('btn-open-currency');
      if (btnCurrency) {
        // 1.0.1 (BUG-01): two-step picker. A tap (or Enter/Space) only
        // SELECTS; Done continues; Cancel / backdrop / swipe / Back abort with
        // nothing applied. A switch that would leave accounts out of totals
        // goes through Components.CurrencySwitchConfirm (impact + relabel).
        // 1.3.0 (PL-2): every currency, searchable (Components.CurrencyPicker).
        const openCurrencyPicker = () => {
          const current = window.Store.getState().currency || 'USD';
          window.Components.CurrencyPicker.show({
            selected: current,
            onDone: (selected, close) => {
              const impact = window.Store.currencySwitchImpact(selected);
              if (impact.excluded === 0) {
                // No account would drop out of totals: nothing to confirm.
                window.Store.dispatch('SET_CURRENCY', selected);
                close();
                return;
              }
              // Hand off WITHOUT close(): Modal.show replaces #active-modal
              // synchronously, and close() would hide the confirm sheet.
              window.Components.CurrencySwitchConfirm.show({ prev: current, next: selected, impact });
            }
          });
        };
        btnCurrency.addEventListener('click', openCurrencyPicker);
        btnCurrency.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCurrencyPicker(); } });
      }

      // Language picker
      const btnLanguage = document.getElementById('btn-open-language');
      if (btnLanguage) {
        const LANGUAGES = window.I18n.LANGUAGES; // v0.86 P8a: en/fr/it/es/pt
        const openLanguagePicker = () => {
          const current = window.Store.getState().language || 'en';
          const optionsHtml = LANGUAGES.map(l => `
            <div class="language-opt list-item" data-code="${l.code}" style="cursor: pointer; display: flex; align-items: center; gap: 16px; padding: 14px var(--space-4); border-bottom: 1px solid var(--bg-surface-sunken);" tabindex="0" role="button">
              <span style="font-size: 1.4rem; width: 32px; text-align: center; flex-shrink: 0; display: flex; align-items: center; justify-content: center;"><i data-lucide="globe" style="width: 24px; height: 24px;"></i></span>
              <span style="flex: 1; font-weight: ${l.code === current ? '700' : '400'}; color: ${l.code === current ? 'var(--text-primary)' : 'var(--text-secondary)'}">${l.label}</span>
              ${l.code === current ? '<span style="color: var(--color-accent); font-size: 1.1rem;">✓</span>' : ''}
            </div>
          `).join('');
          window.Components.Modal.show({
            title: window.I18n.t('others.chooseLanguage'),
            content: `<div>${optionsHtml}</div>`,
            saveText: window.I18n.t('common.done'),
            showCancel: false, // 1.0.1 (BUG-20): dismiss-only, no "Done / Cancel"
            onSave: (close) => close()
          });
          setTimeout(() => {
            document.querySelectorAll('.language-opt').forEach(opt => {
              opt.addEventListener('click', () => {
                window.Store.dispatch('SET_LANGUAGE', opt.dataset.code);
                window.Components.Modal.hide();
              });
            });
          }, 50);
        };
        btnLanguage.addEventListener('click', openLanguagePicker);
        btnLanguage.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLanguagePicker(); } });
      }

      
      // Manage Accounts — navigate to EditAccountView for each account row
      const btnManageAccounts = document.getElementById('btn-manage-accounts');
      if (btnManageAccounts) {
        btnManageAccounts.addEventListener('click', () => this._showAccountsSheet());
      }
      
      // Factory Reset
      const btnReset = document.getElementById('btn-factory-reset');
      if (btnReset) {
        btnReset.addEventListener('click', () => {
          window.Components.Modal.show({
            title: window.I18n.t('others.factoryResetTitle'),
            content: `<p style="color: var(--color-expense); font-weight: 500;">${window.I18n.t('others.factoryResetWarning')}</p>`,
            saveText: window.I18n.t('others.keepData'),
            showDelete: true,
            onSave: (closeModal) => closeModal(),
            onDelete: (closeModal) => {
              // v1.08 B4 (§3.11): revoke every bank connection at the broker,
              // best effort, before the slices are wiped and the page reloads.
              if (window.BankConnect) window.BankConnect.revokeAll(window.Store.getState(), true).catch(() => {});
              const reset = window.Store.dispatch('RESET_APP');
              closeModal();
              // 1.0.2 (BUG-34): a reset that did not fit leaves the storage sheet up
              if (reset !== false) window.location.reload();
            }
          });
        });
      }
    }
  }
});

// -------------------------
// BACKUP VIEW (1.1.0 IE-5, 1.2.0 UX-11)
// -------------------------
// docs/import-export-plan.md §3b: the six Stack'd backup files (ids kept
// from Settings) and their one-tap restore, wired exactly as Settings did.
// A ledger or QIF file picked here is never written unreviewed (§6a).
// 1.2.0 (UX-11, docs/ux-review-1.2-plan.md §E.3): the page now opens with
// the one-file backup — the automatic-backup toggle (native only: the web
// build can only download) and "Back up now" — then the log of recent
// backups and restores (native rows restore or share the file in the
// device's backup folder), the restore card (bundles and the six CSVs
// alike) and the six individual exports. StackdBackup is reached at event
// time only and the page renders without it (unit chains that skip it).
Object.assign(window.Views, {
  BackupView: {
    render(state) {
      const t = (k, p) => window.I18n.t(k, p);
      const V = window.Views;
      const S = window.Store;
      const B = window.StackdBackup;
      const native = !!(B && typeof B.isNative === 'function' && B.isNative());
      const prefs = S.getBackupPrefs();
      const target = B && typeof B.target === 'function' ? B.target() : 'download';
      const last = prefs.lastAutoAt
        ? t('backup.lastAt', { when: esc(V._fmtBackupTime(prefs.lastAutoAt)) })
        : t('backup.never');
      const btn = (id, key) => `<button class="btn btn-secondary" id="${id}">${t(key)}</button>`;
      const log = Array.isArray(state.backupLog) ? state.backupLog : [];
      const rows = log.map(raw => V._backupLogRow(S.normalizeBackupLogEntry(raw))).join('');
      return `
        <div class="container" style="padding-bottom: 100px;" id="backup-view">
          <a href="#settings" data-router-leave class="touch-target" style="display: inline-flex; align-items: center; gap: 4px; color: var(--text-secondary); text-decoration: none; font-size: var(--text-sm); margin-bottom: var(--space-2); margin-top: var(--space-2);" aria-label="${escapeAttr(t('others.title'))}"><i data-lucide="chevron-left" style="width: 16px; height: 16px;"></i> ${t('others.title')}</a>
          <h1 class="page-header-title" style="margin-bottom: var(--space-4);">${t('backup.title')}</h1>

          <div class="section-title">${t('backup.createTitle')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-5);">
            <p style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-4); line-height: 1.6;">${t('backup.autoDesc')}</p>
            ${native ? `
            <div id="backup-auto-row" style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-4);">
              <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
                <div class="list-item-icon" id="backup-target-icon" data-target="${target}" style="margin: 0; flex-shrink: 0;" aria-hidden="true"><i data-lucide="${V._backupTargetIcon(target)}"></i></div>
                <div style="min-width: 0;">
                  <div class="list-item-title" id="label-backup-daily">${t('backup.auto')}</div>
                  <div class="list-item-subtitle" id="backup-auto-subtitle" style="white-space: normal; line-height: 1.4;"><span id="backup-target-label">${t('backup.target.' + target)}</span> · ${last}</div>
                </div>
              </div>
              <label class="toggle-switch" style="flex-shrink: 0;">
                <input type="checkbox" id="toggle-backup-daily" ${prefs.daily ? 'checked' : ''} aria-labelledby="label-backup-daily">
                <span class="slider"></span>
              </label>
            </div>` : ''}
            <button class="btn btn-primary" id="btn-backup-now" style="width: 100%;">${t('backup.now')}</button>
          </div>

          <div class="section-title">${t('backup.logTitle')}</div>
          <div class="card card-elevated" id="backup-log" style="margin-bottom: var(--space-6); padding: var(--space-2) var(--space-5);">
            ${rows || `<p class="list-item-subtitle" id="backup-log-empty" style="white-space: normal; line-height: 1.5; padding: var(--space-3) 0;">${t('backup.logEmpty')}</p>`}
          </div>
${native ? `
          <div class="section-title">${t('backup.savedTitle')}</div>
          <div class="card card-elevated" id="backup-files" style="margin-bottom: var(--space-6); padding: var(--space-2) var(--space-5);">${V._backupFilesHtml(B._files)}</div>
` : ''}

          <div class="section-title">${t('backup.restoreTitle')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-5);">
            <p style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-4); line-height: 1.6;">${t('backup.restoreDesc')}</p>
            <input type="file" id="import-csv-file" accept=".json,application/json,.csv,.xml,.940,.mt940,.sta,.txt" style="display: none;">
            <button class="btn btn-primary" id="btn-import-csv" style="width: 100%;">${t('backup.restoreBtn')}</button>
          </div>

          <div class="section-title">${t('backup.filesTitle')}</div>
          <div class="card card-elevated" style="margin-bottom: var(--space-6); padding: var(--space-5);">
            <p style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-4); line-height: 1.6;">${t('backup.filesDesc')}</p>
            <div style="display: flex; flex-direction: column; gap: var(--space-3);">
              ${btn('btn-export-accounts', 'others.exportAccounts')}
              ${btn('btn-export-categories', 'others.exportCategories')}
              ${btn('btn-export-transactions', 'others.exportTransactions')}
              ${btn('btn-export-loans', 'others.exportLoans')}
              ${btn('btn-export-budgets', 'others.exportBudgets')}
              ${btn('btn-export-rules', 'bankImport.exportRules')}
            </div>
          </div>
        </div>`;
    },
    attachEvents(container, state) {
      window.StackdHydrateIcons(container);
      const E = window.StackdExport;
      const V = window.Views;
      const B = window.StackdBackup;
      [['btn-export-accounts', 'exportAccounts'], ['btn-export-categories', 'exportCategories'],
        ['btn-export-transactions', 'exportTransactions'], ['btn-export-loans', 'exportLoans'],
        ['btn-export-budgets', 'exportBudgets'], ['btn-export-rules', 'exportImportRules']].forEach(([id, fn]) => {
        const b = document.getElementById(id);
        if (b) b.addEventListener('click', () => E[fn](state));
      });
      V._bindRestoreFile(state);
      // 1.2.0 (UX-11)
      const toggle = container.querySelector('#toggle-backup-daily');
      if (toggle) {
        toggle.addEventListener('change', () => {
          const on = toggle.checked;
          window.Store.dispatch('SET_BACKUP_PREFS', { daily: on });
          // switched on with no backup today: take one now (the guards apply)
          if (on && B && typeof B.maybeDaily === 'function') B.maybeDaily();
        });
      }
      const now = container.querySelector('#btn-backup-now');
      if (now) now.addEventListener('click', () => V._backupNow(now));
      // The destination the page rendered is the best sync guess; the plugin
      // answers whether iCloud Drive is really there (not signed in → device).
      // Review fix (UX-11): the icon follows the label, and the saved files
      // are the folder's own listing (listAll) once the target is known.
      if (B && typeof B.probe === 'function' && B.isNative()) {
        B.probe().then((target) => {
          V._paintBackupTarget(container, target);
          return typeof B.listAll === 'function' ? B.listAll() : null;
        }).then((files) => {
          if (files) V._paintBackupFiles(container, files);
        }).catch(() => {});
      }
      // Delegated: the rows are repainted when the listing answers.
      const filesCard = container.querySelector('#backup-files');
      if (filesCard) {
        filesCard.addEventListener('click', (ev) => {
          const r = ev.target.closest('[data-backup-restore]');
          if (r) { V._confirmRestoreFrom(r.getAttribute('data-backup-restore'), r.getAttribute('data-backup-target'), state); return; }
          const sh = ev.target.closest('[data-backup-share]');
          if (sh) V._shareBackup(sh.getAttribute('data-backup-share'), sh.getAttribute('data-backup-target'));
        });
      }
    }
  },

  // ── 1.2.0 (UX-11) Backup page helpers ────────────────────────────────────
  _BACKUP_FILE_KEYS: [['accounts', 'backup.file.accounts'], ['categories', 'backup.file.categories'],
    ['transactions', 'backup.file.transactions'], ['loans', 'backup.file.loans'],
    ['budgets', 'backup.file.budgets'], ['importRules', 'backup.file.rules'],
    ['goals', 'backup.file.goals']], // 1.5.0 (GL-7)

  // "5 Nov 2026, 09:12" in the app locale from an ISO time; '' when invalid.
  _fmtBackupTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(window.Store.getLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) { return d.toLocaleString(); }
  },

  _fmtKb(bytes) {
    const kb = Math.max(1, Math.round((Number(bytes) || 0) / 1024));
    try { return new Intl.NumberFormat(window.Store.getLocale()).format(kb); } catch (e) { return String(kb); }
  },

  _fmtCount(n) {
    const v = Number(n) || 0;
    try { return new Intl.NumberFormat(window.Store.getLocale()).format(v); } catch (e) { return String(v); }
  },

  // One "Recent backups" row from a NORMALIZED log entry (kind and target are
  // then known values, so they can pick a key; name and error are stored
  // text, escaped). Review fix (UX-11): history only — Restore and Share sit
  // on the folder listing (_backupFileRow), so a pruned or deleted file is
  // never offered and a file whose row left the log is still reachable.
  _backupLogRow(e) {
    const t = (k, p) => window.I18n.t(k, p);
    const V = window.Views;
    const when = V._fmtBackupTime(e.at);
    const where = e.target ? t('backup.target.' + e.target) : '';
    const size = e.bytes ? t('backup.sizeKb', { n: esc(V._fmtKb(e.bytes)) }) : '';
    const meta = [esc(e.name), size, where].filter(Boolean).join(' · ');
    return `
      <div class="backup-log-row" data-backup-id="${escapeAttr(e.id)}">
        <div class="backup-log-head">
          <span class="list-item-title">${esc(when)} · ${t('backup.kind.' + e.kind)}</span>
          <span class="backup-log-status ${e.ok ? 'is-ok' : 'is-failed'}">${t(!e.ok ? 'backup.statusFailed' : (e.kind === 'restore' ? 'backup.statusRestored' : 'backup.statusOk'))}</span>
        </div>
        <div class="list-item-subtitle backup-log-meta">${meta}${e.error ? ' — ' + esc(e.error) : ''}</div>
      </div>`;
  },

  _backupTargetIcon(target) {
    return target === 'icloud' ? 'cloud-upload' : 'folder-open';
  },

  // probe() may change the destination after the render: label and icon.
  _paintBackupTarget(container, target) {
    const label = container.querySelector('#backup-target-label');
    if (label) label.textContent = window.I18n.t('backup.target.' + target);
    const icon = container.querySelector('#backup-target-icon');
    if (icon && icon.getAttribute('data-target') !== target) {
      icon.setAttribute('data-target', target);
      icon.innerHTML = `<i data-lucide="${window.Views._backupTargetIcon(target)}"></i>`;
      window.StackdHydrateIcons(icon);
    }
  },

  // One saved file of the backup folder (a StackdBackup.listAll entry): when,
  // kind (by its name), name, size, where; Restore and Share. The name is
  // folder text, escaped; the target is one of two known values.
  _backupFileRow(f) {
    const t = (k, p) => window.I18n.t(k, p);
    const V = window.Views;
    const B = window.StackdBackup;
    const target = f.target === 'icloud' ? 'icloud' : 'documents';
    const when = f.mtime ? V._fmtBackupTime(new Date(f.mtime).toISOString()) : '';
    const kind = B && typeof B.isAutoFile === 'function' && B.isAutoFile(f.name) ? 'auto'
      : (B && typeof B.isBeforeFile === 'function' && B.isBeforeFile(f.name) ? 'before' : 'manual'); // 1.3.1 (BUG-188)
    const size = f.bytes ? t('backup.sizeKb', { n: esc(V._fmtKb(f.bytes)) }) : '';
    const meta = [esc(f.name), size, t('backup.target.' + target)].filter(Boolean).join(' · ');
    return `
      <div class="backup-log-row backup-file-row">
        <div class="backup-log-head">
          <span class="list-item-title">${[esc(when), t('backup.kind.' + kind)].filter(Boolean).join(' · ')}</span>
        </div>
        <div class="list-item-subtitle backup-log-meta">${meta}</div>
        <div class="backup-log-actions">
          <button type="button" class="btn btn-secondary backup-log-btn" data-backup-restore="${escapeAttr(f.name)}" data-backup-target="${target}">${t('backup.restoreThis')}</button>
          <button type="button" class="btn btn-secondary backup-log-btn" data-backup-share="${escapeAttr(f.name)}" data-backup-target="${target}">${t('backup.shareThis')}</button>
        </div>
      </div>`;
  },

  _backupFilesHtml(files) {
    const list = Array.isArray(files) ? files : [];
    return list.length
      ? list.map(f => window.Views._backupFileRow(f)).join('')
      : `<p class="list-item-subtitle" id="backup-files-empty" style="white-space: normal; line-height: 1.5; padding: var(--space-3) 0;">${window.I18n.t('backup.savedEmpty')}</p>`;
  },

  _paintBackupFiles(container, files) {
    const card = container.querySelector('#backup-files');
    if (card && card.isConnected) card.innerHTML = window.Views._backupFilesHtml(files);
  },

  // A Components.Modal closed just before (the restore confirm) clears all
  // of #modal-container 300 ms later: run `fn` once that teardown is done,
  // or the sheet it opens is wiped (the wait Store._announceSaveFailure uses).
  // 1.3.1 (BUG-75): { name, amountC } of the loan the armed Track form is
  // for — its next regular instalment, as "Track this payment?" prefilled it.
  _loanTrack() {
    const st = window.Store.getState();
    const pend = st.pendingLoanLink;
    const loan = pend && (st.loans || []).find(l => l.id === pend.loanId);
    if (!loan) return null;
    const next = window.Views._DebtShared.trackablePayment(window.Store.getLoanProgress(loan));
    return next ? { name: loan.name || '', amountC: next.amountC } : null;
  },

  _afterModalTeardown(fn) {
    let waits = 0;
    const run = () => {
      if (waits < 4 && document.querySelector('#active-modal:not(.open)')) {
        waits += 1;
        setTimeout(run, 350);
        return;
      }
      fn();
    };
    run();
  },

  // "Back up now": one sheet everywhere (nothing is shared, so the share
  // sheet is not the feedback here; on the web the file is a download).
  _backupNow(btn) {
    const B = window.StackdBackup;
    const t = (k, p) => window.I18n.t(k, p);
    if (!B || typeof B.backupNow !== 'function') return;
    if (btn) btn.disabled = true;
    B.backupNow({ kind: 'manual' }).then((entry) => {
      if (btn && btn.isConnected) btn.disabled = false;
      if (!entry || entry.error === 'busy') return;
      const C = window.Components;
      if (!C || !C.NoticeSheet) return;
      if (!entry.ok) {
        C.NoticeSheet.show({ id: 'backup-result-modal', tone: 'error', title: t('backup.failedTitle'),
          body: t('backup.failedBody') }); // the raw reason stays on the log row
        return;
      }
      C.NoticeSheet.show({ id: 'backup-result-modal', tone: 'success', title: t('backup.doneTitle'),
        body: t('backup.doneBody', { name: entry.name, target: t('backup.target.' + entry.target) }) });
    }).catch(() => { if (btn && btn.isConnected) btn.disabled = false; });
  },

  // A log row's Restore: confirm, then the file goes through the one
  // restore route with the same result sheets as a picked file.
  // 1.3.1 (BUG-188): the file is read first, so the sheet can say what it
  // holds; then the user picks "Add what is missing" or "Replace everything".
  _confirmRestoreFrom(name, target, state) {
    const B = window.StackdBackup;
    if (!name || !B || typeof B.read !== 'function') return;
    const h = window.Views._restoreHandlers(state, name, target, null);
    return B.read(name, target).then((text) => {
      window.Views._restoreText(text, name, target, state, null);
    }, (error) => h.onError(error));
  },

  // The one restore route of the Backup page, for a text already read (a
  // picked file, source '', or a file of the backup folder). A backup bundle
  // asks first (Components.RestoreChoiceSheet); anything else — one of the
  // six CSV files, a bank file — goes on as before.
  _restoreText(text, fileName, source, state, done) {
    const V = window.Views;
    const I = window.StackdImport;
    const h = V._restoreHandlers(state, fileName, source, done);
    let info = null;
    try { info = I._parseBundle(text) ? I.analyzeText(text) : null; } catch (e) { info = null; }
    if (!info || info.kind !== 'bundle') {
      I.importText(text, { mode: 'restore' }, h.onResult, h.onError);
      return;
    }
    const rowsOf = (k) => (info.files && info.files[k] && info.files[k].rowCount) || 0;
    window.Components.RestoreChoiceSheet.show({
      name: fileName || '',
      when: info.createdAt && !isNaN(Date.parse(info.createdAt)) ? V._fmtBackupTime(info.createdAt) : '',
      inBackup: rowsOf('transactions'),
      here: (window.Store.getState().transactions || []).length,
      canReplace: true,
      onCancel: () => { if (typeof done === 'function') done(); },
      onAdd: () => I.importText(text, { mode: 'restore' }, h.onResult, h.onError),
      onReplace: () => V._replaceFromBackup(text, h, done)
    });
  },

  // "Replace everything": a copy of the current data first (D E6) — when it
  // cannot be written, nothing is replaced — then the restore, as one change.
  _replaceFromBackup(text, h, done) {
    const B = window.StackdBackup;
    const I = window.StackdImport;
    const t = (k, p) => window.I18n.t(k, p);
    const refuse = () => {
      window.Components.NoticeSheet.show({ id: 'import-result-modal', tone: 'error', title: t('backup.failedTitle'), body: t('backup.replace.safetyFailed') });
      if (typeof done === 'function') done();
    };
    if (!B || typeof B.backupNow !== 'function') { refuse(); return Promise.resolve(); }
    return B.backupNow({ kind: 'before' }).then((entry) => {
      if (!entry || !entry.ok) { refuse(); return; }
      I.importText(text, { mode: 'restore', replace: true },
        (result) => h.onResult(Object.assign(result || {}, { safetyName: entry.name || '' })), h.onError);
    }, refuse);
  },

  // A log row's Share: a copy of the file through the system share sheet
  // (the iOS folder is private; this is how the file leaves the phone).
  _shareBackup(name, target) {
    const B = window.StackdBackup;
    const E = window.StackdExport;
    const t = (k, p) => window.I18n.t(k, p);
    if (!B || !E || typeof E._shareNative !== 'function') return;
    B.read(name, target).then((text) => E._shareNative(name, text)).catch(() => {
      window.Components.NoticeSheet.show({ id: 'backup-result-modal', tone: 'error', title: t('backup.failedTitle'), body: t('backup.notFound') });
    });
  },

  // The combined result of a bundle restore: a count per file, then the
  // created/skipped/duplicate/ambiguous lines the single-file results show.
  _backupRestoredMessage(result) {
    const t = (k, p) => window.I18n.t(k, p);
    const V = window.Views;
    const files = (result && result.files) || {};
    const counts = V._BACKUP_FILE_KEYS
      .filter(([k]) => files[k])
      .map(([k, key]) => t('backup.fileCount', { label: t(key), n: V._fmtCount(files[k].importedCount) }))
      .join('\n');
    let message = t('backup.restoredBody', { counts });
    // 1.3.1 (BUG-188): which way it ran, and what a merge kept that differs
    if (result.replaced) message = t('backup.replacedNote', { name: result.safetyName || '' }) + '\n\n' + message;
    if (result.differCount) message += '\n\n' + t('backup.differKept', { count: result.differCount });
    if (result.newAccounts > 0) message += '\n' + t('others.importCreatedAccounts', { count: result.newAccounts });
    if (result.newCategories > 0) message += '\n' + t('others.importCreatedCategories', { count: result.newCategories });
    if (result.skippedCount) {
      const skipped = {};
      Object.keys(files).forEach((k) => {
        Object.keys(files[k].skipped || {}).forEach((r) => { skipped[r] = (skipped[r] || 0) + files[k].skipped[r]; });
      });
      const reasons = Object.keys(skipped).map(r => `• ${skipped[r]} — ${r}`).join('\n');
      message += '\n\n' + t('others.importSkipped', { count: result.skippedCount, reasons });
    }
    if (result.duplicateCount) message += '\n\n' + t('others.importDuplicates', { count: result.duplicateCount });
    if (result.ambiguousRows) {
      message += '\n\n' + t('others.importAmbiguousAccounts', { count: result.ambiguousRows, names: (result.ambiguousAccounts || []).join(', ') });
    }
    return message;
  },

  // The restore button (moved from Settings in IE-5): importCSV, a bank CSV
  // or statement to #import-map, every result in a sheet. 1.2.0 (UX-11): the
  // result and error handlers are shared with a log row's Restore
  // (_restoreHandlers); a bundle shows the combined sheet.
  _bindRestoreFile(state) {
    const fileInput = document.getElementById('import-csv-file');
    const btnImport = document.getElementById('btn-import-csv');

    if (btnImport && fileInput) {
      btnImport.addEventListener('click', () => {
        fileInput.click();
      });

      fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        btnImport.textContent = window.I18n.t('others.importing');
        btnImport.disabled = true;
        const done = () => {
          btnImport.textContent = window.I18n.t('backup.restoreBtn');
          btnImport.disabled = false;
          fileInput.value = ''; // reset
        };

        if (window.StackdImport) {
          // v0.71: importCSV routes on the file's shape, so the same button
          // accepts a transactions export or a loans export.
          // 1.3.1 (BUG-188): read first — a backup bundle asks "add or replace"
          const h = window.Views._restoreHandlers(state, file.name, '', done);
          const I = window.StackdImport;
          if (typeof I._readFileText !== 'function' || typeof I._parseBundle !== 'function') {
            I.importCSV(file, state, h.onResult, h.onError);
          } else {
            I._readFileText(file, (text) => {
              window.Views._restoreText(text, file.name, '', state, done);
            }, h.onError);
          }
        } else {
          window.Components.NoticeSheet.show({ id: 'import-result-modal', tone: 'error', body: window.I18n.t('others.importModuleMissing') });
          btnImport.textContent = window.I18n.t('backup.restoreBtn');
          btnImport.disabled = false;
        }
      });
    }
  },

  // { onResult, onError } for a restore of `fileName` — a picked file
  // (source '') or a file of the device's backup folder (source = its
  // target). `done` runs last on either path (the picked-file button reset).
  _restoreHandlers(state, fileName, source, done) {
    const finish = () => { if (typeof done === 'function') done(); };
    const onResult = (result) => {
      // v0.99: an arbitrary bank CSV (not a Stack'd backup, not a loans
      // export) routes to the column-mapping flow instead of the direct
      // restore path (docs/bank-import-plan.md §3). v1.00: camt.053/052
      // and MT940 statements route to the statement-details step of the
      // same flow (plan §4).
      // 1.1.0 (IE-2): a ledger file (MoneyStats) comes back unwritten as
      // kind 'ledger'. Until the Review screen exists (IE-6) it opens the
      // column-mapping flow, as it always has.
      if (result.kind === 'bank' || result.kind === 'statement' || result.kind === 'ledger') {
        if (!state.accounts || state.accounts.length === 0) {
          // 1.0.1 (BUG-21): in-app sheets instead of window.alert()
          window.Components.NoticeSheet.show({ id: 'import-result-modal', tone: 'info', body: window.I18n.t('bankImport.noAccounts') });
        } else if (result.kind === 'statement') {
          window.Views._ImportShared.startStatement(result.statement, fileName, state);
          window.Router.navigate('#import-map');
        } else {
          window.Views._ImportShared.start(result.csvText, fileName, state);
          window.Router.navigate('#import-map');
        }
        finish();
        return;
      }
      let message;
      let title = window.I18n.t('bankImport.successTitle');
      if (result.kind === 'bundle') {
        // 1.2.0 (UX-11): the one-file backup — a count per file, logged.
        message = window.Views._backupRestoredMessage(result);
        title = window.I18n.t('backup.restoredTitle');
        window.Store.dispatch('APPEND_BACKUP_LOG', { kind: 'restore', target: source || '', name: fileName || '', ok: true });
      } else {
        // v0.68: rows the importer refuses (bad dates, one-sided 'transfer'
        // rows) used to vanish silently — report them.
        message = result.kind === 'loans'
          ? window.I18n.t('others.importedLoans', { count: result.importedCount })
          : result.kind === 'rules' // v1.01: restored import rules
          ? window.I18n.t('bankImport.importedRules', { count: result.importedCount })
          : result.kind === 'budgets' // v1.19: restored budgets
          ? window.I18n.t('others.importedBudgets', { count: result.importedCount })
          : result.kind === 'goals' // 1.5.0 (GL-7)
          ? window.I18n.t('others.importedGoals', { count: result.importedCount })
          : result.kind === 'accounts' // v1.19 (A-17)
          ? window.I18n.t('others.importedAccounts', { count: result.importedCount })
          : result.kind === 'categories' // v1.19 (A-17)
          ? window.I18n.t('others.importedCategories', { count: result.importedCount })
          // 1.0.2 (live-U6-N2): whole-sentence plurals; a 'Created 0 …' line is left out
          : [window.I18n.t('others.importedTx', { count: result.importedCount })]
              .concat(result.newAccounts > 0 ? [window.I18n.t('others.importCreatedAccounts', { count: result.newAccounts })] : [])
              .concat(result.newCategories > 0 ? [window.I18n.t('others.importCreatedCategories', { count: result.newCategories })] : [])
              .join('\n');
        if (result.skippedCount) {
          const reasons = Object.keys(result.skipped)
            .map(r => `• ${result.skipped[r]} — ${r}`)
            .join('\n');
          message += '\n\n' + window.I18n.t('others.importSkipped', { count: result.skippedCount, reasons });
        }
        // 1.0.2 (BUG-78): rows (or loans) already in Stack'd were skipped.
        if (result.duplicateCount) {
          message += '\n\n' + window.I18n.t('others.importDuplicates', { count: result.duplicateCount });
        }
        // 1.0.2 (BUG-30): a backup from before 1.0.2 cannot tell two
        // same-named accounts apart. Raw names: the sheet escapes its body.
        if (result.ambiguousRows) {
          message += '\n\n' + window.I18n.t('others.importAmbiguousAccounts', {
            count: result.ambiguousRows,
            names: (result.ambiguousAccounts || []).join(', ')
          });
        }
      }
      window.Components.NoticeSheet.show({
        id: 'import-result-modal',
        tone: (result.skippedCount || result.duplicateCount || result.ambiguousRows || result.differCount) ? 'info' : 'success',
        title,
        body: message
      });
      finish();
    };
    const onError = (err) => {
      if (source) { // a folder file that did not restore is worth a log line
        window.Store.dispatch('APPEND_BACKUP_LOG', { kind: 'restore', target: source, name: fileName || '', ok: false, error: (err && err.message) || '' });
      }
      window.Components.NoticeSheet.show({
        id: 'import-result-modal',
        tone: 'error',
        title: window.I18n.t('others.importFailedTitle'),
        // 1.0.1 (BUG-21): the title already says "Import failed" — the
        // body carries only the reason (localized fallback when none).
        body: (err && err.message) || window.I18n.t('others.importFailedBody')
      });
      finish();
    };
    return { onResult, onError };
  }
});

// -------------------------
// IMPORT + REVIEW (1.1.0 IE-6)
// -------------------------
// docs/import-export-plan.md §4. The Import screen holds a draft — the text
// (pasted or read from a file), its file name, the settings sheet's
// overrides, the last Check and the Review choices — outside the store:
// nothing of a file is ever saved (privacy terms), and a re-render keeps it.
// Check reads the text once (analyzeText) and routes: ledger and QIF files
// to #import-review (the real import run in Store.dryRun), Stack'd backups
// to #import-review in backup mode, bank CSVs and statements to #import-map.
Object.assign(window.Views, {
  _ImportDraft: {
    text: '', fileName: '', fromFile: false, overrides: {}, check: null, choices: null, fileCategories: null,
    dateAsked: false, // 1.3.1 (BUG-189): this file's dates were ambiguous once
    clear() {
      this.text = ''; this.fileName = ''; this.fromFile = false; this.overrides = {};
      this.check = null; this.choices = null; this.fileCategories = null; this.dateAsked = false;
    },
    opts() { return Object.assign({}, this.overrides, this.choices || {}); },
    recheck() { this.check = window.StackdImport.checkText(this.text, this.opts()); return this.check; }
  },

  _IMPORT_PREVIEW_LINES: 200,

  // Android's chooser drops extensions it cannot map to a MIME type (.qif,
  // .940, .sta) and greys those files out; the content is sniffed anyway.
  _importAccept() {
    const cap = window.Capacitor;
    const native = cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform();
    return native ? '*/*' : '.csv,.txt,.qif,.xml,.940,.mt940,.sta,text/*';
  },

  _importError(container, msg) {
    const el = container.querySelector('#import-check-error');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
  },

  // { fileCategory: built-in category name } for the file's categories that
  // Stack'd does not have and the synonym table recognises (owner Q2).
  _suggestedCategoryMap(check) {
    const r = check && check.result;
    if (!r || !r.ledger) return {};
    const cats = window.Store.getState().categories;
    const has = new Set(cats.map(c => c.name.trim().toLowerCase()));
    const map = {};
    (r.ledger.categories || []).forEach(({ name }) => {
      if (has.has(name.trim().toLowerCase())) return;
      const id = window.StackdImport.suggestCategoryId(name);
      const target = id && cats.find(c => c.id === id);
      if (target) map[name] = target.name;
    });
    return map;
  },

  _runCheck(container) {
    const d = this._ImportDraft;
    const t = (k, p) => window.I18n.t(k, p);
    const I = window.StackdImport;
    const btn = container.querySelector('#btn-import-check');
    const err = container.querySelector('#import-check-error');
    if (err) err.hidden = true;
    if (!d.text.trim()) { this._importError(container, t('import.err.empty')); return; }
    if (btn) { btn.disabled = true; btn.textContent = t('import.checking'); }
    const done = () => { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = t('import.check'); } };
    setTimeout(() => { // the busy label paints before a 6,000-row Check
      try {
        const a = I.analyzeText(d.text, d.overrides);
        const name = d.fileName || t('import.pasted');
        const state = window.Store.getState();
        if (a.kind === 'ledger' || a.kind === 'qif') {
          d.choices = { skipLookalikes: 'bank' }; // owner Q8: bank look-alikes skipped by default
          let c = d.recheck();
          d.fileCategories = c.result && c.result.ledger ? c.result.ledger.categories.map(x => x.name) : [];
          const map = this._suggestedCategoryMap(c);
          if (Object.keys(map).length) { d.choices.categoryMap = map; c = d.recheck(); }
          window.Router.navigate('#import-review');
          return;
        }
        if (a.kind === 'backup' || a.kind === 'bundle') { // 1.2.0 (UX-11): the one-file backup restores like the six
          d.check = { kind: 'backup', backupKind: a.kind === 'bundle' ? 'bundle' : a.backupKind, rowCount: a.rowCount };
          window.Router.navigate('#import-review');
          return;
        }
        if (a.kind === 'bank' || a.kind === 'statement') {
          if (!(state.accounts || []).length) { this._importError(container, t('bankImport.noAccounts')); done(); return; }
          if (a.kind === 'bank') {
            // plan §6g: the mapping screen reads what Check read, with the settings.
            window.Views._ImportShared.start(d.text, name, state,
              { rows: a.rows, dateOrder: d.overrides.dateOrder, decimal: d.overrides.decimal, factor: d.overrides.factor });
          } else {
            window.Views._ImportShared.startStatement(a.format === 'camt' ? I.parseCamt(d.text) : I.parseMT940(d.text), name, state);
          }
          window.Router.navigate('#import-map');
          return;
        }
        this._importError(container, t(a.kind === 'empty' ? 'import.err.empty' : 'import.err.unknown'));
      } catch (e) {
        console.error('Import check failed:', e);
        this._importError(container, t('import.err.unknown'));
      }
      done();
    }, 30);
  },

  ImportView: {
    render() {
      const t = (k, p) => window.I18n.t(k, p);
      const d = window.Views._ImportDraft;
      const lines = d.fromFile ? d.text.split(/\r\n|\r|\n/).length : 0;
      const shown = Math.min(lines, window.Views._IMPORT_PREVIEW_LINES);
      const o = d.overrides;
      const changed = !!(o.delimiter || o.rowDelimiter || o.dateOrder || o.decimal || o.ignoreQuotes || (typeof o.factor === 'number' && o.factor !== 1));
      return `
        <div class="container" style="padding-bottom: 100px;" id="import-view">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-4);">
            <h1 class="header-title" style="margin: 0;">${t('import.title')}</h1>
            <a href="#settings" data-router-leave id="import-close" class="touch-target" aria-label="${escapeAttr(t('common.close'))}" style="font-size: 1.4rem; color: var(--text-secondary); text-decoration: none;">✕</a>
          </div>
          ${d.fromFile ? `
          <div id="import-file-line" style="display: flex; justify-content: space-between; gap: var(--space-3); align-items: center; font-size: var(--text-xs); color: var(--text-secondary); margin-bottom: var(--space-2);">
            <span style="overflow-wrap: anywhere;">${esc(t('import.fileLine', { count: lines, file: d.fileName }) + (lines > shown ? ' · ' + t('import.previewCut', { shown }) : ''))}</span>
            <button type="button" class="btn btn-secondary" id="import-clear" style="width: auto; padding: 4px 12px; min-height: 0;">${t('import.clear')}</button>
          </div>` : ''}
          <textarea id="import-text" class="note-textarea" spellcheck="false" autocomplete="off" ${d.fromFile ? 'readonly' : ''} aria-label="${escapeAttr(t('import.title'))}" placeholder="${escapeAttr(t('import.placeholder'))}" style="width: 100%; min-height: 220px; font-family: monospace; font-size: 12px; white-space: pre; overflow: auto; margin-bottom: var(--space-4);"></textarea>
          <input type="file" id="import-file-input" accept="${escapeAttr(window.Views._importAccept())}" style="display: none;">
          <div style="display: flex; flex-direction: column; gap: var(--space-3);">
            <button class="btn btn-secondary" id="btn-import-choose">${t('import.choose')}</button>
            <button class="btn btn-secondary" id="btn-import-settings">${t('import.settings')}${changed ? ' ·  ' + t('import.set.changed') : ''}</button>
          </div>
          <p style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.5; margin: var(--space-4) 0;">${t('import.hint')}</p>
          <div id="import-check-error" role="alert" hidden style="color: var(--color-expense); font-size: var(--text-sm); margin-bottom: var(--space-3);"></div>
          <button class="btn btn-primary" id="btn-import-check" style="padding: var(--space-4); border-radius: var(--radius-lg);" ${d.text.trim() ? '' : 'disabled'}>${t('import.check')}</button>
        </div>`;
    },

    attachEvents(container) {
      window.StackdHydrateIcons(container);
      const d = window.Views._ImportDraft;
      const t = (k) => window.I18n.t(k);
      const $ = (id) => container.querySelector('#' + id);
      const area = $('import-text');
      const check = $('btn-import-check');
      if (area) {
        // .value, never the markup: the text is file content.
        area.value = d.fromFile ? d.text.split(/\r\n|\r|\n/).slice(0, window.Views._IMPORT_PREVIEW_LINES).join('\n') : d.text;
        if (!d.fromFile) {
          area.addEventListener('input', () => {
            d.text = area.value;
            d.check = null;
            d.choices = null;
            if (check) check.disabled = !d.text.trim();
          });
        }
      }
      const close = $('import-close');
      if (close) close.addEventListener('click', () => d.clear());
      const clear = $('import-clear');
      if (clear) {
        clear.addEventListener('click', () => {
          d.text = ''; d.fileName = ''; d.fromFile = false; d.check = null; d.choices = null; d.dateAsked = false;
          window.Store.emit();
        });
      }
      const input = $('import-file-input');
      $('btn-import-choose').addEventListener('click', () => input.click());
      input.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        window.StackdImport._readFileText(file, (text) => {
          d.text = text; d.fileName = file.name; d.fromFile = true; d.check = null; d.choices = null; d.dateAsked = false;
          input.value = '';
          window.Store.emit();
        }, () => { input.value = ''; window.Views._importError(container, t('others.importFailedBody')); });
      });
      $('btn-import-settings').addEventListener('click', () => window.Components.ImportSettingsSheet.show({
        overrides: d.overrides,
        onSave: (o) => { d.overrides = o; d.check = null; d.choices = null; window.Store.emit(); }
      }));
      check.addEventListener('click', () => window.Views._runCheck(container));
    }
  },

  // Localized label of an engine skip reason (the engine keeps English keys).
  _skipLabel(reason) {
    const k = {
      'missing date, amount or account': 'review.reason.missing',
      'unrecognised date format': 'review.reason.date',
      'invalid amount': 'review.reason.amount',
      'zero amount': 'review.reason.zero',
      'extra balance row': 'review.reason.extraBalance',
      'investment accounts are not supported': 'review.reason.investment',
      'not a bank, cash or card record': 'review.reason.notBank'
    }[reason];
    return k ? window.I18n.t(k) : reason;
  },

  _fmtDay(ymd) {
    if (!ymd) return '';
    try {
      return new Intl.DateTimeFormat(window.Store.getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ymd + 'T12:00:00'));
    } catch (e) { return ymd; }
  },

  ImportReviewView: {
    render(state) {
      const t = (k, p) => window.I18n.t(k, p);
      const S = window.Store;
      const d = window.Views._ImportDraft;
      const c = d.check;
      const card = (inner, id) => `<div class="card card-elevated" ${id ? `id="${id}"` : ''} style="margin-bottom: var(--space-4); padding: var(--space-4) var(--space-5);">${inner}</div>`;
      const sub = (s) => `<div style="font-size: var(--text-sm); color: var(--text-secondary); line-height: 1.5;">${s}</div>`;
      const header = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-4);">
          <h1 class="header-title" style="margin: 0;">${t('review.title')}</h1>
          <a href="#settings" data-router-leave id="review-close" class="touch-target" aria-label="${escapeAttr(t('common.close'))}" style="font-size: 1.4rem; color: var(--text-secondary); text-decoration: none;">✕</a>
        </div>`;
      const wrap = (inner) => `<div class="container" style="padding-bottom: 100px;" id="import-review">${header}${inner}</div>`;
      if (!c) {
        return wrap(card(`${sub(t('review.empty'))}<a href="#import" data-router-leave class="btn btn-secondary" style="margin-top: var(--space-4); text-decoration: none;">${t('import.title')}</a>`, 'review-empty'));
      }
      if (c.kind === 'backup') {
        return wrap(card(`
          <div class="list-item-title" style="margin-bottom: var(--space-2);">${t('review.format.backup')}</div>
          ${sub(esc(t('review.backupInfo', { file: d.fileName || t('import.pasted'), count: c.rowCount })))}
          ${sub(t('review.notApply'))}`) + `
          <button class="btn btn-primary" id="btn-import-confirm" style="padding: var(--space-4); border-radius: var(--radius-lg);">${t('review.backupImport')}</button>`);
      }
      if (c.error || !c.result) {
        return wrap(card(`${sub(esc((c.error && c.error.message) || t('import.err.unknown')))}<a href="#import" data-router-leave class="btn btn-secondary" style="margin-top: var(--space-4); text-decoration: none;">${t('review.change')}</a>`, 'review-error'));
      }
      const r = c.result;
      const f = r.ledger;
      const ch = d.choices || {};
      const money = (n, ccy) => S.formatCurrency(Number(n) || 0, ccy || state.currency);
      const nowrap = (s) => `<span style="white-space: nowrap;">${esc(s)}</span>`; // keeps "-€84.00" on one line
      const decided = c.decided || {};
      const delim = { ';': ';', ',': ',', '\t': t('import.set.tab'), '|': '|' }[decided.delimiter];
      const delimLabel = delim ? t('import.set.delimiter') + ' ' + delim : '';
      const orderLabel = { dmy: t('bankImport.dateDMY'), mdy: t('bankImport.dateMDY'), ymd: t('bankImport.dateYMD') }[f.dateOrder && f.dateOrder.order] || '';
      const decLabel = f.decimal === 'comma' ? t('bankImport.decimalComma') : t('bankImport.decimalDot');
      const summary = card(`
        <div class="list-item-title" style="margin-bottom: var(--space-1);">${t(f.layout === 'qif' ? 'review.format.qif' : 'review.format.ledger')}</div>
        ${sub(esc(d.fileName || t('import.pasted')))}
        ${sub(esc(t('review.rows', { count: f.rowCount })) + (f.dateRange.from ? ' · ' + esc(window.Views._fmtDay(f.dateRange.from)) + ' – ' + esc(window.Views._fmtDay(f.dateRange.to)) : ''))}
        ${sub(esc([delimLabel, orderLabel, decLabel, f.factor !== 1 ? '× ' + f.factor : ''].filter(Boolean).join(' · ')))}
        <a href="#import" id="review-change" style="display: inline-block; margin-top: var(--space-2); font-size: var(--text-sm);">${t('review.change')}</a>`, 'review-summary');

      // 1.3.1 (BUG-189, D5): every day is 12 or lower, so nothing in the file
      // says which number is the month — the user decides, before Import.
      if (f.dateOrder && f.dateOrder.ambiguous) d.dateAsked = true;
      const curOrder = d.overrides.dateOrder || (f.dateOrder && f.dateOrder.order);
      const dateAsk = d.dateAsked && f.layout !== 'qif' && (curOrder === 'dmy' || curOrder === 'mdy') ? card(`
        <div class="review-heads-up" id="review-date-ask" style="font-size: var(--text-sm); color: var(--text-secondary);">${esc(t('review.dateAmbiguous'))}</div>
        <div role="group" aria-label="${escapeAttr(t('import.set.date'))}" style="display: flex; gap: var(--space-2); margin-top: var(--space-3);">
          ${['dmy', 'mdy'].map(o => `<button type="button" class="btn ${curOrder === o ? 'btn-primary' : 'btn-secondary'} review-order" data-order="${o}" aria-pressed="${curOrder === o}" style="flex: 1; min-height: 44px;">${esc(t(o === 'dmy' ? 'bankImport.dateDMY' : 'bankImport.dateMDY'))}</button>`).join('')}
        </div>`, 'review-date-order') : '';

      const qifName = f.qif && !f.qif.named ? card(`
        <label class="form-label" for="review-qif-account">${t('review.qifAccount')}</label>
        <input id="review-qif-account" class="form-control" type="text" autocomplete="off" value="${escapeAttr(ch.accountName || f.qif.defaultAccount || '')}">
        ${sub(t('review.qifAccountHelp'))}`, 'review-qif') : '';

      const accounts = card(`
        <div class="section-title" style="margin: 0 0 var(--space-3);">${t('review.accounts')}</div>
        ${(f.after || []).filter(a => a.found).map((a, i) => {
          const key = a.name + '|' + (a.currency || '');
          const move = a.before && a.existed ? `
            <div class="review-heads-up" style="margin-top: var(--space-2); font-size: var(--text-xs); color: var(--text-secondary);">
              ${esc(t('review.before', { count: a.before.count, account: a.account, date: window.Views._fmtDay(a.openingDate) }))}
              <label style="display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-1);">
                <input type="checkbox" class="review-move" data-key="${escapeAttr(key)}" data-date="${escapeAttr(a.before.earliest)}" ${(ch.openingMoves || {})[key] ? 'checked' : ''}>
                ${esc(t('review.moveOpening', { date: window.Views._fmtDay(a.before.earliest) }))}
              </label>
            </div>` : '';
          return `
            <div class="review-account" style="padding: var(--space-3) 0; ${i ? 'border-top: 1px solid var(--border-color);' : ''}">
              <div style="display: flex; justify-content: space-between; gap: var(--space-3);">
                <span class="list-item-title" style="overflow-wrap: anywhere;">${esc(a.account)}${a.currency && a.currency !== state.currency ? ' · ' + esc(a.currency) : ''}</span>
                <span style="font-size: var(--text-xs); color: var(--text-secondary); white-space: nowrap;">${t(a.existed ? 'review.existing' : 'review.new')}</span>
              </div>
              ${sub(esc(t('review.rowsAdded', { count: a.rowsAdded })) + (a.opening !== null ? ' · ' + t('review.opening', { amount: nowrap(money(a.opening, a.currency)) }) : ''))}
              ${sub(t('review.balanceAfter', { amount: nowrap(money(a.balance, a.currency)) }))}
              ${move}
            </div>`;
        }).join('')}`, 'review-accounts');

      const tr = f.transfers || { paired: 0, categories: [] };
      const transfers = tr.categories.length ? card(`
        <div class="section-title" style="margin: 0 0 var(--space-2);">${t('review.transfersTitle')}</div>
        ${sub(esc(t('review.transfers', { count: tr.paired })))}
        ${tr.categories.map(cat => `
          <label style="display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-2); font-size: var(--text-sm);">
            <input type="checkbox" class="review-transfer-cat" data-key="${escapeAttr(cat.key)}" ${cat.off ? '' : 'checked'}>
            ${esc(t('review.transferCat', { name: cat.name, count: cat.pairs }))}
          </label>`).join('')}`, 'review-transfers') : '';

      // A file category Stack'd already has lands on it by name — nothing to choose.
      const have = new Set(state.categories.map(cc => cc.name.trim().toLowerCase()));
      const fileCats = (d.fileCategories || []).filter(name => !have.has(name.trim().toLowerCase()));
      const map = ch.categoryMap || {};
      const options = (cur) => [`<option value="" ${cur ? '' : 'selected'}>${esc(t('review.keepName'))}</option>`]
        .concat(state.categories.map(cc => `<option value="${escapeAttr(cc.name)}" ${cur === cc.name ? 'selected' : ''}>${esc(cc.name)}</option>`)).join('');
      const categories = fileCats.length ? card(`
        <div class="section-title" style="margin: 0 0 var(--space-3);">${t('review.categories')}</div>
        ${fileCats.map(name => `
          <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-2);">
            <span style="font-size: var(--text-sm); overflow-wrap: anywhere; min-width: 0;">${esc(name)}</span>
            <select class="form-control review-cat" data-name="${escapeAttr(name)}" style="appearance: none; max-width: 55%;" aria-label="${escapeAttr(name)}">${options(map[name] || '')}</select>
          </div>`).join('')}`, 'review-categories') : '';

      const heads = [];
      if (f.planned) heads.push(sub(esc(t('review.planned', { count: f.planned }))));
      if (r.lookalikes) {
        heads.push(sub(esc(t('review.lookalikes', { count: r.lookalikes }))) + (r.lookalikesBank ? `
          <label style="display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-1); font-size: var(--text-sm);">
            <input type="checkbox" id="review-skip-lookalikes" ${ch.skipLookalikes === 'bank' ? 'checked' : ''}>
            ${esc(t('review.skipLookalikes', { count: r.lookalikesBank }))}
          </label>` : ''));
      }
      (f.unknownStatuses || []).forEach(u => {
        const paid = (ch.statusMap || {})[u.key] === true;
        heads.push(`
          <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3);">
            ${sub(esc(t('review.status', { value: u.value, count: u.rows })))}
            <select class="form-control review-status" data-key="${escapeAttr(u.key)}" style="appearance: none; max-width: 40%;">
              <option value="unpaid" ${paid ? '' : 'selected'}>${t('review.unpaid')}</option>
              <option value="paid" ${paid ? 'selected' : ''}>${t('review.paid')}</option>
            </select>
          </div>`);
      });
      if ((f.tagRenames || []).length) heads.push(sub(esc(t('review.tagsRenamed', { count: f.tagRenames.length }))));
      if ((f.tagsDropped || []).length) heads.push(sub(esc(t('review.tagsDropped', { count: f.tagsDropped.length }))));
      if (r.duplicateCount) heads.push(sub(esc(t('others.importDuplicates', { count: r.duplicateCount }))));
      const problems = Object.keys(r.skipped || {}).map(k => sub(esc(window.Views._skipLabel(k) + ' — ' + r.skipped[k])));
      const headsUp = heads.length ? card(heads.join('<div style="height: var(--space-3);"></div>'), 'review-heads-up') : '';
      const problemCard = problems.length ? card(`<div class="section-title" style="margin: 0 0 var(--space-2);">${t('review.problems')}</div>${problems.join('')}`, 'review-problems') : '';
      const n = r.importedCount;
      return wrap(summary + dateAsk + qifName + accounts + transfers + categories + headsUp + problemCard + `
        <button class="btn btn-primary" id="btn-import-confirm" style="padding: var(--space-4); border-radius: var(--radius-lg);" ${n ? '' : 'disabled'}>${esc(t('review.importBtn', { count: n }))}</button>`);
    },

    attachEvents(container) {
      window.StackdHydrateIcons(container);
      const d = window.Views._ImportDraft;
      const t = (k, p) => window.I18n.t(k, p);
      const $ = (id) => container.querySelector('#' + id);
      const close = $('review-close');
      if (close) close.addEventListener('click', () => d.clear());
      const change = $('review-change');
      if (change) change.addEventListener('click', (e) => { e.preventDefault(); leaveTo('#import'); });
      const rerun = () => { d.recheck(); window.Store.emit(); };
      container.querySelectorAll('.review-order').forEach(el => el.addEventListener('click', () => {
        d.overrides.dateOrder = el.dataset.order; // 1.3.1 (BUG-189)
        rerun();
      }));
      const ch = () => { d.choices = d.choices || {}; return d.choices; };
      container.querySelectorAll('.review-move').forEach(el => el.addEventListener('change', () => {
        const m = Object.assign({}, ch().openingMoves || {});
        if (el.checked) m[el.dataset.key] = el.dataset.date; else delete m[el.dataset.key];
        ch().openingMoves = m;
        rerun();
      }));
      container.querySelectorAll('.review-transfer-cat').forEach(el => el.addEventListener('change', () => {
        const m = Object.assign({}, ch().transferCategories || {});
        if (el.checked) delete m[el.dataset.key]; else m[el.dataset.key] = false;
        ch().transferCategories = m;
        rerun();
      }));
      container.querySelectorAll('.review-cat').forEach(el => el.addEventListener('change', () => {
        const m = Object.assign({}, ch().categoryMap || {});
        if (el.value) m[el.dataset.name] = el.value; else delete m[el.dataset.name];
        ch().categoryMap = m;
        rerun();
      }));
      container.querySelectorAll('.review-status').forEach(el => el.addEventListener('change', () => {
        ch().statusMap = Object.assign({}, ch().statusMap || {}, { [el.dataset.key]: el.value === 'paid' });
        rerun();
      }));
      const skip = $('review-skip-lookalikes');
      if (skip) skip.addEventListener('change', () => { ch().skipLookalikes = skip.checked ? 'bank' : ''; rerun(); });
      const qif = $('review-qif-account');
      if (qif) qif.addEventListener('change', () => { ch().accountName = qif.value.trim(); rerun(); });
      const confirm = $('btn-import-confirm');
      if (!confirm) return;
      confirm.addEventListener('click', () => {
        const c = d.check;
        confirm.disabled = true;
        confirm.textContent = t('others.importing');
        const backup = c && c.kind === 'backup';
        const opts = backup ? { mode: 'restore' } : Object.assign({}, d.opts(), { mode: 'commit' });
        const text = d.text;
        const fail = (err) => {
          window.Components.NoticeSheet.show({ id: 'import-result-modal', tone: 'error', title: t('others.importFailedTitle'),
            body: (err && err.message) || t('others.importFailedBody') });
          confirm.disabled = false;
          confirm.textContent = backup ? t('review.backupImport') : t('review.importBtn', { count: c && c.result ? c.result.importedCount : 0 });
        };
        window.StackdImport.importText(text, opts, (res) => {
          if (backup && (res.kind === 'bank' || res.kind === 'statement' || res.kind === 'ledger')) { fail(); return; }
          d.clear();
          leaveTo('#settings');
          window.Views._showImportResult(res);
        }, fail);
      });
    }
  },

  // The result sheet after an import from the Review screen.
  _showImportResult(res) {
    const t = (k, p) => window.I18n.t(k, p);
    const S = window.Store;
    if (res && res.kind === 'bundle') { // 1.2.0 (UX-11): the one-file backup's combined counts
      window.Components.NoticeSheet.show({
        id: 'import-result-modal',
        tone: res.skippedCount || res.duplicateCount || res.ambiguousRows ? 'info' : 'success',
        title: t('backup.restoredTitle'),
        body: window.Views._backupRestoredMessage(res)
      });
      return;
    }
    const kindKey = { loans: 'others.importedLoans', rules: 'bankImport.importedRules', budgets: 'others.importedBudgets',
      accounts: 'others.importedAccounts', categories: 'others.importedCategories' }[res.kind] || 'others.importedTx';
    const lines = [t(kindKey, { count: res.importedCount || 0 })]
      .concat(res.newAccounts > 0 ? [t('others.importCreatedAccounts', { count: res.newAccounts })] : [])
      .concat(res.newCategories > 0 ? [t('others.importCreatedCategories', { count: res.newCategories })] : [])
      .concat(res.duplicateCount ? [t('others.importDuplicates', { count: res.duplicateCount })] : []);
    let action = null;
    const after = (res.ledger && res.ledger.after) || [];
    const landed = [...new Set(after.filter(a => a.found && !a.existed).map(a => a.currency).filter(Boolean))];
    const base = S.getState().currency;
    if (landed.length === 1 && landed[0] !== base && !after.some(a => a.found && a.existed && a.currency === base)) {
      const next = landed[0];
      action = { text: t('review.switchCurrency', { code: next }),
        onClick: () => window.Components.CurrencySwitchConfirm.show({ prev: base, next, impact: S.currencySwitchImpact(next) }) };
    }
    window.Components.NoticeSheet.show({
      id: 'import-result-modal',
      tone: res.skippedCount || res.duplicateCount ? 'info' : 'success',
      title: t('bankImport.successTitle'),
      body: lines.join('\n'),
      action
    });
  }
});

// -------------------------
// EXPORT (1.1.0 IE-7)
// -------------------------
// docs/import-export-plan.md §5a. The file is StackdExport.buildLedger's
// MoneyStats-layout ledger; format and settings are the saved exportPrefs,
// the period is per visit (owner Q3: everything, planned rows included).
Object.assign(window.Views, {
  _ExportDraft: { start: '', end: '', planned: true }, // months 'YYYY-MM', '' = open

  _EXPORT_PREVIEW_LINES: 50,

  _exportOpts() {
    const d = this._ExportDraft;
    const last = (ym) => { const [y, m] = ym.split('-').map(Number); return ym + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0'); };
    return { period: { start: d.start ? d.start + '-01' : '', end: d.end ? last(d.end) : '' }, includePlanned: d.planned };
  },

  // First and last month holding a transaction (opening balances included).
  _dataMonths(state) {
    let from = '';
    let to = '';
    state.transactions.forEach(tx => {
      const ym = String(tx.date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) return;
      if (!from || ym < from) from = ym;
      if (!to || ym > to) to = ym;
    });
    return { from, to };
  },

  _fmtMonth(ym) {
    if (!ym) return '';
    const [y, m] = ym.split('-').map(Number);
    return window.I18n.monthNames('short')[m - 1] + ' ' + y;
  },

  _periodLabel(state) {
    const t = (k, p) => window.I18n.t(k, p);
    const d = this._ExportDraft;
    const data = this._dataMonths(state);
    const from = d.start || data.from;
    const to = d.end || data.to;
    const range = from ? this._fmtMonth(from) + ' – ' + this._fmtMonth(to) : '';
    const base = !d.start && !d.end ? [t('export.allTime'), range].filter(Boolean).join(' · ') : range;
    return d.planned ? base : base + ' · ' + t('export.noPlanned');
  },

  ExportView: {
    _build: null,

    render(state) {
      const t = (k, p) => window.I18n.t(k, p);
      const V = window.Views;
      const prefs = window.Store.getExportPrefs();
      const b = window.StackdExport.buildLedger(state, V._exportOpts());
      this._build = b; // reused by attachEvents in the same pass
      const row = (id, icon, title, value) => `
        <div id="${id}" class="touch-target" style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); cursor: pointer; padding: var(--space-3) 0;" tabindex="0" role="button" aria-label="${escapeAttr(title)}">
          <div style="display: flex; align-items: center; gap: var(--space-3); min-width: 0;">
            <div class="list-item-icon" style="margin: 0; flex-shrink: 0;"><i data-lucide="${icon}"></i></div>
            <div style="min-width: 0;">
              <div class="list-item-title">${esc(title)}</div>
              <div class="list-item-subtitle" style="white-space: normal; line-height: 1.4;">${esc(value)}</div>
            </div>
          </div>
          <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px; flex-shrink: 0;"></i>
        </div>`;
      const fmt = prefs.format === 'txt' ? t('export.formatTxt') : t('export.formatCsv');
      const delim = prefs.format === 'txt' ? t('import.set.tab') : ({ ';': ';', ',': ',', '\t': t('import.set.tab') }[prefs.delimiter]);
      const settings = [t('import.set.delimiter') + ' ' + delim, prefs.dateFormat, prefs.decimal === 'comma' ? t('bankImport.decimalComma') : t('bankImport.decimalDot')].join(' · ');
      return `
        <div class="container" style="padding-bottom: 100px;" id="export-view">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4);">
            <h1 class="header-title" style="margin: 0;">${t('export.title')}</h1>
            <div style="display: flex; align-items: center; gap: var(--space-2);">
              <button type="button" id="export-share" class="touch-target" aria-label="${escapeAttr(t('export.file'))}" style="background: none; border: none; color: var(--text-secondary); cursor: pointer;"><i data-lucide="share-2"></i></button>
              <a href="#settings" data-router-leave id="export-close" class="touch-target" aria-label="${escapeAttr(t('common.close'))}" style="font-size: 1.4rem; color: var(--text-secondary); text-decoration: none;">✕</a>
            </div>
          </div>
          <p style="color: var(--text-secondary); font-size: var(--text-sm); margin: var(--space-1) 0 var(--space-4);">${t('export.subtitle')}</p>
          <div class="card card-elevated" id="export-info" style="display: flex; gap: var(--space-3); margin-bottom: var(--space-4); padding: var(--space-4) var(--space-5);">
            <i data-lucide="info" style="color: var(--color-primary); width: 20px; height: 20px; flex-shrink: 0;"></i>
            <div style="font-size: var(--text-sm); color: var(--text-secondary); line-height: 1.5;">${t('export.info')}
              <a href="#backup" id="export-backup-link" style="display: inline-block; margin-top: var(--space-1);">${t('export.toBackup')}</a></div>
          </div>
          <textarea id="export-preview" class="note-textarea" readonly spellcheck="false" aria-label="${escapeAttr(t('export.preview'))}" style="width: 100%; min-height: 200px; font-family: monospace; font-size: 12px; white-space: pre; overflow: auto;"></textarea>
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: var(--text-xs); color: var(--text-secondary); margin: var(--space-2) 0 var(--space-4);">
            <span id="export-lines">${esc(t('export.lines', { count: b.lineCount }))}</span>
            <button type="button" id="export-copy" style="background: none; border: none; color: var(--color-primary); font-size: var(--text-sm); cursor: pointer; padding: 4px 0;">${t('export.copy')}</button>
          </div>
          <div class="card card-elevated" style="margin-bottom: var(--space-5); padding: var(--space-2) var(--space-5);">
            ${row('export-format', 'file-text', t('export.format'), fmt)}
            <div style="border-top: 1px solid var(--border-color);"></div>
            ${row('export-settings', 'settings', t('export.settings'), settings)}
            <div style="border-top: 1px solid var(--border-color);"></div>
            ${row('export-period', 'calendar', t('export.period'), window.Views._periodLabel(state))}
            <div style="border-top: 1px solid var(--border-color);"></div>
            ${row('export-receipts', 'paperclip', t('export.receipts'), t('export.receiptsCount', { count: window.StackdExport.receiptsCount(state, V._exportOpts()) }))}
          </div>
          <button class="btn btn-primary" id="btn-export-file" style="padding: var(--space-4); border-radius: var(--radius-lg);">${t('export.file')}</button>
        </div>`;
    },

    attachEvents(container, state) {
      window.StackdHydrateIcons(container);
      const t = (k, p) => window.I18n.t(k, p);
      const V = window.Views;
      const $ = (id) => container.querySelector('#' + id);
      const b = this._build || window.StackdExport.buildLedger(state, V._exportOpts());
      const eol = b.text.indexOf('\r\n') !== -1 ? '\r\n' : '\n';
      $('export-preview').value = b.text.split(eol).slice(0, V._EXPORT_PREVIEW_LINES).join('\n'); // .value: stored text
      const tap = (id, run) => {
        const el = $(id);
        el.addEventListener('click', run);
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } });
      };
      $('export-close').addEventListener('click', () => { V._ExportDraft = { start: '', end: '', planned: true }; });
      $('export-backup-link').addEventListener('click', (e) => { e.preventDefault(); leaveTo('#backup'); });
      $('export-copy').addEventListener('click', () => {
        const full = window.StackdExport.buildLedger(window.Store.getState(), V._exportOpts()).text;
        const btn = $('export-copy');
        const ok = () => { btn.textContent = t('export.copied'); setTimeout(() => { if (btn.isConnected) btn.textContent = t('export.copy'); }, 1500); };
        if (navigator.clipboard) navigator.clipboard.writeText(full).then(ok).catch(() => {});
      });
      tap('export-format', () => window.Components.ListPicker.show({
        title: t('export.format'),
        items: [{ id: 'csv', name: t('export.formatCsv') }, { id: 'txt', name: t('export.formatTxt') }],
        selectedValue: window.Store.getExportPrefs().format,
        onSelect: (id) => window.Store.dispatch('SET_EXPORT_PREFS', { format: id })
      }));
      tap('export-settings', () => window.Components.ExportSettingsSheet.show());
      tap('export-period', () => window.Components.ExportPeriodSheet.show({
        draft: V._ExportDraft,
        data: V._dataMonths(window.Store.getState()),
        onSave: (d) => { V._ExportDraft = d; window.Store.emit(); }
      }));
      const run = () => {
        const out = window.StackdExport.exportLedger(window.Store.getState(), V._exportOpts());
        const cap = window.Capacitor;
        const native = cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform();
        if (native) return; // the share sheet is the feedback (plan §12 Q4)
        Promise.resolve(out).then((sent) => {
          if (!sent) return;
          window.Components.NoticeSheet.show({ id: 'export-done-modal', tone: 'success', title: t('export.doneTitle'), body: t('export.doneBody') });
        });
      };
      $('btn-export-file').addEventListener('click', run);
      $('export-share').addEventListener('click', run);
      // 1.2.0 (UX-10): every attachment of the period in one PDF
      tap('export-receipts', () => {
        const out = window.StackdExport.exportReceiptsPdf(window.Store.getState(), V._exportOpts());
        const cap = window.Capacitor;
        if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return; // the share sheet is the feedback
        Promise.resolve(out).then((sent) => {
          if (!sent) return;
          window.Components.NoticeSheet.show({ id: 'export-done-modal', tone: 'success', title: t('export.doneTitle'), body: t('export.receiptsDoneBody') });
        });
      });
    }
  }
});

// -------------------------
// EDIT ACCOUNT VIEW (v0.31)
// -------------------------
Object.assign(window.Views, {
  EditAccountView: {
    render(state) {
      const params = window.Router ? window.Router.getParams() : {};
      const accountId = params.id;
      const account = accountId ? state.accounts.find(a => a.id === accountId) : null;
      const isEdit = !!account;
      // v1.13 Stack'd Pro: the free plan stops at FREE_ACCOUNT_LIMIT accounts.
      if (!isEdit && window.Pro && !window.Pro.canAddAccount(state)) return window.Views._proLockedPage('accounts', '#dashboard');

      const currentOb = account ? state.transactions.find(
        t => t.accountId === account.id && t.type === 'opening_balance'
      ) : null;
      const currentObAmt = currentOb ? currentOb.amount : 0;
      const isNegativeOb = currentObAmt < 0;
      // 1.0.2 (BUG-25/BUG-38): an account WITHOUT an opening-balance row (Bank
      // Connect / CSV-created, or its row was deleted) must not default to
      // today: entering an amount would date it after the account's history and
      // hide every row. Earliest DATED row, never after today; new = local today.
      const todayKey = window.Store._todayYMD();
      const firstRowDate = account
        ? state.transactions.reduce((m, t) => (t.accountId === account.id && t.date && t.date < m ? t.date : m), todayKey)
        : todayKey;
      const currentObDate = currentOb ? currentOb.date : firstRowDate;
      // v1.02: the form (and its opening-balance prefix) follows the ACCOUNT's
      // currency; new accounts default to the primary one.
      const currencyValue = (account && account.currency) || state.currency;
      const currSym = window.Store.getCurrencySymbol(currencyValue);
      // 1.0.3 (BUG-46, Opening Balance only): the field's decimals follow the
      // currency (¥150,000 has none).
      const obDp = window.Store.currencyDigits(currencyValue);
      const obZero = (0).toFixed(obDp);
      // 1.0.3 (BUG-154): an account in a currency the picker does not list
      // (CSV / Bank Connect) keeps it — shown as its code, selected.
      // 1.3.0 (PL-2): the select only holds the value now (hidden); the row
      // above it opens the searchable Components.CurrencyPicker.
      const listedCcys = window.Store.CURRENCY_CODES;
      const unlistedCcyOption = currencyValue && !listedCcys.includes(currencyValue)
        ? `<option value="${escapeAttr(currencyValue)}" selected>${esc(currencyValue)}</option>`
        : '';
      const txCount = account ? state.transactions.filter(t => t.accountId === account.id).length : 0;

      const title = isEdit ? window.I18n.t('account.editTitle') : window.I18n.t('account.newTitle');
      const nameValue = account ? account.name : '';
      const iconValue = account ? account.icon : 'wallet';
      const typeValue = account ? account.type : 'Account';
      const defaultColor = (window.Store.ACCOUNT_COLORS || [])[state.accounts.length % (window.Store.ACCOUNT_COLORS || []).length] || '#0075EB';
      const colorValue = account ? account.color : defaultColor;
      const isDefault = state.defaultAccountId === accountId;

      return `
        <div class="container" style="padding-bottom: 160px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
            <h1 class="header-title" style="margin: 0;">${title}</h1>
            <a href="#dashboard" data-router-leave aria-label="${window.I18n.t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>

          <div class="card" style="margin-bottom: var(--space-6);">
            <div class="form-group">
              <label class="form-label" for="edit-acc-name">${window.I18n.t('account.name')}</label>
              <input type="text" id="edit-acc-name" class="form-control" value="${escapeAttr(nameValue)}" placeholder="${window.I18n.t('account.namePlaceholder')}" autocomplete="off">
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4); margin-bottom: var(--space-5);">
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label" for="edit-acc-type">${window.I18n.t('account.type')}</label>
                <select id="edit-acc-type" class="form-control">
                  ${typeValue && !window.Store.ACCOUNT_TYPES.includes(typeValue) ? `<option value="${escapeAttr(typeValue)}" selected>${esc(typeValue)}</option>` : '' /* 1.5.0 (BUG-175): a type from a file is kept */}
                  ${window.Store.ACCOUNT_TYPES.map(v => `<option value="${v}" ${typeValue === v ? 'selected' : ''}>${window.Store.accountTypeLabel(v)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label">${window.I18n.t('form.icon')}</label>
                <div id="acc-icon-trigger" class="touch-target" style="width: 100%; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--bg-surface); cursor: pointer; display: flex; align-items: center; justify-content: center; min-height: var(--target-size);">
                  <i id="acc-icon-preview" data-lucide="${iconValue}"></i>
                </div>
              </div>
            </div>

            <div class="form-group" style="margin-bottom: var(--space-5);">
              <label class="form-label" for="btn-acc-currency">${window.I18n.t('account.currency')}</label>
              <button type="button" id="btn-acc-currency" class="form-control acc-currency-btn" aria-haspopup="dialog">
                <span id="acc-currency-label">${esc(window.Store.currencyLabel(currencyValue))}</span>
                <i data-lucide="chevron-down" aria-hidden="true"></i>
              </button>
              <select id="edit-acc-currency" hidden tabindex="-1" aria-hidden="true">
                ${unlistedCcyOption}${listedCcys.map(c => `<option value="${c}" ${currencyValue === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
              <p style="font-size: var(--text-xs); color: var(--text-tertiary); margin: 4px 0 0 2px;">${window.I18n.t('account.currencyHint')}</p>
            </div>

            <div class="form-group" style="margin-bottom: var(--space-5);">
              <label class="form-label">${window.I18n.t('account.color')}</label>
              <div id="acc-color-picker" style="display: flex; flex-wrap: wrap; gap: 10px; padding: 4px 0;" role="radiogroup" aria-label="${window.I18n.t('account.color')}">
                ${(window.Store.ACCOUNT_COLORS || []).map(c => {
                  const isSelected = c.toLowerCase() === (colorValue || '').toLowerCase();
                  return `
                    <button type="button" class="color-swatch-btn ${isSelected ? 'active' : ''}" data-color="${c}" aria-label="${window.I18n.t('account.selectColorAria', { color: c })}" style="width: 34px; height: 34px; border-radius: 50%; background-color: ${c}; border: ${isSelected ? '3px solid var(--color-primary)' : '2px solid transparent'}; cursor: pointer; transition: transform 0.2s, border-color 0.2s; transform: ${isSelected ? 'scale(1.15)' : 'scale(1)'}; box-shadow: 0 2px 6px rgba(0,0,0,0.15);" role="radio" aria-checked="${isSelected}"></button>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="form-group">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                <label class="form-label" for="edit-acc-balance" style="margin-bottom: 0;">${window.I18n.t('account.openingBalance')}</label>
                <div style="display: flex; background: var(--bg-surface-sunken); border-radius: 14px; padding: 2px;" role="group" aria-label="${window.I18n.t('account.balanceSignAria')}">
                  <button type="button" id="btn-ob-pos" class="btn hit-target" style="padding: 2px 10px; font-size: 11px; min-height: 0; height: 24px; border-radius: 12px; font-weight: 600; ${!isNegativeOb ? 'background: var(--color-primary); color: var(--text-on-primary);' : 'background: transparent; color: var(--text-secondary);'}" aria-pressed="${!isNegativeOb}">${window.I18n.t('account.positive')}</button>
                  <button type="button" id="btn-ob-neg" class="btn hit-target" style="padding: 2px 10px; font-size: 11px; min-height: 0; height: 24px; border-radius: 12px; font-weight: 600; ${isNegativeOb ? 'background: var(--color-danger); color: var(--text-on-danger);' : 'background: transparent; color: var(--text-secondary);'}" aria-pressed="${isNegativeOb}">${window.I18n.t('account.negative')}</button>
                </div>
              </div>
              <div style="position: relative;">
                <span id="ob-sign-symbol" style="position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: ${isNegativeOb ? 'var(--color-expense)' : 'var(--text-tertiary)'}; font-size: 1rem; pointer-events: none; font-family: var(--font-family-display); font-weight: 600;" aria-hidden="true">${isNegativeOb ? '-' : ''}${currSym}</span>
                <input type="text" id="edit-acc-balance" class="form-control" value="${Math.abs(currentObAmt).toFixed(obDp)}" placeholder="${obZero}" inputmode="numeric" style="padding-left: ${(isNegativeOb ? 38 : 30) + (Array.from(currSym).length - 1) * 10}px; ${isNegativeOb ? 'color: var(--color-expense);' : ''}">
              </div>
              <p style="font-size: var(--text-xs); color: var(--text-tertiary); margin: 4px 0 0 2px;">${window.I18n.t('account.negativeHint')}</p>
            </div>

            <div class="form-group" style="margin-bottom: var(--space-5);">
              <label class="form-label" for="edit-acc-date">${window.I18n.t('account.openingBalanceDate')}</label>
              <input type="date" id="edit-acc-date" class="form-control" value="${escapeAttr(currentObDate)}" aria-describedby="edit-acc-date-note">
              <p id="edit-acc-date-note" role="status" style="font-size: var(--text-xs); color: var(--text-secondary); margin: 4px 0 0 2px;"${currentObDate > window.Store._todayYMD() ? '' : ' hidden'}>${window.I18n.t('account.futureDateNote')}</p>
            </div>

            <div style="display: flex; align-items: center; justify-content: space-between; padding-top: var(--space-2);">
              <div style="flex: 1;">
                <label class="form-label" style="margin-bottom: 0; cursor: pointer;" for="edit-acc-default">${window.I18n.t('account.setDefault')}</label>
                <p style="font-size: var(--text-xs); color: var(--text-tertiary); margin: 2px 0 0 4px;">${window.I18n.t('account.setDefaultHint')}</p>
              </div>
              <label class="toggle-switch">
                <input type="checkbox" id="edit-acc-default" ${isDefault ? 'checked' : ''}>
                <span class="slider"></span>
              </label>
            </div>
            
            <style>
              .toggle-switch { position: relative; display: inline-block; width: 50px; height: 28px; flex-shrink: 0; }
              .toggle-switch input { opacity: 0; width: 0; height: 0; }
              .toggle-switch .slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: #ccc; transition: .3s; border-radius: 34px; }
              .toggle-switch .slider:before { position: absolute; content: ""; height: 20px; width: 20px; left: 4px; bottom: 4px; background-color: white; transition: .3s; border-radius: 50%; }
              .toggle-switch input:checked + .slider { background-color: var(--color-primary); }
              .toggle-switch input:checked + .slider:before { transform: translateX(22px); }
            </style>
          </div>

          <button id="btn-edit-acc-save" class="btn btn-primary" style="width: 100%; padding: var(--space-4); font-size: 1.1rem; border-radius: var(--radius-lg); margin-bottom: 8px;">${isEdit ? window.I18n.t('account.saveChanges') : window.I18n.t('account.createAccount')}</button>

          ${isEdit ? `
          <button id="btn-edit-acc-delete" class="btn" style="width: 100%; padding: var(--space-4); color: var(--color-expense); background: var(--color-expense-bg); border-radius: var(--radius-lg); font-weight: 600;">${window.I18n.t('account.deleteAccount')}</button>
          ` : ''}

          <p class="text-secondary" style="text-align: center; font-size: var(--text-sm); margin-top: var(--space-4);">${isEdit ? window.I18n.t('account.txAssociated', { count: txCount }) : window.I18n.t('account.enterOpeningHint')}</p>
        </div>
      `;
    },

    attachEvents(container, state) {
      window.StackdHydrateIcons();
      if (window.Views._attachProLocked(container, '#dashboard')) return; // v1.13
      const params = window.Router ? window.Router.getParams() : {};
      const accountId = params.id;
      const account = accountId ? state.accounts.find(a => a.id === accountId) : null;

      const currentOb = account ? state.transactions.find(
        t => t.accountId === account.id && t.type === 'opening_balance'
      ) : null;
      const currentObAmt = currentOb ? currentOb.amount : 0;
      let isNegativeOb = currentObAmt < 0;
      let currSym = window.Store.getCurrencySymbol((account && account.currency) || window.Store.getState().currency); // v1.02

      let selectedIcon = account ? account.icon : 'wallet';
      let selectedColor = account ? account.color : ((window.Store.ACCOUNT_COLORS || [])[state.accounts.length % (window.Store.ACCOUNT_COLORS || []).length] || '#0075EB');

      const swatches = container.querySelectorAll('.color-swatch-btn');
      swatches.forEach(btn => {
        btn.addEventListener('click', () => {
          selectedColor = btn.dataset.color;
          swatches.forEach(s => {
            const isSelected = s.dataset.color.toLowerCase() === selectedColor.toLowerCase();
            s.style.border = isSelected ? '3px solid var(--color-primary)' : '2px solid transparent';
            s.style.transform = isSelected ? 'scale(1.15)' : 'scale(1)';
            s.setAttribute('aria-checked', isSelected ? 'true' : 'false');
            s.classList.toggle('active', isSelected);
          });
        });
      });

      const iconTrigger = container.querySelector('#acc-icon-trigger');
      if (iconTrigger) {
        iconTrigger.addEventListener('click', () => {
          window.Components.IconPicker.show({
            context: 'account', // v0.66: banking icon set, disjoint from categories
            initialIcon: selectedIcon,
            onSelect: (icon) => {
              selectedIcon = icon;
              // 1.2.2: hydration has already swapped the <i> for an <svg>, and
              // a data-lucide on that svg is never read again — so the field
              // kept the old icon until save. Put back a fresh <i> and hydrate.
              iconTrigger.innerHTML = `<i id="acc-icon-preview" data-lucide="${window.I18n.esc(icon)}"></i>`;
              window.StackdHydrateIcons(iconTrigger);
            }
          });
        });
      }

      // v1.02: the opening-balance prefix live-follows the currency choice
      const ccySelect = document.getElementById('edit-acc-currency');
      // 1.0.3 (BUG-46): the Opening Balance field's decimals (JPY 0, EUR 2)
      let obDp = window.Store.currencyDigits(ccySelect ? ccySelect.value : ((account && account.currency) || window.Store.getState().currency));
      // 1.0.3 (BUG-46, review): the field shows the figure ROUNDED to the
      // currency's decimals. obBase keeps the unrounded figure and obAutoText
      // the text generated from it: while the field still shows that text, a
      // save sends obBase (a rename never rewrites ¥123.45 as ¥123) and a
      // currency flip re-formats from obBase (EUR 12.50 → JPY → EUR keeps .50).
      const obFieldInit = document.getElementById('edit-acc-balance');
      let obBase = Math.abs(currentObAmt);
      let obAutoText = obFieldInit ? obFieldInit.value : '';
      // 1.3.0 (PL-2): the row opens the shared picker; Done writes the
      // hidden select and fires its change, so everything below still follows.
      const ccyBtn = document.getElementById('btn-acc-currency');
      if (ccyBtn && ccySelect) {
        ccyBtn.addEventListener('click', () => {
          window.Components.CurrencyPicker.show({
            title: window.I18n.t('account.currency'),
            selected: ccySelect.value,
            onDone: (code, close) => {
              if (!Array.from(ccySelect.options).some(o => o.value === code)) {
                const opt = document.createElement('option');
                opt.value = code;
                opt.textContent = code;
                ccySelect.appendChild(opt);
              }
              ccySelect.value = code;
              ccySelect.dispatchEvent(new Event('change'));
              close();
              ccyBtn.focus();
            }
          });
        });
      }
      if (ccySelect) {
        ccySelect.addEventListener('change', () => {
          const ccyLabel = document.getElementById('acc-currency-label');
          if (ccyLabel) ccyLabel.textContent = window.Store.currencyLabel(ccySelect.value);
          currSym = window.Store.getCurrencySymbol(ccySelect.value);
          // 1.0.3 (BUG-46): the same figure, in the new currency's decimals
          const field = document.getElementById('edit-acc-balance');
          const shown = field ? parseFloat(field.value) : NaN;
          obDp = window.Store.currencyDigits(ccySelect.value);
          if (field) {
            if (field.value !== obAutoText) obBase = Number.isFinite(shown) ? shown : 0;
            field.placeholder = (0).toFixed(obDp);
            field.value = obBase.toFixed(obDp);
            obAutoText = field.value;
          }
          updateObSignUI();
        });
      }

      const obInput  = document.getElementById('edit-acc-balance');
      // 1.5.0 (BUG-193): an account that opens in the future counts nothing until then
      const obDateEl = container.querySelector('#edit-acc-date');
      const obDateNote = container.querySelector('#edit-acc-date-note');
      if (obDateEl && obDateNote) {
        const syncObNote = () => { obDateNote.hidden = !(obDateEl.value > window.Store._todayYMD()); };
        obDateEl.addEventListener('input', syncObNote);
        obDateEl.addEventListener('change', syncObNote);
      }
      const btnObPos = container.querySelector('#btn-ob-pos');
      const btnObNeg = container.querySelector('#btn-ob-neg');
      const obSignSymbol = container.querySelector('#ob-sign-symbol');

      const updateObSignUI = () => {
        if (btnObPos && btnObNeg) {
          if (isNegativeOb) {
            btnObNeg.style.background = 'var(--color-expense)';
            btnObNeg.style.color = 'white';
            btnObNeg.setAttribute('aria-pressed', 'true');
            btnObPos.style.background = 'transparent';
            btnObPos.style.color = 'var(--text-secondary)';
            btnObPos.setAttribute('aria-pressed', 'false');
          } else {
            btnObPos.style.background = 'var(--color-primary)';
            btnObPos.style.color = 'white';
            btnObPos.setAttribute('aria-pressed', 'true');
            btnObNeg.style.background = 'transparent';
            btnObNeg.style.color = 'var(--text-secondary)';
            btnObNeg.setAttribute('aria-pressed', 'false');
          }
        }
        if (obSignSymbol) {
          obSignSymbol.textContent = (isNegativeOb ? '-' : '') + currSym;
          obSignSymbol.style.color = isNegativeOb ? 'var(--color-expense)' : 'var(--text-tertiary)';
        }
        if (obInput) {
          // 1.3.0 (PL-2): a sign of several characters ('CHF', 'kr') needs the room
          fitAmountSign(obInput, obSignSymbol, (isNegativeOb ? 38 : 30) + (Array.from(currSym).length - 1) * 10);
          obInput.style.color = isNegativeOb ? 'var(--color-expense)' : '';
        }
      };

      fitAmountSign(obInput, obSignSymbol, (isNegativeOb ? 38 : 30) + (Array.from(currSym).length - 1) * 10); // 1.3.0 (PL-2)

      if (btnObPos) {
        btnObPos.addEventListener('click', () => {
          isNegativeOb = false;
          updateObSignUI();
        });
      }

      if (btnObNeg) {
        btnObNeg.addEventListener('click', () => {
          isNegativeOb = true;
          updateObSignUI();
        });
      }

      const typeSelect = container.querySelector('#edit-acc-type');
      if (typeSelect && !account) {
        typeSelect.addEventListener('change', () => {
          if (typeSelect.value === 'Credit card') {
            isNegativeOb = true;
            updateObSignUI();
          }
        });
      }

      // Scenario A: Opening Balance edited → strict numeric input (0-9 only), right-to-left decimal shift
      if (obInput) {
        // 1.0.3 (BUG-46): minor units of the account's currency (10^obDp)
        const processDecimalShift = () => {
          const rawDigits = obInput.value.replace(/\D/g, '').slice(0, 12);
          const minor = parseInt(rawDigits || '0', 10);
          const value = minor / Math.pow(10, obDp);
          obInput.value = value.toFixed(obDp);
          return isNegativeOb ? -value : value;
        };

        // Strict numeric input: allow navigation/control keys, block non-digits (0-9 only)
        obInput.addEventListener('keydown', (e) => {
          if (
            e.key === 'Backspace' ||
            e.key === 'Delete' ||
            e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight' ||
            e.key === 'Tab' ||
            e.key === 'Enter' ||
            e.key === 'Escape' ||
            e.key === 'Home' ||
            e.key === 'End' ||
            e.ctrlKey ||
            e.metaKey
          ) {
            return;
          }
          if (!/^[0-9]$/.test(e.key)) {
            e.preventDefault();
          }
        });

        // Decimal shift filling on input
        obInput.addEventListener('input', () => {
          processDecimalShift();
        });

        // 1.0.3 (BUG-42): a paste is selection-aware. Over the whole field
        // (all selected, or the field still reads zero) the text is an AMOUNT,
        // read by Store.parseAmount ('1.234,56' → 1234.56, '1500' → 1500.00,
        // '99.9' → 99.90; a minus sets Negative, a positive never clears it).
        // Into part of the field, its digits replace the selection and the
        // usual decimal shift runs. It used to append every pasted digit.
        const onObPaste = (text) => {
          const v = obInput.value;
          const s = typeof obInput.selectionStart === 'number' ? obInput.selectionStart : v.length;
          const en = typeof obInput.selectionEnd === 'number' ? obInput.selectionEnd : v.length;
          const whole = (s === 0 && en === v.length) || !/[1-9]/.test(v);
          if (whole) {
            const n = window.Store.parseAmount(text);
            if (n === null) return;
            if (Number.isNaN(n) || Math.abs(n) >= 1e10) {
              showFieldError(obInput, window.I18n.t('form.amountInvalid', { example: window.Store.amountExample() }));
              return;
            }
            if (n < 0) { isNegativeOb = true; updateObSignUI(); }
            clearFieldError(obInput);
            obInput.value = Math.abs(n).toFixed(obDp);
            return;
          }
          obInput.value = v.slice(0, s) + String(text || '').replace(/\D/g, '') + v.slice(en);
          processDecimalShift();
        };
        obInput.addEventListener('paste', (e) => {
          e.preventDefault();
          const cd = e.clipboardData || window.clipboardData;
          onObPaste(cd ? cd.getData('text') : '');
        });
        // Gboard's clipboard chip inserts without a 'paste' event.
        obInput.addEventListener('beforeinput', (e) => {
          if (e.inputType !== 'insertFromPaste') return;
          const text = e.data != null ? e.data : (e.dataTransfer ? e.dataTransfer.getData('text') : null);
          if (text == null) return; // nothing readable: the input listener's shift handles it
          e.preventDefault();
          onObPaste(text);
        });
      }

      const btnSave = document.getElementById('btn-edit-acc-save');
      if (btnSave) {
        // 1.0.3 (BUG-137): a named save, so the opening-date sheet can re-run
        // it (opts.skipOpening) after the user's choice.
        const saveAccount = (opts = {}) => {
          const nameInput = document.getElementById('edit-acc-name');
          const name = window.Store._collapseName(nameInput.value); // 1.0.3 (BUG-153): whitespace runs collapsed
          const obText = document.getElementById('edit-acc-balance').value;
          const absOb = obText === obAutoText ? obBase : (parseFloat(obText) || 0); // 1.0.3 (BUG-46, review): unrounded while untouched
          const ob = isNegativeOb ? -absOb : absOb;
          const dDate = document.getElementById('edit-acc-date').value;
          const type = document.getElementById('edit-acc-type').value;
          const makeDefault = document.getElementById('edit-acc-default').checked;

          if (!name) {
            // 1.0.1 (BUG-18): the field may sit above the fold — message,
            // scroll into view and focus instead of an off-screen 1 s flash.
            showFieldError(nameInput, window.I18n.t('account.nameRequired'));
            return;
          }
          // 1.0.2 (BUG-30): unique names (trimmed, case-insensitive, any
          // currency/type) — backups identify accounts by name, and a restore
          // merged two "Visa" accounts into one. Checked only when the name
          // changes, so an existing duplicate can still save other edits.
          // showFieldError writes textContent: the name is NOT escaped here.
          const nameChanged = !account || window.Store._nameKey(name) !== window.Store._nameKey(account.name); // 1.0.3 (BUG-153)
          const clash = nameChanged ? window.Store.findAccountByName(name, account ? account.id : undefined) : null;
          if (clash) {
            showFieldError(nameInput, window.I18n.t('account.duplicateName', { name: clash.name }));
            return;
          }

          if (account) {
            // 1.0.2 (BUG-25): an untouched save (rename, colour) creates no opening
            // balance on an account that has none. An empty date (the Android
            // picker's Clear) means the prefilled one (D-U2-8).
            const dateEl = document.getElementById('edit-acc-date');
            const obDate = dDate || dateEl.defaultValue;
            const obTouched = !!currentOb || absOb !== 0 || obDate !== dateEl.defaultValue;
            // 1.0.3 (BUG-137): a later opening date silently dropped every
            // earlier row from balances, budgets and charts (and History).
            // Only rows NEWLY left out count, so a rename never asks.
            if (obTouched && !opts.skipOpening) {
              const imp = window.Store.openingDateImpact(account.id, obDate);
              if (imp.count > 0) {
                const ODS = window.Components.OpeningDateSheet;
                const amount = (window.Store.moneySign(imp.net, account.currency) > 0 ? '+' : '') + window.Store.formatCurrency(imp.net, account.currency); // 1.3.2 (BUG-221)
                ODS.show({
                  title: window.I18n.t('openingDate.accountTitle'),
                  bodyHtml: [window.I18n.t('openingDate.accountBody', { count: imp.count, amount: esc(amount), date: esc(ODS.fmtDate(obDate)) })],
                  primaryHtml: window.I18n.t('openingDate.useEarliest', { date: esc(ODS.fmtDate(imp.earliest)) }),
                  onPrimary: () => { dateEl.value = imp.earliest; saveAccount({ ...opts, skipOpening: true }); },
                  anywayHtml: window.I18n.t('openingDate.changeAnyway'),
                  onAnyway: () => saveAccount({ ...opts, skipOpening: true })
                });
                return;
              }
            }
            const ccyValue = document.getElementById('edit-acc-currency').value;
            // 1.5.0 (BUG-48): a new currency relabels every amount and may take
            // the account out of the totals — said once, before the save.
            const rowCount = window.Store.getState().transactions.filter(t => t.accountId === account.id).length;
            const oldCcy = account.currency || window.Store.getState().currency;
            if (ccyValue !== oldCcy && rowCount > 0 && !opts.ccyOk) {
              const base = window.Store.getState().currency;
              window.Components.Modal.show({
                title: window.I18n.t('account.ccyChange.title'),
                content: `<p style="margin: 0 0 var(--space-3);">${window.I18n.t('account.ccyChange.body', { count: rowCount, from: esc(oldCcy), to: esc(ccyValue) })}</p>`
                  + (ccyValue !== base && oldCcy === base ? `<p style="margin: 0;">${window.I18n.t('account.ccyChange.out', { base: esc(base) })}</p>` : ''),
                saveText: window.I18n.t('openingDate.changeAnyway'),
                onSave: (close) => { close(); saveAccount({ ...opts, ccyOk: true }); }
              });
              return;
            }
            window.Store.dispatch('UPDATE_ACCOUNT', {
              id: account.id,
              name,
              ...(obTouched ? { openingBalance: ob, openingDate: obDate } : {}),
              icon: selectedIcon,
              color: selectedColor,
              type: type,
              // v1.02; 1.0.3 (BUG-154): sent only when it changed
              ...(ccyValue !== account.currency ? { currency: ccyValue } : {})
            });
            if (makeDefault) {
              window.Store.dispatch('SET_DEFAULT_ACCOUNT', account.id);
            } else if (state.defaultAccountId === account.id) {
              window.Store.dispatch('SET_DEFAULT_ACCOUNT', '');
            }
          } else {
            // v1.13 Stack'd Pro: belt and braces for the free-plan cap (the
            // locked page normally never renders this button).
            if (window.Pro && !window.Pro.canAddAccount(window.Store.getState())) { window.Components.ProLockModal.show({ feature: 'accounts' }); return; }
            // New account logic needs to handle ID creation first or dispatch to a specific handler that returns the ID
            // For now, we'll just dispatch and hope for the best, or better, let the store handle it.
            const newId = window.StackdDB.generateId();
            window.Store.dispatch('ADD_ACCOUNT', { 
              id: newId,
              name, 
              openingBalance: ob, 
              openingDate: dDate,
              icon: selectedIcon,
              color: selectedColor,
              type: type,
              currency: document.getElementById('edit-acc-currency').value // v1.02
            });
            if (makeDefault) {
              window.Store.dispatch('SET_DEFAULT_ACCOUNT', newId);
            }
          }
          leaveTo('#dashboard'); // 1.0.2 (BUG-87): Back never reopens the account form
        };
        btnSave.addEventListener('click', () => saveAccount());
      }

      const btnDelete = document.getElementById('btn-edit-acc-delete');
      if (btnDelete && account) {
        btnDelete.addEventListener('click', () => {
          window.Components.Modal.show({
            title: window.I18n.t('account.deleteTitle'),
            // 1.0.2 (BUG-24): the name is user text going into the sheet's
            // innerHTML, and I18n.t does not escape params. Escaped exactly
            // once, with the file-local esc(): no dependency on a fresh
            // i18n.js (a cached pre-1.0.2 copy has no I18n.esc).
            content: `<p>${window.I18n.t('account.deleteConfirm', { name: esc(account.name) })} <strong>${window.I18n.t('account.deleteWarning')}</strong></p>`,
            saveText: window.I18n.t('common.cancel'),
            showDelete: true,
            // 1.0.1 (BUG-20): labelled up front (was a 10ms setTimeout relabel).
            deleteText: window.I18n.t('account.deleteEverything'),
            onSave: (closeModal) => closeModal(),
            onDelete: (closeModal) => {
              window.Store.dispatch('DELETE_ACCOUNT', { id: account.id });
              closeModal();
              leaveTo('#dashboard'); // 1.0.2 (BUG-87)
            }
          });
        });
      }
    }
  },

  // ── Debt rebuild Phase 3 (v0.71): shared helpers for the loan views ───────
  // docs/debt-rebuild-plan.md §3 (nav conventions) + §8 Phase 3. All money
  // formatting goes through Store.formatCurrency; all math through LoanEngine.
  _DebtShared: {
    // v0.89 P8d: label holds an i18n KEY (resolved via I18n.t at render time so
    // live language switches reach these), never display text.
    TYPES: {
      mortgage: { label: 'debt.type.mortgage', icon: 'building-2' },
      personal: { label: 'debt.type.personal', icon: 'wallet' },
      installment: { label: 'debt.type.installment', icon: 'percent' }
    },

    // Working copy of the simulator form; lives outside the store so wholesale
    // re-renders can't wipe user input, and survives the form → results round
    // trip. Cleared by the form's ✕ and after a save/promote.
    draft: null,

    esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[c]));
    },

    fmtC(cents) { return window.Store.formatCurrency((cents || 0) / 100); },

    fmtDate(ymd) {
      if (!ymd) return '';
      const p = String(ymd).split('-');
      // 1.5.0 (security review): escaped here — a loan's dates come from its
      // Config JSON, and every caller prints this into markup
      return this.esc(`${p[2]}/${p[1]}/${p[0].slice(2)}`);
    },

    durationLabel(config) {
      const key = config.durationUnit === 'months' ? 'debt.duration.months' : 'debt.duration.years';
      return window.I18n.t(key, { count: config.duration });
    },

    summary(config) {
      try {
        return window.LoanEngine.simulate({ ...config, computeSavings: false });
      } catch (e) {
        return null;
      }
    },

    todayYMD() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },

    // 1.0.3 (BUG-145): money fields are text inputs read by Store.parseAmount,
    // so a prefill is the plain cents-rounded figure ('12345.6'), never a
    // locale format the reader could take for grouping.
    _moneyDraft(x) {
      return String(Math.round(x * 100) / 100);
    },

    // 1.0.3 (BUG-145, BUG-71): a rate is a plain percent with a decimal comma
    // or point and an optional %; no grouping, no sign. Anything else, blank
    // included, is NaN, so the engine reports E_RATE instead of a 0% loan.
    parseRate(raw) {
      const s = String(raw == null ? '' : raw).trim().replace(/\s*%$/, '');
      return /^(\d+([.,]\d*)?|[.,]\d+)$/.test(s) ? /* 1.5.0 (BUG-212): ".5" and "5." too */ Number(s.replace(',', '.')) : NaN;
    },

    newDraft(type, loan) {
      if (loan && loan.config) {
        const c = loan.config;
        return {
          key: 'id:' + loan.id,
          editingLoanId: loan.id,
          type: this.TYPES[c.type] ? c.type : 'personal',
          principal: c.principal != null ? this._moneyDraft(c.principal) : '', // 1.0.3 (BUG-145)
          downPayment: c.downPayment ? this._moneyDraft(c.downPayment) : '',
          duration: c.duration != null ? String(c.duration) : '',
          durationUnit: c.durationUnit || 'years',
          annualRate: c.annualRate != null ? String(c.annualRate) : '',
          firstPaymentDate: c.firstPaymentDate || '',
          amortization: c.amortization || 'french',
          firstInstallmentInterestOnly: !!c.firstInstallmentInterestOnly,
          interestOnlyExtendsDuration: c.interestOnlyExtendsDuration !== false,
          rateChanges: (c.rateChanges || []).map(rc => ({ ...rc })),
          earlyRepayments: (c.earlyRepayments || []).map(er => ({ ...er })),
          additionalExpenses: (c.additionalExpenses || []).map(ex => ({ ...ex }))
        };
      }
      const t = this.TYPES[type] ? type : 'personal';
      const today = this.todayYMD();
      return {
        key: 'type:' + t,
        editingLoanId: null,
        type: t,
        principal: '',
        downPayment: '',
        duration: '',
        durationUnit: t === 'installment' ? 'months' : 'years',
        annualRate: t === 'installment' ? '0' : '',
        firstPaymentDate: window.LoanEngine.addMonthsClamped(today, 1, Number(today.slice(8, 10))),
        amortization: 'french',
        firstInstallmentInterestOnly: false,
        interestOnlyExtendsDuration: true,
        rateChanges: [],
        earlyRepayments: [],
        additionalExpenses: []
      };
    },

    // v0.71 Phase 4 ── progress + recurring-expense tracking ─────────────────

    // Never round up to "100%" while money is still owed — the figure sits
    // right next to a non-zero "remaining" and would read as a bug.
    pctLabel(progress) {
      if (!progress) return '0';
      if (progress.isPaidOff) return '100';
      return String(Math.min(99, Math.floor(progress.pct)));
    },

    progressBar(progress) {
      const pct = progress ? progress.pct : 0;
      return `
        <div style="height: 8px; border-radius: 4px; background: var(--bg-surface-sunken); overflow: hidden;">
          <div style="height: 100%; width: ${pct.toFixed(1)}%; background: var(--color-primary); border-radius: 4px; transition: width 0.3s ease;"></div>
        </div>`;
    },

    // Hands the loan's monthly payment to the normal New Log form, prefilled and
    // armed as a monthly series. The user picks the account and confirms there;
    // the store links the loan only once that series actually exists.
    // Only genuinely amortizing instalments due today or later can be armed:
    // back-dating a series would fabricate historical expenses, and the
    // interest-only stub would under-charge every month of the series.
    // 1.0.1 (BUG-15): "today or later" — an instalment due today is still
    // trackable. A paid-off loan offers nothing, even on its final payment
    // day (that row is already counted as paid).
    trackablePayment(progress) {
      return progress && !progress.isPaidOff ? progress.nextRegularPayment : null;
    },

    startRecurringPrefill(loan) {
      const progress = window.Store.getLoanProgress(loan);
      const next = this.trackablePayment(progress);
      if (!next) return;
      const seriesId = window.StackdDB.generateId();
      const state = window.Store.getState();
      window.Store.dispatch('SET_PENDING_LOAN_LINK', { loanId: loan.id, seriesId });
      window._draftTxFormState = {
        type: 'expense',
        amount: window.Store.amountInputText(next.amountC / 100), // 1.5.0 (BUG-158)
        account: state.defaultAccountId || '',
        category: 'cat_debt',
        date: next.date,
        note: window.I18n.t('debt.paymentNote', { name: loan.name }),
        isRecurrent: true,
        recurrenceInterval: '1',
        recurrenceFreq: 'months',
        recurrenceEndDate: progress.lastPaymentDate,
        recurrenceSeriesId: seriesId
      };
      window.Router.navigate('#add');
    },

    // Offer shown right after a loan lands in My Loans, and from the loan's own
    // detail screen while it isn't tracked yet.
    offerRecurringExpense(loan) {
      const progress = window.Store.getLoanProgress(loan);
      const next = this.trackablePayment(progress);
      if (!next) return;
      const hasAccounts = (window.Store.getState().accounts || []).length > 0;

      // Payments only stay constant for plain French loans; anything that
      // reprices mid-schedule makes a fixed recurring amount an approximation.
      const varies = loan.config.amortization === 'italian'
        || loan.config.firstInstallmentInterestOnly
        || (loan.config.rateChanges || []).length > 0
        || (loan.config.earlyRepayments || []).length > 0;

      // 1.0.1 (BUG-16): ask the store's own 60-month window rule
      // (_clampRecurrenceEndDate — it mutates its argument, hence the fresh
      // literal) instead of re-deriving it, and name the date the series will
      // actually stop at: the window is inclusive, so a count ("60 payments")
      // was off by one.
      const seriesEnd = window.Store._clampRecurrenceEndDate({ startDate: next.date, endDate: progress.lastPaymentDate }).endDate;
      const capped = seriesEnd !== progress.lastPaymentDate;

      const noteLine = (text) => `<div style="font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.5; margin-top: var(--space-2);">${text}</div>`;

      window.Components.Modal.show({
        title: window.I18n.t('debt.track.title'),
        content: `
          <p style="font-size: var(--text-sm); color: var(--text-secondary); line-height: 1.6; margin: 0 0 var(--space-3);">
            ${window.I18n.t('debt.track.body', {
              amount: `<strong style="color: var(--text-primary);">${this.fmtC(next.amountC)}</strong>`,
              date: this.fmtDate(next.date),
              name: this.esc(loan.name)
            })}
          </p>
          ${hasAccounts ? '' : noteLine(window.I18n.t('debt.track.needAccount'))}
          ${varies ? noteLine(window.I18n.t('debt.track.varies')) : ''}
          ${capped ? noteLine(window.I18n.t('debt.track.capped', { date: this.fmtDate(seriesEnd) })) : ''}
        `,
        saveText: hasAccounts ? window.I18n.t('debt.track.cta') : window.I18n.t('common.ok'),
        // Without an account the sheet is info-only: its single OK dismisses it
        showCancel: hasAccounts,
        onSave: (close) => {
          close();
          if (hasAccounts) this.startRecurringPrefill(loan);
        }
      });
    },

    // 1.0.3 (BUG-145, BUG-71): amounts through Store.parseAmount (Italian
    // '250.000' is 250000, not 250). Blank money is 0 (the engine's "greater
    // than zero"); an unreadable amount stays NaN and engineError explains the
    // format. A decimal duration and a blank rate reach the engine as typed,
    // so E_DURATION / E_RATE fire instead of a truncated or 0% loan.
    buildConfig(d) {
      const money = (v) => { const n = window.Store.parseMoneyInput(v); return n === null ? 0 : n; };
      const dur = String(d.duration == null ? '' : d.duration).trim();
      return {
        type: d.type,
        principal: money(d.principal),
        downPayment: d.type === 'mortgage' ? money(d.downPayment) : 0,
        duration: dur === '' ? 0 : Number(dur),
        durationUnit: d.durationUnit,
        annualRate: this.parseRate(d.annualRate),
        firstPaymentDate: d.firstPaymentDate,
        amortization: d.amortization,
        firstInstallmentInterestOnly: d.firstInstallmentInterestOnly,
        interestOnlyExtendsDuration: d.interestOnlyExtendsDuration,
        rateChanges: d.rateChanges.map(rc => ({ ...rc })),
        earlyRepayments: d.earlyRepayments.map(er => ({ ...er })),
        additionalExpenses: d.additionalExpenses.map(ex => ({ ...ex }))
      };
    }
  },

  // ── Hub: type tiles + saved simulations + tracked loans (#debt) ───────────
  DebtHubView: {
    render(state) {
      const S = window.Views._DebtShared;
      const loans = state.loans || [];
      const sims = loans.filter(l => l.kind === 'sim');
      const active = loans.filter(l => l.kind !== 'sim');

      const tile = (type, extraStyle) => {
        const t = S.TYPES[type];
        return `
          <div class="card debt-type-tile" data-type="${type}" role="button" tabindex="0" aria-label="${window.I18n.t('debt.simulateAria', { type: window.I18n.t(t.label) })}" style="cursor: pointer; display: flex; align-items: center; gap: var(--space-3); ${extraStyle || ''}">
            <div class="list-item-icon" style="flex-shrink: 0;"><i data-lucide="${t.icon}"></i></div>
            <div>
              <div style="font-weight: 700; font-size: var(--text-sm);">${window.I18n.t(t.label)}</div>
              <div style="color: var(--text-tertiary); font-size: var(--text-xs);">${window.I18n.t('debt.simulate')}</div>
            </div>
          </div>`;
      };

      const loanRow = (loan, cssClass) => {
        const t = S.TYPES[(loan.config && loan.config.type)] || S.TYPES.personal;
        const sum = loan.config ? S.summary(loan.config) : null;
        const subtitle = sum
          ? `${S.fmtC(sum.financedPrincipalC)} · ${loan.config.annualRate}% · ${S.durationLabel(loan.config)}`
          : window.I18n.t('debt.invalidConfig');
        const value = sum
          ? `${S.fmtC(sum.initialPaymentC)}<div style="font-size: var(--text-xs); color: var(--text-tertiary); font-weight: 500; text-align: right;">${window.I18n.t('debt.perMonth')}</div>`
          : '—';
        return `
          <div class="list-item ${cssClass}" data-id="${loan.id}" role="button" tabindex="0" style="cursor: pointer;">
            <div class="list-item-icon"><i data-lucide="${t.icon}"></i></div>
            <div class="list-item-content">
              <div class="list-item-title">${S.esc(loan.name)}</div>
              <div class="list-item-subtitle">${subtitle}</div>
            </div>
            <div class="list-item-value">${value}</div>
          </div>`;
      };

      // v0.71 Phase 4: tracked loans get amortized paid/remaining progress
      const activeCard = (loan) => {
        const t = S.TYPES[(loan.config && loan.config.type)] || S.TYPES.personal;
        const p = window.Store.getLoanProgress(loan);
        if (!p) return loanRow(loan, 'debt-loan-item');
        const tracked = !!window.Store.getLoanLinkedTransactions(loan);
        return `
          <div class="card debt-loan-item" data-id="${loan.id}" role="button" tabindex="0" style="cursor: pointer; margin-bottom: var(--space-3);">
            <div style="display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-3);">
              <div class="list-item-icon" style="flex-shrink: 0;"><i data-lucide="${t.icon}"></i></div>
              <div style="flex: 1; min-width: 0;">
                <div class="list-item-title" style="display: flex; align-items: center; gap: 6px;">
                  ${S.esc(loan.name)}
                  ${tracked ? `<span class="debt-tracked-badge" title="${window.I18n.t('debt.trackedBadge')}" aria-label="${window.I18n.t('debt.trackedBadge')}" style="display: inline-flex; color: var(--text-tertiary);"><i data-lucide="refresh-cw" style="width: 13px; height: 13px;"></i></span>` : ''}
                </div>
                <div class="list-item-subtitle">${p.isPaidOff ? window.I18n.t('debt.paidOff') : window.I18n.t('debt.nextShort', { amount: S.fmtC(p.nextPayment ? p.nextPayment.amountC : p.initialPaymentC), date: S.fmtDate(p.nextPayment ? p.nextPayment.date : p.lastPaymentDate) })}</div>
              </div>
              <div style="text-align: right; flex-shrink: 0;">
                <div style="font-family: var(--font-family-display); font-weight: 700;">${S.pctLabel(p)}%</div>
                <div style="font-size: var(--text-xs); color: var(--text-tertiary);">${p.paidCount}/${p.totalCount}</div>
              </div>
            </div>
            ${S.progressBar(p)}
            <div style="display: flex; justify-content: space-between; margin-top: 6px; font-size: var(--text-xs); color: var(--text-secondary);">
              <span>${window.I18n.t('debt.amountPaid', { amount: S.fmtC(p.paidPrincipalC) })}</span>
              <span>${window.I18n.t('debt.amountRemaining', { amount: S.fmtC(p.remainingC) })}</span>
            </div>
          </div>`;
      };

      const simsHtml = sims.length ? `
        <div class="section-title" style="margin-top: var(--space-6);">${window.I18n.t('debt.simulations')}</div>
        ${sims.map(l => loanRow(l, 'debt-sim-item')).join('')}
      ` : '';

      const activeHtml = `
        <div class="section-title" style="margin-top: var(--space-6);">${window.I18n.t('debt.myLoans')}</div>
        ${active.length
          ? active.map(l => activeCard(l)).join('')
          : `<div class="card" id="debt-loans-empty" style="text-align: center; padding: var(--space-6) var(--space-4);">
               <div style="color: var(--text-secondary); font-size: var(--text-sm); max-width: 320px; margin: 0 auto;">${window.I18n.t('debt.noActiveLoans')}</div>
             </div>`}
      `;

      return `
        <div id="debt-hub" class="container" style="padding-bottom: 100px;">
          <h1 class="page-header-title" style="margin-top: var(--space-4); margin-bottom: var(--space-1);">${window.I18n.t('debt.loans')}</h1><!-- 1.2.2 (HG-3): a tab-level page, no back link; the title sits on the shared line -->
          <div style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-5);">${window.I18n.t('debt.hubSubtitle')}</div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3);">
            ${tile('mortgage')}
            ${tile('personal')}
            ${tile('installment', 'grid-column: 1 / -1;')}
          </div>
          ${simsHtml}
          ${activeHtml}
        </div>
      `;
    },

    attachEvents(container) {
      const nav = (el, href) => {
        const go = () => window.Router.navigate(href);
        el.addEventListener('click', go);
        el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      };
      container.querySelectorAll('.debt-type-tile').forEach(el => nav(el, `#debt-sim?type=${el.dataset.type}`));
      container.querySelectorAll('.debt-sim-item, .debt-loan-item').forEach(el => nav(el, `#debt-results?id=${el.dataset.id}`));
      if (window.StackdHydrateIcons) window.StackdHydrateIcons();
    }
  },

  // ── Simulator form (#debt-sim?type=… | ?id=…) ─────────────────────────────
  DebtSimView: {
    render(state) {
      const S = window.Views._DebtShared;
      const params = window.Router.getParams();
      const key = params.id ? 'id:' + params.id : 'type:' + (params.type || 'personal');
      // 1.5.0 (BUG-70): Calculate moves the address on before this form's last
      // render — the results' parameters never rebuild the draft.
      const leaving = String((window.location && window.location.hash) || '').split('?')[0] === '#debt-results';
      if (!S.draft || (!leaving && S.draft.key !== key)) {
        const loan = params.id ? (state.loans || []).find(l => l.id === params.id) : null;
        S.draft = S.newDraft(params.type, loan);
      }
      const d = S.draft;
      // 1.0.1 (BUG-07): an active (tracked) loan is not a simulation
      const editingLoan = d.editingLoanId ? (state.loans || []).find(l => l.id === d.editingLoanId) : null;
      const title = d.editingLoanId
        ? window.I18n.t(editingLoan && editingLoan.kind === 'active' ? 'debt.editLoan' : 'debt.editSimulation')
        : window.I18n.t(S.TYPES[d.type].label);

      // 1.0.3 (BUG-145): amounts and the rate are decimal TEXT inputs (never
      // type="number" for money: it rejects '250.000' / '3,2' per WebView
      // locale and hands back ''). The draft holds what was typed, so every
      // value is escaped back into its attribute.
      return `
        <div id="debt-sim-form" class="container" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
            <h1 class="header-title" style="margin: 0;">${title}</h1>
            <a href="#debt" id="dsim-close" data-router-leave aria-label="${window.I18n.t('debt.closeSimAria')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>

          <div class="amount-input-group">
            <span style="color: var(--text-tertiary); font-size: var(--text-2xl); font-family: var(--font-family-display);" aria-hidden="true">${window.Store.getCurrencySymbol()}</span>
            <label for="dsim-principal" class="visually-hidden">${window.I18n.t('debt.loanAmount')}</label>
            <input type="text" id="dsim-principal" data-moneypad class="amount-input text-expense" placeholder="0.00" inputmode="decimal" autocomplete="off" value="${escapeAttr(d.principal)}" style="width: auto; max-width: 220px;">
          </div>

          <div class="card" style="margin-bottom: var(--space-4);">
            ${d.type === 'mortgage' ? `
              <div class="form-group">
                <label class="form-label" for="dsim-down">${window.I18n.t('debt.downPayment')} <span id="dsim-down-pct" style="color: var(--text-tertiary); font-weight: 500;"></span></label>
                <input type="text" id="dsim-down" data-moneypad class="form-control" placeholder="0.00" inputmode="decimal" autocomplete="off" value="${escapeAttr(d.downPayment)}">
              </div>` : ''}
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3);">
              <div class="form-group">
                <label class="form-label" for="dsim-duration">${window.I18n.t('debt.durationLabel')}</label>
                <input type="number" id="dsim-duration" class="form-control" placeholder="${window.I18n.t('debt.durationPlaceholder')}" step="1" inputmode="numeric" value="${escapeAttr(d.duration)}">
              </div>
              <div class="form-group">
                <label class="form-label" for="dsim-duration-unit">${window.I18n.t('debt.unit')}</label>
                <select id="dsim-duration-unit" class="form-control" style="appearance: none;">
                  <option value="years" ${d.durationUnit === 'years' ? 'selected' : ''}>${window.I18n.t('debt.unitYears')}</option>
                  <option value="months" ${d.durationUnit === 'months' ? 'selected' : ''}>${window.I18n.t('debt.unitMonths')}</option>
                </select>
              </div>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3);">
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label" for="dsim-rate">${window.I18n.t('debt.annualRate')}</label>
                <input type="text" id="dsim-rate" class="form-control" placeholder="${window.I18n.t('debt.ratePlaceholder')}" inputmode="decimal" autocomplete="off" value="${escapeAttr(d.annualRate)}">
              </div>
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label" for="dsim-first-date">${window.I18n.t('debt.firstPayment')}</label>
                <input type="date" id="dsim-first-date" class="form-control" value="${escapeAttr(d.firstPaymentDate)}">
              </div>
            </div>
          </div>

          <div class="card" style="margin-bottom: var(--space-6);">
            <div id="dsim-details-toggle" role="button" tabindex="0" aria-expanded="false" style="display: flex; justify-content: space-between; align-items: center; cursor: pointer;">
              <span style="font-weight: 700;">${window.I18n.t('debt.details')}</span>
              <i data-lucide="chevron-down" id="dsim-details-chevron" style="width: 20px; height: 20px; color: var(--text-tertiary); transition: transform 0.2s;"></i>
            </div>
            <div id="dsim-details-body" style="display: none; padding-top: var(--space-3);">
              <div class="form-group">
                <label class="form-label">${window.I18n.t('debt.paymentType')}</label>
                <div class="chart-toggle-group" id="dsim-amortization">
                  <button type="button" class="chart-toggle-btn ${d.amortization === 'french' ? 'active' : ''}" data-amort="french">${window.I18n.t('debt.amortFrench')}</button>
                  <button type="button" class="chart-toggle-btn ${d.amortization === 'italian' ? 'active' : ''}" data-amort="italian">${window.I18n.t('debt.amortItalian')}</button>
                </div>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); padding: var(--space-2) 0;">
                <span style="font-size: var(--text-sm); font-weight: 600;">${window.I18n.t('debt.ioFirst')}</span>
                <label class="toggle-switch"><input type="checkbox" id="dsim-io" ${d.firstInstallmentInterestOnly ? 'checked' : ''}><span class="slider"></span></label>
              </div>
              <div id="dsim-io-extend-row" style="display: ${d.firstInstallmentInterestOnly ? 'flex' : 'none'}; justify-content: space-between; align-items: center; gap: var(--space-3); padding: var(--space-2) 0;">
                <span style="font-size: var(--text-sm); font-weight: 600; display: inline-flex; align-items: center; gap: 6px;">${window.I18n.t('debt.ioNoExtend')}
                  <button type="button" id="dsim-io-info" class="hit-target" aria-haspopup="dialog" aria-label="${window.I18n.t('debt.ioInfoAria')}" style="display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: -8px 0; padding: 0; border: none; background: none; color: var(--text-secondary); cursor: pointer; flex-shrink: 0;"><i data-lucide="info" aria-hidden="true" style="width: 16px; height: 16px;"></i></button>
                </span>
                <label class="toggle-switch"><input type="checkbox" id="dsim-io-noextend" ${d.interestOnlyExtendsDuration ? '' : 'checked'}><span class="slider"></span></label>
              </div>
              <div id="dsim-lists"></div>
            </div>
          </div>

          <div id="dsim-error" role="alert" style="display: none; color: var(--color-expense-val); font-size: var(--text-sm); font-weight: 600; margin-bottom: var(--space-3); text-align: center;"></div>
          <button class="btn btn-primary" id="btn-dsim-calculate" style="padding: var(--space-4); border-radius: var(--radius-lg);">${window.I18n.t('debt.calculate')}</button>
        </div>
      `;
    },

    // 1.0.1 (BUG-10): LoanEngine errors carry a stable .code; their .message is
    // developer English and never reaches the UI. code → { key, field?, details? }
    // — holds KEYS, not text (resolved by t() at call time, like _DebtShared.TYPES).
    // `field` is the simulator input to mark aria-invalid; `details` means the
    // fault sits in the collapsed Details section (lists / interest-only toggle).
    _ENGINE_ERRORS: {
      E_PRINCIPAL:      { key: 'debt.err.principal',       field: 'dsim-principal' },
      E_DOWNPAYMENT:    { key: 'debt.err.downPayment',     field: 'dsim-down' },
      E_DURATION:       { key: 'debt.err.duration',        field: 'dsim-duration' },
      E_RATE:           { key: 'debt.err.rate',            field: 'dsim-rate' },
      E_DATE:           { key: 'debt.err.firstPayment',    field: 'dsim-first-date' },
      E_IO:             { key: 'debt.err.interestOnly',    details: true },
      E_RATECHANGE:     { key: 'debt.err.rateChanges',     details: true },
      E_EARLYREPAYMENT: { key: 'debt.err.earlyRepayments', details: true },
      E_EXPENSE:        { key: 'debt.err.extraCosts',      details: true }
    },

    // Maps any simulate() failure to a localized { message, field, details }.
    // E_CONFIG / E_AMORTIZATION / E_INTERNAL and non-engine errors fall back to
    // the generic 'debt.checkInputs' — the raw message is never shown.
    engineError(e, config) {
      // 1.0.3 (BUG-145): an amount Store.parseAmount could not read is NaN in
      // the config. Say how to write one, on its own field — before the
      // E_DOWNPAYMENT remap below, which would blame the amount for a NaN
      // (falsy) down payment.
      if (config) {
        for (const [k, f] of [['principal', 'dsim-principal'], ['downPayment', 'dsim-down']]) {
          if (Number.isNaN(config[k])) {
            return { message: window.I18n.t('form.amountInvalid', { example: window.Store.amountExample() }), field: f, details: false };
          }
        }
      }
      let code = e && e.name === 'LoanEngineError' ? e.code : null;
      // loan-engine.js reuses E_DOWNPAYMENT for "financed principal < 0.01";
      // with no down payment entered it is the AMOUNT that is wrong (and a
      // personal loan has no down-payment field to highlight at all).
      // 1.0.1 (BUG-10): only a 0/missing down payment remaps — a NEGATIVE one
      // is the down-payment field's fault and gets its own message.
      if (code === 'E_DOWNPAYMENT' && !(config && config.downPayment)) code = 'E_PRINCIPAL';
      const m = code === 'E_DOWNPAYMENT' && config.downPayment < 0
        ? { key: 'debt.err.downPaymentNegative', field: 'dsim-down' }
        : (code ? this._ENGINE_ERRORS[code] : null);
      return m
        ? { message: window.I18n.t(m.key), field: m.field || null, details: !!m.details }
        : { message: window.I18n.t('debt.checkInputs'), field: null, details: false };
    },

    attachEvents(container) {
      const S = window.Views._DebtShared;
      const d = S.draft;
      const $ = (id) => container.querySelector('#' + id);

      // ✕ discards the working draft
      $('dsim-close').addEventListener('click', () => { S.draft = null; });

      const updateDownPct = () => {
        const pctEl = $('dsim-down-pct');
        if (!pctEl) return;
        // 1.0.3 (BUG-145): read like the simulation will (null/NaN → no hint)
        const p = window.Store.parseMoneyInput(d.principal), dp = window.Store.parseMoneyInput(d.downPayment);
        pctEl.textContent = Number.isFinite(p) && Number.isFinite(dp) && p > 0 && dp > 0 ?`(${window.Store.formatPercent(dp / p * 100, { digits: 1 })})` : ''; // 1.0.1 (BUG-09)
      };
      const bind = (id, prop, evt = 'input') => {
        const el = $(id);
        if (el) el.addEventListener(evt, () => { d[prop] = el.value; updateDownPct(); });
      };
      bind('dsim-principal', 'principal');
      if ($('dsim-principal') && window.Components.AmountCaret) window.Components.AmountCaret.attach($('dsim-principal')); // 1.2.0 (UX-8)
      bind('dsim-down', 'downPayment');
      bind('dsim-duration', 'duration');
      bind('dsim-rate', 'annualRate');
      bind('dsim-first-date', 'firstPaymentDate', 'change');
      bind('dsim-duration-unit', 'durationUnit', 'change');
      updateDownPct();

      // Details collapse (pure DOM, no re-render)
      const detailsBody = $('dsim-details-body');
      const detailsToggle = $('dsim-details-toggle');
      const toggleDetails = () => {
        const open = detailsBody.style.display !== 'none';
        detailsBody.style.display = open ? 'none' : 'block';
        detailsToggle.setAttribute('aria-expanded', String(!open));
        const chev = $('dsim-details-chevron');
        if (chev) chev.style.transform = open ? '' : 'rotate(180deg)';
      };
      detailsToggle.addEventListener('click', toggleDetails);
      detailsToggle.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleDetails(); } });

      container.querySelectorAll('#dsim-amortization .chart-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          d.amortization = btn.dataset.amort;
          container.querySelectorAll('#dsim-amortization .chart-toggle-btn').forEach(b => b.classList.toggle('active', b === btn));
        });
      });

      $('dsim-io').addEventListener('change', (e) => {
        d.firstInstallmentInterestOnly = e.target.checked;
        $('dsim-io-extend-row').style.display = e.target.checked ? 'flex' : 'none';
      });
      $('dsim-io-noextend').addEventListener('change', (e) => {
        d.interestOnlyExtendsDuration = !e.target.checked;
      });
      $('dsim-io-info').addEventListener('click', () => {
        window.Components.Modal.show({
          title: window.I18n.t('debt.ioModalTitle'),
          content: `<p style="font-size: var(--text-sm); color: var(--text-secondary); line-height: 1.6; margin: 0;">${window.I18n.t('debt.ioModalBody')}</p>`,
          saveText: window.I18n.t('common.ok'),
          showCancel: false, // info-only: the single OK dismisses it
          onSave: (close) => close()
        });
      });

      // ── Dynamic lists: rate changes / early repayments / extra costs ──────
      const listsEl = $('dsim-lists');
      const ER_MODE_LABEL = { reducePayment: window.I18n.t('debt.erModeReducePayment'), reduceDuration: window.I18n.t('debt.erModeReduceDuration') };

      const listRow = (text, listName, i) => `
        <div style="display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); padding: var(--space-2) 0; border-bottom: 1px solid var(--border-color);">
          <span style="font-size: var(--text-sm);">${text}</span>
          <button type="button" class="dsim-remove touch-target" data-list="${listName}" data-i="${i}" aria-label="${window.I18n.t('debt.removeEntry')}" style="background: none; border: none; color: var(--text-tertiary); cursor: pointer; display: flex; align-items: center;"><i data-lucide="trash-2" style="width: 16px; height: 16px;"></i></button>
        </div>`;

      const addBtn = (kind, label) => `<button type="button" class="btn btn-secondary dsim-add" data-add="${kind}" style="min-height: 40px; font-size: var(--text-sm); margin-top: var(--space-2);">+ ${label}</button>`;

      const renderLists = () => {
        listsEl.innerHTML = `
          <div class="form-label" style="margin-top: var(--space-3);">${window.I18n.t('debt.rateChanges')}</div>
          ${d.rateChanges.map((rc, i) => listRow(window.I18n.t('debt.rateChangeRow', { rate: rc.annualRate, date: S.fmtDate(rc.effectiveFrom) }), 'rateChanges', i)).join('')}
          ${addBtn('rate', window.I18n.t('debt.addRateChange'))}
          <div class="form-label" style="margin-top: var(--space-4);">${window.I18n.t('debt.earlyRepayments')}</div>
          ${d.earlyRepayments.map((er, i) => listRow(window.I18n.t(er.frequency === 'monthly' ? (er.endDate ? 'debt.erRowMonthlyUntil' : 'debt.erRowMonthly') : 'debt.erRowOnce', { amount: window.Store.formatCurrency(er.amount), date: S.fmtDate(er.date), end: er.endDate ? S.fmtDate(er.endDate) : '', mode: ER_MODE_LABEL[er.mode] }), 'earlyRepayments', i)).join('')}
          ${addBtn('er', window.I18n.t('debt.addEarlyRepayment'))}
          <div class="form-label" style="margin-top: var(--space-4);">${window.I18n.t('debt.extraCosts')}</div>
          ${d.additionalExpenses.map((ex, i) => listRow(window.I18n.t(ex.frequency === 'monthly' ? 'debt.exRowMonthly' : 'debt.exRowOnce', { name: S.esc(ex.name), amount: window.Store.formatCurrency(ex.amount), date: S.fmtDate(ex.date) }), 'additionalExpenses', i)).join('')}
          ${addBtn('expense', window.I18n.t('debt.addExtraCost'))}
        `;
        listsEl.querySelectorAll('.dsim-remove').forEach(btn => {
          btn.addEventListener('click', () => {
            d[btn.dataset.list].splice(Number(btn.dataset.i), 1);
            renderLists();
          });
        });
        listsEl.querySelectorAll('.dsim-add').forEach(btn => {
          btn.addEventListener('click', () => openAddModal(btn.dataset.add));
        });
        if (window.StackdHydrateIcons) window.StackdHydrateIcons();
      };

      // 1.0.3 (BUG-118): a sheet that rejects its input says why, under the
      // first faulty field, instead of silently staying open. Each save starts
      // from a clean sheet. Amounts are text read by Store.parseAmount and the
      // rate by parseRate, like the main form (BUG-145).
      const sheetEl = (id) => document.getElementById(id);
      const sheetReject = (id, key, params) => {
        showFieldError(sheetEl(id), window.I18n.t(key, params), { focus: true });
      };
      const sheetStart = () => clearFieldErrors(sheetEl('active-modal'));
      const amountInvalid = () => ({ example: window.Store.amountExample() });

      const openAddModal = (kind) => {
        if (kind === 'rate') {
          window.Components.Modal.show({
            title: window.I18n.t('debt.addRateChangeTitle'),
            content: `
              <div class="form-group"><label class="form-label" for="dsim-rc-rate">${window.I18n.t('debt.newRate')}</label><input type="text" id="dsim-rc-rate" class="form-control" inputmode="decimal" autocomplete="off" placeholder="${window.I18n.t('debt.newRatePlaceholder')}"></div>
              <div class="form-group"><label class="form-label" for="dsim-rc-date">${window.I18n.t('debt.effectiveFrom')}</label><input type="date" id="dsim-rc-date" class="form-control" value="${escapeAttr(d.firstPaymentDate)}"></div>`,
            saveText: window.I18n.t('common.add'),
            onSave: (close) => {
              sheetStart();
              const rate = S.parseRate(sheetEl('dsim-rc-rate').value);
              const date = sheetEl('dsim-rc-date').value;
              if (Number.isNaN(rate) || rate >= 100) return sheetReject('dsim-rc-rate', 'debt.err.rate');
              if (!date) return sheetReject('dsim-rc-date', 'form.dateRequired');
              d.rateChanges.push({ annualRate: rate, effectiveFrom: date });
              close();
              renderLists();
            }
          });
        } else if (kind === 'er') {
          window.Components.Modal.show({
            title: window.I18n.t('debt.addEarlyRepaymentTitle'),
            content: `
              <div class="form-group"><label class="form-label" for="dsim-er-amount">${window.I18n.t('form.amount')}</label><input type="text" id="dsim-er-amount" data-moneypad class="form-control" inputmode="decimal" autocomplete="off" placeholder="0.00"></div>
              <div class="form-group"><label class="form-label" for="dsim-er-freq">${window.I18n.t('debt.frequency')}</label>
                <select id="dsim-er-freq" class="form-control" style="appearance: none;">
                  <option value="once">${window.I18n.t('debt.freqOnce')}</option>
                  <option value="monthly">${window.I18n.t('debt.freqMonthly')}</option>
                </select></div>
              <div class="form-group"><label class="form-label" for="dsim-er-date">${window.I18n.t('debt.paymentDate')}</label><input type="date" id="dsim-er-date" class="form-control" value="${escapeAttr(d.firstPaymentDate)}"></div>
              <div class="form-group" id="dsim-er-end-group" style="display: none;"><label class="form-label" for="dsim-er-end">${window.I18n.t('debt.untilOptional')}</label><input type="date" id="dsim-er-end" class="form-control"></div>
              <div class="form-group" style="margin-bottom: 0;"><label class="form-label" for="dsim-er-mode">${window.I18n.t('debt.repaymentType')}</label>
                <select id="dsim-er-mode" class="form-control" style="appearance: none;">
                  <option value="reducePayment">${window.I18n.t('debt.modeReducePayment')}</option>
                  <option value="reduceDuration">${window.I18n.t('debt.modeReduceDuration')}</option>
                </select></div>`,
            saveText: window.I18n.t('common.add'),
            onSave: (close) => {
              sheetStart();
              const amount = window.Store.parseMoneyInput(sheetEl('dsim-er-amount').value);
              const frequency = sheetEl('dsim-er-freq').value;
              const date = sheetEl('dsim-er-date').value;
              const endDate = sheetEl('dsim-er-end').value || null;
              const mode = sheetEl('dsim-er-mode').value;
              if (Number.isNaN(amount)) return sheetReject('dsim-er-amount', 'form.amountInvalid', amountInvalid());
              if (amount === null || amount <= 0) return sheetReject('dsim-er-amount', 'form.amountRequired');
              if (!date) return sheetReject('dsim-er-date', 'form.dateRequired');
              if (frequency === 'monthly' && endDate && endDate < date) return sheetReject('dsim-er-end', 'debt.err.untilBeforeStart'); // 1.5.0 (BUG-211)
              const er = { amount, frequency, date, mode };
              if (frequency === 'monthly' && endDate) er.endDate = endDate;
              d.earlyRepayments.push(er);
              close();
              renderLists();
            }
          });
          setTimeout(() => {
            const freqSel = document.getElementById('dsim-er-freq');
            if (freqSel) freqSel.addEventListener('change', () => {
              document.getElementById('dsim-er-end-group').style.display = freqSel.value === 'monthly' ? 'block' : 'none';
            });
          }, 20);
        } else if (kind === 'expense') {
          window.Components.Modal.show({
            title: window.I18n.t('debt.addExtraCostTitle'),
            content: `
              <div class="form-group"><label class="form-label" for="dsim-ex-name">${window.I18n.t('common.name')}</label><input type="text" id="dsim-ex-name" class="form-control" placeholder="${window.I18n.t('debt.insurancePlaceholder')}"></div>
              <div class="form-group"><label class="form-label" for="dsim-ex-amount">${window.I18n.t('form.amount')}</label><input type="text" id="dsim-ex-amount" data-moneypad class="form-control" inputmode="decimal" autocomplete="off" placeholder="0.00"></div>
              <div class="form-group"><label class="form-label" for="dsim-ex-freq">${window.I18n.t('debt.frequency')}</label>
                <select id="dsim-ex-freq" class="form-control" style="appearance: none;">
                  <option value="once">${window.I18n.t('debt.freqOnce')}</option>
                  <option value="monthly">${window.I18n.t('debt.freqMonthly')}</option>
                </select></div>
              <div class="form-group" id="dsim-ex-date-group" style="margin-bottom: 0;"><label class="form-label" for="dsim-ex-date">${window.I18n.t('debt.paymentDate')}</label><input type="date" id="dsim-ex-date" class="form-control" value="${escapeAttr(d.firstPaymentDate)}"></div>`,
            saveText: window.I18n.t('common.add'),
            onSave: (close) => {
              sheetStart();
              const name = sheetEl('dsim-ex-name').value.trim();
              const amount = window.Store.parseMoneyInput(sheetEl('dsim-ex-amount').value);
              const frequency = sheetEl('dsim-ex-freq').value;
              const date = sheetEl('dsim-ex-date').value;
              if (!name) return sheetReject('dsim-ex-name', 'debt.err.costName');
              if (Number.isNaN(amount)) return sheetReject('dsim-ex-amount', 'form.amountInvalid', amountInvalid());
              if (amount === null || amount < 0) return sheetReject('dsim-ex-amount', 'debt.err.costAmount');
              if (frequency === 'once' && !date) return sheetReject('dsim-ex-date', 'form.dateRequired'); // 1.5.0 (BUG-213)
              const ex = { name, amount, frequency };
              if (frequency === 'once' && date) ex.date = date;
              d.additionalExpenses.push(ex);
              close();
              renderLists();
            }
          });
          setTimeout(() => {
            const freqSel = document.getElementById('dsim-ex-freq');
            if (freqSel) freqSel.addEventListener('change', () => {
              document.getElementById('dsim-ex-date-group').style.display = freqSel.value === 'once' ? 'block' : 'none';
            });
          }, 20);
        }
      };

      renderLists();

      // keep Details open when the draft already has advanced entries
      if (d.rateChanges.length || d.earlyRepayments.length || d.additionalExpenses.length ||
          d.firstInstallmentInterestOnly || d.amortization !== 'french') {
        toggleDetails();
      }

      // 1.0.1 (BUG-10): one delegated listener clears every invalid mark and
      // the error line on ANY edit — a duration error is often fixed via the
      // unit select, a down-payment error by raising the amount, so a per-field
      // clear would leave stale marks on fields the user never touched.
      const clearInvalid = () => {
        container.querySelectorAll('#debt-sim-form [aria-invalid]').forEach(el => {
          el.removeAttribute('aria-invalid');
          el.removeAttribute('aria-describedby');
        });
      };
      const simForm = $('debt-sim-form');
      if (simForm) {
        const onEdit = () => {
          clearInvalid();
          const errEl = $('dsim-error');
          if (errEl) errEl.style.display = 'none';
        };
        simForm.addEventListener('input', onEdit);
        simForm.addEventListener('change', onEdit);
      }

      $('btn-dsim-calculate').addEventListener('click', () => {
        const errEl = $('dsim-error');
        errEl.style.display = 'none';
        clearInvalid();
        const config = S.buildConfig(d);
        try {
          window.LoanEngine.simulate({ ...config, computeSavings: false });
        } catch (e) {
          // 1.0.1 (BUG-10): localized message by engine code, offending field
          // marked + focused, Details opened when the fault lives there.
          const err = window.Views.DebtSimView.engineError(e, config);
          errEl.textContent = err.message;
          errEl.style.display = 'block';
          if (err.details && detailsBody && detailsBody.style.display === 'none') toggleDetails();
          const f = err.field ? $(err.field) : null;
          if (f) {
            f.setAttribute('aria-invalid', 'true');
            f.setAttribute('aria-describedby', 'dsim-error');
            if (typeof f.focus === 'function') f.focus();
          }
          return;
        }
        window.Store.dispatch('SET_DEBT_SIM', { config, fromForm: true, editingLoanId: d.editingLoanId });
        window.Router.navigate('#debt-results');
      });

      if (window.StackdHydrateIcons) window.StackdHydrateIcons();
    }
  },

  // ── Results: summary + savings + schedule (#debt-results[?id=…]) ──────────
  DebtResultsView: {
    // v0.71 Phase 4: the offer floats above the hub the user just landed on.
    // #modal-container lives outside #router-view, so the pending re-render
    // can't clobber it; the delay just lets the hub paint first.
    _offerAfterPromote(loanId) {
      setTimeout(() => {
        const loan = (window.Store.getState().loans || []).find(l => l.id === loanId);
        // offerRecurringExpense itself no-ops when there is nothing trackable
        // left (finished loans), so this only guards the already-linked case.
        if (loan && !loan.linkedSeriesId) window.Views._DebtShared.offerRecurringExpense(loan);
      }, 60);
    },

    // 1.0.1 (BUG-07): after an active loan's terms were edited, offer to bring
    // its linked payments in line. Same hand-off as _offerAfterPromote (floats
    // over the hub, survives the naming modal's teardown). Shows nothing when
    // the store sees nothing to sync (name-only edit, untracked loan, series
    // already matching).
    _offerSeriesSync(loanId, prevConfig) {
      setTimeout(() => {
        const S = window.Views._DebtShared;
        const loan = (window.Store.getState().loans || []).find(l => l.id === loanId);
        const plan = loan ? window.Store.getLoanSeriesSyncPlan(loan, prevConfig) : null;
        if (!plan) return;
        const para = (html) => `<p style="font-size: var(--text-sm); color: var(--text-secondary); line-height: 1.6; margin: 0 0 var(--space-2);">${html}</p>`;
        const note = (text) => `<div style="font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.5; margin-top: var(--space-2);">${text}</div>`;
        let content;
        let saveText;
        let saveClass;
        if (plan.mode === 'finish') {
          content = para(window.I18n.t('debt.sync.finished', { count: plan.count }))
            + note(window.I18n.t('debt.pastPaymentsKept'));
          saveText = window.I18n.t('debt.sync.deleteCta');
          // 1.0.1 (BUG-20): deleting the payments is the destructive choice
          saveClass = 'btn-danger';
        } else {
          const endDate = plan.endDate ? S.fmtDate(plan.endDate) : '';
          // 1.0.1 (BUG-07 review): a 60-month-capped series end is not the
          // loan's end — name both instead of calling the cap "with the loan".
          const loanEnd = plan.loanEnd ? S.fmtDate(plan.loanEnd) : endDate;
          // review 5: payments left after the sync (never "Update its 0 …")
          const remaining = plan.keepCount == null ? plan.count : plan.keepCount + (plan.addCount || 0);
          // review 6: the end sentence counts the payments that exist; the
          // "added" note counts the new ones (never both in one number)
          const endCount = (plan.addCount && plan.keepCount) ? plan.keepCount : plan.count;
          const endNote = !plan.endDate ? ''
            : plan.capped
              ? note(window.I18n.t('debt.sync.endNoteCapped', { date: endDate, loanEnd }))
              : note(window.I18n.t('debt.sync.endNote', { count: plan.count, date: endDate }));
          const amount = plan.amountC != null
            ? `<strong style="color: var(--text-primary);">${S.fmtC(plan.amountC)}</strong>`
            : '';
          let lead;
          if (plan.amountC != null && plan.varies) {
            // 1.0.1 (BUG-07 review 2): the payments follow a schedule whose
            // instalment changes more than once — name the first new amount
            // and when it starts, not one amount for all of them.
            lead = para(window.I18n.t('debt.sync.bodySchedule', { count: plan.count, amount, date: S.fmtDate(plan.firstDate) }))
              + endNote;
          } else if (plan.amountC != null) {
            // 1.0.1 (BUG-07 review): a change that starts months ahead (rate
            // change, reducePayment repayment) says from when.
            lead = plan.fromDate
              ? para(window.I18n.t('debt.sync.bodyFrom', { count: plan.count, amount, date: S.fmtDate(plan.fromDate) }))
              : para(window.I18n.t('debt.sync.body', { count: plan.count, amount }));
            lead += endNote;
          } else if (plan.addCount && !plan.keepCount && plan.removeCount) {
            // 1.0.1 (BUG-07 review 4): every upcoming payment is replaced by
            // the loan's new run — never "Update its 0 upcoming payments".
            lead = para(window.I18n.t('debt.sync.replaced', { count: plan.addCount, start: S.fmtDate(plan.startDate || plan.addFrom || plan.endDate), date: loanEnd }))
              + (plan.capped ? endNote : '');
          } else if (plan.addCount && !plan.keepCount) {
            // review 6: nothing ahead yet — the longer loan only adds payments
            lead = para(window.I18n.t('debt.sync.added', { count: plan.addCount, date: endDate }))
              + (plan.capped ? endNote : '');
          } else if (plan.capped && remaining) {
            lead = para(window.I18n.t('debt.sync.endOnlyCapped', { count: endCount, loanEnd })) + endNote;
          } else if (plan.endDate && remaining) {
            lead = para(window.I18n.t('debt.sync.endOnly', { count: endCount, date: loanEnd }));
          } else {
            lead = '';
          }
          // 1.0.1 (BUG-07 review 4): a final payment that moves by more than
          // rounding is named, even when the end is the headline.
          if (plan.finalDate && plan.finalC != null) {
            lead += note(window.I18n.t('debt.sync.finalNote', { date: S.fmtDate(plan.finalDate), amount: S.fmtC(plan.finalC) }));
          }
          // review 7: what the payments the sync creates will cost
          if (plan.addCount && plan.addC != null) {
            lead += note(window.I18n.t('debt.sync.newAmount', { count: plan.addCount, amount: S.fmtC(plan.addC) }));
          }
          // review 6: the old final payment going back to the regular amount
          if (plan.revertDate && plan.revertC != null) {
            lead += note(window.I18n.t('debt.sync.revertNote', { date: S.fmtDate(plan.revertDate), from: S.fmtC(plan.revertFromC), amount: S.fmtC(plan.revertC) }));
          }
          // 1.0.1 (BUG-07 review 4): a longer end adds payments — say how many.
          if (plan.addCount && plan.keepCount) {
            lead += note(window.I18n.t('debt.sync.added', { count: plan.addCount, date: endDate }));
          }
          // 1.0.1 (BUG-07 review 3): payments dated before the loan's (new)
          // first instalment are deleted — say so; it is the whole message
          // when nothing else changes.
          if (plan.removeCount) {
            const removeText = window.I18n.t('debt.sync.removeBefore', { count: plan.removeCount, date: S.fmtDate(plan.startDate) });
            lead = lead ? lead + note(removeText) : para(removeText);
          }
          // review 8: never ask about nothing
          if (!lead) return;
          // 1.0.2 (BUG-74): the payments the user changed by hand keep their
          // amounts — named, never counted (a note never opens a sheet alone)
          if (plan.customCount) {
            lead += note(window.I18n.t('debt.sync.customKept', {
              count: plan.customCount, date: S.fmtDate(plan.customDate), amount: S.fmtC(plan.customC)
            }));
          }
          content = lead + note(window.I18n.t('debt.pastPaymentsKept'));
          saveText = window.I18n.t('debt.sync.cta');
          saveClass = 'btn-primary';
        }
        window.Components.Modal.show({
          title: window.I18n.t('debt.sync.title'),
          content,
          saveText,
          saveClass,
          onSave: (close) => {
            close();
            window.Store.dispatch('SYNC_LOAN_SERIES', { id: loanId, prevConfig });
          }
        });
      }, 60);
    },

    _resolve(state) {
      const params = window.Router.getParams();
      const out = { loan: null, config: null, name: null, fromForm: false, editingLoanId: null, editingActive: false, res: null, error: null };
      if (params.id) {
        out.loan = (state.loans || []).find(l => l.id === params.id) || null;
        if (out.loan) { out.config = out.loan.config; out.name = out.loan.name; }
      } else if (state.debtSim && state.debtSim.config) {
        out.config = state.debtSim.config;
        out.fromForm = !!state.debtSim.fromForm;
        out.editingLoanId = state.debtSim.editingLoanId || null;
        // 1.0.1 (BUG-07): editing an already-active loan saves changes; it
        // is not a simulation to save or promote
        out.editingActive = !!(out.editingLoanId &&
          (state.loans || []).some(l => l.id === out.editingLoanId && l.kind === 'active'));
      }
      if (out.config) {
        try { out.res = window.LoanEngine.simulate(out.config); } catch (e) { out.error = e; }
      }
      return out;
    },

    render(state) {
      const S = window.Views._DebtShared;
      const r = this._resolve(state);

      if (!r.config || r.error) {
        // 1.0.1 (BUG-10): the mapped, localized reason — never the engine's English.
        const msg = r.error ? window.I18n.t('debt.computeError', { message: S.esc(window.Views.DebtSimView.engineError(r.error, r.config).message) }) : window.I18n.t('debt.nothingToShow');
        return `
          <div id="debt-results-view" class="container">
            <div class="card" style="text-align: center; padding: var(--space-8) var(--space-4); margin-top: var(--space-8);">
              <div style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-4);">${msg}</div>
              <a href="#debt" data-router-leave class="btn btn-primary" style="text-decoration: none;">${window.I18n.t('debt.backToLoans')}</a>
            </div>
          </div>`;
      }

      const res = r.res;
      const config = r.config;
      const t = S.TYPES[config.type] || S.TYPES.personal;
      const backHref = r.fromForm && S.draft
        ? (S.draft.editingLoanId ? `#debt-sim?id=${S.draft.editingLoanId}` : `#debt-sim?type=${S.draft.type}`)
        : '#debt';

      const row = (label, value, opts = {}) => `
        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-3); padding: var(--space-2) 0; ${opts.last ? '' : 'border-bottom: 1px solid var(--border-color);'}">
          <span style="font-size: var(--text-sm); color: var(--text-secondary);">${label}</span>
          <span style="font-family: var(--font-family-display); font-weight: 700; ${opts.strong ? 'font-size: var(--text-xl);' : ''}">${value}</span>
        </div>`;

      let savingsHtml = '';
      if (res.savings && res.totalEarlyRepaymentsC > 0) {
        savingsHtml = res.savings.degenerate
          ? `<div class="card" style="margin-top: var(--space-4); background: var(--color-warning-bg); border-color: transparent;">
               <div style="font-size: var(--text-sm); color: var(--color-warning-text); line-height: 1.5;">${window.I18n.t('debt.savingsDegenerate')}</div>
             </div>`
          : `<div class="card" style="margin-top: var(--space-4);">
               <div class="section-title" style="margin-bottom: var(--space-2);">${window.I18n.t('debt.withEarlyRepayments')}</div>
               ${row(window.I18n.t('debt.interestSaved'), S.fmtC(res.savings.interestSavedC), res.savings.monthsSaved > 0 ? {} : { last: true })}
               ${res.savings.monthsSaved > 0 ? row(window.I18n.t('debt.monthsSaved'), String(res.savings.monthsSaved), { last: true }) : ''}
             </div>`;
      }

      const actionsHtml = r.fromForm && r.editingActive
        ? `<div style="display: flex; flex-direction: column; gap: var(--space-3); margin-top: var(--space-6);">
             <button class="btn btn-primary" id="btn-dres-save" style="padding: var(--space-4); border-radius: var(--radius-lg);">${window.I18n.t('debt.saveChanges')}</button>
           </div>`
        : r.fromForm
        ? `<div style="display: flex; flex-direction: column; gap: var(--space-3); margin-top: var(--space-6);">
             <button class="btn btn-primary" id="btn-dres-promote" style="padding: var(--space-4); border-radius: var(--radius-lg);">${window.I18n.t('debt.addToMyLoans')}</button>
             <button class="btn btn-secondary" id="btn-dres-save">${r.editingLoanId ? window.I18n.t('debt.updateSimulation') : window.I18n.t('debt.saveSimulation')}</button>
           </div>`
        : '';

      // v0.71 Phase 4: tracked loans show live progress and the recurring link
      let progressHtml = '';
      if (r.loan && r.loan.kind === 'active') {
        const p = window.Store.getLoanProgress(r.loan);
        if (p) {
          const linkedTx = window.Store.getLoanLinkedTransactions(r.loan);
          const tracked = !!linkedTx;
          // 1.3.1 (NEW-2 / BUG-75): say "monthly expense" only when it is one —
          // a payment tracked as a transfer, or on another cadence, is a
          // "recurring payment"
          const linkSched = tracked && r.loan.linkedSeriesId ? window.Store.getSeriesSchedule(r.loan.linkedSeriesId) : null;
          const trackedKey = tracked && !linkedTx.some(t => t.transferRef) && linkSched &&
            String(linkSched.interval) === '1' && linkSched.frequency === 'months' ? 'debt.trackedMonthly' : 'debt.trackedRecurring';
          progressHtml = `
            <div class="card" id="dres-progress" style="margin-top: var(--space-4);">
              <div class="section-title" style="margin-bottom: var(--space-3);">${window.I18n.t('debt.progress')}</div>
              <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: var(--space-2);">
                <span style="font-family: var(--font-family-display); font-size: var(--text-xl); font-weight: 700;">${S.pctLabel(p)}%</span>
                <span style="font-size: var(--text-sm); color: var(--text-secondary);">${window.I18n.t('debt.paymentsOf', { paid: p.paidCount, total: p.totalCount })}</span>
              </div>
              ${S.progressBar(p)}
              <div style="display: flex; justify-content: space-between; margin-top: 6px; font-size: var(--text-xs); color: var(--text-secondary);">
                <span>${window.I18n.t('debt.amountPaid', { amount: S.fmtC(p.paidPrincipalC) })}</span>
                <span>${window.I18n.t('debt.amountRemaining', { amount: S.fmtC(p.remainingC) })}</span>
              </div>
              ${p.nextPayment ? `
                <div style="display: flex; justify-content: space-between; align-items: baseline; padding-top: var(--space-3); margin-top: var(--space-3); border-top: 1px solid var(--border-color);">
                  <span style="font-size: var(--text-sm); color: var(--text-secondary);">${window.I18n.t('debt.nextPaymentLabel')}</span>
                  <span style="font-family: var(--font-family-display); font-weight: 700;">${S.fmtC(p.nextPayment.amountC)} · ${S.fmtDate(p.nextPayment.date)}</span>
                </div>` : ''}
              ${tracked || S.trackablePayment(p) ? `
                <div style="padding-top: var(--space-3); margin-top: var(--space-3); border-top: 1px solid var(--border-color);">
                  ${tracked
                    ? `<div id="dres-tracked" style="display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); color: var(--text-secondary);">
                         <i data-lucide="refresh-cw" style="width: 16px; height: 16px;"></i>
                         <span style="flex: 1;">${window.I18n.t(trackedKey)}</span>
                         <a href="#transactions" style="color: var(--color-accent); font-weight: 600; text-decoration: underline;">${window.I18n.t('common.view')}</a>
                       </div>`
                    : `<button class="btn btn-secondary" id="btn-dres-track" style="min-height: 44px; font-size: var(--text-sm);">${window.I18n.t('debt.trackMonthly')}</button>`}
                </div>` : ''}
            </div>`;
        }
      }

      return `
        <div id="debt-results-view" class="container" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
            <h1 class="header-title" style="margin: 0; font-size: var(--text-2xl);">${r.name ? S.esc(r.name) : window.I18n.t(t.label)}</h1>
            <div style="display: flex; gap: var(--space-2);">
              ${r.loan ? `<button id="btn-dres-menu" aria-label="${window.I18n.t('common.moreActions')}" style="color: var(--text-secondary); width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; background: var(--bg-surface); border: none; border-radius: 10px; cursor: pointer;"><i data-lucide="more-horizontal" style="width: 18px; height: 18px;"></i></button>` : ''}
              <a href="${backHref}" data-router-leave aria-label="${window.I18n.t('debt.closeResultsAria')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
            </div>
          </div>

          <div style="display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4);">
            <div class="list-item-icon"><i data-lucide="${t.icon}"></i></div>
            <div style="color: var(--text-secondary); font-size: var(--text-sm);">${window.I18n.t(t.label)} · ${config.annualRate}% · ${S.durationLabel(config)}</div>
          </div>

          <div class="card card-elevated">
            ${row(window.I18n.t('debt.monthlyPayment'), S.fmtC(res.initialPaymentC), { strong: true })}
            ${row(window.I18n.t('debt.loanAmount'), S.fmtC(res.financedPrincipalC))}
            ${res.downPaymentC > 0 ? row(window.I18n.t('debt.downPayment'), S.fmtC(res.downPaymentC)) : ''}
            ${row(window.I18n.t('debt.totalInterest'), S.fmtC(res.totalInterestC))}
            ${res.totalExpensesC > 0 ? row(window.I18n.t('debt.extraCosts'), S.fmtC(res.totalExpensesC)) : ''}
            ${res.totalEarlyRepaymentsC > 0 ? row(window.I18n.t('debt.earlyRepayments'), S.fmtC(res.totalEarlyRepaymentsC)) : ''}
            ${row(window.I18n.t('debt.totalAmount'), S.fmtC(res.grandTotalC))}
            ${row(window.I18n.t('debt.installments'), String(res.installmentCount))}
            ${row(window.I18n.t('debt.lastPayment'), S.fmtDate(res.lastPaymentDate), { last: true })}
          </div>

          ${progressHtml}
          ${savingsHtml}

          <div class="card" style="margin-top: var(--space-4);">
            <div id="dres-schedule-toggle" role="button" tabindex="0" aria-expanded="false" style="display: flex; justify-content: space-between; align-items: center; cursor: pointer;">
              <span style="font-weight: 700; display: inline-flex; align-items: center; gap: var(--space-2);"><i data-lucide="list" style="width: 18px; height: 18px;"></i> ${window.I18n.t('debt.paymentSchedule')}</span>
              <i data-lucide="chevron-down" id="dres-schedule-chevron" style="width: 20px; height: 20px; color: var(--text-tertiary); transition: transform 0.2s;"></i>
            </div>
            <div id="dres-schedule-body" style="display: none; padding-top: var(--space-3);">
              <div class="chart-toggle-group" id="dres-schedule-mode" style="margin-bottom: var(--space-3);">
                <button type="button" class="chart-toggle-btn active" data-mode="brief">${window.I18n.t('debt.brief')}</button>
                <button type="button" class="chart-toggle-btn" data-mode="detailed">${window.I18n.t('debt.detailed')}</button>
              </div>
              <div style="display: flex; justify-content: space-between; font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-tertiary); padding-bottom: var(--space-2); border-bottom: 1px solid var(--border-color);">
                <span>${window.I18n.t('form.date')}</span><span>${window.I18n.t('debt.payment')}</span><span>${window.I18n.t('debt.balance')}</span>
              </div>
              <div id="dres-schedule-rows"></div>
            </div>
          </div>

          ${actionsHtml}
        </div>
      `;
    },

    attachEvents(container, state) {
      const S = window.Views._DebtShared;
      const r = this._resolve(state);
      if (!r.config) { leaveTo('#debt'); return; } // 1.0.2 (BUG-87): a stale results entry leaves for the hub, never pushes it again (Back trap)
      if (window.StackdHydrateIcons) window.StackdHydrateIcons();
      if (r.error) return;
      const res = r.res;
      const $ = (id) => container.querySelector('#' + id);

      // ── schedule ──
      const rowsEl = $('dres-schedule-rows');
      const renderSchedule = (detailed) => {
        rowsEl.innerHTML = res.schedule.map(row => `
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-2); padding: 10px 0; border-bottom: 1px solid var(--border-color); font-size: var(--text-sm);">
            <span style="color: var(--text-secondary); flex: 0 0 auto;">${S.fmtDate(row.date)}</span>
            <span style="text-align: center; flex: 1;">
              <span style="font-family: var(--font-family-display); font-weight: 700;">${S.fmtC(row.paymentC + row.extraPrincipalC)}</span>
              ${row.extraPrincipalC > 0 ? `<div style="font-size: var(--text-xs); color: var(--color-income-val);">${window.I18n.t('debt.inclExtra', { amount: S.fmtC(row.extraPrincipalC) })}</div>` : ''}
              ${detailed ? `<div style="font-size: var(--text-xs); color: var(--text-tertiary); margin-top: 2px;">${window.I18n.t('debt.interestPrincipal', { interest: S.fmtC(row.interestC), principal: S.fmtC(row.principalC + row.extraPrincipalC) })}</div>` : ''}
            </span>
            <span style="font-family: var(--font-family-display); font-weight: 600; flex: 0 0 auto;">${S.fmtC(row.balanceC)}</span>
          </div>`).join('');
      };
      const schedToggle = $('dres-schedule-toggle');
      const schedBody = $('dres-schedule-body');
      let schedRendered = false;
      const toggleSchedule = () => {
        const open = schedBody.style.display !== 'none';
        schedBody.style.display = open ? 'none' : 'block';
        schedToggle.setAttribute('aria-expanded', String(!open));
        const chev = $('dres-schedule-chevron');
        if (chev) chev.style.transform = open ? '' : 'rotate(180deg)';
        if (!open && !schedRendered) { renderSchedule(false); schedRendered = true; }
      };
      schedToggle.addEventListener('click', toggleSchedule);
      schedToggle.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSchedule(); } });
      container.querySelectorAll('#dres-schedule-mode .chart-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          container.querySelectorAll('#dres-schedule-mode .chart-toggle-btn').forEach(b => b.classList.toggle('active', b === btn));
          renderSchedule(btn.dataset.mode === 'detailed');
        });
      });

      // ── name prompt helper ──
      const askName = (title, defaultName, cb) => {
        window.Components.Modal.show({
          title,
          content: `<div class="form-group" style="margin-bottom: 0;"><label class="form-label" for="loan-name-input">${window.I18n.t('common.name')}</label><input type="text" id="loan-name-input" class="form-control" placeholder="${window.I18n.t('debt.namePlaceholder')}" value="${S.esc(defaultName || '')}"></div>`,
          saveText: window.I18n.t('common.save'),
          onSave: (close) => {
            const input = document.getElementById('loan-name-input');
            const v = input.value.trim();
            // 1.0.3 (BUG-118): say why the sheet stays open
            if (!v) { showFieldError(input, window.I18n.t('debt.err.loanName')); return; }
            close();
            cb(v);
          }
        });
        setTimeout(() => { const el = document.getElementById('loan-name-input'); if (el) el.focus(); }, 50);
      };

      // ── fresh-simulation actions ──
      if (r.fromForm) {
        const saveBtn = $('btn-dres-save');
        const promoteBtn = $('btn-dres-promote');
        const currentName = r.editingLoanId
          ? ((state.loans || []).find(l => l.id === r.editingLoanId) || {}).name
          : '';
        if (saveBtn) saveBtn.addEventListener('click', () => {
          const askTitle = r.editingActive
            ? window.I18n.t('debt.saveChanges')
            : (r.editingLoanId ? window.I18n.t('debt.updateSimulation') : window.I18n.t('debt.saveSimulation'));
          askName(askTitle, currentName, (name) => {
            if (r.editingLoanId) {
              // 1.0.1 (BUG-07): the terms BEFORE the edit, re-read at save
              // time — the sync offer only fires when they actually changed
              const prev = (window.Store.getState().loans || []).find(l => l.id === r.editingLoanId);
              const prevConfig = prev ? prev.config : null;
              window.Store.dispatch('UPDATE_LOAN', { id: r.editingLoanId, name, config: r.config });
              S.draft = null;
              leaveTo('#debt'); // 1.0.2 (BUG-87): no live results page (Save) left under the hub
              if (r.editingActive && prevConfig) window.Views.DebtResultsView._offerSeriesSync(r.editingLoanId, prevConfig);
              return;
            }
            window.Store.dispatch('ADD_LOAN', { name, kind: 'sim', config: r.config });
            S.draft = null;
            leaveTo('#debt'); // 1.0.2 (BUG-87): Back then Save no longer duplicates the simulation
          });
        });
        if (promoteBtn) promoteBtn.addEventListener('click', () => {
          askName(window.I18n.t('debt.addToMyLoans'), currentName, (name) => {
            let loanId = r.editingLoanId;
            // 1.0.2 (BUG-34): one change; when it does not land there is
            // nothing to open or track (the store's sheet says why)
            const landed = window.Store.batch(() => {
              if (loanId) {
                window.Store.dispatch('UPDATE_LOAN', { id: loanId, name, config: r.config });
                window.Store.dispatch('PROMOTE_LOAN', { id: loanId });
              } else {
                window.Store.dispatch('ADD_LOAN', { name, kind: 'active', config: r.config });
                const added = window.Store.getState().loans;
                loanId = added[added.length - 1].id; // still in memory inside the change
              }
            });
            if (!landed) return;
            S.draft = null;
            leaveTo('#debt'); // 1.0.2 (BUG-87)
            // v0.71 Phase 4: offer the recurring expense over the hub
            window.Views.DebtResultsView._offerAfterPromote(loanId);
          });
        });
      }

      // ── tracked-loan actions ──
      const trackBtn = $('btn-dres-track');
      if (trackBtn && r.loan) {
        trackBtn.addEventListener('click', () => S.offerRecurringExpense(r.loan));
      }

      // ── saved-record menu (⋯): Edit / Add to My Loans / Delete ──
      const menuBtn = $('btn-dres-menu');
      if (menuBtn && r.loan) {
        menuBtn.addEventListener('click', () => {
          const opt = (act, icon, label, color) => `
            <div class="dres-menu-opt touch-target" data-act="${act}" role="button" tabindex="0" style="display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3) 0; border-bottom: 1px solid var(--border-color); cursor: pointer; ${color ? 'color: ' + color + ';' : ''}">
              <i data-lucide="${icon}" style="width: 18px; height: 18px;"></i><span style="font-weight: 600; font-size: var(--text-sm);">${label}</span>
            </div>`;
          window.Components.Modal.show({
            title: S.esc(r.loan.name),
            content: `
              ${opt('edit', 'pencil', window.I18n.t('common.edit'))}
              ${r.loan.kind === 'sim' ? opt('promote', 'plus', window.I18n.t('debt.addToMyLoans')) : ''}
              ${opt('delete', 'trash-2', window.I18n.t('common.delete'), 'var(--color-expense-val)')}`,
            saveText: window.I18n.t('common.close'),
            showCancel: false, // action sheet: its single Close dismisses it
            onSave: (close) => close()
          });
          document.querySelectorAll('.dres-menu-opt').forEach(el => {
            el.addEventListener('click', () => {
              const act = el.dataset.act;
              if (act === 'edit') {
                window.Components.Modal.hide();
                S.draft = null;
                window.Router.navigate(`#debt-sim?id=${r.loan.id}`);
              } else if (act === 'promote') {
                window.Components.Modal.hide();
                window.Store.dispatch('PROMOTE_LOAN', { id: r.loan.id });
                leaveTo('#debt'); // 1.0.2 (BUG-87)
                window.Views.DebtResultsView._offerAfterPromote(r.loan.id);
              } else if (act === 'delete') {
                // 1.0.1 (BUG-06): a tracked loan's future payments can go with
                // it (ticked by default — D4b); past ones always stay.
                const futureCount = window.Store.getLoanFuturePayments(r.loan).length;
                const futureRow = futureCount > 0 ? `
                  <label for="dres-delete-future" style="display: flex; align-items: center; gap: var(--space-3); min-height: 44px; margin-top: var(--space-3); font-size: var(--text-sm); font-weight: 600; color: var(--text-primary); cursor: pointer;">
                    <input type="checkbox" id="dres-delete-future" class="import-check" checked>
                    <span>${window.I18n.t('debt.deleteFuturePayments', { count: futureCount })}</span>
                  </label>
                  <div style="font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.5;">${window.I18n.t('debt.pastPaymentsKept')}</div>` : '';
                window.Components.Modal.show({
                  title: window.I18n.t('debt.deleteLoanTitle'),
                  content: `<p style="font-size: var(--text-sm); color: var(--text-secondary); margin: 0;">${window.I18n.t('debt.deleteLoanBody', { name: S.esc(r.loan.name) })}</p>${futureRow}`,
                  saveText: window.I18n.t('debt.keepIt'),
                  showDelete: true,
                  onSave: (close) => close(),
                  onDelete: (close) => {
                    // read the box BEFORE dispatching (emits re-render)
                    const cb = document.getElementById('dres-delete-future');
                    const deleteFuturePayments = !!(cb && cb.checked);
                    window.Store.dispatch('DELETE_LOAN', { id: r.loan.id, deleteFuturePayments });
                    close();
                    leaveTo('#debt'); // 1.0.2 (BUG-87): Back can get past the deleted loan's results
                  }
                });
              }
            });
          });
          if (window.StackdHydrateIcons) window.StackdHydrateIcons();
        });
      }
    }
  },

  // ── Bank statement import (v0.99, docs/bank-import-plan.md §3) ────────────
  // Shared working draft for the two-step map → preview flow. Mirrors the
  // _DebtShared.draft pattern: it lives outside the store so wholesale
  // re-renders can't wipe user input, survives the map ⇄ preview round trip,
  // and is cleared by either ✕ and after a confirmed import.
  _ImportShared: {
    draft: null,

    // 1.1.0 (IE-6, plan §6g): `opts` from the Import screen's Check — `rows`
    // as its Auto reader read them, and the settings sheet's dateOrder,
    // decimal and factor. Without opts this is the 1.0 path (Backup restore,
    // Bank Connect).
    start(csvText, fileName, state, opts) {
      const o = opts || {};
      const analysis = window.StackdImport.analyzeBankCSV(csvText, o.rows ? { rows: o.rows } : undefined);
      let mapping = { ...analysis.guess };
      let presetApplied = false;
      // Presets match by exact header signature; a stored mapping is only
      // trusted when every column index still fits this file's width —
      // otherwise fall back to the fresh guess.
      const preset = (state.importPresets || []).find(p => p.signature === analysis.signature);
      if (preset && preset.mapping) {
        const n = analysis.headerLabels.length;
        const okIdx = (v) => Number.isInteger(v) && v >= -1 && v < n;
        const pm = preset.mapping;
        if (okIdx(pm.date) && okIdx(pm.description) && okIdx(pm.amount) && okIdx(pm.debit) && okIdx(pm.credit) && okIdx(pm.bankRef)) {
          mapping = { ...pm };
          presetApplied = true;
        }
      }
      // v0.99 review fix: a defaultAccountId pointing at a deleted account made
      // the select LOOK like the first real account while the whole import
      // landed on the dead id — only trust it when the account still exists.
      const accs = state.accounts || [];
      const accountId = (state.defaultAccountId && accs.some(a => a.id === state.defaultAccountId))
        ? state.defaultAccountId
        : (accs[0] ? accs[0].id : '');
      if (['dmy', 'mdy', 'ymd'].indexOf(o.dateOrder) !== -1) mapping.dateFormat = o.dateOrder;
      if (o.decimal === 'comma' || o.decimal === 'dot') mapping.decimal = o.decimal;
      this.draft = {
        kind: 'csv', // v1.00: statement drafts (camt/MT940) carry kind 'statement'
        fileName: fileName,
        analysis: analysis,
        mapping: mapping,
        presetApplied: presetApplied,
        accountId: accountId,
        factor: typeof o.factor === 'number' ? o.factor : 1, // 1.1.0 (IE-6)
        items: null,
        stats: null,
        itemsStale: false
      };
    },

    // v1.00: camt.053/052 / MT940 — fixed structure, so no column mapping;
    // #import-map renders as a "statement details" step (account, currency
    // guard, balances, opening-balance offer) feeding the same preview.
    startStatement(statement, fileName, state) {
      const accs = state.accounts || [];
      const accountId = (state.defaultAccountId && accs.some(a => a.id === state.defaultAccountId))
        ? state.defaultAccountId
        : (accs[0] ? accs[0].id : '');
      this.draft = {
        kind: 'statement',
        fileName: fileName,
        statement: statement,
        accountId: accountId,
        setOpening: false, // armed by the details screen when eligible
        items: null,
        stats: null,
        itemsStale: false
      };
      this.draft.setOpening = this.canSetOpening(state);
    },

    clear() { this.draft = null; },

    // v1.03: single build path — construct rows, arm include flags, annotate
    // match/transfer suggestions (plan §7). Used by both Continue buttons and
    // the preview's stale rebuild, so suggestions always reflect the CURRENT
    // account and mapping.
    rebuildItems(d) {
      const res = d.kind === 'statement'
        ? window.StackdImport.buildStatementTransactions(d.statement, d.accountId)
        : window.StackdImport.buildBankTransactions(d.analysis.rowsRaw, d.mapping, d.accountId, d.factor);
      // Only clean rows are includable; duplicates/errors can never be armed
      res.items.forEach(it => { it.include = !!it.tx && !it.duplicate && !it.error; });
      window.StackdImport.annotateImportMatches(res.items, d.accountId);
      d.items = res.items;
      d.stats = res.stats;
      d.itemsStale = false;
    },

    // v1.00: the opening-balance offer only makes sense for an account with no
    // real activity yet — otherwise OPBD would double-count history.
    canSetOpening(state) {
      const d = this.draft;
      if (!d || d.kind !== 'statement' || !d.statement.openingBalance || !d.accountId) return false;
      return !(state.transactions || []).some(t => t.accountId === d.accountId && t.type !== 'opening_balance');
    },

    // v1.00: statement balances keep their OWN currency label — they are the
    // bank's figures, not app amounts (Store.formatCurrency would stamp the
    // app symbol on a possibly foreign value).
    fmtStatementAmount(amount, ccy) {
      const fmt = new Intl.NumberFormat(window.Store.getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return fmt.format(amount) + (ccy ? ' ' + ccy : '');
    },

    // v1.06 U2: the reconciliation verdict as DATA for the success sheet.
    // null = nothing to compare (mapped CSV, no closing balance, or a
    // foreign-currency statement — raw numbers across currencies are noise).
    // Call it AFTER the import dispatches: the app balance must include the
    // rows that just landed. Compares against the bank's closing balance at
    // the statement's closing date (plan §4).
    reconcileVerdict(d) {
      if (!d || d.kind !== 'statement' || !d.statement || !d.statement.closingBalance || !d.statement.closingBalance.date) return null;
      const st = d.statement;
      const accCcy = window.Store.getAccountCurrency(d.accountId); // v1.02: account, not app
      if (st.currency && st.currency !== accCcy) return null;
      const appBal = window.Store.getBalanceAtDate(st.closingBalance.date, [d.accountId]);
      return {
        ok: Math.abs(appBal - st.closingBalance.amount) <= 0.005,
        date: st.closingBalance.date,
        bank: this.fmtStatementAmount(st.closingBalance.amount, st.currency),
        app: window.Store.formatCurrency(appBal, accCcy)
      };
    },

    // Both import views share the "nothing to resume" guard card (deep link /
    // reload lands here with no draft to show).
    emptyState() {
      return `
        <div class="container" style="padding-bottom: 100px;">
          <div class="card" style="text-align: center; padding: var(--space-6) var(--space-4); margin-top: var(--space-6);">
            <div style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-4);">${window.I18n.t('bankImport.noSession')}</div>
            <a href="#settings" class="btn btn-secondary" style="text-decoration: none;">${window.I18n.t('bankImport.backToSettings')}</a>
          </div>
        </div>`;
    },

    // Same sign convention as Components.TransactionItem: sign + abs amount.
    // v1.02: formatted in the TARGET account's currency (one import = one account).
    signedAmount(tx) {
      const ccy = this.draft ? window.Store.getAccountCurrency(this.draft.accountId) : undefined;
      return (tx.type === 'expense' ? '-' : '+') + window.Store.formatCurrency(tx.amount, ccy);
    },

    // v1.01: category chip contents, shared by the preview's render and its
    // in-place updates after a pick (same markup either way).
    catChipInner(tx) {
      const cat = tx.categoryId ? (window.Store.getState().categories || []).find(c => c.id === tx.categoryId) : null;
      return `<i data-lucide="${cat ? (cat.icon || 'pin') : 'tag'}" style="width: 12px; height: 12px;"></i><span>${cat ? esc(cat.name) : window.I18n.t('bankImport.noCategory')}</span>`;
    },

    // v0.99 review fix: parser reasons are stable English tokens (data layer,
    // same convention as stats.skipped) — localize them at render time only.
    errorLabel(reason) {
      const keys = {
        'unrecognised date format': 'bankImport.errDate',
        'invalid amount': 'bankImport.errAmount',
        'missing amount': 'bankImport.errMissing'
      };
      return keys[reason] ? window.I18n.t(keys[reason]) : esc(reason || '');
    }
  },

  // ── Column mapping / statement details (#import-map) ──────────────────────
  ImportMapView: {
    render(state) {
      const S = window.Views._ImportShared;
      const d = S.draft;
      if (!d) return S.emptyState();
      if (d.kind === 'statement') return this._renderStatement(state, d); // v1.00
      const m = d.mapping;
      const cols = d.analysis.columns;

      const colLabel = (c) => {
        const label = c.label ? esc(c.label) : window.I18n.t('bankImport.column', { n: c.index + 1 });
        return c.samples && c.samples.length ? `${label} — ${esc(c.samples[0])}` : label;
      };
      // v0.99: required fields get a hidden blank option instead of "Not in
      // this file", so an undetected column (-1) shows as blank rather than
      // silently masquerading as column 0 while the mapping still holds -1.
      const colOptions = (selected, noneLabel) => {
        const head = noneLabel != null
          ? `<option value="-1" ${selected < 0 ? 'selected' : ''}>${noneLabel}</option>`
          : `<option value="-1" ${selected < 0 ? 'selected' : ''} disabled hidden></option>`;
        return head + cols.map(c =>
          `<option value="${c.index}" ${selected === c.index ? 'selected' : ''}>${colLabel(c)}</option>`
        ).join('');
      };
      const colSelect = (id, labelKey, selected, noneLabel, last) => `
        <div class="form-group"${last ? ' style="margin-bottom: 0;"' : ''}>
          <label class="form-label" for="${id}">${window.I18n.t(labelKey)}</label>
          <select id="${id}" class="form-control" style="appearance: none;">${colOptions(selected, noneLabel)}</select>
        </div>`;

      return `
        <div id="import-map" class="container" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-2);">
            <h1 class="header-title" style="margin: 0;">${window.I18n.t('bankImport.mapTitle')}</h1>
            <a href="#settings" id="imap-close" aria-label="${window.I18n.t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>
          <div style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-4);">${window.I18n.t('bankImport.fileInfo', { count: d.analysis.rowsRaw.length, file: esc(d.fileName) })}</div>
          ${d.presetApplied ? `
          <div class="card" style="display: flex; align-items: flex-start; gap: var(--space-2); padding: var(--space-3) var(--space-4); margin-bottom: var(--space-4); color: var(--text-secondary); font-size: var(--text-xs); line-height: 1.5;">
            <i data-lucide="info" style="width: 16px; height: 16px; flex-shrink: 0;"></i>
            <span>${window.I18n.t('bankImport.presetApplied')}</span>
          </div>` : ''}

          <div class="card" style="margin-bottom: var(--space-4);">
            ${colSelect('imap-col-date', 'bankImport.colDate', m.date)}
            ${colSelect('imap-col-desc', 'bankImport.colDescription', m.description)}
            <div class="form-group">
              <label class="form-label">${window.I18n.t('bankImport.amountMode')}</label>
              <div class="chart-toggle-group" id="imap-amount-mode">
                <button type="button" class="chart-toggle-btn ${m.amountMode === 'split' ? '' : 'active'}" data-mode="single">${window.I18n.t('bankImport.amountSingle')}</button>
                <button type="button" class="chart-toggle-btn ${m.amountMode === 'split' ? 'active' : ''}" data-mode="split">${window.I18n.t('bankImport.amountSplit')}</button>
              </div>
            </div>
            <div id="imap-single-wrap" style="display: ${m.amountMode === 'split' ? 'none' : 'block'};">
              ${colSelect('imap-col-amount', 'bankImport.colAmount', m.amount)}
            </div>
            <div id="imap-split-wrap" style="display: ${m.amountMode === 'split' ? 'block' : 'none'};">
              ${colSelect('imap-col-debit', 'bankImport.colDebit', m.debit)}
              ${colSelect('imap-col-credit', 'bankImport.colCredit', m.credit)}
            </div>
            ${colSelect('imap-col-bankref', 'bankImport.colBankRef', m.bankRef, window.I18n.t('bankImport.colNone'), true)}
          </div>

          <div class="card" style="margin-bottom: var(--space-4);">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3);">
              <div class="form-group">
                <label class="form-label" for="imap-date-format">${window.I18n.t('bankImport.dateFormat')}</label>
                <select id="imap-date-format" class="form-control" style="appearance: none;">
                  <option value="dmy" ${m.dateFormat === 'dmy' ? 'selected' : ''}>${window.I18n.t('bankImport.dateDMY')}</option>
                  <option value="mdy" ${m.dateFormat === 'mdy' ? 'selected' : ''}>${window.I18n.t('bankImport.dateMDY')}</option>
                  <option value="ymd" ${m.dateFormat === 'ymd' ? 'selected' : ''}>${window.I18n.t('bankImport.dateYMD')}</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="imap-decimal">${window.I18n.t('bankImport.decimal')}</label>
                <select id="imap-decimal" class="form-control" style="appearance: none;">
                  <option value="auto" ${m.decimal === 'auto' ? 'selected' : ''}>${window.I18n.t('bankImport.decimalAuto')}</option>
                  <option value="comma" ${m.decimal === 'comma' ? 'selected' : ''}>${window.I18n.t('bankImport.decimalComma')}</option>
                  <option value="dot" ${m.decimal === 'dot' ? 'selected' : ''}>${window.I18n.t('bankImport.decimalDot')}</option>
                </select>
              </div>
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label" for="imap-account">${window.I18n.t('bankImport.targetAccount')}</label>
              <select id="imap-account" class="form-control" style="appearance: none;">${createAccountOptions(state.accounts, d.accountId)}</select>
            </div>
          </div>

          <div class="section-title">${window.I18n.t('bankImport.livePreview')}</div>
          <div class="card import-preview-box" id="imap-preview" style="margin-bottom: var(--space-6);"></div>

          <button class="btn btn-primary" id="btn-imap-continue" style="padding: var(--space-4); border-radius: var(--radius-lg);">${window.I18n.t('bankImport.continue')}</button>
          <div id="imap-error" role="alert" style="color: var(--color-expense); font-size: var(--text-sm); text-align: center; margin-top: var(--space-3);" hidden></div>
        </div>
      `;
    },

    // v1.00: statement details step for camt/MT940 — no column selects, the
    // structure is fixed; the user confirms account + currency + balances.
    _renderStatement(state, d) {
      const S = window.Views._ImportShared;
      const st = d.statement;
      const formatName = st.format === 'camt' ? 'camt.053 (ISO 20022)' : (st.format === 'connect' ? window.I18n.t('bank.formatConnect') : 'MT940'); // v1.07: Bank Connect fetches share this step
      // v1.02: the guard compares against the TARGET ACCOUNT's currency —
      // importing a SEK statement into a SEK account is now the happy path.
      const accCcy = window.Store.getAccountCurrency(d.accountId);
      const mismatch = st.currency && st.currency !== accCcy;
      const canOpen = S.canSetOpening(state);

      const infoRow = (label, value, last) => `
        <div style="display: flex; justify-content: space-between; gap: var(--space-3); ${last ? '' : 'margin-bottom: var(--space-2);'}">
          <span style="color: var(--text-secondary); font-size: var(--text-sm);">${label}</span>
          <span style="font-weight: 600; font-size: var(--text-sm); text-align: right;">${value}</span>
        </div>`;

      return `
        <div id="import-map" class="container" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-2);">
            <h1 class="header-title" style="margin: 0;">${window.I18n.t('bankImport.stmtTitle')}</h1>
            <a href="#settings" id="imap-close" aria-label="${window.I18n.t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>
          <div style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-4);">${window.I18n.t('bankImport.fileInfo', { count: st.entries.length, file: esc(d.fileName) })}</div>
          <div class="card" id="imap-ccy-warn" style="display: ${mismatch ? 'flex' : 'none'}; align-items: flex-start; gap: var(--space-2); padding: var(--space-3) var(--space-4); margin-bottom: var(--space-4); color: var(--color-warning, var(--text-secondary)); font-size: var(--text-xs); line-height: 1.5;">
            <i data-lucide="alert-triangle" style="width: 16px; height: 16px; flex-shrink: 0;"></i>
            <span id="imap-ccy-text">${mismatch ? window.I18n.t('bankImport.currencyMismatch', { statement: esc(st.currency), app: esc(accCcy) }) : ''}</span>
          </div>

          <div class="card" style="margin-bottom: var(--space-4);">
            ${infoRow(window.I18n.t('bankImport.stmtFormat'), formatName)}
            ${st.currency ? infoRow(window.I18n.t('bankImport.stmtCurrency'), esc(st.currency)) : ''}
            ${st.openingBalance ? infoRow(window.I18n.t('bankImport.openingBalance'), `${esc(S.fmtStatementAmount(st.openingBalance.amount, st.currency))}${st.openingBalance.date ? ` <span style="color: var(--text-tertiary); font-weight: 400;">${esc(st.openingBalance.date)}</span>` : ''}`) : ''}
            ${st.closingBalance ? infoRow(window.I18n.t('bankImport.closingBalance'), `${esc(S.fmtStatementAmount(st.closingBalance.amount, st.currency))}${st.closingBalance.date ? ` <span style="color: var(--text-tertiary); font-weight: 400;">${esc(st.closingBalance.date)}</span>` : ''}`, true) : ''}
          </div>

          <div class="card" style="margin-bottom: var(--space-4);">
            <div class="form-group" style="margin-bottom: ${canOpen ? 'var(--space-3)' : '0'};">
              <label class="form-label" for="imap-account">${window.I18n.t('bankImport.targetAccount')}</label>
              <select id="imap-account" class="form-control" style="appearance: none;">${createAccountOptions(state.accounts, d.accountId)}</select>
            </div>
            <label id="imap-opening-wrap" style="display: ${canOpen ? 'flex' : 'none'}; align-items: flex-start; gap: var(--space-2); font-size: var(--text-sm); cursor: pointer;">
              <input type="checkbox" id="imap-set-opening" class="import-check" style="margin-top: 2px;" ${d.setOpening ? 'checked' : ''}>
              <span>${st.openingBalance ? window.I18n.t('bankImport.setOpening', { amount: esc(S.fmtStatementAmount(st.openingBalance.amount, st.currency)), date: esc(st.openingBalance.date || '—') }) /* 1.0.2 (BUG-24): file text */ : ''}</span>
            </label>
          </div>

          <div class="section-title">${window.I18n.t('bankImport.livePreview')}</div>
          <div class="card import-preview-box" id="imap-preview" style="margin-bottom: var(--space-6);"></div>

          <button class="btn btn-primary" id="btn-imap-continue" style="padding: var(--space-4); border-radius: var(--radius-lg);">${window.I18n.t('bankImport.continue')}</button>
          <div id="imap-error" role="alert" style="color: var(--color-expense); font-size: var(--text-sm); text-align: center; margin-top: var(--space-3);" hidden></div>
        </div>
      `;
    },

    attachEvents(container, state) {
      const S = window.Views._ImportShared;
      const d = S.draft;
      if (!d) return;
      if (d.kind === 'statement') { this._attachStatement(container, state, d); return; } // v1.00
      const m = d.mapping;
      const $ = (id) => container.querySelector('#' + id);

      // ✕ discards the in-flight session; the anchor's href performs the nav
      $('imap-close').addEventListener('click', () => { S.clear(); });

      // Live preview: re-parses the first 3 data rows against the current
      // mapping after every control change (pure DOM update, no re-render).
      const refreshPreview = () => {
        const box = $('imap-preview');
        if (!box) return;
        const res = window.StackdImport.buildBankTransactions(d.analysis.rowsRaw.slice(0, 3), m, d.accountId, d.factor);
        box.innerHTML = res.items.map(it => it.tx ? `
          <div class="import-preview-row">
            <span style="color: var(--text-tertiary); flex-shrink: 0;">${fmtRowDate(it.tx.date)}</span>
            <span class="import-ellipsis" style="flex: 1;">${esc(it.tx.comment) || '—'}</span>
            <span class="${it.tx.type === 'income' ? 'text-income' : 'text-expense'}" style="font-weight: 700; flex-shrink: 0;">${S.signedAmount(it.tx)}</span>
          </div>` : `
          <div class="import-preview-row" style="color: var(--text-tertiary);">
            <i data-lucide="alert-triangle" style="width: 14px; height: 14px; flex-shrink: 0;"></i>
            <span class="import-ellipsis">${S.errorLabel(it.error)}</span>
          </div>`
        ).join('') || `<div class="import-preview-row" style="color: var(--text-tertiary);">—</div>`;
        if (window.StackdHydrateIcons) window.StackdHydrateIcons(box);
      };

      // DebtSimView bind pattern: every control writes straight into the draft.
      // v0.99 review fix: any edit also marks previously built preview items
      // stale — browser back/forward can reach #import-preview without another
      // Continue, and it must never import rows built from an older mapping.
      const touch = () => { d.itemsStale = true; refreshPreview(); };
      const bindCol = (id, prop) => {
        const el = $(id);
        if (el) el.addEventListener('change', () => { m[prop] = parseInt(el.value, 10); touch(); });
      };
      bindCol('imap-col-date', 'date');
      bindCol('imap-col-desc', 'description');
      bindCol('imap-col-amount', 'amount');
      bindCol('imap-col-debit', 'debit');
      bindCol('imap-col-credit', 'credit');
      bindCol('imap-col-bankref', 'bankRef');
      $('imap-date-format').addEventListener('change', (e) => { m.dateFormat = e.target.value; touch(); });
      $('imap-decimal').addEventListener('change', (e) => { m.decimal = e.target.value; touch(); });
      $('imap-account').addEventListener('change', (e) => { d.accountId = e.target.value; touch(); });

      container.querySelectorAll('#imap-amount-mode .chart-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          m.amountMode = btn.dataset.mode;
          container.querySelectorAll('#imap-amount-mode .chart-toggle-btn').forEach(b => b.classList.toggle('active', b === btn));
          $('imap-single-wrap').style.display = m.amountMode === 'split' ? 'none' : 'block';
          $('imap-split-wrap').style.display = m.amountMode === 'split' ? 'block' : 'none';
          touch();
        });
      });

      $('btn-imap-continue').addEventListener('click', () => {
        const amountOk = m.amountMode === 'split' ? (m.debit >= 0 && m.credit >= 0) : m.amount >= 0;
        if (!(m.date >= 0 && m.description >= 0 && amountOk && d.accountId)) {
          // v1.06 U2: inline error under the button instead of alert()
          const err = $('imap-error');
          if (err) { err.textContent = window.I18n.t('bankImport.mappingIncomplete'); err.hidden = false; }
          return;
        }
        S.rebuildItems(d); // v1.03: build + include flags + match/transfer suggestions
        window.Router.navigate('#import-preview');
      });

      refreshPreview();
    },

    // v1.00: events for the statement details step. Account choice is the only
    // real input; changing it re-keys every row (importKeys embed the account),
    // so it marks any built items stale exactly like a mapping edit does.
    _attachStatement(container, state, d) {
      const S = window.Views._ImportShared;
      const $ = (id) => container.querySelector('#' + id);

      $('imap-close').addEventListener('click', () => { S.clear(); });

      const refreshPreview = () => {
        const box = $('imap-preview');
        if (!box) return;
        const slice = { entries: d.statement.entries.slice(0, 3) };
        const res = window.StackdImport.buildStatementTransactions(slice, d.accountId);
        box.innerHTML = res.items.map(it => it.tx ? `
          <div class="import-preview-row">
            <span style="color: var(--text-tertiary); flex-shrink: 0;">${fmtRowDate(it.tx.date)}</span>
            <span class="import-ellipsis" style="flex: 1;">${esc(it.tx.comment) || '—'}</span>
            <span class="${it.tx.type === 'income' ? 'text-income' : 'text-expense'}" style="font-weight: 700; flex-shrink: 0;">${S.signedAmount(it.tx)}</span>
          </div>` : `
          <div class="import-preview-row" style="color: var(--text-tertiary);">
            <i data-lucide="alert-triangle" style="width: 14px; height: 14px; flex-shrink: 0;"></i>
            <span class="import-ellipsis">${S.errorLabel(it.error)}</span>
          </div>`
        ).join('') || `<div class="import-preview-row" style="color: var(--text-tertiary);">—</div>`;
        if (window.StackdHydrateIcons) window.StackdHydrateIcons(box);
      };

      $('imap-account').addEventListener('change', (e) => {
        d.accountId = e.target.value;
        d.itemsStale = true;
        // v1.02: the currency guard is per-account — re-evaluate on change
        const warn = $('imap-ccy-warn');
        if (warn) {
          const accCcy = window.Store.getAccountCurrency(d.accountId);
          const mm = !!(d.statement.currency && d.statement.currency !== accCcy);
          // inline display, not [hidden] — the card's own display:flex would
          // win; the text also empties so the DOM carries no phantom warning.
          warn.style.display = mm ? 'flex' : 'none';
          const txt = $('imap-ccy-text');
          if (txt) txt.textContent = mm ? window.I18n.t('bankImport.currencyMismatch', { statement: d.statement.currency, app: accCcy }) : '';
        }
        // Eligibility is per-account: re-arm the offer for a fresh account,
        // hide it for one that already has history.
        const eligible = S.canSetOpening(window.Store.getState());
        d.setOpening = eligible;
        const wrap = $('imap-opening-wrap');
        if (wrap) wrap.style.display = eligible ? 'flex' : 'none';
        const cb = $('imap-set-opening');
        if (cb) cb.checked = eligible;
        refreshPreview();
      });

      const openingCb = $('imap-set-opening');
      if (openingCb) openingCb.addEventListener('change', (e) => { d.setOpening = e.target.checked; });

      $('btn-imap-continue').addEventListener('click', () => {
        if (!d.accountId) {
          // 1.0.1 (BUG-21): inline, like the mapping step, not alert()
          const err = $('imap-error');
          if (err) { err.textContent = window.I18n.t('bankImport.noAccounts'); err.hidden = false; }
          return;
        }
        S.rebuildItems(d); // v1.03
        window.Router.navigate('#import-preview');
      });

      refreshPreview();
    }
  },

  // ── Review & confirm (#import-preview) ────────────────────────────────────
  ImportPreviewView: {
    render(state) {
      const S = window.Views._ImportShared;
      const d = S.draft;
      // v0.99 review fix: browser back/forward can land here after the mapping
      // or account changed on the map screen — rebuild from the CURRENT draft
      // instead of importing rows built for an older mapping. Include flags
      // reset (correct: they belonged to the old rows); an edit that broke the
      // mapping drops to the no-session guard below.
      if (d && d.items && d.itemsStale) {
        if (d.kind === 'statement') { // v1.00: only the target account can change
          if (d.accountId) {
            S.rebuildItems(d); // v1.03
          } else {
            d.items = null;
            d.stats = null;
          }
        } else {
          const m = d.mapping;
          const amountOk = m.amountMode === 'split' ? (m.debit >= 0 && m.credit >= 0) : m.amount >= 0;
          if (m.date >= 0 && m.description >= 0 && amountOk && d.accountId) {
            S.rebuildItems(d); // v1.03
          } else {
            d.items = null;
            d.stats = null;
          }
        }
        d.itemsStale = false;
      }
      if (!d || !d.items) return S.emptyState();
      const stats = d.stats || { total: 0, ok: 0, duplicates: 0, errors: 0 };
      const cleanCount = d.items.filter(it => it.tx && !it.duplicate && !it.error).length;
      const selectedCount = d.items.filter(it => it.include).length;

      // Rows render as ONE joined string and share ONE delegated listener —
      // a statement export can easily hold 1000+ rows.
      const rowHtml = (it, i) => {
        if (it.tx && !it.duplicate && !it.error) {
          return `
            <label class="import-row">
              <input type="checkbox" class="import-check import-row-check" data-i="${i}" ${it.include ? 'checked' : ''}>
              <div class="import-row-main">
                <div class="import-ellipsis" style="font-weight: 600; font-size: var(--text-sm);">${esc(it.tx.comment) || '—'}</div>
                <div style="font-size: var(--text-xs); color: var(--text-tertiary);">${fmtRowDate(it.tx.date)}</div>
                <button type="button" class="import-row-cat" data-i="${i}" style="display: ${(it.match && it.matchAction === 'link') || (it.transfer && it.transferAction === 'pair') ? 'none' : ''};">${S.catChipInner(it.tx)}</button>
                ${it.match ? `
                <div class="import-row-suggest">${window.I18n.t('bankImport.matchNote', { desc: esc(it.match.comment) || '—', date: fmtRowDate(it.match.date) })}</div>
                <button type="button" class="import-row-rule import-row-action" data-i="${i}" data-kind="match">${window.I18n.t(it.matchAction === 'link' ? 'bankImport.actionLink' : 'bankImport.actionNew')}</button>` : ''}
                ${!it.match && it.transfer ? `
                <div class="import-row-suggest">${window.I18n.t('bankImport.transferNote', { account: esc(it.transfer.accountName), date: fmtRowDate(it.transfer.date) })}</div>
                <button type="button" class="import-row-rule import-row-action" data-i="${i}" data-kind="transfer">${window.I18n.t(it.transferAction === 'pair' ? 'bankImport.actionPair' : 'bankImport.actionNew')}</button>` : ''}
              </div>
              <div class="${it.tx.type === 'income' ? 'text-income' : 'text-expense'}" style="font-weight: 700; font-size: var(--text-sm); flex-shrink: 0;">${S.signedAmount(it.tx)}</div>
            </label>`;
        }
        if (it.tx) { // duplicate: parseable but already imported — dimmed, unselectable
          return `
            <div class="import-row import-row-muted">
              <div class="import-row-main">
                <div class="import-ellipsis" style="font-weight: 600; font-size: var(--text-sm);">${esc(it.tx.comment) || '—'}</div>
                <div style="font-size: var(--text-xs); color: var(--text-tertiary);">${fmtRowDate(it.tx.date)}</div>
              </div>
              <span class="import-row-badge">${window.I18n.t('bankImport.duplicateBadge')}</span>
              <div class="${it.tx.type === 'income' ? 'text-income' : 'text-expense'}" style="font-weight: 700; font-size: var(--text-sm); flex-shrink: 0;">${S.signedAmount(it.tx)}</div>
            </div>`;
        }
        return `
          <div class="import-row import-row-muted">
            <div class="import-row-main">
              <div class="import-ellipsis" style="font-size: var(--text-sm);">${S.errorLabel(it.error)}</div>
            </div>
            <span class="import-row-badge">${window.I18n.t('bankImport.errorBadge')}</span>
          </div>`;
      };

      return `
        <div id="import-preview" class="container" style="padding-bottom: 100px;">
          <div style="display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-4); margin-bottom: var(--space-4);">
            <a href="#import-map" class="touch-target" aria-label="${window.I18n.t('bankImport.mapTitle')}" style="display: flex; align-items: center; color: var(--text-secondary);"><i data-lucide="chevron-left" style="width: 22px; height: 22px;"></i></a>
            <h1 class="header-title" style="margin: 0; flex: 1;">${window.I18n.t('bankImport.previewTitle')}</h1>
            <a href="#settings" id="iprev-close" aria-label="${window.I18n.t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>

          <div class="card" style="margin-bottom: var(--space-4);">
            <div id="iprev-selected-text" style="font-weight: 700;">${window.I18n.t('bankImport.summary', { count: selectedCount })}</div>
            ${stats.duplicates > 0 ? `<div style="font-size: var(--text-xs); color: var(--text-secondary); margin-top: var(--space-1);">${window.I18n.t('bankImport.duplicates', { count: stats.duplicates })}</div>` : ''}
            ${stats.errors > 0 ? `<div style="font-size: var(--text-xs); color: var(--text-secondary); margin-top: var(--space-1);">${window.I18n.t('bankImport.errors', { count: stats.errors })}</div>` : ''}
            ${(() => { // v1.03: match/transfer suggestion counts
              const matched = d.items.filter(x => x.match).length;
              const transfers = d.items.filter(x => !x.match && x.transfer).length;
              return (matched > 0 ? `<div style="font-size: var(--text-xs); color: var(--text-secondary); margin-top: var(--space-1);">${window.I18n.t('bankImport.matchedSummary', { count: matched })}</div>` : '')
                + (transfers > 0 ? `<div style="font-size: var(--text-xs); color: var(--text-secondary); margin-top: var(--space-1);">${window.I18n.t('bankImport.transferSummary', { count: transfers })}</div>` : '');
            })()}
            <label style="display: flex; align-items: center; gap: var(--space-2); margin-top: var(--space-3); font-size: var(--text-sm); font-weight: 600; cursor: pointer;">
              <input type="checkbox" id="iprev-toggle-all" class="import-check" ${cleanCount > 0 && selectedCount === cleanCount ? 'checked' : ''} ${cleanCount === 0 ? 'disabled' : ''}>
              ${window.I18n.t('bankImport.toggleAll')}
            </label>
          </div>

          <div class="card" style="padding-top: 0; padding-bottom: 0; margin-bottom: var(--space-6);">
            <div id="iprev-list">${d.items.map((it, i) => rowHtml(it, i)).join('')}</div>
          </div>

          <button class="btn btn-primary" id="btn-iprev-confirm" style="padding: var(--space-4); border-radius: var(--radius-lg);">${window.I18n.t('bankImport.confirm', { count: selectedCount })}</button>
          <div id="iprev-error" role="alert" style="color: var(--color-expense); font-size: var(--text-sm); text-align: center; margin-top: var(--space-3);" hidden></div>
        </div>
      `;
    },

    attachEvents(container, state) {
      const S = window.Views._ImportShared;
      const d = S.draft;
      if (!d || !d.items) return;
      const $ = (id) => container.querySelector('#' + id);

      // ✕ discards the session; the back chevron keeps it (href-only nav)
      $('iprev-close').addEventListener('click', () => { S.clear(); });

      const cleanCount = () => d.items.filter(it => it.tx && !it.duplicate && !it.error).length;

      // In-place summary/confirm refresh — checkbox toggles never dispatch or
      // re-render, they just patch the three affected texts.
      const updateSummary = () => {
        const count = d.items.filter(it => it.include).length;
        const txt = $('iprev-selected-text');
        if (txt) txt.textContent = window.I18n.t('bankImport.summary', { count: count });
        const btn = $('btn-iprev-confirm');
        if (btn) btn.textContent = window.I18n.t('bankImport.confirm', { count: count });
        const err = $('iprev-error'); // v1.06 U2: the inline error clears once something is selected
        if (err && count > 0) err.hidden = true;
        const all = $('iprev-toggle-all');
        if (all) { const c = cleanCount(); all.checked = c > 0 && count === c; }
      };

      $('iprev-list').addEventListener('change', (e) => {
        const cb = e.target && e.target.classList && e.target.classList.contains('import-row-check') ? e.target : null;
        if (!cb) return;
        const it = d.items[Number(cb.dataset.i)];
        if (it) it.include = cb.checked;
        updateSummary();
      });

      // v1.01: category chip → picker; "Remember" pill → teach a rule and
      // apply it to every other uncategorized row of the same merchant.
      $('iprev-list').addEventListener('click', (e) => {
        // v1.03: the link/pair action pill (checked FIRST — it also carries
        // the .import-row-rule class for its styling).
        const actionBtn = e.target && e.target.closest ? e.target.closest('.import-row-action') : null;
        if (actionBtn) {
          e.preventDefault();
          e.stopPropagation();
          const it2 = d.items[Number(actionBtn.dataset.i)];
          if (!it2) return;
          if (actionBtn.dataset.kind === 'match') {
            it2.matchAction = it2.matchAction === 'link' ? 'new' : 'link';
            actionBtn.textContent = window.I18n.t(it2.matchAction === 'link' ? 'bankImport.actionLink' : 'bankImport.actionNew');
          } else {
            it2.transferAction = it2.transferAction === 'pair' ? 'new' : 'pair';
            actionBtn.textContent = window.I18n.t(it2.transferAction === 'pair' ? 'bankImport.actionPair' : 'bankImport.actionNew');
          }
          // the category chip only matters when importing as new
          const row = actionBtn.closest('.import-row');
          const chipEl = row ? row.querySelector('.import-row-cat') : null;
          const linking = (it2.match && it2.matchAction === 'link') || (it2.transfer && it2.transferAction === 'pair');
          if (chipEl) chipEl.style.display = linking ? 'none' : '';
          return;
        }
        const chip = e.target && e.target.closest ? e.target.closest('.import-row-cat') : null;
        const pill = e.target && e.target.closest ? e.target.closest('.import-row-rule') : null;
        if (!chip && !pill) return;
        // Rows are <label>s — stop the click from toggling the checkbox.
        e.preventDefault();
        e.stopPropagation();
        const idx = Number((chip || pill).dataset.i);
        const it = d.items[idx];
        if (!it || !it.tx) return;

        if (pill) {
          const match = window.StackdImport.suggestRuleMatch(it.tx.comment);
          if (match && it.tx.categoryId) {
            d.items.forEach(other => {
              if (other !== it && other.tx && !other.error && !other.tx.categoryId &&
                  String(other.tx.comment || '').toLowerCase().indexOf(match) !== -1) {
                other.tx.categoryId = it.tx.categoryId;
              }
            });
            // The coalesced emit re-renders the preview from d.items — every
            // chip refreshes and the transient pill disappears with it.
            window.Store.dispatch('ADD_IMPORT_RULE', { match: match, categoryId: it.tx.categoryId });
          }
          return;
        }

        window.Components.CategorySelectionModal.show({
          selectedCategoryId: it.tx.categoryId || '',
          typeHint: it.tx.type,
          onSelect: (cat) => {
            it.tx.categoryId = cat && cat.id ? cat.id : '';
            chip.innerHTML = S.catChipInner(it.tx);
            if (window.StackdHydrateIcons) window.StackdHydrateIcons(chip);
            const oldPill = chip.parentElement.querySelector('.import-row-rule');
            if (oldPill) oldPill.remove();
            if (it.tx.categoryId) {
              const match = window.StackdImport.suggestRuleMatch(it.tx.comment);
              if (match) {
                chip.insertAdjacentHTML('afterend',
                  `<button type="button" class="import-row-rule" data-i="${idx}">${window.I18n.t('bankImport.alwaysUse', { match: esc(match) })}</button>`);
              }
            }
          }
        });
      });

      $('iprev-toggle-all').addEventListener('change', (e) => {
        const on = e.target.checked;
        d.items.forEach(it => { if (it.tx && !it.duplicate && !it.error) it.include = on; });
        container.querySelectorAll('.import-row-check').forEach(cb => { cb.checked = on; });
        updateSummary();
      });

      $('btn-iprev-confirm').addEventListener('click', () => {
        const chosen = d.items.filter(it => it.include && it.tx && !it.duplicate && !it.error);
        if (chosen.length === 0) {
          // v1.06 U2: inline error under the button instead of alert()
          const err = $('iprev-error');
          if (err) { err.textContent = window.I18n.t('bankImport.nothingSelected'); err.hidden = false; }
          return;
        }
        // v1.03 (plan §7): split the selection — LINK absorbs the bank
        // identity into an existing row, PAIR inserts + joins a transfer,
        // everything else inserts as new.
        const isLink = (it) => it.match && it.matchAction === 'link';
        const isPair = (it) => !isLink(it) && it.transfer && it.transferAction === 'pair';
        const links = chosen.filter(isLink).map(it => ({
          txId: it.match.txId, importKey: it.tx.importKey, bankRef: it.tx.bankRef
        }));
        const pairs = chosen.filter(isPair).map(it => ({ existingTxId: it.transfer.txId, tx: it.tx }));
        const selected = chosen.filter(it => !isLink(it) && !isPair(it)).map(it => it.tx);
        let imported = 0;
        // 1.0.2 (BUG-34): opening balance, matches, rows and preset land as
        // ONE change — never an opening balance without its rows.
        const landed = window.Store.batch(() => {
          // v1.00: honour the opening-balance offer BEFORE the batch lands —
          // eligibility means "no real activity yet", which the import ends.
          if (d.kind === 'statement' && d.setOpening && S.canSetOpening(window.Store.getState())) {
            const ob = d.statement.openingBalance;
            window.Store.dispatch('UPDATE_ACCOUNT', {
              id: d.accountId,
              openingBalance: ob.amount,
              // 1.0.2 (BUG-24): file text — only a real YMD may date the row
              openingDate: /^\d{4}-\d{2}-\d{2}$/.test(ob.date || '') ? ob.date : undefined
            });
          }
          // v0.99 review fix: report what the store ACCEPTED, not what was
          // selected — the dispatch's dedup defence may skip rows (state
          // mutates synchronously, so the before/after delta is exact).
          const before = window.Store.getState().transactions.length;
          if (links.length || pairs.length) {
            window.Store.dispatch('APPLY_IMPORT_MATCHES', { links: links, transfers: pairs }); // v1.03
          }
          if (selected.length) {
            window.Store.dispatch('BATCH_IMPORT_BANK_TRANSACTIONS', { transactions: selected });
          }
          // total new rows = plain inserts + pair legs; links add none
          imported = window.Store.getState().transactions.length - before;
          if (d.kind !== 'statement') { // v1.00: presets only exist for mapped CSVs
            window.Store.dispatch('SAVE_IMPORT_PRESET', { signature: d.analysis.signature, mapping: d.mapping });
          }
        });
        if (!landed) return; // nothing landed; the store's sheet says why; the preview stays for a retry
        const acc = (window.Store.getState().accounts || []).find(a => a.id === d.accountId);
        // v1.06 U2 (docs/import-ux-plan.md §3): the ending is a success sheet
        // over Settings instead of an alert() chain — counts as rows, the
        // v1.00 reconciliation verdict as a visual state, and a "View
        // transactions" deep link. The sheet lives in #modal-container,
        // outside the router's innerHTML swap, so it survives the navigation.
        const verdict = S.reconcileVerdict(d);
        window.Router.navigate('#settings');
        window.Components.ImportSuccessModal.show({
          imported: imported,
          linked: links.length,
          paired: pairs.length,
          accountId: d.accountId,
          accountName: acc ? acc.name : '',
          verdict: verdict
        });
        // v0.99 review fix: clearing synchronously made the coalesced emit
        // repaint this view as the no-session card for a frame before Settings
        // rendered. The hashchange task is already queued ahead of this timer.
        setTimeout(() => { S.clear(); }, 0);
      });
    }
  }
});

// -------------------------
// BANK CONNECT (v1.05, docs/bank-connect-ux-plan.md B2)
// -------------------------
// Hub (#bank-connect) + bank picker (#bank-connect-add). Every broker call
// goes through window.BankConnect and only after BankConnect.isEnabled(state)
// — the master toggle is the network consent switch (D-C10). The connect
// return leg, account mapping and fetch land in B3.
Object.assign(window.Views, {
  _BankShared: {
    // Transient picker state that must survive the wholesale re-render the
    // store's emit triggers (the DOM is replaced; this object is not).
    picker: null,
    resetPicker() {
      this.picker = { country: null, query: '', selectedId: null, institutions: null, loading: false, error: null, seq: 0 };
      return this.picker;
    },
    getPicker() {
      return this.picker || this.resetPicker();
    },

    chip(kind, days) {
      const t = (k, p) => window.I18n.t(k, p);
      const map = {
        active: { key: 'bank.chipActive', color: 'var(--color-income)' },
        expiring: { key: 'bank.chipExpiring', color: 'var(--color-accent)' },
        expired: { key: 'bank.chipExpired', color: 'var(--color-expense)' },
        subscription: { key: 'bank.chipSubscription', color: 'var(--color-accent)' },
        paused: { key: 'bank.chipPaused', color: 'var(--text-tertiary)' }
      };
      const m = map[kind] || map.active;
      const label = kind === 'expiring' ? t(m.key, { count: Math.max(0, days || 0) }) : t(m.key);
      return `<span class="bank-chip bank-chip-${escapeAttr(kind)}" style="display: inline-block; font-size: var(--text-xs); font-weight: 600; color: ${m.color}; background: var(--bg-surface-sunken); border-radius: 999px; padding: 2px 10px; white-space: nowrap; flex-shrink: 0;">${label}</span>`;
    },

    connectionCard(state, conn) {
      const BC = window.BankConnect;
      const t = (k, p) => window.I18n.t(k, p);
      const kind = BC.connectionStatus(state, conn);
      const days = BC.daysUntil(conn.expiresAt);
      const canFetch = kind === 'active' || kind === 'expiring';
      const accounts = (conn.accounts || []).map(a => {
        const acc = (state.accounts || []).find(x => x.id === a.stackdAccountId);
        const target = acc ? esc(acc.name) : `<span style="color: var(--text-tertiary);">${t('bank.accountUnlinked')}</span>`;
        const cur = a.currency && a.currency !== state.currency ? ` <span style="color: var(--text-tertiary);">· ${esc(a.currency)}</span>` : '';
        // v1.07 B3: the mock bank has no IBAN — fall back to the account name.
        const label = a.ibanTail ? `•••• ${esc(a.ibanTail)}` : esc(a.name || t('bank.accountUnnamed'));
        // v1.07 B3: per-account action — Import (mapped) or Link (unmapped).
        // v1.08 B4: "Review N new" when a background refresh holds rows.
        const pending = BC.pendingFor(conn.ref, a.bankAccountId);
        const small = 'margin-left: auto; padding: 4px 12px; min-height: 0; height: 28px; font-size: var(--text-xs); width: auto; white-space: nowrap;';
        const action = !canFetch ? '' : (acc
          ? (pending && pending.newCount > 0
            ? `<button type="button" class="btn btn-primary bank-acc-review" data-ref="${escapeAttr(conn.ref)}" data-acc="${escapeAttr(a.bankAccountId)}" style="${small}">${t('bank.reviewNew', { count: pending.newCount })}</button>`
            : `<button type="button" class="btn btn-secondary bank-acc-import" data-ref="${escapeAttr(conn.ref)}" data-acc="${escapeAttr(a.bankAccountId)}" style="${small}">${t('bank.importAction')}</button>`)
          : `<button type="button" class="btn btn-secondary bank-acc-link" data-ref="${escapeAttr(conn.ref)}" style="${small}">${t('bank.linkAction')}</button>`);
        return `<div style="display: flex; align-items: center; gap: 6px; font-size: var(--text-sm); color: var(--text-secondary);"><span>${label}</span><span aria-hidden="true">→</span><span style="color: var(--text-primary); font-weight: 500;">${target}</span>${cur}${action}</div>`;
      }).join('');
      const syncedText = conn.lastFetchAt
        ? t('bank.lastSyncedOn', { date: BC.formatDate(conn.lastFetchAt) })
        : t('bank.neverSynced');
      // v1.08 B4 degradation (§3.10): a failed refresh turns the line amber
      // and changes nothing else. Consent expiry has its own chip.
      const synced = conn.lastError && conn.lastError !== 'consent_expired'
        ? `<span class="bank-sync-failed" style="color: var(--color-accent);">${conn.lastFetchAt ? t('bank.syncFailed', { date: BC.formatDate(conn.lastFetchAt) }) : t('bank.syncFailedNever')}</span>`
        : syncedText;
      const pendingTotal = (conn.accounts || []).reduce((s, a) => { const p = BC.pendingFor(conn.ref, a.bankAccountId); return s + (p && p.newCount > 0 ? p.newCount : 0); }, 0);
      const actionsRow = canFetch || kind === 'expired' ? `
          <div class="bank-conn-actions" style="display: flex; gap: var(--space-2); margin-top: var(--space-3);">
            ${kind === 'expired'
              ? `<button type="button" class="btn btn-primary bank-conn-reconnect" data-ref="${escapeAttr(conn.ref)}" style="flex: 1; padding: 8px 12px; min-height: 0; height: 36px; font-size: var(--text-sm);">${t('bank.reconnect')}</button>`
              : `<button type="button" class="btn btn-primary bank-conn-refresh" data-ref="${escapeAttr(conn.ref)}" style="flex: 1; padding: 8px 12px; min-height: 0; height: 36px; font-size: var(--text-sm);">${t('bank.refreshNow')}</button>`}
            <button type="button" class="btn btn-secondary bank-conn-manage" data-ref="${escapeAttr(conn.ref)}" style="flex: 1; padding: 8px 12px; min-height: 0; height: 36px; font-size: var(--text-sm);">${t('bank.manage')}</button>
          </div>` : `
          <div class="bank-conn-actions" style="display: flex; gap: var(--space-2); margin-top: var(--space-3);">
            <button type="button" class="btn btn-secondary bank-conn-manage" data-ref="${escapeAttr(conn.ref)}" style="flex: 1; padding: 8px 12px; min-height: 0; height: 36px; font-size: var(--text-sm);">${t('bank.manage')}</button>
          </div>`;
      return `
        <div class="card bank-conn-card" data-ref="${escapeAttr(conn.ref)}" style="margin-bottom: var(--space-3);">
          <div style="display: flex; align-items: center; gap: var(--space-3); ${accounts ? 'margin-bottom: var(--space-3);' : ''}">
            ${BC.logoHtml({ name: conn.institutionName || conn.institutionId, logo: conn.logo })}
            <div style="flex: 1; min-width: 0;">
              <div class="list-item-title" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${esc(conn.institutionName || conn.institutionId)}</div>
              <div class="list-item-subtitle">${synced}</div>
            </div>
            ${pendingTotal ? `<span class="bank-new-badge" style="display: inline-block; font-size: var(--text-xs); font-weight: 700; color: var(--color-income); background: var(--color-income-bg); border-radius: 999px; padding: 2px 8px; white-space: nowrap; flex-shrink: 0;">${t('bank.newCount', { count: pendingTotal })}</span>` : ''}
            ${this.chip(kind, days)}
          </div>
          ${accounts ? `<div style="display: flex; flex-direction: column; gap: 6px;">${accounts}</div>` : ''}
          ${actionsRow}
        </div>`;
    },

    institutionRow(inst, selected) {
      const BC = window.BankConnect;
      const t = (k, p) => window.I18n.t(k, p);
      return `
        <div class="list-item bank-inst-row" data-id="${escapeAttr(inst.id)}" role="button" tabindex="0" aria-pressed="${selected ? 'true' : 'false'}" style="gap: var(--space-3); ${selected ? 'border-color: var(--color-accent); box-shadow: 0 0 0 1px var(--color-accent);' : ''}">
          ${BC.logoHtml(inst)}
          <div class="list-item-content" style="flex: 1; min-width: 0;">
            <div class="list-item-title" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${esc(inst.name)}</div>
            <div class="list-item-subtitle">${t('bank.instMeta', { days: inst.historyDays, consent: inst.maxValidityDays })}</div>
          </div>
          ${selected ? '<i data-lucide="check" style="width: 20px; height: 20px; color: var(--color-accent); flex-shrink: 0;"></i>' : ''}
        </div>`;
    },

    renderInstList() {
      const P = this.getPicker();
      const t = (k, p) => window.I18n.t(k, p);
      if (P.loading) {
        return `<div class="card" id="bank-inst-loading" style="text-align: center; color: var(--text-secondary); font-size: var(--text-sm); padding: var(--space-6) var(--space-4);">${t('bank.loading')}</div>`;
      }
      if (P.error) {
        return `
          <div class="card" id="bank-inst-error" style="text-align: center; padding: var(--space-5) var(--space-4);">
            <div style="color: var(--text-secondary); font-size: var(--text-sm); margin-bottom: var(--space-3); line-height: 1.5;">${t('bank.loadError')}</div>
            <button type="button" class="btn btn-secondary" id="bank-inst-retry">${t('bank.retry')}</button>
          </div>`;
      }
      const all = P.institutions || [];
      const q = String(P.query || '').trim().toLowerCase();
      const list = q ? all.filter(i => String(i.name).toLowerCase().includes(q)) : all;
      if (!list.length) {
        return `
          <div class="card" id="bank-inst-empty" style="text-align: center; padding: var(--space-5) var(--space-4); color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6;">
            ${t('bank.noResults')}<br>
            <a href="#settings" id="bank-go-import" style="color: var(--color-accent); font-weight: 600;">${t('bank.goToImport')}</a>
          </div>`;
      }
      return list.map(i => this.institutionRow(i, i.id === P.selectedId)).join('');
    }
  },

  // ── Hub (#bank-connect) ───────────────────────────────────────────────────
  BankConnectHubView: {
    render(state) {
      const BC = window.BankConnect;
      const S = window.Views._BankShared;
      const t = (k, p) => window.I18n.t(k, p);
      const available = !!(BC && BC.isAvailable());
      const enabled = !!(BC && BC.isEnabled(state));
      const conns = BC ? BC.connections(state) : [];
      const atCap = !!BC && conns.length >= BC.MAX_CONNECTIONS;
      // v1.11 B7 (UX plan §3.12 / §16.3): on the web build the toggle-on
      // state is the pairing screen until the browser holds a session.
      const web = !!(BC && BC.isWebSession());
      const unpaired = web && enabled && !BC.hasWebSession();

      const topCard = `
        <div class="card card-elevated" style="margin-bottom: var(--space-4); padding: var(--space-4) var(--space-5);">
          <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; ${available ? '' : 'opacity: 0.5;'}">
            <div style="display: flex; align-items: center; gap: var(--space-3);">
              <div class="list-item-icon" style="margin: 0;" aria-hidden="true"><i data-lucide="landmark"></i></div>
              <div>
                <div class="list-item-title" id="label-bank-toggle">${t('bank.toggleLabel')}</div>
                <div class="list-item-subtitle" id="bank-toggle-subtitle">${enabled ? t('bank.toggleOn') : t('bank.toggleOff')}</div>
              </div>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" id="bank-toggle" ${enabled ? 'checked' : ''} ${available ? '' : 'disabled'} aria-labelledby="label-bank-toggle">
              <span class="slider"></span>
            </label>
          </div>
          <div id="bank-open-settings" class="touch-target" role="button" tabindex="0" aria-label="${t('bank.openSettingsAria')}" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer; border-top: 1px solid var(--border-color); padding-top: var(--space-4); margin-top: var(--space-4); width: 100%; ${available ? '' : 'opacity: 0.5;'}">
            <div style="display: flex; align-items: center; gap: var(--space-3);">
              <div class="list-item-icon" style="margin: 0;" aria-hidden="true"><i data-lucide="settings"></i></div>
              <div class="list-item-title">${t('bank.settings')}</div>
            </div>
            <i data-lucide="chevron-right" style="color: var(--text-tertiary); width: 20px; height: 20px;"></i>
          </div>
        </div>`;

      let body;
      if (!available) {
        body = `<div class="card" id="bank-mobile-only" style="text-align: center; padding: var(--space-6) var(--space-4); color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6;">${t('bank.mobileOnly')}</div>`;
      } else if (!enabled && !conns.length) {
        body = `
          <div class="card" id="bank-explainer" style="padding: var(--space-5);">
            <div style="font-weight: 700; margin-bottom: var(--space-2);">${t('bank.explainerTitle')}</div>
            <div style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6;">${t('bank.explainerBody')}</div>
          </div>`;
      } else if (unpaired && !BC.webSessionKnown()) {
        body = `<div class="card" id="bank-pair-checking" style="text-align: center; padding: var(--space-6) var(--space-4); color: var(--text-secondary); font-size: var(--text-sm);">${t('bank.pairChecking')}</div>`;
      } else if (unpaired) {
        body = `
          <div class="card" id="bank-pair" style="padding: var(--space-5);">
            <div style="font-weight: 700; margin-bottom: var(--space-2);">${t('bank.pairTitle')}</div>
            <div style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6; margin-bottom: var(--space-4);">${t('bank.pairIntro')}</div>
            <div class="form-group">
              <label class="form-label" for="bank-pair-code">${t('bank.pairCode')}</label>
              <input id="bank-pair-code" class="form-control" type="text" inputmode="text" autocomplete="one-time-code" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="9" placeholder="ABCD EFGH" style="font-family: monospace; font-size: var(--text-lg); letter-spacing: 0.18em; text-transform: uppercase; text-align: center;">
            </div>
            <div id="bank-pair-error" role="alert" style="color: var(--color-expense); font-size: var(--text-sm); line-height: 1.4; min-height: 1.4em; margin-bottom: var(--space-3);"></div>
            <button type="button" class="btn btn-primary" id="bank-pair-submit" style="width: 100%;">${t('bank.pairButton')}</button>
            <div style="color: var(--text-tertiary); font-size: var(--text-xs); line-height: 1.5; margin-top: var(--space-3);">${t('bank.pairHint')}</div>
          </div>`;
      } else if (!conns.length) {
        body = `
          <div class="card" id="bank-empty" style="text-align: center; padding: var(--space-6) var(--space-4);">
            <div style="font-weight: 600; margin-bottom: var(--space-1);">${t('bank.emptyTitle')}</div>
            <div style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6;">${t('bank.emptyBody')}</div>
          </div>`;
      } else {
        body = `<div id="bank-conn-list">${conns.map(c => S.connectionCard(state, c)).join('')}</div>`;
      }

      const footer = available
        ? `<p id="bank-powered-by" style="text-align: center; color: var(--text-tertiary); font-size: var(--text-xs); margin: var(--space-5) 0;">${t('bank.poweredBy')}</p>`
        : '';
      const cta = available
        ? `<button type="button" class="btn btn-primary" id="bank-add" style="width: 100%;" ${enabled ? '' : 'disabled'} ${atCap || unpaired ? 'hidden' : ''}>${conns.length ? t('bank.addAnother') : t('bank.addBank')}</button>`
        : '';

      return `
        <div id="bank-connect" class="container" style="padding-bottom: 100px;">
          <a href="#settings" class="touch-target" style="display: inline-flex; align-items: center; gap: 4px; color: var(--text-secondary); text-decoration: none; font-size: var(--text-sm); margin-bottom: var(--space-2); margin-top: var(--space-2);" aria-label="${t('bank.backAria')}"><i data-lucide="chevron-left" style="width: 16px; height: 16px;"></i> ${t('others.title')}</a>
          <h1 class="page-header-title" style="margin-bottom: var(--space-4);">${t('bank.title')}</h1>
          ${topCard}
          ${body}
          ${footer}
          ${cta}
        </div>`;
    },

    attachEvents(container, state) {
      const BC = window.BankConnect;
      const t = (k, p) => window.I18n.t(k, p);
      const toggle = container.querySelector('#bank-toggle');
      if (toggle && BC) {
        toggle.addEventListener('change', () => {
          if (toggle.checked) {
            if (BC.needsDisclosure(state)) {
              window.Components.BankDisclosureModal.show({
                onAccept: () => window.Store.dispatch('SET_BANK_CONNECT_PREFS', {
                  enabled: true,
                  consentAt: new Date().toISOString(),
                  consentVersion: BC.termsVersion()
                }),
                onDecline: () => { toggle.checked = false; }
              });
            } else {
              window.Store.dispatch('SET_BANK_CONNECT_PREFS', { enabled: true });
            }
            return;
          }
          // Off: pausing never revokes (D-C10). With live connections, confirm.
          if (BC.connections(state).length) {
            toggle.checked = true; // the dispatch re-renders unchecked on confirm
            window.Components.Modal.show({
              title: t('bank.pauseTitle'),
              content: `<p style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6;">${t('bank.pauseBody')}</p>`,
              saveText: t('bank.pause'),
              onSave: (closeModal) => {
                BC.clearPending(); // v1.08 B4: paused = nothing waits for review either
                window.Store.dispatch('SET_BANK_CONNECT_PREFS', { enabled: false });
                closeModal();
              }
            });
          } else {
            BC.clearPending();
            window.Store.dispatch('SET_BANK_CONNECT_PREFS', { enabled: false });
          }
        });
      }

      const settingsRow = container.querySelector('#bank-open-settings');
      if (settingsRow && BC && BC.isAvailable()) {
        const open = () => window.Components.BankSettingsModal.show();
        settingsRow.addEventListener('click', open);
        settingsRow.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      }

      const add = container.querySelector('#bank-add');
      if (add) {
        add.addEventListener('click', () => {
          window.Views._BankShared.resetPicker();
          window.Router.navigate('#bank-connect-add');
        });
      }

      // v1.07 B3: per-account Import / Link actions on the connection cards.
      container.querySelectorAll('.bank-acc-import').forEach(btn => {
        btn.addEventListener('click', async () => {
          const conn = BC.findConnection(window.Store.getState(), btn.dataset.ref);
          if (!conn) return;
          btn.disabled = true;
          btn.textContent = t('bank.fetching');
          try {
            await BC.startImport(conn, btn.dataset.acc, window.Store.getState());
          } catch (e) {
            const key = BC.fetchErrorKey(e);
            if (key === 'bank.consentExpiredMsg') window.Store.dispatch('UPDATE_BANK_CONNECTION', { ref: conn.ref, status: 'EX' });
            alert(t(key, { bank: conn.institutionName }));
            btn.disabled = false;
            btn.textContent = t('bank.importAction');
          }
        });
      });
      container.querySelectorAll('.bank-acc-link').forEach(btn => {
        btn.addEventListener('click', () => window.Router.navigate('#bank-connect-map?ref=' + encodeURIComponent(btn.dataset.ref)));
      });

      // v1.08 B4: Review (cached statement), Refresh now, Reconnect, Manage.
      container.querySelectorAll('.bank-acc-review').forEach(btn => {
        btn.addEventListener('click', async () => {
          const conn = BC.findConnection(window.Store.getState(), btn.dataset.ref);
          if (!conn) return;
          btn.disabled = true;
          try {
            await BC.startImportFromPending(conn, btn.dataset.acc, window.Store.getState());
          } catch (e) {
            alert(t(BC.fetchErrorKey(e), { bank: conn.institutionName }));
            btn.disabled = false;
          }
        });
      });
      container.querySelectorAll('.bank-conn-refresh').forEach(btn => {
        btn.addEventListener('click', async () => {
          const conn = BC.findConnection(window.Store.getState(), btn.dataset.ref);
          if (!conn) return;
          btn.disabled = true;
          btn.textContent = t('bank.fetching');
          const res = await BC.refreshNow(conn, window.Store.getState());
          // The fetch stamps lastFetchAt → the card has been re-rendered by
          // now, so feedback goes to the NEW button; a subscription lapse
          // gets the paywall.
          const fresh = BC.findConnection(window.Store.getState(), conn.ref);
          if (fresh && fresh.lastError === 'subscription_required' && window.Components.PaywallModal) {
            window.Components.PaywallModal.show({ reason: t('bank.subscriptionEnded', { date: BC.formatDate(BC.entitlement(window.Store.getState()).expiresAt || new Date().toISOString()) }) });
          }
          const live = container.querySelector(`.bank-conn-refresh[data-ref="${conn.ref}"]`) || btn;
          live.disabled = false;
          if (res && !res.failed && res.newTotal === 0) {
            live.textContent = t('bank.upToDate');
            setTimeout(() => { if (live.isConnected) live.textContent = t('bank.refreshNow'); }, 2000);
          } else {
            live.textContent = t('bank.refreshNow');
          }
        });
      });
      container.querySelectorAll('.bank-conn-reconnect').forEach(btn => {
        btn.addEventListener('click', async () => {
          const conn = BC.findConnection(window.Store.getState(), btn.dataset.ref);
          if (!conn) return;
          btn.disabled = true;
          try {
            await BC.reconnect(conn, window.Store.getState());
          } catch (e) {
            alert(t('bank.connectError'));
            btn.disabled = false;
          }
        });
      });
      container.querySelectorAll('.bank-conn-manage').forEach(btn => {
        btn.addEventListener('click', () => window.Components.BankManageModal.show({ ref: btn.dataset.ref }));
      });

      // v1.11 B7: the pairing screen (web build without a session).
      const pairBtn = container.querySelector('#bank-pair-submit');
      if (pairBtn && BC) {
        const input = container.querySelector('#bank-pair-code');
        const errEl = container.querySelector('#bank-pair-error');
        const submit = async () => {
          const code = String(input.value || '').toUpperCase().replace(/[\s-]/g, '');
          errEl.textContent = '';
          if (code.length !== 8) { errEl.textContent = t('bank.pairInvalid'); input.focus(); return; }
          pairBtn.disabled = true;
          pairBtn.textContent = t('bank.pairing');
          try {
            await BC.pairClaim(code); // the dispatches re-render the hub with the list
          } catch (e) {
            const c = (e && (e.code || e.message)) || '';
            errEl.textContent = c === 'code_expired' ? t('bank.pairExpired') : (c === 'invalid_code' || (e && e.status === 400) ? t('bank.pairInvalid') : t('bank.pairFailed'));
            pairBtn.disabled = false;
            pairBtn.textContent = t('bank.pairButton');
            input.focus();
          }
        };
        pairBtn.addEventListener('click', submit);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
        input.addEventListener('input', () => { errEl.textContent = ''; });
      }

      // v1.07 B3: a connection the bank confirmed while we were away (web
      // return, cold start without the App Link) resumes from pendingRef;
      // a reinstalled device rebuilds its list from the broker once.
      // v1.11 B7: on web the session check comes first — its answer decides
      // between the pairing screen and the list (one re-render).
      if (BC && BC.isEnabled(state)) {
        if (BC.isWebSession() && !BC.webSessionKnown()) {
          BC.checkSession().catch(() => null).then(() => window.Store.emit());
        } else if (!BC.isWebSession() || BC.hasWebSession()) {
          const pending = BC.prefs(state).pendingRef;
          if (pending) BC.resumeConnection(pending).catch(() => {});
          else BC.syncConnections(state).catch(() => {});
        }
      }

      if (BC) BC.attachLogoFallbacks(container);
      if (window.StackdHydrateIcons) window.StackdHydrateIcons();
    }
  },

  // ── Bank picker (#bank-connect-add) ───────────────────────────────────────
  BankPickerView: {
    render(state) {
      const BC = window.BankConnect;
      const S = window.Views._BankShared;
      const t = (k, p) => window.I18n.t(k, p);
      const P = S.getPicker();
      const back = `<a href="#bank-connect" class="touch-target" style="display: inline-flex; align-items: center; gap: 4px; color: var(--text-secondary); text-decoration: none; font-size: var(--text-sm); margin-bottom: var(--space-2); margin-top: var(--space-2);" aria-label="${t('bank.backToHubAria')}"><i data-lucide="chevron-left" style="width: 16px; height: 16px;"></i> ${t('bank.title')}</a>`;

      if (!BC || !BC.isAvailable() || !BC.isEnabled(state)) {
        return `
          <div id="bank-picker" class="container" style="padding-bottom: 100px;">
            ${back}
            <h1 class="page-header-title" style="margin-bottom: var(--space-4);">${t('bank.pickerTitle')}</h1>
            <div class="card" id="bank-picker-disabled" style="text-align: center; padding: var(--space-6) var(--space-4); color: var(--text-secondary); font-size: var(--text-sm);">${BC && BC.isAvailable() ? t('bank.enableFirst') : t('bank.mobileOnly')}</div>
          </div>`;
      }

      if (!P.country) P.country = BC.countryFromLocale();
      const countries = BC.COUNTRIES
        .map(code => ({ code, label: BC.countryLabel(code) }))
        .sort((a, b) => a.label.localeCompare(b.label, window.Store.getLocale()));
      const options = countries.map(c => `<option value="${c.code}" ${c.code === P.country ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
      const selected = (P.institutions || []).find(i => i.id === P.selectedId) || null;

      return `
        <div id="bank-picker" class="container" style="padding-bottom: 100px;">
          ${back}
          <h1 class="page-header-title" style="margin-bottom: var(--space-4);">${t('bank.pickerTitle')}</h1>
          <div class="card" style="margin-bottom: var(--space-4);">
            <div class="form-group">
              <label class="form-label" for="bank-country">${t('bank.country')}</label>
              <select id="bank-country" class="form-control" style="appearance: none;">${options}</select>
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label" for="bank-search">${t('bank.searchLabel')}</label>
              <input id="bank-search" class="form-control" type="search" placeholder="${t('bank.searchPlaceholder')}" value="${escapeAttr(P.query)}" autocomplete="off" autocapitalize="off" spellcheck="false">
            </div>
          </div>
          <div id="bank-inst-list">${S.renderInstList()}</div>
          <div style="position: sticky; bottom: var(--space-3); padding-top: var(--space-3); background: linear-gradient(to top, var(--bg-app, transparent) 60%, transparent);">
            <button type="button" class="btn btn-primary" id="bank-connect-cta" style="width: 100%;" ${selected ? '' : 'disabled'}>${selected ? t('bank.connectTo', { bank: esc(selected.name) }) : t('bank.selectBank')}</button>
          </div>
        </div>`;
    },

    attachEvents(container, state) {
      const BC = window.BankConnect;
      const S = window.Views._BankShared;
      const t = (k, p) => window.I18n.t(k, p);
      if (!BC || !BC.isAvailable() || !BC.isEnabled(state)) {
        if (window.StackdHydrateIcons) window.StackdHydrateIcons();
        return;
      }
      const P = S.getPicker();
      const listEl = container.querySelector('#bank-inst-list');
      const cta = container.querySelector('#bank-connect-cta');
      const selectedInst = () => (P.institutions || []).find(i => i.id === P.selectedId) || null;

      const updateCta = () => {
        const sel = selectedInst();
        cta.disabled = !sel;
        cta.textContent = sel ? t('bank.connectTo', { bank: sel.name }) : t('bank.selectBank');
      };

      const bindRows = () => {
        listEl.querySelectorAll('.bank-inst-row').forEach(row => {
          const pick = () => { P.selectedId = row.dataset.id; refresh(); };
          row.addEventListener('click', pick);
          row.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
        });
        const retry = listEl.querySelector('#bank-inst-retry');
        if (retry) retry.addEventListener('click', () => { P.institutions = null; load(); });
      };

      const refresh = () => {
        listEl.innerHTML = S.renderInstList();
        bindRows();
        BC.attachLogoFallbacks(listEl);
        if (window.StackdHydrateIcons) window.StackdHydrateIcons(listEl);
        updateCta();
      };

      const load = async () => {
        const seq = ++P.seq;
        P.loading = true;
        P.error = null;
        refresh();
        try {
          const list = await BC.listInstitutions(P.country);
          if (seq !== P.seq) return; // superseded by a newer load or a view exit
          P.institutions = list;
          P.loading = false;
        } catch (e) {
          if (seq !== P.seq) return;
          P.loading = false;
          P.error = 'load';
        }
        refresh();
      };

      const country = container.querySelector('#bank-country');
      if (country) {
        country.addEventListener('change', () => {
          P.country = country.value;
          P.selectedId = null;
          P.institutions = null;
          load();
        });
      }
      const search = container.querySelector('#bank-search');
      if (search) {
        search.addEventListener('input', () => { P.query = search.value; refresh(); });
      }

      const connect = async (inst) => {
        cta.disabled = true;
        cta.textContent = t('bank.opening');
        try {
          await BC.startConnect(window.Store.getState(), inst, P.country);
        } catch (e) {
          alert(t('bank.connectError'));
        } finally {
          updateCta();
        }
      };

      cta.addEventListener('click', () => {
        const inst = selectedInst();
        if (!inst) return;
        if (!BC.entitlement(window.Store.getState()).active) {
          window.Components.PaywallModal.show({ bankName: inst.name, onEntitled: () => connect(inst) });
          return;
        }
        connect(inst);
      });

      bindRows();
      BC.attachLogoFallbacks(listEl);
      if (window.StackdHydrateIcons) window.StackdHydrateIcons();
      if (!P.institutions && !P.loading) load();
    },

    destroy() {
      const S = window.Views._BankShared;
      if (S.picker) S.picker.seq++; // drop any in-flight load
      S.resetPicker();
    }
  },

  // ── Account mapping (#bank-connect-map?ref=) — v1.07 B3, UX plan §3.7 ────
  // One row per bank account: an existing Stack'd account (same currency),
  // "Create …" (type Account, currency from the bank — the v1.02 slot), or
  // Skip. Import starts for the first mapped account right away; the rest
  // import from the hub card.
  BankMapView: {
    _selection: null, // {ref, choices: {bankAccountId: 'skip'|'new'|<stackdAccountId>}} — survives re-renders

    // 1.0.2 (BUG-30): account names are unique (trimmed, case-insensitive, as
    // Store.findAccountByName). The name each bank account would be created
    // under, in row order, each row reserving its own — so the "Create “…”"
    // option shows exactly the name the import creates.
    _newAccountNames(conn) {
      const BC = window.BankConnect;
      const key = (s) => String(s).trim().toLowerCase();
      const reserved = new Set();
      const out = {};
      (conn.accounts || []).forEach(a => {
        const base = BC.accountLabel(conn, a);
        let name = base;
        for (let n = 2; window.Store.findAccountByName(name) || reserved.has(key(name)); n++) name = `${base} (${n})`;
        reserved.add(key(name));
        out[a.bankAccountId] = name;
      });
      return out;
    },

    render(state) {
      const BC = window.BankConnect;
      const t = (k, p) => window.I18n.t(k, p);
      const ref = (window.Router.getParams && window.Router.getParams().ref) || '';
      const conn = BC ? BC.findConnection(state, ref) : null;
      const back = `<a href="#bank-connect" class="touch-target" style="display: inline-flex; align-items: center; gap: 4px; color: var(--text-secondary); text-decoration: none; font-size: var(--text-sm); margin-bottom: var(--space-2); margin-top: var(--space-2);" aria-label="${t('bank.backToHubAria')}"><i data-lucide="chevron-left" style="width: 16px; height: 16px;"></i> ${t('bank.title')}</a>`;
      if (!conn) {
        return `
          <div id="bank-map" class="container" style="padding-bottom: 100px;">
            ${back}
            <h1 class="page-header-title" style="margin-bottom: var(--space-4);">${t('bank.mapTitle')}</h1>
            <div class="card" id="bank-map-none" style="text-align: center; padding: var(--space-6) var(--space-4); color: var(--text-secondary); font-size: var(--text-sm);">${t('bank.mapNone')}</div>
          </div>`;
      }
      if (!this._selection || this._selection.ref !== ref) this._selection = { ref, choices: {} };
      const choices = this._selection.choices;
      const accounts = state.accounts || [];
      const used = new Set(BC.connections(state).flatMap(c => (c.accounts || []).map(a => a.stackdAccountId)).filter(Boolean));
      const newNames = this._newAccountNames(conn); // 1.0.2 (BUG-30)

      const rows = (conn.accounts || []).map((a, i) => {
        const ccy = a.currency || state.currency;
        const candidates = accounts.filter(x => (window.Store.getAccountCurrency(x.id) === ccy));
        if (!(a.bankAccountId in choices)) {
          const existing = a.stackdAccountId || (candidates.find(x => !used.has(x.id)) || {}).id;
          choices[a.bankAccountId] = existing || 'new';
        }
        const sel = choices[a.bankAccountId];
        const label = a.ibanTail ? `•••• ${esc(a.ibanTail)}` : esc(a.name || t('bank.accountUnnamed'));
        const options = [
          ...candidates.map(x => `<option value="${escapeAttr(x.id)}" ${sel === x.id ? 'selected' : ''}>${esc(x.name)}</option>`),
          `<option value="new" ${sel === 'new' ? 'selected' : ''}>${esc(t('bank.mapCreate', { name: newNames[a.bankAccountId] }))}</option>`,
          `<option value="skip" ${sel === 'skip' ? 'selected' : ''}>${esc(t('bank.mapSkip'))}</option>`
        ].join('');
        return `
          <div class="card bank-map-row" data-acc="${escapeAttr(a.bankAccountId)}" style="margin-bottom: var(--space-3);">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-3);">
              <div style="font-weight: 600;">${label}${a.name && a.ibanTail ? ` <span style="color: var(--text-tertiary); font-weight: 400;">· ${esc(a.name)}</span>` : ''}</div>
              <div style="color: var(--text-tertiary); font-size: var(--text-xs);">${esc(ccy)}</div>
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label" for="bank-map-sel-${i}">${t('bank.mapTarget')}</label>
              <select id="bank-map-sel-${i}" class="form-control bank-map-select" data-acc="${escapeAttr(a.bankAccountId)}" style="appearance: none;">${options}</select>
            </div>
          </div>`;
      }).join('');

      return `
        <div id="bank-map" class="container" style="padding-bottom: 100px;">
          ${back}
          <h1 class="page-header-title" style="margin-bottom: var(--space-1);">${t('bank.mapTitle')}</h1>
          <div style="display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4);">
            ${BC.logoHtml({ name: conn.institutionName, logo: conn.logo }, 32)}
            <div style="color: var(--text-secondary); font-size: var(--text-sm);">${t('bank.mapIntro', { bank: esc(conn.institutionName) })}</div>
          </div>
          ${rows}
          <div id="bank-map-error" role="alert" style="color: var(--color-expense); font-size: var(--text-sm); text-align: center; margin-bottom: var(--space-3);" hidden></div>
          <button type="button" class="btn btn-primary" id="bank-map-import" style="width: 100%;">${t('bank.mapImport')}</button>
        </div>`;
    },

    attachEvents(container, state) {
      const BC = window.BankConnect;
      const t = (k, p) => window.I18n.t(k, p);
      const sel = this._selection;
      container.querySelectorAll('.bank-map-select').forEach(el => {
        el.addEventListener('change', () => { if (sel) sel.choices[el.dataset.acc] = el.value; });
      });
      // 1.0.2 (R-bank): the busy flag and the error live on _selection, not on
      // DOM nodes. The emit after ADD_ACCOUNT / UPDATE_BANK_CONNECTION
      // re-renders this view while startImport is in flight, so nodes captured
      // at click time are detached when it settles: the error went to a node
      // nobody saw and the live button was enabled again. paint() re-reads the
      // live nodes, and every attachEvents pass repaints the saved state.
      const paint = () => {
        if (!sel || this._selection !== sel) return; // navigated away, or a newer visit
        const b = container.querySelector('#bank-map-import');
        const e = container.querySelector('#bank-map-error');
        if (b) { b.disabled = !!sel.busy; b.textContent = t(sel.busy ? 'bank.fetching' : 'bank.mapImport'); }
        if (e) { e.textContent = sel.error ? t(sel.error.key, sel.error.params) : ''; e.hidden = !sel.error; }
      };
      paint();
      const btn = container.querySelector('#bank-map-import');
      if (btn && BC && sel) {
        btn.addEventListener('click', async () => {
          if (sel.busy) return; // 1.0.2 (R-bank): a second tap while the fetch runs
          const conn = BC.findConnection(window.Store.getState(), sel.ref);
          if (!conn) return;
          const fail = (key, params) => { sel.error = { key, params }; paint(); };
          const baseCcy = window.Store.getState().currency;
          // 1.0.2 (BUG-30): validate every row BEFORE creating anything. A
          // currency mismatch used to throw (unhandled, outside the try below)
          // after earlier 'new' rows had created their accounts, and every
          // retry created another one.
          const rows = (conn.accounts || []).map(a => ({ a, choice: sel.choices[a.bankAccountId] || 'skip', ccy: a.currency || baseCcy }));
          // v1.02 guard: an existing target must be in the bank account's currency
          const bad = rows.find(r => r.choice !== 'skip' && r.choice !== 'new' && window.Store.getAccountCurrency(r.choice) !== r.ccy);
          if (bad) { fail('bank.mapCurrencyMismatch', { currency: bad.ccy }); return; }
          if (!rows.some(r => r.choice !== 'skip')) { fail('bank.mapNothing'); return; }
          const names = this._newAccountNames(conn);
          const created = [];
          let mapped = [];
          // 1.0.2 (BUG-34): the new accounts and the mapping land together or
          // not at all. A rolled-back ADD_ACCOUNT used to leave the row (and
          // the saved connection) mapped to an id that names no account, and a
          // retry passed the currency guard with it (unknown id = base currency).
          const landed = window.Store.batch(() => {
            mapped = rows.map(({ a, choice, ccy }) => {
              if (choice === 'skip') return { ...a, stackdAccountId: null };
              if (choice !== 'new') return { ...a, stackdAccountId: choice };
              // 1.0.2 (BUG-30 rider): explicit id — ADD_ACCOUNT re-sorts by name, so slice(-1)
              // was whichever account sorts last, not the one just created.
              const newId = window.StackdDB.generateId();
              window.Store.dispatch('ADD_ACCOUNT', { id: newId, name: names[a.bankAccountId], openingBalance: 0, currency: ccy });
              created.push([a.bankAccountId, newId]);
              return { ...a, stackdAccountId: newId };
            });
            window.Store.dispatch('UPDATE_BANK_CONNECTION', { ref: conn.ref, accounts: mapped });
          });
          const accs = window.Store.getState().accounts;
          if (!landed || !created.every(([, id]) => accs.some(x => x.id === id))) return; // the storage sheet explains
          // 1.0.2 (R-bank): the row now selects the account just created, so
          // a retry after a failed fetch maps to it instead of creating another.
          created.forEach(([bankId, id]) => { sel.choices[bankId] = id; });
          sel.busy = true;
          sel.error = null;
          paint();
          const first = mapped.find(a => a.stackdAccountId);
          try {
            await BC.startImport(BC.findConnection(window.Store.getState(), conn.ref), first.bankAccountId, window.Store.getState());
          } catch (e) {
            sel.busy = false;
            if (!(e && e.message === 'currency_mismatch')) sel.error = { key: BC.fetchErrorKey(e), params: { bank: conn.institutionName } };
            paint();
          }
        });
      }
      if (BC) BC.attachLogoFallbacks(container);
      if (window.StackdHydrateIcons) window.StackdHydrateIcons();
    },

    destroy() {
      this._selection = null;
    }
  }
});

// ── Stack'd Pro (v1.13, docs/pro-unlock.md) ──────────────────────────────────
// The in-app purchases screen (Settings → In-app purchases) plus the in-page
// lock card that the gated "new account" / "new category" screens render on
// the free plan. Two tabs: "One-time purchase" (Stack'd Pro, a non-consumable
// — bought here) and "Subscriptions" (Bank Connect, monthly/yearly — the
// storefront + status; the purchase itself stays in Components.PaywallModal
// so there is exactly one subscription flow).
Object.assign(window.Views, {

  // The locked replacement for a gated "new" screen. `feature` is
  // 'accounts' | 'categories'; `backHref` is where the X / Go back lead.
  // ── Store links (v1.14) ───────────────────────────────────────────────────
  // The Apple id only exists once the App Store Connect record is created.
  // Until the owner fills APPLE_APP_ID in, anything that would open a dead
  // apps.apple.com link is hidden rather than shown broken.
  // v1.19 (A-07): the record exists — App Store Connect app "Stack'd
  // Finance", bundle com.stackd.finance. This is the numeric Apple ID from
  // App Information → General, NOT the bundle id and NOT the Team ID. Kept
  // as a string: it is an opaque identifier and nothing does arithmetic on
  // it, so its leading digits must never be normalised away.
  APPLE_APP_ID: '6816636640',
  ANDROID_PACKAGE: 'com.stackd.finance',

  _platform() {
    return window.BankConnect ? window.BankConnect.platform() : 'web';
  },

  // Where "Rate the App" goes, or null when there is no store for this build.
  _storeUrl() {
    const p = this._platform();
    if (p === 'play') return 'https://play.google.com/store/apps/details?id=' + this.ANDROID_PACKAGE;
    if (p === 'appstore') return this.APPLE_APP_ID ? 'https://apps.apple.com/app/id' + this.APPLE_APP_ID + '?action=write-review' : null;
    return null;
  },

  // The store's own subscription centre — both stores require an easy path to
  // cancel, and neither lets the app do it.
  _subscriptionsUrl() {
    const p = this._platform();
    if (p === 'play') return 'https://play.google.com/store/account/subscriptions';
    if (p === 'appstore') return 'https://apps.apple.com/account/subscriptions';
    return null;
  },

  _openExternal(url) {
    const cap = window.Capacitor;
    const Browser = cap && cap.Plugins && cap.Plugins.Browser;
    const native = window.BankConnect ? window.BankConnect.isNative() : false;
    if (native && Browser && typeof Browser.open === 'function') {
      Browser.open({ url }).catch(() => { window.open(url, '_blank'); });
      return;
    }
    window.open(url, '_blank');
  },

  // A prefilled support mail: the details support.html asks people to send,
  // filled in for them. Counts only — never a transaction, name or amount.
  _openFeedbackMail(state) {
    const t = (k) => window.I18n.t(k);
    const s = state || {};
    const body = [
      '', '',
      '-----',
      t('others.feedbackIntro'),
      'App: ' + document.title,
      'Platform: ' + this._platform(),
      'Language: ' + (s.language || 'en'),
      'Currency: ' + (s.currency || ''),
      'Accounts: ' + ((s.accounts || []).length),
      'Transactions: ' + ((s.transactions || []).length)
    ].join('\n');
    const url = 'mailto:hi@stackdplatform.com?subject=' + encodeURIComponent(t('others.feedbackSubject')) +
      '&body=' + encodeURIComponent(body);
    try {
      window.location.href = url; // Capacitor hands mailto: to the OS mail app
    } catch (e) {
      alert(t('others.feedbackNoMail'));
    }
  },

  _proLockedPage(feature, backHref) {
    const t = (k, p) => window.I18n.t(k, p);
    const Pro = window.Pro;
    // 1.5.0 (GL-5c): goals join accounts and categories
    const K = {
      accounts: ['account.newTitle', 'pro.lockedAccountsTitle', 'pro.lockedAccountsBody'],
      categories: ['form.newCategory', 'pro.lockedCategoriesTitle', 'pro.lockedCategoriesBody'],
      goals: ['goals.new', 'pro.lockedGoalsTitle', 'pro.lockedGoalsBody']
    }[feature] || ['form.newCategory', 'pro.lockedCategoriesTitle', 'pro.lockedCategoriesBody'];
    return `
      <div class="container" style="padding-bottom: 100px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
          <h1 class="header-title" style="margin: 0;">${t(K[0])}</h1>
          <a href="${backHref}" data-router-leave aria-label="${t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
        </div>
        <div class="card card-elevated" id="pro-locked" data-feature="${feature}" style="padding: var(--space-6) var(--space-5); text-align: center;">
          <div class="list-item-icon" style="margin: 0 auto var(--space-4); width: 56px; height: 56px;" aria-hidden="true"><i data-lucide="lock" style="width: 26px; height: 26px;"></i></div>
          <h2 class="header-title" style="margin: 0 0 var(--space-2); font-size: var(--text-xl);">${t(K[1])}</h2>
          <p style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6; margin: 0 0 var(--space-5);">${t(K[2], { count: Pro.FREE_ACCOUNT_LIMIT })}</p>
          <div style="display: flex; flex-direction: column; gap: var(--space-3);">
            <button type="button" class="btn btn-primary" id="pro-locked-cta">${t('pro.seePro')}</button>
            <button type="button" class="btn btn-secondary" id="pro-locked-back">${t('common.goBack')}</button>
          </div>
        </div>
      </div>`;
  },

  // Binds the lock card when it is what render() produced. Returns true so
  // the caller skips its normal (now element-less) wiring.
  _attachProLocked(container, backHref) {
    const card = container.querySelector('#pro-locked');
    if (!card) return false;
    const cta = container.querySelector('#pro-locked-cta');
    const back = container.querySelector('#pro-locked-back');
    if (cta) cta.addEventListener('click', () => {
      window.Views.PurchasesView._backHref = window.location.hash || null; // 1.5.0 (BUG-155): ✕ comes back here
      window.Router.navigate('#purchases');
    });
    if (back) back.addEventListener('click', () => leaveTo(backHref)); // 1.0.2 (BUG-87): Back never reopens the lock card
    if (window.StackdHydrateIcons) window.StackdHydrateIcons();
    return true;
  },

  PurchasesView: {
    _tab: 'once', // survives re-renders (a purchase re-renders the view)
    _backHref: null, // 1.5.0 (BUG-155): the screen a Pro lock was opened from

    render(state) {
      const t = (k, p) => window.I18n.t(k, p);
      const Pro = window.Pro;
      const BC = window.BankConnect;
      const esc = (s) => BC ? BC.esc(s) : String(s == null ? '' : s);
      const params = window.Router ? window.Router.getParams() : {};
      if (params.tab === 'subscriptions' || params.tab === 'once') this._tab = params.tab;
      // v1.15 (A-04): with Bank Connect not shipped there is one product, so
      // the tab bar goes and the subscriptions tab is unreachable — including
      // via ?tab=subscriptions, which a stale deep link could still carry.
      const bankShipped = !!(BC && BC.featureEnabled());
      if (!bankShipped) this._tab = 'once';
      const tab = this._tab;
      const active = Pro.isActive(state);
      const price = Pro.price();
      const storeReachable = Pro.storeAvailable();
      const bankPrices = BC ? BC.prices() : null;
      const bankEnt = BC ? BC.entitlement(state) : { active: false, expiresAt: null };
      const bankStore = BC ? BC.storeAvailable() : false;

      const perk = (key, p) => `
        <div style="display: flex; align-items: flex-start; gap: var(--space-2); margin-bottom: var(--space-2); font-size: var(--text-sm); color: var(--text-secondary); line-height: 1.5;">
          <i data-lucide="check" style="width: 16px; height: 16px; color: var(--color-income); flex-shrink: 0; margin-top: 2px;"></i>
          <span>${t(key, p)}</span>
        </div>`;
      const chip = (text, on) => `<span style="margin-left: auto; flex-shrink: 0; font-size: var(--text-xs); font-weight: 700; padding: 4px 10px; border-radius: 999px; background: ${on ? 'var(--color-income)' : 'var(--bg-surface-sunken)'}; color: ${on ? 'white' : 'var(--text-secondary)'};">${esc(text)}</span>`;
      const segBtn = (id, key) => `
        <button type="button" class="btn purchases-tab" data-tab="${id}" role="tab" aria-selected="${tab === id ? 'true' : 'false'}"
          style="flex: 1; white-space: nowrap; padding: 8px 12px; font-size: var(--text-sm); min-height: 0; height: 36px; border-radius: 18px; ${tab === id ? 'background: var(--color-accent); color: var(--text-on-accent);' : 'background: transparent; color: var(--text-secondary);'}">${t(key)}</button>`;
      const note = (id, text) => `<p id="${id}" style="font-size: var(--text-sm); color: var(--text-secondary); margin: 0 0 var(--space-4); line-height: 1.5;">${text}</p>`;
      const small = (text) => `<p style="font-size: 0.68rem; color: var(--text-tertiary); text-align: center; line-height: 1.5; margin: var(--space-4) 0 0;">${text}</p>`;
      const stack = (inner) => `<div style="display: flex; flex-direction: column; gap: var(--space-3);">${inner}</div>`;
      const centered = (id, text) => `<p id="${id}" style="font-size: var(--text-sm); color: var(--text-secondary); margin: 0; line-height: 1.6; text-align: center;">${text}</p>`;

      // ── One-time: Stack'd Pro ──
      let proBody = '';
      if (!active) {
        if (!price && storeReachable) proBody += note('pro-price-note', t('bank.pricesLoading'));
        if (storeReachable) {
          proBody += stack(
            `<button type="button" class="btn btn-primary" id="pro-buy-btn" ${price ? '' : 'disabled'}>${price ? t('pro.buy', { price: esc(price) }) : t('pro.buyNoPrice')}</button>` +
            `<button type="button" class="btn btn-secondary" id="pro-restore-btn">${t('bank.restore')}</button>`
          );
        } else {
          proBody += centered('pro-web-note', t('bank.storeUnavailable'));
        }
        proBody += small(t('pro.storeNote'));
      }
      const onceHtml = `
        <div class="section-title">${t('pro.tabOnce')}</div>
        <div class="card card-elevated" id="pro-card" style="padding: var(--space-5); margin-bottom: var(--space-6);">
          <div style="display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-3);">
            <div class="list-item-icon" style="margin: 0; flex-shrink: 0;" aria-hidden="true"><i data-lucide="${active ? 'badge-check' : 'sparkles'}"></i></div>
            <h2 class="header-title" style="margin: 0; font-size: var(--text-xl);">${t('pro.name')}</h2>
            ${active ? chip(t('pro.enabled'), true) : ''}
          </div>
          <p style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6; margin: 0 0 var(--space-4);">${t('pro.desc')}</p>
          ${perk('pro.perkAccounts')}
          ${perk('pro.perkCategories')}
          ${perk('pro.perkOnce')}
          <p style="font-size: var(--text-xs); color: var(--text-tertiary); line-height: 1.5; margin: var(--space-3) 0 var(--space-4);">${t('pro.freeIncludes', { count: Pro.FREE_ACCOUNT_LIMIT })}</p>
          ${proBody}
          ${window.Components._legalLinks('pro-once')}
        </div>`;

      // ── Subscriptions: Bank Connect ──
      let bankBody = '';
      if (bankEnt.active) {
        bankBody += `<p style="font-size: var(--text-sm); color: var(--text-primary); font-weight: 600; margin: var(--space-3) 0 var(--space-4);">${t('bank.subActive', { date: BC.formatDate(bankEnt.expiresAt) })}</p>`;
        // v1.14: both stores require an easy route to cancel, and only the
        // store itself can do it — so the store's subscription centre gets its
        // own button next to the in-app hub link.
        bankBody += stack(
          (window.Views._subscriptionsUrl() ? `<button type="button" class="btn btn-secondary" id="bank-store-manage-btn">${t('bank.manageSubscription')}</button>` : '') +
          `<button type="button" class="btn btn-secondary" id="bank-manage-btn">${t('pro.manage')}</button>`
        );
      } else {
        const hasPrices = !!(bankPrices && (bankPrices.monthly.price || bankPrices.yearly.price));
        bankBody += '<div style="margin-top: var(--space-3);"></div>';
        if (hasPrices) bankBody += `<p id="bank-price-line" style="font-size: var(--text-sm); color: var(--text-primary); font-weight: 600; margin: 0 0 var(--space-4);">${t('pro.bankPrices', { monthly: esc(bankPrices.monthly.price || '—'), yearly: esc(bankPrices.yearly.price || '—') })}</p>`;
        else if (bankStore) bankBody += note('bank-price-line', t('bank.pricesLoading'));
        if (bankStore) {
          bankBody += stack(
            `<button type="button" class="btn btn-primary" id="bank-subscribe-btn">${t('bank.subscribe')}</button>` +
            `<button type="button" class="btn btn-secondary" id="bank-restore-btn">${t('bank.restore')}</button>`
          );
        } else {
          bankBody += centered('bank-web-note', BC && BC.isWebSession() ? t('bank.webPaywall') : t('bank.storeUnavailable'));
        }
      }
      const subsHtml = `
        <div class="section-title">${t('pro.tabSubscriptions')}</div>
        <p style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6; margin: 0 0 var(--space-4);">${t('pro.subsIntro')}</p>
        <div class="card card-elevated" id="bank-sub-card" style="padding: var(--space-5); margin-bottom: var(--space-6);">
          <div style="display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-3);">
            <div class="list-item-icon" style="margin: 0; flex-shrink: 0;" aria-hidden="true"><i data-lucide="landmark"></i></div>
            <h2 class="header-title" style="margin: 0; font-size: var(--text-xl);">${t('bank.paywallTitle')}</h2>
            ${chip(bankEnt.active ? t('pro.activeChip') : t('bank.subNone'), bankEnt.active)}
          </div>
          <p style="color: var(--text-secondary); font-size: var(--text-sm); line-height: 1.6; margin: 0 0 var(--space-4);">${t('pro.bankDesc')}</p>
          ${perk('bank.perkAuto')}
          ${perk('bank.perkBanks', { count: BC ? BC.MAX_CONNECTIONS : 3 })}
          ${perk('bank.perkReview')}
          ${bankBody}
          <p style="font-size: var(--text-xs); color: var(--text-secondary); text-align: center; margin: var(--space-4) 0 var(--space-2);">${t('bank.optionalNote')}</p>
          <p style="font-size: 0.68rem; color: var(--text-tertiary); text-align: center; line-height: 1.5; margin: 0 0 var(--space-2);">${t('bank.storeNote')}</p>
          ${window.Components._legalLinks('bank-subs')}
        </div>`;

      return `
        <div class="container" style="padding-bottom: 100px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: var(--space-4); margin-bottom: var(--space-6);">
            <h1 class="header-title" style="margin: 0;">${t('others.purchases')}</h1>
            <a href="${escapeAttr(this._backHref || '#settings')}" data-router-leave id="purchases-close" aria-label="${t('common.close')}" class="page-close"><i data-lucide="x" aria-hidden="true"></i></a>
          </div>
          ${bankShipped ? `
          <div id="purchases-tabs" role="tablist" style="display: flex; background: var(--bg-surface-sunken); border-radius: 22px; padding: 3px; margin-bottom: var(--space-6);">
            ${segBtn('once', 'pro.tabOnce')}
            ${segBtn('subscriptions', 'pro.tabSubscriptions')}
          </div>` : ''}
          <div id="purchases-panel" data-tab="${tab}">
            ${tab === 'once' ? onceHtml : subsHtml}
          </div>
          ${BC && BC.canRedeemCode() ? `
          <div id="redeem-card" style="margin-bottom: var(--space-6);">
            <button type="button" class="btn btn-secondary" id="redeem-code-btn" style="width: 100%;">${t('pro.redeem')}</button>
            <p style="font-size: var(--text-xs); color: var(--text-tertiary); text-align: center; line-height: 1.5; margin: var(--space-3) 0 0;">${t('pro.redeemHint')}</p>
          </div>` : ''}
        </div>`;
    },

    // v1.18: neither store tells us what a code unlocked, so after their
    // redemption UI we re-read ownership — once now (iOS: the sheet closed
    // over the app) and once when the app is next foregrounded (Android: the
    // user went out to the Play Store). Deliberately quiet: "nothing found"
    // is not an error here, the user may simply have cancelled.
    _afterRedeem(container, rerender) {
      const check = () => {
        if (!container.isConnected) return;
        const Pro = window.Pro;
        const BC = window.BankConnect;
        const state = window.Store.getState();
        const pending = [];
        if (Pro && !Pro.isActive(state)) pending.push(Pro.restore().catch(() => null));
        if (BC && BC.featureEnabled() && !BC.entitlement(state).active) pending.push(BC.restorePurchase().catch(() => null));
        Promise.all(pending).then(() => { if (container.isConnected) rerender(); });
      };
      check();
      const onBack = () => {
        if (document.visibilityState !== 'visible') return;
        stop();
        check();
      };
      const stop = () => {
        document.removeEventListener('visibilitychange', onBack);
        clearTimeout(timer);
      };
      const timer = setTimeout(stop, 5 * 60 * 1000); // the user never came back
      document.addEventListener('visibilitychange', onBack);
    },

    attachEvents(container, state) {
      const t = (k, p) => window.I18n.t(k, p);
      const Pro = window.Pro;
      const BC = window.BankConnect;
      const view = this;
      const rerender = () => {
        const s = window.Store.getState();
        container.innerHTML = view.render(s);
        view.attachEvents(container, s);
      };

      container.querySelectorAll('.purchases-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          if (btn.dataset.tab === view._tab) return;
          view._tab = btn.dataset.tab;
          rerender();
        });
      });

      // ── One-time: Stack'd Pro ──
      const buyBtn = container.querySelector('#pro-buy-btn');
      const restoreBtn = container.querySelector('#pro-restore-btn');
      const busy = (on) => {
        [buyBtn, restoreBtn].forEach(b => { if (b) b.disabled = on; });
        if (buyBtn) buyBtn.textContent = on ? t('bank.verifying') : (Pro.price() ? t('pro.buy', { price: Pro.price() }) : t('pro.buyNoPrice'));
      };
      if (buyBtn) {
        buyBtn.addEventListener('click', async () => {
          if (!Pro.storeAvailable()) { alert(t('bank.storeUnavailable')); return; }
          busy(true);
          try {
            const res = await Pro.purchase();
            if (!res) { busy(false); return; } // timed out / nothing approved: the store showed its own message
            if (!res.active) { busy(false); alert(t('bank.purchaseFailed')); return; }
            // SET_PRO re-renders the view in its "Unlocked" state.
          } catch (e) {
            busy(false);
            if (!(e && e.cancelled)) alert(t('bank.purchaseFailed'));
          }
        });
        // Late price from the native store (the stub is synchronous).
        if (!Pro.price() && Pro.storeAvailable() && !Pro.stub()) {
          Pro.loadPrice().then(p => {
            if (!container.isConnected) return;
            const b = container.querySelector('#pro-buy-btn');
            const priceNote = container.querySelector('#pro-price-note');
            if (!b) return;
            if (p) { b.disabled = false; b.textContent = t('pro.buy', { price: p }); if (priceNote) priceNote.remove(); }
            else if (priceNote) priceNote.textContent = t('bank.pricesUnavailable');
          }).catch(() => {});
        }
      }
      if (restoreBtn) {
        restoreBtn.addEventListener('click', async () => {
          if (!Pro.storeAvailable()) { alert(t('bank.storeUnavailable')); return; }
          busy(true);
          try {
            const res = await Pro.restore();
            if (!res || !res.active) { busy(false); alert(t('pro.restoreNone')); }
          } catch (e) {
            busy(false);
            alert(t('bank.purchaseFailed'));
          }
        });
      }

      // ── Subscriptions: Bank Connect ──
      const subBtn = container.querySelector('#bank-subscribe-btn');
      if (subBtn) subBtn.addEventListener('click', () => window.Components.PaywallModal.show({ onEntitled: rerender }));
      const bankRestore = container.querySelector('#bank-restore-btn');
      if (bankRestore) {
        bankRestore.addEventListener('click', async () => {
          if (!BC.storeAvailable()) { alert(t('bank.storeUnavailable')); return; }
          bankRestore.disabled = true;
          try {
            const ent = await BC.restorePurchase();
            bankRestore.disabled = false;
            if (!ent || !ent.active) { alert(t('bank.restoreNone')); return; }
            rerender();
          } catch (e) {
            bankRestore.disabled = false;
            // v1.16 A-03: an unreachable broker is not a declined purchase.
            alert(t(e && e.pending ? 'bank.purchasePending' : 'bank.purchaseFailed'));
          }
        });
      }
      const manage = container.querySelector('#bank-manage-btn');
      if (manage) manage.addEventListener('click', () => window.Router.navigate('#bank-connect'));
      const storeManage = container.querySelector('#bank-store-manage-btn');
      if (storeManage) {
        storeManage.addEventListener('click', () => {
          const url = window.Views._subscriptionsUrl();
          if (url) window.Views._openExternal(url);
        });
      }
      // v1.18: the store's own code redemption (Apple's sheet / the Play
      // redeem page). What it unlocks shows up as a normal transaction.
      const redeemBtn = container.querySelector('#redeem-code-btn');
      if (redeemBtn) {
        redeemBtn.addEventListener('click', async () => {
          redeemBtn.disabled = true;
          try {
            await BC.redeemCode();
          } catch (e) {
            redeemBtn.disabled = false;
            alert(t('pro.redeemFailed'));
            return;
          }
          redeemBtn.disabled = false;
          view._afterRedeem(container, rerender);
        });
      }

      // v1.14: Terms of Use + Privacy Policy by name on both tabs.
      window.Components._bindLegalLinks(container, view._tab === 'once' ? 'pro-once' : 'bank-subs');
      if (BC && view._tab === 'subscriptions' && !BC.prices() && BC.storeAvailable() && !BC.stub()) {
        BC.loadPrices().then(p => {
          if (!p || !container.isConnected || view._tab !== 'subscriptions') return;
          const line = container.querySelector('#bank-price-line');
          if (line) { line.textContent = t('pro.bankPrices', { monthly: p.monthly.price || '—', yearly: p.yearly.price || '—' }); line.style.color = 'var(--text-primary)'; line.style.fontWeight = '600'; }
        }).catch(() => {});
      }

      if (window.StackdHydrateIcons) window.StackdHydrateIcons();
    }
  }
});
