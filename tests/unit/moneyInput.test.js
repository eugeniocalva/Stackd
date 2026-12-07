// @vitest-environment jsdom
// 1.4.0 (MP-1, docs/money-pad-plan.md) — Store.evalMoneyInput / parseMoneyInput:
// a typed amount may be a sum.
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  new Function('window', 'document', 'localStorage', 'crypto', content)(window, document, window.localStorage, window.crypto);
};
const S = () => window.Store;
const ev = (t) => S().evalMoneyInput(t);
const pm = (t) => S().parseMoneyInput(t);

describe('Store.parseMoneyInput (MP-1)', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="modal-container"></div>';
    window.localStorage.clear();
    window.localStorage.setItem('stackd_v1_homeWidgets', '[]');
    ['db.js', 'i18n.js', 'i18n/en.js', 'i18n/it.js', 'loan-engine.js', 'store.js'].forEach(executeFile);
    S().init();
  });

  it('a plain number reads exactly as parseAmount', () => {
    ['12.50', '1,234.56', '-5', '- 5', '€ 12', '', '  ', 'abc', '0'].forEach(t => {
      const a = S().parseAmount(t);
      const b = pm(t);
      if (Number.isNaN(a)) expect(Number.isNaN(b)).toBe(true); else expect(b).toBe(a);
    });
    expect(ev('12.50').isSum).toBe(false);
    expect(ev('').value).toBeNull();
  });

  it('sums with × ÷ before + −, and parentheses', () => {
    expect(pm('12.50 + 8 × 2')).toBe(28.5);
    expect(pm('(12 + 8) × 2')).toBe(40);
    expect(pm('100 − 15 ÷ 3')).toBe(95);
    expect(pm('10 / 4')).toBe(2.5);
    expect(pm('3*3+1')).toBe(10);
    expect(pm('10 / 3')).toBe(3.33); // rounded to cents
    expect(ev('12 + 8').isSum).toBe(true);
  });

  it('a minus at the start or after ( negates', () => {
    expect(pm('-50 + 20')).toBe(-30);
    expect(pm('2 × (-3)')).toBe(-6);
    expect(pm('-(10 + 5)')).toBe(-15);
  });

  it('a trailing operator is ignored and missing ) are closed', () => {
    expect(pm('12 +')).toBe(12);
    expect(pm('12 + 3 ×')).toBe(15);
    expect(pm('(12 + 8')).toBe(20);
    expect(pm('2 × (3 + (1')).toBe(8);
  });

  it('÷ 0 and broken sums are errors', () => {
    expect(ev('12 ÷ 0').error).toBe('div0');
    expect(Number.isNaN(pm('12 ÷ 0'))).toBe(true);
    expect(ev('12 + × 3').error).toBe('invalid');
    expect(ev('12 + abc').error).toBe('invalid');
    expect(ev('12 )').error).toBe('invalid');
    expect(ev('() 3').error).toBe('invalid');
  });

  it('each number follows the app language: Italian decimal comma and grouping', () => {
    S().dispatch('SET_LANGUAGE', 'it');
    expect(pm('12,50 + 8 × 2')).toBe(28.5);
    expect(pm('1.234,56 + 0,44')).toBe(1235);
  });
});
