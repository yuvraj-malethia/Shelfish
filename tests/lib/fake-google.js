// A fake Google for tests: sign-in (OAuth), and Drive's files in memory, with
// the "version" number Drive counts up on every change. Several pretend
// devices can share it, like one Google account on many PCs.
// fakeGoogle() -> { url, files, calls, byName, set({ down }), close() }
// Files keep "appProperties" (Shelfish marks its locked files with them).
const http = require('http');

function fakeGoogle() {
  const files = new Map(); // id -> { id, name, parents, mimeType, body, trashed, version }
  const calls = { media: 0, uploads: 0, patches: 0, lists: 0 };
  const opts = { down: false };
  let nextId = 1;
  // Drive's modifiedTime, always moving on (two changes in one millisecond still differ).
  let clock = 0;
  const stamp = () => new Date((clock = Math.max(clock + 1, Date.now()))).toISOString();
  const add = (name, parent, mimeType, body = Buffer.alloc(0)) => {
    const file = { id: `f${nextId++}`, name, parents: [parent], mimeType, body, trashed: false, version: 1, modifiedTime: stamp() };
    files.set(file.id, file);
    return file;
  };
  const read = (req) => new Promise((resolve) => {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => resolve(Buffer.concat(parts)));
  });
  const matches = (file, q) => q.split(' and ').every((clause) => {
    let m;
    if ((m = clause.match(/^name = '(.*)'$/))) return file.name === m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    if ((m = clause.match(/^name contains '(.*)'$/))) return file.name.includes(m[1]);
    if ((m = clause.match(/^'(.*)' in parents$/))) return file.parents.includes(m[1]);
    if ((m = clause.match(/^mimeType = '(.*)'$/))) return file.mimeType === m[1];
    if (clause === 'trashed = false') return !file.trashed;
    throw new Error(`fake Drive can't read: ${clause}`);
  });
  const server = http.createServer(async (req, res) => {
    if (opts.down) return req.socket.destroy(); // like being offline
    if (opts.slow && req.method === 'POST') await new Promise((r) => setTimeout(r, opts.slow)); // a slow upload
    const url = new URL(req.url, 'http://x');
    const json = (data, status = 200) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    const body = await read(req);
    if (url.pathname === '/auth') {
      json({});
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.searchParams.set('code', 'the-code');
      back.searchParams.set('state', url.searchParams.get('state'));
      return fetch(back).catch(() => {});
    }
    if (url.pathname === '/token') {
      const form = new URLSearchParams(body.toString());
      if (form.get('grant_type') === 'authorization_code') return json({ access_token: 'access-1', refresh_token: 'fake-refresh-token', expires_in: 3600 });
      return json({ access_token: 'access-2', expires_in: 3600 });
    }
    if (url.pathname === '/revoke') return json({});
    if (!/^Bearer access-/.test(req.headers.authorization || '')) return json({ error: { message: 'no token' } }, 401);
    if (url.pathname === '/drive/v3/about') return json({ user: { emailAddress: 'reader@example.com' } });
    if (url.pathname === '/drive/v3/files' && req.method === 'GET') {
      calls.lists++;
      const q = url.searchParams.get('q');
      return json({ files: [...files.values()].filter((f) => matches(f, q)).map((f) => ({ id: f.id, name: f.name, size: String(f.body.length), version: String(f.version), modifiedTime: f.modifiedTime, ...(f.appProperties ? { appProperties: f.appProperties } : {}) })) });
    }
    if (url.pathname === '/drive/v3/files' && req.method === 'POST') {
      const meta = JSON.parse(body.toString());
      return json({ id: add(meta.name, meta.parents[0], meta.mimeType).id });
    }
    let m = url.pathname.match(/^\/drive\/v3\/files\/(\w+)$/);
    if (m && !files.has(m[1])) return json({ error: { message: 'not found' } }, 404);
    if (m && req.method === 'DELETE') {
      files.delete(m[1]);
      res.writeHead(204);
      return res.end();
    }
    if (m && req.method === 'GET' && url.searchParams.get('alt') === 'media') {
      calls.media++;
      res.writeHead(200);
      return res.end(files.get(m[1]).body);
    }
    if (m && req.method === 'GET') return json({ id: m[1], version: String(files.get(m[1]).version) });
    if (url.pathname === '/upload/drive/v3/files' && req.method === 'POST') {
      calls.uploads++;
      const boundary = req.headers['content-type'].split('boundary=')[1];
      const text = body.toString('latin1');
      const [, metaPart, dataPart] = text.split(`--${boundary}`);
      const meta = JSON.parse(metaPart.split('\r\n\r\n')[1]);
      const data = Buffer.from(dataPart.slice(dataPart.indexOf('\r\n\r\n') + 4, -2), 'latin1');
      const file = add(meta.name, meta.parents[0], 'file', data);
      if (opts.downAfter && opts.downAfter === meta.name) opts.down = true; // the internet goes right after this file
      if (meta.appProperties) file.appProperties = meta.appProperties;
      return json({ id: file.id });
    }
    m = url.pathname.match(/^\/upload\/drive\/v3\/files\/(\w+)$/);
    if (m && req.method === 'PATCH') {
      calls.patches++;
      const file = files.get(m[1]);
      file.body = body;
      file.version += 1;
      file.modifiedTime = stamp();
      return json({ id: m[1] });
    }
    json({ error: { message: `fake Google has no ${req.method} ${url.pathname}` } }, 404);
  });
  const port = 44000 + Math.floor(Math.random() * 2000);
  server.listen(port, '127.0.0.1');
  return {
    url: `http://127.0.0.1:${port}`,
    files,
    calls,
    byName: (name) => [...files.values()].find((f) => f.name === name),
    set: (changes) => Object.assign(opts, changes),
    close: () => server.close(),
  };
}

module.exports = { fakeGoogle };
