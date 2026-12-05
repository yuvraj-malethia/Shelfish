// Google Drive backup, without Google Drive for Desktop: Shelf signs in to your
// Google account itself (the normal "Sign in with Google" page in your
// browser) and uploads a copy every day, plus whenever you press Back up now.
//
// Google needs every app that uploads to Drive to have its own OAuth client
// (type "Desktop app", free, made once in Google Cloud Console). The
// permission is drive.file: Shelf only sees files it created itself, nothing
// else in your Drive.
//
// In your Drive: "Shelf Bookmark backups/shelf-YYYY-MM-DD.json" (newest 30 kept) and
// "Shelf Bookmark backups/files/" (covers, screenshots, PDFs; each uploaded once).
// Offline: it tries again an hour later. Uses only Node's fetch and http.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { shell, safeStorage } = require('electron');

// SHELF_GOOGLE_FAKE points everything at a fake Google server in tests (and
// then the sign-in page is fetched directly instead of opened in your browser).
const FAKE = process.env.SHELF_GOOGLE_FAKE || '';
const AUTH = FAKE ? `${FAKE}/auth` : 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = FAKE ? `${FAKE}/token` : 'https://oauth2.googleapis.com/token';
const REVOKE = FAKE ? `${FAKE}/revoke` : 'https://oauth2.googleapis.com/revoke';
const API = FAKE ? `${FAKE}/drive/v3` : 'https://www.googleapis.com/drive/v3';
const UPLOAD = FAKE ? `${FAKE}/upload/drive/v3` : 'https://www.googleapis.com/upload/drive/v3';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder';
const KEEP_DAYS = 30;
const CHECK_EVERY_MS = 60 * 60 * 1000;
const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000;
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf' };

function createDrive(store) {
  let access = { token: '', expires: 0 };
  let running = false;
  const settings = () => store.getAll().settings.gdrive;
  const update = (changes) => store.setSetting('gdrive', { ...settings(), ...changes });

  // The sign-in is encrypted with Windows' own protection (safeStorage), so a
  // copy of shelf.json on another PC can't reach your Drive.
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
    if (!res.ok) throw new Error(body.error_description || body.error || `Google answered ${res.status}`);
    return body;
  }

  // Opens Google's sign-in page and waits for it to send the browser back to a
  // one-time address on this PC (http://127.0.0.1:<random port>).
  function waitForCode(clientId, challenge, state) {
    return new Promise((resolve, reject) => {
      let redirect = '';
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/') {
          res.writeHead(404);
          return res.end();
        }
        const code = url.searchParams.get('state') === state && url.searchParams.get('code');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><title>Shelf</title><body style="font:20px system-ui;display:grid;place-items:center;height:90vh">
          ${code ? 'Shelfish is connected to Google Drive. You can close this tab.' : 'Sign-in was cancelled. Close this tab and try again in Shelfish.'}</body>`);
        clearTimeout(timer);
        server.close();
        if (code) resolve({ code, redirect });
        else reject(new Error(url.searchParams.get('error') === 'access_denied' ? 'You cancelled the sign-in.' : 'Sign-in did not finish.'));
      });
      const timer = setTimeout(() => {
        server.close();
        reject(new Error('Sign-in timed out. Try again.'));
      }, SIGN_IN_TIMEOUT_MS);
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}`;
        const params = new URLSearchParams({
          client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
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
    const tokens = await postForm(TOKEN, {
      client_id: s.clientId, client_secret: await unseal(s.clientSecret), refresh_token: await unseal(s.refresh), grant_type: 'refresh_token',
    }).catch((err) => {
      throw new Error(/invalid_grant|expired|revoked/i.test(err.message) ? 'Google sign-in expired. Sign in again in Settings.' : err.message);
    });
    access = { token: tokens.access_token, expires: Date.now() + (tokens.expires_in - 60) * 1000 };
    return access.token;
  }

  async function api(method, url, { json, body, type } = {}, retry = true) {
    const res = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${await accessToken()}`,
        ...(json ? { 'content-type': 'application/json' } : type ? { 'content-type': type } : {}),
      },
      body: json ? JSON.stringify(json) : body,
      signal: AbortSignal.timeout(60000),
    });
    if (res.status === 401 && retry) {
      access = { token: '', expires: 0 };
      return api(method, url, { json, body, type }, false);
    }
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error?.message || `Drive answered ${res.status}`);
    return data;
  }

  // Shelf only sees what it created, so these lookups never find your own files.
  async function find(name, parentId, mimeType) {
    const q = [`name = '${name.replace(/'/g, "\\'")}'`, `'${parentId}' in parents`, 'trashed = false'];
    if (mimeType) q.push(`mimeType = '${mimeType}'`);
    const list = await api('GET', `${API}/files?q=${encodeURIComponent(q.join(' and '))}&fields=files(id)&pageSize=1`);
    return list.files[0]?.id || '';
  }

  async function folder(name, parentId = 'root') {
    return (await find(name, parentId, FOLDER))
      || (await api('POST', `${API}/files?fields=id`, { json: { name, mimeType: FOLDER, parents: [parentId] } })).id;
  }

  // Creates the file, or replaces its contents if it's already there (today's copy).
  async function upload(name, bytes, type, parentId, checkExisting) {
    const existing = checkExisting ? await find(name, parentId) : '';
    if (existing) return api('PATCH', `${UPLOAD}/files/${existing}?uploadType=media`, { body: bytes, type });
    const boundary = `shelf${crypto.randomBytes(8).toString('hex')}`;
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parentId] })}\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`),
      bytes,
      Buffer.from(`\r\n--${boundary}--`),
    ]);
    return api('POST', `${UPLOAD}/files?uploadType=multipart&fields=id`, { body, type: `multipart/related; boundary=${boundary}` });
  }

  async function backup(force = false) {
    const s = settings();
    if (!s.refresh || running || (!force && s.last === today())) return status();
    running = true;
    try {
      // Keeps its old name: a sign-in only sees folders it made itself.
      const root = await folder('Shelf Bookmark backups');
      const filesFolder = await folder('files', root);
      await upload(`shelf-${today()}.json`, fs.readFileSync(store.file), 'application/json', root, true);
      const uploaded = new Set(settings().uploaded);
      for (const name of fs.readdirSync(store.filesDir)) {
        if (uploaded.has(name)) continue;
        await upload(name, fs.readFileSync(path.join(store.filesDir, name)), TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream', filesFolder, false);
        uploaded.add(name);
        update({ uploaded: [...uploaded] }); // remember as we go, so a cut-off upload resumes
      }
      const q = `'${root}' in parents and name contains 'shelf-' and trashed = false`;
      const list = await api('GET', `${API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=200`);
      const old = list.files.filter((f) => /^shelf-\d{4}-\d{2}-\d{2}\.json$/.test(f.name))
        .sort((a, b) => b.name.localeCompare(a.name)).slice(KEEP_DAYS);
      for (const f of old) await api('DELETE', `${API}/files/${f.id}`);
      update({ last: today(), lastAt: new Date().toISOString(), error: '' });
    } catch (err) {
      update({ error: /fetch failed|ENOTFOUND|timeout|aborted/i.test(err.message) ? 'No internet. Trying again within the hour.' : err.message });
    } finally {
      running = false;
    }
    return status();
  }

  function status() {
    const s = settings();
    return {
      connected: Boolean(s.refresh), email: s.email, lastAt: s.lastAt, error: s.error, clientId: s.clientId,
      expired: /expired/i.test(s.error), // Google signed Shelf out; "Sign in again" fixes it
    };
  }

  async function signIn(clientId, clientSecret) {
    const id = String(clientId || '').trim();
    const secret = String(clientSecret || '').trim();
    if (!id.endsWith('.apps.googleusercontent.com') || !secret) throw new Error('Paste both the Client ID (ends in .apps.googleusercontent.com) and the Client secret.');
    const before = settings();
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const { code, redirect } = await waitForCode(id, challenge, crypto.randomBytes(16).toString('hex'));
    const tokens = await postForm(TOKEN, {
      client_id: id, client_secret: secret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect,
    });
    if (!tokens.refresh_token) throw new Error('Google did not allow offline access. Try signing in again.');
    update({ clientId: id, clientSecret: await seal(secret), refresh: await seal(tokens.refresh_token), error: '' });
    access = { token: tokens.access_token, expires: Date.now() + (tokens.expires_in - 60) * 1000 };
    const about = await api('GET', `${API}/about?fields=user(emailAddress)`);
    const email = about.user?.emailAddress || '';
    // Signing back in to the same account with the same key: the files already
    // in Drive stay counted, so nothing is uploaded twice.
    const same = id === before.clientId && email && email === before.email;
    update({ email, ...(same ? {} : { uploaded: [], last: '', lastAt: '' }) });
    return backup(true);
  }

  return {
    backup,
    status,
    signIn,

    // Signs in again with the key saved last time (after Google's 7-day sign-out).
    async reconnect() {
      const s = settings();
      if (!s.clientId || !s.clientSecret) throw new Error('Paste the Client ID and secret again, then Sign in with Google.');
      return signIn(s.clientId, await unseal(s.clientSecret));
    },

    async disconnect() {
      const s = settings();
      if (s.refresh) await postForm(REVOKE, { token: await unseal(s.refresh) }).catch(() => {});
      access = { token: '', expires: 0 };
      update({ clientSecret: '', refresh: '', email: '', uploaded: [], last: '', lastAt: '', error: '' });
      return status();
    },

    schedule() {
      setTimeout(() => backup(), 20000);
      setInterval(() => backup(), CHECK_EVERY_MS);
    },
  };
}

module.exports = { createDrive };
