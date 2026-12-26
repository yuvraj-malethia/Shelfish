// "Keep my place" (book or manga) shows in every category in Edit, like the
// phone. Before, it showed only in the built-in Read category, so after Read was
// deleted no new link could ever keep a place.
// Runs on a copy of the shelf (tests/run.js); nothing reaches the web.
const { app } = require('electron');
const path = require('path');

app.setPath('userData', process.env.SHELF_TEST_DIR);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const shown = () => js(`!$('#ed-reading').hidden && !!$('#ed-reading [data-field="kind"]')`);
    try {
      await wait(3000);
      // 1. A new link in Watch (not Read): the choice is there.
      await js(`openEditor(null, { category: 'watch' })`);
      await wait(300);
      check('1. Keep my place shows for a new item in Watch', await shown());
      await js(`$('#editor').close()`);

      // 2. Read deleted (only in this page's memory): a new item still offers it.
      await js(`state.data.categories = state.data.categories.filter((c) => c.id !== 'read'); openEditor(null, {})`);
      await wait(300);
      check('2. with no Read category, a new item still shows Keep my place', await shown());

      // 3. Picking Book there makes it a book that counts pages.
      await js(`$('#ed-reading [data-field="kind"] [data-value="book"]').click()`);
      await wait(200);
      check('3. Book is chosen', await js(`editor.item.kind === 'book'`));
      check('3. and the counting row appears', await js(`!!$('#ed-reading [data-field="unit"]')`));
      await js(`$('#editor').close()`);

      // 4. An existing link that isn't a book: the choice is there too (it says No).
      const id = await js(`(state.data.items.find((i) => !i.kind && i.category !== 'read') || {}).id`);
      await js(`openEditor(state.data.items.find((i) => i.id === ${JSON.stringify(id)}))`);
      await wait(300);
      check('4. an existing link shows Keep my place', await shown());
      check('4. with No chosen', await js(`!!$('#ed-reading [data-field="kind"] [data-value=""].on')`));
      await js(`$('#editor').close()`);
    } catch (err) { fail++; console.log('FAIL crashed', err.stack); }
    console.log(`\n${pass} passed, ${fail} failed`);
    app.exit(fail ? 1 : 0);
  });
});
