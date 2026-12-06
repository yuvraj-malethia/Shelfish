// A link pasted into Title (Add opens with the copied link in Link and the
// cursor in Title) must not stop the page's own title from filling in.
// Runs on a copy of the shelf (tests/run.js); previews come from a fake, no web.
const { app, ipcMain } = require('electron');
const path = require('path');

app.setPath('userData', process.env.SHELF_TEST_DIR);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

require(path.join(__dirname, '..', 'src', 'main.js'));

const LINK = 'https://www.youtube.com/watch?v=isdLel273rQ';
const TITLE = 'The Paradox of an Infinite Universe';

app.on('browser-window-created', (_e, win) => {
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    // The page answers after 400 ms, like a real site.
    ipcMain.removeHandler('preview:fetch');
    ipcMain.handle('preview:fetch', async () => { await wait(400); return { title: TITLE, siteName: 'YouTube', image: '', icon: '', description: 'By Kurzgesagt' }; });
    const paste = (text) => js(`(() => { const t = $('#editor [name=title]'); t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const title = () => js(`$('#editor [name=title]').value`);
    const url = () => js(`$('#editor [name=url]').value`);
    try {
      await wait(3000);

      // 1. Your case: Add with a copied link, Ctrl+V straight into Title.
      await js(`openEditor(null, { url: '${LINK}' })`);
      await paste(LINK);
      await wait(900);
      check('1. pasted into Title before the page answered: the real title fills in', (await title()) === TITLE, await title());
      check('1. the link stays in Link', (await url()) === LINK);
      await js(`$('#editor').close()`);

      // 2. The page answered first, then the link is pasted over the title.
      await js(`openEditor(null, { url: '${LINK}' })`);
      await wait(900);
      await paste(LINK);
      await wait(100);
      check('2. pasted over the found title: the found title comes back', (await title()) === TITLE, await title());
      await js(`$('#editor').close()`);

      // 3. Add with nothing copied, link pasted into Title by mistake.
      await js(`openEditor(null, {})`);
      await paste(LINK);
      await wait(900);
      check('3. the link moves to Link', (await url()) === LINK, await url());
      check('3. and the real title fills in', (await title()) === TITLE, await title());
      await js(`$('#editor').close()`);

      // 4. A title you type yourself is never replaced.
      await js(`openEditor(null, { url: '${LINK}' })`);
      await paste('Watch this one with Arjun');
      await wait(900);
      check('4. your own title stays', (await title()) === 'Watch this one with Arjun', await title());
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
