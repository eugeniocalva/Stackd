// @vitest-environment jsdom
// 1.4.0 (MP-2, docs/money-pad-plan.md) — Components.MoneyPad: the calculator
// pad that replaces the phone's keyboard on money fields.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  new Function('window', 'document', 'localStorage', 'crypto', content)(window, document, window.localStorage, window.crypto);
};
const $ = (s) => document.querySelector(s);
const tick = () => new Promise(r => setTimeout(r, 0));
const P = () => window.Components.MoneyPad;
const keys = (...ks) => ks.forEach(k => P().press(k));

describe('Components.MoneyPad (MP-2)', () => {
  let field;
  beforeEach(() => {
    document.body.innerHTML = '<div id="modal-container"></div><main><div class="amount-input-group"><input id="amt" type="text" data-moneypad inputmode="decimal"></div><button id="other">x</button></main>';
    window.localStorage.clear();
    window.localStorage.setItem('stackd_v1_homeWidgets', '[]');
    window.StackdHydrateIcons = vi.fn();
    window.__STACKD_MONEYPAD__ = true;
    ['db.js', 'i18n.js', 'i18n/en.js', 'i18n/it.js', 'loan-engine.js', 'store.js', 'components.js'].forEach(executeFile);
    window.Store.init();
    P()._wired = false; P()._el = null; P()._field = null;
    P().init();
    field = $('#amt');
    field.focus();
  });

  it('focus opens the pad instead of the keyboard', () => {
    expect(P().isOpen()).toBe(true);
    expect(field.getAttribute('inputmode')).toBe('none');
    expect(document.body.classList.contains('moneypad-open')).toBe(true);
    expect($('#money-pad [data-k="dec"]').textContent).toBe('.');
    expect($('#money-pad').getAttribute('aria-label')).toBe('Calculator keypad');
  });

  it('types a sum with a live result; = puts it in and stays; ✓ closes and restores the keyboard mode', () => {
    keys('1', '2', 'dec', '5', '+', '8', '×', '2');
    expect(field.value).toBe('12.5 + 8 × 2');
    expect($('.amount-input-group + .mp-result').textContent).toBe('= 28.50');
    expect($('[data-k="enter"]').textContent).toBe('=');
    P().press('enter');
    expect(field.value).toBe('28.50');
    expect(P().isOpen()).toBe(true);
    expect($('[data-k="enter"]').textContent).toBe('✓');
    P().press('enter');
    expect(P().isOpen()).toBe(false);
    expect(field.getAttribute('inputmode')).toBe('decimal');
  });

  it('a second operator replaces the first; a minus after one starts a negative number', () => {
    keys('1', '2', '+', '×');
    expect(field.value).toBe('12 × ');
    keys('−', '3');
    expect(field.value).toBe('12 × −3');
    expect(window.Store.parseMoneyInput(field.value)).toBe(-36);
  });

  it('operators need a number; ) needs an open (; one decimal separator per number', () => {
    keys('+', '×', ')');
    expect(field.value).toBe('');
    keys('(', '2', 'dec', '5', 'dec', '+', '1', ')', '×', '2');
    expect(field.value).toBe('(2.5 + 1) × 2');
    expect(window.Store.parseMoneyInput(field.value)).toBe(7);
  });

  it('the drawn caret is placed again when the sum font switches on and off', () => {
    const sync = vi.fn();
    field._amountCaret = { sync };
    keys('8');
    expect(sync).not.toHaveBeenCalled();
    keys('+');
    expect(field.classList.contains('is-sum')).toBe(true);
    expect(sync).toHaveBeenCalledTimes(1);
    keys('2');
    expect(sync).toHaveBeenCalledTimes(1);
    P().press('enter');
    expect(field.classList.contains('is-sum')).toBe(false);
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('⌫ removes an operator with its spaces; AC empties', () => {
    keys('9', '+');
    P().press('back');
    expect(field.value).toBe('9');
    P().press('clear');
    expect(field.value).toBe('');
  });

  it('÷ 0 shows the error and = does nothing', () => {
    keys('8', '÷', '0');
    const line = $('.mp-result');
    expect(line.textContent).toBe("Can't divide by 0");
    expect(line.classList.contains('is-error')).toBe(true);
    expect(document.querySelector('[data-k="enter"]').textContent).toBe('=');
    P().press('enter');
    expect(field.value).toBe('8 ÷ 0');
  });

  it('leaving the field puts the result in', async () => {
    keys('4', '+', '6');
    $('#other').focus();
    await tick();
    expect(field.value).toBe('10');
    expect(P().isOpen()).toBe(false);
  });

  it('Italian: the decimal key is a comma and the result reads back', () => {
    P().close();
    window.Store.dispatch('SET_LANGUAGE', 'it');
    field.focus();
    expect($('#money-pad [data-k="dec"]').textContent).toBe(',');
    keys('1', '2', 'dec', '5', '+', '1');
    expect(field.value).toBe('12,5 + 1');
    P().press('enter');
    expect(field.value).toBe('13,50');
    expect(window.Store.parseMoneyInput(field.value)).toBe(13.5);
  });

  it('on a computer there is no pad, but the live result still shows', () => {
    P().close();
    window.__STACKD_MONEYPAD__ = false;
    field.focus();
    expect(P().isOpen()).toBe(false);
    field.value = '3 * 4';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect($('.mp-result').textContent).toBe('= 12');
  });
});
