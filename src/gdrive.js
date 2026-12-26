// Google Drive backup, for people without OneDrive or the Google Drive app:
// "Sign in with Google" in Settings (Google's own page, in your browser), then
// a copy goes up every day Shelfish is open, plus whenever you press Back up now.
//
// The permission is drive.file: Shelfish only sees the files it made itself,
// never anything else in your Drive. The client it signs in with is Shelfish's
// own (google-app.js), so nobody needs a key of their own. That file isn't in
// the public code: release builds write it from the repository's secrets, and
// a copy built without it simply has no Google Drive section.
//
// In your Drive: "Shelfish backups/shelf-YYYY-MM-DD.json" (newest 30 kept) and
// "Shelfish backups/files/" (covers, screenshots, PDFs; each uploaded once).
// On a new PC the welcome can sign in and bring the newest copy back.
// Offline: it tries again an hour later. Uses only Node's fetch and http.
//
// Password lock (sync/lock.js): with it on, everything above is uploaded
// locked, "Shelfish backups/shelf-lock.json" holds the key locked with the
// password and the recovery code, and this PC keeps the key in drive-lock.json
// (sealed by Windows). A PC without the key never uploads anything: it asks
// for the password first. Locked files are always made new (and the old one
// deleted), never overwritten, so Drive's history of a file never keeps an
// unlocked copy.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { shell, safeStorage } = require('electron');
const { isUntouched } = require('./seed');
const lock = require('./sync/lock');
const { t } = require('./renderer/i18n.js');

// SHELF_GOOGLE_FAKE points everything at a fake Google in tests (and then the
// sign-in page is fetched directly instead of opened in your browser).
const FAKE = process.env.SHELF_GOOGLE_FAKE || '';
// Shelfish Test has no Google sign-in: its copies must never mix with the real ones in your Drive.
const GOOGLE_APP = FAKE ? { clientId: 'test.apps.googleusercontent.com', clientSecret: 'test' } : require('./edition').TEST ? null : (() => {
  try {
    return require('./google-app');
  } catch {
    return null;
  }
})();
const AUTH = FAKE ? `${FAKE}/auth` : 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = FAKE ? `${FAKE}/token` : 'https://oauth2.googleapis.com/token';
const API = FAKE ? `${FAKE}/drive/v3` : 'https://www.googleapis.com/drive/v3';
const UPLOAD = FAKE ? `${FAKE}/upload/drive/v3` : 'https://www.googleapis.com/upload/drive/v3';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder';
const ROOT_NAME = 'Shelfish backups'; // text-ok: the Drive folder's name
const KEEP_DAYS = 30;
const CHECK_EVERY_MS = 60 * 60 * 1000;
const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000;
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf' };
// shelf-YYYY-MM-DD-<device>.json since 3.4.0 (each device its own copy, so two
// shelves on one Google account never write over each other); older copies
// have no device part.
const BACKUP_NAME = /^shelf-(\d{4}-\d{2}-\d{2})(?:-([a-z0-9]{8}))?\.json$/;
const SYNC_NAME = 'shelf-sync.json'; // text-ok: the shared copy's file name (sync.js)
const LOCK_NAME = 'shelf-lock.json'; // text-ok: the password lock's file name (sync/lock.js)
const OCTET = 'application/octet-stream';
const EMPTY = { refresh: '', email: '', uploaded: [], last: '', lastAt: '', error: '' };

function createDrive(store) {
  let access = { token: '', expires: 0 };
  let running = false;
  // Locking or unlocking every file in Drive can take minutes: { kind, done, total }.
  let work = null;
  let onWork = () => {};
  const tell = (next) => { work = next; try { onWork(work); } catch { /* the window may be gone */ } };
  // Pictures moving while syncing: five at a time, the window hears how many bytes
  // are done. jobs = [{ size, run }]; the first that fails stops the rest.
  let onLoad = () => {};
  const tellLoad = (load) => { try { onLoad(load); } catch { /* the window may be gone */ } };
  async function moveAll(jobs) {
    if (!jobs.length) return;
    const total = jobs.reduce((n, j) => n + j.size, 0);
    const waiting = [...jobs];
    let done = 0;
    let failed = null;
    const worker = async () => {
      while (waiting.length && !failed) {
        const job = waiting.shift();
        try { await job.run(); } catch (err) { failed = failed || err; return; }
        done += job.size;
        tellLoad({ done, total });
      }
    };
    tellLoad({ done, total });
    try { await Promise.all(Array.from({ length: 5 }, worker)); } finally { tellLoad(null); }
    if (failed) throw failed;
  }
  let syncFile = null; // the shared copy as syncGet last saw it (syncPut needs it)
  const settings = () => ({ ...EMPTY, ...(store.getAll().settings.google || {}) });
  const update = (changes) => store.setSetting('google', { ...settings(), ...changes });

  // The sign-in is encrypted with Windows' own protection (safeStorage), so a
  // copy of shelf.json (a backup, or on another PC) can't reach your Drive.
  const seal = async (text) => ((await safeStorage.isAsyncEncryptionAvailable())
    ? (await safeStorage.encryptStringAsync(text)).toString('base64')
    : `plain:${text}`);
  const unseal = async (text) => (text.startsWith('plain:')
    ? text.slice(6)
    : (await safeStorage.decryptStringAsync(Buffer.from(text, 'base64'))).result);

  // --- The password lock (sync/lock.js) -----------------------------------------
  // lockDoc: shelf-lock.json as last read from Drive (null = no lock).
  // This PC's key: drive-lock.json { keyId, key (sealed) } next to shelf.json.
  const keyFile = path.join(path.dirname(store.file), 'drive-lock.json');
  let lockDoc = null;
  let keyCache = null;
  const keyIdHere = () => {
    try {
      return JSON.parse(fs.readFileSync(keyFile, 'utf8')).keyId || '';
    } catch {
      return '';
    }
  };
  async function myKey() {
    if (keyCache && lock.keyId(keyCache) === keyIdHere()) return keyCache;
    try {
      const saved = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
      const key = Buffer.from(await unseal(saved.key), 'base64');
      keyCache = key.length === 32 && lock.keyId(key) === saved.keyId ? key : null;
    } catch {
      keyCache = null;
    }
    return keyCache;
  }
  async function saveKey(key) {
    fs.writeFileSync(keyFile, JSON.stringify({ keyId: lock.keyId(key), key: await seal(key.toString('base64')) }));
    keyCache = key;
  }
  function forgetKey() {
    fs.rmSync(keyFile, { force: true });
    keyCache = null;
  }
  // The key, when Drive is locked and this PC has the right one.
  async function lockKey() {
    if (!lockDoc) return null;
    const key = await myKey();
    return key && lock.keyId(key) === lockDoc.keyId ? key : null;
  }
  function lockedError() {
    const err = new Error(t('google.lockedHere'));
    err.code = 'locked';
    return err;
  }
  // Whatever a download gave: unlocked when locked (and this PC has the key).
  async function readable(bytes) {
    if (!lock.isSealed(bytes)) return bytes;
    const key = await myKey();
    if (!key || lock.sealedKeyId(bytes) !== lock.keyId(key)) throw lockedError();
    return lock.openBytes(bytes, key);
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  async function postForm(url, fields) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields),
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error_description || body.error || t('google.answered', { status: res.status }));
    return body;
  }

  // Opens Google's sign-in page and waits for it to send the browser back to a
  // one-time address on this PC (http://127.0.0.1:<random port>).
  let pending = null; // one sign-in at a time; a second press reuses it
  function waitForCode(challenge, state) {
    return new Promise((resolve, reject) => {
      let redirect = '';
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/') {
          res.writeHead(404);
          return res.end();
        }
        const code = url.searchParams.get('state') === state && url.searchParams.get('code');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); // text-ok: a header
        // text-ok-next: the page's frame (the sentence comes from the words file)
        res.end(`<!doctype html><title>Shelfish</title><body style="font:20px system-ui;display:grid;place-items:center;height:90vh">
          ${code ? t('google.pageDone') : t('google.pageCancelled')}</body>`);
        clearTimeout(timer);
        server.close();
        if (code) resolve({ code, redirect });
        else reject(new Error(url.searchParams.get('error') === 'access_denied' ? t('google.cancelled') : t('google.notFinished')));
      });
      const timer = setTimeout(() => {
        server.close();
        reject(new Error(t('google.timedOut')));
      }, SIGN_IN_TIMEOUT_MS);
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}`;
        const params = new URLSearchParams({
          client_id: GOOGLE_APP.clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
          code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent', state,
        });
        if (FAKE) fetch(`${AUTH}?${params}`).catch(() => {});
        else shell.openExternal(`${AUTH}?${params}`);
      });
    });
  }

  // Several calls at once (pictures go five at a time) share one new token.
  let gettingToken = null;
  function accessToken() {
    if (access.token && Date.now() < access.expires) return Promise.resolve(access.token);
    if (!gettingToken) gettingToken = newToken().finally(() => { gettingToken = null; });
    return gettingToken;
  }
  async function newToken() {
    const s = settings();
    if (!s.refresh) throw new Error(t('google.notSignedIn'));
    const tokens = await postForm(TOKEN, {
      client_id: GOOGLE_APP.clientId, client_secret: GOOGLE_APP.clientSecret, refresh_token: await unseal(s.refresh), grant_type: 'refresh_token',
    }).catch((err) => {
      throw new Error(/invalid_grant|expired|revoked/i.test(err.message) ? t('google.signedOut') : err.message);
    });
    access = { token: tokens.access_token, expires: Date.now() + (tokens.expires_in - 60) * 1000 };
    return access.token;
  }

  async function request(method, url, { json, body, type } = {}, retry = true) {
    const res = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${await accessToken()}`, // text-ok: a file name / a header
        ...(json ? { 'content-type': 'application/json' } : type ? { 'content-type': type } : {}),
      },
      body: json ? JSON.stringify(json) : body,
      signal: AbortSignal.timeout(60000),
    });
    if (res.status === 401 && retry) {
      access = { token: '', expires: 0 };
      return request(method, url, { json, body, type }, false);
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data.error?.message || t('google.driveAnswered', { status: res.status }));
      err.status = res.status; // 404: the file went (another device replaced it meanwhile)
      throw err;
    }
    return res;
  }
  const api = async (method, url, options) => {
    const res = await request(method, url, options);
    return res.status === 204 ? null : res.json().catch(() => ({}));
  };

  // Shelfish only sees what it created, so these lookups never find your own files.
  async function list(q, fields = 'files(id,name)') {
    const files = [];
    let page = '';
    do {
      const data = await api('GET', `${API}/files?q=${encodeURIComponent(q)}&fields=nextPageToken,${fields}&pageSize=1000${page ? `&pageToken=${page}` : ''}`);
      files.push(...data.files);
      page = data.nextPageToken || '';
    } while (page);
    return files;
  }
  const quote = (text) => text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  async function find(name, parentId, mimeType) {
    const q = [`name = '${quote(name)}'`, `'${parentId}' in parents`, 'trashed = false']; // text-ok: Drive's search language
    if (mimeType) q.push(`mimeType = '${mimeType}'`); // text-ok
    return (await list(q.join(' and ')))[0]?.id || '';
  }
  async function folder(name, parentId = 'root', make = true) {
    const id = await find(name, parentId, FOLDER);
    if (id || !make) return id;
    return (await api('POST', `${API}/files?fields=id`, { json: { name, mimeType: FOLDER, parents: [parentId] } })).id;
  }

  // Creates the file, or replaces its contents if it's already there (today's copy).
  // props: Drive "appProperties", only for Shelfish to read ({ lock: keyId } on locked files).
  async function upload(name, bytes, type, parentId, checkExisting, props) {
    const existing = checkExisting ? await find(name, parentId) : '';
    if (existing) return api('PATCH', `${UPLOAD}/files/${existing}?uploadType=media`, { body: bytes, type });
    const boundary = `shelf${crypto.randomBytes(8).toString('hex')}`;
    const meta = { name, parents: [parentId], ...(props ? { appProperties: props } : {}) };
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`), // text-ok: an upload's headers
      bytes,
      Buffer.from(`\r\n--${boundary}--`),
    ]);
    return api('POST', `${UPLOAD}/files?uploadType=multipart&fields=id`, { body, type: `multipart/related; boundary=${boundary}` }); // text-ok: a header
  }

  const download = async (id) => Buffer.from(await (await request('GET', `${API}/files/${id}?alt=media`)).arrayBuffer());
  const typeOf = (name) => (name.endsWith('.json') ? 'application/json' : TYPES[path.extname(name).toLowerCase()] || OCTET);
  const sealedWith = (file, key) => Boolean(key && file.appProperties && file.appProperties.lock === lock.keyId(key));

  // Reads shelf-lock.json from Drive (null when there is no lock).
  async function readLock(root, tries = 3) {
    const file = root && (await list(`name = '${LOCK_NAME}' and '${root}' in parents and trashed = false`))[0]; // text-ok: Drive's search language
    let doc = null;
    if (file) {
      try {
        doc = JSON.parse((await download(file.id)).toString('utf8'));
      } catch (err) {
        // Gone between the list and the download: another device changed or
        // removed the lock just now, so look again.
        if (err && err.status === 404 && tries > 1) return readLock(root, tries - 1);
        doc = null;
      }
      // A lock file that can't be read still means "locked": never upload readable copies then.
      if (!lock.looksLikeLock(doc)) doc = { shelfishLock: 1, keyId: 'unreadable' };
    }
    lockDoc = doc;
    return { doc, file };
  }
  // Writes the lock file new (the old one deleted, so its history keeps no old password).
  async function writeLock(root, doc, oldFile) {
    await upload(LOCK_NAME, Buffer.from(JSON.stringify(doc, null, 2)), 'application/json', root, false);
    if (oldFile) await api('DELETE', `${API}/files/${oldFile.id}`);
    lockDoc = doc;
  }

  // Every Shelfish file in Drive (the copies and the pictures): [{ file, parent }].
  async function everyFile(root) {
    const fields = 'files(id,name,appProperties)';
    const filesFolder = await folder('files', root);
    const top = (await list(`'${root}' in parents and trashed = false`, fields)) // text-ok: Drive's search language
      .filter((f) => f.name === SYNC_NAME || BACKUP_NAME.test(f.name));
    const pics = (await list(`'${filesFolder}' in parents and trashed = false`, fields)) // text-ok: Drive's search language
      .filter((f) => f.name && !f.name.startsWith('.') && path.basename(f.name) === f.name);
    return [...top.map((file) => ({ file, parent: root })), ...pics.map((file) => ({ file, parent: filesFolder }))];
  }
  // Locks every file not locked yet: a locked copy is made, then the old one deleted.
  async function lockEverything(root, key) {
    const files = (await everyFile(root)).filter(({ file }) => !sealedWith(file, key));
    tell({ kind: 'lock', done: 0, total: files.length });
    try { for (const [i, { file, parent }] of files.entries()) {
      tell({ kind: 'lock', done: i, total: files.length });
      const bytes = await download(file.id);
      if (lock.isSealed(bytes) && lock.sealedKeyId(bytes) !== lock.keyId(key)) continue; // not ours to touch
      await upload(file.name, lock.isSealed(bytes) ? bytes : lock.sealBytes(bytes, key), OCTET, parent, false, { lock: lock.keyId(key) });
      await api('DELETE', `${API}/files/${file.id}`);
    } } finally { tell(null); }
  }
  // The other way: readable copies again, the locked ones deleted.
  async function unlockEverything(root, key) {
    const files = await everyFile(root);
    tell({ kind: 'unlock', done: 0, total: files.length });
    try { for (const [i, { file, parent }] of files.entries()) {
      tell({ kind: 'unlock', done: i, total: files.length });
      const bytes = await download(file.id);
      if (!lock.isSealed(bytes) || lock.sealedKeyId(bytes) !== lock.keyId(key)) continue;
      await upload(file.name, lock.openBytes(bytes, key), typeOf(file.name), parent, false);
      await api('DELETE', `${API}/files/${file.id}`);
    } } finally { tell(null); }
  }
  // Lock changes wait for a running backup, and a backup waits for them.
  async function alone(fn) {
    while (running) await new Promise((resolve) => setTimeout(resolve, 200));
    running = true;
    try {
      return await fn();
    } finally {
      running = false;
    }
  }

  // The copies in Drive, newest first: [{ id, name, day }].
  async function backups(root) {
    const files = await list(`'${root}' in parents and name contains 'shelf-' and trashed = false`, 'files(id,name,modifiedTime)'); // text-ok: Drive's search language
    return files.filter((f) => BACKUP_NAME.test(f.name))
      .map((f) => ({ ...f, day: f.name.match(BACKUP_NAME)[1], device: f.name.match(BACKUP_NAME)[2] || '' }))
      .sort((a, b) => b.day.localeCompare(a.day) || String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));
  }

  const offline = (err) => /fetch failed|ENOTFOUND|ECONN|timeout|aborted|network/i.test(err.message);

  async function backup(force = false) {
    const s = settings();
    if (!s.refresh || running || (!force && s.last === today())) return status();
    // A new PC's untouched example shelf must never become the newest copy.
    if (isUntouched(store.getAll())) return status();
    running = true;
    try {
      const root = await folder(ROOT_NAME);
      await readLock(root);
      const key = await lockKey();
      if (lockDoc && !key) throw lockedError(); // locked, and this PC hasn't the key: upload nothing
      const filesFolder = await folder('files', root);
      let tag = settings().copyTag;
      if (!/^[a-z0-9]{8}$/.test(String(tag || ''))) update({ copyTag: (tag = crypto.randomBytes(4).toString('hex')) });
      const name = `shelf-${today()}-${tag}.json`;
      const bytes = fs.readFileSync(store.file);
      if (key) {
        // Locked: today's copy is made new, never overwritten (see the top).
        const old = (await list(`name = '${name}' and '${root}' in parents and trashed = false`))[0]; // text-ok: Drive's search language
        await upload(name, lock.sealBytes(bytes, key), OCTET, root, false, { lock: lock.keyId(key) });
        if (old) await api('DELETE', `${API}/files/${old.id}`);
      } else {
        await upload(name, bytes, 'application/json', root, true);
      }
      const uploaded = new Set(settings().uploaded);
      for (const file of fs.readdirSync(store.filesDir)) {
        if (uploaded.has(file)) continue;
        const data = fs.readFileSync(path.join(store.filesDir, file));
        if (key) await upload(file, lock.sealBytes(data, key), OCTET, filesFolder, false, { lock: lock.keyId(key) });
        else await upload(file, data, TYPES[path.extname(file).toLowerCase()] || OCTET, filesFolder, false);
        uploaded.add(file);
        update({ uploaded: [...uploaded] }); // remember as we go, so a cut-off upload resumes
      }
      // Anything a cut-off locking left readable is locked now.
      if (key) await lockEverything(root, key);
      // The newest 30 of each device's copies are kept (a device never deletes another's newest).
      const perDevice = new Map();
      for (const copy of await backups(root)) {
        const kept = perDevice.get(copy.device) || 0;
        perDevice.set(copy.device, kept + 1);
        if (kept >= KEEP_DAYS) await api('DELETE', `${API}/files/${copy.id}`);
      }
      update({ last: today(), lastAt: new Date().toISOString(), error: '' });
    } catch (err) {
      update({ error: offline(err) ? t('google.offline') : err.message });
    } finally {
      running = false;
    }
    return status();
  }

  // 'off' (no lock), 'here' (locked, this PC has the key), 'needed' (locked, enter the password).
  function lockState() {
    if (!lockDoc) return 'off';
    return keyIdHere() && keyIdHere() === lockDoc.keyId ? 'here' : 'needed';
  }

  function status() {
    const s = settings();
    return {
      available: Boolean(GOOGLE_APP), // false in a copy built without Shelfish's Google client
      connected: Boolean(s.refresh), email: s.email, lastAt: s.lastAt, error: s.error, lock: lockState(), work,
      expired: s.error === t('google.signedOut') || /signed Shelfish out/i.test(s.error), // "Sign in again" fixes it; text-ok: the old English error
    };
  }

  // Google's page in the browser, then the sealed sign-in is kept here.
  async function signIn() {
    if (!GOOGLE_APP) throw new Error(t('google.notBuilt'));
    if (pending) return pending;
    pending = (async () => {
      const before = settings();
      const verifier = crypto.randomBytes(32).toString('base64url');
      const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
      const { code, redirect } = await waitForCode(challenge, crypto.randomBytes(16).toString('hex'));
      const tokens = await postForm(TOKEN, {
        client_id: GOOGLE_APP.clientId, client_secret: GOOGLE_APP.clientSecret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect,
      });
      if (!tokens.refresh_token) throw new Error(t('google.noStay'));
      access = { token: tokens.access_token, expires: Date.now() + (tokens.expires_in - 60) * 1000 };
      update({ refresh: await seal(tokens.refresh_token), error: '' });
      const about = await api('GET', `${API}/about?fields=user(emailAddress)`);
      const email = about.user?.emailAddress || '';
      // The same account again: the files already in Drive stay counted, so
      // nothing is uploaded twice.
      update({ email, ...(email && email === before.email ? {} : { uploaded: [], last: '', lastAt: '' }) });
    })().finally(() => { pending = null; });
    return pending;
  }

  return {
    backup,
    status,

    async connect() {
      await signIn();
      return backup(true);
    },

    async disconnect() {
      // Only this device forgets its sign-in. Telling Google to end the permission
      // would also sign out your phone and other PCs (Google ends it for the whole
      // app). To end it everywhere: your Google Account, Security, Third-party access.
      access = { token: '', expires: 0 };
      update({ ...EMPTY });
      forgetKey(); // the lock's key belongs to that Drive
      lockDoc = null;
      return status();
    },

    // The newest copy in Drive: { id, day, count }, or null. Signs in first when
    // asked to (the welcome on a new PC).
    async newest({ signInFirst = false } = {}) {
      if (signInFirst && !settings().refresh) await signIn();
      const root = await folder(ROOT_NAME, 'root', false);
      if (!root) return null;
      await readLock(root);
      for (const copy of await backups(root)) {
        const parsed = JSON.parse((await readable(await download(copy.id))).toString('utf8'));
        // A copy of an untouched example shelf is skipped, like in the folder backups.
        if (Array.isArray(parsed.items) && !isUntouched({ items: parsed.items, log: parsed.log || [] })) return { id: copy.id, day: copy.day, count: parsed.items.length, parsed };
      }
      return null;
    },

    // Downloads the backed-up pictures and PDFs this PC doesn't have yet.
    async fetchFiles() {
      const root = await folder(ROOT_NAME, 'root', false);
      const filesFolder = root && await folder('files', root, false);
      if (!filesFolder) return 0;
      let got = 0;
      for (const file of await list(`'${filesFolder}' in parents and trashed = false`)) { // text-ok: Drive's search language
        // Only plain file names, saved inside the files folder.
        if (!file.name || file.name.startsWith('.') || path.basename(file.name) !== file.name) continue;
        if (fs.existsSync(path.join(store.filesDir, file.name))) continue;
        const bytes = await download(file.id);
        let data;
        try {
          data = await readable(bytes);
        } catch {
          continue; // locked with a key this PC hasn't: skip it, never save scrambled bytes
        }
        fs.writeFileSync(path.join(store.filesDir, file.name), data);
        got++;
      }
      return got;
    },

    schedule() {
      setTimeout(() => backup(), 20000);
      setInterval(() => backup(), CHECK_EVERY_MS);
    },

    // --- Sync (sync.js) ---------------------------------------------------------
    // One shared copy, "Shelfish backups/shelf-sync.json", next to the daily
    // backups; pictures share the backups' files folder, so each is uploaded once.
    signedIn: () => Boolean(settings().refresh),
    offline,

    // { id, version, text }, or null when there is no shared copy yet. The
    // version is "<file id>:<Drive's version>": a file made new is a change too.
    // Locked, without the key on this PC: an error with code 'locked'.
    async syncGet() {
      const root = await folder(ROOT_NAME);
      await readLock(root);
      const key = await lockKey();
      if (lockDoc && !key) throw lockedError();
      const file = (await list(`name = '${SYNC_NAME}' and '${root}' in parents and trashed = false`, 'files(id,name,version,appProperties)'))[0]; // text-ok: Drive's search language
      syncFile = file || null;
      if (!file) return null;
      const text = (await readable(await download(file.id))).toString('utf8');
      return { id: file.id, version: `${file.id}:${file.version || ''}`, text };
    },

    // Just the version, to see cheaply whether another device synced.
    async syncVersion() {
      const root = await folder(ROOT_NAME, 'root', false);
      if (!root) return '';
      const file = (await list(`name = '${SYNC_NAME}' and '${root}' in parents and trashed = false`, 'files(id,name,version)'))[0]; // text-ok: Drive's search language
      return file ? `${file.id}:${file.version || ''}` : '';
    },

    // Writes the shared copy (replacing it when id is given): { id, version }.
    // Locked, it's made new unless the old one was already locked with this key.
    async syncPut(text, id) {
      const key = await lockKey();
      const root = await folder(ROOT_NAME);
      const same = id && syncFile && syncFile.id === id;
      const overwrite = same && (key ? sealedWith(syncFile, key) : !(syncFile.appProperties && syncFile.appProperties.lock));
      let fileId = id;
      if (overwrite) {
        await api('PATCH', `${UPLOAD}/files/${fileId}?uploadType=media`, key ? { body: lock.sealBytes(Buffer.from(text), key), type: OCTET } : { body: Buffer.from(text), type: 'application/json' });
      } else {
        fileId = (key
          ? await upload(SYNC_NAME, lock.sealBytes(Buffer.from(text), key), OCTET, root, false, { lock: lock.keyId(key) })
          : await upload(SYNC_NAME, Buffer.from(text), 'application/json', root, false)).id;
        if (id) await api('DELETE', `${API}/files/${id}`).catch(() => {});
      }
      const meta = await api('GET', `${API}/files/${fileId}?fields=id,version`);
      return { id: fileId, version: `${fileId}:${meta.version || ''}` };
    },

    // Pictures and attachments the shelf uses: up the ones Drive lacks, down
    // the ones this device lacks. names = sync/merge.js filesOf().
    async syncFiles(names) {
      const root = await folder(ROOT_NAME);
      const filesFolder = await folder('files', root);
      const there = new Map((await list(`'${filesFolder}' in parents and trashed = false`, 'files(id,name,size)')).map((f) => [f.name, { id: f.id, size: Number(f.size) || 0 }])); // text-ok: Drive's search language
      const uploaded = new Set(settings().uploaded);
      const key = await lockKey();
      let up = 0;
      let down = 0;
      // What has to move, with its size (a picture coming down: Drive's size).
      const jobs = [];
      for (const name of names) {
        if (!name || name.startsWith('.') || path.basename(name) !== name) continue; // only plain names, inside files/
        const here = path.join(store.filesDir, name);
        if (fs.existsSync(here) && !there.has(name)) {
          jobs.push({ size: fs.statSync(here).size, run: async () => {
            const data = fs.readFileSync(here);
            if (key) await upload(name, lock.sealBytes(data, key), OCTET, filesFolder, false, { lock: lock.keyId(key) });
            else await upload(name, data, TYPES[path.extname(name).toLowerCase()] || OCTET, filesFolder, false);
            up++;
            uploaded.add(name);
          } });
        } else if (!fs.existsSync(here) && there.has(name)) {
          const file = there.get(name);
          jobs.push({ size: file.size, run: async () => {
            let data;
            try {
              data = await readable(await download(file.id));
            } catch {
              return; // locked with a key this PC hasn't: never save scrambled bytes
            }
            fs.writeFileSync(here, data);
            down++;
            uploaded.add(name);
          } });
        }
      }
      try {
        await moveAll(jobs);
      } finally {
        if (up || down) update({ uploaded: [...uploaded] });
      }
      return { up, down };
    },
    // Pictures on their way while syncing, by size: { done, total } in bytes, or null.
    onLoad(fn) { onLoad = fn; },

    // --- The password lock -------------------------------------------------------
    // The window hears how far a lock or unlock has got (Backups shows it).
    onWork(fn) { onWork = fn; },
    busy: () => Boolean(work),
    // Looks in Drive whether it's locked (for Backups): status().
    async checkLock() {
      if (settings().refresh) await readLock(await folder(ROOT_NAME, 'root', false)).catch(() => {});
      return status();
    },

    // Turns the lock on: { recovery } (the code, shown once).
    lockOn: (password) => alone(async () => {
      if (String(password).length < lock.MIN_PASSWORD) throw new Error(t('backups.lockShort'));
      const root = await folder(ROOT_NAME);
      const { doc } = await readLock(root);
      if (doc) throw new Error(t('google.lockExists'));
      const key = lock.newKey();
      const recovery = lock.newRecoveryCode();
      await saveKey(key); // first, so this PC can always open what it locks
      await writeLock(root, await lock.makeLock(key, password, recovery), null);
      // From here the lock is on: the code must be shown, even if locking every
      // file stops halfway (no internet). The next backup locks the rest.
      try {
        await lockEverything(root, key);
      } catch {
        return { recovery, notAll: true, ...status() };
      }
      return { recovery, ...status() };
    }),

    // A new password (and a new recovery code), from a PC that has the key, so
    // the old password isn't needed: this is also "forgot my password".
    changePassword: (password) => alone(async () => {
      if (String(password).length < lock.MIN_PASSWORD) throw new Error(t('backups.lockShort'));
      const root = await folder(ROOT_NAME);
      const { file } = await readLock(root);
      const key = await lockKey();
      if (!key) throw lockedError();
      const recovery = lock.newRecoveryCode();
      await writeLock(root, await lock.makeLock(key, password, recovery), file);
      return { recovery, ...status() };
    }),

    // The password or the recovery code, once on each new device: { ok, ...status() }.
    async unlock(secret) {
      const root = await folder(ROOT_NAME, 'root', false);
      const { doc } = await readLock(root);
      if (!doc) return { ok: true, ...status() }; // nothing is locked
      const key = await lock.unlockWith(doc, secret);
      if (!key) return { ok: false, ...status() };
      await saveKey(key);
      if (settings().error === t('google.lockedHere')) update({ error: '' });
      return { ok: true, ...status() };
    },

    // Readable copies again, then the lock file goes, then this PC's key.
    lockOff: () => alone(async () => {
      const root = await folder(ROOT_NAME);
      const { file } = await readLock(root);
      const key = await lockKey();
      if (!file) return status();
      if (!key) throw lockedError();
      await unlockEverything(root, key);
      await api('DELETE', `${API}/files/${file.id}`);
      lockDoc = null;
      forgetKey();
      return status();
    }),
  };
}

module.exports = { createDrive, ROOT_NAME };
