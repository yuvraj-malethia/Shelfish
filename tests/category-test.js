// Making a new category, every way the app offers, with real clicks and typing
// (not code calls), the way a person does it. A friend's laptop once showed a
// Save that did nothing; this checks each path saves the category for real.
// Runs on a copy of the shelf (tests/run.js).
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

app.setPath('userData', process.env.SHELF_TEST_DIR);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

require(path.join(__dirname, '..', 'src', 'main.js'));

const onDisk = () => JSON.parse(fs.readFileSync(path.join(process.env.SHELF_TEST_DIR, 'shelf.json'), 'utf8')).categories.map((c) => c.name);

app.on('browser-window-created', (_e, win) => {
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const wc = win.webContents;
    const js = (code) => wc.executeJavaScript(code);
    // A real click in the middle of the first element matching the selector.
    const click = async (selector) => {
      const box = await js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
      if (!box) throw new Error(`nothing to click: ${selector}`);
      await wait(60);
      wc.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y });
      wc.sendInputEvent({ type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await wait(40);
      wc.sendInputEvent({ type: 'mouseUp', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await wait(250);
    };
    const type = async (text) => {
      for (const ch of text) { wc.sendInputEvent({ type: 'char', keyCode: ch }); await wait(15); }
      await wait(100);
    };
    const key = async (keyCode) => {
      wc.sendInputEvent({ type: 'keyDown', keyCode });
      if (keyCode === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: String.fromCharCode(13) }); // a real key press sends this too
      wc.sendInputEvent({ type: 'keyUp', keyCode });
      await wait(300);
    };
    const inApp = (name) => js(`state.data.categories.some((c) => c.name === ${JSON.stringify(name)})`);
    const saved = async (label, name) => {
      await wait(400);
      const ok = await inApp(name);
      const dbg = ok ? '' : (JSON.stringify(await js(`({ cats: $('#categories').open, editor: $('#editor').open, menu: !$('#menu').hidden, inputs: [...document.querySelectorAll('#cat-rows input:not([type=color]), .new-cat-name')].map((i) => i.value), active: document.activeElement && (document.activeElement.outerHTML || '').slice(0, 80) })`)));
      check(`${label}: on screen`, ok, dbg);
      check(`${label}: saved in shelf.json`, onDisk().includes(name), onDisk().join(', '));
    };

    try {
      await wait(3000);
      await js(`go('shelf')`);
      await wait(500);

      // 1. Menu, Edit categories, New category, type, click Save.
      await click('[data-action="menu"]');
      await click('#menu [data-menu="categories"]');
      await click('#categories [data-cat-ed="add"]');
      await type('Guitar');
      await click('#categories button[type="submit"]');
      check('1. the Categories window closed', !(await js(`$('#categories').open`)));
      await saved('1. Edit categories + Save', 'Guitar');

      // 2. The same, saved with Enter.
      await click('[data-action="menu"]');
      await click('#menu [data-menu="categories"]');
      await click('#categories [data-cat-ed="add"]');
      await type('Chess');
      await key('Enter');
      await saved('2. Edit categories + Enter', 'Chess');

      // 3. "+ New" after the Shelf's tabs (the name box is ready), click Save.
      await js(`go('shelf')`);
      await wait(400);
      await click('[data-action="new-category"]');
      await type('Bansuri');
      await click('#categories button[type="submit"]');
      await saved('3. Shelf + New + Save', 'Bansuri');

      // 4. "+ New" with a colour and icon picked after typing the name.
      await click('[data-action="new-category"]');
      await type('Cooking');
      await click('#cat-rows li:last-child .swatch:nth-child(3)');
      await click('#cat-rows li:last-child .icon-pick');
      await click('#categories button[type="submit"]');
      await saved('4. name, then colour and icon, then Save', 'Cooking');

      // 5. In Add: the "+ New" chip, type, Enter, then save the item.
      await js(`openEditor(null, {})`);
      await wait(500);
      await click('#editor [name=title]');
      await type('Learn three chords');
      await click('#editor [data-ed="new-cat"]');
      await type('Ukulele');
      await key('Enter');
      await saved('5. Add window chip + Enter', 'Ukulele');
      const chosen = await js(`editor.item.category === state.data.categories.find((c) => c.name === 'Ukulele').id`);
      check('5. the item is put in the new category', chosen);
      await js(`$('#editor').close()`);

      // 6. In Add: the chip, type, then straight to the window's Save (no Enter).
      await js(`openEditor(null, {})`);
      await wait(500);
      await click('#editor [name=title]');
      await type('Knife skills video');
      await click('#editor [data-ed="new-cat"]');
      await type('Kitchen');
      await click('#editor button[type="submit"]');
      await saved('6. Add window chip + Save', 'Kitchen');
      const item = await js(`state.data.items.find((i) => i.title === 'Knife skills video')`);
      const kitchen = await js(`(state.data.categories.find((c) => c.name === 'Kitchen') || {}).id`);
      check('6. the item was saved', Boolean(item));
      check('6. and it went into the new category', item && item.category === kitchen, item && item.category);

      // 7. A category whose name is cleared is never dropped (its items would lose it).
      const before = onDisk().length;
      await click('[data-action="menu"]');
      await click('#menu [data-menu="categories"]');
      await js(`(() => { const i = $('#cat-rows li[data-i="0"] input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await click('#categories button[type="submit"]');
      check('7. a blank name keeps the window open', await js(`$('#categories').open`));
      check('7. and marks the empty box', await js(`$('#cat-rows li[data-i="0"] input').classList.contains('invalid')`));
      check('7. nothing was removed', onDisk().length === before && onDisk()[0] === 'Explore', onDisk().join(', '));
      await type('Explore');
      await click('#categories button[type="submit"]');
      check('7. with the name back, Save works', !(await js(`$('#categories').open`)) && onDisk()[0] === 'Explore');

      // 8. If making the category fails, the item is still saved, as before.
      require('electron').ipcMain.removeHandler('categories:save');
      require('electron').ipcMain.handle('categories:save', () => { throw new Error('disk full (test)'); });
      await js(`openEditor(null, {})`);
      await wait(500);
      await click('#editor [name=title]');
      await type('Saved even so');
      await click('#editor [data-ed="new-cat"]');
      await type('Broken');
      await click('#editor button[type="submit"]');
      await wait(600);
      const kept = await js(`state.data.items.find((i) => i.title === 'Saved even so')`);
      check('8. a failed category never stops the item being saved', Boolean(kept) && !(await js(`$('#editor').open`)));

      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message, errors.join(' | '));
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
