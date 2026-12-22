/**
 * keyboard.js - Robust Web-based Keyboard Avoidance for Capacitor/Web
 * Handles keyboard visibility states and ensures focused inputs remain visible.
 *
 * 1.2.0 (UX-8): iOS WebKit does not move a field's caret along with a SMOOTH
 * programmatic scroll — the text scrolls, the caret stays where it was drawn,
 * and it ends up hanging below the digits (the "drifting caret" on the amount
 * field). So: never scroll a field that is already visible above the
 * keyboard, scroll instantly when a scroll is needed, wait for the keyboard
 * to settle instead of scrolling on every visualViewport event, and re-set
 * the selection afterwards so WebKit redraws the caret at the text.
 */

window.KeyboardManager = {
  // Space kept between a focused field and the visible edges (px).
  VISIBLE_MARGIN: 24,
  // How long the visual viewport must be quiet before we act (ms).
  SETTLE_MS: 120,

  init() {
    this.body = document.body;
    this.app = document.getElementById('app');
    this.lastFocusedElement = null;
    this._settleTimer = null;

    // Listen for focus events
    document.addEventListener('focusin', this.handleFocusIn.bind(this));
    document.addEventListener('focusout', this.handleFocusOut.bind(this));

    // Monitor visual viewport changes (the most robust way to detect keyboard on mobile)
    if (window.visualViewport) {
      console.log('KeyboardManager: Using VisualViewport API');
      window.visualViewport.addEventListener('resize', () => this.handleViewportResize());
      // A visual-viewport scroll is iOS moving the page itself: track the
      // keyboard state, but never answer it with a scroll of our own.
      window.visualViewport.addEventListener('scroll', () => this.handleViewportResize({ fromScroll: true }));
    } else {
      console.log('KeyboardManager: VisualViewport NOT supported, using window resize fallback');
      window.addEventListener('resize', () => this.handleViewportResize());
    }

    this.initialHeight = window.innerHeight;
    this.initialWidth = window.innerWidth;

    this._watchSheets();
    this._watchTouches();
  },

  // 1.4.0 (KB, docs/keyboard-plan.md): the keyboard stays out of the way.
  // A text field is one that raises a keyboard: never a checkbox, a radio, a
  // range, a button, a file or a date/time field (those open a native picker).
  NO_KEYBOARD_TYPES: ['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color', 'hidden',
    'date', 'time', 'month', 'week', 'datetime-local'],
  _isTextField(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA') return !el.readOnly;
    if (el.tagName !== 'INPUT' || el.readOnly) return false;
    return !this.NO_KEYBOARD_TYPES.includes(String(el.type || 'text').toLowerCase());
  },

  // Closes the keyboard: the focused text field loses focus (`except` = a
  // sheet that owns the field, which keeps it).
  dismiss(except) {
    const a = document.activeElement;
    if (!this._isTextField(a)) return false;
    if (except && except.contains && except.contains(a)) return false;
    a.blur();
    return true;
  },

  // KB-1: any sheet or picker that appears in #modal-container (a new
  // .modal-backdrop, or one turning .open) closes the keyboard of a field
  // OUTSIDE it, so its list is never hidden behind the keyboard. A sheet that
  // focuses its own field keeps that focus. Back to the field = a tap on it.
  _watchSheets() {
    const box = document.getElementById('modal-container');
    if (!box || typeof window.MutationObserver !== 'function') return;
    const sheetOf = (n) => {
      if (!n || n.nodeType !== 1) return null;
      if (n.classList.contains('modal-backdrop')) return n;
      return n.querySelector ? n.querySelector('.modal-backdrop') : null;
    };
    this._sheetObserver = new window.MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'childList') {
          for (const n of r.addedNodes) {
            const sheet = sheetOf(n);
            if (sheet) { this.dismiss(sheet); return; }
          }
        } else if (r.type === 'attributes') {
          const el = r.target;
          const was = String(r.oldValue || '').split(/\s+/).includes('open');
          if (!was && el.classList.contains('modal-backdrop') && el.classList.contains('open')) { this.dismiss(el); return; }
        }
      }
    });
    this._sheetObserver.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  },

  // KB-2: iOS's "Done" bar is hidden (KB-4), so on a touch screen a tap
  // outside any control, or a drag of more than SCROLL_PX that starts outside
  // the field, closes the keyboard. Controls keep their own tap (no layout
  // jump under the finger before it lands).
  SCROLL_PX: 12,
  KEEP_SELECTOR: 'input, textarea, select, button, a[href], label, [role="button"], [role="checkbox"], [role="switch"], [role="option"], [role="menuitem"], [role="tab"], [role="slider"], [contenteditable], [data-kb-keep], .toggle-switch, .amount-input-group',
  _watchTouches() {
    let start = null;
    document.addEventListener('touchstart', (e) => {
      start = null;
      const a = document.activeElement;
      if (!this._isTextField(a) || !e.touches || e.touches.length !== 1) return;
      const t = e.target;
      const onField = t === a || (a.contains && a.contains(t));
      if (onField) return;
      const keep = !!(t && t.closest && t.closest(this.KEEP_SELECTOR));
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, keep, moved: false };
    }, { passive: true, capture: true });
    document.addEventListener('touchmove', (e) => {
      if (!start || start.moved || !e.touches || !e.touches.length) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (Math.hypot(dx, dy) > this.SCROLL_PX) { start.moved = true; this.dismiss(); }
    }, { passive: true, capture: true });
    document.addEventListener('touchend', () => {
      const s = start;
      start = null;
      if (s && !s.moved && !s.keep) this.dismiss();
    }, { passive: true, capture: true });
    document.addEventListener('touchcancel', () => { start = null; }, { passive: true, capture: true });
  },

  _isField(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
  },

  handleFocusIn(e) {
    const target = e.target;
    if (this._isField(target)) {
      this.body.classList.add('keyboard-active');
      this.lastFocusedElement = target;

      // Delay slightly to allow keyboard to start opening and layout to shift
      setTimeout(() => {
        if (document.activeElement === target) this.scrollElementIntoView(target);
      }, 300);
    }
  },

  handleFocusOut() {
    // Small delay to see if focus moves to another input immediately
    setTimeout(() => {
      if (!this._isField(document.activeElement)) {
        this.body.classList.remove('keyboard-active');
        this.lastFocusedElement = null;
      }
    }, 50);
  },

  handleViewportResize(opts) {
    const fromScroll = !!(opts && opts.fromScroll);
    const viewport = window.visualViewport;
    const currentHeight = viewport ? viewport.height : window.innerHeight;
    // 1.5.0 (BUG-88): a turned phone is a new height to compare with, and a
    // short screen alone is no keyboard — a field must have the focus.
    if (window.innerWidth !== this.initialWidth) {
      this.initialWidth = window.innerWidth;
      this.initialHeight = window.innerHeight;
    }
    const isKeyboardOpen = this._isField(document.activeElement) && currentHeight < this.initialHeight * 0.85;

    if (isKeyboardOpen) {
      this.body.classList.add('keyboard-active');

      // Act once the keyboard animation has settled (resize fires on every
      // frame of it), and only for a field that still has focus.
      if (!fromScroll && this.lastFocusedElement) {
        clearTimeout(this._settleTimer);
        this._settleTimer = setTimeout(() => {
          const el = this.lastFocusedElement;
          if (el && document.activeElement === el) this.scrollElementIntoView(el);
        }, this.SETTLE_MS);
      }
    } else {
      // Only remove if we're not still focused on an input
      if (!this._isField(document.activeElement)) {
        this.body.classList.remove('keyboard-active');
      }
    }
  },

  // true when the whole field sits inside the visible area (above the keyboard).
  _isComfortablyVisible(el) {
    if (typeof el.getBoundingClientRect !== 'function') return false;
    const r = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0;
    const height = vv ? vv.height : window.innerHeight;
    const m = this.VISIBLE_MARGIN;
    return r.top >= top + m && r.bottom <= top + height - m;
  },

  // Re-setting the selection makes WebKit recompute and redraw the caret at
  // the text's current position (a no-op for the user).
  refreshCaret(el) {
    if (!el || document.activeElement !== el) return;
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return;
    try {
      const s = el.selectionStart;
      const e = el.selectionEnd;
      if (typeof s === 'number' && typeof e === 'number') el.setSelectionRange(s, e);
    } catch (err) { /* date/number inputs have no selection API */ }
  },

  scrollElementIntoView(el) {
    if (!el || el.isConnected === false) return;
    // 1.4.0 (QA-3): a field that places itself above the keyboard (the Quick
    // add line in the + menu) is never scrolled — it sits in a fixed menu.
    if (el.closest && el.closest('[data-kb-own]')) return;

    if (!this._isComfortablyVisible(el)) {
      // Instant, not smooth: the caret follows an instant scroll.
      try {
        el.scrollIntoView({ behavior: 'auto', block: 'center' });
      } catch (err) {
        el.scrollIntoView();
      }
    }

    const raf = window.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
    raf(() => this.refreshCaret(el));
  }
};
