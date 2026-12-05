// Backups with no Google key: Shelf finds OneDrive and Google Drive for Desktop
// folders and backs up into them with one click; a new shelf starts in
// OneDrive. Fake cloud folders stand in for the real ones (the OneDrive
// variable and SHELF_GDRIVE_DIR), so your real OneDrive and Drive are never
// touched. Runs on a copy of the shelf (tests/run.js).
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
const oneDrive = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-onedrive-'));
const gDrive = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-mydrive-'));
process.env.OneDrive = oneDrive;
delete process.env.OneDriveConsumer;
delete process.env.OneDriveCommercial;
process.env.SHELF_GDRIVE_DIR = gDrive;
delete process.env.SHELF_BACKUP_DIR; // so the default folder is chosen as on a real PC
{
  // A shelf that never chose a backup folder, with no phone bot or Google sign-in.
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  d.settings.backup = { folder: '', keep: 30, last: '', lastAt: '', error: '' };
  d.settings.telegram = { token: '', bot: '', chatId: 0, offset: 0, paused: false };
  d.settings.gdrive = { clientId: '', clientSecret: '', refresh: '', email: '', uploaded: [], last: '', lastAt: '', error: '' };
  d.settings.window = null;
  fs.writeFileSync(file, JSON.stringify(d));
}
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));

require(path.join(__dirname, '..', 'src', 'main.js'));
const { cloudOf } = require(path.join(__dirname, '..', 'src', 'backup.js'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2500);
      const bk = saved().settings.backup;
      check('a shelf with no backup folder starts in OneDrive', bk.folder === oneDrive, bk.folder);
      check('the first copy is there', fs.existsSync(path.join(oneDrive, 'Shelfish backups')));
      check('a folder inside OneDrive counts as OneDrive', cloudOf(path.join(oneDrive, 'x')) && cloudOf(path.join(oneDrive, 'x')).id === 'onedrive' && !cloudOf('Z:\\elsewhere'));

      await js(`openSettings()`);
      await wait(800);
      check('Settings opens on Backups, saying it reaches the cloud', await js(`document.querySelector('.settings-body > section').id === 'set-backup' && $('#set-backup').textContent.includes('In your OneDrive')`));
      check('it offers Google Drive with one click', await js(`!!document.querySelector('[data-set="bk-cloud"][data-cloud="gdrive"]') && !document.querySelector('[data-set="bk-cloud"][data-cloud="onedrive"]')`));
      check('no Google key setup for a shelf that isn\'t signed in', await js(`$('#set-drive').hidden && !document.querySelector('#gd-id')`));
      await js(`document.querySelector('[data-set="bk-cloud"][data-cloud="gdrive"]').click()`);
      await wait(1000);
      check('Back up to Google Drive moves the backups there', saved().settings.backup.folder === gDrive && fs.existsSync(path.join(gDrive, 'Shelfish backups')));
      check('and Settings says so', await js(`$('#set-backup').textContent.includes('In your Google Drive') && !!document.querySelector('[data-cloud="onedrive"]')`));
      check('the page can only pick a known cloud (an unknown id changes nothing)', (await js(`shelf.backupCloud('C:\\\\Windows')`)).folder === gDrive);
      await js(`drawDrive({ connected: true, email: 'someone@example.com' })`);
      check('a shelf already signed in to Google still sees it', await js(`!$('#set-drive').hidden && $('#set-drive').textContent.includes('someone@example.com')`));
      await js(`$('#settings').close()`);
      check('the menu says Backups and phone inbox', await js(`MENU.some(([key, , label]) => key === 'settings' && label === 'Backups and phone inbox')`));
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
