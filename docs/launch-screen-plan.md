# Launch screen: a smaller, one-line logo on black (1.4.0)

Status: **built 2026-12-07, waiting for the owner's OK on the screenshots.** Comment tag `// 1.4.0 (LS-N)`.

## 1. Why

On the owner's iPhone the launch screen's stacked logo + "Stack'd" is huge.
Measured on the owner's screenshots (the logo block as a share of the screen):

| App | Block (width × height) | Screen covered |
|---|---|---|
| ActivoBank | 50% × 8% | 4.1% |
| BPI | 39% × 12% | 4.9% |
| Coverflex | 23% × 5% | 1.2% |
| Revolut | 53% × 5% | 2.8% |
| Trade Republic | 48% × 2% | 0.8% |
| **Stack'd today** | **60% × 30%** | **18%** |

The reason: iOS shows the 2732 px square launch image scaled to the screen's
**height**, so the lockup that v0.96 drew "30% larger" ends up 216 pt wide on an
iPhone 16 Pro. The other apps use wide, thin wordmarks.

Four proposals were mocked up on the owner's own screen: A now, B 45%, C 35%, and D one line.
D was then shown on black and on the app's dark navy.

## 2. Decisions (owner, 2026-12-07)

| # | Question | Decision |
|---|---|---|
| L1 | Layout and size | **D: logo left of "Stack'd" on one line**, 44% of the screen's width on an iPhone 16 Pro (about 177 × 38 pt, 2% of the screen) |
| L2 | Colours | **White logo + name on pure black (#000000)** |
| L3 | Light / Dark | **Always black**, in every mode, on purpose. Following the phone or the app's Theme was weighed: the system can follow the phone, and the app's Theme needs native code on both platforms and still leaves a white blink on iPhone. The owner chose the simpler always-dark page, like Revolut and Trade Republic. This replaces v0.96's "white launch in every appearance" |
| L4 | Where | **iPhone and Android.** The web version's short loading screen stays as it is |
| L5 | Status bar | **White** (clock, battery) while the launch page shows, then back to how it is today |

## 3. How it will look

```
            ≋↑ Stack'd          white, on a pure black page, every mode
```
The logo is the same three layers + arrow. Its height is 1.45 × the name's letters,
with a gap of 0.3 × the logo height. Both are centred on each other and on the screen.

## 4. How it works

### LS-1 · The images (`tools/assets.cjs`)
The splash part of `tools/assets.cjs` is replaced. Today it draws a lockup about half the size
of the committed one, and it loads Manrope from Google Fonts. The new version:
- draws the one-line lockup on a canvas with the app's own Manrope 800
  (`src/fonts/manrope-latin.woff2`), with no network;
- writes `assets/splash.png` and the identical `assets/splash-dark.png`: black 2732 px
  squares with the white lockup 553 px wide, which is 44% of an iPhone 16 Pro's width once
  iOS scales the square to the screen height. It shows as 36% on a small iPhone SE and less on iPad;
- writes `assets/splash-lockup.png`: the white lockup on transparent, for Android.

### LS-2 · iPhone
- `LaunchScreen.storyboard` is unchanged. `Splash.imageset` is regenerated, and both its
  entries (light and dark) are the black image.
- **White clock (L5):** `Info.plist` gets `UIStatusBarStyle = UIStatusBarStyleLightContent`. iOS
  applies it to the first launch image. Capacitor reads the same key at start-up
  (`CAPBridgeViewController.setStatusBarDefaults`), so the clock stays white while
  Stack'd holds its splash. When `main.js` hides the splash, it calls a small
  native method, `StackdLaunch.done()`, which sets `bridge.statusBarStyle = .default`. From then on the
  status bar follows the phone, as it does today. The head script's safety hide (if boot ever
  fails) calls it too. The plugin class lives in `SceneDelegate.swift` and is registered in
  `StackdBridgeViewController.capacitorDidLoad`, so the Xcode project is not edited.
- `capacitor.config.json` `SplashScreen.backgroundColor` becomes `#000000`.

### LS-3 · Android
Android shows its system launch screen (`core-splashscreen`), which draws one
icon in the middle; today that's `ic_stackd`, the round app icon.
- New `drawable-{density}/splash_lockup.png`: the white lockup on a 288 dp canvas, the system's
  size for an icon without a background. It is 180 dp wide, so it stays inside the 192 dp
  circle the system keeps visible.
- `values/styles.xml` launch theme:
  - black `windowSplashScreenBackground` and `windowBackground`;
  - `@drawable/splash_lockup`;
  - white status-bar and navigation-bar icons (`windowLightStatusBar` / `windowLightNavigationBar` false).
- `values-night/styles.xml` existed only for the old launch override, so it is deleted.
- `ic_stackd*` is then unused and is deleted.
- New `tools/launch-screen.cjs` writes the drawables.
  `npm run assets:gen` becomes `capacitor-assets generate --ios --android && node tools/app-icon.cjs && node tools/launch-screen.cjs`.
  The `--ios --android` flags stop the tool from also making web-app images and from fetching Apple's
  screen sizes online.

### LS-4 · Checks
- **Unit test** (`launchScreen.test.js`):
  - the black squares, with the lockup 553 px ± 2% and centred;
  - the iPhone splash images are black;
  - the Android drawables at 288 dp in every density;
  - the Android launch theme (black, `splash_lockup`, white bar icons, no night override, no `ic_stackd` left);
  - `Info.plist` light status bar;
  - `StackdLaunch.done()` registered in Swift and called from `main.js` and the safety hide.
- **Android emulator:** the launch screen in Light and Dark mode, with screenshots.
- **iPhone:** a preview built from the generated image on your screen size. The real one, including the clock, appears in the
  next TestFlight build: the Swift is first compiled there.

## 5. Known effects

- In the app's Light theme the black launch page fades (0.3 s) into the white app,
  as Revolut's does. In the Dark theme it fades into the app's black page with no change
  (the dark theme moved to black the same day: `docs/dark-black-plan.md`).
- Apple suggests launch screens look like the app's first screen rather than a branded
  page. It doesn't affect review.

## 6. Steps

| Step | What | Files |
|---|---|---|
| LS-1 | Lockup renderer + the images | `tools/assets.cjs`, `assets/` |
| LS-2 | iPhone splash set, `Info.plist`, `StackdLaunch` plugin, `main.js` + head script calls, config colour | `ios/App/App/…`, `src/main.js`, `index.html`, `capacitor.config.json` |
| LS-3 | Android drawables, launch theme, `ic_stackd` removed, `assets:gen` chain | `tools/launch-screen.cjs`, `android/.../res`, `package.json` |
| LS-4 | Unit test, emulator screenshots, iPhone preview, full suites | `tests/unit/launchScreen.test.js` |
| LS-5 | Docs (`CLAUDE.md`, this plan's "As built") + screenshots for the owner's OK | — |

Nothing is committed before the owner's OK on the screenshots; no TestFlight build unless asked.

## 7. As built (2026-12-07)

- `node tools/assets.cjs splash` draws the lockup on a canvas (Manrope 800 from
  `src/fonts/manrope-latin.woff2`, letter-spacing -0.02 em; logo 1.45 x the
  letters' ink height, gap 0.3 x the logo) black on white, then turns darkness
  into white-with-opacity, so the gaps between the logo's layers stay
  see-through. It writes `splash.png` = `splash-dark.png` (black, lockup
  553 x 114 px, centred) and the tight `splash-lockup.png` (2114 x 435).
- `npm run assets:gen` = `capacitor-assets generate --ios --android` then
  `tools/app-icon.cjs` then `tools/launch-screen.cjs`. Running it reproduces
  the committed app-icon files byte for byte. **capacitor-assets also rewrites
  one `<data>` element of `AndroidManifest.xml` (formatting only): discard that
  change** (`git checkout -- android/app/src/main/AndroidManifest.xml`).
- Android: `drawable-{ldpi…xxxhdpi}/splash_lockup.png` (288 dp canvas, the
  lockup 180 dp wide; its corners are 92 dp from the centre, inside the 96 dp
  radius the system keeps). The launch theme sets black backgrounds, the
  drawable and white bar icons; `values-night/styles.xml` and `ic_stackd*`
  are deleted. capacitor-assets' own `drawable*/splash.png` files (unused by
  the launch theme) are regenerated black too.
- iPhone: all six `Splash.imageset` images are the black page.
  - `Info.plist` sets `UIStatusBarStyleLightContent`.
  - `StackdLaunchPlugin` (`jsName` "StackdLaunch", method `done`) lives in `SceneDelegate.swift`
    and is registered in `capacitorDidLoad`.
  - The head script defines `window.__stackdLaunchDone()`, called by `main.js`
    `_dismissSplash` and by the 8 s safety hide.
  - The Swift is first compiled by the next iOS CI build (no Mac here).
- `capacitor.config.json` SplashScreen `backgroundColor` is `#000000`.
- Tests: `tests/unit/launchScreen.test.js` (6); `appIcon.test.js` follows the
  new `assets:gen` chain and no longer expects `ic_stackd`.
