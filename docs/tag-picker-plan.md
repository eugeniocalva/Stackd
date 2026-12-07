# Tag picker: create and manage tags (1.4.0)

Status: **built 2026-12-07, waiting for the owner's screenshot review** (plan approved the same day). Comment tag `// 1.4.0 (TP-N)`.

The Tags picker (`Components.TagPickerSheet`, opened from the New log / Edit
form's Tags field) gets a direct way to create a tag and a long-press menu to
manage one. The Tags page (`#tags`, `Components.TagEditSheet`) is the existing
manager; the picker reuses it instead of growing a second one.

## 1. What is wrong today

- **+ does nothing on its own.** It only reads the search box; with the box empty
  it just focuses it. Creating a tag = type in search → + (or Enter).
- **The wrong message.** Searching for a name that doesn't exist shows "No tags
  yet. Type a name and tap + to create one." even when you have dozens of tags.
- **"No tags" line.** With nothing ticked the picker prints "No tags" above the
  list, which reads as "you have no tags".
- **No management.** Renaming, re-categorising or deleting a tag needs Settings →
  Tags; nothing happens on a long press in the picker.
- **Tall cards.** Each tag is its own bordered card, so few fit on a screen.

## 2. Decisions (owner, 2026-12-07)

| # | Question | Decision |
|---|---|---|
| T1 | How to create a tag | **+ opens a "New tag" box** (name field focused, keyboard up, Cancel / Save) **and** a **"Create #name" row** appears while searching when no tag has that name |
| T2 | New tag's category | **The entry's category, silently** (no category for a transfer or when none is chosen). Change it later with Edit |
| T3 | Long-press actions | **Edit** (name + categories), **Remove from this category**, **Delete** |
| T4 | Menu style | **Pop-up next to the pressed tag**, the rest dimmed, a light haptic tick; Delete in red |
| T5 | Remove when saved entries carry the pair | **Ask about those entries**, like the Tags page: remove the tag from them, or move them to another category. When no entry carries it, Remove just unlinks |
| T6 | Sections | **"In {category}" first, then "All tags"** (as today). The "No tags" line goes; ticked tags show as chips only when there are some |
| T7 | Row look | **One grouped list**: compact rows in one rounded card with thin dividers |

## 3. How it will work

### 3.1 Creating (T1, T2)

- **+** opens a small **New tag** box over the picker: title "New tag", one name
  field with a `#` in front (focused, keyboard up), **Cancel** and **Save**.
  Save is disabled while the field is empty; Enter saves.
  - If you had typed in the search box first, the box opens with that text.
  - **Save** ticks the tag, clears the search, closes the box, and the tag shows
    in the "In {category}" section with the existing **New** badge.
  - A name that already exists is not created twice: Save just ticks the existing
    tag (same rule as today's +).
  - Names go through `Store.normalizeTag` (lower case, the same limits as today).
- **"Create #gym" row.** While the search box has text that matches no tag
  exactly, the first row of the list is **＋ Create "#gym"**; a tap does what
  Save does. Matching tags are still listed under it. Enter in the search box
  keeps working the same way.
- **When it is saved.** As today, nothing is written until you press **✓**: a tag
  created in the picker and then dropped with **✕** leaves no trace. On ✓ it is
  linked to the entry's category (silent `LINK_TAG`, the form keeps its fields).
- The "No tags yet…" text stays only for an install with no tags at all and an
  empty search box; it now says "Tap + to create your first tag."

### 3.2 The list (T6, T7)

- Sections unchanged: **In {category}** (explicit ∪ derived links) then **All
  tags**, alphabetical.
- The ticked chips row shows only when something is ticked (no "No tags" line).
- Rows become one grouped list per section: about 48 px rows (still ≥ 44 px
  touch targets), thin dividers, `#name` on the left, the **New** badge and the
  ✓ on the right. Works in light and dark, and reflows at 200 % text.

### 3.3 Long press (T3, T4)

- **Gesture.** Press and hold a row for 450 ms (the History rows' timing); moving
  more than ~10 px first cancels it so the list still scrolls. A light haptic tick
  (`Components.Haptics`) when the menu opens. A plain tap still ticks / unticks.
- **Menu.** A small pop-up anchored to the row (below it, or above when there is
  no room), the rest of the picker dimmed. Items:
  1. **Edit** (pencil)
  2. **Remove from {category}** (eye-off) — only on rows in the "In {category}"
     section
  3. **Delete** (trash, red)
  A tap outside, Back or Escape closes it.
- **Keyboard and screen readers.** Each row also answers the context-menu key /
  Shift+F10, and exposes the actions as a screen-reader action, so nothing is
  reachable only by long press.

### 3.4 The actions

- **Edit** opens the Tags page's editor (`TagEditSheet`) on top of the picker:
  rename (or merge into an existing tag) and add/remove categories, with its
  confirm step. When it finishes, the picker refreshes: a renamed tag keeps its
  tick under the new name, a merged one becomes the target.
- **Remove from {category}**
  - No saved entry in that category carries the tag → it is unlinked at once and
    the row moves to **All tags**.
  - Some do → the editor's question opens for that category only: "**3 Services
    entries carry #gym.**" **Remove the tag from them** / **Move them to…**
    (category list). No "keep" option here — keeping them would keep the tag
    listed, which is not what Remove means. Cancel changes nothing.
- **Delete** asks first: "**Delete #gym?** It is removed from 12 entries; the
  entries stay." (or "No entry uses it.") — **Cancel** / **Delete**. The tag
  leaves the list and is unticked.

### 3.5 Staying inside the open form

The picker lives on top of the New log / Edit form, whose unsaved fields a
re-render would wipe (the reason `LINK_TAG` has `silent`). So the picker's
Edit / Remove / Delete save **silently**: `EDIT_TAG`, `UNLINK_TAG` and
`DELETE_TAG` get the same `silent` flag; History, Analytics and the widgets
pick the change up on their next render. The form's own tags field is updated
from the picker's result as today.

## 4. Implementation steps

| Step | What | Files |
|---|---|---|
| TP-1 | `silent` on `EDIT_TAG` / `DELETE_TAG` (UNLINK_TAG has it); unit tests | `store.js`, `tests/unit` |
| TP-2 | Picker list: grouped rows, no "No tags" line, "Create #name" row, the New tag box behind + | `components.js` (TagPickerSheet), `components.css` |
| TP-3 | Long press + pop-up menu + context-menu key; haptic tick | `components.js`, `components.css` |
| TP-4 | Actions: Edit and Remove through `TagEditSheet` (new `removeCategory` entry that opens its question without "keep"), Delete confirm; picker refresh after each | `components.js` |
| TP-5 | Texts in all five languages (en/fr/es by me, it/pt for your review) | `src/i18n/*.js` |
| TP-6 | Tests: e2e for create by +, create by row, long press → Edit / Remove (both cases) / Delete, form fields kept, ✕ leaves nothing; 200 % text and dark theme screenshots | `tests/e2e/tag_picker.spec.js` |
| TP-7 | Docs: CLAUDE.md note, user-journey inventory row | `CLAUDE.md`, `docs/user-journey/inventory.md` |

Before anything is final I send you screenshots (light, dark, Italian) of the
picker, the New tag box and the menu for your OK. No TestFlight build unless
you ask.

## 5. Not changing

- The Tags page in Settings (its editor is reused, not redesigned).
- How tags are stored, exported or restored (no new data).
- Quick add's own tag handling.

## 6. As built (2026-12-07)

- All of §3 as planned. The New tag box carries no category line (T2: silently); its title reuses `tags.newTitle`, Edit reuses `common.edit`.
- The menu lifts an inert copy of the pressed row above the dimmed picker; the release of the press is ignored for 600 ms so it never closes the menu.
- Remove → Move offers every other category of the same kind (expense / income), not only the tag's own categories.
- Tests: `tagPickerManage.test.js` (13), `tagPickerSheet.test.js` updated to the new +, `tag_picker.spec.js` (+3 e2e: New tag box, long press → Delete keeping the form, Edit rename followed by the form), an escape-guard entry for the box and the menu.
- New texts in all five languages (`tagPicker.createRow` / `rowHint` / `menuRemove` / `removeTitle` / `removed` / `deleted`; `addAria` and `none` reworded); it/pt for the owner's review.
