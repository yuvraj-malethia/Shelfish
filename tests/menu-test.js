// The ... menu: three groups split by lines, never taller than the window,
// shortcuts in their own window, and Report a problem at the top level
// (copies the details, opens the problem form; About's button does the same).
// Every menu entry from before is still there.
const { app, shell, clipboard } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.welcome = false;
  d.settings.theme = 'dark';
  fs.writeFileSync(file, JSON.stringify(d));
}
// Nothing really opens and your clipboard is untouched.
const browsed = [];
shell.openExternal = async (url) => browsed.push(url);
const copied = [];
clipboard.writeText = async (text) => { copied.push(text); };

app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const shots = path.join(__dirname, '..', 'shots');

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const shot = async (name) => {
      fs.mkdirSync(shots, { recursive: true });
      const img = await Promise.race([win.webContents.capturePage(), wait(8000).then(() => null)]);
      if (img) fs.writeFileSync(path.join(shots, name), img.toPNG());
    };
    const openMenu = async () => {
      await js(`closeMenu(); document.querySelector('#view [data-action="menu"]').click(); 1`);
      await wait(300);
    };
    try {
      win.setContentSize(1180, 800);
      await wait(1500);
      await js(`go('home')`); await wait(300);

      await openMenu();
      const keys = await js(`[...document.querySelectorAll('#menu [data-menu]')].map((b) => b.dataset.menu)`);
      const before = ['welcome', 'settings', 'categories', 'refresh', 'export', 'bookmarks', 'import', 'folder', 'about', 'trash'];
      check('every menu entry from before is still there', before.every((k) => keys.includes(k)), keys.join(' '));
      check('the menu is split into three groups', await js(`document.querySelectorAll('#menu .menu-sep').length === 2`));
      check('the shortcut list is no longer inside the menu', await js(`!document.querySelector('#menu dl, #menu .menu-keys')`));
      check('Report a problem is in the menu, in the accent colour', await js(`(() => {
        const b = document.querySelector('#menu [data-menu="report"]');
        return !!b && b.textContent.includes('Report a problem') && getComputedStyle(b).color === getComputedStyle(document.body).getPropertyValue('--accent').trim().replace(/^#(..)(..)(..)$/, (_, r, g, bl) => \`rgb(\${parseInt(r, 16)}, \${parseInt(g, 16)}, \${parseInt(bl, 16)})\`);
      })()`));
      check('the whole menu fits in the window', await js(`(() => { const m = $('#menu'); return m.getBoundingClientRect().bottom <= innerHeight && m.scrollHeight <= m.clientHeight + 1; })()`));
      await shot('menu-dark.png');

      // A short window: the menu stays inside it and scrolls.
      win.setContentSize(1180, 480); await wait(400);
      await openMenu();
      check('in a short window the menu stays inside it', await js(`$('#menu').getBoundingClientRect().bottom <= innerHeight`));
      const scrolled = await js(`(() => { const m = $('#menu'); m.scrollTop = 9999; return m.scrollTop > 0; })()`);
      check('...and scrolls to its last entries', scrolled);
      check('scrolling inside the menu keeps it open', await js(`!$('#menu').hidden`));
      await js(`closeMenu()`);
      win.setContentSize(1180, 800); await wait(400);

      // Keyboard shortcuts window.
      await openMenu();
      await js(`document.querySelector('#menu [data-menu="keys"]').click(); 1`); await wait(400);
      check('Keyboard shortcuts opens its own window', await js(`$('#keys').open`));
      check('...listing the shortcuts, Add from any app included', await js(`(() => { const t = $('#keys').textContent; return t.includes('Ctrl+V') && t.includes(shelf.quickAddKeys) && t.includes('Home, Reading, Shelf, Log'); })()`));
      check('the menu closed when it opened', await js(`$('#menu').hidden`));
      await shot('keys-dark.png');
      await js(`document.querySelector('[data-keys="close"]').click(); 1`); await wait(200);
      check('its x closes it', await js(`!$('#keys').open`));

      // Report a problem from the menu.
      await openMenu();
      await js(`document.querySelector('#menu [data-menu="report"]').click(); 1`); await wait(600);
      check('Report a problem copies the details', copied.length === 1 && copied[0].includes(require('../package.json').version), copied[0] && copied[0].slice(0, 80));
      check('...and opens the problem form', browsed.some((u) => /\/issues\/new/.test(u)), browsed.join(' '));
      check('...and says what to do next', await js(`[...document.querySelectorAll('#toasts .toast')].some((t) => t.textContent.includes('copied') && t.textContent.includes('Every report is read'))`));

      // About's Report a problem still works the same way.
      await js(`openAbout()`); await wait(400);
      await js(`document.querySelector('[data-about="report"]').click(); 1`); await wait(600);
      check('About: Report a problem still copies the details', copied.length === 2);
      check('About: and still says so in its status line', await js(`$('#about .about-state').textContent.includes('copied')`));
      await js(`$('#about').close()`);

      // Light theme screenshot.
      await js(`document.querySelector('#toasts')?.replaceChildren(); 1`);
      await js(`shelf.setTheme ? shelf.setTheme('light') : 1`); await wait(300);
      await openMenu();
      await js(`document.querySelector('#menu [data-action="theme"][data-theme="light"]').click(); 1`); await wait(500);
      await openMenu();
      await shot('menu-light.png');
      await js(`document.querySelector('#menu [data-action="theme"][data-theme="dark"]').click(); 1`); await wait(300);
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
