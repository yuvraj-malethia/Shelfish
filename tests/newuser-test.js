// 3.2.0 for new users: the welcome tour as it was, empty screens show a faded picture and one way to begin, they say a copied link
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

      // A brand-new shelf has never been backed up (the examples aren't): the
      // 20-second backup check must say nothing (it said "No backup for Infinity days").
      const b0 = await js(`shelf.backupStatus()`);
      check('a new shelf is not backed up yet, and that is not a warning', !b0.lastAt && await js(`backupWarning(${JSON.stringify(b0)})`) === '', await js(`backupWarning(${JSON.stringify(b0)})`));
      check('a week without a backup still warns', /No backup for 9 days/.test(await js(`backupWarning({ folder: 'x', lastAt: new Date(Date.now() - 9.5 * 864e5).toISOString() })`)));
      // --- The welcome: the tour as it was (icon, title, a few lines), Books not Reading.
      check('the welcome is open on a new shelf', await js(`$('#welcome').open`));
      const cards = await js(`[...document.querySelectorAll('#welcome .welcome-card')].map((c) => ({
        icon: !!c.querySelector('.welcome-icon'), list: c.querySelectorAll('.welcome-steps li').length, pic: !!c.querySelector('img') }))`);
      check('the tour is as before: icon and a few lines on each card, no pictures', cards.length >= 7 && cards.every((c) => c.icon && c.list > 0 && !c.pic), JSON.stringify(cards));
      check('the tour says Books, never Reading, for the screen', await js(`(() => { const t = $('#welcome').textContent; return t.includes('Books, Library') && !t.includes('Reading, Library'); })()`));
      await js(`for (let n = 0; n < 20 && document.querySelector('[data-wel="next"]'); n++) document.querySelector('[data-wel="next"]').click(); 1`);
      await js(`document.querySelector('[data-wel="empty"]').click(); 1`);
      await wait(800);
      await js(`document.querySelector('[data-wel="safe-later"]')?.click(); 1`); // the Drive card, where Google sign-in is built in
      await wait(400);
      check('Start empty says Ctrl+V works too, after the Drive card too', /\+ or Ctrl\+V/.test(await js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' ')`)));
      await js(`document.querySelectorAll('.toast').forEach((t) => t.remove()); 1`);

      // --- Names.
      check('the dock says Books, not Reading', await js(`(() => { const t = [...document.querySelectorAll('.dock button, .dock a')].map((b) => b.textContent.trim()); return t.includes('Books') && !t.includes('Reading'); })()`));
      await js(`go('reading')`); await wait(400);
      check('the page is called Books', /^\s*Books\s*$/i.test(await text('#view h1')));
      check('its first tab is In progress', /In progress/.test(await text('#view .tabbar')) && !/\bReading\b/.test(await text('#view .tabbar')));
      await js(`go('home')`); await wait(300);
      check('the shortcuts list says Books', await js(`(async () => { await openKeys(); const t = $('#keys').textContent; $('#keys').close(); return t.includes('Home, Books, Shelf, Log'); })()`));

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
