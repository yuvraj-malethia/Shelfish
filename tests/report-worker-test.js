// The report service (server/report/worker.mjs), run here against a fake
// GitHub with a made-up App key and a fake KV list. Nothing reaches GitHub.
const { app } = require('electron');
const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');

app.setPath('userData', process.env.SHELF_TEST_DIR || app.getPath('temp'));
let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed += 1; console.log('PASS', name); }
  else { failed += 1; console.log('FAIL', name, String(detail).slice(0, 300)); }
};

(async () => {
  const w = await import(pathToFileURL(path.join(__dirname, '..', 'server', 'report', 'worker.mjs')).href);

  // A made-up GitHub App key, in GitHub's own format (PKCS#1).
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });

  const kv = new Map();
  const env = {
    GITHUB_APP_ID: '12345', GITHUB_APP_KEY: privateKey, REPO: 'someone/Shelfish', GITHUB_API: 'https://gh.test',
    REPORTS: { get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); } },
  };

  // The fake GitHub: checks the App's signed note, hands out a key, keeps issues.
  const issues = [];
  let down = false;
  let labelOk = true;
  const jwtOk = (auth) => {
    const [h, p, s] = String(auth).replace(/^Bearer /, '').split('.');
    const verify = crypto.createVerify('RSA-SHA256');
    verify.update(`${h}.${p}`);
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    return verify.verify(publicKey, Buffer.from(s, 'base64url')) && payload.iss === '12345' && payload.exp - payload.iat <= 600;
  };
  const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  const fakeGitHub = async (url, init = {}) => {
    if (down) throw new TypeError('network down');
    const u = new URL(url);
    const auth = (init.headers || {}).Authorization;
    if (u.pathname === '/repos/someone/Shelfish/installation') return jwtOk(auth) ? json(200, { id: 77 }) : json(401, {});
    if (u.pathname === '/app/installations/77/access_tokens') return jwtOk(auth) ? json(201, { token: 'inst-key' }) : json(401, {});
    if (u.pathname === '/repos/someone/Shelfish/issues') {
      if (auth !== 'token inst-key') return json(401, {});
      const body = JSON.parse(init.body);
      if (body.labels && !labelOk) return json(422, {});
      issues.push(body);
      return json(201, { number: 11 + issues.length, html_url: `https://github.com/someone/Shelfish/issues/${11 + issues.length}` });
    }
    return json(404, {});
  };

  const report = (extra = {}) => ({
    app: 'shelfish', version: '3.3.1', system: 'Windows 10.0.26300 (x64)',
    title: 'The + button does nothing', body: 'I press + on Berserk.\nNothing happens. cc @someone',
    ...extra,
  });
  const send = (data, { ip = '1.2.3.4', method = 'POST', where = '/report', raw } = {}) => w.handle(
    new Request(`https://reports.test${where}`, { method, headers: { 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' }, body: method === 'POST' ? (raw ?? JSON.stringify(data)) : undefined }),
    env, { fetch: fakeGitHub, now: Date.parse('2026-12-21T10:00:00Z') });

  // 1. A good report becomes an issue.
  let res = await send(report({ email: 'me@example.com', log: 'Shelfish 3.3.1\n2026-12-21 ERROR [window] boom' }));
  let out = await res.json();
  check('a good report becomes a GitHub issue and its number comes back', res.status === 200 && out.number === 12 && /issues\/12$/.test(out.url), JSON.stringify(out));
  const issue = issues[0] || {};
  check('the issue has the title and the person\'s words, quoted', issue.title === 'The + button does nothing' && issue.body.includes('> I press + on Berserk.') && issue.body.includes('> Nothing happens.'));
  check('it says the version and the system', issue.body.includes('**Shelfish 3.3.1** on Windows 10.0.26300 (x64)'));
  check('the error log is folded away in the issue', issue.body.includes('<details><summary>Error log</summary>') && issue.body.includes('ERROR [window] boom'));
  check('a report with no kind (an older Shelfish) is a problem: labels problem + from-app', JSON.stringify(issue.labels) === '["problem","from-app"]' && issue.body.includes('### What happened'));
  check('the email is in the private issue, as code (so it can be answered)', issue.body.includes('**Answer to:** `me@example.com`'));
  check('...and is NOT kept anywhere else (no email list in Cloudflare)', ![...kv.keys()].some((k) => k.startsWith('email:')) && ![...kv.values()].some((v) => String(v).includes('me@example.com')));
  check('no wording about public pages or answering on GitHub', !/answer here|follow it|public/i.test(issue.body));
  check('an @name in the words can\'t notify anyone on GitHub', !/@someone/.test(issue.body) && issue.body.includes('@\u200bsomeone'));
  check('the connection\'s address is not stored, only a hash', ![...kv.keys(), ...kv.values()].some((v) => String(v).includes('1.2.3.4')));

  // 2. Without an email or log.
  res = await send(report({ title: 'Second' }));
  check('a report with no email and no log works too', res.status === 200 && !issues[1].body.includes('<details>') && issues[1].body.includes('No email left, so no answer is expected'));

  // 3. Refused reports.
  const refused = async (label, data, opts) => { const r = await send(data, opts); check(label, r.status >= 400 && r.status < 500, r.status); };
  await refused('no title is refused', report({ title: '   ' }));
  await refused('no words is refused', report({ body: '' }));
  await refused('a title over 120 characters is refused', report({ title: 'x'.repeat(121) }));
  await refused('words over 4,000 characters are refused', report({ body: 'x'.repeat(4001) }));
  await refused('a log over 8,000 characters is refused', report({ log: 'x'.repeat(8001) }));
  await refused('a wrong email is refused', report({ email: 'not an email' }));
  await refused('something that isn\'t from Shelfish is refused', report({ app: 'other' }));
  await refused('a strange version is refused', report({ version: '3.3; drop' }));
  await refused('a request that isn\'t JSON is refused', null, { raw: 'hello' });
  await refused('a huge request is refused before it is read', null, { raw: 'x'.repeat(30000) });
  await refused('GET is not answered', null, { method: 'GET' });
  await refused('another path is not answered', report(), { where: '/other' });
  await refused('a made-up kind is refused (nobody can invent labels)', report({ kind: 'bug' }));
  await refused('a kind that is not a word is refused', report({ kind: ['idea'] }));
  check('none of those made an issue', issues.length === 2);

  // 3b. Each kind gets its own label and heading (other connections, so the limit isn't touched).
  for (const [kind, heading, ip] of [['problem', 'What happened', '7.7.7.1'], ['idea', 'The idea', '7.7.7.2'], ['feedback', 'What they think', '7.7.7.3']]) {
    res = await send(report({ kind, title: `Kind ${kind}` }), { ip });
    const it = issues.at(-1) || {};
    check(`kind "${kind}": labels ${kind} + from-app, heading "${heading}"`, res.status === 200 && it.title === `Kind ${kind}` && JSON.stringify(it.labels) === JSON.stringify([kind, 'from-app']) && it.body.includes(`### ${heading}`), JSON.stringify(it.labels));
  }
  issues.splice(2);

  // 4. Five a day per connection.
  for (let i = 0; i < 3; i++) await send(report({ title: `More ${i}` }), { ip: '1.2.3.4' });
  res = await send(report({ title: 'Sixth' }), { ip: '1.2.3.4' });
  check('the sixth report of the day from one connection is refused (limit)', res.status === 429 && (await res.json()).error === 'limit');
  res = await send(report({ title: 'Other person' }), { ip: '5.6.7.8' });
  check('...another connection can still send', res.status === 200);

  // 5. GitHub down, label missing, switched off.
  down = true;
  res = await send(report(), { ip: '9.9.9.9' });
  check('GitHub unreachable: answers busy, nothing is lost silently', res.status === 502 && (await res.json()).error === 'busy');
  down = false;
  labelOk = false;
  res = await send(report({ title: 'No label' }), { ip: '9.9.9.8' });
  check('if the label can\'t be used, the issue is posted without it', res.status === 200 && issues.at(-1).title === 'No label' && !issues.at(-1).labels);
  labelOk = true;
  env.REPORTS_OFF = '1';
  res = await send(report(), { ip: '9.9.9.7' });
  check('the off switch turns reports off', res.status === 503 && (await res.json()).error === 'off');
  delete env.REPORTS_OFF;

  // A web page (the phone's web app) may send only from an address on the list.
  const page = (method, origin, ip) => w.handle(new Request('https://reports.test/report', { method, headers: { 'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': ip }, ...(method === 'POST' ? { body: JSON.stringify(report({ title: 'From a page' })) } : {}) }), env, { fetch: fakeGitHub });
  const allowed = (r) => r.headers.get('Access-Control-Allow-Origin');
  res = await page('OPTIONS', 'https://phone.test', '9.9.9.1');
  check('with no list, a web page is told no, as before', res.status === 404 && !allowed(res));
  env.APP_ORIGINS = 'https://phone.test https://localhost';
  res = await page('OPTIONS', 'https://phone.test', '9.9.9.1');
  check('a page on the list may ask', res.status === 204 && allowed(res) === 'https://phone.test' && res.headers.get('Access-Control-Allow-Headers') === 'Content-Type');
  res = await page('POST', 'https://phone.test', '9.9.9.1');
  check('its message arrives and it can read the answer', res.status === 200 && allowed(res) === 'https://phone.test' && issues.at(-1).title === 'From a page');
  for (let k = 0; k < 4; k += 1) await page('POST', 'https://phone.test', '9.9.9.1');
  res = await page('POST', 'https://phone.test', '9.9.9.1');
  check('the daily limit counts for pages too, and they can read it', res.status === 429 && allowed(res) === 'https://phone.test');
  res = await page('OPTIONS', 'https://phone.test.evil.example', '9.9.9.2');
  check('any other page is still told no', res.status === 404 && !allowed(res));
  delete env.APP_ORIGINS;

  // 6. A wrong key gets nowhere.
  const { privateKey: other } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  env.GITHUB_APP_KEY = other;
  const before = issues.length;
  res = await send(report(), { ip: '9.9.9.6' });
  check('with a key that isn\'t the App\'s, GitHub says no and nothing is posted', res.status === 502 && issues.length === before);
  // PKCS#8 keys work too (in case GitHub ever hands those out).
  env.GITHUB_APP_KEY = crypto.createPrivateKey(privateKey).export({ type: 'pkcs8', format: 'pem' });
  res = await send(report({ title: 'PKCS8' }), { ip: '9.9.9.5' });
  check('a key in the other format (PKCS#8) works too', res.status === 200);
})().catch((err) => check('the test crashed', false, err.stack)).finally(() => {
  console.log(`${passed} passed, ${failed} failed`);
  app.exit(failed ? 1 : 0);
});
