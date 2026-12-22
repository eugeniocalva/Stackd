import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.5.0 deep test: what Quick add and the Goals line misread
// (BUG-230, 231, 236, 239, 242, 243). Today is Saturday 12 December 2026.
const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'localStorage', 'crypto', content);
  fn(global.window, global.window.localStorage, global.window.crypto);
};
const boot = () => {
  const bag = { stackd_v1_homeWidgets: '[]' };
  global.window = {
    crypto: { randomUUID: () => 'uuid-' + Math.random().toString(36).slice(2) },
    localStorage: { getItem: k => (k in bag ? bag[k] : null), setItem: (k, v) => { bag[k] = String(v); }, removeItem: k => { delete bag[k]; } },
    requestAnimationFrame: (cb) => cb(),
    Router: { getParams: () => ({}), navigate: vi.fn() }
  };
  global.localStorage = global.window.localStorage;
  ['db.js', 'i18n.js', 'i18n/en.js', 'i18n/fr.js', 'i18n/it.js', 'i18n/es.js', 'i18n/pt.js', 'loan-engine.js', 'store.js', 'quick-add.js', 'goals.js'].forEach(executeFile);
  global.window.Store.init();
};

let G;
const read = (text, lang = 'en', region = '') => {
  global.window.I18n.setLang(lang);
  return G.read(text, { lang, today: '2026-12-12', region });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 12, 12, 0, 0));
  boot();
  G = global.window.Goals;
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
const qa = (text, lang = 'en') => {
  global.window.I18n.setLang(lang);
  return global.window.QuickAdd.parse(text, { lang, today: '2026-12-12' });
};
const base = (code) => global.window.Store.dispatch('SET_CURRENCY', { code, relabel: true });

describe('Quick add: a dotted number is an amount', () => {
  it.each([
    ['12.5 taxi', 'en', 12.5, '2026-12-12'],
    ['12.5 taxi 3 days ago', 'en', 12.5, '2026-12-09'],
    ['caffe 3.5', 'it', 3.5, '2026-12-12'],
    ['taxi 20 il 5.12', 'it', 20, '2026-12-05'],
    ['27/11 dinner 40', 'en', 40, '2026-11-27'],
    ['15/11 dinner 40', 'en', 40, '2026-11-15'],
    ['11/15 cena 40', 'it', 40, '2026-11-15'],
    ['05.12.2026 cena 40', 'it', 40, '2026-12-05']
  ])('%s (%s)', (text, lang, amount, date) => {
    const d = qa(text, lang);
    expect([d.amount, d.date, d.issues.multi]).toEqual([amount, date, false]);
  });
});

describe('Quick add: days ago, month names, last weekday', () => {
  it.each([
    ['lunch 12 2 weeks ago', 'en', 12, '2026-11-28'],
    ['dejeuner 12 il y a 3 jours', 'fr', 12, '2026-12-09'],
    ['pranzo 12 tre euro', 'it', 12, '2026-12-12'],
    ['pranzo 12 2 giorni fa', 'it', 12, '2026-12-10'],
    ['comida 12 hace una semana', 'es', 12, '2026-12-05'],
    ['almoco 12 há 2 dias', 'pt', 12, '2026-12-10'],
    ['dinner 40 on 1 dec', 'en', 40, '2026-12-01'],
    ['Dec 1st dinner 40', 'en', 40, '2026-12-01'],
    ['diner 40 le 3 novembre', 'fr', 40, '2026-11-03'],
    ['cena 40 1 de diciembre', 'es', 40, '2026-12-01'],
    ['dinner 40 20 dec', 'en', 40, '2025-12-20'],
    ['cena 40 sabato scorso', 'it', 40, '2026-12-05'],
    ['last monday dinner 40', 'en', 40, '2026-12-07']
  ])('%s (%s)', (text, lang, amount, date) => {
    const d = qa(text, lang);
    expect([d.amount, d.date, d.issues.multi]).toEqual([amount, date, false]);
    expect(d.note).not.toMatch(/scorso|last|ago|\bfa\b|\d/i);
  });
});

describe('Quick add: amounts in other currencies and spaced thousands', () => {
  it.each([
    ['1 200,50 loyer', 'fr', 1200.5], ['1 200 loyer', 'fr', 1200], ['rent 1 200.50', 'en', 1200.5],
    ['₹300 lunch', 'en', 300], ['₹1,20,000 car', 'en', 120000], ['CHF 20 lunch', 'en', 20], ['30 PLN lunch', 'en', 30]
  ])('%s', (text, lang, amount) => {
    const d = qa(text, lang);
    expect([d.amount, d.amounts]).toEqual([amount, 1]);
    expect(d.note).not.toMatch(/\d|₹|CHF|PLN|¤/);
  });
  it('the base currency’s own word sign, glued or not', () => {
    base('PLN');
    ['30zł lunch', '30 zł lunch', '30 pln lunch', 'zł 30 lunch'].forEach(x => {
      const d = qa(x);
      expect([x, d.amount, d.amounts, d.note]).toEqual([x, 30, 1, 'Lunch']);
    });
  });
  it('a day is never glued onto the amount', () => {
    const d = qa('il 5 200 affitto', 'it');
    expect([d.amount, d.date]).toEqual([200, '2026-12-05']);
  });
  it('two amounts are still two amounts', () => {
    expect(qa('coffee 3 lunch 12').issues.multi).toBe(true);
    expect(qa('coffee 3 lunch 12').amount).toBe(3);
  });
});

describe('Goals: the amount', () => {
  it.each([
    ['2000 for a laptop', 'en', 2000], ['2000 for a laptop by June 2027', 'en', 2000], ['laptop for 2000', 'en', 2000],
    ['2000 per un portatile', 'it', 2000], ['un ordinateur pour 2000', 'fr', 2000], ['2000 para un portátil', 'es', 2000],
    ['car by 2027', 'en', null], ['iPhone 17 for 1200', 'en', 1200], ['15 Aug 2027 trip 1500', 'en', 1500],
    ['iPhone 17', 'en', 17], ['3000zł for a trip', 'en', 3000], ['₹30000 for a trip', 'en', 30000],
    ['CHF 2000 for a bike', 'en', 2000], ['3 000 zł na rower', 'en', 3000]
  ])('%s (%s)', (text, lang, amount) => expect(read(text, lang).amount).toBe(amount));

  it('the start card’s own examples are read in every currency', () => {
    const S = global.window.Store;
    global.window.I18n.setLang('en');
    const bad = [];
    S.CURRENCY_CODES.forEach(c => {
      base(c);
      const amount = S.formatCurrency(3000, undefined, { plain: true, whole: true });
      if (read(global.window.I18n.t('goals.flow.ex1', { amount })).amount !== 3000) bad.push(c + ' ' + amount);
    });
    expect(bad).toEqual([]);
  });
  it('a month that is over is asked again', () => {
    expect(read('trip 1500 by March 2025').time.kind).toBe('none');
    expect(read('trip 1500 by March').time).toMatchObject({ kind: 'month', lastYm: '2027-03' });
  });
});
