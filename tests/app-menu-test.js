// Linux AppImage: on first start Shelfish offers to add itself to the app menu.
// Runs only on Linux (on Windows it just says so). The "AppImage" is a fake
// path and the menu folder a throwaway one (XDG_DATA_HOME), so no real menu is
// touched; the question is answered by replacing dialog.showMessageBox.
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
const asked = [];
dialog.showMessageBox = async (_win, options) => { asked.push(options.message); return { response: 0 }; };

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      await wait(4000);
      const entry = path.join(share, 'applications', 'shelfish.desktop');
      const icon = path.join(share, 'icons', 'hicolor', '512x512', 'apps', 'shelfish.png');
      check('it asks once to add Shelfish to the app menu', asked.length === 1 && /app menu/.test(asked[0]), asked.join(' | '));
      check('the menu entry is written', fs.existsSync(entry));
      const text = fs.existsSync(entry) ? fs.readFileSync(entry, 'utf8') : '';
      check('it opens this AppImage (a path with a space, quoted)', text.includes('Exec="/opt/My Apps/Shelfish.AppImage" %U'));
      check('it has the Shelfish icon', fs.existsSync(icon) && text.includes(`Icon=${icon}`));
      check('no terminal', text.includes('Terminal=false'));
      check('it remembers it asked', JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8')).settings.appMenuAsked === true);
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
