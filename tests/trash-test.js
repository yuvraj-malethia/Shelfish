// The Trash and the Shelf's Select. Runs on a copy of the shelf (tests/run.js).
//   - store: deleted things wait 30 days, their files are kept meanwhile,
//     updateItems changes many in one write
//   - deleting from Edit goes to the Trash, with Undo; the Trash restores and
//     deletes for good (after asking; the question is answered by the test)
//   - Select on the Shelf: click, Shift+click, Ctrl+A, Ctrl+click, Move,
//     Status, Delete, Esc
const { app, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openStore } = require('../src/store');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();

// --- The store on its own, in a folder of its own -------------------------------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-trash-'));
  fs.mkdirSync(path.join(tmp, 'files'));
  const old = path.join(tmp, 'files', 'kept.pdf');
  fs.writeFileSync(old, 'pdf');
  fs.utimesSync(old, new Date(Date.now() - 5 * 86400000), new Date(Date.now() - 5 * 86400000));
  const item = (id, extra) => ({ id, title: id, url: `https://example.com/${id}`, category: 'explore', status: 'want', ...extra });
  fs.writeFileSync(path.join(tmp, 'shelf.json'), JSON.stringify({
    version: 99, categories: [{ id: 'explore', name: 'Explore', color: 'teal', icon: 'compass' }], log: [],
    settings: { welcomeSeen: true, hints: ['*'] },
    items: [item('a'), item('b'), item('c')],
    trash: [item('recent', { deletedAt: ago(2), file: 'kept.pdf' }), item('old', { deletedAt: ago(31) })],
  }));
  const store = openStore(tmp);
  const trash = store.getAll().trash;
  check('store: a thing deleted 31 days ago is gone for good, 2 days ago stays', trash.length === 1 && trash[0].id === 'recent');
  check('store: a file of something in the Trash is kept', fs.existsSync(old));
  store.deleteItems(['a', 'b']);
  check('store: delete moves items to the Trash, newest first, with the time', store.getAll().items.length === 1 && store.getAll().trash[0].id === 'a' && !!store.getAll().trash[0].deletedAt);
  const { items } = store.restoreItems(['a']);
  check('store: restore brings it back as it was', items.length === 1 && store.getAll().items.some((i) => i.id === 'a' && !('deletedAt' in i)) && !store.getAll().trash.some((i) => i.id === 'a'));
  const changed = store.updateItems([{ id: 'a', status: 'done' }, { id: 'c', category: 'explore', status: 'ref' }, { id: 'nope', status: 'done' }]);
  const log = store.getAll().log;
  check('store: updateItems changes many, through the usual rules', changed.length === 2 && log.filter((e) => e.type === 'done' && e.itemId === 'a').length === 1 && store.getAll().items.find((i) => i.id === 'c').status === 'ref');
  store.emptyTrash(['b']);
  check('store: delete for good, one', !store.getAll().trash.some((i) => i.id === 'b') && store.getAll().trash.length === 1);
  store.emptyTrash();
  check('store: empty the Trash', store.getAll().trash.length === 0 && JSON.parse(fs.readFileSync(path.join(tmp, 'shelf.json'), 'utf8')).trash.length === 0);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// "Delete for good?" is answered here, never shown.
let answer = 0;
let asked = 0;
dialog.showMessageBox = async () => {
  asked += 1;
  return { response: answer };
};

require(path.join(__dirname, '..', 'src', 'main.js'));

let started = false;
app.on('browser-window-created', (_e, win) => {
  if (started) return;
  started = true;
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code).catch((e) => { console.log('JS FAILED:', code.slice(0, 120)); throw e; });
    const key = async (keyCode, modifiers = []) => {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
      await wait(400);
    };
    win.unmaximize(); win.setSize(1440, 900);
    try {
      await wait(3000);

      // Delete from Edit -> Trash, Undo
      const link = await js(`state.data.items.find((i) => !i.kind && !i.file && i.url).id`);
      const title = saved().items.find((i) => i.id === link).title;
      await js(`openEditor(findItem('${link}')); 1`); await wait(400);
      await js(`document.querySelector('#editor [data-ed="delete"]').click(); 1`); await wait(600);
      let s = saved();
      check('Delete in Edit moves it to the Trash', !s.items.some((i) => i.id === link) && s.trash[0].id === link && s.trash[0].title === title);
      check('the toast says so, with Undo', await js(`[...document.querySelectorAll('#toasts .toast')].some((t) => /to the Trash/.test(t.textContent) && /Undo/.test(t.textContent))`));
      await js(`[...document.querySelectorAll('#toasts .toast button')].find((b) => b.textContent === 'Undo').click(); 1`); await wait(600);
      s = saved();
      check('Undo puts it back, same id, nothing left in the Trash', s.items.some((i) => i.id === link && i.title === title) && !s.trash.some((i) => i.id === link));

      // The Trash window
      await js(`trashItems(['${link}'])`); await wait(400);
      await js(`toggleMenu(document.querySelector('[data-action="menu"]')); 1`); await wait(200);
      check('the ... menu has Trash, with how many', await js(`/Trash\\s*1/.test(document.querySelector('#menu [data-menu="trash"]').textContent)`));
      await js(`document.querySelector('#menu [data-menu="trash"]').click(); 1`); await wait(400);
      check('the Trash lists it, with when it was deleted', await js(`$('#trash').open && /just now/.test(document.querySelector('#trash .trow[data-id="${link}"]').textContent)`));
      await js(`document.querySelector('#trash [data-trash="restore"][data-id="${link}"]').click(); 1`); await wait(500);
      check('Restore puts it back', saved().items.some((i) => i.id === link) && await js(`!!findItem('${link}') && /empty/.test($('#trash').textContent)`));
      await js(`$('#trash').close(); 1`);

      // Select on the Shelf
      await js(`go('shelf'); showCategory('all'); state.filter.status = 'all'; fillShelf(); 1`); await wait(400);
      await js(`document.querySelector('[data-action="pick-start"]').click(); 1`); await wait(200);
      check('Select shows ticks and the bar, nothing picked yet', await js(`!!$('.shelf.picking') && /0 selected/.test($('#pick-bar').textContent) && $('#pick-bar [data-action="pick-delete"]').disabled`));
      const ids = await js(`[...document.querySelectorAll('#shelf-body .card[data-id]')].slice(0, 5).map((c) => c.dataset.id)`);
      await js(`document.querySelector('#shelf-body .card[data-id="${ids[0]}"] h3').click(); document.querySelector('#shelf-body .card[data-id="${ids[1]}"]').click(); 1`); await wait(200);
      check('a click picks a card instead of opening it', await js(`document.querySelectorAll('#shelf-body .picked').length === 2 && /2 selected/.test($('#pick-bar').textContent) && !$('#editor').open && state.view === 'shelf'`));
      await js(`document.querySelector('#shelf-body .card[data-id="${ids[3]}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); 1`); await wait(200);
      check('Shift+click picks the run between', await js(`state.picking.size === 4 && ['${ids[2]}', '${ids[3]}'].every((id) => state.picking.has(id))`));
      const before = Object.fromEntries(saved().items.filter((i) => ids.slice(0, 4).includes(i.id)).map((i) => [i.id, i.category]));
      await js(`document.querySelector('#pick-bar [data-action="pick-move"]').click(); 1`); await wait(250);
      await js(`[...document.querySelectorAll('.popover button')].find((b) => b.textContent.trim() === 'Learn').click(); 1`); await wait(600);
      s = saved();
      check('Move to puts all of them in one category', ids.slice(0, 4).every((id) => s.items.find((i) => i.id === id).category === 'learn'));
      check('and the picking goes on, empty, for the next lot', await js(`!!state.picking && state.picking.size === 0 && /0 selected/.test($('#pick-bar').textContent)`));
      await js(`[...document.querySelectorAll('#toasts .toast button')].filter((b) => b.textContent === 'Undo').pop().click(); 1`); await wait(600);
      s = saved();
      check('Undo puts each back in its own category', ids.slice(0, 4).every((id) => s.items.find((i) => i.id === id).category === before[id]));

      const plain = await js(`[...document.querySelectorAll('#shelf-body .card[data-id]')].map((c) => findItem(c.dataset.id)).filter((i) => !i.kind && i.status !== 'ref').slice(0, 2).map((i) => i.id)`);
      for (const id of plain) await js(`document.querySelector('#shelf-body .card[data-id="${id}"]').click(); 1`);
      await js(`document.querySelector('#pick-bar [data-action="pick-status"]').click(); 1`); await wait(250);
      check('Status offers "Not now" only for books', await js(`![...document.querySelectorAll('.popover button')].some((b) => b.textContent.includes('Not now'))`));
      await js(`[...document.querySelectorAll('.popover button')].find((b) => b.textContent.trim() === 'Reference').click(); 1`); await wait(600);
      check('Status changes all of them', plain.length === 2 && plain.every((id) => saved().items.find((i) => i.id === id).status === 'ref'));

      await key('A', ['control']);
      check('Ctrl+A picks everything showing', await js(`state.picking.size === pickPool.length && pickPool.length > 6`));
      await key('A', ['control']);
      check('again: none', await js(`state.picking.size === 0`));

      const three = await js(`[...document.querySelectorAll('#shelf-body .card[data-id]')].slice(0, 3).map((c) => c.dataset.id)`);
      for (const id of three) await js(`document.querySelector('#shelf-body .card[data-id="${id}"]').click(); 1`);
      await key('Delete');
      s = saved();
      check('the Delete key sends the picked to the Trash', three.every((id) => !s.items.some((i) => i.id === id) && s.trash.some((i) => i.id === id)));
      await key('Escape');
      check('Esc stops selecting', await js(`state.picking === null && !$('.shelf.picking') && !$('#pick-bar')`));
      const card = await js(`document.querySelector('#shelf-body .card[data-id]').dataset.id`);
      await js(`document.querySelector('#shelf-body .card[data-id="${card}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })); 1`); await wait(200);
      check('Ctrl+click a card starts selecting with it', await js(`!!state.picking && state.picking.has('${card}') && state.picking.size === 1`));
      await js(`go('home')`); await wait(300);
      check('leaving the Shelf stops selecting', await js(`state.picking === null`));

      // Delete for good asks first
      await js(`openTrash(); 1`); await wait(300);
      answer = 1;
      await js(`document.querySelector('#trash [data-trash="empty"]').click(); 1`); await wait(500);
      check('Empty the Trash asks first; Cancel keeps everything', asked === 1 && saved().trash.length === 3);
      answer = 0;
      await js(`document.querySelector('#trash [data-trash="forever"]').click(); 1`); await wait(500);
      check('Delete for good, one', saved().trash.length === 2);
      await js(`document.querySelector('#trash [data-trash="empty"]').click(); 1`); await wait(500);
      check('Empty the Trash', saved().trash.length === 0 && await js(`/The Trash is empty/.test($('#trash').textContent)`));
      await js(`$('#trash').close(); 1`);
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
