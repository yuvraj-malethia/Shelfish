// The counts part of the message service (server/report/worker.mjs: /count and
// the Monday summary), run here with a real SQLite database standing in for
// Cloudflare D1 and a fake GitHub. Nothing reaches Cloudflare or GitHub.
const { app } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { DatabaseSync } = require('node:sqlite');

app.setPath('userData', process.env.SHELF_TEST_DIR || app.getPath('temp'));
let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed += 1; console.log('PASS', name); }
  else { failed += 1; console.log('FAIL', name, String(detail).slice(0, 300)); }
};

// D1's way of asking (prepare -> bind -> run / all / first) on top of SQLite.
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) || null,
  });
  return { prepare: (sql) => statement(sql), raw: db };
}

(async () => {
  const w = await import(pathToFileURL(path.join(__dirname, '..', 'server', 'report', 'worker.mjs')).href);
  const { privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  const d1 = fakeD1();
  const env = {
    GITHUB_APP_ID: '12345', GITHUB_APP_KEY: privateKey, REPO: 'someone/inbox', GITHUB_API: 'https://gh.test',
    REPORTS: { get: async () => null, put: async () => {} },
    COUNTS: d1,
  };
  const issues = [];
  const github = async (url, opts = {}) => {
    const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.endsWith('/installation')) return json(200, { id: 7 });
    if (url.endsWith('/access_tokens')) return json(201, { token: 'tok' });
    if (url.endsWith('/issues')) { const b = JSON.parse(opts.body); issues.push(b); return json(201, { number: issues.length, html_url: `https://gh.test/i/${issues.length}` }); }
    return json(404, {});
  };

  const official = fs.readFileSync(path.join(__dirname, '..', 'src', 'counting', 'counting.js'), 'utf8');
  const address = official.match(/const ADDRESS = '([^']+)'/)[1];
  const send = (body, { at = Date.UTC(2026, 11, 15, 12), method = 'POST', where = '/count', headers = {} } = {}) => w.handle(
    new Request(`https://shelfish-reports.test${where}`, { method, body: method === 'POST' ? body : undefined, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', ...headers } }),
    env, { fetch: github, now: at },
  );
  const good = (over = {}) => JSON.stringify({ id: 'a1b2c3d4', version: '3.4.0', system: 'windows', shelf: '11-100', used: { home: 3, library: 2 }, ...over });

  check('the app sends to the /count address of this service', new URL(address).pathname === '/count');
  const appSide = require('../src/counts');
  check('the app and the service know the same parts (else good messages would be refused)', JSON.stringify(appSide.PARTS) === JSON.stringify(w.PARTS), `${appSide.PARTS} / ${w.PARTS}`);
  check('the app\'s shelf sizes are ones the service takes', [0, 5, 50, 500].every((n) => w.SIZES.includes(appSide.bucket(n))));
  let res = await send(good());
  check('a good message is taken (200)', res.status === 200, res.status);
  const rows = d1.raw.prepare('SELECT * FROM counts').all();
  check('it is stored as one row: day, id, version, system, shelf, parts', rows.length === 1 && rows[0].day === '2026-12-15' && rows[0].id === 'a1b2c3d4' && rows[0].used === '{"home":3,"library":2}', JSON.stringify(rows));
  check('no address is kept anywhere (not even a hash)', !JSON.stringify(d1.raw.prepare('SELECT * FROM counts').all()).includes('203.0.113.9')
    && Object.keys(rows[0]).join() === 'day,id,version,system,shelf,used');
  res = await send(good({ used: { home: 5 } }));
  const again = d1.raw.prepare('SELECT * FROM counts').all();
  check('the same device the same day replaces its row (never two)', res.status === 200 && again.length === 1 && again[0].used === '{"home":5}', JSON.stringify(again));

  const bad = [
    ['an extra field', good({ name: 'x' }).replace('}', '}')],
    ['a missing field', JSON.stringify({ id: 'a1b2c3d4', version: '3.4.0', system: 'windows', shelf: '0' })],
    ['an id that is not 8 hex characters', good({ id: 'yuvraj@x' })],
    ['a made-up system', good({ system: 'toaster' })],
    ['a made-up shelf size', good({ shelf: '42' })],
    ['a made-up part', good({ used: { secret: 1 } })],
    ['a part count that is not a whole number', good({ used: { home: 1.5 } })],
    ['a title hidden in the parts', good({ used: { home: 'Pride and Prejudice' } })],
    ['a bad version', good({ version: 'latest' })],
    ['not JSON', 'hello'],
    ['too long', good({ version: `1.0.0-${'a'.repeat(3000)}` })],
  ];
  for (const [what, body] of bad) {
    res = await send(body);
    check(`refused: ${what} (400/413)`, res.status === 400 || res.status === 413, res.status);
  }
  check('nothing refused was stored', d1.raw.prepare('SELECT COUNT(*) AS n FROM counts').get().n === 1);
  res = await send(good(), { method: 'GET' });
  check('GET /count is not a thing (404)', res.status === 404, res.status);
  env.COUNTS_OFF = '1';
  res = await send(good({ id: 'ffffffff' }));
  check('COUNTS_OFF = "1" stops taking counts (503)', res.status === 503, res.status);
  delete env.COUNTS_OFF;
  delete env.COUNTS;
  res = await send(good({ id: 'ffffffff' }));
  check('without the database it says off, and nothing breaks (503)', res.status === 503, res.status);
  env.COUNTS = d1;
  res = await send(JSON.stringify({ app: 'shelfish', kind: 'problem', version: '3.4.0', system: 'Windows', title: 'x', body: 'y' }), { where: '/report' });
  check('reports still work next to counts', res.status === 200 && issues.length === 1, res.status);
  issues.length = 0;

  // A week of counts (Monday 14 to Sunday 20 December 2026), one older device.
  const put = (day, id, used, extra = {}) => d1.raw.prepare('INSERT OR REPLACE INTO counts (day, id, version, system, shelf, used) VALUES (?, ?, ?, ?, ?, ?)')
    .run(day, id, extra.version || '3.4.0', extra.system || 'windows', extra.shelf || '11-100', JSON.stringify(used));
  d1.raw.exec('DELETE FROM counts');
  put('2026-12-01', '00000001', { home: 1 });
  put('2026-12-14', '00000001', { home: 2, library: 1 });
  put('2026-12-15', '00000001', { home: 1 }, { version: '3.4.1' });
  put('2026-12-15', '00000002', { shelf: 4, add: 2 }, { system: 'linux', shelf: '1-10' });
  put('2026-12-20', '00000003', { home: 1 }, { system: 'android', shelf: '0' });
  put('2026-12-21', '00000004', { home: 9 }); // the next week: not in this summary
  put('2026-08-01', '00000009', { home: 1 }); // older than 90 days on 21 December
  const s = await w.weeklySummary(env, { fetch: github, now: Date.UTC(2026, 11, 21, 6) });
  const body = issues[0]?.body || '';
  check('the Monday summary covers last Monday to Sunday', s.title === 'Counts: 2026-12-14 to 2026-12-20', s.title);
  check('it counts each device once: 3 devices, 2 new this week', s.devices === 3 && body.includes('**3** devices') && body.includes('(2 new this week)'), body.slice(0, 120));
  check('parts: opened in total and by how many devices', body.includes('| home | 4 | 2 |') && body.includes('| shelf | 4 | 1 |') && body.includes('| library | 1 | 1 |'), body);
  check('versions, systems and shelf sizes use each device\'s newest message', body.includes('| 3.4.1 | 1 |') && body.includes('| 3.4.0 | 2 |') && body.includes('| linux | 1 |') && body.includes('| android | 1 |'), body);
  check('the summary goes to the inbox with the label counts', issues.length === 1 && JSON.stringify(issues[0].labels) === '["counts"]');
  const left = d1.raw.prepare('SELECT id FROM counts ORDER BY day').all().map((r) => r.id);
  check('counts older than 90 days are deleted after the summary', !left.includes('00000009') && left.includes('00000001'), left.join());

  console.log(`${passed} passed, ${failed} failed`);
  app.exit(failed ? 1 : 0);
})().catch((err) => { console.log('FAIL crashed', err && err.stack); app.exit(1); });
