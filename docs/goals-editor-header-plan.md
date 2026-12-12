# Goals limit editor: the edit pages' header (1.4.0)

Status: **built 2026-12-12, waiting for the owner's OK.** Comment tag `// 1.4.0 (GE-N)`.

## Why

On the owner's iPhone the limit editor's title ("Dining Out") broke onto two
lines. It was the only page left with the old centred bar (← name ✓): the
narrow title squeezed between two icon buttons. Its category icon didn't
render either.

## Decisions (owner, 2026-12-12)

| # | Question | Decision |
|---|---|---|
| E1 | Header | **Like the other edit pages:** a big title on the left and the round ✕ on the right. Save is a full-width "Save Changes" button at the end of the form |
| E2 | Title | **The category's icon + name** |
| E3 | Long names | **One line, ending in …** (the full name stays in the page for screen readers) |

## As built

- `BudgetView` editor:
  - `.bdg-editor-head`: an `h1.header-title.bdg-editor-title` with the icon and a `span` that ellipsises, plus `button.page-close#btn-bdg-back` (aria-label "Close"). Leaving through ✕ keeps the old ← behaviour, including the "Discard changes?" check.
  - `#btn-bdg-save` is a `.btn-primary` "Save Changes" (`account.saveChanges`) above "Remove limit".
  - No new texts.
- CSS: the `GE-1` block at the end of `components.css`. `button.page-close` resets a button's border so it looks like Edit Category's ✕ link.
