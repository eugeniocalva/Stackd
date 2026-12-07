// @vitest-environment node
// 1.4.0 (AI-3, docs/app-icon-plan.md) — the app icon files: the logo at 58% of
// the icon's width, iPhone Light / Dark / Tinted, Android adaptive + Themed.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = resolve(__dirname, '../..');
const at = (p) => resolve(ROOT, p);
const { DENSITIES, LAYER_DP, LEGACY_DP, IOS_FILES, iosContents, ADAPTIVE_XML } = require('../../tools/app-icon.cjs');
const { LOGO_WIDTH } = require('../../tools/assets.cjs');

const IOS_SET = 'ios/App/App/Assets.xcassets/AppIcon.appiconset';
const RES = 'android/app/src/main/res';

// width, height and colour type straight from the PNG header (IHDR)
const pngInfo = (p) => {
  const b = readFileSync(at(p));
  expect(b.slice(1, 4).toString('latin1')).toBe('PNG');
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), alpha: b[25] === 4 || b[25] === 6, colorType: b[25] };
};
const lf = (s) => s.replace(/\r\n/g, '\n');

let sharp = null;
try { sharp = require('sharp'); } catch (e) { /* the pixel check is skipped without it */ }

// share of the width / height covered by pixels that pass `on`
const logoBox = async (p, on) => {
  const { data, info } = await sharp(at(p)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, x1 = -1, y0 = info.height, y1 = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      if (!on(data[i], data[i + 1], data[i + 2], data[i + 3])) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { w: (x1 - x0 + 1) / info.width, h: (y1 - y0 + 1) / info.height, cx: (x0 + x1 + 1) / 2 / info.width, cy: (y0 + y1 + 1) / 2 / info.height };
};

describe('App icon (1.4.0 AI)', () => {
  it('iPhone: Light, Dark and Tinted, 1024 px; the Light one (also the App Store icon) has no alpha', () => {
    expect(lf(readFileSync(at(`${IOS_SET}/Contents.json`), 'utf8'))).toBe(iosContents());
    const contents = JSON.parse(readFileSync(at(`${IOS_SET}/Contents.json`), 'utf8'));
    const looks = contents.images.map(i => (i.appearances ? i.appearances[0].value : 'any'));
    expect(looks).toEqual(['any', 'dark', 'tinted']);
    contents.images.forEach(i => expect(i.appearances ? i.appearances[0].appearance : 'luminosity').toBe('luminosity'));
    const light = pngInfo(`${IOS_SET}/${IOS_FILES.light}`);
    const dark = pngInfo(`${IOS_SET}/${IOS_FILES.dark}`);
    const tinted = pngInfo(`${IOS_SET}/${IOS_FILES.tinted}`);
    [light, dark, tinted].forEach(i => { expect(i.width).toBe(1024); expect(i.height).toBe(1024); });
    expect(light.alpha).toBe(false);
    expect(dark.alpha).toBe(true); // see-through: iOS draws its own dark background
    expect(tinted.alpha).toBe(false);
  });

  it('Android: foreground, background and Themed layers at 72 dp, the Android 7 icons at 48 dp, in every density', () => {
    for (const [density, scale] of Object.entries(DENSITIES)) {
      const layer = Math.round(LAYER_DP * scale);
      const legacy = Math.round(LEGACY_DP * scale);
      for (const f of ['ic_launcher_foreground', 'ic_launcher_background', 'ic_launcher_monochrome']) {
        const i = pngInfo(`${RES}/mipmap-${density}/${f}.png`);
        expect([density, f, i.width, i.height]).toEqual([density, f, layer, layer]);
      }
      expect(pngInfo(`${RES}/mipmap-${density}/ic_launcher_monochrome.png`).alpha).toBe(true);
      for (const f of ['ic_launcher', 'ic_launcher_round']) {
        const i = pngInfo(`${RES}/mipmap-${density}/${f}.png`);
        expect([density, f, i.width]).toEqual([density, f, legacy]);
      }
    }
  });

  it('Android: both adaptive icons carry the Themed (monochrome) layer; the launch-screen icon is its own', () => {
    for (const f of ['ic_launcher', 'ic_launcher_round']) {
      const xml = lf(readFileSync(at(`${RES}/mipmap-anydpi-v26/${f}.xml`), 'utf8'));
      expect(xml).toBe(ADAPTIVE_XML);
      expect(xml).toContain('<monochrome>');
      expect(xml).toContain('@mipmap/ic_launcher_monochrome');
    }
    expect(existsSync(at(`${RES}/mipmap-anydpi-v26/ic_stackd.xml`))).toBe(true);
  });

  it('`npm run assets:gen` ends with the icon step, so @capacitor/assets never wins', () => {
    const pkg = JSON.parse(readFileSync(at('package.json'), 'utf8'));
    expect(pkg.scripts['assets:gen']).toMatch(/capacitor-assets generate && node tools\/app-icon\.cjs$/);
  });

  it.skipIf(!sharp)('the logo is 58% of the icon\'s width and centred, in every version', async () => {
    expect(LOGO_WIDTH).toBe(0.58);
    const near = (v, target, tol) => expect(Math.abs(v - target)).toBeLessThan(tol);
    const light = await logoBox(`${IOS_SET}/${IOS_FILES.light}`, (r, g, b) => Math.min(r, g, b) < 128);
    const dark = await logoBox(`${IOS_SET}/${IOS_FILES.dark}`, (r, g, b, a) => a > 128);
    const tinted = await logoBox(`${IOS_SET}/${IOS_FILES.tinted}`, (r) => r > 128);
    const themed = await logoBox(`${RES}/mipmap-xxxhdpi/ic_launcher_monochrome.png`, (r, g, b, a) => a > 128);
    const fg = await logoBox(`${RES}/mipmap-xxxhdpi/ic_launcher_foreground.png`, (r, g, b, a) => a > 128);
    for (const box of [light, dark, tinted, themed, fg]) {
      near(box.w, LOGO_WIDTH, 0.015);
      near(box.cx, 0.5, 0.01);
      near(box.cy, 0.5, 0.01);
    }
    near(light.h, 0.41, 0.015);
  });
});
