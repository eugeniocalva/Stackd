// @vitest-environment jsdom
// 1.4.0 (TP-1…TP-4, docs/tag-picker-plan.md) — the Tag picker's New tag box
// and its long-press menu: Edit, Remove from {category}, Delete. Everything
// the menu changes is saved silently (the form under the picker keeps its
// fields) and reported through onTagsManaged.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const executeFile = (path) => {
  const content = readFileSync(resolve(__dirname, '../../src', path), 'utf8');
  const fn = new Function('window', 'document', 'localStorage', 'crypto', content);
  fn(window, document, window.localStorage, window.crypto);
};

const S = () => window.Store;
const C = () => window.Components;
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const tick = () => new Promise(r => setTimeout(r, 0));
const rowTags = (sectionId) => $$(`#${sectionId} .tps-row`).map(r => r.dataset.tag);
const row = (tag) => $(`#tag-picker-sheet .tps-row[data-tag="${tag}"]`);
const menuFor = (tag) => row(tag).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
const menuItems = () => $$('.tps-menu .tps-menu-item').map(b => b.dataset.act);
const act = (k) => $(`.tps-menu-item[data-act="${k}"]`).click();
const type = (sel, text) => { const el = $(sel); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); };
const txs = () => S().getState().transactions.filter(t => t.type !== 'opening_balance');

let accId;
const addTx = (over) => S().dispatch('ADD_TRANSACTION', {
  type: 'expense', amount: 5, accountId: accId, categoryId: 'cat_groceries', date: '2026-10-02', tags: [], ...over
});

describe('Tag picker: create and manage (TP)', () => {
  let onApply;
  let managed;
  let seen;
  const open = (over = {}) => C().TagPickerSheet.show({ selectedTags: ['milk'], categoryId: 'cat_groceries', onApply, onTagsManaged: managed, ...over });

  beforeEach(() => {
    document.body.innerHTML = '<div id="modal-container"></div><main id="router-view"></main>';
    window.localStorage.clear();
    window.localStorage.setItem('stackd_v1_homeWidgets', '[]');
    if (!window.crypto || !window.crypto.randomUUID) {
      let n = 0;
      Object.defineProperty(window, 'crypto', { value: { randomUUID: () => 'uuid-' + (++n) }, writable: true, configurable: true });
    }
    window.StackdHydrateIcons = vi.fn();
    ['db.js', 'i18n.js', 'i18n/en.js', 'loan-engine.js', 'store.js', 'components.js'].forEach(executeFile);
    S().init();
    S().dispatch('ADD_ACCOUNT', { name: 'Main', openingBalance: 0, openingDate: '2026-01-01' });
    accId = S().getState().accounts[0].id;
    addTx({ categoryId: 'cat_groceries', tags: ['milk', 'bread'] });
    addTx({ categoryId: 'cat_dining', tags: ['pizza', 'bread'] });
    S().dispatch('LINK_TAG', { tag: 'apples', categoryId: 'cat_groceries' });
    onApply = vi.fn();
    managed = vi.fn();
    seen = vi.fn();
  });

  describe('New tag box (TP-2)', () => {
    it('+ with an empty search opens an empty box; Save stays off until a name; Cancel adds nothing', () => {
      open();
      $('#tps-add').click();
      expect($('.tps-layer--box')).toBeTruthy();
      expect($('#tps-new-name').value).toBe('');
      expect($('#tps-new-save').disabled).toBe(true);
      type('#tps-new-name', 'x');
      expect($('#tps-new-save').disabled).toBe(false);
      $('#tps-new-cancel').click();
      expect($('.tps-layer')).toBeNull();
      expect(row('x')).toBeNull();
    });

    it('Back closes the box first and leaves the picker open', () => {
      open();
      $('#tps-add').click();
      expect(C().dismissTopSheet()).toBe(true);
      expect($('.tps-layer')).toBeNull();
      expect($('#tag-picker-sheet').classList.contains('open')).toBe(true);
    });

    it('Enter saves; an existing name ticks that tag and is not marked new', () => {
      open({ selectedTags: [] });
      $('#tps-add').click();
      type('#tps-new-name', 'PIZZA');
      $('#tps-new-name').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect($('.tps-layer')).toBeNull();
      expect(row('pizza').getAttribute('aria-checked')).toBe('true');
      expect(row('pizza').querySelector('.tps-row-new')).toBeNull();
    });

    it('an install with no tags shows the first-tag hint', () => {
      S().dispatch('DELETE_TAG', { tag: 'apples' });
      S().dispatch('DELETE_TAG', { tag: 'milk', fromTransactions: true });
      S().dispatch('DELETE_TAG', { tag: 'bread', fromTransactions: true });
      S().dispatch('DELETE_TAG', { tag: 'pizza', fromTransactions: true });
      open({ selectedTags: [] });
      expect($('#tps-empty').textContent).toBe('No tags yet. Tap + to create your first tag.');
    });
  });

  describe('long-press menu (TP-3)', () => {
    it('a row in the category offers Edit, Remove and Delete; a row in All tags no Remove', () => {
      open();
      menuFor('milk');
      expect(menuItems()).toEqual(['edit', 'remove', 'delete']);
      expect($('.tps-menu-item[data-act="remove"]').textContent).toContain('Remove from Groceries');
      expect(row('milk').classList.contains('is-pressed')).toBe(true);
      expect($('.tps-row-ghost')).toBeTruthy();
      expect(C().dismissTopSheet()).toBe(true); // Back closes the menu, not the picker
      expect($('.tps-menu')).toBeNull();
      expect(row('milk').classList.contains('is-pressed')).toBe(false);
      menuFor('pizza');
      expect(menuItems()).toEqual(['edit', 'delete']);
    });

    it('a 450 ms press opens it and swallows the click that follows; a move cancels it', () => {
      vi.useFakeTimers();
      try {
        open();
        const r = row('pizza');
        r.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }));
        r.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 10, clientY: 40 }));
        vi.advanceTimersByTime(500);
        expect($('.tps-menu')).toBeNull();
        r.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }));
        vi.advanceTimersByTime(460);
        expect($('.tps-menu')).toBeTruthy();
        r.click(); // the release
        expect(row('pizza').getAttribute('aria-checked')).toBe('false');
      } finally { vi.useRealTimers(); }
    });

    it('a tag created in the picker (not saved yet) has no menu', () => {
      open();
      const s = $('#tps-search'); s.value = 'fresh'; s.dispatchEvent(new Event('input', { bubbles: true }));
      $('#tps-create').click();
      menuFor('fresh');
      expect($('.tps-menu')).toBeNull();
    });
  });

  describe('actions (TP-4), all silent', () => {
    it('Delete asks, then removes the tag from its rows and the picker; the form hears it', async () => {
      open({ selectedTags: ['bread', 'milk'] });
      await tick();
      S().subscribe(seen);
      menuFor('bread');
      act('delete');
      expect($('#tps-del-title').textContent).toBe('Delete #bread?');
      expect($('#tps-del-body').textContent).toBe('It is removed from 2 transactions. The transactions stay.');
      $('#tps-del-yes').click();
      expect(txs().every(t => !t.tags.includes('bread'))).toBe(true);
      expect(row('bread')).toBeNull();
      expect($$('#tps-selected .tps-chip').map(c => c.dataset.tag)).toEqual(['milk']);
      expect(managed).toHaveBeenCalledWith({ bread: null });
      await tick();
      expect(seen).not.toHaveBeenCalled();
    });

    it('Remove with no row in the category just unlinks: the tag moves to All tags', () => {
      open();
      menuFor('apples');
      act('remove');
      expect($('#tag-edit-sheet')).toBeNull();
      expect(rowTags('tps-section-all')).toContain('apples');
      expect(S().getState().tagLinks.apples).toEqual([]);
    });

    it('Remove with rows asks: lose the tag (default) or move them; no "keep" choice', async () => {
      open();
      await tick();
      S().subscribe(seen);
      menuFor('milk');
      act('remove');
      const sheet = $('#tag-edit-sheet');
      expect(sheet).toBeTruthy();
      expect($('#tes-title').textContent).toBe('Remove #milk from Groceries?');
      expect($$('input[data-mode]').map(i => i.dataset.mode)).toEqual(['untag', 'move']);
      expect($('input[data-mode="untag"]').checked).toBe(true);
      $('#tes-confirm').click();
      expect(txs().find(t => t.categoryId === 'cat_groceries').tags).toEqual(['bread']);
      expect(rowTags('tps-section-category')).not.toContain('milk');
      expect(managed).toHaveBeenCalledWith({ milk: 'milk' });
      await tick();
      expect(seen).not.toHaveBeenCalled();
    });

    it('Remove → Move sends the rows to another expense category', () => {
      open();
      menuFor('milk');
      act('remove');
      const mv = $('input[data-mode="move"]');
      mv.checked = true;
      mv.dispatchEvent(new Event('change', { bubbles: true }));
      const sel = $('select[data-move]');
      expect(Array.from(sel.options).map(o => o.value)).not.toContain('cat_salary');
      sel.value = 'cat_dining';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      $('#tes-confirm').click();
      const moved = txs().find(t => t.tags.includes('milk'));
      expect(moved.categoryId).toBe('cat_dining');
    });

    it('Edit renames: the rows, the picker and its tick follow, and the form hears it', async () => {
      open();
      await tick();
      S().subscribe(seen);
      menuFor('milk');
      act('edit');
      expect($('#tag-edit-sheet').style.zIndex).toBe('10002');
      expect($('.tes-see')).toBeNull(); // no way out of the open form
      type('#tag-name', 'Dairy');
      $('#tes-save').click();
      $('#tes-confirm').click();
      expect(txs().find(t => t.categoryId === 'cat_groceries').tags).toEqual(['dairy', 'bread']);
      expect(row('dairy').getAttribute('aria-checked')).toBe('true');
      expect(row('milk')).toBeNull();
      expect(managed).toHaveBeenCalledWith({ milk: 'dairy' });
      await tick();
      expect(seen).not.toHaveBeenCalled();
    });
  });

  it('EDIT_TAG / DELETE_TAG {silent} save without a render; without the flag they render', async () => {
    await tick();
    S().subscribe(seen);
    S().dispatch('EDIT_TAG', { tag: 'milk', name: 'dairy', categoryIds: ['cat_groceries'], silent: true });
    S().dispatch('DELETE_TAG', { tag: 'pizza', fromTransactions: true, silent: true });
    await tick();
    expect(seen).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem('stackd_v1_tagLinks')).dairy).toEqual(['cat_groceries']);
    S().dispatch('DELETE_TAG', { tag: 'bread', fromTransactions: true });
    await tick();
    expect(seen).toHaveBeenCalled();
  });
});
