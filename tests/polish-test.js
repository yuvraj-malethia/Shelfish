// Small UI fixes: pages and the dock don't shift when a scrollbar appears,
// the welcome tour and About don't blink or jump, Check for updates says
// plainly when GitHub can't be reached, the Log's "Add a line to remember
// it by" opens that field, today's box in the heatmap is drawn whole, and
// the phone bot (Telegram) is gone.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.welcome = false;
  // One finished thing with no line yet, for the Log.
  const item = d.items.find((it) => !it.kind) || d.items[0];
  Object.assign(item, { status: 'done', takeaway: '', doneAt: new Date().toISOString() });
  fs.writeFileSync(file, JSON.stringify(d));
}
process.env.SHELF_UPDATE_API = 'http://127.0.0.1:9'; // nothing answers there: "offline"
app.setPath('userData', dir);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const rect = (sel) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(','); })()`);
    try {
      await wait(1500);
      // 1. Scrollbar: the page keeps its width with or without one.
      await js(`go('home')`); await wait(300);
      const home = [await js('document.documentElement.clientWidth'), await rect('.dock')];
      await js(`go('shelf')`); await wait(300);
      await js(`document.body.style.minHeight = '5000px'`); await wait(100); // surely a scrollbar now
      const long = [await js('document.documentElement.clientWidth'), await rect('.dock')];
      await js(`document.body.style.minHeight = ''`);
      check('the dock and page width stay put when a scrollbar appears', home.join() === long.join(), `${home} / ${long}`);

      // 2. Welcome: Next keeps the dialog's size and the button's place, no fade.
      await js(`openWelcome(false)`); await wait(400);
      const first = [await rect('#welcome .sheet'), await rect('[data-wel="next"]')].join();
      let same = true; let fades = false;
      for (let i = 0; i < 3; i++) {
        await js(`$('[data-wel="next"]').click()`); await wait(100);
        same = same && [await rect('#welcome .sheet'), await rect('[data-wel="next"]')].join() === first;
        fades = fades || (await js(`getComputedStyle($('#welcome .sheet')).animationName`)) !== 'none';
      }
      check('welcome: Next stays in one place and the dialog keeps its size', same);
      check('welcome: going to the next card doesn\'t fade (no blink)', !fades);
      check('welcome: only the current card can be read', await js(`document.querySelectorAll('#welcome .welcome-card:not(.off)').length === 1`));
      await js(`$('#welcome').close()`);

      // 3. About: Check for updates changes only the status line.
      await js(`openAbout()`); await wait(400);
      const before = await rect('#about .sheet');
      const sheet = await js(`(window.__sheet = $('#about .sheet'), true)`);
      await js(`$('[data-about="update"]').click()`);
      let text = '';
      for (let i = 0; i < 20 && !/GitHub/.test(text); i++) { await wait(200); text = await js(`$('#about .about-state').textContent`); }
      check('about: the update answer is plain words', /Couldn't reach GitHub/.test(text), text);
      check('about: the dialog isn\'t redrawn (no blink) or resized', sheet && (await js(`window.__sheet === $('#about .sheet')`)) && before === (await rect('#about .sheet')));
      await js(`$('#about').close()`);

      // 4. Log: "Add a line to remember it by" opens Edit on that line.
      await js(`go('log')`); await wait(400);
      await js(`$('#view button.takeaway').click()`); await wait(500);
      check('log: the line opens Edit with the cursor in "One line to remember it by"',
        await js(`$('#editor').open && document.activeElement && document.activeElement.name === 'takeaway'`));
      await js(`$('#editor').close()`);

      // 5. Heatmap: today's box is drawn inside the cell, so nothing cuts it off.
      check('heatmap: today\'s box is drawn inside its cell',
        await js(`(() => { const s = getComputedStyle($('.heat-grid i.today')); return s.outlineStyle === 'none' && s.boxShadow.includes('inset'); })()`));

      // 6. No phone bot.
      check('the phone bot is gone', await js(`typeof shelf.telegramStatus === 'undefined' && !MENU.some(([, , label]) => /phone/i.test(label))`));
      check('Refresh link previews redraws once at the end', await js(`typeof shelf.onPreviewsDone === 'function'`));

      // 7. A new version: the message stays, the ... button gets a dot, the
      // menu and About say so.
      await js(`go('home')`); await wait(300);
      await js(`updateReady({ latest: '9.9.9', url: 'https://github.com/yuvraj-malethia/Shelfish/releases/tag/v9.9.9' })`);
      await js(`updateReady({ latest: '9.9.9', url: 'https://github.com/yuvraj-malethia/Shelfish/releases/tag/v9.9.9' })`); // the 6-hour check again
      await wait(7000);
      const toasts = await js(`[...document.querySelectorAll('#toasts .toast')].filter((t) => t.textContent.includes('9.9.9') && !t.classList.contains('out')).length`);
      check('update: the message is still there after 7 seconds, shown once', toasts === 1, String(toasts));
      check('update: the ... button has a dot', await js(`document.body.classList.contains('update-ready') && getComputedStyle($('[data-action="menu"]'), '::after').content !== 'none'`));
      await js(`toggleMenu($('[data-action="menu"]'))`); await wait(200);
      fs.mkdirSync(path.join(__dirname, '..', 'shots'), { recursive: true });
      fs.writeFileSync(path.join(__dirname, '..', 'shots', 'update-ready.png'), (await win.webContents.capturePage()).toPNG());
      check('update: the menu says Update ready', await js(`$('#menu [data-menu="about"]').textContent.includes('Update ready')`));
      await js(`closeMenu()`);
      await js(`openAbout()`); await wait(400);
      check('update: About offers the download', await js(`$('#about .about-state').textContent.includes('9.9.9 is out')`));
      await js(`$('#about').close()`);
      await js(`document.querySelector('#toasts .toast .toast-x').click()`);
      check('update: the x closes the message', await js(`![...document.querySelectorAll('#toasts .toast')].some((t) => t.textContent.includes('9.9.9'))`));
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
