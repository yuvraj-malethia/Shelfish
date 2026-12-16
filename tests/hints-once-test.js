// 3.2.0: every hint shows once, ever, however it goes away (Got it, scrolling,
// Esc, another screen), and "How Shelfish works" never brings them back.
// Also the Ctrl+Alt+S switch in Keyboard shortcuts: on by default, off releases the keys,
// and the empty-shelf pill and the shortcuts list follow it.
const { app, globalShortcut } = require('electron');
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

check('Ctrl+Alt+S is on for everyone unless turned off', require('../src/seed').defaultSettings().quickAddKey === true);

// A user who gets hints: none seen yet.
const start = saved(); start.settings.hints = []; delete start.settings.quickAddKey; fs.writeFileSync(file, JSON.stringify(start));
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
    // Waits for a bubble on this screen, then closes it the given way without Got it.
    const showAndClose = async (view, how) => {
      await js(`hints.shown.clear(); go('${view}')`); await wait(1800);
      const text = await bubble();
      const id = await js(`hints.hint ? hints.hint.id : ''`);
      if (how === 'scroll') await js(`window.dispatchEvent(new Event('scroll')); 1`);
      if (how === 'esc') await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1`);
      if (how === 'screen') await js(`go('log')`);
      await wait(500);
      return { text, id };
    };
    try {
      await wait(2500);
      // --- Hints, each closed a different way, none with Got it.
      const a = await showAndClose('shelf', 'scroll');
      check('a hint shows (Shelf)', a.id !== '', a.text);
      check('scrolled away without Got it: saved as seen', saved().settings.hints.includes(a.id), a.id);
      const b = await showAndClose('shelf', 'esc');
      check('another hint shows (Shelf)', b.id !== '' && b.id !== a.id, b.text);
      check('closed with Esc: saved as seen', saved().settings.hints.includes(b.id), b.id);
      const c = await showAndClose('reading', 'screen');
      check('a third hint shows (Books)', c.id !== '' && ![a.id, b.id].includes(c.id), c.text);
      check('left for another screen: saved as seen', saved().settings.hints.includes(c.id), c.id);

      // "How Shelfish works" is only the tour now.
      const before = JSON.stringify(saved().settings.hints);
      await js(`document.querySelector('#view [data-action="menu"]').click(); 1`); await wait(400);
      await js(`document.querySelector('[data-menu="welcome"]').click(); 1`); await wait(600);
      check('How Shelfish works opens the tour', await js(`$('#welcome').open`));
      await js(`$('#welcome').close(); 1`); await wait(300);
      check('and leaves the hints you have seen alone', JSON.stringify(saved().settings.hints) === before, JSON.stringify(saved().settings.hints));

      // Opening the app again: none of them comes back.
      win.webContents.reload();
      await new Promise((r) => win.webContents.once('did-finish-load', r));
      await wait(2500);
      const back = [];
      for (const view of ['shelf', 'reading', 'shelf', 'reading', 'home']) {
        await js(`hints.shown.clear(); go('${view}')`); await wait(1800);
        const id = await js(`hints.hint ? hints.hint.id : ''`);
        if ([a.id, b.id, c.id].includes(id)) back.push(id);
        await js(`closeHint(); 1`);
      }
      check('after opening the app again, none of those hints comes back', back.length === 0, back.join(', '));

      // --- Ctrl+Alt+S switch.
      let status = await js(`shelf.shortcutStatus()`);
      check('Settings knows Ctrl+Alt+S is on', status.on === true && status.keys === 'Ctrl+Alt+S');
      check('it reports truthfully whether the keys reached Shelfish', status.working === globalShortcut.isRegistered('Control+Alt+S'),
        `(working: ${status.working}; another program, like a running Shelfish, may hold them)`);
      await js(`openKeys()`); await wait(600);
      check('Keyboard shortcuts has the switch, ticked', await js(`!!document.querySelector('#keys input[data-keys="qk-toggle"]:checked')`));
      check('Backups (Settings) is only about backups again', !(await js(`openSettings().then(() => $('#settings').textContent)`)).includes('Ctrl+Alt+S'));
      await js(`$('#settings').close(); 1`);
      await js(`openKeys()`); await wait(600);
      await js(`document.querySelector('#keys input[data-keys="qk-toggle"]').click(); 1`); await wait(600);
      status = await js(`shelf.shortcutStatus()`);
      check('off: saved, and Shelfish lets go of the keys', saved().settings.quickAddKey === false && status.on === false && !globalShortcut.isRegistered('Control+Alt+S'));
      check('off: the window stays open, says it is off, no warning', await js(`$('#keys').open && $('#keys').textContent.includes('(turned off)') && !document.querySelector('#keys .warn')`));
      await js(`$('#keys').close(); 1`);
      await js(`(() => { const p = document.createElement('div'); p.id = 'fs-probe'; p.innerHTML = firstSteps(); document.body.append(p); })(); 1`);
      check('off: the empty-shelf pill no longer offers Ctrl+Alt+S', !(await js(`$('#fs-probe').textContent`)).includes('Ctrl+Alt+S'));
      await js(`$('#fs-probe').remove(); openKeys()`); await wait(600);
      await js(`document.querySelector('#keys input[data-keys="qk-toggle"]').click(); 1`); await wait(600);
      status = await js(`shelf.shortcutStatus()`);
      check('on again: saved', saved().settings.quickAddKey === true && status.on === true);
      check('on again: a warning only when another program has the keys', (await js(`!!document.querySelector('#keys .warn')`)) === !status.working);
      await js(`$('#keys').close(); 1`);
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
