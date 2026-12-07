// Renders the source app-icon and splash images into assets/ (v1.16: moved
// here from the repo root, where it looked like build output).
//
//   node tools/assets.cjs          icons + splash
//   node tools/assets.cjs icons    icons only (the splash art is left alone)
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

async function generateSplash(page) {
  // splash.png (White background, logo + text, 2732x2732)
  await page.setViewportSize({ width: 2732, height: 2732 });
  await page.setContent(`
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@800&display=swap');
      body {
        margin: 0; padding: 0; background: #ffffff;
        display: flex; flex-direction: column; justify-content: center; align-items: center;
        height: 100vh; gap: 88px;
      }
      /* Logo size calculated precisely to match 120px CSS width after Android centerCrop */
      .logo-container { width: 380px; height: 292px; }
      h1 {
        font-family: 'Manrope', sans-serif;
        font-weight: 800;
        font-size: 110px;
        color: #111111;
        letter-spacing: -0.02em;
        margin: 0;
      }
    </style>
    <div class="logo-container">
      ${svgLogo}
    </div>
    <h1>Stack'd</h1>
  `);
  await page.waitForFunction('document.fonts.status === "loaded"');
  await page.screenshot({ path: out('splash.png') });
}

async function generateAssets() {
  const { chromium } = require('playwright');
  const iconsOnly = process.argv.includes('icons');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await generateIcons(page);
  if (!iconsOnly) await generateSplash(page);
  await browser.close();
  console.log(iconsOnly ? 'Icon sources generated.' : 'Assets generated successfully.');
}

module.exports = { LOGO_WIDTH };

if (require.main === module) generateAssets().catch((e) => { console.error(e); process.exit(1); });
