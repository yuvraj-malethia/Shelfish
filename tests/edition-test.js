// Shelfish Test (src/edition.js, SHELF_EDITION=test): a second copy for
// trying a version as a brand-new user. With a Shelf Bookmark shelf and a
// real-looking Shelfish backup in OneDrive right there, it must start empty
// with the welcome, never copy or offer either of them, back up into its own
// folder, have no Google sign-in and never offer updates.
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SHELF_EDITION = 'test';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-edition-'));
const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-appdata-'));
const oneDrive = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-onedrive-'));
app.setPath('appData', appData);
app.setPath('userData', dir);
process.env.SHELF_BACKUP_DIR = path.join(dir, 'backups');
for (const key of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) delete process.env[key];
process.env.OneDrive = oneDrive;
process.env.SHELF_GDRIVE_DIR = path.join(dir, 'no-drive');
delete process.env.SHELF_GOOGLE_FAKE;
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// Someone's real-looking shelf in "Shelf Bookmark", and a real backup in OneDrive.
const { makeItem, makeSeed } = require('../src/seed');
const used = () => { const d = makeSeed(); d.items = [makeItem({ title: 'Somebody\'s own thing', url: 'https://example.com/own' })]; d.log = [{ id: 'x', at: new Date().toISOString(), type: 'done', itemId: d.items[0].id }]; d.settings.welcome = false; return d; };
fs.mkdirSync(path.join(appData, 'Shelf Bookmark'), { recursive: true });
fs.writeFileSync(path.join(appData, 'Shelf Bookmark', 'shelf.json'), JSON.stringify(used()));
const day = new Date().toISOString().slice(0, 10);
for (const folder of ['Shelfish backups', 'Shelf Bookmark backups']) {
  fs.mkdirSync(path.join(oneDrive, folder, day), { recursive: true });
  fs.writeFileSync(path.join(oneDrive, folder, day, 'shelf.json'), JSON.stringify(used()));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8'));

const edition = require('../src/edition');
check('SHELF_EDITION=test makes this Shelfish Test', edition.TEST === true && edition.BACKUP_FOLDER === 'Shelfish Test backups');

require(path.join(__dirname, '..', 'src', 'main.js'));

let first = true;
app.on('browser-window-created', (_e, win) => {
  if (!first) return;
  first = false;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2500);
      const data = saved();
      check('nothing was copied in from Shelf Bookmark', !data.settings.movedFrom && !data.items.some((i) => i.title === 'Somebody\'s own thing'));
      check('it starts as a brand-new shelf: examples and the welcome', data.items.length > 0 && data.items.every((i) => i.example) && await js(`$('#welcome').open`));
      check('the real backups in OneDrive are not offered (no Welcome back)', await js(`!document.querySelector('[data-wel="restore"]') && welcome.found === null`));
      check('no Google sign-in', (await js(`shelf.googleStatus()`)).available === false);
      const update = await js(`shelf.checkUpdate()`);
      check('it never offers updates', !update.newer && /Shelfish Test/.test(update.error || ''), JSON.stringify(update));
      // A backup after you've used it goes into its own folder in OneDrive, not the real one.
      await js(`for (let n = 0; n < 20 && document.querySelector('[data-wel="next"]'); n++) document.querySelector('[data-wel="next"]').click(); document.querySelector('[data-wel="empty"]').click(); 1`);
      await wait(600);
      await js(`shelf.saveItem({ title: 'Tried in the test copy', url: 'https://example.com/tried' }).then(() => shelf.backupCloud('onedrive')).then(() => 1)`);
      await wait(800);
      const status = await js(`shelf.backupStatus()`);
      check('backups go into "Shelfish Test backups"', /Shelfish Test backups$/.test(status.root || ''), status.root);
      check('the real "Shelfish backups" in OneDrive is untouched', fs.readdirSync(path.join(oneDrive, 'Shelfish backups')).join() === day
        && JSON.parse(fs.readFileSync(path.join(oneDrive, 'Shelfish backups', day, 'shelf.json'), 'utf8')).items[0].title === 'Somebody\'s own thing');
      check('the Shelf Bookmark shelf is untouched', JSON.parse(fs.readFileSync(path.join(appData, 'Shelf Bookmark', 'shelf.json'), 'utf8')).items[0].title === 'Somebody\'s own thing');
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
    app.quit();
  });
});
