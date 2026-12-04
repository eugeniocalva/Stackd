// Add by voice — P0 speech test (docs/voice-assistant-prd.md §10).
// THROWAWAY: lives only on the voice/p0-speech-lab branch and is never merged.
// It measures what the phone's on-device recognizer WRITES for the phrase-list
// readings (docs/voice-assistant-corpus.md §15) — hearing only, no
// understanding, nothing saved to the ledger. Every node is built with
// textContent, so no stored or heard text ever reaches markup.
//
// Round 2 (D28/D29): a run = English variant × name hints on/off. Results are
// kept per run, so the rounds can be compared in one shared report.
window.VoiceLab = {
  RESULTS_KEY: 'stackd_voicelab_p0', // not stackd_v1_: outside the store and its mirror
  LANGS: [['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-IE', 'English (Ireland)']],
  // Names used by the phrase list (corpus §1): a real user has their own; here
  // they stand in for them so the 28 phrases get hints too.
  PHRASE_NAMES: ['Checking', 'Savings', 'Revolut', 'Cash', 'Wallet', 'Coffee', 'Groceries', 'Dining Out', 'Salary', 'Rent'],
  CUE_WORDS: ['tag'],

  PHRASES: [
    ['X1', 'Add 12.50 groceries to Revolut'],
    ['X2', 'Spent 40 on fuel yesterday from Checking'],
    ['X4', 'Paid 3.20 for coffee with cash'],
    ['X5', 'Add 12 for lunch, tag work'],
    ['X9', 'Bought groceries for 54.30 at Lidl with Revolut'],
    ['X23', 'Add 80 dinner with Anna, dining out, Revolut, tag ski'],
    ['X26', 'Add 12 for holidays to Revolut'],
    ['X29', 'Add 20 dollars coffee to Revolut'],
    ['I1', 'Add salary 2,400 to Checking on the 27th'],
    ['I2', 'Got 50 from mum into Cash'],
    ['I12', 'Add salary of two thousand four hundred to Checking'],
    ['S1', 'Add coffee 3 and lunch 12 to Revolut'],
    ['S8', 'Add 12 groceries and delete the last expense'],
    ['T1', 'Move 200 from Checking to Savings'],
    ['T6', 'Withdraw 60 cash from Checking'],
    ['C1', 'Add rent 900 every month from Checking'],
    ['C10', 'Transfer 100 to Savings every month from the 1st from Checking'],
    ['A1', 'Add account Savings Plus with 5,000'],
    ['A3', 'Add a cash account called Wallet in dollars'],
    ['D1', "Change yesterday's groceries to 45"],
    ['D2', 'Move the 40 fuel expense to Revolut'],
    ['L1', 'Delete the last expense'],
    ['L2', 'Delete the 12.50 groceries from Monday'],
    ['Q1', 'How much did I spend this month?'],
    ['Q5', 'How much was groceries last month?'],
    ['Q14', "What's my biggest category this month?"],
    ['Q20', "What's my balance?"],
    ['Q26', 'How much is left for groceries?']
  ],

  // ---- plugin -------------------------------------------------------------

  plugin() {
    const C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null;
    if (C.Plugins && C.Plugins.SpeechLab) return C.Plugins.SpeechLab;
    if (typeof C.registerPlugin === 'function') {
      this._registered = this._registered || C.registerPlugin('SpeechLab');
      return this._registered;
    }
    return null;
  },

  // ---- the user's own names (R11 test) --------------------------------------

  _state() {
    const S = window.Store;
    return S && S.getState ? S.getState() : null;
  },

  _tags(st) {
    const tags = new Set();
    Object.keys(st.tagLinks || {}).forEach(t => tags.add(t));
    (st.transactions || []).forEach(t => (t.tags || []).forEach(x => tags.add(x)));
    return Array.from(tags).filter(Boolean);
  },

  ownNames() {
    const st = this._state();
    if (!st) return [];
    const out = [];
    (st.accounts || []).forEach(a => { if (a && a.name) out.push({ kind: 'account', name: a.name, say: 'Add 10 to ' + a.name }); });
    (st.categories || []).filter(c => c && !c.isDefault && c.name)
      .forEach(c => out.push({ kind: 'category', name: c.name, say: 'Add 10 for ' + c.name }));
    this._tags(st).slice(0, 10)
      .forEach(t => out.push({ kind: 'tag', name: t, say: 'Add 10, tag ' + t }));
    return out;
  },

  // A name as a person says it: tag_names with underscores and & read as words.
  _spoken(name) {
    return String(name || '').replace(/_/g, ' ').replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();
  },

  // D28: what the real feature would hand the recognizer — every account,
  // category and tag name of the user — plus the phrase-list stand-ins and
  // the cue word "tag". Apple advises staying under 100 phrases.
  hints() {
    const st = this._state() || {};
    const seen = new Set();
    const out = [];
    const add = n => {
      const s = this._spoken(n);
      const k = s.toLowerCase();
      if (s && !seen.has(k) && out.length < 100) { seen.add(k); out.push(s); }
    };
    (st.accounts || []).forEach(a => add(a && a.name));
    (st.categories || []).forEach(c => add(c && c.name));
    this._tags(st).forEach(add);
    this.PHRASE_NAMES.forEach(add);
    this.CUE_WORDS.forEach(add);
    return out;
  },

  // ---- results: { runs: { runKey: { itemKey: result } } } ------------------

  // round 3: on Android the recognizer is part of the run (own models vs the phone's)
  MODE_NAMES: { ondevice: 'on-device', default: 'default', 'own-small': 'own small', 'own-large': 'own large' },
  isAndroid() { return !!(this.status && this.status.platform === 'android'); },
  runKey() {
    const m = this.isAndroid() && this.mode !== 'ondevice' ? ' · ' + (this.MODE_NAMES[this.mode] || this.mode) : '';
    return this.lang + m + (this.useHints ? ' · hints' : ' · no hints');
  },

  loadResults() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(this.RESULTS_KEY) || '{}') || {}; } catch (e) { raw = {}; }
    if (raw.runs) return raw;
    // round 1 stored one flat map, read with en-US and no hints
    const runs = {};
    if (Object.keys(raw).length) runs['en-US · no hints'] = raw;
    return { runs };
  },
  saveResults() {
    try { localStorage.setItem(this.RESULTS_KEY, JSON.stringify(this.store)); } catch (e) { /* lab only */ }
  },
  run() {
    const k = this.runKey();
    this.store.runs[k] = this.store.runs[k] || {};
    return this.store.runs[k];
  },

  // ---- scoring ------------------------------------------------------------

  ORDINALS: { '1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', '5th': 'fifth', '27th': 'twenty-seventh' },

  _words(s) {
    return String(s || '').toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/[^a-z0-9.,' ]+/g, ' ') // currency signs are scored by _numbers, not as words
      .split(/\s+/).map(w => w.replace(/^[.,]+|[.,]+$/g, '')).filter(Boolean)
      .map(w => this.ORDINALS[w] || w);
  },
  // round 3: the own models may write numbers as words ("twelve fifty").
  // Scoring only — the real parser (P2) gets its own, tested reader.
  NUM_WORDS: { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
    twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 },
  _wordsToDigits(s) {
    const W = this.NUM_WORDS;
    const toks = String(s || '').split(/(\s+|-)/);
    const out = [];
    let i = 0;
    const isNum = w => w && (W[w.toLowerCase()] !== undefined || /^(hundred|thousand|point)$/i.test(w));
    while (i < toks.length) {
      const w = toks[i].replace(/[.,!?]$/, '');
      if (!isNum(w) || /^point$/i.test(w)) { out.push(toks[i]); i++; continue; }
      // read one number: [units/tens] [hundred] [and] ... [thousand] ... [point d d]
      let total = 0, cur = 0, last = null, j = i, words = [], dec = '', end = i;
      while (j < toks.length) {
        const raw = toks[j];
        if (/^(\s+|-)$/.test(raw)) { j++; continue; }
        const t = raw.replace(/[.,!?]$/, '').toLowerCase();
        if (t === 'and' && words.length && isNum((toks[j + 2] || '').replace(/[.,!?]$/, ''))) { j++; continue; }
        if (t === 'point') {
          let k = j + 1;
          while (k < toks.length && (/^(\s+|-)$/.test(toks[k]) || (W[toks[k].replace(/[.,!?]$/, '').toLowerCase()] !== undefined && W[toks[k].replace(/[.,!?]$/, '').toLowerCase()] < 10))) {
            if (!/^(\s+|-)$/.test(toks[k])) { dec += W[toks[k].replace(/[.,!?]$/, '').toLowerCase()]; end = k + 1; }
            k++;
          }
          if (dec) j = end;
          break;
        }
        if (t === 'hundred') { cur = (cur || 1) * 100; last = 'h'; words.push(t); j++; end = j; continue; }
        if (t === 'thousand') { total += (cur || 1) * 1000; cur = 0; last = 'k'; words.push(t); j++; end = j; continue; }
        const v = W[t];
        if (v === undefined) break;
        // a new number starts when a unit/teen follows a unit/teen/tens ("twelve fifty")
        if (last === 'u' || (last === 't' && v >= 10)) break;
        cur += v; last = v >= 20 && v % 10 === 0 ? 't' : 'u'; words.push(t); j++; end = j;
        if (raw !== t && /[.,!?]$/.test(raw)) break;
      }
      const n = total + cur;
      out.push(String(n) + (dec ? '.' + dec : ''));
      const tail = toks[end - 1] && /[.,!?]$/.test(toks[end - 1]) && !dec ? toks[end - 1].slice(-1) : '';
      if (tail) out.push(tail);
      i = end;
    }
    // "twelve fifty" → also read as 12.50 when a 2-digit number follows a small one
    return out.join('').replace(/\b(\d{1,3}) (\d{2})\b(?!\.)/g, (m, a, b) => +b >= 10 ? m + ' ' + a + '.' + b : m);
  },
  // Amounts only: day ordinals (1st, 27th) are dates, not amounts.
  _numbers(s) {
    s = this._wordsToDigits(s);
    return (String(s || '').replace(/\b\d+(st|nd|rd|th)\b/gi, ' ').match(/\d[\d.,]*/g) || [])
      .map(n => n.replace(/[.,]$/, ''))
      .map(n => /,\d{2}$/.test(n) ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, ''))
      .map(n => String(parseFloat(n)));
  },
  // Words of the expected phrase found in order in the heard text (LCS).
  _wordScore(expected, heard) {
    const a = this._words(expected), b = this._words(heard);
    const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
    return { hit: dp[a.length][b.length], of: a.length };
  },
  _numbersMatch(expected, heard) {
    const e = this._numbers(expected), h = this._numbers(heard);
    if (!e.length) return null; // the phrase says its numbers in words
    return e.every(n => h.includes(n));
  },
  // D27: do the phone's guesses agree on the amounts?
  _amountsAgree(texts) {
    const sets = (texts || []).map(t => this._numbers(t).join(' ')).filter((s, i, arr) => i === 0 || s);
    return sets.length < 2 || sets.every(s => s === sets[0]);
  },
  _nameHeard(name, heard) {
    const squash = s => this._words(this._spoken(s)).join('').replace(/[^a-z0-9]/g, '');
    return squash(heard).includes(squash(name));
  },

  // ---- UI -----------------------------------------------------------------

  el(tag, style, text) {
    const n = document.createElement(tag);
    if (style) n.setAttribute('style', style);
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  },

  btn(label, style) {
    const b = this.el('button', 'border: none; border-radius: 14px; padding: 12px 16px; font-weight: 700; font-size: 0.95rem; cursor: pointer; ' + (style || 'background: var(--bg-surface-sunken); color: var(--text-primary);'), label);
    b.type = 'button';
    return b;
  },

  chip(label, on) {
    const b = this.btn(label, 'padding: 8px 12px; font-size: 0.85rem;');
    b.style.background = on ? 'var(--color-primary)' : 'var(--bg-surface-sunken)';
    b.style.color = on ? 'var(--text-on-primary, #fff)' : 'var(--text-primary)';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    return b;
  },

  open() {
    if (this.root) return;
    this.store = this.loadResults();
    this.names = this.ownNames();
    this.items = this.PHRASES.map(([id, text]) => ({ id, text, kind: 'phrase' }))
      .concat(this.names.map((n, i) => ({ id: 'N' + (i + 1), text: n.say, kind: n.kind, name: n.name })));
    this.index = 0;
    this.mode = 'ondevice';
    this.lang = this.lang || 'en-US';
    this.useHints = this.useHints === undefined ? true : this.useHints;
    this.includeNames = false;

    const root = this.el('div', 'position: fixed; inset: 0; z-index: 10050; display: block; opacity: 1; background: var(--bg-body); color: var(--text-primary); overflow-y: auto; -webkit-overflow-scrolling: touch; padding: calc(var(--safe-top, 0px) + 16px) 16px calc(var(--safe-bottom, 0px) + 32px);');
    root.className = 'modal-backdrop open voice-lab';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Voice test');
    this.root = root;

    const head = this.el('div', 'display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px;');
    head.appendChild(this.el('h2', 'margin: 0; font-size: 1.4rem;', 'Voice test (round 3)'));
    const close = this.btn('Close');
    close.setAttribute('data-back-dismiss', '');
    close.addEventListener('click', () => this.close());
    head.appendChild(close);
    root.appendChild(head);

    root.appendChild(this.el('p', 'margin: 0 0 12px; color: var(--text-secondary); font-size: 0.9rem; line-height: 1.4;',
      'Turn on airplane mode first. Pick a run below, read each phrase once the way you would normally say it, then tap Next. ' +
      'This only records what the phone writes; nothing is added to your data.'));

    this.statusBox = this.el('div', 'background: var(--bg-surface); border-radius: 16px; padding: 12px 14px; font-size: 0.8rem; line-height: 1.5; margin-bottom: 12px; white-space: pre-wrap; font-family: ui-monospace, Menlo, monospace;', 'Checking the phone…');
    root.appendChild(this.statusBox);

    // run settings
    const runCard = this.el('div', 'background: var(--bg-surface); border-radius: 16px; padding: 12px 14px; margin-bottom: 12px;');
    runCard.appendChild(this.el('div', 'font-weight: 700; margin-bottom: 8px;', 'Run'));
    this.langRow = this.el('div', 'display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;');
    this.hintRow = this.el('div', 'display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;');
    this.modeRow = this.el('div', 'display: none; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;');
    this.runNote = this.el('div', 'font-size: 0.8rem; color: var(--text-secondary); line-height: 1.4;');
    runCard.appendChild(this.langRow);
    runCard.appendChild(this.hintRow);
    runCard.appendChild(this.modeRow);
    runCard.appendChild(this.runNote);
    root.appendChild(runCard);

    // phrase card
    const card = this.el('div', 'background: var(--bg-surface); border-radius: 20px; padding: 16px; margin-bottom: 12px;');
    this.counter = this.el('div', 'font-size: 0.8rem; color: var(--text-secondary); margin-bottom: 6px;');
    this.phraseEl = this.el('div', 'font-size: 1.35rem; font-weight: 700; line-height: 1.3; margin-bottom: 14px;');
    this.liveEl = this.el('div', 'min-height: 2.6em; font-size: 1rem; line-height: 1.4; color: var(--text-secondary); margin-bottom: 8px;');
    this.finalEl = this.el('div', 'font-size: 0.85rem; line-height: 1.5; white-space: pre-wrap; margin-bottom: 12px;');
    card.appendChild(this.counter);
    card.appendChild(this.phraseEl);
    card.appendChild(this.liveEl);
    card.appendChild(this.finalEl);

    const row = this.el('div', 'display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px;');
    this.prevBtn = this.btn('‹ Back');
    this.speakBtn = this.btn('Speak', 'background: var(--color-primary); color: var(--text-on-primary, #fff);');
    this.nextBtn = this.btn('Next ›');
    this.prevBtn.addEventListener('click', () => this.go(-1));
    this.nextBtn.addEventListener('click', () => this.go(1));
    this.speakBtn.addEventListener('click', () => this.toggle());
    row.appendChild(this.prevBtn);
    row.appendChild(this.speakBtn);
    row.appendChild(this.nextBtn);
    card.appendChild(row);

    // typed fallback (web / no plugin): exercises the same recording path
    this.typed = this.el('input', 'display: none; width: 100%; box-sizing: border-box; margin-top: 10px; padding: 12px; border-radius: 12px; border: 1px solid var(--color-border, #ccc); background: var(--bg-surface-sunken); color: var(--text-primary); font-size: 1rem;');
    this.typed.placeholder = 'No speech plugin here: type what was heard, then Enter';
    this.typed.addEventListener('keydown', e => {
      if (e.key === 'Enter' && this.typed.value.trim()) {
        this.record({ texts: this.typed.value.split('|').map(s => s.trim()).filter(Boolean), ms: 0, mode: 'typed' });
        this.typed.value = '';
      }
    });
    card.appendChild(this.typed);
    root.appendChild(card);

    // share
    const shareCard = this.el('div', 'background: var(--bg-surface); border-radius: 16px; padding: 12px 14px; margin-bottom: 12px;');
    this.summaryEl = this.el('div', 'font-size: 0.9rem; margin-bottom: 10px; white-space: pre-wrap; line-height: 1.5;');
    shareCard.appendChild(this.summaryEl);
    const lbl = this.el('label', 'display: flex; align-items: center; gap: 8px; font-size: 0.9rem; margin-bottom: 10px;');
    const cb = this.el('input');
    cb.type = 'checkbox';
    cb.addEventListener('change', () => { this.includeNames = cb.checked; });
    lbl.appendChild(cb);
    lbl.appendChild(this.el('span', null, 'Include my own account, category and tag names in the shared results'));
    shareCard.appendChild(lbl);
    const shareRow = this.el('div', 'display: grid; grid-template-columns: 1fr 1fr; gap: 8px;');
    const share = this.btn('Share results', 'background: var(--color-primary); color: var(--text-on-primary, #fff);');
    share.addEventListener('click', () => this.share());
    const clear = this.btn('Clear this run');
    clear.addEventListener('click', () => {
      if (window.confirm('Clear the readings of the run "' + this.runKey() + '" on this phone?')) {
        delete this.store.runs[this.runKey()];
        this.saveResults();
        this.render();
      }
    });
    shareRow.appendChild(share);
    shareRow.appendChild(clear);
    shareCard.appendChild(shareRow);
    this.shareOut = this.el('textarea', 'display: none; width: 100%; box-sizing: border-box; height: 180px; margin-top: 10px; font-size: 0.75rem; font-family: ui-monospace, Menlo, monospace;');
    this.shareOut.readOnly = true;
    shareCard.appendChild(this.shareOut);
    root.appendChild(shareCard);

    document.body.appendChild(root);
    this._onVisibility = () => { if (document.hidden) this.cancel(); };
    document.addEventListener('visibilitychange', this._onVisibility);
    this.renderRun();
    this.attachPlugin();
    this.render();
  },

  close() {
    this.cancel();
    if (this._onVisibility) document.removeEventListener('visibilitychange', this._onVisibility);
    (this._handles || []).forEach(h => { try { h.remove(); } catch (e) { /* gone */ } });
    this._handles = [];
    if (this.root) this.root.remove();
    this.root = null;
  },

  renderRun() {
    if (!this.root) return;
    this.langRow.textContent = '';
    this.LANGS.forEach(([code, label]) => {
      const b = this.chip(label, this.lang === code);
      b.addEventListener('click', () => { if (this.listening) this.cancel(); this.lang = code; this.renderRun(); this.render(); });
      this.langRow.appendChild(b);
    });
    this.hintRow.textContent = '';
    [[true, 'Name hints on'], [false, 'Name hints off']].forEach(([v, label]) => {
      const b = this.chip(label, this.useHints === v);
      b.addEventListener('click', () => { if (this.listening) this.cancel(); this.useHints = v; this.renderRun(); this.render(); });
      this.hintRow.appendChild(b);
    });
    this.modeRow.textContent = '';
    if (this.status && this.status.platform === 'android') {
      this.modeRow.style.display = 'flex';
      const own = (this.status && this.status.ownModels) || [];
      [['ondevice', 'On-device recognizer'], ['default', 'Default recognizer (prefer offline)'],
        ['own-small', 'Own model, small (Moonshine, no hints)'], ['own-large', 'Own model, large (NeMo, hints)']]
        .filter(([m]) => !m.startsWith('own-') || own.includes(m)).forEach(([m, label]) => {
        const b = this.chip(label, this.mode === m);
        b.addEventListener('click', () => { if (this.listening) this.cancel(); this.mode = m; this.renderRun(); });
        this.modeRow.appendChild(b);
      });
    }
    const n = this.hints().length;
    this.runNote.textContent = 'This run: ' + this.runKey() + (this.useHints ? ' (' + n + ' names given to the recognizer)' : '') +
      '. Earlier rounds: iPhone "en-US · no hints" / "en-US · hints".';
  },

  async attachPlugin() {
    const p = this.plugin();
    this.p = p;
    if (!p) {
      this.status = { platform: 'web', note: 'no native speech plugin (web build) — typed fallback only; separate guesses with |' };
      this.typed.style.display = 'block';
      this.renderStatus();
      return;
    }
    this._handles = [];
    const on = async (ev, fn) => { try { this._handles.push(await p.addListener(ev, fn)); } catch (e) { /* lab */ } };
    await on('partial', d => this.onPartial(d && d.text));
    await on('final', d => this.record(d || {}));
    await on('error', d => this.onError(d || {}));
    await on('state', d => this.onState(d && d.state));
    try {
      this.status = await p.status({ lang: this.lang, langs: this.LANGS.map(l => l[0]) });
    } catch (e) {
      this.status = { error: String(e && e.message || e) };
    }
    if (this.isAndroid() && !this.status.onDeviceAvailable) {
      const own = this.status.ownModels || [];
      this.mode = own.includes('own-large') ? 'own-large' : own.includes('own-small') ? 'own-small' : 'default';
    }
    this.renderRun();
    this.renderStatus();
  },

  renderStatus() {
    const s = this.status || {};
    const lines = [];
    const add = (k, v) => { if (v !== undefined && v !== null && v !== '') lines.push(k + ': ' + (Array.isArray(v) ? (v.join(', ') || '—') : v)); };
    add('phone', s.device);
    add('system', (s.platform || '') + ' ' + (s.release || '') + (s.sdk ? ' (API ' + s.sdk + ')' : ''));
    add('internet', navigator.onLine ? 'ON — turn on airplane mode for the test' : 'off');
    add('recognizer available', s.recognitionAvailable);
    add('on-device available', s.onDeviceAvailable);
    add('own models in this build', s.ownModels);
    if (Array.isArray(s.langs)) s.langs.forEach(l => add('  ' + l.lang, l.exists ? (l.onDevice ? 'on-device OK' : 'no on-device model') : 'no recognizer'));
    add('recognition service', s.service);
    add('on-device languages installed', s.installed);
    add('on-device languages pending', s.pending);
    add('on-device languages supported', s.supported && s.supported.length > 12 ? s.supported.length + ' languages' : s.supported);
    add('support check', s.supportError);
    add('microphone', s.permission);
    add('speech permission', s.speechAuth);
    add('note', s.note);
    add('error', s.error);
    this.statusBox.textContent = lines.join('\n');
  },

  current() { return this.items[this.index]; },

  render() {
    if (!this.root) return;
    const it = this.current();
    const total = this.items.length;
    const isName = it.kind !== 'phrase';
    this.counter.textContent = (this.index + 1) + ' of ' + total + ' · ' + (isName ? 'your ' + it.kind + ' name' : it.id) + ' · ' + this.runKey();
    this.phraseEl.textContent = it.text;
    this.liveEl.textContent = '';
    const r = this.run()[this.key(it)];
    this.finalEl.textContent = r ? this.describe(it, r) : '';
    this.prevBtn.disabled = this.index === 0;
    this.nextBtn.disabled = this.index === total - 1;
    this.speakBtn.textContent = this.listening ? 'Stop' : (r ? 'Speak again' : 'Speak');
    const lines = Object.keys(this.store.runs).map(k => {
      const done = this.items.filter(x => this.store.runs[k][this.key(x)]).length;
      return (k === this.runKey() ? '▶ ' : '   ') + k + ': ' + done + ' of ' + total + ' read';
    });
    if (!this.store.runs[this.runKey()]) lines.push('▶ ' + this.runKey() + ': 0 of ' + total + ' read');
    this.summaryEl.textContent = lines.join('\n');
  },

  key(it) { return it.kind === 'phrase' ? it.id : it.kind + ':' + it.name; },

  describe(it, r) {
    const ws = this._wordScore(it.text, r.texts && r.texts[0]);
    const nm = this._numbersMatch(it.text, r.texts && r.texts[0]);
    const lines = ['heard: ' + ((r.texts && r.texts[0]) || '(nothing)')];
    if (r.texts && r.texts.length > 1) lines.push('other guesses: ' + r.texts.slice(1).join(' | '));
    lines.push('words ' + ws.hit + '/' + ws.of + (nm === null ? '' : ' · numbers ' + (nm ? 'OK' : 'WRONG')) +
      (this._amountsAgree(r.texts) ? '' : ' · guesses disagree on the amount') +
      (r.latency != null ? ' · ' + r.latency + ' ms after speech ended' : '') + ' · ' + (r.mode || ''));
    if (r.error) lines.push('error: ' + r.error);
    return lines.join('\n');
  },

  go(step) {
    if (this.listening) this.cancel();
    this.index = Math.max(0, Math.min(this.items.length - 1, this.index + step));
    this.render();
  },

  async toggle() {
    if (!this.p) { this.typed.focus(); return; }
    if (this.listening) { this.stop(); return; }
    this.liveEl.textContent = 'Listening…';
    this.finalEl.textContent = '';
    this.endedAt = null;
    this.lastPartialAt = Date.now();
    try {
      const res = await this.p.start({ lang: this.lang, mode: this.mode, hints: this.useHints ? this.hints() : [] });
      this.listening = true;
      this.activeMode = res && res.mode;
      this.speakBtn.textContent = 'Stop';
      // iPhone keeps listening until told to stop: stop after 1.8 s with no new
      // words (Android ends on silence by itself), and after 15 s at most.
      clearInterval(this._silence);
      this._startedAt = Date.now();
      this._heardSomething = false;
      this._silence = setInterval(() => {
        if (!this.listening) { clearInterval(this._silence); return; }
        const quiet = Date.now() - this.lastPartialAt;
        if ((this._heardSomething && quiet > 1800) || Date.now() - this._startedAt > 15000) this.stop();
      }, 200);
    } catch (e) {
      this.listening = false;
      this.liveEl.textContent = 'Could not start: ' + ((e && (e.code || e.message)) || e);
      this.speakBtn.textContent = 'Speak';
    }
  },

  stop() {
    if (!this.p) return;
    this.endedAt = this.endedAt || Date.now();
    this.p.stop().catch(() => {});
  },

  cancel() {
    clearInterval(this._silence);
    if (this.p && this.listening) this.p.cancel().catch(() => {});
    this.listening = false;
  },

  onState(state) {
    if (state === 'end') this.endedAt = this.endedAt || Date.now();
  },

  onPartial(text) {
    if (!this.root || !text) return;
    this._heardSomething = true;
    this.lastPartialAt = Date.now();
    this.liveEl.textContent = text;
  },

  onError(d) {
    clearInterval(this._silence);
    this.listening = false;
    const it = this.current();
    this.run()[this.key(it)] = { texts: [], error: (d.name || d.code || 'error') + (d.message ? ' — ' + d.message : ''), mode: this.activeMode || this.mode, at: Date.now() };
    this.saveResults();
    this.render();
  },

  record(d) {
    clearInterval(this._silence);
    this.listening = false;
    const it = this.current();
    const latency = this.endedAt ? Math.max(0, Date.now() - this.endedAt) : null;
    this.run()[this.key(it)] = {
      texts: Array.isArray(d.texts) ? d.texts.slice(0, 5) : [],
      latency,
      nativeMs: d.ms,
      loadMs: d.loadMs,
      audioMs: d.audioMs,
      mode: d.mode || this.activeMode || this.mode,
      hints: d.hints,
      at: Date.now()
    };
    this.saveResults();
    this.render();
  },

  buildReport() {
    const s = this.status || {};
    const out = [];
    out.push("Stack'd voice test P0 round 3 · " + new Date().toLocaleString('en-GB'));
    out.push('phone: ' + (s.device || '?') + ' · ' + (s.platform || '?') + ' ' + (s.release || '') + (s.sdk ? ' (API ' + s.sdk + ')' : ''));
    out.push('on-device available: ' + s.onDeviceAvailable + ' · service: ' + (s.service || '?') + ' · installed: ' + ((s.installed || []).join(', ') || '—') + ' · internet now: ' + (navigator.onLine ? 'on' : 'off'));
    if (Array.isArray(s.langs)) out.push('variants: ' + s.langs.map(l => l.lang + ' ' + (l.exists ? (l.onDevice ? 'on-device' : 'no model') : 'none')).join(', '));
    out.push('hints given when on: ' + this.hints().length + ' names (your own + the phrase-list names + "tag")');

    const totals = [];
    Object.keys(this.store.runs).forEach(runK => {
      const res = this.store.runs[runK];
      let words = 0, of = 0, numOk = 0, numAll = 0, disagree = 0, namesOk = 0, namesAll = 0;
      const lat = [];
      const body = [];
      this.items.forEach((it, i) => {
        const r = res[this.key(it)];
        if (!r) return;
        const isName = it.kind !== 'phrase';
        const hide = isName && !this.includeNames;
        const label = isName ? (it.kind + ' #' + (i + 1 - this.PHRASES.length)) : it.id;
        const texts = r.texts || [];
        const ws = this._wordScore(it.text, texts[0]);
        words += ws.hit; of += ws.of;
        const nm = this._numbersMatch(it.text, texts[0]);
        if (nm !== null) { numAll++; if (nm) numOk++; }
        const agree = this._amountsAgree(texts);
        if (!agree) disagree++;
        if (isName) { namesAll++; if (this._nameHeard(it.name, texts[0])) namesOk++; }
        if (r.latency != null) lat.push(r.latency);
        body.push('');
        body.push(label + ' [' + r.mode + ']');
        if (hide) {
          body.push('  name heard: ' + (this._nameHeard(it.name, texts[0]) ? 'yes' : 'no') +
            (texts.length > 1 ? ' · in another guess: ' + (texts.slice(1).some(t => this._nameHeard(it.name, t)) ? 'yes' : 'no') : '') +
            ' · words ' + ws.hit + '/' + ws.of + (nm === null ? '' : ' · numbers ' + (nm ? 'OK' : 'WRONG')));
        } else {
          body.push('  said:  ' + it.text);
          body.push('  heard: ' + (texts[0] || '(nothing)'));
          if (texts.length > 1) body.push('  other: ' + texts.slice(1).join(' | '));
          body.push('  words ' + ws.hit + '/' + ws.of + (nm === null ? '' : ' · numbers ' + (nm ? 'OK' : 'WRONG')) +
            (agree ? '' : ' · guesses disagree on amount') + (r.latency != null ? ' · ' + r.latency + ' ms' : '') + (r.loadMs ? ' · model load ' + r.loadMs + ' ms' : '') + (r.audioMs ? ' · ' + (r.audioMs / 1000).toFixed(1) + ' s audio' : ''));
        }
        if (r.error) body.push('  error: ' + r.error);
      });
      lat.sort((a, b) => a - b);
      const line = runK + ': words ' + words + '/' + of + ' · numbers ' + numOk + '/' + numAll +
        ' · names ' + namesOk + '/' + namesAll + ' · amount disagreements ' + disagree +
        (lat.length ? ' · median ' + lat[Math.floor(lat.length / 2)] + ' ms' : '');
      totals.push(line);
      out.push('');
      out.push('===== RUN ' + runK + ' =====');
      out.push(line);
      body.forEach(b => out.push(b));
    });
    out.splice(5, 0, '', 'TOTALS', ...totals);
    return out.join('\n');
  },

  async share() {
    const text = this.buildReport();
    const C = window.Capacitor;
    const Share = C && C.Plugins && C.Plugins.Share;
    if (Share && C.isNativePlatform && C.isNativePlatform()) {
      try { await Share.share({ title: 'Voice test results', text }); return; } catch (e) { /* fall through to the text box */ }
    }
    this.shareOut.style.display = 'block';
    this.shareOut.value = text;
    this.shareOut.select();
  }
};
