// @vitest-environment node
// 1.4.0 (LS-4, docs/launch-screen-plan.md) — the launch screen: the one-line
// lockup in white on pure black in every mode, on iPhone and Android, with a
// white status bar until the app hides its splash.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = resolve(__dirname, '../..');
const at = (p) => resolve(ROOT, p);
const read = (p) => readFileSync(at(p), 'utf8').replace(/\r\n/g, '\n');
const { SPLASH, SPLASH_LOCKUP_W } = require('../../tools/assets.cjs');
const { DENSITIES, CANVAS_DP, NAME } = require('../../tools/launch-screen.cjs');

const RES = 'android/app/src/main/res';
const SPLASH_SET = 'ios/App/App/Assets.xcassets/Splash.imageset';
const pngSize = (p) => { const b = readFileSync(at(p)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

let sharp = null;
try { sharp = require('sharp'); } catch (e) { /* the pixel checks are skipped without it */ }

// the bright pixels' box in a dark image
const brightBox = async (p) => {
  const { data, info } = await sharp(at(p)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, x1 = -1, y0 = info.height, y1 = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      if (data[i + 3] < 128 || data[i] < 128) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2, size: info.width, corner: [...data.slice(0, 4)] };
};

describe('Launch screen (1.4.0 LS)', () => {
  it.skipIf(!sharp)('the iPhone launch image is black with the white lockup 553 px wide, centred, in light and dark', async () => {
    expect(SPLASH).toBe(2732);
    expect(SPLASH_LOCKUP_W).toBe(553);
    const contents = JSON.parse(read(`${SPLASH_SET}/Contents.json`));
    const files = contents.images.map(i => i.filename);
    expect(files.length).toBe(6);
    expect(contents.images.filter(i => i.appearances).length).toBe(3);
    for (const p of ['assets/splash.png', 'assets/splash-dark.png', ...files.map(f => `${SPLASH_SET}/${f}`)]) {
      const box = await brightBox(p);
      expect(box.size).toBe(SPLASH);
      expect(box.corner).toEqual([0, 0, 0, 255]);
      expect(Math.abs(box.w - SPLASH_LOCKUP_W)).toBeLessThan(SPLASH_LOCKUP_W * 0.02);
      expect(box.w / box.h).toBeGreaterThan(4);   // one line, not the old stacked lockup
      expect(Math.abs(box.cx - SPLASH / 2)).toBeLessThan(3);
      expect(Math.abs(box.cy - SPLASH / 2)).toBeLessThan(3);
    }
  });

  it('Android: the white lockup on a 288 dp canvas in every density', () => {
    for (const [density, scale] of Object.entries(DENSITIES)) {
      const size = Math.round(CANVAS_DP * scale);
      expect([density, ...pngSize(`${RES}/drawable-${density}/${NAME}`)]).toEqual([density, size, size]);
    }
  });

  it.skipIf(!sharp)('Android: the lockup is 180 dp wide and inside the 192 dp circle the system keeps', async () => {
    const box = await brightBox(`${RES}/drawable-xxxhdpi/${NAME}`);
    const dp = box.size / CANVAS_DP;
    expect(Math.abs(box.w / dp - 180)).toBeLessThan(2);
    const corner = Math.hypot(box.w / 2, box.h / 2) / dp;
    expect(corner).toBeLessThan(96);
    expect(box.corner[3]).toBe(0); // transparent around it
  });

  it('Android: the launch theme is black with the lockup and white bar icons, in every mode', () => {
    const styles = read(`${RES}/values/styles.xml`);
    const launch = styles.slice(styles.indexOf('name="AppTheme.NoActionBarLaunch"'));
    expect(launch).toContain('<item name="windowSplashScreenBackground">@android:color/black</item>');
    expect(launch).toContain('<item name="android:windowBackground">@android:color/black</item>');
    expect(launch).toContain('<item name="windowSplashScreenAnimatedIcon">@drawable/splash_lockup</item>');
    expect(launch).toContain('<item name="android:windowLightStatusBar">false</item>');
    expect(launch).toMatch(/android:windowLightNavigationBar"[^>]*>false</);
    // no night override (it would bring the old white page back in Dark mode)
    expect(existsSync(at(`${RES}/values-night/styles.xml`))).toBe(false);
    // the old round launch icon is gone and nothing points at it
    const mipmaps = readdirSync(at(RES)).filter(d => d.startsWith('mipmap'));
    for (const d of mipmaps) expect(readdirSync(at(`${RES}/${d}`)).filter(f => f.startsWith('ic_stackd'))).toEqual([]);
    expect(read('android/app/src/main/AndroidManifest.xml')).not.toContain('ic_stackd');
  });

  it('iPhone: the status bar starts white and the page hands it back when the splash hides', () => {
    const plist = read('ios/App/App/Info.plist');
    expect(plist).toMatch(/<key>UIStatusBarStyle<\/key>\s*<string>UIStatusBarStyleLightContent<\/string>/);
    const swift = read('ios/App/App/SceneDelegate.swift');
    expect(swift).toContain('bridge?.registerPluginInstance(StackdLaunchPlugin())');
    expect(swift).toMatch(/class StackdLaunchPlugin: CAPPlugin, CAPBridgedPlugin/);
    expect(swift).toContain('public let jsName = "StackdLaunch"');
    expect(swift).toContain('CAPPluginMethod(name: "done", returnType: CAPPluginReturnPromise)');
    expect(swift).toContain('bridge?.statusBarStyle = .default');
    const html = read('index.html');
    expect(html).toContain('window.__stackdLaunchDone = function ()');
    expect(html).toContain('window.Capacitor.Plugins.StackdLaunch');
    // the 8 s safety hide hands the status bar back too
    const safety = html.slice(html.indexOf('setTimeout(function () {'));
    expect(safety.slice(0, safety.indexOf('}, 8000);'))).toContain('window.__stackdLaunchDone();');
    const main = read('src/main.js');
    const dismiss = main.slice(main.indexOf('const _dismissSplash'), main.indexOf('setTimeout(_finishBoot, 350);'));
    expect(dismiss).toContain('window.__stackdLaunchDone()');
    expect(JSON.parse(read('capacitor.config.json')).plugins.SplashScreen.backgroundColor).toBe('#000000');
  });

  it('`npm run assets:gen` writes the launch screen after the icons', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.scripts['assets:gen']).toBe('capacitor-assets generate --ios --android && node tools/app-icon.cjs && node tools/launch-screen.cjs');
  });
});
