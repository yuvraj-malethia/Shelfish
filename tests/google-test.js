// Google Drive backups (gdrive.js) against a fake Google: sign in, the daily
// copy and its pictures, Back up now, the newest 30 kept, Restore (from
// Settings and from the welcome on a new PC), being signed out, Sign out.
// Runs on a throwaway copy of your shelf (tests/run.js); your real Google
// account is never reached.
const { app, dialog } = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

const today = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

// The fake Google: OAuth, Drive's files (in memory), uploads and downloads.
const files = new Map(); // id -> { id, name, parents, mimeType, body, trashed }
let nextId = 1;
const calls = { revoke: 0, refreshes: 0, consent: 0 };
let refreshWorks = true;
const add = (name, parent, mimeType, body = Buffer.alloc(0)) => {
  const file = { id: `f${nextId++}`, name, parents: [parent], mimeType, body, trashed: false };
  files.set(file.id, file);
  return file;
};
const read = (req) => new Promise((resolve) => {
  const parts = [];
  req.on('data', (c) => parts.push(c));
  req.on('end', () => resolve(Buffer.concat(parts)));
});
function matches(file, q) {
  return q.split(' and ').every((clause) => {
    let m;
    if ((m = clause.match(/^name = '(.*)'$/))) return file.name === m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    if ((m = clause.match(/^name contains '(.*)'$/))) return file.name.includes(m[1]);
    if ((m = clause.match(/^'(.*)' in parents$/))) return file.parents.includes(m[1]);
    if ((m = clause.match(/^mimeType = '(.*)'$/))) return file.mimeType === m[1];
    if (clause === 'trashed = false') return !file.trashed;
    throw new Error(`fake Drive can't read: ${clause}`);
  });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (data, status = 200) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  const body = await read(req);
  if (url.pathname === '/auth') {
    // Like a person pressing Allow: the browser goes back to Shelfish.
    calls.consent++;
    json({});
    const back = new URL(url.searchParams.get('redirect_uri'));
    back.searchParams.set('code', 'the-code');
    back.searchParams.set('state', url.searchParams.get('state'));
    return fetch(back).catch(() => {});
  }
  if (url.pathname === '/token') {
    const form = new URLSearchParams(body.toString());
    if (!form.get('client_id').endsWith('.apps.googleusercontent.com') || !form.get('client_secret')) return json({ error: 'invalid_client' }, 401);
    if (form.get('grant_type') === 'authorization_code') {
      if (form.get('code') !== 'the-code' || !form.get('code_verifier')) return json({ error: 'invalid_grant' }, 400);
      return json({ access_token: 'access-1', refresh_token: 'fake-refresh-token', expires_in: 3600 });
    }
    calls.refreshes++;
    return refreshWorks && form.get('refresh_token') === 'fake-refresh-token'
      ? json({ access_token: 'access-2', expires_in: 3600 })
      : json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400);
  }
  if (url.pathname === '/revoke') {
    calls.revoke++;
    return json({});
  }
  // Signed out by Google: old access tokens stop working too.
  if (!refreshWorks || !/^Bearer access-/.test(req.headers.authorization || '')) return json({ error: { message: 'no token' } }, 401);
  if (url.pathname === '/drive/v3/about') return json({ user: { emailAddress: 'reader@example.com' } });
  if (url.pathname === '/drive/v3/files' && req.method === 'GET') {
    const q = url.searchParams.get('q');
    return json({ files: [...files.values()].filter((f) => matches(f, q)).map((f) => ({ id: f.id, name: f.name })) });
  }
  if (url.pathname === '/drive/v3/files' && req.method === 'POST') {
    const meta = JSON.parse(body.toString());
    return json({ id: add(meta.name, meta.parents[0], meta.mimeType).id });
  }
  let m = url.pathname.match(/^\/drive\/v3\/files\/(\w+)$/);
  if (m && req.method === 'DELETE') {
    files.delete(m[1]);
    res.writeHead(204);
    return res.end();
  }
  if (m && req.method === 'GET' && url.searchParams.get('alt') === 'media') {
    res.writeHead(200);
    return res.end(files.get(m[1]).body);
  }
  if (url.pathname === '/upload/drive/v3/files' && req.method === 'POST') {
    const boundary = req.headers['content-type'].split('boundary=')[1];
    const text = body.toString('latin1');
    const [, metaPart, dataPart] = text.split(`--${boundary}`);
    const meta = JSON.parse(metaPart.split('\r\n\r\n')[1]);
    const data = Buffer.from(dataPart.slice(dataPart.indexOf('\r\n\r\n') + 4, -2), 'latin1');
    return json({ id: add(meta.name, meta.parents[0], 'file', data).id });
  }
  m = url.pathname.match(/^\/upload\/drive\/v3\/files\/(\w+)$/);
  if (m && req.method === 'PATCH') {
    files.get(m[1]).body = body;
    return json({ id: m[1] });
  }
  json({ error: { message: `fake Google has no ${req.method} ${url.pathname}` } }, 404);
});
// gdrive.js reads the address when it loads, so the port is picked up front.
const port = 42000 + Math.floor(Math.random() * 2000);
server.listen(port, '127.0.0.1');
process.env.SHELF_GOOGLE_FAKE = `http://127.0.0.1:${port}`;

// "Replace your shelf?" is answered Restore, without a real dialog.
const asked = [];
dialog.showMessageBox = async (_win, options) => {
  asked.push(options.message);
  return { response: 0 };
};

app.setPath('userData', process.env.SHELF_TEST_DIR); // never the real shelf
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const dir = process.env.SHELF_TEST_DIR;
const shelfFile = path.join(dir, 'shelf.json');
const saved = () => JSON.parse(fs.readFileSync(shelfFile, 'utf8'));
const inDrive = (name) => [...files.values()].filter((f) => f.name === name);
const backupsInDrive = () => [...files.values()].filter((f) => /^shelf-\d{4}-\d{2}-\d{2}(-[a-z0-9]{8})?\.json$/.test(f.name));
// Today's copy from this device: shelf-<day>-<this device's 8 letters>.json (3.4.0).
const todayCopies = (day) => [...files.values()].filter((f) => new RegExp(`^shelf-${day}-[a-z0-9]{8}\\.json$`).test(f.name));

require(path.join(__dirname, '..', 'src', 'main.js'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2000);
      const localFiles = fs.readdirSync(path.join(dir, 'files')).length;
      await js(`openSettings()`); await wait(500);
      check('Settings offers Sign in with Google, with no key to paste', await js(`!!document.querySelector('[data-set="gg-connect"]') && !document.querySelector('#set-google input')`));

      await js(`document.querySelector('[data-set="gg-connect"]').click()`);
      await wait(3000);
      check('signing in goes through Google\'s page once', calls.consent === 1);
      check('Settings says where the copies go', await js(`$('#set-google').textContent.includes('reader@example.com') && !!document.querySelector('[data-set="gg-now"]')`));
      const root = inDrive('Shelfish backups')[0];
      check('a "Shelfish backups" folder is made in Drive', !!root);
      const copy = todayCopies(today)[0];
      check('today\'s copy is in it, the same as the shelf', !!copy && copy.parents[0] === root.id && JSON.parse(copy.body.toString()).items.length === saved().items.length);
      const filesFolder = inDrive('files').find((f) => f.parents[0] === root.id);
      const uploaded = [...files.values()].filter((f) => filesFolder && f.parents[0] === filesFolder.id);
      check('every picture and PDF goes up once', uploaded.length === localFiles, `${uploaded.length} of ${localFiles}`);
      const s = saved().settings.google;
      check('the sign-in is kept sealed, never as plain text', !!s.refresh && !fs.readFileSync(shelfFile, 'utf8').includes('fake-refresh-token'));
      check('the page never gets the sign-in', (await js(`shelf.getData().then((d) => d.settings.google.refresh)`)) === '' && (await js(`state.data.settings.google ? state.data.settings.google.refresh : ''`)) === '');

      await js(`document.querySelector('[data-set="gg-now"]').click()`);
      await wait(1500);
      check('Back up now replaces today\'s copy, nothing twice', todayCopies(today).length === 1
        && [...files.values()].filter((f) => filesFolder && f.parents[0] === filesFolder.id).length === localFiles);

      for (let i = 1; i <= 32; i++) add(`shelf-2020-01-${String(i).padStart(2, '0')}.json`, root.id, 'file', Buffer.from('{"items":[]}'));
      await js(`shelf.googleNow()`);
      check('the newest 30 copies of each device are kept, another device\'s are never deleted', backupsInDrive().length === 31 && todayCopies(today).length === 1
        && inDrive('shelf-2020-01-03.json').length === 1 && !inDrive('shelf-2020-01-02.json').length);

      // Restore from Settings: the shelf comes back, and so does a lost picture.
      const before = saved();
      const lost = fs.readdirSync(path.join(dir, 'files'))[0];
      fs.unlinkSync(path.join(dir, 'files', lost));
      await js(`shelf.setSetting('theme', 'dark')`);
      await js(`document.querySelector('[data-set="gg-restore"]').click()`);
      await wait(2500);
      check('Restore asks first', asked.some((m) => /newest copy in Google Drive/.test(m)));
      check('it brings the shelf back, keeping the one before aside', saved().items.length === before.items.length
        && fs.readdirSync(dir).some((n) => n.startsWith('shelf.json.before-restore-')));
      check('and the pictures this PC was missing', fs.existsSync(path.join(dir, 'files', lost)));
      check('this PC stays signed in after a restore', saved().settings.google.email === 'reader@example.com' && !!saved().settings.google.refresh);

      // Google signs Shelfish out (a password change): it says so, and one
      // click signs in again.
      refreshWorks = false;
      const status = await js(`shelf.googleNow()`);
      check('when Google signs Shelfish out, it says so', status.expired === true && status.connected === true);
      await js(`openSettings()`); await wait(400);
      check('and Settings offers Sign in again', await js(`$('#set-google').textContent.includes('Sign in again')`));
      refreshWorks = true;
      await js(`document.querySelector('[data-set="gg-connect"]').click()`);
      await wait(2500);
      check('signing in again clears it', calls.consent === 2 && !(await js(`shelf.googleStatus()`)).error);

      // Sign out: Google is told to forget Shelfish; the copies stay in Drive.
      await js(`openSettings()`); await wait(300);
      await js(`document.querySelector('[data-set="gg-disconnect"]').click()`);
      await wait(1000);
      check('Sign out forgets the sign-in here only: Google isn\'t told, so other devices stay signed in', calls.revoke === 0 && !saved().settings.google.refresh && !saved().settings.google.email);
      check('the copies stay in Drive', backupsInDrive().length === 31);
      check('Settings offers Sign in with Google again', await js(`!!document.querySelector('[data-set="gg-connect"]')`));
      await js(`$('#settings').close()`);

      // A new PC: the welcome's Restore from Google Drive signs in and restores.
      // As on a new PC: the shelf is waiting on the welcome (written outside the
      // app, which notices and reloads it).
      const fresh = saved();
      fresh.settings.welcome = true;
      fs.writeFileSync(shelfFile, JSON.stringify(fresh));
      await wait(2500);
      await js(`openWelcome(true)`); await wait(500);
      check('the welcome offers Restore from Google Drive', await js(`!!document.querySelector('[data-wel="drive"]')`));
      await js(`document.querySelector('[data-wel="drive"]').click()`);
      await wait(3500);
      const after = saved();
      check('it signs in and restores the newest copy, without asking again', calls.consent === 3 && after.items.length === before.items.length && asked.length === 1);
      check('the welcome is done, and backups go on to Drive', after.settings.welcome === false && after.settings.welcomeSeen === true && !!after.settings.google.refresh && !(await js(`$('#welcome').open`)));
      check('Restore from the welcome only works while it is showing', (await js(`shelf.googleRestore(true)`)).restored === false);
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    server.close();
    win.close();
  });
});
