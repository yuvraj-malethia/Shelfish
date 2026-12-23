// 3.2.0 polish: dialogs fade once (never again on a redraw), Backups opens
// filled, flat buttons keep their size, the Google Drive line reads as one
// line, and the new look: softer light colours, the glow of where you are, and
// a book page that glows in a real colour from its cover.
const { app, nativeTheme, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = process.env.SHELF_TEST_DIR;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

app.setPath('userData', dir); // never %APPDATA%\Electron
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
require(path.join(root, 'src', 'main.js'));

// A cover drawn in memory: a background colour with one block of another colour.
function cover(bg, block, share) {
  const w = 60; const h = 90;
  const buf = Buffer.alloc(w * h * 4);
  const rows = Math.round(h * share);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = y < rows ? block : bg;
      const i = (y * w + x) * 4;
      buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = 255; // BGRA
    }
  }
  return nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG();
}
const hue = (hex) => {
  const n = parseInt(hex.slice(1), 16); const r = n >> 16; const g = (n >> 8) & 255; const b = n & 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min;
  if (!d) return -1;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

app.once('browser-window-created', (_e, win) => win.webContents.once('did-finish-load', async () => {
  const js = (code) => win.webContents.executeJavaScript(code);
  const until = async (code, ms = 6000) => { for (let t = 0; t < ms; t += 100) { if (await js(code)) return true; await wait(100); } return false; };
  try {
    // The window is called Backups now: no message may send people to "Settings".
    const said = ['src/renderer/welcome.js', 'src/gdrive.js'].map((f) => fs.readFileSync(path.join(root, f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')).join('\n');
    check('no message points people to a "Settings" window', !/(in|from|open) Settings|Settings can/.test(said));
    nativeTheme.themeSource = 'light';
    await wait(800);

    // --- Dialogs: one fade, when they open ------------------------------------------------
    await js(`openKeys()`);
    await until(`$('#keys').open`);
    check('a dialog still fades in when it opens', await js(`document.getAnimations().some((a) => a.effect && a.effect.target === $('#keys'))`));
    await wait(400);
    await js(`document.querySelector('[data-keys="qk-toggle"]').click()`);
    await wait(60);
    check('a redraw inside an open dialog plays no fade (no blink)', await js(`!document.getAnimations().some((a) => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#keys') && a.playState === 'running')`));
    await js(`document.querySelector('[data-keys="qk-toggle"]').click(); $('#keys').close()`);

    // --- Backups: filled before it shows, named Backups -------------------------------------
    const filled = await js(`new Promise((done) => {
      const dlg = $('#settings');
      const watch = new MutationObserver(() => { if (dlg.open) { watch.disconnect(); done($('#set-backup').innerHTML.trim().length > 0); } });
      watch.observe(dlg, { attributes: true, attributeFilter: ['open'] });
      openSettings();
    })`);
    check('Backups is already filled in when it appears', filled);
    check('Settings opens on its Backups part', await js(`$('#settings .sheet-head h2').textContent === 'Settings' && !!document.querySelector('#settings [data-part="backups"].on')`));
    check('a status line flows as one line (not split into columns)', await js(`getComputedStyle($('#settings .set-state')).display === 'block'`));
    const sizes = await js(`[$('#settings .round-btn.flat').getBoundingClientRect().height, ($('#settings .pill-btn.flat') || $('#settings .pill-btn')).getBoundingClientRect().height]`);
    check('the X button keeps its full size', sizes[0] >= 36, `${sizes[0]}px`);
    check('flat pill buttons keep their full size', sizes[1] >= 32, `${sizes[1]}px`);
    await js(`$('#settings').close()`);

    // Lying books in the Library still have their own look.
    await js(`setLibrary('libraryLook', 'spines'); setLibrary('libraryPiles', true); state.readingTab = 'library'; go('reading')`);
    const lying = await until(`!!document.querySelector('.spines .lying')`);
    check('books lying flat in the Library are still drawn', !lying || (await js(`document.querySelector('.spines .lying').getBoundingClientRect().height > 8`)), lying ? '' : '(no pile with this many books)');

    // --- The new look ------------------------------------------------------------------
    const css = (name) => js(`getComputedStyle(document.documentElement).getPropertyValue('${name}').trim()`);
    check('light boxes are softer than white', (await css('--surface')) === '#f7f5f1', await css('--surface'));
    await js(`go('home')`);
    check('Home glows orange (no place colour set)', (await css('--place')) === '' && /gradient/.test(await js(`getComputedStyle(document.documentElement).backgroundImage`)));
    await js(`showCategory('listen'); go('shelf')`);
    await wait(300);
    const flag = await js(`$('#shelf-tabs .flag.on').style.getPropertyValue('--c')`);
    const flagColour = await js(`getComputedStyle($('#shelf-tabs .flag.on')).getPropertyValue('--c').trim()`);
    check("the Shelf glows in the open category's colour", Boolean(flag) && (await css('--place')) === flagColour, `${flagColour} / ${await css('--place')}`);
    check("the open tab's sheet takes its colour", await js(`$('.tabsheet').style.getPropertyValue('--c')`) === flag);
    await js(`showCategory('all'); go('home')`);

    // Cover colours: the rule.
    const { glowColor, spineColor } = require(path.join(root, 'src', 'cover-tools.js'));
    const red = glowColor(cover([200, 40, 30], [200, 40, 30], 0));
    check('a colourful cover glows in its own colour', Math.abs(hue(red) - 4) < 12, red);
    const black = glowColor(cover([4, 4, 6], [80, 60, 160], 0.3));
    check('a black cover glows in the colour that covers most of it (purple)', hue(black) > 240 && hue(black) < 275, black);
    const white = glowColor(cover([250, 250, 250], [120, 170, 140], 0.25));
    check('a white cover with a green title glows green', hue(white) > 120 && hue(white) < 170, white);
    const grey = glowColor(cover([128, 128, 128], [40, 40, 40], 0.5));
    check('a cover with no colour at all gives none (the page glows orange)', grey === '', grey);
    check('the spine colour is unchanged by this', spineColor(cover([200, 40, 30], [200, 40, 30], 0)) === red);

    // A book's page: the glow follows its cover, saved like the spine colour.
    const book = await js(`(state.data.items.find((i) => i.kind && i.image && !i.color) || {}).id`);
    check('there is a book with a cover to try', Boolean(book));
    await js(`openBook(${JSON.stringify(book)})`);
    const saved = async () => (JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8')).items.find((i) => i.id === book) || {});
    let item = {};
    for (let t = 0; t < 60; t++) { item = await saved(); if (String(item.spineFor || '').endsWith('|3')) break; await wait(100); }
    check('opening a book page works out and saves its cover colours', String(item.spineFor || '').endsWith('|3') && 'glowColor' in item, `${item.spineColor} / ${item.glowColor}`);
    check('the book page is marked for its stronger glow', await js(`document.documentElement.classList.contains('on-book')`));
    const place = await css('--place');
    check("the book page glows in its cover's colour (or orange when it has none)", item.glowColor ? /^hsl\(/.test(place) : place === '', place);
    await js(`go('home')`);
    check('leaving the book page drops its colour', (await css('--place')) === '' && !(await js(`document.documentElement.classList.contains('on-book')`)));

    // Dark: the same glow, worked out again for the dark page.
    nativeTheme.themeSource = 'dark';
    await wait(800);
    await js(`openBook(${JSON.stringify(book)})`);
    await wait(300);
    const darkPlace = await css('--place');
    check('dark book pages glow too', item.glowColor ? /^hsl\(/.test(darkPlace) : darkPlace === '', darkPlace);
    check('dark keeps its own colours', (await css('--surface')) === '#1b1b1b');
    await js(`go('home')`);
    nativeTheme.themeSource = 'light';
  } catch (err) {
    fail++;
    console.log('FAIL', 'test crashed', err.stack);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  app.exit(fail ? 1 : 0);
}));
