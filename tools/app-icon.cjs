// 1.4.0 (AI-2, docs/app-icon-plan.md): writes every app-icon file of the
// iPhone and Android projects from the sources in assets/ (tools/assets.cjs).
//
//   node tools/app-icon.cjs        (also the last step of `npm run assets:gen`)
//
// It runs after @capacitor/assets, which only knows a single light icon: this
// step adds what that tool can't make (iPhone Dark + Tinted, Android Themed)
// and replaces its icon files, so running the whole chain again never loses
// them. The splash screens and Android's launch-screen icon (ic_stackd*) are
// not touched.
const fs = require('fs');
const path = require('path');
// sharp comes with @capacitor/assets (a devDependency); loaded on first use,
// so the unit tests can read this file's constants without it
let _sharp = null;
const sharp = (...a) => (_sharp || (_sharp = require('sharp')))(...a);

const ROOT = path.resolve(__dirname, '..');
const src = (f) => path.join(ROOT, 'assets', f);
const IOS_SET = path.join(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset');
const RES = path.join(ROOT, 'android/app/src/main/res');

// Android densities: px per dp
const DENSITIES = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
// The foreground and Themed layers are drawn inside a 16.7% inset of the
// 108 dp icon, that is 72 dp: they are made at exactly that size
// (capacitor-assets made them at 48 dp, stretched 1.5x on the phone). The
// white background fills the whole 108 dp with no inset: inset, it ended a
// hair short of the visible icon and the launcher showed a black sliver on
// its right and bottom edges.
const LAYER_DP = 72;
// The old-style icons (Android 7, before adaptive icons) are 48 dp.
const LEGACY_DP = 48;

const IOS_FILES = {
  light: 'AppIcon-512@2x.png',
  dark: 'AppIcon-512@2x-dark.png',
  tinted: 'AppIcon-512@2x-tinted.png'
};

const ADAPTIVE_XML = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="16.7%" />
    </foreground>
    <monochrome>
        <inset android:drawable="@mipmap/ic_launcher_monochrome" android:inset="16.7%" />
    </monochrome>
</adaptive-icon>
`;

function iosContents() {
  const image = (filename, value) => Object.assign(
    value ? { appearances: [{ appearance: 'luminosity', value }] } : {},
    { filename, idiom: 'universal', platform: 'ios', size: '1024x1024' }
  );
  return JSON.stringify({
    images: [image(IOS_FILES.light), image(IOS_FILES.dark, 'dark'), image(IOS_FILES.tinted, 'tinted')],
    info: { author: 'xcode', version: 1 }
  }, null, 2) + '\n';
}

async function writeIos() {
  fs.mkdirSync(IOS_SET, { recursive: true });
  // the light icon is also the App Store icon: no alpha channel
  await sharp(src('icon.png')).flatten({ background: '#ffffff' }).removeAlpha().png().toFile(path.join(IOS_SET, IOS_FILES.light));
  await sharp(src('icon-dark.png')).png().toFile(path.join(IOS_SET, IOS_FILES.dark));
  await sharp(src('icon-tinted.png')).removeAlpha().png().toFile(path.join(IOS_SET, IOS_FILES.tinted));
  fs.writeFileSync(path.join(IOS_SET, 'Contents.json'), iosContents());
}

async function writeAndroid() {
  for (const [density, scale] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${density}`);
    fs.mkdirSync(dir, { recursive: true });
    const layer = Math.round(LAYER_DP * scale);
    const legacy = Math.round(LEGACY_DP * scale);
    const resize = (file, size) => sharp(src(file)).resize(size, size, { kernel: 'lanczos3' });
    await resize('icon-foreground.png', layer).png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
    await resize('icon-background.png', layer).removeAlpha().png().toFile(path.join(dir, 'ic_launcher_background.png'));
    await resize('icon-monochrome.png', layer).png().toFile(path.join(dir, 'ic_launcher_monochrome.png'));
    // Android 7: the square icon with capacitor-assets' 8 px clear margin, and the round one
    const pad = 8;
    const inner = await resize('icon.png', Math.max(1, legacy - pad * 2)).png().toBuffer();
    await sharp(inner).extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png().toFile(path.join(dir, 'ic_launcher.png'));
    const circle = Buffer.from(`<svg width="${legacy}" height="${legacy}"><circle cx="${legacy / 2}" cy="${legacy / 2}" r="${legacy / 2}" fill="#ffffff"/></svg>`);
    const full = await resize('icon.png', legacy).ensureAlpha().png().toBuffer();
    await sharp(full).composite([{ input: circle, blend: 'dest-in' }]).png().toFile(path.join(dir, 'ic_launcher_round.png'));
  }
  const anydpi = path.join(RES, 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpi, { recursive: true });
  fs.writeFileSync(path.join(anydpi, 'ic_launcher.xml'), ADAPTIVE_XML);
  fs.writeFileSync(path.join(anydpi, 'ic_launcher_round.xml'), ADAPTIVE_XML);
}

module.exports = { DENSITIES, LAYER_DP, LEGACY_DP, IOS_FILES, iosContents, ADAPTIVE_XML };

if (require.main === module) {
  (async () => {
    await writeIos();
    await writeAndroid();
    console.log('App icon written (iPhone: light, dark, tinted; Android: adaptive + themed + legacy).');
  })().catch((e) => { console.error(e); process.exit(1); });
}
