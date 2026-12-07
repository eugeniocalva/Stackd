// @vitest-environment jsdom
// 1.4.0 (KB-1/KB-2, docs/keyboard-plan.md) — the keyboard stays out of the
// way: any sheet that appears closes the keyboard of a field outside it, and
// on a touch screen a tap outside any control or a scroll closes it.
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const load = () => {
  const content = readFileSync(resolve(__dirname, '../../src/utils/keyboard.js'), 'utf8');
  new Function('window', 'document', content)(window, document);
};
const flush = () => new Promise(r => setTimeout(r, 0));
const touch = (type, el, x, y) => {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  const pt = { clientX: x, clientY: y, target: el };
  Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [pt] });
  el.dispatchEvent(ev);
};

describe('KeyboardManager: out of the way (KB)', () => {
  let KM;
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="app"><main id="router-view">
        <div class="amount-input-group"><input id="amt" type="text" inputmode="decimal"></div>
        <p id="plain">text</p>
        <button id="btn">Save</button>
        <input id="chk" type="checkbox">
        <input id="day" type="date">
      </main></div>
      <div id="modal-container"></div>`;
    load();
    KM = window.KeyboardManager;
    KM.init();
  });

  it('knows which fields raise a keyboard', () => {
    expect(KM._isTextField(document.getElementById('amt'))).toBe(true);
    expect(KM._isTextField(document.getElementById('chk'))).toBe(false);
    expect(KM._isTextField(document.getElementById('day'))).toBe(false);
    expect(KM._isTextField(document.getElementById('btn'))).toBe(false);
  });

  it('a sheet appearing in #modal-container closes the keyboard of a field outside it', async () => {
    const amt = document.getElementById('amt');
    amt.focus();
    const sheet = document.createElement('div');
    sheet.className = 'modal-backdrop open';
    sheet.innerHTML = '<div class="modal-content">Categories</div>';
    document.getElementById('modal-container').appendChild(sheet);
    await flush();
    expect(document.activeElement).not.toBe(amt);
  });

  it('a sheet that focuses its own field keeps it', async () => {
    const sheet = document.createElement('div');
    sheet.className = 'modal-backdrop open';
    sheet.innerHTML = '<input id="own" type="text">';
    document.getElementById('modal-container').appendChild(sheet);
    document.getElementById('own').focus();
    await flush();
    expect(document.activeElement.id).toBe('own');
  });

  it('a sheet already in the page turning .open closes it too', async () => {
    const sheet = document.createElement('div');
    sheet.className = 'modal-backdrop';
    document.getElementById('modal-container').appendChild(sheet);
    await flush();
    const amt = document.getElementById('amt');
    amt.focus();
    sheet.classList.add('open');
    await flush();
    expect(document.activeElement).not.toBe(amt);
  });

  it('a touch tap outside any control closes it; a tap on a control or the amount area does not', () => {
    const amt = document.getElementById('amt');
    amt.focus();
    const btn = document.getElementById('btn');
    touch('touchstart', btn, 10, 10); touch('touchend', btn, 10, 10);
    expect(document.activeElement).toBe(amt);
    const group = document.querySelector('.amount-input-group');
    touch('touchstart', group, 10, 10); touch('touchend', group, 10, 10);
    expect(document.activeElement).toBe(amt);
    const plain = document.getElementById('plain');
    touch('touchstart', plain, 10, 10); touch('touchend', plain, 10, 10);
    expect(document.activeElement).not.toBe(amt);
  });

  it('a drag of more than 12 px starting outside the field closes it, even over a button', () => {
    const amt = document.getElementById('amt');
    amt.focus();
    const btn = document.getElementById('btn');
    touch('touchstart', btn, 10, 10);
    touch('touchmove', btn, 10, 18);
    expect(document.activeElement).toBe(amt);
    touch('touchmove', btn, 10, 40);
    expect(document.activeElement).not.toBe(amt);
  });

  it('a touch on the focused field itself never closes it', () => {
    const amt = document.getElementById('amt');
    amt.focus();
    touch('touchstart', amt, 10, 10); touch('touchmove', amt, 60, 10); touch('touchend', amt, 60, 10);
    expect(document.activeElement).toBe(amt);
  });
});
