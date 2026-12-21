// 3.2.0, after he tried the test build:
//   - Reading's Gallery search also finds pictures by chapter and caption
//   - deleted pictures, moments and characters go to the Trash (Undo, Restore)
//   - the chosen Shelf tab is shown whole, the last one with "+ New"
//   - What's new lists this version's changes
const { app, dialog, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openStore } = require('../src/store');
const pkg = require('../package.json');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
// Two gallery pictures on a manga: ch 162 "Garou", ch 40 "Genos".
const png = nativeImage.createFromBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')).resize({ width: 60, height: 40 }).toPNG();
let mangaId = '';
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.welcome = false;
  const manga = d.items.find((i) => i.kind === 'manga') || d.items.find((i) => i.kind);
  mangaId = manga.id;
  for (const [id, where, text] of [['pic-162', 'ch 162', 'Garou awakened'], ['pic-40', 'ch 40', 'Genos']]) {
    fs.writeFileSync(path.join(dir, 'files', `${id}.png`), png);
    manga.notes.push({ id, at: ago(1), kind: 'panel', text, where, photo: `${id}.png` });
  }
  // Many categories, so the tab row has to scroll.
  for (let i = 1; i <= 8; i++) d.categories.push({ id: `extra${i}`, name: `Extra category ${i}`, color: 'slate', icon: 'code', home: true });
  d.items.push({ id: 'in-last', title: 'Something in the last category', url: 'https://example.com/last', category: 'extra8', status: 'ref' });
  fs.writeFileSync(file, JSON.stringify(d));
}

dialog.showMessageBox = async () => ({ response: 0 }); // "Delete for good?" -> yes
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

// --- The store on its own --------------------------------------------------------------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-parts-'));
  fs.mkdirSync(path.join(tmp, 'files'));
  const photo = path.join(tmp, 'files', 'panel.png');
  fs.writeFileSync(photo, 'png');
  fs.utimesSync(photo, new Date(Date.now() - 5 * 86400000), new Date(Date.now() - 5 * 86400000)); // old enough to be cleaned up if unused
  fs.writeFileSync(path.join(tmp, 'shelf.json'), JSON.stringify({
    version: 2, categories: [{ id: 'read', name: 'Read', color: 'teal', icon: 'book' }], log: [], settings: { welcomeSeen: true, hints: ['*'] },
    items: [{ id: 'b', title: 'Berserk', category: 'read', status: 'doing', kind: 'manga', url: 'https://example.com/b',
      notes: [{ id: 'n1', at: ago(2), kind: 'panel', text: 'Eclipse', where: 'ch 83', photo: 'panel.png' }, { id: 'n2', at: ago(1), kind: 'quote', text: 'Struggle', where: '' }],
      characters: [{ id: 'c1', at: ago(3), name: 'Guts', about: '', where: '', photo: '' }] }],
  }));
  let store = openStore(tmp);
  store.deleteNote('b', 'n1');
  const entry = store.getAll().trash[0];
  check('store: a deleted picture goes to the Trash', entry && entry.part === 'note' && entry.id === 'n1' && entry.itemId === 'b' && entry.entry.text === 'Eclipse');
  check('store: it says what and where', entry && entry.label === 'Picture from Berserk, ch 83', entry && entry.label);
  check('store: it is no longer in the book', !store.getAll().items[0].notes.some((n) => n.id === 'n1'));
  store = openStore(tmp); // reload: kept, and its photo is not cleaned up
  check('store: after a restart it is still in the Trash', store.getAll().trash.some((x) => x.id === 'n1' && x.part === 'note'));
  check('store: its photo is kept while it waits', fs.existsSync(photo));
  const { items } = store.restoreItems(['n1']);
  const back = store.getAll().items[0].notes.find((n) => n.id === 'n1');
  check('store: Restore puts the same picture back', back && back.text === 'Eclipse' && back.where === 'ch 83' && back.photo === 'panel.png' && items.length === 1 && items[0].id === 'b');
  check('store: putting it back logs nothing new', store.getAll().log.every((e) => e.type !== 'note'));
  store.deleteCharacter('b', 'c1');
  store.deleteNote('b', 'n2');
  check('store: characters and moments go there too', store.getAll().trash.some((x) => x.label === 'Guts from Berserk') && store.getAll().trash.some((x) => x.label === 'Quote from Berserk'));
  store.deleteItems(['b']);
  store.restoreItems(['c1']);
  check('store: a part whose book is in the Trash stays there', store.getAll().trash.some((x) => x.id === 'c1'));
  store.restoreItems(store.getAll().trash.map((x) => x.id));
  const book = store.getAll().items.find((i) => i.id === 'b');
  check('store: Restore all brings the book back first, then its parts', book && book.characters.some((c) => c.id === 'c1') && book.notes.some((n) => n.id === 'n2') && store.getAll().trash.length === 0);
  store.deleteNote('b', 'n1');
  store.emptyTrash(['n1']);
  check('store: Delete for good removes a part', !store.getAll().trash.length);
  fs.rmSync(tmp, { recursive: true, force: true });
}

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const type = async (text) => {
      for (const ch of text) {
        win.webContents.sendInputEvent({ type: 'char', keyCode: ch });
        await wait(40);
      }
      await wait(250);
    };
    const shownPics = () => js(`[...document.querySelectorAll('#view .tabsheet .pic')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim())`);
    try {
      win.setContentSize(1100, 820);
      await wait(1500);

      // What's new.
      // 3.2.0's own lines still mention these fixes; each newer version keeps to
      // 1-4 short lines (the rule since 3.3.0: only big changes, no scrolling).
      const old = await js(`WHATS_NEW['3.2.0'] || []`);
      check("3.2.0's What's new mentions the Gallery search and the Trash", old.some((n) => n.includes('Gallery')) && old.some((n) => n.includes('Trash')));
      const notes = await js(`WHATS_NEW[${JSON.stringify(pkg.version)}] || []`);
      check(`What's new has 1-4 lines for this version (${pkg.version})`, notes.length >= 1 && notes.length <= 4);

      // Gallery search.
      await js(`state.readingKind = 'all'; state.readingTab = 'gallery'; go('reading')`); await wait(500);
      const all = (await shownPics()).length;
      await js(`$('#reading-search').focus(); 1`);
      await type('ch 162');
      let pics = await shownPics();
      check('gallery: "ch 162" finds that picture only', pics.length === 1 && pics[0].includes('ch 162'), pics.join(' | '));
      await js(`$('#reading-search').select(); 1`);
      await type('genos');
      pics = await shownPics();
      check('gallery: a caption word finds its picture', pics.length === 1 && pics[0].includes('Genos'), pics.join(' | '));
      const title = await js(`findItem(${JSON.stringify(mangaId)}).title.split(/\\s+/)[0].toLowerCase()`);
      await js(`$('#reading-search').select(); 1`);
      await type(title);
      check('gallery: the book\'s name still finds all its pictures', (await shownPics()).length >= 2);
      await js(`$('#reading-search').select(); 1`);
      await type('zzqqxx');
      check('gallery: no match says so', await js(`!!document.querySelector('[data-action="clear-reading-search"]')`));
      await js(`document.querySelector('[data-action="clear-reading-search"]').click(); 1`); await wait(300);
      check('gallery: Clear shows every picture again', (await shownPics()).length === all);
      // A picture can be reached with Tab and opened with Enter (found on a real shelf, 3.2).
      check('gallery: a picture can be reached with the keyboard', await js(`const p = document.querySelector('#view .tabsheet .pic'); p.focus(); document.activeElement === p`));
      await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 1`); await wait(300);
      check('...and Enter opens it', await js(`$('#lightbox').open`));
      await js(`$('#lightbox').close(); 1`); await wait(150);
      fs.mkdirSync(path.join(__dirname, '..', 'shots'), { recursive: true });

      // Deleting a picture: to the Trash, Undo, and Restore from the Trash.
      await js(`openBook ? openBook(${JSON.stringify(mangaId)}, 'gallery') : 1`).catch(() => 0);
      await js(`state.view = 'book'; state.bookId = ${JSON.stringify(mangaId)}; state.bookTab = 'gallery'; render(); 1`); await wait(500);
      await js(`document.querySelector('[data-action="pic-delete"][data-note="pic-40"]').click(); 1`); await wait(600);
      check('book page: deleting a picture moves it to the Trash', await js(`state.data.trash.some((x) => x.id === 'pic-40' && x.part === 'note') && !findItem(${JSON.stringify(mangaId)}).notes.some((n) => n.id === 'pic-40')`));
      check('...and says so, with Undo', await js(`[...document.querySelectorAll('#toasts .toast')].some((t) => t.textContent.includes('Trash') && t.textContent.includes('Undo'))`));
      await js(`[...document.querySelectorAll('#toasts .toast')].find((t) => t.textContent.includes('Trash')).querySelector('button').click(); 1`); await wait(600);
      check('Undo puts the same picture back', await js(`findItem(${JSON.stringify(mangaId)}).notes.some((n) => n.id === 'pic-40' && n.text === 'Genos') && !state.data.trash.some((x) => x.id === 'pic-40')`));
      await js(`document.querySelector('#toasts').replaceChildren(); 1`);
      await js(`document.querySelector('[data-action="pic-delete"][data-note="pic-40"]').click(); 1`); await wait(600);
      await js(`openTrash(); 1`); await wait(400);
      const row = await js(`(document.querySelector('#trash .trow[data-id="pic-40"]') || {}).textContent || ''`);
      check('the Trash lists it: Picture from <book>, ch 40', row.includes('Picture from') && row.includes('ch 40'), row.replace(/\s+/g, ' ').trim().slice(0, 80));
      check('...with its picture', await js(`!!document.querySelector('#trash .trow[data-id="pic-40"] img')`));
      fs.writeFileSync(path.join(__dirname, '..', 'shots', 'trash-picture.png'), (await win.webContents.capturePage()).toPNG());
      await js(`document.querySelector('#trash [data-trash="restore"][data-id="pic-40"]').click(); 1`); await wait(600);
      check('Restore in the Trash puts it back in its book', await js(`findItem(${JSON.stringify(mangaId)}).notes.some((n) => n.id === 'pic-40') && !document.querySelector('#trash .trow[data-id="pic-40"]')`));
      check('...on the page too', await js(`!!document.querySelector('[data-action="pic-delete"][data-note="pic-40"]')`));
      await js(`$('#trash').close(); 1`);
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      check('it is saved in the file', saved.items.find((i) => i.id === mangaId).notes.some((n) => n.id === 'pic-40') && !saved.trash.some((x) => x.id === 'pic-40'));

      // Shelf tabs: the last category, after going elsewhere and back.
      await js(`go('shelf')`); await wait(400);
      await js(`document.querySelector('#shelf-tabs .flag[data-tab="extra8"]').click(); 1`); await wait(500);
      await js(`go('home')`); await wait(400);
      await js(`go('shelf')`); await wait(600);
      const geo = await js(`(() => {
        const row = document.querySelector('#shelf-tabs .flags').getBoundingClientRect();
        const on = document.querySelector('#shelf-tabs .flag.on').getBoundingClientRect();
        const add = document.querySelector('#shelf-tabs .flag.new').getBoundingClientRect();
        return { row: [row.left, row.right], on: [on.left, on.right], add: [add.left, add.right], tab: document.querySelector('#shelf-tabs .flag.on').dataset.tab };
      })()`);
      check('shelf: the last category is still chosen', geo.tab === 'extra8');
      check('shelf: its tab is shown whole, clear of the faded edge', geo.on[0] >= geo.row[0] + 40 && geo.on[1] <= geo.row[1], JSON.stringify(geo));
      check('shelf: "+ New" shows next to it', geo.add[0] >= geo.on[1] - 1 && geo.add[1] <= geo.row[1] + 1);
      fs.writeFileSync(path.join(__dirname, '..', 'shots', 'shelf-last-tab.png'), (await win.webContents.capturePage()).toPNG());
      // A middle category: whole, not under the fade on either side.
      await js(`document.querySelector('#shelf-tabs .flags').scrollLeft = 0; document.querySelector('#shelf-tabs .flag[data-tab="extra4"]').click(); 1`); await wait(500);
      const mid = await js(`(() => { const row = document.querySelector('#shelf-tabs .flags').getBoundingClientRect(); const on = document.querySelector('#shelf-tabs .flag.on').getBoundingClientRect(); return { row: [row.left, row.right], on: [on.left, on.right] }; })()`);
      check('shelf: a middle tab is shown whole too', mid.on[0] >= mid.row[0] && mid.on[1] <= mid.row[1] - 48, JSON.stringify(mid));
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
