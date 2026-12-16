// Update now (3.2.0): Shelfish downloads the new installer from the release,
// checks it against the sha512 in the release's latest.yml, and only then runs
// it. A fake GitHub answers here; SHELF_UPDATE_RUN_LOG makes main.js write
// down what it would run instead of running it, so nothing is installed.
const { app } = require('electron');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = process.env.SHELF_TEST_DIR;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

// The fake release: an "installer" of random bytes and its latest.yml.
const exe = crypto.randomBytes(300 * 1024);
const goodSha = crypto.createHash('sha512').update(exe).digest('base64');
let ymlSha = goodSha; // what latest.yml claims
let assetHost = ''; // '' = the fake GitHub itself
let api = '';
const yml = () => `version: 99.0.0\nfiles:\n  - url: Shelfish-Setup.exe\n    sha512: ${ymlSha}\n    size: ${exe.length}\npath: Shelfish-Setup.exe\nsha512: ${ymlSha}\nreleaseDate: '2026-12-16T00:00:00.000Z'\n`;
const release = () => ({
  tag_name: 'v99.0.0', draft: false, prerelease: false,
  html_url: 'https://github.com/yuvraj-malethia/Shelfish/releases/tag/v99.0.0',
  assets: [
    { name: 'Shelfish-Setup.exe', browser_download_url: `${assetHost || api}/dl/Shelfish-Setup.exe` },
    { name: 'latest.yml', browser_download_url: `${assetHost || api}/dl/latest.yml` },
  ],
});
const server = http.createServer((req, res) => {
  if (req.url.endsWith('/releases/latest')) { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(release())); }
  if (req.url === '/dl/latest.yml') return res.end(yml());
  if (req.url === '/dl/Shelfish-Setup.exe') { res.setHeader('Content-Length', exe.length); return res.end(exe); }
  res.statusCode = 404; res.end('{}');
});

const runLog = path.join(dir, 'update-run.json');
process.env.SHELF_UPDATE_RUN_LOG = runLog;
app.setPath('userData', dir); // never %APPDATA%\Electron
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
require(path.join(root, 'src', 'main.js'));

app.once('browser-window-created', (_e, win) => win.webContents.once('did-finish-load', async () => {
  const js = (code) => win.webContents.executeJavaScript(code);
  const until = async (code, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await js(code)) return true; await wait(100); } return false; };
  try {
    server.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    api = `http://127.0.0.1:${server.address().port}`;
    process.env.SHELF_UPDATE_API = api;
    const { checkForUpdate, downloadUpdate, sha512Of } = require(path.join(root, 'src', 'updates.js'));
    const shelfBefore = fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8');
    const updateDir = path.join(os.tmpdir(), 'shelfish-update');

    // latest.yml: the top sha512 (the one for path:) is the installer's.
    check('reads the installer fingerprint from latest.yml', sha512Of(yml()) === goodSha);

    // A release with both files from its own downloads offers Update now.
    let info = await checkForUpdate();
    check('the release offers an installer', Boolean(info.newer && info.installer && info.installer.exe.endsWith('/dl/Shelfish-Setup.exe')), JSON.stringify(info.installer));

    // Good download: kept, and the same bytes.
    let got = await downloadUpdate(info);
    check('a download that matches its fingerprint is kept', Boolean(got.file && fs.existsSync(got.file)), got.error || '');
    check('...byte for byte', Boolean(got.file) && Buffer.compare(fs.readFileSync(got.file), exe) === 0);
    check('...in a folder of its own in the temp folder', Boolean(got.file) && path.dirname(got.file) === updateDir);

    // Tampered: latest.yml says something else, so the file is deleted.
    ymlSha = crypto.createHash('sha512').update('something else').digest('base64');
    got = await downloadUpdate(await checkForUpdate());
    check('a download that does not match is refused', Boolean(got.error) && !got.file, got.error || '');
    check('...and deleted, never kept', !fs.existsSync(updateDir) || !fs.readdirSync(updateDir).length);

    // No fingerprint at all: refused.
    ymlSha = '';
    got = await downloadUpdate(await checkForUpdate());
    check('a release without a fingerprint is refused', Boolean(got.error) && !got.file, got.error || '');
    ymlSha = goodSha;

    // Files from somewhere other than the project's own releases: not offered.
    assetHost = 'https://evil.example.com';
    info = await checkForUpdate();
    check('an installer from another address is never offered', info.newer && info.installer === null);
    got = await downloadUpdate({ latest: '99.0.0', installer: { exe: 'https://evil.example.com/x.exe', yml: 'https://evil.example.com/latest.yml' } });
    check('...and never downloaded, even if asked directly', Boolean(got.error) && !got.file);
    assetHost = '';

    // Through the app: About -> Check for updates -> Update now.
    await js(`openAbout()`);
    await until(`!!document.querySelector('#about[open] [data-about="update"]')`);
    await js(`document.querySelector('[data-about="update"]').click()`);
    if (process.platform === 'win32') {
      check('About offers Update now on Windows', await until(`!!document.querySelector('#about [data-about="install"]')`));
      await js(`document.querySelector('[data-about="install"]').click()`);
      let ran = false;
      for (let t = 0; t < 100 && !ran; t++) { ran = fs.existsSync(runLog); if (!ran) await wait(100); }
      const run = ran ? JSON.parse(fs.readFileSync(runLog, 'utf8')) : {};
      check('Update now runs the checked installer', ran && run.file && Buffer.compare(fs.readFileSync(run.file), exe) === 0, JSON.stringify(run));
      check('...quietly, then starts Shelfish again', JSON.stringify(run.args) === JSON.stringify(['/S', '--updated', '--force-run']));
      check('About says it is installing', await until(`/Installing/.test(document.querySelector('#about .about-state').textContent)`));
      // The message that appears by itself offers Update now too.
      await js(`$('#about').close(); state.update = null; updateReady(${JSON.stringify(await checkForUpdate())})`);
      check('the update message offers Update now', await until(`[...document.querySelectorAll('.toast button')].some((b) => b.textContent === 'Update now')`));
    } else {
      check('elsewhere, About offers Download (no Update now)', await until(`/Download it/.test(document.querySelector('#about .about-state').textContent)`) && !(await js(`!!document.querySelector('#about [data-about="install"]')`)));
      const r = await js(`shelf.installUpdate()`);
      check('...and main refuses to install', Boolean(r.error));
    }
    check('your shelf is not touched by any of it', fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8') === shelfBefore);
    fs.rmSync(updateDir, { recursive: true, force: true });
  } catch (err) {
    fail++;
    console.log('FAIL', 'test crashed', err.stack);
  }
  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  app.exit(fail ? 1 : 0);
}));
