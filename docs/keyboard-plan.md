# Keyboard: out of the way until needed (1.4.0)

Status: **built 2026-12-07, waiting for the owner's review** (plan approved the same day). Comment tag `// 1.4.0 (KB-N)`.

## 1. What is wrong today (iPhone)

- **Lists you can't finish.** New log puts the cursor in the amount 0.3 s after
  it opens, so the number pad is up. Opening Category (or Tags, Currency, …)
  does not close it, and the full-screen list ends behind the pad: you can't
  scroll to the last categories.
- **The pill.** The ‹ › ✓ bar above the keyboard is iOS's own "move between
  fields" bar (WKWebView's form accessory). MoneyStats has none.
- **The dark band.** The keyboard follows the *phone's* dark/light setting, not
  the app's theme: a light app gets a dark number pad and a dark band behind the
  pill.

## 2. Decisions (owner, 2026-12-07)

| # | Question | Decision |
|---|---|---|
| K1 | Number pad when New log opens | **Keep it** (the amount still takes the cursor on open) |
| K2 | A picker opens while the keyboard is up | **Close the keyboard, app-wide** |
| K3 | iOS's ‹ › ✓ pill | **Hide it** (native change: reaches the phone with the next iOS build) |
| K4 | Keyboard colour | **Follow the app's theme** |

## 3. How it will work

### KB-1 · Any sheet closes the keyboard (K2)
`KeyboardManager` (`src/utils/keyboard.js`) watches `#modal-container`. When a
sheet or full-screen picker appears there (a new `.modal-backdrop`, or one
turning `.open`) while a text field *outside* it has focus, that field loses
focus and the keyboard goes down. One rule for every sheet — Category, Account,
Tags, Repeats, Currency, Filter, Period, Discard changes… — so a new sheet gets
it for free.
- A sheet with its own field (New tag, a search box) is not affected: its
  keyboard comes up only when you tap its field (or, for the New tag box, when
  the tap on + opens it, as built).
- Closing the sheet does not bring the keyboard back; tap the amount to type.

### KB-2 · Closing the number pad without the pill (K3)
With the ✓ gone, the decimal pad has no key to close it, so on touch screens:
- **a tap outside any field** (on the form's background, a label, a card)
  closes the keyboard;
- **a scroll that starts outside the field** (a drag over 12 px) closes it,
  like iOS Mail.
Taps on buttons, toggles, chips and selects keep their own action (no layout
jump under the finger before the tap lands). Desktop mouse use is unchanged.

### KB-3 · Keyboard in the app's colours (K4)
The page declares `color-scheme: light` or `dark` from the app's own theme
(`data-theme` on `<html>`, already set at boot and on every theme change), so
WebKit gives a light keyboard in the light theme and a dark one in the dark
theme. The date/select fields that today force "light dark" follow the theme
too.

### KB-4 · No pill on iPhone (K3)
`StackdBridgeViewController` (`ios/App/App/SceneDelegate.swift`) removes the
web view's input accessory bar — the same technique the official Capacitor
Keyboard plugin uses (a subclass of WebKit's content view whose
`inputAccessoryView` is nil). No new plugin or dependency. Android has no such
bar. This part needs an iOS build to be seen; KB-1…3 work in the current web
code.

### Unchanged
- The amount still gets the cursor when New log opens (K1).
- Quick add's line, the Tag picker search and the New tag box raise the
  keyboard only on a tap, as today.

## 4. Steps

| Step | What | Files |
|---|---|---|
| KB-1 | Sheet watcher that blurs an outside field | `src/utils/keyboard.js` |
| KB-2 | Tap-outside / scroll-to-close on touch | `src/utils/keyboard.js` |
| KB-3 | `color-scheme` from the app theme | `src/styles/*.css` |
| KB-4 | Hide WKWebView's accessory bar | `ios/App/App/SceneDelegate.swift`, `nativeWiring.test.js` |
| KB-5 | Tests: unit (watcher, tap/scroll rules), e2e (New log → Category leaves no field focused and the last category is reachable; keyboard colour follows the theme); full suites | `tests/` |
| KB-6 | Docs: CLAUDE.md note | `CLAUDE.md` |

Screenshots for your OK before anything is committed. No TestFlight build
unless you ask — so the pill change (KB-4) can only be checked on the phone
with the next build.

## 5. As built (2026-12-07)

- KB-1…KB-4 as planned. The amount area (`.amount-input-group`) also keeps the keyboard, so a tap just beside the digits does not close it.
- The Swift change could not be compiled on Windows: the iOS CI build is its first compile.
- Tests: `keyboardDismiss.test.js` (7), a KB-4 block in `nativeWiring.test.js`, `tests/e2e/keyboard.spec.js` (4: Category and Tags close the keyboard, the list reaches its end, the theme colour, a touch tap outside vs on a control).
