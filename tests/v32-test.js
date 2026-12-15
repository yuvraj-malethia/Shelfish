// 3.2.0: keeping the shelf safe, reporting errors, searching Reading.
//   - store: the first start of a new version keeps a copy first
//     (shelf.json.before-<version>, the newest 3, restore copies untouched);
//     a shelf saved by a newer Shelfish is opened but never written
//   - the app: that copy is made on a real start; What's new names the full version
//   - an error nobody caught: one "Something went wrong" message with Report it;
//     a lost network says nothing
//   - Reading search: filters Reading and Library as you type, keeps the
//     focus, pauses dragging, "Nothing matches" + Clear, / jumps to it
const { app, shell, clipboard } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openStore } = require('../src/store');
const pkg = require('../package.json');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.welcome = false;
  delete d.settings.lastRun; // as a shelf from 3.1.x is
  fs.writeFileSync(file, JSON.stringify(d));
}
const original = fs.readFileSync(file, 'utf8');

const browsed = [];
shell.openExternal = async (url) => browsed.push(url);
const copied = [];
clipboard.writeText = async (text) => { copied.push(text); };

app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

// --- The store on its own ------------------------------------------------------------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-v32-'));
  const shelfFile = path.join(tmp, 'shelf.json');
  const item = (id) => ({ id, title: id, url: `https://example.com/${id}`, category: 'explore', status: 'want' });
  const shelfData = (version) => JSON.stringify({
    version, categories: [{ id: 'explore', name: 'Explore', color: 'teal', icon: 'compass' }], log: [],
    settings: { welcomeSeen: true, hints: ['*'] }, items: [item('a'), item('b')],
  });
  const copies = () => fs.readdirSync(tmp).filter((f) => f.startsWith('shelf.json.before-') && !f.includes('restore')).sort();

  fs.writeFileSync(shelfFile, shelfData(2));
  const first = fs.readFileSync(shelfFile, 'utf8');
  let store = openStore(tmp, { appVersion: '3.2.0' });
  check('store: a new version keeps a copy of the shelf first', copies().join() === 'shelf.json.before-3.2.0'
    && fs.readFileSync(path.join(tmp, 'shelf.json.before-3.2.0'), 'utf8') === first);
  check('store: and remembers it ran', store.getAll().settings.lastRun === '3.2.0');
  check('store: an ordinary shelf can be changed', !store.readOnly);
  store = openStore(tmp, { appVersion: '3.2.0' });
  check('store: the same version again makes no new copy', copies().length === 1);
  fs.writeFileSync(path.join(tmp, 'shelf.json.before-restore-1'), 'kept');
  for (const v of ['3.2.1', '3.2.2', '3.2.3']) {
    store = openStore(tmp, { appVersion: v });
    const t = new Date(Date.now() + copies().length * 1000); // distinct times, newest last
    fs.utimesSync(path.join(tmp, `shelf.json.before-${v}`), t, t);
  }
  check('store: only the newest 3 version copies are kept', copies().join() === 'shelf.json.before-3.2.1,shelf.json.before-3.2.2,shelf.json.before-3.2.3', copies().join());
  check('store: a copy made by Restore is never removed', fs.existsSync(path.join(tmp, 'shelf.json.before-restore-1')));
  store = openStore(tmp);
  check('store: no version given (the connector) makes no copy', copies().length === 3);

  // A shelf from a newer Shelfish (format 99): read, never written.
  const filesDir = path.join(tmp, 'files');
  const orphan = path.join(filesDir, 'old-orphan.png');
  fs.writeFileSync(orphan, 'png');
  fs.utimesSync(orphan, new Date(Date.now() - 5 * 86400000), new Date(Date.now() - 5 * 86400000));
  const future = JSON.stringify({ ...JSON.parse(shelfData(99)), newThing: { kept: true } });
  fs.writeFileSync(shelfFile, future);
  const bak = fs.existsSync(`${shelfFile}.bak`) ? fs.readFileSync(`${shelfFile}.bak`, 'utf8') : '';
  store = openStore(tmp, { appVersion: '3.2.4' });
  check('store: a shelf from a newer Shelfish opens read-only', store.readOnly === true);
  check('store: its things are shown', store.getAll().items.length === 2);
  store.saveItem({ id: 'a', title: 'changed' });
  store.setSetting('weeklyGoal', 5);
  store.deleteItems(['b']);
  check('store: nothing is written to it, its new fields stay', fs.readFileSync(shelfFile, 'utf8') === future);
  check('store: its .bak is left alone too', (fs.existsSync(`${shelfFile}.bak`) ? fs.readFileSync(`${shelfFile}.bak`, 'utf8') : '') === bak);
  check('store: no version copy, no clean-up of its files', !copies().includes('shelf.json.before-3.2.4') && fs.existsSync(orphan));
  fs.rmSync(tmp, { recursive: true, force: true });
}

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const toasts = () => js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent)`);
    const type = async (text) => {
      for (const ch of text) {
        win.webContents.sendInputEvent({ type: 'char', keyCode: ch });
        await wait(40);
      }
      await wait(200);
    };
    try {
      win.setContentSize(1280, 860);
      await wait(1500);

      // The copy from before this version.
      const copy = path.join(dir, `shelf.json.before-${pkg.version}`);
      check('app: the first start of this version kept the shelf as it was', fs.existsSync(copy) && fs.readFileSync(copy, 'utf8') === original);
      check('app: the shelf is not read-only', (await js(`shelf.aboutGet()`)).readOnly === false);
      check('app: no read-only message', !(await toasts()).some((t) => t.includes('newer version')));

      // What's new names the whole version.
      await js(`openAbout()`); await wait(400);
      const heading = await js(`$('#about .about-title') ? $('#about .about-title').textContent : ''`);
      check(`What's new says ${pkg.version}, not ${pkg.version.split('.').slice(0, 2).join('.')}`, heading.includes(`What's new in ${pkg.version}`), heading);
      await js(`$('#about').close()`);

      // Errors: a lost network says nothing; a real error asks once.
      await js(`Promise.reject(new TypeError('Failed to fetch')); 1`); await wait(300);
      check('errors: a lost network shows no message', !(await toasts()).some((t) => t.includes('Something went wrong')));
      process.emit('uncaughtException', new Error('test: a bug in main'));
      await wait(500);
      check('errors: a bug in the background asks to report it', (await toasts()).filter((t) => t.includes('Something went wrong')).length === 1);
      await js(`setTimeout(() => { throw new Error('test: a bug in the window'); }); 1`); await wait(400);
      check('errors: only once per start', (await toasts()).filter((t) => t.includes('Something went wrong')).length === 1);
      await js(`[...document.querySelectorAll('.toast')].find((t) => t.textContent.includes('Something went wrong')).querySelector('button').click(); 1`);
      await wait(600);
      check('errors: Report it copies the details and opens the form', copied.length === 1 && browsed.some((u) => u.includes('/issues/new')));
      await js(`document.querySelector('#toasts').replaceChildren(); 1`);

      // Reading search.
      await js(`state.readingKind = 'all'; state.readingTab = 'reading'; go('reading')`); await wait(500);
      const books = await js(`state.data.items.filter((i) => i.kind && i.status === 'doing' && visible(i)).map((i) => i.title)`);
      const word = books[0].split(/\s+/).find((w) => w.length > 2) || books[0];
      check('reading: the search box is there', await js(`!!$('#reading-search')`));
      await js(`$('#reading-search').focus(); 1`);
      await type(word.toLowerCase());
      const W = JSON.stringify(word.toLowerCase());
      const shown = await js(`[...document.querySelectorAll('#view .books [data-id]')].map((el) => el.dataset.id)`);
      const allMatch = await js(`${JSON.stringify(shown)}.every((id) => searchText(findItem(id)).includes(${W}))`);
      const missing = await js(`state.data.items.filter((i) => i.kind && (i.status === 'doing' || i.status === 'want') && visible(i) && searchText(i).includes(${W})).every((i) => ${JSON.stringify(shown)}.includes(i.id))`);
      check('reading: typing shows only matching books', shown.length > 0 && allMatch, `${word}: ${shown.length}`);
      check('reading: every matching book is shown', missing);
      check('reading: the box keeps the focus while typing', await js(`document.activeElement === $('#reading-search') && $('#reading-search').value === ${JSON.stringify(word.toLowerCase())}`));
      fs.mkdirSync(path.join(__dirname, '..', 'shots'), { recursive: true });
      fs.writeFileSync(path.join(__dirname, '..', 'shots', 'reading-search.png'), (await win.webContents.capturePage()).toPNG());
      check('reading: dragging pauses while searching', await js(`!document.querySelector('#view [data-reorder]')`));
      await js(`document.querySelector('[data-action="reading-tab"][data-tab="library"]').click(); 1`); await wait(500);
      check('reading: the Library is searched too', await js(`(() => { const ids = [...document.querySelectorAll('#view .tabsheet [data-id]')].map((el) => el.dataset.id); return ids.length > 0 && ids.every((id) => searchText(findItem(id)).includes(${JSON.stringify(word.toLowerCase())})); })()`));
      await js(`$('#reading-search').focus(); $('#reading-search').select(); 1`);
      await type('zzqqxx');
      check('reading: no match says so, with Clear search', await js(`!!document.querySelector('[data-action="clear-reading-search"]')`));
      await js(`document.querySelector('[data-action="clear-reading-search"]').click(); 1`); await wait(400);
      check('reading: Clear brings every book back, and dragging', await js(`$('#reading-search').value === '' && !!document.querySelector('#view [data-reorder]')`));
      await js(`document.querySelector('[data-action="reading-tab"][data-tab="reading"]').click(); 1`); await wait(300);
      check('reading: with no search, Reading shows its usual parts', await js(`!!document.querySelector('#view .books [data-action="add-book"], #view .books .add-book, #view .add-card') || document.querySelectorAll('#view .books [data-id]').length > 0`));
      await js(`document.activeElement.blur(); 1`);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: '/' });
      win.webContents.sendInputEvent({ type: 'char', keyCode: '/' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: '/' });
      await wait(300);
      check('reading: / jumps to its search box', await js(`state.view === 'reading' && document.activeElement === $('#reading-search')`));
      await js(`go('shelf')`); await wait(300);
      await js(`document.activeElement.blur(); 1`);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: '/' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: '/' });
      await wait(300);
      check('shelf: / still jumps to the Shelf search', await js(`document.activeElement === $('#search')`));
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
