// A shelf saved by a newer Shelfish (a higher format number): this version
// shows it, says it can't save changes (a message that stays), and never
// writes the file, whatever you do.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.welcome = false;
  d.version = 99;
  d.fromTheFuture = { kept: true };
  fs.writeFileSync(file, JSON.stringify(d));
}
const before = fs.readFileSync(file, 'utf8');

app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2000);
      check('the shelf is shown', await js(`state.data.items.length > 0`));
      const msg = await js(`[...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).find((t) => t.includes('newer version')) || ''`);
      check('a message says changes are not saved', msg.includes('not saved'), msg.slice(0, 90));
      check('...with Check for updates', msg.includes('Check for updates'));
      await wait(7000);
      check('...and it stays', await js(`[...document.querySelectorAll('#toasts .toast')].some((t) => t.textContent.includes('newer version'))`));
      // Try to change things the usual ways.
      const item = await js(`state.data.items[0].id`);
      await js(`shelf.saveItem({ id: ${JSON.stringify(item)}, title: 'changed here' })`);
      await js(`shelf.setSetting('weeklyGoal', 6)`);
      await wait(300);
      check('nothing is written to the file', fs.readFileSync(file, 'utf8') === before);
      check('no version copy is made for it', !fs.readdirSync(dir).some((f) => /^shelf\.json\.before-\d/.test(f)));
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
