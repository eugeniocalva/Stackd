// Renders the source app-icon and splash images into assets/ (v1.16: moved
// here from the repo root, where it looked like build output).
//
//   node tools/assets.cjs          icons + splash
//   node tools/assets.cjs icons    icons only (the splash art is left alone)
//   node tools/assets.cjs splash   the launch screen only
//
// assets/*.png are the SOURCES. `npm run assets:gen` expands them into every
// Android and iOS file: @capacitor/assets (splash screens) and then
// tools/app-icon.cjs (the app icon, 1.4.0 AI-2). Re-run this only when the
// logo itself changes.
//
// 1.4.0 (AI-1, docs/app-icon-plan.md): the logo is 58% of the icon's width
// (it was 37%), and the icon has Dark, Tinted and Android Themed versions.
// Every version is derived from ONE light rendering: a pixel's darkness becomes
// the logo, so the white gaps between the three layers stay real gaps.
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const out = (f) => path.join(ROOT, 'assets', f);
// sharp comes with @capacitor/assets (a devDependency); loaded on first use,
// so the unit tests can read this file's constants without it
let _sharp = null;
const sharp = (...a) => (_sharp || (_sharp = require('sharp')))(...a);

const svgLogo = `
<svg viewBox="0 0 130 100" xmlns="http://www.w3.org/2000/svg" style="width: 100%; height: 100%;">
  <!-- Bottom layer -->
  <polygon points="10,70 45,52 80,70 45,88" fill="#111111"/>
  <!-- Middle layer -->
  <polygon points="10,50 45,32 80,50 45,68" fill="#111111" stroke="#ffffff" stroke-width="5" stroke-linejoin="miter"/>
  <!-- Top layer -->
  <polygon points="10,30 45,12 80,30 45,48" fill="#111111" stroke="#ffffff" stroke-width="5" stroke-linejoin="miter"/>

  <!-- Arrow shaft -->
  <rect x="94" y="40" width="12" height="48" fill="#111111"/>
  <!-- Arrow head -->
  <polygon points="80,40 100,10 120,40" fill="#111111"/>
</svg>
`;

const ICON = 1024;
// The logo's ink spans x 10..120 of the 130-wide viewBox: the box is sized so
// the ink is LOGO_WIDTH of the tile.
const LOGO_WIDTH = 0.58;
const LOGO_INK = 110 / 130;
const LOGO_COLOR = 0x11; // #111111

async function renderLight(page) {
  const w = Math.round(LOGO_WIDTH * ICON / LOGO_INK);
  const h = Math.round(w * 100 / 130);
  await page.setViewportSize({ width: ICON, height: ICON });
  await page.setContent(`
    <style>
      body { margin: 0; padding: 0; background: #ffffff; display: flex; justify-content: center; align-items: center; height: 100vh; }
      .logo-container { width: ${w}px; height: ${h}px; }
    </style>
    <div class="logo-container">
      ${svgLogo}
    </div>
  `);
  return page.screenshot();
}

// One channel per pixel: 0 = background, 255 = logo (from the light rendering)
async function inkOf(lightPng) {
  const { data } = await sharp(lightPng).greyscale().raw().toBuffer({ resolveWithObject: true });
  const ink = Buffer.alloc(ICON * ICON);
  for (let i = 0; i < ink.length; i++) {
    const v = Math.round((255 - data[i]) * 255 / (255 - LOGO_COLOR));
    ink[i] = v < 0 ? 0 : (v > 255 ? 255 : v);
  }
  return ink;
}

// RGBA with one colour and the ink as alpha (transparent background)
function rgbaOf(ink, rgb) {
  const px = Buffer.alloc(ICON * ICON * 4);
  for (let i = 0; i < ink.length; i++) {
    px[i * 4] = rgb; px[i * 4 + 1] = rgb; px[i * 4 + 2] = rgb; px[i * 4 + 3] = ink[i];
  }
  return sharp(px, { raw: { width: ICON, height: ICON, channels: 4 } }).png();
}

async function generateIcons(page) {
  const light = await renderLight(page);
  const ink = await inkOf(light);
  // icon.png: the light icon; no alpha channel (App Store Connect refuses one)
  await sharp(light).flatten({ background: '#ffffff' }).removeAlpha().png().toFile(out('icon.png'));
  // icon-foreground.png: Android's foreground layer (over the white background layer)
  await rgbaOf(ink, LOGO_COLOR).toFile(out('icon-foreground.png'));
  // icon-background.png: solid white
  await sharp({ create: { width: ICON, height: ICON, channels: 3, background: '#ffffff' } }).png().toFile(out('icon-background.png'));
  // icon-dark.png: iPhone Dark — a white logo; iOS draws its own dark background behind it
  await rgbaOf(ink, 0xff).toFile(out('icon-dark.png'));
  // icon-tinted.png: iPhone Tinted — grayscale, white logo on black; iOS tints it
  await sharp(ink, { raw: { width: ICON, height: ICON, channels: 1 } }).toColourspace('srgb').removeAlpha().png().toFile(out('icon-tinted.png'));
  // icon-monochrome.png: Android Themed — the launcher reads only its alpha
  await rgbaOf(ink, 0xff).toFile(out('icon-monochrome.png'));
}

// 1.4.0 (LS-1, docs/launch-screen-plan.md): the launch screen is the one-line
// lockup (logo left of "Stack'd") in white on pure black, in every mode. iOS
// shows the 2732 px square scaled to the screen's HEIGHT, so the lockup is
// SPLASH_LOCKUP_W px wide: 44% of an iPhone 16 Pro's width (874 x 402 pt).
const SPLASH = 2732;
const SPLASH_LOCKUP_W = 553;
// The logo is 1.45 x the name's letters high, 0.3 x its own height from them.
const LOCKUP_MARK_H = 1.45;
const LOCKUP_GAP = 0.30;

// The lockup, drawn black on white at a large size in the page (Manrope 800,
// the app's own font file: no network), then turned into a white lockup on
// transparent: a pixel's darkness becomes its opacity, so the gaps between the
// logo's three layers stay see-through. Returns a tight PNG.
async function renderLockup(page) {
  const font = require('fs').readFileSync(path.join(ROOT, 'src/fonts/manrope-latin.woff2')).toString('base64');
  const markSvg = svgLogo
    .replace('viewBox="0 0 130 100"', 'viewBox="10 10 110 78"')
    .replace(/#111111/g, '#000000')
    .replace(' style="width: 100%; height: 100%;"', '');
  await page.setViewportSize({ width: 800, height: 600 });
  await page.setContent('<html><body></body></html>');
  const dataUrl = await page.evaluate(async ({ font, markSvg, markH, gapK }) => {
    const face = new FontFace('Manrope', `url(data:font/woff2;base64,${font})`, { weight: '200 800' });
    await face.load();
    document.fonts.add(face);
    const SIZE = 400;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `800 ${SIZE}px Manrope`;
    probe.letterSpacing = `${-0.02 * SIZE}px`;
    const m = probe.measureText("Stack'd");
    const textH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const textW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const mh = Math.round(textH * markH);
    const mw = Math.round(mh * 110 / 78);
    const gap = Math.round(mh * gapK);
    const pad = 40;
    const W = Math.ceil(pad * 2 + mw + gap + textW);
    const H = Math.ceil(pad * 2 + Math.max(mh, textH));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markSvg.replace('<svg ', `<svg width="${mw}" height="${mh}" `));
    await img.decode();
    const cy = H / 2;
    ctx.drawImage(img, pad, Math.round(cy - mh / 2), mw, mh);
    ctx.font = `800 ${SIZE}px Manrope`;
    ctx.letterSpacing = `${-0.02 * SIZE}px`;
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'alphabetic';
    // the letters' ink is centred on the logo's centre
    const baseline = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    ctx.fillText("Stack'd", pad + mw + gap + m.actualBoundingBoxLeft, baseline);
    // darkness -> white with that opacity
    const d = ctx.getImageData(0, 0, W, H);
    let x0 = W, x1 = -1, y0 = H, y1 = -1;
    for (let i = 0; i < d.data.length; i += 4) {
      const a = 255 - d.data[i];
      d.data[i] = 255; d.data[i + 1] = 255; d.data[i + 2] = 255; d.data[i + 3] = a;
      if (a > 0) {
        const p = i / 4, x = p % W, y = (p - x) / W;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    const t = document.createElement('canvas'); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1;
    const tc = t.getContext('2d');
    ctx.putImageData(d, 0, 0);
    tc.drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height);
    return t.toDataURL('image/png');
  }, { font, markSvg, markH: LOCKUP_MARK_H, gapK: LOCKUP_GAP });
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

async function generateSplash(page) {
  const lockup = await renderLockup(page);
  // splash-lockup.png: the white lockup on transparent, tight (Android's launch icon)
  await sharp(lockup).png().toFile(out('splash-lockup.png'));
  const meta = await sharp(lockup).metadata();
  const w = SPLASH_LOCKUP_W;
  const h = Math.round(meta.height * w / meta.width);
  const small = await sharp(lockup).resize(w, h, { kernel: 'lanczos3' }).png().toBuffer();
  const square = await sharp({ create: { width: SPLASH, height: SPLASH, channels: 3, background: '#000000' } })
    .composite([{ input: small, left: Math.round((SPLASH - w) / 2), top: Math.round((SPLASH - h) / 2) }])
    .removeAlpha().png().toBuffer();
  // the same black page in every appearance (owner, 2026-12-07)
  await sharp(square).toFile(out('splash.png'));
  await sharp(square).toFile(out('splash-dark.png'));
}

async function generateAssets() {
  const { chromium } = require('playwright');
  const only = ['icons', 'splash'].find(a => process.argv.includes(a));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  if (only !== 'splash') await generateIcons(page);
  if (only !== 'icons') await generateSplash(page);
  await browser.close();
  console.log(only ? `Sources generated (${only}).` : 'Assets generated successfully.');
}

module.exports = { LOGO_WIDTH, SPLASH, SPLASH_LOCKUP_W };

if (require.main === module) generateAssets().catch((e) => { console.error(e); process.exit(1); });
