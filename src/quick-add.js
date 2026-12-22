// 1.4.0 (QA-1, QA-2) Quick add — the understanding engine.
// docs/quick-add-plan.md is the reference (decisions Q1–Q14, rules A1–A7).
//
// window.QuickAdd.parse(text[, opts]) turns one typed line ("12.50 groceries
// revolut", "200 from main bank to savings", "cena 80 ieri #amici") into a
// DRAFT. It reads the store and never writes: saving, the preview and the
// hand-over to the form live in components.js / views.js (QA-3…QA-5).
//
// Draft: {
//   text, type: 'expense'|'income'|'transfer',
//   amount: number|null (always positive), amounts: how many were typed,
//   accountId: string|null (named in the line), defaultAccountId (Q2: the one
//   New Log preselects), toAccountId (transfers),
//   categoryId: string|null, categoryFrom: 'name'|'word'|'history'|null,
//   guessWord: the word a guess came from ("coffee"),
//   date: 'YYYY-MM-DD', dateSaid: bool,
//   tags: [normalized], newTags: [the ones the install does not have yet],
//   note: leftover words, one line,
//   repeat: {interval, frequency: 'days'|'weeks'|'months'|'years'}|null,
//   issues: { multi, repeat, future, currency }   (A1–A4)
// }
//
// Words are matched accent- and case-folded, and names also ignoring spaces,
// '_' and '-' ("main bank" = "MainBank" = "main_bank"). Word lists cover the
// five app languages; English is always read too (people mix). Stored data is
// never translated: default categories are found by id, their words per
// language live here (not in the dictionaries — they are not UI text).
(function () {
  'use strict';

  const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase();
  const squash = (s) => fold(s).replace(/[\s_\-'’.]+/g, '');
  // a token's matching form: folded, surrounding punctuation dropped ("revolut," → "revolut")
  const clean = (s) => fold(s).replace(/^[("'“”«»¿¡[]+|[)"'“”«»?!.,;:\]]+$/g, '');

  // ---- word lists (QA-6: it / pt reviewed by the owner, Q12) ----------------
  const W = {
    en: {
      stop: ['add', 'added', 'for', 'to', 'from', 'with', 'on', 'at', 'the', 'a', 'an', 'of', 'into', 'in', 'my', 'and', 'by', 'via', 'using', 'euro', 'euros', 'eur', 'dollar', 'dollars', 'usd', 'pound', 'pounds', 'gbp', 'spent', 'spend', 'paid', 'pay', 'bought', 'buy', 'expense', 'move', 'moved', 'transfer', 'transferred', 'send', 'sent', 'put'],
      from: ['from', 'out of'],
      to: ['to', 'into', 'in'],
      move: ['move', 'moved', 'transfer', 'transferred', 'send', 'sent', 'put'],
      income: ['got', 'received', 'receive', 'income', 'refund', 'refunded', 'earned', 'earn', 'repaid'],
      tagCue: ['tag', 'tagged'],
      today: ['today'], yesterday: ['yesterday'], dayBefore: ['day before yesterday'],
      tomorrow: ['tomorrow'], next: ['next'],
      weekdays: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
      dayOf: [/^(\d{1,2})(?:st|nd|rd|th)$/],
      repeat: { every: ['every', 'each'], units: { day: 'days', days: 'days', week: 'weeks', weeks: 'weeks', month: 'months', months: 'months', year: 'years', years: 'years' }, words: { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years', annually: 'years' } }
    },
    fr: {
      stop: ['ajoute', 'ajouter', 'pour', 'a', 'de', 'du', 'des', 'd', 'le', 'la', 'les', 'l', 'un', 'une', 'avec', 'sur', 'en', 'et', 'au', 'aux', 'par', 'mon', 'ma', 'mes', 'euro', 'euros', 'depense', 'depenses', 'paye', 'payer', 'achete', 'acheter', 'vire', 'virer', 'virement', 'transfere', 'transferer', 'transfert', 'mets', 'mettre'],
      from: ['de', 'du', 'depuis'],
      to: ['a', 'au', 'vers', 'sur'],
      move: ['vire', 'virer', 'virement', 'transfere', 'transferer', 'transfert', 'mets', 'mettre'],
      income: ['recu', 'recus', 'recue', 'remboursement', 'rembourse', 'gagne', 'revenu', 'encaisse'],
      tagCue: ['tag', 'etiquette'],
      today: ["aujourd'hui", 'aujourdhui'], yesterday: ['hier'], dayBefore: ['avant-hier', 'avant hier'],
      tomorrow: ['demain'], next: ['prochain', 'prochaine'],
      weekdays: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
      dayOf: [/^(\d{1,2})(?:er|e)$/],
      dayAfter: ['le'],
      repeat: { every: ['chaque', 'tous', 'toutes'], units: { jour: 'days', jours: 'days', semaine: 'weeks', semaines: 'weeks', mois: 'months', an: 'years', ans: 'years', annee: 'years', annees: 'years' }, words: { quotidien: 'days', hebdomadaire: 'weeks', mensuel: 'months', mensuelle: 'months', annuel: 'years', annuelle: 'years' } }
    },
    it: {
      stop: ['aggiungi', 'aggiungere', 'per', 'a', 'da', 'dal', 'dalla', 'di', 'del', 'della', 'il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'uno', 'una', 'con', 'su', 'sul', 'sulla', 'in', 'e', 'al', 'alla', 'mio', 'mia', 'euro', 'speso', 'spesi', 'pagato', 'pagati', 'pago', 'comprato', 'sposta', 'spostare', 'spostato', 'trasferire', 'trasferisci', 'trasferito', 'trasferimento', 'giroconto', 'metti', 'messo'],
      from: ['da', 'dal', 'dalla', 'dallo'],
      to: ['a', 'al', 'alla', 'allo', 'su', 'sul', 'sulla', 'verso', 'in'],
      move: ['sposta', 'spostare', 'spostato', 'trasferire', 'trasferisci', 'trasferito', 'trasferimento', 'giroconto', 'metti', 'messo'],
      income: ['ricevuto', 'ricevuti', 'rimborso', 'rimborsato', 'entrata', 'incasso', 'incassato', 'guadagnato'],
      tagCue: ['tag', 'etichetta'],
      today: ['oggi'], yesterday: ['ieri'], dayBefore: ["l'altro ieri", 'altro ieri', "l'altroieri", 'altroieri'],
      tomorrow: ['domani'], next: ['prossimo', 'prossima'],
      weekdays: ['domenica', 'lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato'],
      dayOf: [],
      dayAfter: ['il', 'giorno'],
      repeat: { every: ['ogni', 'tutti', 'tutte'], units: { giorno: 'days', giorni: 'days', settimana: 'weeks', settimane: 'weeks', mese: 'months', mesi: 'months', anno: 'years', anni: 'years' }, words: { giornaliero: 'days', quotidiano: 'days', settimanale: 'weeks', mensile: 'months', annuale: 'years' } }
    },
    es: {
      stop: ['anade', 'anadir', 'agrega', 'agregar', 'por', 'para', 'a', 'de', 'del', 'el', 'la', 'los', 'las', 'un', 'una', 'con', 'en', 'y', 'al', 'mi', 'mis', 'euro', 'euros', 'gaste', 'gastado', 'gasto', 'pague', 'pagado', 'compre', 'comprado', 'mueve', 'movi', 'transfiere', 'transferir', 'transferi', 'transferencia', 'pasar', 'pasa', 'pase', 'mover', 'pon', 'puse'],
      from: ['de', 'desde', 'del'],
      to: ['a', 'al', 'hacia', 'en'],
      move: ['mueve', 'movi', 'transfiere', 'transferir', 'transferi', 'transferencia', 'pasar', 'pasa', 'pase', 'mover', 'pon', 'puse'],
      income: ['recibi', 'recibido', 'reembolso', 'devolucion', 'ingreso', 'cobre', 'cobrado', 'gane'],
      tagCue: ['tag', 'etiqueta'],
      today: ['hoy'], yesterday: ['ayer'], dayBefore: ['anteayer', 'antes de ayer'],
      tomorrow: ['manana'], next: ['proximo', 'proxima'],
      weekdays: ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'],
      dayOf: [],
      dayAfter: ['el', 'dia'],
      repeat: { every: ['cada', 'todos', 'todas'], units: { dia: 'days', dias: 'days', semana: 'weeks', semanas: 'weeks', mes: 'months', meses: 'months', ano: 'years', anos: 'years' }, words: { diario: 'days', semanal: 'weeks', mensual: 'months', anual: 'years' } }
    },
    pt: {
      stop: ['adiciona', 'adicionar', 'por', 'para', 'pra', 'a', 'de', 'do', 'da', 'dos', 'das', 'o', 'os', 'as', 'um', 'uma', 'com', 'em', 'e', 'ao', 'no', 'na', 'meu', 'minha', 'euro', 'euros', 'gastei', 'gasto', 'paguei', 'pago', 'comprei', 'comprado', 'move', 'movi', 'transfere', 'transferir', 'transferi', 'transferencia', 'passar', 'passa', 'passei', 'mover', 'poe', 'pus'],
      from: ['de', 'do', 'da', 'desde'],
      to: ['para', 'pra', 'ao', 'a', 'no', 'na', 'em'],
      move: ['move', 'movi', 'transfere', 'transferir', 'transferi', 'transferencia', 'passar', 'passa', 'passei', 'mover', 'poe', 'pus'],
      income: ['recebi', 'recebido', 'reembolso', 'devolucao', 'receita', 'ganhei', 'entrada'],
      tagCue: ['tag', 'etiqueta'],
      today: ['hoje'], yesterday: ['ontem'], dayBefore: ['anteontem'],
      tomorrow: ['amanha'], next: ['proximo', 'proxima'],
      weekdays: ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'],
      dayOf: [],
      dayAfter: ['dia'],
      repeat: { every: ['cada', 'todo', 'todos', 'todas'], units: { dia: 'days', dias: 'days', semana: 'weeks', semanas: 'weeks', mes: 'months', meses: 'months', ano: 'years', anos: 'years' }, words: { diario: 'days', semanal: 'weeks', mensal: 'months', anual: 'years' } }
    }
  };

  // Words that point at a DEFAULT category, by stable id (stored names stay
  // English). A word here is a GUESS (shown as such); the category's own name
  // is a match. Brand names are guesses too.
  const CAT_WORDS = {
    cat_groceries: {
      en: ['groceries', 'grocery', 'supermarket', 'lidl', 'aldi', 'tesco', 'carrefour', 'market'],
      fr: ['courses', 'epicerie', 'supermarche', 'alimentation', 'carrefour', 'lidl', 'aldi', 'monoprix'],
      it: ['spesa', 'alimentari', 'supermercato', 'esselunga', 'conad', 'coop', 'lidl', 'carrefour'],
      es: ['compra', 'super', 'supermercado', 'alimentacion', 'mercadona', 'lidl', 'carrefour', 'dia'],
      pt: ['supermercado', 'mercearia', 'continente', 'pingo doce', 'lidl', 'mercado']
    },
    cat_dining: {
      en: ['restaurant', 'dinner', 'lunch', 'breakfast', 'brunch', 'coffee', 'cafe', 'bar', 'pizza', 'takeaway', 'takeout', 'drinks'],
      fr: ['restaurant', 'resto', 'diner', 'dejeuner', 'petit-dejeuner', 'cafe', 'bar', 'pizza', 'brasserie'],
      it: ['ristorante', 'cena', 'pranzo', 'colazione', 'caffe', 'bar', 'pizza', 'pizzeria', 'aperitivo', 'trattoria'],
      es: ['restaurante', 'cena', 'comida', 'almuerzo', 'desayuno', 'cafe', 'bar', 'pizza', 'tapas'],
      pt: ['restaurante', 'jantar', 'almoco', 'pequeno-almoco', 'cafe', 'bar', 'pizza', 'lanche']
    },
    cat_transport: {
      en: ['fuel', 'petrol', 'diesel', 'taxi', 'uber', 'bus', 'train', 'metro', 'subway', 'parking', 'toll', 'tram', 'flight'],
      fr: ['essence', 'carburant', 'gazole', 'taxi', 'uber', 'bus', 'train', 'metro', 'parking', 'peage', 'tram', 'vol'],
      it: ['benzina', 'carburante', 'gasolio', 'taxi', 'uber', 'autobus', 'bus', 'treno', 'metro', 'parcheggio', 'pedaggio', 'tram', 'volo'],
      es: ['gasolina', 'gasoil', 'diesel', 'taxi', 'uber', 'autobus', 'bus', 'tren', 'metro', 'parking', 'aparcamiento', 'peaje', 'vuelo'],
      pt: ['gasolina', 'gasoleo', 'combustivel', 'taxi', 'uber', 'autocarro', 'onibus', 'comboio', 'trem', 'metro', 'estacionamento', 'portagem', 'voo']
    },
    cat_shopping: {
      en: ['shopping', 'clothes', 'shoes', 'amazon'],
      fr: ['shopping', 'vetements', 'chaussures', 'amazon'],
      it: ['shopping', 'vestiti', 'scarpe', 'abbigliamento', 'amazon'],
      es: ['compras', 'ropa', 'zapatos', 'amazon'],
      pt: ['compras', 'roupa', 'sapatos', 'amazon']
    },
    cat_rent: {
      en: ['rent'], fr: ['loyer'], it: ['affitto'], es: ['alquiler'], pt: ['renda', 'aluguel', 'aluguer']
    },
    cat_utilities: {
      en: ['electricity', 'utilities', 'internet', 'phone', 'mobile', 'water'],
      fr: ['electricite', 'eau', 'internet', 'telephone', 'portable', 'facture'],
      it: ['luce', 'bolletta', 'bollette', 'acqua', 'gas', 'internet', 'telefono'],
      es: ['luz', 'agua', 'internet', 'telefono', 'movil', 'factura'],
      pt: ['luz', 'agua', 'internet', 'telefone', 'telemovel', 'fatura', 'eletricidade']
    },
    cat_health: {
      en: ['pharmacy', 'doctor', 'dentist', 'medicine', 'hospital'],
      fr: ['pharmacie', 'medecin', 'dentiste', 'medicament', 'hopital'],
      it: ['farmacia', 'medico', 'dentista', 'medicine', 'ospedale'],
      es: ['farmacia', 'medico', 'dentista', 'medicinas', 'hospital'],
      pt: ['farmacia', 'medico', 'dentista', 'medicamentos', 'hospital']
    },
    cat_entertainment: {
      en: ['cinema', 'movie', 'movies', 'netflix', 'spotify', 'concert', 'games'],
      fr: ['cinema', 'film', 'netflix', 'spotify', 'concert', 'jeux'],
      it: ['cinema', 'film', 'netflix', 'spotify', 'concerto', 'giochi'],
      es: ['cine', 'pelicula', 'netflix', 'spotify', 'concierto', 'juegos'],
      pt: ['cinema', 'filme', 'netflix', 'spotify', 'concerto', 'jogos']
    },
    cat_salary: {
      en: ['salary', 'paycheck', 'wage', 'wages'],
      fr: ['salaire', 'paie'],
      it: ['stipendio', 'busta paga'],
      es: ['salario', 'sueldo', 'nomina'],
      pt: ['salario', 'ordenado', 'vencimento']
    },
    cat_freelance: {
      en: ['freelance', 'invoice', 'client'], fr: ['freelance', 'prestation', 'client'], it: ['freelance', 'consulenza', 'cliente'],
      es: ['freelance', 'cliente'], pt: ['freelance', 'cliente', 'recibo verde']
    },
    cat_investments: {
      en: ['dividend', 'dividends', 'interest'], fr: ['dividende', 'dividendes', 'interets'], it: ['dividendo', 'dividendi', 'interessi', 'cedola'],
      es: ['dividendo', 'dividendos', 'intereses'], pt: ['dividendo', 'dividendos', 'juros']
    },
    cat_debt: {
      en: ['loan', 'mortgage', 'instalment', 'installment'], fr: ['pret', 'credit', 'mensualite'], it: ['rata', 'mutuo', 'prestito', 'finanziamento'],
      es: ['prestamo', 'hipoteca', 'cuota'], pt: ['prestacao', 'emprestimo', 'credito']
    }
  };
  // Never matched: the opening-balance bucket and the catch-all.
  const NO_MATCH_CATS = ['cat_balance'];

  const AMOUNT_TOKEN = /^[-+−]?(?:[€$£¥¤])?\d[\d.,'’]*(?:[:]\d{2})?(?:[€$£¥¤])?$/;

  // 1.5.0 (BUG-242): "3 days ago", "il y a 2 semaines", "tre giorni fa" — the
  // number counts days, it is not the amount. before = the words in front,
  // after = the word behind; folded
  const AGO = {
    en: { day: ['day', 'days'], week: ['week', 'weeks'], after: ['ago'], one: ['a', 'one'] },
    fr: { day: ['jour', 'jours'], week: ['semaine', 'semaines'], before: ['il y a'], one: ['un', 'une'] },
    it: { day: ['giorno', 'giorni'], week: ['settimana', 'settimane'], after: ['fa'], one: ['un', 'una'] },
    es: { day: ['dia', 'dias'], week: ['semana', 'semanas'], before: ['hace'], after: ['atras'], one: ['un', 'una'] },
    pt: { day: ['dia', 'dias'], week: ['semana', 'semanas'], before: ['ha'], after: ['atras'], one: ['um', 'uma'] }
  };
  // "last monday", "lunedì scorso": the word next to a weekday
  const LAST = ['last', 'dernier', 'derniere', 'scorso', 'scorsa', 'pasado', 'pasada', 'passado', 'passada'];

  const QuickAdd = {
    W,
    CAT_WORDS,
    EVERYDAY: ['cat_groceries', 'cat_dining', 'cat_transport', 'cat_shopping', 'cat_utilities', 'cat_salary', 'cat_freelance', 'cat_investments'],
    _fold: fold,
    _squash: squash,

    lang(opts) {
      const l = (opts && opts.lang) || (window.I18n && window.I18n.lang) || 'en';
      return W[l] ? l : 'en';
    },
    // the language's list plus English (people mix), folded, without repeats
    _words(lang, key) {
      const out = [];
      [lang, 'en'].forEach((l, i) => {
        if (i === 1 && l === lang) return;
        (W[l][key] || []).forEach(w => { const f = fold(w); if (out.indexOf(f) < 0) out.push(f); });
      });
      return out;
    },

    // Q2: the account New Log preselects — the Default account, else the
    // first account in the user's order (views.js AddTransactionView).
    defaultAccountId(state) {
      const st = state || window.Store.getState();
      const accounts = st.accounts || [];
      if (!accounts.length) return null;
      const def = accounts.find(a => a.id === st.defaultAccountId);
      if (def) return def.id;
      const first = window.Store.orderedAccounts ? window.Store.orderedAccounts(accounts)[0] : accounts[0];
      return first ? first.id : null;
    },

    // ---- money signs (1.5.0, BUG-231/243) ---------------------------------------
    // Every amount with a currency sign or code becomes "¤amount", whatever the
    // currency: "3000zł", "₹ 300", "CHF 20", "30 pln". Letter-only signs ("kr",
    // "R", "K") count only for the currencies in use here, codes in capitals
    // always, so a plain word is never taken for money.
    _isMoneySign(x) {
      const S = window.Store;
      const w = String(x).replace(/\u00a0/g, '');
      if (/^\p{L}{0,3}\p{Sc}$/u.test(w)) return true;
      const st = S.getState();
      const used = [st.currency].concat((st.accounts || []).map(a => a && a.currency)).filter(c => c && S.isCurrencyCode && S.isCurrencyCode(c));
      if (used.some(c => { const g = S.getCurrencySymbol(c); return w === g || (w.length > 1 && (w.toLowerCase() === g.toLowerCase() || w.toUpperCase() === c)); })) return true;
      // a sign no English word can be ("zł", "Kč") counts for every currency
      if (/[^\x00-\x7f]/.test(w)) {
        if (!this._letterSigns) this._letterSigns = new Set((S.CURRENCY_CODES || []).map(c => S.getCurrencySymbol(c)).filter(g => /[^\x00-\x7f]/.test(g) && /\p{L}/u.test(g)));
        return this._letterSigns.has(w);
      }
      return /^[A-Z]{3}$/.test(w) && (S.CURRENCY_CODES || []).indexOf(w) >= 0;
    },
    _markMoney(raw) {
      const SP = '[ \\u00a0\\u202f]?';
      const after = new RegExp('(^|\\s)([-+−]?)(\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d{1,2})?|\\d[\\d.,\'’]*?)' + SP + '([^\\s\\d,;!?¤]{1,5})(?=$|[\\s,;!?])', 'gu');
      const before = new RegExp('(^|\\s)([-+−]?)([^\\s\\d,;!?¤+−-]{1,5})' + SP + '(\\d[\\d.,\'’]*)(?=$|[\\s;!?])', 'gu');
      return String(raw)
        .replace(after, (m, a, neg, n, sign) => (this._isMoneySign(sign) ? `${a}${neg}¤${n.replace(/[ \u00a0\u202f]/g, '')}` : m))
        .replace(before, (m, a, neg, sign, n) => (this._isMoneySign(sign) ? `${a}${neg}¤${n}` : m));
    },
    // "1 200,50": one number, written the way French, Spanish or Polish do.
    // English writes no plain space there, so it needs the cents or a no-break
    // space; a day in front ("il 5 200 affitto") is never glued on.
    _joinThousands(raw, lang) {
      const cues = this._words(lang, 'dayAfter').concat(['on', 'the']);
      return String(raw).replace(/(^|[^\d.,])(\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?![\d])([.,]\d{1,2}(?!\d))?/g, (m, a, n, dec, at, all) => {
        if (lang === 'en' && !dec && / /.test(n)) return m;
        const word = fold((all.slice(0, at + a.length).trim().split(/\s+/).pop()) || '');
        if (cues.indexOf(word) >= 0 || /^0/.test(n)) return m;
        return a + n.replace(/[ \u00a0\u202f]/g, '') + (dec || '');
      });
    },

    // ---- dates ---------------------------------------------------------------
    // month names, folded and cached: the app language, then English
    _monthOf(lang, word) {
      const w = String(word || '').replace(/\.$/, '');
      if (w.length < 3) return 0;
      this._mn = this._mn || {};
      for (const l of lang === 'en' ? ['en'] : [lang, 'en']) {
        if (!this._mn[l]) {
          this._mn[l] = [];
          for (let m = 0; m < 12; m++) {
            const d = new Date(2026, m, 15, 12);
            const get = month => { try { return fold(new Intl.DateTimeFormat(l, { month }).format(d)).replace(/\.$/, ''); } catch (e) { return ''; } };
            const full = get('long');
            this._mn[l].push([full, get('short'), full.slice(0, 3)]);
          }
        }
        const i = this._mn[l].findIndex(f => f.indexOf(w) >= 0);
        if (i >= 0) return i + 1;
      }
      return 0;
    },
    _ymd(y, m, d) { return window.Store._localYMD(new Date(y, m - 1, d, 12)); },
    _parts(ymd) { const p = String(ymd).split('-').map(Number); return { y: p[0], m: p[1], d: p[2] }; },
    _addDays(ymd, n) { const p = this._parts(ymd); return this._ymd(p.y, p.m, p.d + n); },
    _daysIn(y, m) { return new Date(y, m, 0, 12).getDate(); },
    // "the 27th": the most recent 27th on or before today (A2)
    _recentDay(today, day) {
      const t = this._parts(today);
      let y = t.y, m = t.m;
      if (day > t.d) { m -= 1; if (m < 1) { m = 12; y -= 1; } }
      return this._ymd(y, m, Math.min(day, this._daysIn(y, m)));
    },
    _recentWeekday(today, wd) {
      const t = this._parts(today);
      const cur = new Date(t.y, t.m - 1, t.d, 12).getDay();
      return this._addDays(today, -((cur - wd + 7) % 7));
    },
    // day/month order of the app locale ("27/11" vs "11/27")
    _dayFirst() {
      try {
        const parts = new Intl.DateTimeFormat(window.Store.getLocale(), { day: 'numeric', month: 'numeric' }).formatToParts(new Date(2020, 10, 27));
        return parts.findIndex(p => p.type === 'day') < parts.findIndex(p => p.type === 'month');
      } catch (e) { return true; }
    },

    // ---- learning from history (QA-2, Q5) -------------------------------------
    // note word → { categoryId → {last date, count} } over the user's plain
    // income/expense rows. Rebuilt when the ledger changes (identity + length).
    _learn: null,
    _learnIndex(state) {
      const txs = state.transactions || [];
      const key = txs.length + '|' + (txs.length ? (txs[txs.length - 1].id + txs[0].id) : '');
      if (this._learn && this._learn.txs === txs && this._learn.key === key) return this._learn.idx;
      const idx = new Map();
      const stop = new Set();
      Object.keys(W).forEach(l => W[l].stop.forEach(w => stop.add(fold(w))));
      txs.forEach(t => {
        if (!t || t.transferRef || t.type === 'opening_balance' || !t.categoryId || NO_MATCH_CATS.indexOf(t.categoryId) >= 0) return;
        const note = t.comment || t.note || '';
        if (!note) return;
        const seen = new Set();
        String(note).split(/\s+/).forEach(raw => {
          const w = clean(raw);
          if (w.length < 3 || stop.has(w) || /\d/.test(w) || seen.has(w)) return;
          seen.add(w);
          let byCat = idx.get(w);
          if (!byCat) { byCat = new Map(); idx.set(w, byCat); }
          const e = byCat.get(t.categoryId) || { last: '', count: 0 };
          e.count++;
          if (String(t.date) > e.last) e.last = String(t.date);
          byCat.set(t.categoryId, e);
        });
      });
      this._learn = { txs, key, idx };
      return idx;
    },
    // the category learnt for a word: most recent use wins, then the most uses
    _learned(state, word) {
      const byCat = this._learnIndex(state).get(word);
      if (!byCat) return null;
      const cats = state.categories || [];
      let best = null;
      byCat.forEach((e, id) => {
        if (!cats.some(c => c.id === id)) return;
        if (!best || e.last > best.last || (e.last === best.last && e.count > best.count)) best = { id, last: e.last, count: e.count };
      });
      return best && best.id;
    },

    // Q3: the 3 most likely categories of a type — the most used in the last
    // 90 days, then the defaults of that type in their list order.
    suggestCategories(type, opts) {
      const st = (opts && opts.state) || window.Store.getState();
      const today = (opts && opts.today) || window.Store._todayYMD();
      const since = this._addDays(today, -90);
      const cats = (st.categories || []).filter(c => NO_MATCH_CATS.indexOf(c.id) < 0 && c.id !== 'cat_other' &&
        (!c.typeHint || c.typeHint === 'both' || c.typeHint === type));
      const use = new Map();
      (st.transactions || []).forEach(t => {
        if (t.type === type && !t.transferRef && t.categoryId && String(t.date) >= since) use.set(t.categoryId, (use.get(t.categoryId) || 0) + 1);
      });
      // with no recent use, the everyday defaults first (Salary before Freelance)
      const rank = (c) => { const k = this.EVERYDAY.indexOf(c.id); return k < 0 ? this.EVERYDAY.length : k; };
      const order = cats.map((c, i) => ({ c, i, n: use.get(c.id) || 0 }))
        .sort((a, b) => (b.n - a.n) || (rank(a.c) - rank(b.c)) || (a.i - b.i));
      return order.slice(0, (opts && opts.limit) || 3).map(o => o.c.id);
    },

    // ---- parse ------------------------------------------------------------------
    parse(text, opts) {
      const S = window.Store;
      const st = (opts && opts.state) || S.getState();
      const lang = this.lang(opts);
      const today = (opts && opts.today) || S._todayYMD();
      const L = (key) => this._words(lang, key);
      const raw = String(text == null ? '' : text).replace(/[\r\n\t]+/g, ' ').trim();
      const draft = {
        text: raw, type: 'expense', amount: null, amounts: 0,
        accountId: null, defaultAccountId: this.defaultAccountId(st), toAccountId: null,
        categoryId: null, categoryFrom: null, guessWord: '',
        date: today, dateSaid: false, tags: [], newTags: [], note: '', repeat: null,
        issues: { multi: false, repeat: false, future: false, currency: false }
      };
      if (!raw) return draft;

      // tokens keep their original text (the note) and a folded form (matching)
      const toks = this._markMoney(this._joinThousands(raw, lang)).split(/\s+/).map(t => ({ raw: t, f: clean(t), used: false }));
      const free = (i) => i >= 0 && i < toks.length && !toks[i].used;
      const use = (i, n) => { for (let k = i; k < i + (n || 1); k++) if (toks[k]) toks[k].used = true; };
      const phrase = (i, n) => toks.slice(i, i + n).map(t => t.f).join(' ');
      const allFree = (i, n) => { for (let k = i; k < i + n; k++) if (!free(k)) return false; return true; };
      // first free run of words equal to one of the (folded) phrases
      const findPhrase = (list) => {
        const sorted = list.slice().sort((a, b) => b.split(' ').length - a.split(' ').length);
        for (let i = 0; i < toks.length; i++) {
          for (const p of sorted) {
            const n = p.split(' ').length;
            if (allFree(i, n) && phrase(i, n) === p) return { i, n, p };
          }
        }
        return null;
      };

      // 1) tags: "#friends", "tag friends" (Q8: new ones are created and named)
      const known = new Set((S.getAllUniqueTags ? S.getAllUniqueTags() : []).map(t => S.normalizeTag(t)));
      const cue = L('tagCue');
      toks.forEach((t, i) => {
        if (t.used) return;
        let name = '';
        if (/^#\S/.test(t.raw)) { name = t.raw.slice(1); use(i); }
        else if (cue.indexOf(t.f) >= 0 && free(i + 1)) { name = toks[i + 1].raw; use(i, 2); }
        if (!name) return;
        const tag = S.normalizeTag(name.replace(/[.,;:!?]+$/, ''));
        if (tag && draft.tags.indexOf(tag) < 0) {
          draft.tags.push(tag);
          if (!known.has(tag)) draft.newTags.push(tag);
        }
      });

      // 2) repeat words (A3): "every month", "monthly", "ogni mese"
      const rep = W[lang].repeat;
      const repEn = W.en.repeat;
      const everyW = [].concat(rep.every, lang === 'en' ? [] : repEn.every).map(fold);
      // own keys only: a typed "constructor" is not a repeat word
      const units = Object.assign(Object.create(null), repEn.units, rep.units);
      const repWords = Object.assign(Object.create(null), repEn.words, rep.words);
      for (let i = 0; i < toks.length && !draft.repeat; i++) {
        if (!free(i)) continue;
        if (repWords[toks[i].f]) { draft.repeat = { interval: 1, frequency: repWords[toks[i].f] }; use(i); break; }
        if (everyW.indexOf(toks[i].f) >= 0) {
          // "every month", "every 2 weeks", "tous les mois", "todos os meses"
          let j = i + 1, interval = 1;
          if (free(j) && /^(les|os|as|i|le|gli|los|las)$/.test(toks[j].f)) j++;
          if (free(j) && /^\d{1,2}$/.test(toks[j].f) && free(j + 1) && units[toks[j + 1].f]) { interval = Number(toks[j].f); j++; }
          if (free(j) && units[toks[j].f]) { draft.repeat = { interval, frequency: units[toks[j].f] }; use(i, j - i + 1); }
        }
      }
      if (draft.repeat) draft.issues.repeat = true;

      // 3) accounts — whole names first ("main bank"), then a word only one
      // account has ("revolut" for "Revolut Card")
      const accounts = (S.orderedAccounts ? S.orderedAccounts(st.accounts || []) : (st.accounts || []));
      const found = [];
      const takeName = (items, keyOf) => {
        const hits = [];
        items.forEach(item => {
          const target = squash(keyOf(item));
          if (!target) return;
          for (let n = Math.min(5, toks.length); n >= 1; n--) {
            for (let i = 0; i + n <= toks.length; i++) {
              if (!allFree(i, n)) continue;
              if (squash(toks.slice(i, i + n).map(t => t.f).join('')) === target) { hits.push({ item, i, n }); return; }
            }
          }
        });
        return hits;
      };
      takeName(accounts, a => a.name).sort((a, b) => b.n - a.n).forEach(h => {
        if (!allFree(h.i, h.n)) return;
        use(h.i, h.n); found.push({ id: h.item.id, i: h.i });
      });
      if (found.length < 2) {
        // a single distinctive word of a multi-word name, owned by one account
        toks.forEach((t, i) => {
          if (t.used || t.f.length < 4 || found.length >= 2) return;
          const owners = accounts.filter(a => fold(a.name).split(/[\s_-]+/).indexOf(t.f) >= 0);
          if (owners.length === 1 && !found.some(f => f.id === owners[0].id)) { use(i); found.push({ id: owners[0].id, i }); }
        });
      }
      found.sort((a, b) => a.i - b.i);

      // 4) transfer (Q6): two accounts, or one account and a move word
      const fromW = L('from'), toW = L('to'), moveW = L('move');
      const prevWord = (i) => { for (let k = i - 1; k >= 0; k--) { if (toks[k].f) return toks[k].f; } return ''; };
      const hasMove = toks.some(t => moveW.indexOf(t.f) >= 0);
      if (found.length >= 2 || (found.length === 1 && hasMove)) {
        draft.type = 'transfer';
        const srcIdx = found.findIndex(f => fromW.indexOf(prevWord(f.i)) >= 0);
        const dstIdx = found.findIndex((f, k) => k !== srcIdx && toW.indexOf(prevWord(f.i)) >= 0);
        let src, dst;
        if (found.length >= 2) {
          src = srcIdx >= 0 ? found[srcIdx] : (dstIdx >= 0 ? found.find((f, k) => k !== dstIdx) : found[0]);
          dst = found.find(f => f !== src && (dstIdx < 0 || f === found[dstIdx])) || found.find(f => f !== src);
        } else if (dstIdx === 0) dst = found[0];
        else src = found[0];
        draft.accountId = src ? src.id : null;
        draft.toAccountId = dst ? dst.id : null;
        const a = accounts.find(x => x.id === draft.accountId), b = accounts.find(x => x.id === draft.toAccountId);
        if (a && b && (a.currency || st.currency) !== (b.currency || st.currency)) draft.issues.currency = true;
      } else if (found.length === 1) {
        draft.accountId = found[0].id;
      }

      // 5) dates (A2): today / yesterday / weekday / "27th" / "il 27" / 27/11
      const dayBefore = findPhrase(L('dayBefore'));
      if (dayBefore) { draft.date = this._addDays(today, -2); draft.dateSaid = true; use(dayBefore.i, dayBefore.n); }
      for (const [key, n] of [['yesterday', -1], ['tomorrow', 1]]) {
        if (draft.dateSaid) break;
        const hit = findPhrase(L(key));
        if (hit) { use(hit.i, hit.n); draft.date = this._addDays(today, n); draft.dateSaid = true; }
      }
      // BUG-242: "3 days ago", "il y a 2 semaines"
      for (const l of lang === 'en' ? ['en'] : [lang, 'en']) {
        const g = AGO[l];
        for (let i = 0; i < toks.length - 1 && !draft.dateSaid; i++) {
          const n = /^\d{1,3}$/.test(toks[i].f) ? Number(toks[i].f) : (g.one.indexOf(toks[i].f) >= 0 ? 1 : 0);
          const per = g.day.indexOf(toks[i + 1].f) >= 0 ? 1 : g.week.indexOf(toks[i + 1].f) >= 0 ? 7 : 0;
          if (!n || !per || !allFree(i, 2)) continue;
          const lead = (g.before || []).find(p => { const c = p.split(' ').length; return i >= c && allFree(i - c, c) && phrase(i - c, c) === p; });
          const tail = (g.after || []).indexOf((toks[i + 2] || {}).f) >= 0 && free(i + 2);
          if (!lead && !tail) continue;
          const c = lead ? lead.split(' ').length : 0;
          use(i - c, c + 2 + (tail ? 1 : 0));
          draft.date = this._addDays(today, -n * per); draft.dateSaid = true;
        }
      }
      const todayHit = findPhrase(L('today'));
      if (todayHit) { use(todayHit.i, todayHit.n); draft.dateSaid = true; }
      if (!draft.dateSaid) {
        const wds = [W[lang].weekdays, lang === 'en' ? null : W.en.weekdays].filter(Boolean);
        for (let i = 0; i < toks.length && !draft.dateSaid; i++) {
          if (!free(i)) continue;
          const f = toks[i].f.replace(/-feira$/, '');
          for (const list of wds) {
            const wd = list.map(fold).indexOf(f);
            if (wd >= 0) {
              const nextW = L('next');
              draft.date = (free(i - 1) && nextW.indexOf(toks[i - 1].f) >= 0) || (free(i + 1) && nextW.indexOf(toks[i + 1].f) >= 0)
                ? this._addDays(this._recentWeekday(today, wd), 7) : this._recentWeekday(today, wd);
              // BUG-242: "last monday" said on a Monday is a week ago
              for (const k of [i - 1, i + 1]) {
                if (!free(k) || LAST.indexOf(toks[k].f) < 0) continue;
                use(k);
                if (draft.date === today) draft.date = this._addDays(today, -7);
                break;
              }
              draft.dateSaid = true; use(i); break;
            }
          }
        }
      }
      // BUG-242: "1 dec", "le 3 mars", "1 de diciembre", "Dec 1st"
      if (!draft.dateSaid) {
        const dayNo = (k) => { const m = free(k) ? /^(\d{1,2})(?:st|nd|rd|th|er|º|°)?$/.exec(toks[k].f) : null; const d = m ? Number(m[1]) : 0; return d >= 1 && d <= 31 ? d : 0; };
        for (let i = 0; i < toks.length && !draft.dateSaid; i++) {
          const mo = free(i) ? this._monthOf(lang, toks[i].f) : 0;
          if (!mo) continue;
          let from = i, to = i, d = 0;
          const link = free(i - 1) && /^(de|of)$/.test(toks[i - 1].f) ? 2 : 1;
          if (dayNo(i - link)) { d = dayNo(i - link); from = i - link; }
          else if (dayNo(i + 1)) { d = dayNo(i + 1); to = i + 1; }
          if (!d) continue;
          const t = this._parts(today);
          let y = 0;
          const yAt = free(to + 1) && /^(de|del)$/.test(toks[to + 1].f) ? to + 2 : to + 1;
          if (free(yAt) && /^20\d\d$/.test(toks[yAt].f) && Math.abs(Number(toks[yAt].f) - t.y) <= 1) { y = Number(toks[yAt].f); to = yAt; }
          if (free(from - 1) && (/^(on|the)$/.test(toks[from - 1].f) || (W[lang].dayAfter || []).map(fold).indexOf(toks[from - 1].f) >= 0)) from--;
          const at = (yy) => this._ymd(yy, mo, Math.min(d, this._daysIn(yy, mo)));
          draft.date = y ? at(y) : at(t.y) > today ? at(t.y - 1) : at(t.y);
          draft.dateSaid = true;
          use(from, to - from + 1);
        }
      }
      if (!draft.dateSaid) {
        const dayOf = [].concat(W[lang].dayOf || [], lang === 'en' ? [] : W.en.dayOf);
        const after = (W[lang].dayAfter || []).map(fold);
        for (let i = 0; i < toks.length && !draft.dateSaid; i++) {
          if (!free(i)) continue;
          let day = null;
          for (const re of dayOf) { const m = re.exec(toks[i].f); if (m) { day = Number(m[1]); break; } }
          if (day != null) {
            use(i);
            if (free(i - 1) && /^(on|the)$/.test(toks[i - 1].f)) use(i - 1);
            if (free(i - 2) && toks[i - 2].f === 'on') use(i - 2);
          } else if (/^\d{1,2}$/.test(toks[i].f) && free(i - 1) && after.indexOf(toks[i - 1].f) >= 0) {
            day = Number(toks[i].f); use(i - 1, 2);
          } else {
            const m = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?$/.exec(toks[i].f);
            // 1.5.0 (BUG-239): "12.5" is an amount ("12.5 taxi" was the 5th of
            // December). A dotted date needs its year, a closing dot ("12.5.")
            // or a word that says a day ("il 12.5"); a slash is always a date.
            const dotted = /^\d+\.\d{1,2}$/.test(toks[i].f);
            const said = free(i - 1) && (after.indexOf(toks[i - 1].f) >= 0 || /^(on|the)$/.test(toks[i - 1].f));
            if (m && (!dotted || said || (/^\d+\.\d\.$/.test(toks[i].raw)))) {
              const a = Number(m[1]), b = Number(m[2]);
              // the app language's order; the other one when that can't be a date ("15/11")
              const dayFirst = this._dayFirst() ? !(b > 12 && a <= 12) : (a > 12 && b <= 12);
              const d = dayFirst ? a : b, mo = dayFirst ? b : a;
              if (dotted && said) use(i - 1);
              if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
                const t = this._parts(today);
                let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : t.y;
                let ymd = this._ymd(y, mo, Math.min(d, this._daysIn(y, mo)));
                if (!m[3] && ymd > today) ymd = this._ymd(y - 1, mo, Math.min(d, this._daysIn(y - 1, mo)));
                draft.date = ymd; draft.dateSaid = true; use(i);
              }
            }
          }
          if (day != null && day >= 1 && day <= 31) { draft.date = this._recentDay(today, day); draft.dateSaid = true; }
        }
      }
      if (draft.date > today) draft.issues.future = true;

      // 6) amounts (A1): every number left; "3:20", "12,50", "€12.50", "2,400"
      const amounts = [];
      toks.forEach((t, i) => {
        if (t.used || !AMOUNT_TOKEN.test(t.raw.replace(/[.,;!?]+$/, '').replace(/^[-+−]/, ''))) return;
        const v = this._amount(t.raw);
        if (v == null) return;
        amounts.push(v); use(i);
      });
      draft.amounts = amounts.length;
      draft.amount = amounts.length ? amounts[0] : null;
      if (amounts.length > 1) draft.issues.multi = true;

      // 7) type words: "got", "ricevuto", "refund" → income
      const incomeW = L('income');
      const incomeSaid = draft.type !== 'transfer' && toks.some(t => incomeW.indexOf(t.f) >= 0);

      // 8) category (not for transfers): its name, then a word, then history
      if (draft.type !== 'transfer') {
        const cats = (st.categories || []).filter(c => NO_MATCH_CATS.indexOf(c.id) < 0);
        const named = takeName(cats, c => c.name).sort((a, b) => b.n - a.n)[0];
        if (named) {
          draft.categoryId = named.item.id; draft.categoryFrom = 'name'; use(named.i, named.n);
        } else {
          const has = (id) => cats.some(c => c.id === id);
          outer:
          for (let i = 0; i < toks.length; i++) {
            for (const id of Object.keys(CAT_WORDS)) {
              if (!has(id)) continue;
              const words = [].concat(CAT_WORDS[id][lang] || [], lang === 'en' ? [] : CAT_WORDS[id].en).map(fold);
              for (const w of words) {
                const n = w.split(' ').length;
                if (allFree(i, n) && phrase(i, n) === w) {
                  // history beats the built-in list for the same word (Q5)
                  const learnt = this._learned(st, w);
                  draft.categoryId = learnt && has(learnt) ? learnt : id;
                  draft.categoryFrom = learnt ? 'history' : 'word';
                  draft.guessWord = toks.slice(i, i + n).map(t => t.raw.replace(/[.,;:!?]+$/, '')).join(' ');
                  break outer;
                }
              }
            }
          }
          if (!draft.categoryId) {
            for (const t of toks) {
              if (t.used || t.f.length < 3) continue;
              const learnt = this._learned(st, t.f);
              if (learnt) { draft.categoryId = learnt; draft.categoryFrom = 'history'; draft.guessWord = t.raw.replace(/[.,;:!?]+$/, ''); break; }
            }
          }
        }
        const cat = draft.categoryId ? (st.categories || []).find(c => c.id === draft.categoryId) : null;
        if (incomeSaid || (cat && cat.typeHint === 'income')) draft.type = 'income';
        // a category of the other kind than the words say is dropped (the user picks)
        if (cat && cat.typeHint && cat.typeHint !== 'both' && cat.typeHint !== draft.type) {
          draft.categoryId = null; draft.categoryFrom = null; draft.guessWord = '';
        }
      }

      // 9) the note: what is left, minus the little words
      const stop = new Set([].concat(L('stop'), L('from'), L('to'), L('move'), L('income'), L('next'), L('today')));
      draft.note = toks.filter(t => !t.used && t.f && t.raw !== '¤' && !stop.has(t.f) && !/^[-–—·,.;:!?]+$/.test(t.raw))
        .map(t => t.raw.replace(/^[,.;:]+|[,.;:]+$/g, '')).filter(Boolean).join(' ');
      if (draft.note) draft.note = draft.note.charAt(0).toUpperCase() + draft.note.slice(1);
      return draft;
    },

    // one amount token → a positive number, or null. The app's own reader
    // (decimal comma per language); "3:20" is 3.20; "2,400"/"2.400" read as
    // thousands when the language's reading refuses them.
    _amount(token) {
      let s = String(token).replace(/[;!?]+$/, '').replace(/[.,]$/, '').replace(/^[-+−]/, '');
      s = s.replace(/¤/g, '').replace(/^(\d+):(\d{2})$/, '$1.$2');
      let v = window.Store.parseAmount(s);
      if (v == null || isNaN(v)) {
        const bare = s.replace(/[€$£¥]/g, '');
        if (/^\d{1,3}([.,])\d{3}(\1\d{3})*$/.test(bare)) v = Number(bare.replace(/[.,]/g, ''));
        else if (/^\d+[.,]\d{1,2}$/.test(bare)) v = Number(bare.replace(',', '.'));
        // 1.5.0 (BUG-243): "1,20,000" — thousands, then pairs (India)
        else if (/^\d{1,2}(,\d{2})+,\d{3}(\.\d{1,2})?$/.test(bare)) v = Number(bare.replace(/,/g, ''));
      }
      if (v == null || isNaN(v) || !isFinite(v)) return null;
      v = Math.abs(v);
      return v > 0 ? Math.round(v * 100) / 100 : null;
    }
  };

  window.QuickAdd = QuickAdd;
})();
