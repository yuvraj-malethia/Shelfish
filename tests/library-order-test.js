// The Library keeps one order for every book and manga. Dragging (or "Make
// this my order") while it shows only some of them (Books only, Manga only,
// a Show choice) must keep every other book in its place, and no two books
// may end up with the same number.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.welcome = false;
  Object.assign(d.settings, { libraryLook: 'shelf', librarySort: 'mine', libraryShow: 'all' });
  // Books and manga take turns in the order: B1 M1 B2 M2 B3.
  const add = (id, kind, title, order) => d.items.push({
    id, title, kind, unit: kind === 'book' ? 'page' : 'chapter', category: 'read', status: 'done',
    at: 100, total: 100, doneAt: ago(10), libraryOrder: order, createdAt: ago(20), updatedAt: ago(10),
  });
  add('B1', 'book', 'Book one', 1001);
  add('M1', 'manga', 'Manga one', 1002);
  add('B2', 'book', 'Book two', 1003);
  add('M2', 'manga', 'Manga two', 1004);
  add('B3', 'book', 'Book three', 1005);
  fs.writeFileSync(file, JSON.stringify(d));
}

app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    // The whole order as saved in the file, books and manga together.
    const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).items.filter((i) => i.kind)
      .sort((a, b) => (a.libraryOrder || 0) - (b.libraryOrder || 0) || (b.doneAt || '').localeCompare(a.doneAt || ''));
    const mine = (list) => list.map((i) => i.id).filter((id) => /^[BM]\d$/.test(id)).join(' ');
    const unique = (list) => new Set(list.map((i) => i.libraryOrder)).size === list.length && list.every((i) => i.libraryOrder > 0);
    const shownOnLedge = () => js(`[...document.querySelectorAll('[data-reorder="libraryOrder"] [data-id]')].map((el) => el.dataset.id).filter((id) => /^[BM]\\d$/.test(id)).join(' ')`);
    // A real drag through the app's own handlers: dragstart, move the card
    // where the dragover handler would put it, dragend.
    const drag = (id, beforeId) => js(`(() => {
      const card = document.querySelector('[data-reorder="libraryOrder"] [data-id="${id}"]');
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }));
      const target = document.querySelector('[data-reorder="libraryOrder"] [data-id="${beforeId}"]');
      target.parentElement.insertBefore(card, target);
      card.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
      return 1;
    })()`);
    try {
      await wait(1500);
      const before = saved();
      const others = before.filter((i) => i.kind === 'manga').map((i) => i.id);
      const slots = (list) => list.map((i, n) => (i.kind === 'manga' ? n : -1)).filter((n) => n >= 0).join(',');

      // Books only, drag Book three in front of Book one.
      await js(`state.readingKind = 'book'; state.readingTab = 'library'; go('reading')`); await wait(600);
      check('Books only: the ledge shows only books', !(await shownOnLedge()).includes('M'), await shownOnLedge());
      await drag('B3', 'B1'); await wait(800);
      let after = saved();
      check('every book and manga has its own number', unique(after), after.map((i) => `${i.id}:${i.libraryOrder}`).join(' '));
      check('the books are in the new order', mine(after.filter((i) => i.kind === 'book')).startsWith('B3 B1 B2'), mine(after));
      check('every manga kept its place', slots(after) === slots(before) && after.filter((i) => i.kind === 'manga').map((i) => i.id).join() === others.join(), mine(after));
      check('in All they take turns as before: B3 M1 B1 M2 B2', mine(after) === 'B3 M1 B1 M2 B2', mine(after));
      await js(`state.readingKind = 'all'; render(); 1`); await wait(500);
      check('the Library in All shows that order', (await shownOnLedge()) === 'B3 M1 B1 M2 B2', await shownOnLedge());

      // Manga only, drag Manga two first: books stay where they are.
      const beforeManga = saved();
      const bookSlots = (list) => list.map((i, n) => (i.kind === 'book' ? `${n}${i.id}` : '')).filter(Boolean).join(',');
      await js(`state.readingKind = 'manga'; render(); 1`); await wait(500);
      await drag('M2', 'M1'); await wait(800);
      after = saved();
      check('Manga only: every book kept its place', bookSlots(after) === bookSlots(beforeManga), mine(after));
      check('...and the numbers are still all different', unique(after));
      check('...in All: B3 M2 B1 M1 B2', mine(after) === 'B3 M2 B1 M1 B2', mine(after));

      // Make this my order, by Title, with Books only.
      const beforeSort = saved();
      await js(`state.readingKind = 'book'; state.data.settings.librarySort = 'title'; render(); 1`); await wait(400);
      await js(`useSortAsMine()`); await wait(900);
      after = saved();
      const mangaSlots = (list) => list.map((i, n) => (i.kind === 'manga' ? `${n}${i.id}` : '')).filter(Boolean).join(',');
      check('Make this my order (Books only): every manga kept its place', mangaSlots(after) === mangaSlots(beforeSort), mine(after));
      check('...the books are by title: Book one, Book three, Book two', mine(after.filter((i) => i.kind === 'book')).replace(/[^ BM0-9]/g, '').includes('B1 B3 B2'), mine(after));
      check('...and the numbers are still all different', unique(after));

      // Nothing hidden: a drag in All works as before.
      await js(`state.readingKind = 'all'; state.data.settings.librarySort = 'mine'; render(); 1`); await wait(500);
      const ledge = await shownOnLedge();
      const first = ledge.split(' ')[0];
      const last = ledge.split(' ').pop();
      await drag(last, first); await wait(800);
      after = saved();
      check('All: the dragged book is first', mine(after).startsWith(last), mine(after));
      check('All: the rest keep their order', mine(after).split(' ').slice(1).join(' ') === ledge.split(' ').slice(0, -1).join(' '), `${ledge} -> ${mine(after)}`);
      check('All: numbers all different', unique(after));
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
