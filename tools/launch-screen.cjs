// 1.4.0 (LS-3, docs/launch-screen-plan.md): writes Android's launch-screen
// drawable from assets/splash-lockup.png (tools/assets.cjs).
//
//   node tools/launch-screen.cjs   (also the last step of `npm run assets:gen`)
//
// Android shows its system launch screen (core-splashscreen): one icon in the
// middle of windowSplashScreenBackground. The icon is the one-line lockup in
// white on a transparent 288 dp canvas (the size for an icon without a
// background); the lockup is 180 dp wide, so it stays inside the 192 dp
// circle the system keeps visible. styles.xml points the launch theme at it.
const fs = require('fs');
const path = require('path');
// sharp comes with @capacitor/assets (a devDependency); loaded on first use,
// so the unit tests can read this file's constants without it
let _sharp = null;
const sharp = (...a) => (_sharp || (_sharp = require('sharp')))(...a);

const ROOT = path.resolve(__dirname, '..');
const RES = path.join(ROOT, 'android/app/src/main/res');
const DENSITIES = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const CANVAS_DP = 288;
const LOCKUP_DP = 180;
const NAME = 'splash_lockup.png';

async function writeAndroid() {
  const src = path.join(ROOT, 'assets', 'splash-lockup.png');
  const meta = await sharp(src).metadata();
  for (const [density, scale] of Object.entries(DENSITIES)) {
    const canvas = Math.round(CANVAS_DP * scale);
    const w = Math.round(LOCKUP_DP * scale);
    const h = Math.round(meta.height * w / meta.width);
    const lockup = await sharp(src).resize(w, h, { kernel: 'lanczos3' }).png().toBuffer();
    const dir = path.join(RES, `drawable-${density}`);
    fs.mkdirSync(dir, { recursive: true });
    await sharp({ create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: lockup, left: Math.round((canvas - w) / 2), top: Math.round((canvas - h) / 2) }])
      .png().toFile(path.join(dir, NAME));
  }
}

module.exports = { DENSITIES, CANVAS_DP, LOCKUP_DP, NAME };

if (require.main === module) {
  writeAndroid()
    .then(() => console.log('Launch screen written (Android drawable).'))
    .catch((e) => { console.error(e); process.exit(1); });
}
