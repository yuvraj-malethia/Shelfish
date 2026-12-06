// Someone updating from an earlier Shelfish sees What's new once, by itself.
// Runs on a copy of the shelf (tests/run.js), which is set to an older version here.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
const version = require('../package.json').version;
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.seenVersion = '3.1.1';
  d.settings.welcome = false;
  fs.writeFileSync(file, JSON.stringify(d));
}
app.setPath('userData', dir);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      const notes = await (async () => { await wait(1500); return js(`(WHATS_NEW[${JSON.stringify(version)}] || []).length`); })();
      if (!notes) {
        check(`${version} has no What's new, so nothing pops up`, true);
      } else {
        let open = false;
        for (let i = 0; i < 20 && !open; i++) { await wait(300); open = await js(`$('#about').open`); }
        check(`updating from 3.1.1: What's new opens by itself`, open && (await js(`/What's new/.test($('#about').textContent)`)));
        await wait(300);
        check('and it counts as seen', JSON.parse(fs.readFileSync(file, 'utf8')).settings.seenVersion === version);
      }
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
