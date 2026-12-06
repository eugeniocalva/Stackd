import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.4.0 (QA-1, QA-2): the Quick add understanding engine (docs/quick-add-plan.md).
// One typed line → a draft; the store is read, never written.
const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};

const TODAY = '2026-12-06'; // a Sunday
const S = () => global.window.Store;
const Q = () => global.window.QuickAdd;
const acc = (name) => S().getState().accounts.find(a => a.name === name).id;
const parse = (text, lang) => {
  if (lang) S().dispatch('SET_LANGUAGE', lang);
  return Q().parse(text, { today: TODAY });
};

beforeEach(() => {
  global.window = {
    crypto: { randomUUID: () => 'uuid-' + Math.random().toString(36).slice(2) },
    localStorage: {
      getItem: vi.fn((k) => (k === 'stackd_v1_currency' ? JSON.stringify('EUR') : k === 'stackd_v1_homeWidgets' ? '[]' : null)),
      setItem: vi.fn(),
      removeItem: vi.fn()
    },
    requestAnimationFrame: (cb) => cb()
  };
  global.localStorage = global.window.localStorage;
  executeFile('db.js');
  executeFile('i18n.js');
  ['en', 'fr', 'it', 'es', 'pt'].forEach(l => executeFile('i18n/' + l + '.js'));
  executeFile('loan-engine.js');
  executeFile('store.js');
  executeFile('quick-add.js');
  S().init();
  const add = (name, currency) => S().dispatch('ADD_ACCOUNT', { name, type: 'Bank', icon: 'landmark', openingBalance: 100, openingDate: '2026-01-01', currency: currency || 'EUR' });
  add('Main Bank'); add('Revolut'); add('Cash'); add('Savings'); add('US Card', 'USD');
  S().dispatch('SET_DEFAULT_ACCOUNT', acc('Main Bank'));
  if (S().getState().defaultAccountId !== acc('Main Bank')) S().getState().defaultAccountId = acc('Main Bank');
});

describe('QuickAdd.parse — English', () => {
  it('reads the basic line in any order, with or without little words', () => {
    for (const t of ['12.50 groceries revolut', '12.50 for groceries with Revolut', 'Revolut groceries 12,50', 'add 12.50 Groceries to REVOLUT']) {
      const d = parse(t);
      expect(d.type).toBe('expense');
      expect(d.amount).toBe(12.5);
      expect(d.accountId).toBe(acc('Revolut'));
      expect(d.categoryId).toBe('cat_groceries');
      expect(d.categoryFrom).toBe('name');
      expect(d.note).toBe('');
      expect(d.date).toBe(TODAY);
      expect(d.issues).toEqual({ multi: false, repeat: false, future: false, currency: false });
    }
  });

  it('guesses a category from a word and keeps the word as the note', () => {
    const d = parse('coffee 3.20 cash');
    expect(d.categoryId).toBe('cat_dining');
    expect(d.categoryFrom).toBe('word');
    expect(d.guessWord).toBe('coffee');
    expect(d.note).toBe('Coffee');
    expect(d.accountId).toBe(acc('Cash'));
  });

  it('reads amounts in every shape', () => {
    expect(parse('Paid 3:20 for coffee with cash').amount).toBe(3.2);
    expect(parse('€12.50 lunch').amount).toBe(12.5);
    expect(parse('lunch 12€').amount).toBe(12);
    expect(parse('salary 2,400').amount).toBe(2400);
    expect(parse('lunch 12,5').amount).toBe(12.5);
    expect(parse('lunch -12').amount).toBe(12);
    expect(parse('lunch').amount).toBe(null);
  });

  it('names no account → the Default account is offered, the draft names none', () => {
    const d = parse('lunch 12');
    expect(d.accountId).toBe(null);
    expect(d.defaultAccountId).toBe(acc('Main Bank'));
  });

  it('income from its category or from words', () => {
    const s = parse('salary 2,400 main bank 27th');
    expect(s.type).toBe('income');
    expect(s.categoryId).toBe('cat_salary');
    expect(s.accountId).toBe(acc('Main Bank'));
    expect(s.date).toBe('2026-11-27');
    const g = parse('got 50 from mum');
    expect(g.type).toBe('income');
    expect(g.categoryId).toBe(null);
    expect(g.note).toBe('Mum');
  });

  it('transfers: two accounts, direction from the little words', () => {
    let d = parse('200 from main bank to savings');
    expect([d.type, d.accountId, d.toAccountId, d.amount]).toEqual(['transfer', acc('Main Bank'), acc('Savings'), 200]);
    d = parse('moved 100 to savings from revolut');
    expect([d.accountId, d.toAccountId]).toEqual([acc('Revolut'), acc('Savings')]);
    d = parse('transfer 50 cash revolut');
    expect([d.type, d.accountId, d.toAccountId]).toEqual(['transfer', acc('Cash'), acc('Revolut')]);
    expect(d.categoryId).toBe(null);
  });

  it('a transfer with one account and a move word leaves the other side open', () => {
    const d = parse('move 100 to savings');
    expect(d.type).toBe('transfer');
    expect(d.toAccountId).toBe(acc('Savings'));
    expect(d.accountId).toBe(null);
  });

  it('dates: yesterday, weekday, the Nth, d/m; tags, new and known', () => {
    const d = parse('dinner 80 yesterday #friends');
    expect(d.date).toBe('2026-12-05');
    expect(d.tags).toEqual(['friends']);
    expect(d.newTags).toEqual(['friends']);
    expect(parse('lunch 12 monday').date).toBe('2026-11-30');
    expect(parse('lunch 12 on the 2nd').date).toBe('2026-12-02');
    expect(parse('lunch 12 the day before yesterday').date).toBe('2026-12-04');
    expect(parse('lunch 12 today').dateSaid).toBe(true);
    S().dispatch('ADD_TRANSACTION', { type: 'expense', amount: 5, accountId: acc('Cash'), categoryId: 'cat_dining', date: '2026-12-01', tags: ['work'] });
    const k = parse('lunch 12 tag work #holiday');
    expect(k.tags).toEqual(['work', 'holiday']);
    expect(k.newTags).toEqual(['holiday']);
  });

  it('A1–A4: two amounts, repeat words, future dates, currencies', () => {
    const m = parse('coffee 3 and lunch 12');
    expect(m.issues.multi).toBe(true);
    expect(m.amount).toBe(3);
    const r = parse('rent 900 every month');
    expect(r.issues.repeat).toBe(true);
    expect(r.repeat).toEqual({ interval: 1, frequency: 'months' });
    expect(r.categoryId).toBe('cat_rent');
    expect(parse('gym 30 every 2 weeks').repeat).toEqual({ interval: 2, frequency: 'weeks' });
    expect(parse('netflix 12 monthly').repeat).toEqual({ interval: 1, frequency: 'months' });
    const f = parse('taxi 20 tomorrow');
    expect(f.issues.future).toBe(true);
    expect(f.date).toBe('2026-12-07');
    const c = parse('50 from us card to savings');
    expect(c.issues.currency).toBe(true);
  });

  it('words that are object built-ins are never repeat words', () => {
    for (const t of ['lunch 12 constructor', 'lunch 12 every constructor', 'lunch 12 __proto__', 'lunch 12 toString']) {
      const d = parse(t);
      expect(d.repeat).toBe(null);
      expect(d.issues.repeat).toBe(false);
    }
  });

  it('learns categories from the history; the most recent use wins', () => {
    S().dispatch('ADD_TRANSACTION', { type: 'expense', amount: 4, accountId: acc('Cash'), categoryId: 'cat_dining', date: '2026-11-01', comment: 'Starbucks latte' });
    const d = parse('starbucks 4.50');
    expect(d.categoryId).toBe('cat_dining');
    expect(d.categoryFrom).toBe('history');
    expect(d.guessWord).toBe('starbucks');
    // the user files coffee under Groceries: history beats the built-in list
    S().dispatch('ADD_TRANSACTION', { type: 'expense', amount: 9, accountId: acc('Cash'), categoryId: 'cat_groceries', date: '2026-12-01', comment: 'coffee beans' });
    const c = parse('coffee 3');
    expect(c.categoryId).toBe('cat_groceries');
    expect(c.categoryFrom).toBe('history');
  });

  it('matches names ignoring case, spaces, accents and _', () => {
    S().dispatch('ADD_CATEGORY', { name: 'Car_Insurance', icon: 'car', typeHint: 'expense' });
    const d = parse('car insurance 300');
    expect(S().getState().categories.find(c => c.id === d.categoryId).name).toBe('Car_Insurance');
    expect(parse('MAINBANK 5 lunch').accountId).toBe(acc('Main Bank'));
  });

  it('suggests the 3 most used categories of a type', () => {
    ['2026-12-01', '2026-12-02'].forEach(date => S().dispatch('ADD_TRANSACTION', { type: 'expense', amount: 5, accountId: acc('Cash'), categoryId: 'cat_transport', date }));
    const s = Q().suggestCategories('expense', { today: TODAY });
    expect(s.length).toBe(3);
    expect(s[0]).toBe('cat_transport');
    expect(Q().suggestCategories('income', { today: TODAY }).every(id => ['cat_salary', 'cat_freelance', 'cat_investments', 'cat_other'].indexOf(id) >= 0 || S().getState().categories.find(c => c.id === id).typeHint !== 'expense')).toBe(true);
  });
});

describe('QuickAdd.parse — the other four languages (Q7)', () => {
  it('Italian', () => {
    let d = parse('spesa 12,50 revolut', 'it');
    expect([d.amount, d.categoryId, d.accountId]).toEqual([12.5, 'cat_groceries', acc('Revolut')]);
    d = parse('cena 80 ieri #amici', 'it');
    expect([d.categoryId, d.date, d.tags[0]]).toEqual(['cat_dining', '2026-12-05', 'amici']);
    d = parse('stipendio 2.400 main bank il 27', 'it');
    expect([d.type, d.amount, d.date]).toEqual(['income', 2400, '2026-11-27']);
    d = parse('sposta 200 da main bank a savings', 'it');
    expect([d.type, d.accountId, d.toAccountId]).toEqual(['transfer', acc('Main Bank'), acc('Savings')]);
    d = parse('affitto 900 ogni mese', 'it');
    expect([d.categoryId, d.repeat && d.repeat.frequency]).toEqual(['cat_rent', 'months']);
    d = parse('ricevuto 50 dalla mamma', 'it');
    expect([d.type, d.note]).toEqual(['income', 'Mamma']);
  });

  it('Portuguese', () => {
    let d = parse('almoço 12 ontem', 'pt');
    expect([d.categoryId, d.date, d.note]).toEqual(['cat_dining', '2026-12-05', 'Almoço']);
    d = parse('recebi 50 da mãe', 'pt');
    expect([d.type, d.note]).toEqual(['income', 'Mãe']);
    d = parse('renda 900 todos os meses', 'pt');
    expect([d.categoryId, d.repeat && d.repeat.frequency]).toEqual(['cat_rent', 'months']);
    expect(parse('café 2,10 segunda-feira', 'pt').date).toBe('2026-11-30');
  });

  it('French', () => {
    let d = parse('courses 45,30 hier', 'fr');
    expect([d.categoryId, d.amount, d.date]).toEqual(['cat_groceries', 45.3, '2026-12-05']);
    d = parse('loyer 900 chaque mois', 'fr');
    expect([d.categoryId, d.repeat && d.repeat.frequency]).toEqual(['cat_rent', 'months']);
    d = parse('vire 100 de revolut à savings', 'fr');
    expect([d.type, d.accountId, d.toAccountId]).toEqual(['transfer', acc('Revolut'), acc('Savings')]);
    expect(parse('déjeuner 15 le 3', 'fr').date).toBe('2026-12-03');
  });

  it('Spanish', () => {
    let d = parse('gasolina 40 ayer', 'es');
    expect([d.categoryId, d.date]).toEqual(['cat_transport', '2026-12-05']);
    expect(parse('cena 30 el 2', 'es').date).toBe('2026-12-02');
    d = parse('alquiler 900 cada mes', 'es');
    expect([d.categoryId, d.repeat && d.repeat.frequency]).toEqual(['cat_rent', 'months']);
    d = parse('pasa 50 de cash a revolut', 'es');
    expect([d.type, d.accountId, d.toAccountId]).toEqual(['transfer', acc('Cash'), acc('Revolut')]);
  });
});
