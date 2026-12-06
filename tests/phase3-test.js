// Shelfish 2.5.0: the rename (Shelf Bookmark's shelf is copied over, the old
// folder only read), What's new once, the error log, Report a problem, the
// update check (a fake GitHub) and attachments that could run a program.
// Runs in a throwaway AppData holding a copy of your shelf as "Shelf Bookmark".
const { app, shell, clipboard } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-appdata-'));
const oldDir = path.join(appData, 'Shelf Bookmark');
const newDir = path.join(appData, 'Shelfish');
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-backups-'));
fs.mkdirSync(path.join(oldDir, 'files'), { recursive: true });
const old = JSON.parse(fs.readFileSync(path.join(process.env.SHELF_TEST_DIR, 'shelf.json'), 'utf8'));
delete old.settings.seenVersion; // this shelf hasn't seen 2.5.0 yet
// Nothing may reach his real phone bot or backup folder.
old.settings.telegram = { token: '', bot: '', chatId: 0, offset: 0, paused: false };
old.settings.backup = { ...old.settings.backup, folder: backupDir, last: '2099-01-01' };
fs.writeFileSync(path.join(oldDir, 'shelf.json'), JSON.stringify(old));
fs.writeFileSync(path.join(oldDir, 'shelf.json.bak'), JSON.stringify(old));
fs.writeFileSync(path.join(oldDir, 'Local State'), '{"os_crypt":{"encrypted_key":"test"}}');
fs.cpSync(path.join(process.env.SHELF_TEST_DIR, 'files'), path.join(oldDir, 'files'), { recursive: true });
fs.writeFileSync(path.join(oldDir, 'files', 'phase3-run-me.bat'), '@echo hi');
fs.writeFileSync(path.join(oldDir, 'files', 'phase3-notes.pdf'), '%PDF-1.4');
const hashOld = () => crypto.createHash('sha256').update(fs.readFileSync(path.join(oldDir, 'shelf.json'))).digest('hex');
const oldHash = hashOld();
const oldFiles = fs.readdirSync(path.join(oldDir, 'files')).length;

// A fake GitHub with a newer release.
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ tag_name: 'v9.0.0', html_url: 'https://github.com/yuvraj-malethia/Shelfish/releases/tag/v9.0.0' }));
}).listen(0, '127.0.0.1', () => {
  process.env.SHELF_UPDATE_API = `http://127.0.0.1:${server.address().port}`;
});
delete process.env.SHELF_BACKUP_DIR;

// Opening files is recorded instead of really opening them.
const shown = [];
const opened = [];
shell.showItemInFolder = (file) => shown.push(file);
const browsed = [];
shell.openExternal = async (url) => browsed.push(url);
const copied = []; // and copying doesn't touch your real clipboard
clipboard.writeText = async (text) => {
  copied.push(text);
};
shell.openPath = async (file) => {
  opened.push(file);
  return '';
};

app.setPath('appData', appData);
app.setPath('userData', newDir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(path.join(newDir, 'shelf.json'), 'utf8'));

require(path.join(__dirname, '..', 'src', 'main.js'));
const { newer } = require(path.join(__dirname, '..', 'src', 'updates.js'));
const { version } = require(path.join(__dirname, '..', 'package.json'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2500);
      const s = saved();
      check('the shelf is copied into Shelfish, every item', s.items.length === old.items.length && s.items.every((it, i) => it.id === old.items[i].id), `${s.items.length} of ${old.items.length}`);
      check('with its files, its .bak and the sign-in key (Local State)',
        fs.readdirSync(path.join(newDir, 'files')).length >= oldFiles && fs.existsSync(path.join(newDir, 'shelf.json.bak')) && fs.existsSync(path.join(newDir, 'Local State')));
      check('the Shelf Bookmark folder is left exactly as it was', hashOld() === oldHash && fs.readdirSync(path.join(oldDir, 'files')).length === oldFiles);
      check('it notes where it came from', s.settings.movedFrom === 'Shelf Bookmark');
      check('backups go to "Shelfish backups" from now on', (await js(`shelf.backupStatus()`)).root === path.join(backupDir, 'Shelfish backups') && s.settings.backup.last === '');
      check('the window is called Shelfish', win.getTitle() === 'Shelfish', win.getTitle());

      // 2.5.0 is the first version for everyone: nothing "new" pops up.
      check('the first version has no What\'s new popping up', !(await js(`$('#about').open`)) && !(await js(`/What's new/.test(document.body.innerHTML)`)));
      check('and it is marked as seen', saved().settings.seenVersion === version);
      await js(`openAbout()`); await wait(500);
      check('About shows its Done button whole', await js(`(() => { const r = document.querySelector('[data-about="close"]').getBoundingClientRect(); return r.height > 20 && r.bottom <= innerHeight; })()`));
      await js(`document.querySelector('[data-about="update"]').click()`);
      await wait(1500);
      fs.mkdirSync(path.join(__dirname, '..', 'shots'), { recursive: true });
      fs.writeFileSync(path.join(__dirname, '..', 'shots', 'about.png'), (await win.webContents.capturePage()).toPNG());
      check('Check for updates finds the newer release', await js(`$('#about').textContent.includes('Shelfish 9.0.0 is out') && !!document.querySelector('[data-about="download"]')`));
      check('versions compare as numbers', newer('2.10.0', '2.9.1') && !newer('2.5.0', '2.5.0') && newer('v3.0.0', '2.5.0') && !newer('2.4.9', '2.5.0'));

      const log = path.join(newDir, 'logs', 'shelfish.log');
      check('the error log has a start line', fs.existsSync(log) && fs.readFileSync(log, 'utf8').includes(`Shelfish ${version}`));
      await js(`setTimeout(() => { throw new Error('phase3 test error'); }); 1`);
      await wait(800);
      check('an error in the window is logged', fs.readFileSync(log, 'utf8').includes('phase3 test error'));
      const { report } = await js(`shelf.reportProblem()`);
      check('Report a problem copies version, the system and the recent errors', report.includes(`Shelfish ${version}`) && report.includes(process.platform === 'linux' ? 'Linux' : 'Windows') && report.includes('phase3 test error'));
      check('the report has no user name or data path', !report.toLowerCase().includes(os.userInfo().username.toLowerCase()) && !report.includes(appData));
      check('and it is put on the clipboard', copied[copied.length - 1] === report);
      await js(`document.querySelector('[data-about="report"]').click()`);
      await wait(800);
      check('Report a problem opens the GitHub problem form', browsed.some((u) => u === 'https://github.com/yuvraj-malethia/Shelfish/issues/new?template=problem.yml')
        && !browsed.some((u) => u.includes('phase3')) && await js(`$('#about').textContent.includes('GitHub opens a problem form')`));
      await js(`document.querySelector('[data-about="idea"]').click()`);
      await wait(800);
      check('Suggest an idea opens the GitHub idea form', browsed.some((u) => u === 'https://github.com/yuvraj-malethia/Shelfish/issues/new?template=idea.yml'));
      await js(`$('#about').close()`);

      check('an attachment that runs a program is only shown in its folder', (await js(`shelf.openFile('phase3-run-me.bat')`)) === 'shown' && shown.some((f) => f.endsWith('phase3-run-me.bat')) && !opened.some((f) => f.endsWith('.bat')));
      check('with a note saying why', await js(`[...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('run programs'))`));
      check('a PDF opens in its usual app', (await js(`shelf.openFile('phase3-notes.pdf')`)) === 'opened' && opened.some((f) => f.endsWith('phase3-notes.pdf')));
      const up = process.platform === 'win32' ? '\\\\' : '/'; // the system's own folder separator
      check('a path outside the files folder can\'t be opened', (await js(`shelf.openFile('..${up}..${up}Shelf Bookmark${up}files${up}phase3-notes.pdf')`)) === 'opened'
        && opened.every((f) => path.dirname(f) === path.join(newDir, 'files')));
      check('the menu has About Shelfish', await js(`MENU.some(([key, , label]) => key === 'about' && label === 'About Shelfish')`));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    server.close();
    win.close();
  });
});
