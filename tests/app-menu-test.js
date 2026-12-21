// Linux AppImage: on first start Shelfish offers to add itself to the app menu,
// as a message inside the window (not a box before it). Runs only on Linux (on
// Windows it just says so). The "AppImage" is a fake path and the menu folder a
// throwaway one (XDG_DATA_HOME), so no real menu is touched.
const { app, dialog } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (process.platform !== 'linux') {
  console.log('(Linux only, nothing to check here)');
  console.log('0 passed, 0 failed');
  process.exit(0);
}

const dir = process.env.SHELF_TEST_DIR;
const share = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-share-'));
process.env.XDG_DATA_HOME = share;
process.env.APPIMAGE = '/opt/My Apps/Shelfish.AppImage';
app.setPath('userData', dir);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const boxes = [];
dialog.showMessageBox = async (_win, options) => { boxes.push(options.message); return { response: 1 }; };

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      const js = (code) => win.webContents.executeJavaScript(code);
      const until = async (code, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { if (await js(code)) return true; await wait(100); } return false; };
      const entry = path.join(share, 'applications', 'shelfish.desktop');
      const icon = path.join(share, 'icons', 'hicolor', '512x512', 'apps', 'shelfish.png');
      const offer = `[...document.querySelectorAll('.toast')].find((el) => /app menu\\?/.test(el.textContent))`;
      const shown = await until(`!!${offer}`);
      check('the window shows a message offering the app menu', shown);
      check('no box pops up before or over the window', boxes.length === 0, boxes.join(' | '));
      check('the message says how it helps', await js(`(${offer} || {}).textContent || ''`).then((x) => /without the terminal/.test(x)));
      check('it remembers it asked', JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8')).settings.appMenuAsked === true);
      check('asking again in the same run says no (asked once)', (await js(`shelf.appMenuOffer()`)) === false);
      await js(`(${offer}).querySelector('button:not(.toast-x)').click()`);
      check('Add to app menu says it is done', await until(`[...document.querySelectorAll('.toast')].some((el) => /in your app menu now/.test(el.textContent))`));
      check('the menu entry is written', fs.existsSync(entry));
      const text = fs.existsSync(entry) ? fs.readFileSync(entry, 'utf8') : '';
      check('it opens this AppImage (a path with a space, quoted)', text.includes('Exec="/opt/My Apps/Shelfish.AppImage" %U'));
      check('it has the Shelfish icon', fs.existsSync(icon) && text.includes(`Icon=${icon}`));
      check('no terminal', text.includes('Terminal=false'));
      check('the taskbar name matches the entry', process.env.CHROME_DESKTOP === 'shelfish.desktop');
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    fs.rmSync(share, { recursive: true, force: true });
    app.exit(fail ? 1 : 0);
  });
});
