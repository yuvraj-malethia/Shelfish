// The AppImage catalog (appimage.github.io) opens an AppImage with a runtime
// that reads only zlib (gzip) or zstd SquashFS. The root "compression":
// "maximum" makes electron-builder pick xz for the AppImage, which the catalog
// can't open ("Squashfs image uses xz compression"), so the AppImage sets its
// own compression. This checks package.json so it never slips back to xz.
const { app } = require('electron');
const path = require('path');

app.setPath('userData', process.env.SHELF_TEST_DIR || app.getPath('temp'));
const pkg = require(path.join(__dirname, '..', 'package.json'));
let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed += 1; console.log('PASS', name); }
  else { failed += 1; console.log('FAIL', name, detail); }
};

const build = pkg.build || {};
const own = build.appImage && build.appImage.compression;
check('the AppImage has its own compression setting', !!own, JSON.stringify(build.appImage));
check('the AppImage uses gzip or zstd, which the catalog can open (not xz)', own === 'gzip' || own === 'zstd', String(own));
check('the AppImage keeps its fixed file name', build.appImage && build.appImage.artifactName === 'Shelfish.AppImage');
check('the other installers keep the smallest compression', build.compression === 'maximum', String(build.compression));
check('Linux still builds the AppImage', (build.linux && build.linux.target || []).includes('AppImage'));

console.log(`${passed} passed, ${failed} failed`);
app.exit(failed ? 1 : 0);
