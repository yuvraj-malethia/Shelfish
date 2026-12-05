// A new PC with your shelf already backed up in OneDrive (from your old PC):
// the welcome finds it and restores it with one click, like WhatsApp does on a
// new phone. A fake OneDrive folder stands in for the real one, and the app
// starts on empty folders. The "old PC" backup is the copy of your shelf from
// tests/run.js; your real shelf and real OneDrive are never touched.
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const yours = JSON.parse(fs.readFileSync(path.join(process.env.SHELF_TEST_DIR, 'shelf.json'), 'utf8'));
const oneDrive = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-onedrive-'));
const backups = path.join(oneDrive, 'Shelf Bookmark backups');
const yesterday = (() => { const d = new Date(Date.now() - 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

// The old PC's backup: your shelf with a phone bot, a Google sign-in and a
// window place, plus one picture in the backup's files folder.
const old = JSON.parse(JSON.stringify(yours));
old.settings.telegram = { token: '123:fake', bot: 'fakebot', chatId: 1, offset: 0, paused: false };
old.settings.gdrive = { ...(old.settings.gdrive || {}), clientId: 'x.apps.googleusercontent.com', clientSecret: 'sealed-on-the-old-pc', refresh: 'sealed-on-the-old-pc', email: 'old@example.com' };
old.settings.window = { x: 5000, y: 5000, width: 900, height: 700, maximized: false };
fs.mkdirSync(path.join(backups, yesterday), { recursive: true });
fs.mkdirSync(path.join(backups, 'files'), { recursive: true });
fs.writeFileSync(path.join(backups, yesterday, 'shelf.json'), JSON.stringify(old));
fs.writeFileSync(path.join(backups, 'files', 'restore-test-picture.png'), Buffer.from('not really a png'));
// A newer backup of a shelf nobody used (only examples): must be skipped.
const { makeSeed } = require(path.join(__dirname, '..', 'src', 'seed.js'));
fs.mkdirSync(path.join(backups, '2099-01-01'), { recursive: true });
fs.writeFileSync(path.join(backups, '2099-01-01', 'shelf.json'), JSON.stringify(makeSeed()));

process.env.OneDrive = oneDrive;
delete process.env.OneDriveConsumer;
delete process.env.OneDriveCommercial;
process.env.SHELF_GDRIVE_DIR = '';
delete process.env.SHELF_BACKUP_DIR;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-newpc-'));
const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-appdata-'));
app.setPath('appData', appData);
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8'));

require(path.join(__dirname, '..', 'src', 'main.js'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    // Waits until something is true in the page (up to 10 s), for slow machines.
    const until = (code) => js(`new Promise((r) => { const end = Date.now() + 10000; const t = () => ((${code}) || Date.now() > end ? r(!!(${code})) : setTimeout(t, 50)); t(); })`);
    try {
      await wait(3000);
      check('the new shelf backs up into OneDrive...', saved().settings.backup.folder === oneDrive);
      check('...but makes no copy of its unused examples (today\'s real backup is safe)', !fs.existsSync(path.join(backups, today)) && !fs.existsSync(path.join(oneDrive, 'Shelfish backups')));
      check('the welcome opens with "Welcome back"', await until(`$('#welcome').open && $('#welcome').textContent.includes('Welcome back')`));
      check('it names the cloud, the count and the real backup (not the unused newer one)',
        await js(`$('#welcome').textContent.includes('OneDrive') && $('#welcome').textContent.includes('${old.items.length} thing')`));
      const shots = path.join(__dirname, '..', 'shots');
      fs.mkdirSync(shots, { recursive: true });
      fs.writeFileSync(path.join(shots, 'welcome-back.png'), (await win.webContents.capturePage()).toPNG());
      await js(`document.querySelector('[data-wel="restore"]').click()`);
      await wait(1500);
      const s = saved();
      check('Restore my shelf brings every item back', s.items.length === old.items.length, `${s.items.length} of ${old.items.length}`);
      check('the welcome closes and won\'t come back', !(await js(`$('#welcome').open`)) && s.settings.welcome === false && s.settings.welcomeSeen === true);
      check('the page shows the restored shelf', (await js(`state.data.items.length`)) === old.items.length);
      check('pictures come back from the backup\'s files folder', fs.existsSync(path.join(dir, 'files', 'restore-test-picture.png')));
      check('the phone bot waits (Use it here), so two PCs don\'t fight over it', s.settings.telegram.paused === true);
      check('the old PC\'s Google sign-in (from before 2.5.0) is dropped', s.settings.gdrive === undefined);
      check('the old window place is dropped', s.settings.window === null);
      check('backups keep going to the same OneDrive folder', s.settings.backup.folder === oneDrive);
      check('the empty example shelf was kept aside, not lost', fs.readdirSync(dir).some((n) => n.startsWith('shelf.json.before-restore-')));
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
