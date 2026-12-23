// A brand-new install (a friend's PC, another Windows account): no shelf and
// no original Shelf to copy. Runs in its own empty folders (not a copy).
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-new-'));
const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-appdata-')); // no %APPDATA%\Shelf here
app.setPath('appData', appData);
app.setPath('userData', dir);
process.env.SHELF_BACKUP_DIR = dir;
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8'));

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2500);
      check('a new shelf starts with marked examples and the welcome', saved().items.length > 0 && saved().items.every((i) => i.example) && saved().settings.welcome === true);
      check('the welcome is open', await js(`$('#welcome').open`));
      check('a new shelf starts in dark mode', saved().settings.theme === 'dark' && require('electron').nativeTheme.themeSource === 'dark');
      check('the first window fills the screen (maximized)', win.opensMaximized === true);
      check('Esc does not skip the first-run question', await js(`(() => { $('#welcome').dispatchEvent(new Event('cancel', { cancelable: true })); return $('#welcome').open; })()`));
      // Through every card to the last one.
      await js(`for (let n = 0; n < 20 && document.querySelector('[data-wel="next"]'); n++) document.querySelector('[data-wel="next"]').click(); 1`);
      check('the last card asks: Start empty or Keep the examples', await js(`!!document.querySelector('[data-wel="empty"]') && !!document.querySelector('[data-wel="keep"]')`));
      await js(`document.querySelector('[data-wel="empty"]').click()`);
      await wait(800);
      await js(`document.querySelector('[data-wel="safe-later"]')?.click(); 1`); // the Drive card, where Google sign-in is built in
      await wait(400);
      check('Start empty: the examples are gone', saved().items.length === 0 && (await js(`state.data.items.length`)) === 0);
      check('the categories stay', saved().categories.length >= 5);
      check('the welcome won’t show again', saved().settings.welcome === false && !(await js(`$('#welcome').open`)));
      check('backups are on (into Documents, here the test folder)', saved().settings.backup.folder === dir);
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
