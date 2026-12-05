// Import bookmarks: a fake Chrome (with two profiles) and a fake Firefox stand
// in for the real browsers (SHELF_BROWSERS_DIR), so your own bookmarks are
// never read. Checks the folders, that saved links are left out, that imported
// links wait to be sorted (not on Home, not counted as this week), and the
// sorter: a folder at a time, number keys, One by one, a new category, Skip,
// Remove.
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readHtml } = require('../src/bookmarks');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-browsers-'));
process.env.SHELF_BROWSERS_DIR = fake;
const chrome = path.join(fake, 'Google', 'Chrome', 'User Data');
const t = (daysAgo) => String((Date.now() - daysAgo * 86400000 + 11644473600000) * 1000); // Chrome's clock
const link = (name, url, days = 400) => ({ type: 'url', name, url, date_added: t(days) });
const folder = (name, children) => ({ type: 'folder', name, children });
fs.mkdirSync(path.join(chrome, 'Default'), { recursive: true });
fs.mkdirSync(path.join(chrome, 'Profile 1'), { recursive: true });
fs.writeFileSync(path.join(chrome, 'Local State'), JSON.stringify({ profile: { info_cache: { Default: { name: 'Home' }, 'Profile 1': { name: 'Work' } } } }));
fs.writeFileSync(path.join(chrome, 'Default', 'Bookmarks'), JSON.stringify({ roots: {
  bookmark_bar: folder('Bookmarks bar', [
    link('Radio Garden', 'https://radio.garden/'), // already on the sample shelf
    link('Some podcast', 'https://example.com/podcast-one'),
    folder('Recipes', [link('Bread', 'https://example.com/bread'), link('Soup', 'https://example.com/soup'), link('Cake', 'https://example.com/cake')]),
    folder('Watch later', [link('A documentary', 'https://example.com/doc')]),
    folder('Mixed', [link('Tool A', 'https://example.com/tool'), link('Song B', 'https://example.com/song')]),
    link('Not a web link', 'javascript:alert(1)'),
  ]),
  other: folder('Other bookmarks', [link('Duplicate of Bread', 'https://www.example.com/bread/')]),
} }));
fs.writeFileSync(path.join(chrome, 'Profile 1', 'Bookmarks'), JSON.stringify({ roots: { bookmark_bar: folder('Bookmarks bar', [link('Work wiki', 'https://example.com/wiki')]) } }));

// A fake Firefox: its daily backup, squeezed the way Firefox does it (an LZ4
// block of plain bytes is valid LZ4).
const ffJson = Buffer.from(JSON.stringify({ title: '', root: 'placesRoot', children: [
  { title: 'toolbar', root: 'toolbarFolder', children: [
    { title: 'Firefox one', uri: 'https://example.org/one', dateAdded: (Date.now() - 50 * 86400000) * 1000 },
    { title: 'Reading', children: [{ title: 'Firefox two', uri: 'https://example.org/two', dateAdded: 1 }] },
    { title: 'Places query', uri: 'place:sort=8' },
  ] },
] }));
const lz = [0xF0];
for (let n = ffJson.length - 15; ; n -= 255) { if (n >= 255) lz.push(255); else { lz.push(n); break; } }
const size = Buffer.alloc(4); size.writeUInt32LE(ffJson.length);
const ffDir = path.join(fake, 'Mozilla', 'Firefox', 'Profiles', 'ab12cd.default-release', 'bookmarkbackups');
fs.mkdirSync(ffDir, { recursive: true });
fs.writeFileSync(path.join(ffDir, 'bookmarks-2026-12-05_3_abc.jsonlz4'), Buffer.concat([Buffer.from('mozLz40\0', 'latin1'), size, Buffer.from(lz), ffJson]));

app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));

// A bookmarks .html file (as Firefox or Safari export it).
const html = readHtml(`<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>
  <DT><H3>Toolbar</H3><DL><p><DT><A HREF="https://a.example/x?y=1&amp;z=2" ADD_DATE="1600000000">A &amp; B</A>
  <DT><H3>Recipes</H3><DL><p><DT><A HREF="https://food.example">Food</A></DL><p>
  <DT><A HREF="place:sort=8">Firefox's own</A><DT><A HREF="https://c.example">C</A></DL><p></DL>`);
check('a bookmarks .html file: titles, folders, dates, web links only',
  html.length === 3 && html[0].title === 'A & B' && html[0].url === 'https://a.example/x?y=1&z=2' && html[0].addedAt.startsWith('2020')
  && html[1].folder === 'Recipes' && html[2].folder === 'Toolbar');

require(path.join(__dirname, '..', 'src', 'main.js'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const key = async (k) => {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
      win.webContents.sendInputEvent({ type: 'char', keyCode: k });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
      await wait(400);
    };
    const errors = [];
    win.webContents.on('console-message', (_ev, level, message) => { if (level >= 3) errors.push(message); });
    try {
      await wait(2500);
      const before = saved();
      check('the ... menu has Import bookmarks', await js(`MENU.some(([k, , label]) => k === 'bookmarks' && label === 'Import bookmarks')`));
      await js(`openImport()`); await wait(500);
      const sources = await js(`[...document.querySelectorAll('#import [data-imp="browser"]')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim())`);
      check('it finds each browser profile, by its name, with a count', sources.some((s) => /Chrome, Home\s*9/.test(s)) && sources.some((s) => /Chrome, Work\s*1/.test(s)), sources.join(' / '));
      check('Firefox too, from its daily backup', sources.some((s) => /Firefox\s*2/.test(s)), sources.join(' / '));
      const ff = await js(`shelf.readBookmarks('Firefox|ab12cd.default-release')`);
      check('with its folders and web links only', ff.length === 2 && ff[0].folder === 'Bookmarks Toolbar' && ff[1].folder === 'Reading' && ff[0].addedAt.startsWith(new Date(Date.now() - 50 * 86400000).toISOString().slice(0, 7)));
      check('and offers a bookmarks file for other browsers', await js(`!!document.querySelector('#import [data-imp="file"]')`));

      await js(`[...document.querySelectorAll('#import [data-imp="browser"]')].find((b) => b.textContent.includes('Home')).click()`); await wait(500);
      const folders = await js(`[...document.querySelectorAll('#import .imp-folder')].map((f) => f.textContent.replace(/\\s+/g, ' ').trim())`);
      check('its folders, each with how many', folders.some((f) => /Recipes\s*3/.test(f)) && folders.some((f) => /Watch later\s*1/.test(f)), folders.join(' / '));
      check('a link already on the shelf (and the same link twice) is left out', await js(`document.querySelector('#import .imp-pick-head').textContent.includes('1 already on your shelf')`)
        && !folders.some((f) => /Other bookmarks/.test(f)));
      await js(`[...document.querySelectorAll('#import .imp-folder')].find((f) => f.textContent.includes('Watch later')).querySelector('input').click()`); await wait(200);
      check('untick a folder: it stays behind', await js(`document.querySelector('[data-imp="bring"]').textContent.trim() === 'Bring in 6 links'`));
      await js(`document.querySelector('[data-imp="bring"]').click()`); await wait(800);

      const after = saved();
      const imported = after.items.filter((i) => i.toSort);
      check('they are on the shelf, waiting to be sorted, with their folder', imported.length === 6 && imported.filter((i) => i.toSort === 'Recipes').length === 3);
      check('they keep the day you bookmarked them', imported.every((i) => new Date(i.createdAt) < new Date(Date.now() - 300 * 86400000)));
      check('and don\'t count as this week in the Log', after.log.length === before.log.length);
      check('Home never deals a link that isn\'t sorted', await js(`!homeItems().some((i) => i.toSort)`));
      check('the sorter starts with a whole folder', await js(`!!document.querySelector('#import .imp-group') && /Recipes/.test($('#import .imp-group').textContent) && /3 links/.test($('#import .imp-group').textContent)`));
      check('with your categories to pick from, and + New', await js(`document.querySelectorAll('#import .imp-cats [data-imp="cat"]').length === visibleCategories().length && !!document.querySelector('#import [data-imp="new-cat"]')`));
      check('and no confusing "the other N too" switch', await js(`!document.querySelector('[data-imp="folder-too"]')`));

      // A number key puts the whole folder in that category.
      const recipes = saved().items.filter((i) => i.toSort === 'Recipes').map((i) => i.id);
      const second = await js(`visibleCategories()[1].id`);
      await js(`document.querySelector('#import .imp-cats button').focus(); 1`);
      await key('2');
      check('one key sorts the whole folder', recipes.length === 3 && saved().items.filter((i) => recipes.includes(i.id)).every((i) => i.category === second && !i.toSort));

      // A mixed folder, one by one.
      check('next folder: Mixed', await js(`/Mixed/.test($('#import .imp-group').textContent)`));
      await js(`document.querySelector('[data-imp="one-by-one"]').click()`); await wait(200);
      check('One by one shows a single link', await js(`!!document.querySelector('#import .imp-link') && !document.querySelector('#import .imp-group')`));
      const one = await js(`currentToSort().id`);
      await js(`document.querySelector('#import .imp-cats [data-cat="learn"]').click()`); await wait(500);
      check('a pick then sorts only that link', saved().items.find((i) => i.id === one).category === 'learn' && saved().items.filter((i) => i.toSort === 'Mixed').length === 1);

      // Skipped ones wait for later.
      const skipped = await js(`currentToSort().id`);
      await js(`[...document.querySelectorAll('#import [data-imp]')].find((b) => b.dataset.imp === 'skip').click()`); await wait(300);
      check('Skip leaves it marked for later', !!saved().items.find((i) => i.id === skipped).toSort);

      // A new category, made right there.
      await js(`document.querySelector('#import [data-imp="new-cat"]').click()`); await wait(100);
      await js(`const b = document.querySelector('#import .new-cat-name'); b.value = 'Podcasts'; b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 1`); await wait(800);
      const pod = saved().categories.find((c) => c.name === 'Podcasts');
      check('+ New makes a category and puts the link in it', pod && saved().items.some((i) => i.category === pod.id && !i.toSort));
      check('then: done for now, 1 left for later', await js(`/Done for now. 1 left/.test($('#import').textContent)`));

      await js(`$('#import').close(); go('home')`); await wait(400);
      check('Home shows what\'s left to sort, with Sort them', await js(`/From your browser, to sort/.test(document.body.textContent) && !!document.querySelector('[data-action="sort-links"]')`));
      await js(`go('shelf')`); await wait(300);
      check('the Shelf offers "Sort 1 link"', await js(`!$('#sort-links').hidden && /Sort 1/.test($('#sort-links').textContent)`));

      // Remove takes it off the shelf.
      await js(`openSorter()`); await wait(300);
      check('Sort brings back the skipped one', (await js(`currentToSort() && currentToSort().id`)) === skipped);
      await js(`document.querySelector('#import [data-imp="remove"]').click()`); await wait(500);
      check('Remove takes it off the shelf', !saved().items.some((i) => i.id === skipped));
      check('when nothing is left: All sorted', await js(`waitingToSort().length === 0 && /All sorted/.test($('#import').textContent)`));
      await js(`$('#import').close(); 1`); await wait(300);
      check('and the Sort buttons go away', await js(`$('#sort-links').hidden`));
      // A redraw (as each refreshed preview arrives) must not pull you back up.
      await js(`go('shelf')`); await wait(300);
      const down = await js(`window.scrollTo(0, 600); fillShelf(); fillShelf(); Math.round(scrollY)`);
      check('the Shelf stays where you scrolled while it redraws', down === 600, `(at ${down})`);
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    fs.rmSync(fake, { recursive: true, force: true });
    win.close();
  });
});
