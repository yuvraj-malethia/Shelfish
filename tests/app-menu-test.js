// Linux AppImage: 3.4.0 no longer offers to add Shelfish to the app menu (the
// AppImage catalog recommends leaving that to Gear Lever / AppImageLauncher).
// An entry someone added with 3.1.1-3.3.0 still follows the AppImage if it moved.
// Runs only on Linux. The "AppImage" is a fake path and the menu folder a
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
const entry = path.join(share, 'applications', 'shelfish.desktop');
// An entry from an older Shelfish, pointing at where the AppImage used to be.
fs.mkdirSync(path.dirname(entry), { recursive: true });
fs.writeFileSync(entry, '[Desktop Entry]\nType=Application\nName=Shelfish\nExec="/home/me/Old place/Shelfish.AppImage" %U\nTerminal=false\n');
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
      await wait(4000); // the old offer came 1.5 s after start
      const toasts = await js(`[...document.querySelectorAll('.toast')].map((el) => el.textContent).join(' | ')`);
      check('no message offers the app menu any more', !/app menu/i.test(toasts), toasts);
      check('no box pops up before or over the window', boxes.length === 0, boxes.join(' | '));
      check('the window has no way left to ask', await js(`typeof shelf.appMenuOffer === 'undefined' && typeof shelf.appMenuAdd === 'undefined'`));
      const text = fs.readFileSync(entry, 'utf8');
      check('an entry added by an older Shelfish follows the AppImage that moved', text.includes('Exec="/opt/My Apps/Shelfish.AppImage" %U'), text);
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
