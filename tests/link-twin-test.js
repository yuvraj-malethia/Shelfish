// + (and Ctrl+Alt+S) fill in the link you copied, unless it is already on
// your shelf. A manga link follows your chapter (ch 1146 -> 1147), so the
// chapter link you copied earlier must still count as "already on your shelf",
// or + keeps offering it again. Runs on a copy of the shelf (tests/run.js).
const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

app.setPath('userData', process.env.SHELF_TEST_DIR);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const themeBefore = JSON.parse(fs.readFileSync(path.join(process.env.SHELF_TEST_DIR, 'shelf.json'), 'utf8')).settings.theme;

require(path.join(__dirname, '..', 'src', 'main.js'));

const SITE = 'https://w76.onepiece-manga-online.net/manga/one-piece-chapter-';

app.on('browser-window-created', (_e, win) => {
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    let copied = '';
    ipcMain.removeHandler('clipboard:url'); // never his real clipboard
    ipcMain.handle('clipboard:url', () => copied);
    ipcMain.removeHandler('preview:fetch'); // no web
    ipcMain.handle('preview:fetch', () => null);
    // Press + with this link copied: what lands in the Link box?
    const add = async (link) => {
      copied = link;
      await js(`document.querySelectorAll('.toast').forEach((t) => t.remove()); addNew()`);
      await wait(500);
      const result = await js(`({ url: $('#editor [name=url]').value, toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' ') })`);
      await js(`$('#editor').close()`);
      await wait(200);
      return result;
    };
    try {
      await wait(3000);
      check('an existing shelf keeps its own theme (dark is only for new shelves)', (await js(`state.data.settings.theme`)) === themeBefore, themeBefore);

      // One Piece at ch 1146, then a step on: the saved link moves to 1147.
      const id = await js(`shelf.saveItem({ ...blankDraft({}), title: 'One Piece', category: 'read', kind: 'manga', unit: 'chapter', at: 1146, total: 0, url: '${SITE}1146/' }).then((s) => { upsertItem(s); return s.id; })`);
      await js(`shelf.saveItem({ ...findItem('${id}'), at: 1147 }).then(upsertItem)`);
      check('the saved link followed the chapter', (await js(`findItem('${id}').url`)) === `${SITE}1147/`);

      let r = await add(`${SITE}1146/`);
      check('1. the old chapter link you copied: not offered again', r.url === '', r.url);
      check('1. and it says where it is', /One Piece/.test(r.toast) && /1147/.test(r.toast), r.toast);

      r = await add(`${SITE}1147/`);
      check('2. the same link as saved: not offered', r.url === '', r.url);

      r = await add(`${SITE}1200/`);
      check('3. a later chapter of the same series: not offered either', r.url === '', r.url);

      r = await add('https://w76.onepiece-manga-online.net/manga/chainsaw-man-chapter-1146/');
      check('4. another series on the same site: offered as new', r.url.includes('chainsaw-man'), r.url);

      r = await add('https://w77.onepiece-manga-online.net/manga/one-piece-chapter-1146/');
      check('5. another mirror (host): offered (could be a different site)', r.url.startsWith('https://w77.'), r.url);

      r = await add('https://www.youtube.com/watch?v=1147abc');
      check('6. an unrelated link with numbers: offered', r.url.includes('youtube'), r.url);

      // Ctrl+Alt+S from another app goes the same way.
      win.webContents.send('quick-add', { url: `${SITE}1146/`, hasImage: false });
      await wait(500);
      check('7. Ctrl+Alt+S with the old chapter link: not offered again', (await js(`$('#editor [name=url]').value`)) === '');
      await js(`$('#editor').close()`);

      // Typing it into Link in the Add window warns too.
      await js(`openEditor(null, {})`);
      await js(`(() => { const u = $('#editor [name=url]'); u.value = '${SITE}1146/'; u.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await wait(1200);
      check('8. pasted into Link: "Already on your shelf"', /Already on your shelf as "One Piece"/.test(await js(`$('.ed-status').textContent`)), await js(`$('.ed-status').textContent`));
      await js(`$('#editor').close()`);

      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message, errors.join(' | '));
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
