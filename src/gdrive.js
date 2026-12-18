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
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { shell, safeStorage } = require('electron');
const { isUntouched } = require('./seed');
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
const REVOKE = FAKE ? `${FAKE}/revoke` : 'https://oauth2.googleapis.com/revoke';
const API = FAKE ? `${FAKE}/drive/v3` : 'https://www.googleapis.com/drive/v3';
const UPLOAD = FAKE ? `${FAKE}/upload/drive/v3` : 'https://www.googleapis.com/upload/drive/v3';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder';
const ROOT_NAME = 'Shelfish backups'; // text-ok: the Drive folder's name
const KEEP_DAYS = 30;
const CHECK_EVERY_MS = 60 * 60 * 1000;
const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000;
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const BACKUP_NAME = /^shelf-(\d{4}-\d{2}-\d{2})\.json$/;
const EMPTY = { refresh: '', email: '', uploaded: [], last: '', lastAt: '', error: '' };

function createDrive(store) {
  let access = { token: '', expires: 0 };
  let running = false;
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

  async function accessToken() {
    if (access.token && Date.now() < access.expires) return access.token;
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
      throw new Error(data.error?.message || t('google.driveAnswered', { status: res.status }));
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
  async function upload(name, bytes, type, parentId, checkExisting) {
    const existing = checkExisting ? await find(name, parentId) : '';
    if (existing) return api('PATCH', `${UPLOAD}/files/${existing}?uploadType=media`, { body: bytes, type });
    const boundary = `shelf${crypto.randomBytes(8).toString('hex')}`;
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parentId] })}\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`), // text-ok: an upload's headers
      bytes,
      Buffer.from(`\r\n--${boundary}--`),
    ]);
    return api('POST', `${UPLOAD}/files?uploadType=multipart&fields=id`, { body, type: `multipart/related; boundary=${boundary}` }); // text-ok: a header
  }

  // The copies in Drive, newest first: [{ id, name, day }].
  async function backups(root) {
    const files = await list(`'${root}' in parents and name contains 'shelf-' and trashed = false`); // text-ok: Drive's search language
    return files.filter((f) => BACKUP_NAME.test(f.name))
      .map((f) => ({ ...f, day: f.name.match(BACKUP_NAME)[1] }))
      .sort((a, b) => b.day.localeCompare(a.day));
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
      const filesFolder = await folder('files', root);
      await upload(`shelf-${today()}.json`, fs.readFileSync(store.file), 'application/json', root, true);
      const uploaded = new Set(settings().uploaded);
      for (const name of fs.readdirSync(store.filesDir)) {
        if (uploaded.has(name)) continue;
        await upload(name, fs.readFileSync(path.join(store.filesDir, name)), TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream', filesFolder, false);
        uploaded.add(name);
        update({ uploaded: [...uploaded] }); // remember as we go, so a cut-off upload resumes
      }
      for (const old of (await backups(root)).slice(KEEP_DAYS)) await api('DELETE', `${API}/files/${old.id}`);
      update({ last: today(), lastAt: new Date().toISOString(), error: '' });
    } catch (err) {
      update({ error: offline(err) ? t('google.offline') : err.message });
    } finally {
      running = false;
    }
    return status();
  }

  function status() {
    const s = settings();
    return {
      available: Boolean(GOOGLE_APP), // false in a copy built without Shelfish's Google client
      connected: Boolean(s.refresh), email: s.email, lastAt: s.lastAt, error: s.error,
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
      const s = settings();
      if (s.refresh) await postForm(REVOKE, { token: await unseal(s.refresh) }).catch(() => {});
      access = { token: '', expires: 0 };
      update({ ...EMPTY });
      return status();
    },

    // The newest copy in Drive: { id, day, count }, or null. Signs in first when
    // asked to (the welcome on a new PC).
    async newest({ signInFirst = false } = {}) {
      if (signInFirst && !settings().refresh) await signIn();
      const root = await folder(ROOT_NAME, 'root', false);
      if (!root) return null;
      for (const copy of await backups(root)) {
        const parsed = JSON.parse(await (await request('GET', `${API}/files/${copy.id}?alt=media`)).text());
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
        const bytes = Buffer.from(await (await request('GET', `${API}/files/${file.id}?alt=media`)).arrayBuffer());
        fs.writeFileSync(path.join(store.filesDir, file.name), bytes);
        got++;
      }
      return got;
    },

    schedule() {
      setTimeout(() => backup(), 20000);
      setInterval(() => backup(), CHECK_EVERY_MS);
    },
  };
}

module.exports = { createDrive, ROOT_NAME };
