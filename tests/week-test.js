// 2.2.0: the fixes from the first week of use. Runs on a copy of the shelf (tests/run.js).
const { app, nativeImage, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
const out = path.join(dir, 'shots'); // screenshots, inside the throwaway folder
fs.mkdirSync(out, { recursive: true });
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(d.settings, { libraryLook: 'spines', librarySort: 'mine', libraryShow: 'all', libraryPiles: true, window: null });
  d.settings.telegram = { token: '', bot: '', chatId: 0, offset: 0, paused: false };
  fs.writeFileSync(file, JSON.stringify(d));
}
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const savedItem = (id) => saved().items.find((i) => i.id === id);

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code).catch((e) => { console.log('JS FAILED:', code.slice(0, 120)); throw e; });
    const shot = async (name) => { await wait(600); fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
    win.unmaximize(); win.setSize(1440, 900);
    nativeTheme.themeSource = 'dark';
    try {
      await wait(3000);

      // 1. Done fills the pages
      const edu = await js(`state.data.items.find((i) => i.kind && i.status === 'doing' && i.total && i.at < i.total).id`);
      const eduBefore = savedItem(edu);
      await js(`markDone('${edu}')`);
      await wait(500);
      check('1. Done moves the place to the last page', savedItem(edu).at === eduBefore.total && savedItem(edu).status === 'done', `${eduBefore.at}/${eduBefore.total} -> ${savedItem(edu).at}`);

      // 2. A status you choose sticks (a book read partway, not the one above)
      const sap = await js(`state.data.items.find((i) => i.kind === 'book' && i.id !== '${edu}' && i.at > 0 && i.total > i.at && i.status !== 'done').id`);
      const sapAt = savedItem(sap).at;
      await js(`updateItem('${sap}', { status: 'want' })`);
      await wait(300);
      check('2. Want to sticks on a half-read book', savedItem(sap).status === 'want' && savedItem(sap).at === sapAt, `${savedItem(sap).status} at ${savedItem(sap).at}`);
      await js(`updateItem('${sap}', { status: 'owned' })`);
      await wait(300);
      check('2. Not now sticks and keeps the page', savedItem(sap).status === 'owned' && savedItem(sap).at === sapAt);
      check('3. its status is called "Not now"', (await js(`STATUS_LABELS.owned`)) === 'Not now');
      check('2. not on Home, not in Reading', await js(`!homeItems().some((i) => i.id === '${sap}') && (go('reading'), state.readingTab = 'reading', render(), !document.querySelector('.book[data-id="${sap}"]'))`));
      await js(`state.readingTab = 'library'; setLibrary('libraryLook', 'years')`);
      await wait(300);
      check('2. Library: a "Not now" shelf, label keeps the page', new RegExp(`Not now, p\. ?${sapAt}`).test(await js(`document.querySelector('.faceout[data-id="${sap}"] .label').textContent`)) && (await js(`[...document.querySelectorAll('.lib-year .section-title')].some((h) => h.textContent.startsWith('Not now'))`)));
      await shot('01-library-not-now');
      await js(`openBook('${sap}')`);
      await wait(300);
      check('2. its page offers Continue reading', /Continue reading/.test(await js(`$('.bp-side [data-action="start"]').textContent`)));
      await js(`$('.bp-side [data-action="start"]').click()`);
      await wait(400);
      check('2. Continue puts it back In progress, same page', savedItem(sap).status === 'doing' && savedItem(sap).at === sapAt);
      // moving forward still starts an Up next book
      await js(`updateItem('${sap}', { status: 'want' })`);
      await wait(200);
      await js(`updateItem('${sap}', { at: ${sapAt + 1} })`);
      await wait(300);
      check('2. moving your place forward still starts it', savedItem(sap).status === 'doing');
      await js(`updateItem('${sap}', { at: ${sapAt} })`);

      // 5, 8, 9. Edit: units, live pages, the limit
      const hp = await js(`state.data.items.find((i) => i.kind === 'book' && i.status === 'done' && i.image).id`);
      await js(`openEditor(findItem('${hp}'))`);
      await wait(300);
      await js(`{ const t = $('#editor [name=total]'); t.value = '360'; t.dispatchEvent(new Event('input', { bubbles: true })); }`);
      check('9. the I am at limit follows Out of as you type', (await js(`$('#editor [name=at]').max`)) === '360');
      check('8. a finished book: I am at follows Out of live', (await js(`$('#editor [name=at]').value`)) === '360');
      await js(`$('#editor').close(); openEditor(null, { kind: 'book' })`);
      await wait(200);
      check('5. a new Book counts pages', (await js(`editor.item.unit`)) === 'page');
      await js(`[...document.querySelectorAll('#editor .seg[data-field="kind"] button')].find((b) => b.dataset.value === 'manga').click()`);
      check('5. switching to Manga counts chapters', (await js(`editor.item.unit`)) === 'chapter');
      await js(`[...document.querySelectorAll('#editor .seg[data-field="kind"] button')].find((b) => b.dataset.value === 'book').click()`);
      check('5. and back to Book counts pages', (await js(`editor.item.unit`)) === 'page');

      // 20. Reference: no How long
      await js(`$('#editor').close(); openEditor(null, { url: '' }); setDraftField('status', 'ref')`);
      await wait(200);
      check('20. Reference hides How long', await js(`getComputedStyle([...document.querySelectorAll('#editor .field.prop > span')].find((s) => s.textContent === 'How long').parentElement).display === 'none'`));
      await js(`setDraftField('status', 'want')`);
      check('20. Want to shows How long', await js(`getComputedStyle([...document.querySelectorAll('#editor .field.prop > span')].find((s) => s.textContent === 'How long').parentElement).display !== 'none'`));

      // 21. + New category in Add
      await js(`$('#editor [data-ed="new-cat"]').click()`);
      await wait(100);
      await js(`{ const b = $('.new-cat-name'); b.value = 'Bansuri'; b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }`);
      await wait(600);
      const cats = saved().categories;
      const ban = cats.find((c) => c.name === 'Bansuri');
      check('21. + New makes the category', Boolean(ban));
      check('21. and picks it, dialog still open', ban && (await js(`editor.item.category`)) === ban.id && (await js(`$('#editor').open`)));
      await shot('02-edit-new-category');
      await js(`$('#editor').close()`);

      // 22. Drag a category tab
      await js(`go('shelf').then(() => { showCategory('all'); render(); })`);
      await wait(300);
      const before = await js(`[...document.querySelectorAll('#shelf-tabs .flag[draggable="true"]')].map((f) => f.dataset.tab)`);
      await js(`(() => {
        const tabs = document.querySelectorAll('#shelf-tabs .flag[draggable="true"]');
        const from = tabs[2]; const to = tabs[0];
        const dt = new DataTransfer();
        from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        const b = to.getBoundingClientRect();
        to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: b.left + 2, clientY: b.top + 5 }));
        from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      })()`);
      await wait(600);
      const savedOrder = saved().categories.map((c) => c.id).filter((c) => before.includes(c));
      check('22. dragging a tab moves the category (saved)', savedOrder[0] === before[2], `${before.slice(0, 3).join(',')} -> ${savedOrder.slice(0, 3).join(',')}`);
      check('22. All stays first, not draggable', await js(`document.querySelector('#shelf-tabs .flag[data-tab="all"]').draggable === false`));

      // 6. Trim: never automatic, Undo works
      {
        const W = 300; const H = 400; const buf = Buffer.alloc(W * H * 4);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const inside = x >= 40 && x < W - 40 && y >= 30 && y < H - 30;
          buf.set(inside ? [180, 60, 30, 255] : [255, 255, 255, 255], (y * W + x) * 4);
        }
        fs.writeFileSync(path.join(dir, 'files', 'week-margin.png'), nativeImage.createFromBitmap(buf, { width: W, height: H }).toPNG());
      }
      check('6. no automatic trim after a picture', !(await js(`String(bindEditor).includes('trimPicture(true)')`)));
      await js(`openEditor(findItem('${hp}')); setPicture('shelf-file://files/week-margin.png')`);
      await wait(300);
      check('6. a pasted/changed picture stays as it is', (await js(`editor.item.image`)) === 'shelf-file://files/week-margin.png');
      await js(`$('#editor [data-ed="trim-image"]').click()`);
      await wait(1200);
      check('6. Trim edges still trims', (await js(`editor.item.image`)) !== 'shelf-file://files/week-margin.png');
      await js(`[...document.querySelectorAll('#editor .toast button')].find((b) => b.textContent === 'Undo').click()`);
      check('6. Undo puts the picture back', (await js(`editor.item.image`)) === 'shelf-file://files/week-margin.png');

      // 10. Colour as soon as a cover changes
      await wait(1200);
      check('10. Edit shows the new cover colour', /^#[0-9a-f]{6}$/.test(await js(`$('#ed-color').value`)) && (await js(`editor.item.spineColor`)) === (await js(`$('#ed-color').value`)));
      await js(`saveEditor()`);
      await wait(1500);
      const hpSaved = savedItem(hp);
      check('10. saved book gets its spine colour right away', hpSaved.spineFor === `${hpSaved.image}|2` && /^#/.test(hpSaved.spineColor), hpSaved.spineColor);

      // 12. Remove the day
      await js(`go('home')`);
      await wait(300);
      // The pick, set for later (which takes it off Home): its Later menu offers to remove the day.
      const cur = await js(`state.current`);
      await js(`updateItem('${cur}', { later: dayKey(Date.now() + 2 * DAY) }).then(() => 1)`); // waits for the save
      await js(`openLaterMenu(document.body, '${cur}')`);
      check('12. "Remove the day"', await js(`[...document.querySelectorAll('.popover button')].some((b) => b.textContent.includes('Remove the day'))`));
      await js(`closePopover(); updateItem('${cur}', { later: '' })`);

      // Library scrollbar, dark frame
      await js(`go('reading').then(() => { state.readingTab = 'library'; setLibrary('libraryLook', 'spines'); })`);
      await wait(2000);
      check('Library Spines: no sideways scrollbar', await js(`document.documentElement.scrollWidth === document.documentElement.clientWidth`), await js(`document.documentElement.scrollWidth + ' vs ' + document.documentElement.clientWidth`));
      await shot('03-spines-no-scrollbar');
      check('17. dark mode: the dock frame is a quiet grey', (await js(`getComputedStyle($('#dock')).borderTopColor`)) === 'rgb(85, 85, 79)');
      await js(`openEditor(findItem('${hp}'))`);
      check('17. dark mode: dialogs too', (await js(`getComputedStyle($('#editor .sheet')).borderTopColor`)) === 'rgb(85, 85, 79)');
      await shot('04-edit-dark-frame');
      await js(`$('#editor').close()`);
      nativeTheme.themeSource = 'light';
      await wait(500);
      check('17. light mode keeps the crisp frame', (await js(`getComputedStyle($('#dock')).borderTopColor`)) === 'rgb(14, 14, 14)');

      // Paste your list wording
      await js(`openBulk()`);
      check('Paste your list says "Not now"', await js(`[...document.querySelectorAll('#bulk-status button')].some((b) => b.textContent === 'Not now')`));
      await js(`$('#bulk').close()`);
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.error('FAIL crashed', err.message, errors.join(' | '));
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
