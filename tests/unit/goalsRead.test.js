import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// 1.5.0 (GL-4, docs/goals-plan.md Phase 4): Goals.read turns one typed line
// into a goal draft, on the device. What it can't read stays empty and is asked.
// Today is 13 December 2026. The fr / it / es / pt phrasings below are the
// ones the owner reviews (docs/goals-words.md, Q8).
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
  return G.read(text, { lang, today: '2026-12-13', region });
};
const summer = ['2027-06', '2027-07', '2027-08'];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 13, 12, 0, 0));
  boot();
  G = global.window.Goals;
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('English', () => {
  it.each([
    ['€3,000 for a holiday next summer', { amount: 3000, purpose: 'holiday', name: 'Summer holiday', icon: 'plane', time: { kind: 'season', season: 'summer', options: summer } }],
    ['€1,500 for a new bike by May', { amount: 1500, purpose: 'bike', name: 'New bike', time: { kind: 'month', lastYm: '2027-05' } }],
    ['Save 2k for a laptop in 6 months', { amount: 2000, purpose: 'laptop', name: 'New laptop', time: { kind: 'month', lastYm: '2027-06' } }],
    ['800 euros for a guitar before October 2027', { amount: 800, purpose: null, name: 'Guitar', nameFrom: 'text', time: { kind: 'month', lastYm: '2027-10' } }],
    ['I want 5.000 for a wedding next year', { amount: 5000, purpose: 'wedding', name: 'Wedding', time: { kind: 'month', lastYm: '2027-12' } }],
    ['Christmas gifts 400', { amount: 400, purpose: 'gifts', name: 'Christmas gifts', icon: 'gift', time: { kind: 'month', lastYm: '2027-12' } }],
    ['€3,000 holiday', { amount: 3000, purpose: 'holiday', name: 'Holiday', time: { kind: 'none' } }],
    ['3000 for a new car by March 2028', { amount: 3000, purpose: 'car', name: 'New car', icon: 'car', time: { kind: 'month', lastYm: '2028-03' } }],
    ['3 thousand for a trip in a year', { amount: 3000, purpose: 'holiday', time: { kind: 'month', lastYm: '2027-12' } }],
    ['save for a holiday in august', { amount: null, purpose: 'holiday', time: { kind: 'month', lastYm: '2027-08' } }],
    ['€2.5k for a new phone by june', { amount: 2500, purpose: 'phone', name: 'New phone', time: { kind: 'month', lastYm: '2027-06' } }],
    ['10000 for a house deposit in 18 months', { amount: 10000, purpose: 'home', name: 'House deposit', icon: 'home', time: { kind: 'month', lastYm: '2028-06' } }],
    ['in 3 months save 900 for a sofa', { amount: 900, purpose: 'renovation', time: { kind: 'month', lastYm: '2027-03' } }],
    ['1200 for a home renovation by September', { amount: 1200, purpose: 'renovation', name: 'Home renovation', time: { kind: 'month', lastYm: '2027-09' } }],
    ['$600 for my course by Feb', { amount: 600, purpose: 'course', time: { kind: 'month', lastYm: '2027-02' } }],
    ['3 000 for the baby', { amount: 3000, purpose: 'baby', name: 'Baby' }],
    ['400 for the dentist by April', { amount: 400, purpose: null, name: 'Dentist', nameFrom: 'text', time: { kind: 'month', lastYm: '2027-04' } }],
    ['save 250 a month for a drone', { amount: 250, purpose: null, name: 'Drone' }],
    // 1.5.0 (GL-8, owner 2026-12-21): the user's own word names the goal
    ['8000 Honeymoon', { amount: 8000, purpose: 'holiday', name: 'Honeymoon', nameFrom: 'own', icon: 'plane' }],
    ['8000', { amount: 8000, purpose: null, name: null, icon: 'goal' }]
  ])('%s', (text, want) => {
    expect(read(text)).toMatchObject(want);
  });

  it('an emergency fund has no end date: the target is months of fixed costs', () => {
    ['Emergency fund', 'rainy day buffer', 'a safety net of 3 months'].forEach(t => {
      expect(read(t)).toMatchObject({ kind: 'emergency', purpose: 'emergency', name: 'Emergency fund', icon: 'umbrella', time: { kind: 'none' } });
    });
  });

  it('what it cannot read stays empty, never guessed', () => {
    expect(read('may I save for shoes')).toMatchObject({ amount: null, time: { kind: 'none' }, name: 'Shoes' }); // "may" alone is not May
    expect(read('save for a car by 2027')).toMatchObject({ amount: null, purpose: 'car' }); // a year is not an amount
    expect(read('2 bikes')).toMatchObject({ amount: null }); // a count is not an amount
    expect(read('')).toMatchObject({ amount: null, purpose: null, name: null, time: { kind: 'none' } });
  });

  it('a month already past this year means next year; the current month means next year too', () => {
    expect(read('500 for a trip by March').time.lastYm).toBe('2027-03');
    expect(read('500 for a trip by December').time.lastYm).toBe('2027-12');
  });

  it('seasons follow the hemisphere of the device region (Q7)', () => {
    expect(read('€3,000 for a holiday next summer', 'en', 'BR').time.options).toEqual(['2027-12', '2028-01', '2028-02']);
    expect(read('€3,000 for a holiday next summer', 'en', 'IT').time.options).toEqual(summer);
    expect(read('500 for a trip next winter', 'en', 'GB').time.options).toEqual(['2027-12', '2028-01', '2028-02']);
    expect(read('500 for a trip next spring').time.options).toEqual(['2027-03', '2027-04', '2027-05']);
  });
});

describe.each([
  ['fr', [
    ["3 000 € pour les vacances l'été prochain", { amount: 3000, purpose: 'holiday', name: "Vacances d'été", time: { kind: 'season', options: summer } }],
    ['1500 € pour un vélo avant mai', { amount: 1500, purpose: 'bike', name: 'Nouveau vélo', time: { kind: 'month', lastYm: '2027-05' } }],
    ['5000 pour un mariage dans 18 mois', { amount: 5000, purpose: 'wedding', name: 'Mariage', time: { kind: 'month', lastYm: '2028-06' } }],
    ['cadeaux de Noël 400', { amount: 400, purpose: 'gifts', time: { kind: 'month', lastYm: '2027-12' } }],
    ['2k pour une voiture en mars 2028', { amount: 2000, purpose: 'car', name: 'Nouvelle voiture', time: { kind: 'month', lastYm: '2028-03' } }],
    ['800 pour une guitare', { amount: 800, purpose: null, name: 'Guitare', nameFrom: 'text' }]
  ], "fonds d'urgence", "Fonds d'urgence"],
  ['it', [
    ['3.000 euro per le vacanze la prossima estate', { amount: 3000, purpose: 'holiday', name: 'Vacanza estiva', time: { kind: 'season', options: summer } }],
    ['1500 per una bici nuova entro maggio', { amount: 1500, purpose: 'bike', name: 'Bici nuova', time: { kind: 'month', lastYm: '2027-05' } }],
    ['2 mila per il matrimonio tra 18 mesi', { amount: 2000, purpose: 'wedding', name: 'Matrimonio', time: { kind: 'month', lastYm: '2028-06' } }],
    ['regali di natale 400', { amount: 400, purpose: 'gifts', name: 'Regali', time: { kind: 'month', lastYm: '2027-12' } }],
    ['10.000 per anticipo casa fra due anni', { amount: 10000, purpose: 'home', name: 'Anticipo casa', time: { kind: 'month', lastYm: '2028-12' } }],
    ['800 per una chitarra', { amount: 800, purpose: null, name: 'Chitarra', nameFrom: 'text' }]
  ], 'fondo di emergenza', 'Fondo di emergenza'],
  ['es', [
    ['3.000 € para unas vacaciones el próximo verano', { amount: 3000, purpose: 'holiday', name: 'Vacaciones de verano', time: { kind: 'season', options: summer } }],
    ['1500 para una bici antes de mayo', { amount: 1500, purpose: 'bike', name: 'Bici nueva', time: { kind: 'month', lastYm: '2027-05' } }],
    ['2 mil para la boda en 18 meses', { amount: 2000, purpose: 'wedding', name: 'Boda', time: { kind: 'month', lastYm: '2028-06' } }],
    ['regalos de navidad 400', { amount: 400, purpose: 'gifts', time: { kind: 'month', lastYm: '2027-12' } }],
    ['5000 para un coche el año que viene', { amount: 5000, purpose: 'car', name: 'Coche nuevo', time: { kind: 'month', lastYm: '2027-12' } }],
    ['800 para una guitarra', { amount: 800, purpose: null, name: 'Guitarra', nameFrom: 'text' }]
  ], 'fondo de emergencia', 'Fondo de emergencia'],
  ['pt', [
    ['3.000 € para as férias no próximo verão', { amount: 3000, purpose: 'holiday', name: 'Férias de verão', time: { kind: 'season', options: summer } }],
    ['1500 para uma bicicleta até maio', { amount: 1500, purpose: 'bike', name: 'Bicicleta nova', time: { kind: 'month', lastYm: '2027-05' } }],
    ['2 mil para o casamento daqui a 18 meses', { amount: 2000, purpose: 'wedding', name: 'Casamento', time: { kind: 'month', lastYm: '2028-06' } }],
    ['prendas de natal 400', { amount: 400, purpose: 'gifts', name: 'Prendas', time: { kind: 'month', lastYm: '2027-12' } }],
    ['5000 para um carro em março de 2028', { amount: 5000, purpose: 'car', name: 'Carro novo', time: { kind: 'month', lastYm: '2028-03' } }],
    ['800 para uma guitarra', { amount: 800, purpose: null, name: 'Guitarra', nameFrom: 'text' }]
  ], 'fundo de emergência', 'Fundo de emergência']
])('%s', (lang, cases, emergencyText, emergencyName) => {
  it.each(cases)('%s', (text, want) => {
    expect(read(text, lang)).toMatchObject(want);
  });
  it('emergency fund', () => {
    expect(read(emergencyText, lang)).toMatchObject({ kind: 'emergency', name: emergencyName });
  });
  it('English is read too (people mix)', () => {
    expect(read('€3,000 for a holiday next summer', lang)).toMatchObject({ amount: 3000, purpose: 'holiday', time: { kind: 'season' } });
  });
});

// 1.5.0 (GL-5b): the example lines the new-goal flow offers must read whole in
// every language: an amount, a purpose and a time, for every main currency.
describe('the flow\'s own example lines', () => {
  const langs = ['en', 'fr', 'it', 'es', 'pt'];
  it.each(langs.flatMap(l => ['EUR', 'USD', 'GBP'].map(c => [l, c])))('%s with %s', (lang, ccy) => {
    global.window.I18n.setLang(lang);
    const S = global.window.Store;
    S.dispatch('SET_LANGUAGE', lang);
    S.dispatch('SET_CURRENCY', ccy);
    const amount = S.formatCurrency(3000, ccy, { plain: true, whole: true });
    const want = { ex1: 'holiday', ex2: 'laptop', ex3: 'car' };
    Object.entries(want).forEach(([k, purpose]) => {
      const line = global.window.I18n.t('goals.flow.' + k, { amount });
      const r = read(line, lang);
      expect([line, r.amount]).toEqual([line, 3000]);
      expect([line, r.purpose]).toEqual([line, purpose]);
      expect([line, r.time.kind === 'none']).toEqual([line, false]);
    });
  });
});
