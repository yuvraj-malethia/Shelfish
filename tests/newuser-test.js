// 3.2.0 for new users: the welcome shows the real screen on each card, empty
// screens show a faded picture and one way to begin, they say a copied link
// goes in with + or Ctrl+V, the Reading screen is called Books (its first
// tab In progress), and a hint you answered never comes back, even after
// the app is opened again. Runs on a brand-new shelf in empty folders.
const { app, nativeTheme } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-new-'));
const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-appdata-')); // nothing to move in from an older Shelf
app.setPath('appData', appData);
app.setPath('userData', dir);
process.env.SHELF_BACKUP_DIR = dir;
for (const key of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) delete process.env[key];
process.env.SHELF_GDRIVE_DIR = path.join(dir, 'no-drive');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8'));

require(path.join(__dirname, '..', 'src', 'main.js'));

let first = true;
app.on('browser-window-created', (_e, win) => {
  if (!first) return;
  first = false;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const errors = [];
    win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
    const text = (sel) => js(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
    try {
      await wait(2500);

      // --- The welcome: a real picture on every card, one line under the title.
      check('the welcome is open on a new shelf', await js(`$('#welcome').open`));
      const cards = await js(`[...document.querySelectorAll('#welcome .welcome-card')].map((c) => ({
        pic: !!c.querySelector('picture.welcome-pic source[media*="dark"]') && !!c.querySelector('picture.welcome-pic img'),
        lines: c.querySelectorAll('p').length, list: c.querySelectorAll('li').length, title: c.querySelector('h2').textContent }))`);
      check('7 cards, each with a picture of the real screen (dark and light)', cards.length === 7 && cards.every((c) => c.pic), JSON.stringify(cards.map((c) => c.pic)));
      check('each card: a title and one line, no list to read', cards.every((c) => c.lines === 1 && c.list === 0));
      await wait(500);
      const loaded = await js(`Promise.all([...document.querySelectorAll('#welcome .welcome-pic img')].map((i) => i.decode().then(() => i.naturalWidth, () => 0)))`);
      check('every picture loads, sharp at 1280 (they ship inside the app)', loaded.length === 7 && loaded.every((w) => w === 1280), JSON.stringify(loaded));
      const files = fs.readdirSync(path.join(__dirname, '..', 'src', 'renderer', 'welcome'));
      check('both a dark and a light picture for each card', ['save', 'home', 'ribbon', 'manga', 'later', 'library', 'backup'].every((n) => files.includes(`${n}-dark.jpg`) && files.includes(`${n}-light.jpg`)));
      check('the first card says how to save: + or Ctrl+V', /\+ or Ctrl\+V/.test(await text('#welcome .welcome-card:not(.off) p')));
      check('the dark picture is the one shown in dark mode', nativeTheme.shouldUseDarkColors && await js(`document.querySelector('#welcome .welcome-card:not(.off) img').currentSrc.endsWith('-dark.jpg')`));
      await js(`for (let n = 0; n < 20 && document.querySelector('[data-wel="next"]'); n++) document.querySelector('[data-wel="next"]').click(); 1`);
      await js(`document.querySelector('[data-wel="empty"]').click(); 1`);
      await wait(800);
      check('Start empty says Ctrl+V works too', /\+ or Ctrl\+V/.test(await text('.toast')));
      await js(`document.querySelectorAll('.toast').forEach((t) => t.remove()); 1`);

      // --- Names.
      check('the dock says Books, not Reading', await js(`(() => { const t = [...document.querySelectorAll('.dock button, .dock a')].map((b) => b.textContent.trim()); return t.includes('Books') && !t.includes('Reading'); })()`));
      await js(`go('reading')`); await wait(400);
      check('the page is called Books', /^\s*Books\s*$/i.test(await text('#view h1')));
      check('its first tab is In progress', /In progress/.test(await text('#view .tabbar')) && !/\bReading\b/.test(await text('#view .tabbar')));
      await js(`go('home')`); await wait(300);
      check('the shortcuts list says Books', await js(`(() => { openKeys(); const t = $('#keys').textContent; $('#keys').close(); return t.includes('Home, Books, Shelf, Log'); })()`));

      // --- Empty screens.
      check('empty Home: "Copy a link, then press + or Ctrl+V"', /Copy a link, then press \+ or Ctrl\+V/.test(await text('#view .first-steps')));
      await js(`go('shelf')`); await wait(400);
      check('empty Shelf: a faded picture, Add something, and the same line',
        await js(`!!document.querySelector('#view .ghost-cards') && !!document.querySelector('#view [data-action="add"]')`) && /\+ or Ctrl\+V/.test(await text('#view .first-steps')));
      await js(`go('reading')`); await wait(400);
      check('empty Books: a faded book with its ribbon, and Add one', await js(`!!document.querySelector('#view .ghost-book') && !!document.querySelector('#view .empty-grid [data-action="add-book"]')`));
      await js(`go('log')`); await wait(400);
      check('empty Log: Finished shows faded cards', await js(`!!document.querySelector('#view .empty-strip .ghost-cards')`));
      // Ctrl+V on an empty Home opens Add with the copied link (the paste event the app listens to).
      await js(`go('home')`); await wait(300);
      await js(`(() => { const d = new DataTransfer(); d.setData('text/plain', 'https://example.com/a-copied-link'); (document.activeElement || document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); return 1; })()`);
      await wait(500);
      check('Ctrl+V with a copied link opens Add with it', await js(`$('#editor').open && $('#editor [name=url]').value === 'https://example.com/a-copied-link'`));
      await js(`$('#editor').close(); 1`);

      // A book, then the Library with only Manga shown: its own empty screen.
      await js(`shelf.saveItem({ title: 'Test Book', category: 'read', kind: 'book', unit: 'page', status: 'doing', at: 3 }).then(async () => { state.data = await shelf.getData(); go('reading'); })`);
      await wait(600);
      await js(`state.readingTab = 'library'; state.readingKind = 'manga'; render()`); await wait(300);
      check('Library with nothing to show: faded spines and Paste your list', await js(`!!document.querySelector('#view .ghost-spines') && !!document.querySelector('#view .empty-grid [data-action="bulk"]')`));
      await js(`state.readingKind = 'all'; state.readingTab = 'gallery'; render()`); await wait(300);
      check('Gallery with no pictures: faded pictures', await js(`!!document.querySelector('#view .ghost-pics')`));
      await js(`state.readingTab = 'reading'; render()`);

      // --- A hint answered once never comes back, even after the app opens again.
      await js(`hints.shown.clear(); go('shelf')`); await wait(1800);
      const bubble = await text('.tip-bubble');
      check('a new user gets the Add hint on the Shelf, saying Ctrl+V', /Ctrl\+V/.test(bubble), bubble);
      await js(`(document.querySelector('.tip-bubble [data-hint="ok"]') || document.querySelector('.tip-bubble button')).click(); 1`); await wait(300);
      check('Got it saves it as seen', saved().settings.hints.includes('quick-add'));
      win.webContents.reload();
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await wait(2000);
      await js(`go('shelf')`); await wait(2000);
      check('after opening again, that hint never shows', !/Ctrl\+V/.test(await text('.tip-bubble')), await text('.tip-bubble'));

      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
    app.quit();
  });
});
