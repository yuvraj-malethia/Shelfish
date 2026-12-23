// Layout sweep: every screen, menu and window, at small and large window
// sizes, display scales and both themes, checked the way a person would notice
// trouble: nothing scrolls sideways, no window sticks out of the screen, no
// button is hidden behind something else or too small, no label is cut off
// without a "...". SHELF_LAYOUT_SHOTS=<folder> also saves a picture of each.
const { app, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = process.env.SHELF_TEST_DIR;
const shots = process.env.SHELF_LAYOUT_SHOTS;
// SHELF_LAYOUT_TEXT=<folder>: also save every place's words (visible text plus
// title / aria-label / placeholder / alt) and a lossless picture, to compare
// two versions of the app word for word and pixel for pixel.
const textDir = process.env.SHELF_LAYOUT_TEXT;
const TEXT = `(() => {
  const attrs = [];
  for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]')) {
    if (!el.getClientRects().length) continue;
    for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (el.hasAttribute(a)) attrs.push(a + '=' + el.getAttribute(a));
  }
  return document.body.innerText + '\\n---attributes---\\n' + attrs.join('\\n');
})()`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

// Window sizes people really have (content area), and display scales.
const SIZES = (process.env.SHELF_LAYOUT_SIZES || '1024x640,1366x768,1920x1040').split(',').map((s) => s.split('x').map(Number));
const SCALES = (process.env.SHELF_LAYOUT_SCALES || '1').split(',').map(Number);
app.commandLine.appendSwitch('force-device-scale-factor', String(SCALES[0]));
app.setPath('userData', dir); // never %APPDATA%\Electron
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
require(path.join(root, 'src', 'main.js'));

// Every place, as code run in the page. Each leaves the page showing it.
const PLACES = [
  ['home', `await go('home')`],
  ['shelf-all', `showCategory('all'); await go('shelf')`],
  ['shelf-cat', `showCategory(visibleCategories()[1].id); await go('shelf')`],
  ['shelf-list', `const c = visibleCategories()[1].id; state.data.settings.shelfViews = { ...(state.data.settings.shelfViews || {}), [c]: 'list' }; showCategory(c); await go('shelf')`],
  ['shelf-search', `showCategory('all'); state.filter.query = 'the'; await go('shelf')`],
  ['books', `state.filter.query = ''; state.readingTab = 'reading'; await go('reading')`],
  ['library-years', `state.readingTab = 'library'; state.data.settings.libraryLook = 'years'; await go('reading')`],
  ['library-shelf', `state.data.settings.libraryLook = 'shelf'; await go('reading')`],
  ['library-spines', `state.data.settings.libraryLook = 'spines'; await go('reading')`],
  ['gallery', `state.readingTab = 'gallery'; await go('reading')`],
  ['book', `openBook(state.data.items.find((i) => i.kind && i.image).id, 'moments')`],
  ['book-characters', `openBook(state.bookId, 'characters')`],
  ['book-gallery', `openBook(state.bookId, 'gallery')`],
  ['look-card', `openBook(state.bookId, 'moments'); await new Promise((r) => setTimeout(r, 200)); openLookCard(document.querySelector('[data-action="bp-look"]') || document.querySelector('.bp-side button'))`],
  ['log', `closeLookCard(); await go('log')`],
  ['menu', `await go('home'); toggleMenu(document.querySelector('[data-action="menu"]'))`],
  ['status-menu', `closeMenu(); showCategory('all'); await go('shelf'); document.querySelector('[data-action="status-menu"]').click()`],
  ['later-menu', `await go('home'); const b = document.querySelector('.poster [data-action="later-menu"]'); if (b) b.click()`],
  ['library-view', `state.readingTab = 'library'; await go('reading'); document.querySelector('[data-action="library-view"]').click()`],
  ['editor-new', `await go('home'); openEditor(null)`],
  ['editor-book', `openEditor(state.data.items.find((i) => i.kind && i.image))`],
  ['categories', `openCategories()`],
  ['backups', `await openSettings()`],
  ['keys', `await openKeys()`],
  ['about', `await openAbout()`],
  ['trash', `openTrash()`],
  ['import', `await openImport()`],
  ['paste-list', `state.readingTab = 'reading'; await go('reading'); openBulk()`],
  ['welcome', `await openWelcome(false)`],
];

// What a person would notice, measured in the page.
const AUDIT = `(() => {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const problems = [];
  const name = (el) => (el.getAttribute('title') || el.textContent || el.className || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40);
  if (document.documentElement.scrollWidth > vw + 1) problems.push('the page scrolls sideways by ' + (document.documentElement.scrollWidth - vw) + 'px');
  const dlg = [...document.querySelectorAll('dialog[open]')].pop();
  const scope = dlg || document;
  if (dlg) {
    const s = (dlg.querySelector('.sheet') || dlg).getBoundingClientRect();
    if (s.left < -1 || s.top < -1 || s.right > vw + 1 || s.bottom > vh + 1) problems.push('the window sticks out of the screen');
  }
  for (const pop of document.querySelectorAll('.popover, #menu:not([hidden]), .look-card')) {
    const r = pop.getBoundingClientRect();
    if (r.width && (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)) problems.push((pop.id || pop.className) + ' sticks out of the screen');
  }
  const covers = [...document.querySelectorAll('.dock, #toasts, .pick-bar')].map((e) => e.getBoundingClientRect());
  const under = (x, y) => covers.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  const topLayer = [...document.querySelectorAll('.popover, #menu:not([hidden]), .look-card')];
  for (const el of scope.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [tabindex="0"]')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > vw || y > vh) continue; // scrolled out of view: fine
    // Scrolled out of its own scroll area (a window's middle, a long menu): fine.
    let box = el.parentElement; let clipped = false;
    while (box && box !== document.body) {
      const o = getComputedStyle(box);
      if (/(auto|scroll|hidden|clip)/.test(o.overflowY + o.overflowX)) {
        const q = box.getBoundingClientRect();
        // Within a pixel of a scroll box's edge counts as scrolled out of view:
        // the browser rounds the point, and on Linux's wider fonts a tick box
        // in About landed half a pixel above the edge and "hit" the footer.
        if (y < q.top + 1 || y > q.bottom - 1 || x < q.left + 1 || x > q.right - 1) { clipped = true; break; }
      }
      box = box.parentElement;
    }
    if (clipped) continue;
    if (el.closest('.peek, .spines, .lying, .pile')) continue; // spines are packed edge to edge on purpose
    if (!dlg && under(x, y) && !el.closest('.dock, #toasts, .pick-bar')) continue; // behind the floating dock: scrolls clear
    if (!dlg && !el.closest('.popover, #menu, .look-card') && topLayer.some((p) => { const q = p.getBoundingClientRect(); return x >= q.left && x <= q.right && y >= q.top && y <= q.bottom; })) continue; // under an open menu: fine
    const hit = document.elementFromPoint(x, y);
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) problems.push('"' + name(el) + '" is covered by ' + (hit.className || hit.tagName));
    if ((el.matches('button, a[href]')) && (r.height < 22 || r.width < 22) && !el.closest('.stars, .heat, .swatches, .link-btn') && !el.matches('.link-btn')) problems.push('"' + name(el) + '" is only ' + Math.round(r.width) + 'x' + Math.round(r.height) + 'px');
  }
  for (const el of scope.querySelectorAll('button, .flag span, h1, h2, h3, .chip, .pill-btn span, label')) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!r.width || cs.overflow === 'visible' || cs.textOverflow === 'ellipsis' || el.closest('.spines, .lying, .pile')) continue;
    if (el.scrollWidth > el.clientWidth + 2 && cs.whiteSpace === 'nowrap') problems.push('"' + name(el) + '" is cut off');
  }
  return [...new Set(problems)].slice(0, 12);
})()`;

app.once('browser-window-created', (_e, win) => win.webContents.once('did-finish-load', async () => {
  const js = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  const close = async () => {
    await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('.popover').forEach((p) => p.remove()); if (typeof closeMenu === 'function') closeMenu(); if (typeof closeLookCard === 'function') closeLookCard(); document.querySelectorAll('.toast').forEach((t) => t.remove());`);
    await wait(120);
  };
  try {
    if (shots) fs.mkdirSync(shots, { recursive: true });
    if (textDir) fs.mkdirSync(textDir, { recursive: true });
    await wait(1500);
    // Text mode: Home's random pick repeats from run to run, so two snapshots
    // differ only where the app itself changed.
    if (textDir) await js(`let s = 42; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; state.current = null; drawNext();`);
    // The sample shelf gets a note, a character and a gallery picture, so every tab has something.
    for (const theme of ['light', 'dark']) {
      nativeTheme.themeSource = theme;
      for (const [w, h] of SIZES) {
        win.setContentSize(w, h);
        await wait(500);
        for (const [place, code] of PLACES) {
          await close();
          try { await js(code); } catch (err) { check(`${place} opens (${w}x${h} ${theme})`, false, err.message); continue; }
          await wait(place.startsWith('library') || place === 'book' ? 700 : 350);
          const problems = await win.webContents.executeJavaScript(AUDIT);
          check(`${place} at ${w}x${h} x${SCALES[0]} ${theme}`, !problems.length, problems.join('; '));
          if (shots) fs.writeFileSync(path.join(shots, `${theme}-${w}x${h}-x${SCALES[0]}-${place}.jpg`), (await win.webContents.capturePage()).toJPEG(75));
          if (textDir) {
            const name = `${theme}-${w}x${h}-${place}`;
            fs.writeFileSync(path.join(textDir, name + '.txt'), await win.webContents.executeJavaScript(TEXT));
            fs.writeFileSync(path.join(textDir, name + '.png'), (await win.webContents.capturePage()).toPNG());
          }
        }
      }
    }
    await close();
  } catch (err) {
    fail++;
    console.log('FAIL', 'test crashed', err.stack);
  }
  nativeTheme.themeSource = 'system';
  console.log(`\n${pass} passed, ${fail} failed`);
  app.exit(fail ? 1 : 0);
}));
