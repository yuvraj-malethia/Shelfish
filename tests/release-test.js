// 2.3.0: menus that close on a second click, backups with no setup, Restore,
// "Make this my order". Runs on a copy of the shelf (tests/run.js).
const { app, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
{
  // Start as a shelf that never chose a backup folder.
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.backup = { folder: '', keep: 30, last: '', lastAt: '', error: '' };
  d.settings.telegram = { token: '', bot: '', chatId: 0, offset: 0, paused: false };
  Object.assign(d.settings, { libraryLook: 'shelf', librarySort: 'size', libraryShow: 'all', window: null });
  fs.writeFileSync(file, JSON.stringify(d));
}
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));

require(path.join(__dirname, '..', 'src', 'main.js'));

app.on('browser-window-created', (_e, win) => {
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const click = async (selector) => {
      const r = await js(`(() => { const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
      win.webContents.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await wait(250);
    };
    // Waits until something is true in the page (up to 3 s), for slow machines.
    const until = (code) => js(`new Promise((r) => { const end = Date.now() + 3000; const t = () => ((${code}) || Date.now() > end ? r(!!(${code})) : setTimeout(t, 50)); t(); })`);
    win.unmaximize(); win.setSize(1440, 900);
    try {
      await wait(3000);
      // Backups with no setup
      const bk = saved().settings.backup;
      check('a shelf with no backup folder gets one by itself', bk.folder === dir, bk.folder);
      check('and the first copy is made right away', fs.existsSync(path.join(dir, 'Shelfish backups')) && Boolean(bk.lastAt));

      // A menu button closes its own menu on a second (real) click
      await js(`go('shelf').then(() => { showCategory('all'); render(); })`);
      await wait(300);
      await click('#shelf-body [data-action="status-menu"]');
      check('first click opens the status menu', await until(`document.querySelector('.popover')`));
      await click('#shelf-body [data-action="status-menu"]');
      check('second click on the same button closes it', await js(`!document.querySelector('.popover')`));
      await click('#shelf-body [data-action="status-menu"]');
      check('a third click opens it again', await js(`!!document.querySelector('.popover')`));
      await click('#shelf-tabs .flag[data-tab="all"]');
      check('clicking elsewhere closes it', await js(`!document.querySelector('.popover')`));

      // Make this my order (Library sorted by size)
      await js(`go('reading').then(() => { state.readingTab = 'library'; render(); })`);
      await wait(400);
      await click('[data-action="library-view"]');
      check('View menu offers "Make this my order" when sorted', await js(`[...document.querySelectorAll('.popover button')].some((b) => b.textContent.includes('Make this my order'))`));
      const sizeOrder = await js(`[...document.querySelectorAll('.ledge.one .faceout')].map((b) => b.dataset.id)`);
      await js(`[...document.querySelectorAll('.popover button')].find((b) => b.textContent.includes('Make this my order')).click()`);
      await wait(600);
      check('the order becomes yours (Your order, same books, same order)', saved().settings.librarySort === 'mine'
        && JSON.stringify(await js(`[...document.querySelectorAll('.ledge.one .faceout')].map((b) => b.dataset.id)`)) === JSON.stringify(sizeOrder));
      check('and the books can be dragged now', await js(`!!document.querySelector('.ledge.one[data-reorder] .faceout[draggable="true"]')`));

      // Restore from a backup (the file dialog and the question are answered here)
      const backupFile = fs.readdirSync(path.join(dir, 'Shelfish backups')).filter((d) => /^\d{4}-/.test(d)).map((d) => path.join(dir, 'Shelfish backups', d, 'shelf.json'))[0];
      const count = JSON.parse(fs.readFileSync(backupFile, 'utf8')).items.length;
      await js(`shelf.saveItem({ title: 'Added after the backup', url: 'https://example.com/after', category: 'explore' })`);
      await wait(400);
      check('(an item added after the backup)', saved().items.length === count + 1);
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [backupFile] });
      dialog.showMessageBox = async () => ({ response: 0 });
      await js(`openSettings()`);
      await wait(600);
      await js(`document.querySelector('[data-set="bk-restore"]').click()`);
      await wait(1500);
      check('Restore puts the backup back', saved().items.length === count && !saved().items.some((i) => i.title === 'Added after the backup'));
      check('the shelf as it was is kept aside first', fs.readdirSync(dir).some((f) => f.startsWith('shelf.json.before-restore-')));
      check('the window shows the restored shelf', (await js(`state.data.items.length`)) === count);
      await js(`$('#settings').close()`);

      // The welcome can be opened from the menu, without the first-run question
      await js(`openWelcome()`);
      // Through every card to the last one.
      await js(`for (let n = 0; n < 20 && document.querySelector('[data-wel="next"]'); n++) document.querySelector('[data-wel="next"]').click(); 1`);
      check('"How Shelf works" ends with Done, no question', await js(`!!document.querySelector('[data-wel="close"]') && !document.querySelector('[data-wel="empty"]')`));
      await js(`document.querySelector('[data-wel="close"]').click()`);
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message, errors.join(' | '));
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
