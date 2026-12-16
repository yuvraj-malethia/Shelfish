// One-time hints (hints.js): a shelf that was in use before them never sees
// them; a new one gets one bubble at a time, beside the feature, at most two
// a session; a hint shown once is seen for good (Got it or not); using the
// feature first counts too; no bubble while a dialog is open. HINT_SHOTS=<folder> also saves a picture of one.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));

check('a new shelf starts with no hints seen', JSON.stringify(require('../src/seed').defaultSettings().hints) === '[]');

// Like a shelf from before the hints: no hints key at all.
const before = saved(); delete before.settings.hints; fs.writeFileSync(file, JSON.stringify(before));
require(path.join(__dirname, '..', 'src', 'main.js'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const errors = [];
    win.webContents.on('console-message', (_ev, level, message) => { if (level >= 3) errors.push(message); });
    const bubble = () => js(`document.querySelector('.tip-bubble') ? document.querySelector('.tip-bubble').textContent : ''`);
    try {
      await wait(2500);
      check('a shelf in use before the hints never sees them', JSON.stringify(saved().settings.hints) === '["*"]');
      await js(`go('shelf')`); await wait(1700);
      check('so no bubble on it', (await bubble()) === '');

      // From here on, as a new user.
      await js(`state.data.settings.hints = []; hints.shown.clear(); go('shelf')`); await wait(500);
      check('nothing at once: it waits a moment', (await bubble()) === '');
      await wait(1200);
      check('then one bubble, beside its feature', /Ctrl\+V/.test(await bubble()) && await js(`document.querySelectorAll('.tip-bubble').length === 1`));
      check('inside the window, clear of the dock', await js(`(() => { const r = document.querySelector('.tip-bubble').getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight - 80; })()`));
      if (process.env.HINT_SHOTS) {
        win.setOpacity(0); win.setIgnoreMouseEvents(true); win.setPosition(0, 0); await wait(400);
        const shot = await Promise.race([win.webContents.capturePage(), wait(8000).then(() => null)]);
        if (shot) fs.writeFileSync(path.join(process.env.HINT_SHOTS, 'hint-shelf.png'), shot.toPNG());
      }
      await js(`document.querySelector('.tip-bubble button').click()`); await wait(400);
      check('Got it hides it', (await bubble()) === '');
      check('and keeps it away for good', saved().settings.hints.includes('quick-add'));

      await js(`go('shelf')`); await wait(1700);
      check('the next screen visit may show the next one', /this menu/.test(await bubble()));
      await js(`go('home')`); await wait(1700);
      const third = await bubble();
      check('but never more than two a session', third === '', third);
      check('a hint shown once is saved as seen, even when nobody clicked Got it', saved().settings.hints.includes('more-ways'));

      // Using a feature counts, bubble or not.
      await js(`state.data.settings.hints = state.data.settings.hints.filter((h) => h !== 'more-ways'); 1`);
      await js(`document.querySelector('#view [data-action="menu"]').click()`); await wait(400);
      check('using the feature counts as seen', await js(`state.data.settings.hints.includes('more-ways')`));
      await js(`closeMenu(); 1`);

      await js(`hints.shown.clear(); state.data.settings.hints = state.data.settings.hints.filter((h) => h !== 'quick-add'); document.querySelector('dialog').showModal(); go('shelf')`); await wait(1700);
      check('no bubble while a dialog is open', (await bubble()) === '');
      await js(`document.querySelector('dialog[open]').close(); 1`);
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
