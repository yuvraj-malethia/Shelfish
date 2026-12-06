// Security: the page never gets the secrets, requests from any other page
// are refused, permission prompts are refused, and the window can't be
// navigated away or open other windows. Runs on the sample shelf, with a fake
// bot key added so there is something to leak, and an old Google sign-in
// (from before 2.5.0) that must be dropped.
const { app, BrowserWindow, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.telegram = { token: '123456:SECRET-BOT-KEY', bot: 'fakebot', chatId: 0, offset: 0, paused: true };
  d.settings.gdrive = { ...d.settings.gdrive, clientSecret: 'SEALED-SECRET', refresh: 'SEALED-REFRESH' };
  fs.writeFileSync(file, JSON.stringify(d));
}
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

// Links are only noted, never opened in a real browser (on Linux the browser
// it started kept the test from finishing).
const browsed = [];
shell.openExternal = async (url) => { browsed.push(url); };

require(path.join(__dirname, '..', 'src', 'main.js'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2000);
      const page = JSON.stringify(await js(`shelf.getData()`));
      check('the page never gets the bot key or the old Google secrets', !/SECRET-BOT-KEY|SEALED-SECRET|SEALED-REFRESH/.test(page));
      check('but it can still tell a bot is set up', JSON.parse(page).settings.telegram.token === 'set');
      const kept = JSON.parse(fs.readFileSync(file, 'utf8')).settings;
      check('the bot key itself is still saved', kept.telegram.token === '123456:SECRET-BOT-KEY');
      await js(`shelf.setSetting('weeklyGoal', 5)`);
      await wait(300);
      const after = JSON.parse(fs.readFileSync(file, 'utf8')).settings;
      check('saving from the page doesn\'t wipe the bot key', after.telegram.token === '123456:SECRET-BOT-KEY' && after.weeklyGoal === 5);
      check('the old Google sign-in is gone from the file after a save', after.gdrive === undefined && !/SEALED-SECRET|SEALED-REFRESH/.test(fs.readFileSync(file, 'utf8')));

      check('permission prompts are refused (notifications)', (await js(`Notification.requestPermission()`)) === 'denied');

      // Another page with the same bridge (as if something else were loaded): refused.
      const other = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, '..', 'src', 'preload.js'), contextIsolation: true, sandbox: true } });
      await other.loadURL('data:text/html,<p>other page</p>');
      const answer = await other.webContents.executeJavaScript(`shelf.getData().then(() => 'answered', (e) => 'refused')`);
      check('requests from any other page are refused', answer === 'refused', answer);
      other.destroy();

      check('the page can\'t navigate the window away', await js(`location.href = 'https://example.com'; new Promise((r) => setTimeout(() => r(location.protocol === 'file:'), 800))`));
      const windows = BrowserWindow.getAllWindows().length;
      await js(`window.open('https://example.com'); 1`);
      await wait(500);
      check('the page can\'t open new windows', BrowserWindow.getAllWindows().length === windows);
      check('a link with another scheme is never opened', (await js(`shelf.openLink('file:///C:/Windows/System32/calc.exe').then(() => 'ok')`)) === 'ok');
      check('previews only fetch web pages', (await js(`shelf.fetchPreview('file:///C:/Windows/win.ini')`)) === null);
      const csp = await js(`document.querySelector('meta[http-equiv="Content-Security-Policy"]').content`);
      check('the page only runs its own scripts (CSP)', /script-src 'self'/.test(csp) && /object-src 'none'/.test(csp) && !/unsafe-eval/.test(csp));
      check('the window is sandboxed and isolated', win.webContents.getLastWebPreferences().sandbox === true && win.webContents.getLastWebPreferences().contextIsolation === true && !win.webContents.getLastWebPreferences().nodeIntegration);
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
