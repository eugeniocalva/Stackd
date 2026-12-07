# App icon: a bigger logo, plus Dark, Tinted and Themed versions (1.4.0)

Status: **built 2026-12-07, waiting for the owner's OK on the screenshots.**
Comment tag `// 1.4.0 (AI-N)`.

## 1. Why

On the owner's iPhone (TestFlight 10401) the Stack'd icon looked small next to
the other finance apps in the same folder. The logo was sized to echo Trade
Republic's small corner mark, but Trade Republic is the exception, not the rule.

Measured on the owner's own home-screen screenshot (logo width × height as a share of the tile,
and how much of the tile the logo covers):

| Icon | Logo | Tile covered |
|---|---|---|
| ActivoBank | 64% × 54% | 20% |
| BPI | 58% × 64% | 17% |
| Coverflex | 52% × 25% | 10% |
| MB WAY | 66% × 62% | 17% |
| Revolut | 54% × 68% | 22% |
| PayPal | 52% × 64% | 22% |
| Real Vida | 38% × 56% | 7% |
| Trade Republic | 31% × 25% (top-left corner) | 6% |
| **Stack'd today** | **37% × 26%** | **4%** |

Platform guidance:
- **Apple:** keep the main artwork centred, inside the icon grid. There's no fixed
  percentage ([app icons](https://developer.apple.com/design/human-interface-guidelines/app-icons)).
- **Android:** the logo must sit in the 66 dp safe zone of the 108 dp layer, which is 92% of the visible icon. Shapes the launcher cuts never touch it
  ([adaptive icons](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive)).
- **Google Play:** keylines are a guide; don't force the logo to fill the canvas
  ([Play icon spec](https://developer.android.com/google-play/resources/icon-design-specifications)).

Four sizes were mocked up on the owner's own folder (37 / 50 / 58 / 66%).

## 2. Decisions (owner, 2026-12-07)

| # | Question | Decision |
|---|---|---|
| A1 | Logo size | **58% of the tile's width** (41% tall). It covers about 10% of the tile, about the same as Coverflex, whose logo has the closest shape to ours |
| A2 | Where | **The phone app icon only** (iPhone + Android). The launch screen logo stays as it is. The Play Store listing icon is not re-uploaded (see §5) |
| A3 | iPhone Dark / Tinted | **Yes.** Dark is a white logo on iPhone's own dark background: the image is see-through, as Apple asks. Tinted is a grayscale logo the phone recolours |
| A4 | Android Themed icons (13+) | **Yes**, the same idea as Tinted: a single-colour layer the launcher recolours |

## 3. How it will look

The owner already saw this as the "variants" mock-up: on iPhone, Light, Dark and Tinted; on
Android, Normal (round) and Themed. The logo itself (three layers + arrow) is
unchanged, only bigger, and it stays centred.

## 4. How it works

### AI-1 · The sources (`tools/assets.cjs`)
The logo SVG still lives only here. It renders into `assets/`:
- `icon.png`: the light icon, black logo on white, 1024 px, **no alpha channel**
  (App Store Connect rejects an icon with one).
- `icon-foreground.png`: the same logo on a transparent background, for Android.
- New `icon-dark.png`: a white logo on a transparent background.
- New `icon-tinted.png`: a white logo on black, grayscale.
- New `icon-monochrome.png`: a white logo on transparent, for Android Themed.

Every version is made from the same light rendering. The darkness of each pixel becomes the
logo, so the white gaps between the three layers stay exact gaps, never filled in.
The splash art (`splash.png`) is not touched.

### AI-2 · The phone files (new `tools/app-icon.cjs`)
`npm run assets:gen` runs `capacitor-assets` as today, then this step. The step adds
what that tool can't make, and repairs what it would undo if it ran on its own:
- **iPhone:** `AppIcon.appiconset` gets three 1024 px images (Any, Dark, Tinted)
  and a `Contents.json` with the `luminosity` appearances. The asset catalog route
  still works with Xcode 27, and Icon Composer is not required.
- **Android:**
  - Every density gets a `ic_launcher_monochrome.png`, and
    `ic_launcher.xml` / `ic_launcher_round.xml` get a `<monochrome>` layer.
  - The foreground is re-made at full resolution. Today `capacitor-assets` makes it
    at 48 dp, and the icon's 16.7% inset stretches it to 72 dp (1.5×, slightly soft).
  - The old-style `ic_launcher.png` / `_round.png` (Android 7) follow the new size.
  - `ic_stackd*` (the Android launch screen icon) is not touched (later removed by the launch screen round, `docs/launch-screen-plan.md`).

### AI-3 · Checks
- Unit test (`appIcon.test.js`), reading the files:
  - the three iPhone images are 1024 × 1024, and the light one has no alpha;
  - `Contents.json` names Dark and Tinted;
  - every Android density has a foreground and a monochrome at the right size;
  - both adaptive XMLs have `<monochrome>`;
  - the logo is 58% ± 1 of the width in the light icon (so a later re-render can't shrink it by accident).
- Android emulator: a debug build on the home screen, normal and with Themed icons on.
  Screenshots for the owner.
- iPhone: there is no Mac here. The new icon, Dark and Tinted can be seen only in the next
  TestFlight build. Optionally, a CI **dry run** (build only, no upload) proves the asset
  catalog compiles, but it needs the branch on GitHub (owner's call).

## 5. Known effects

- **The Play Store page** keeps the old icon until a new 512 px file is uploaded in Play Console (owner chose
  not to now). The **App Store** page takes its icon from the build, so it changes
  with the next App Store release.
- Website icons (the separate StackdSite repo) are unchanged.

## 6. Steps

| Step | What | Files |
|---|---|---|
| AI-1 | Sources at 58% + dark / tinted / monochrome | `tools/assets.cjs`, `assets/` |
| AI-2 | Platform files + chain into `assets:gen` | `tools/app-icon.cjs`, `package.json`, `ios/.../AppIcon.appiconset`, `android/.../mipmap-*` |
| AI-3 | Unit test, emulator screenshots, full suites | `tests/unit/appIcon.test.js` |
| AI-4 | Docs (`CLAUDE.md`, this plan's "As built") + screenshots for the owner's OK | — |

Nothing is committed before the owner's OK on the screenshots; no TestFlight build unless asked.

## 7. As built (2026-12-07)

- `tools/assets.cjs icons` renders the five sources (the splash is left alone
  without `icons` it renders everything as before); `tools/app-icon.cjs` writes
  the platform files and is the last step of `npm run assets:gen`. Both load
  `sharp` (from @capacitor/assets) on first use.
- **Found on the emulator, fixed:** the white background layer was inset like
  the foreground (capacitor-assets' template), so it ended a hair short of the
  visible icon and the launcher drew a black sliver on its right and bottom
  edges (the old icon had it too). The background now fills the whole 108 dp;
  only the foreground and Themed layers keep the 16.7% inset.
- Android sizes: foreground / background / monochrome at 72 dp (54…288 px),
  the Android 7 square and round icons at 48 dp (36…192 px). `ic_stackd*`
  (Android launch screen) untouched here; the launch screen round removed it.
- iPhone: `AppIcon-512@2x.png` (RGB, no alpha), `-dark.png` (RGBA, see-through),
  `-tinted.png` (grayscale RGB, no alpha); `Contents.json` with the
  `luminosity` appearances. Not compiled yet: the next iOS CI build is the
  first (no Mac here).
- Checked on the Android 16 emulator (Pixel launcher): the icon next to
  Google's apps, and with Themed icons on (themed on the home screen; this
  launcher keeps the app list in colour). An app without a monochrome layer
  (the old voice-lab build) gets Android's fallback dark plate.
- Tests: `tests/unit/appIcon.test.js` (5: iPhone files + appearances + no alpha
  on the App Store icon, Android sizes per density, the monochrome layer,
  the `assets:gen` chain, the logo at 58% and centred in every version).
