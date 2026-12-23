// Shelfish message service: a small Cloudflare Worker (free plan).
//
// Report a problem, Suggest an idea and Tell us what you think inside
// Shelfish send what the person wrote here. This checks it, keeps spam out
// (a few messages a day per connection, size limits, an off switch) and posts
// it as an issue in a PRIVATE repository (the inbox) through the GitHub App
// "Shelfish Reports". The App's key is a Cloudflare secret: it is never in
// the Shelfish app, where anyone could pull it out.
//
// The inbox is private, so an email left for an answer is written into the
// issue. Only the repository's owner can read it.
//
// Settings (Cloudflare variables and secrets, see README.md here):
//   GITHUB_APP_ID   the App's number (not secret)
//   GITHUB_APP_KEY  the App's private key, the whole .pem file (secret)
//   REPO            owner/name of the private inbox repository
//   REPORTS         a KV namespace: the daily counts (a one-way hash, 2 days)
//   APP_ORIGINS     web addresses whose pages may send messages (the phone's web
//                   app), separated by spaces. Empty = none, as before; the PC app
//                   isn't a web page and doesn't need it.
//   REPORTS_OFF     "1" turns messages off at once (Shelfish then offers GitHub)
//   COUNTS          a D1 database: the anonymous daily counts (see "Counts" below)
//   COUNTS_OFF      "1" stops taking counts at once (Shelfish just tries again later)

export const LIMIT_PER_DAY = 5;
export const MAX = { title: 120, body: 4000, email: 200, log: 8000, system: 120, request: 24000 };
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
// What kind of message it is. Each one is also the label on the issue, so the
// inbox can be sorted. A message without a kind (an older Shelfish) is a problem.
export const KINDS = ['problem', 'idea', 'feedback'];
const HEADINGS = { problem: 'What happened', idea: 'The idea', feedback: 'What they think' };

export default {
  fetch: (request, env) => handle(request, env),
  // Every Monday (a Cron Trigger in the Worker's settings): last week's totals
  // become one issue in the inbox, and counts older than 90 days are deleted.
  scheduled: (_event, env, ctx) => ctx.waitUntil(weeklySummary(env).catch((err) => console.log('summary failed:', String(err && err.message || err)))),
};

export async function handle(request, env, options) {
  // A browser lets a page talk to another address only if that address says
  // so. The browser asks first (OPTIONS), and needs the yes on the answer too.
  const origin = request.headers.get('Origin') || '';
  const known = origin && String(env.APP_ORIGINS || '').split(/[\s,]+/).includes(origin);
  if (!known) return answer(request, env, options);
  const allow = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...allow, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
  }
  const res = await answer(request, env, options);
  for (const [k, v] of Object.entries(allow)) res.headers.set(k, v);
  return res;
}

async function answer(request, env, { fetch: send = globalThis.fetch, now = Date.now() } = {}) {
  const url = new URL(request.url);
  if (request.method === 'POST' && url.pathname === '/count') return takeCount(request, env, now);
  if (request.method !== 'POST' || url.pathname !== '/report') return reply(404, { error: 'not-found' });
  if (env.REPORTS_OFF === '1') return reply(503, { error: 'off' });

  const size = Number(request.headers.get('content-length') || 0);
  if (size > MAX.request) return reply(413, { error: 'too-big' });
  let raw;
  try {
    raw = await request.text();
    if (raw.length > MAX.request) return reply(413, { error: 'too-big' });
  } catch {
    return reply(400, { error: 'bad' });
  }
  const report = check(raw);
  if (!report) return reply(400, { error: 'bad' });

  // A few reports a day per connection. The address itself is never kept:
  // only a one-way hash of it and the day, which disappears after two days.
  const day = new Date(now).toISOString().slice(0, 10);
  const who = await sha256(`${request.headers.get('CF-Connecting-IP') || 'unknown'}|${day}`);
  const countKey = `count:${who}`;
  const count = Number((await env.REPORTS.get(countKey)) || 0);
  if (count >= LIMIT_PER_DAY) return reply(429, { error: 'limit' });
  await env.REPORTS.put(countKey, String(count + 1), { expirationTtl: 2 * 24 * 3600 });

  let issue;
  try {
    const token = await installationToken(env, send, now);
    issue = await createIssue(env, send, token, report);
  } catch (err) {
    console.log('report failed:', String(err && err.message || err));
    return reply(502, { error: 'busy' });
  }
  return reply(200, { number: issue.number, url: issue.html_url });
}

// The report as Shelfish sends it: { app, kind?, version, system, title, body, email?, log? }.
// Anything else, or too long, is refused.
export function check(raw) {
  let d;
  try { d = JSON.parse(raw); } catch { return null; }
  if (!d || typeof d !== 'object' || d.app !== 'shelfish') return null;
  const kind = d.kind === undefined ? 'problem' : d.kind;
  if (!KINDS.includes(kind)) return null;
  const text = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '');
  const title = text(d.title).replace(/\s+/g, ' ');
  const body = text(d.body);
  const system = text(d.system).replace(/\s+/g, ' ');
  const email = text(d.email);
  const log = text(d.log);
  if (!title || title.length > MAX.title) return null;
  if (!body || body.length > MAX.body) return null;
  if (!VERSION.test(String(d.version || ''))) return null;
  if (system.length > MAX.system) return null;
  if (email && (email.length > MAX.email || !EMAIL.test(email))) return null;
  if (log.length > MAX.log) return null;
  return { kind, title, body, version: d.version, system, email, log };
}

// What the issue says. People's words are quoted, and an @name in them can't
// notify anyone on GitHub. The inbox repository is private, so an email left
// for an answer is written in the issue (as code, so it can't notify anyone).
export function issueText(r) {
  const quiet = (s) => s.replace(/@(?=[A-Za-z0-9-])/g, '@\u200b');
  const quote = (s) => quiet(s).split('\n').map((l) => `> ${l}`).join('\n');
  const parts = [
    `**Shelfish ${r.version}**${r.system ? ` on ${quiet(r.system)}` : ''}`,
    '',
    `### ${HEADINGS[r.kind] || HEADINGS.problem}`,
    '',
    quote(r.body),
  ];
  if (r.log) {
    parts.push('', '<details><summary>Error log</summary>', '', '```text', quiet(r.log).replace(/```/g, "'''"), '```', '', '</details>');
  }
  parts.push('', r.email ? `**Answer to:** \`${r.email.replace(/`/g, '')}\`` : '_No email left, so no answer is expected._', '', '_Sent from inside Shelfish._');
  return { title: quiet(r.title), body: parts.join('\n') };
}

// --- Counts --------------------------------------------------------------------------
// Once a day each Shelfish with counting on sends (src/counting/counting.js):
//   { id, version, system, shelf, used }
// id is a random number made on that device, not linked to anyone. The address
// it came from is never kept: not even a hash (no limit per connection is
// needed, because one device has one row a day and a new message replaces it).
// Only exact, small messages are kept; anything else is refused.
export const PARTS = ['home', 'books', 'library', 'gallery', 'shelf', 'log', 'book', 'add', 'edit', 'search', 'import', 'backups'];
export const SYSTEMS = ['windows', 'linux', 'android', 'mac'];
export const SIZES = ['0', '1-10', '11-100', '100+'];
const COUNT_KEYS = '["id","version","system","shelf","used"]';
const COUNT_MAX = 2000; // characters; a real message is about 200
const KEEP_DAYS = 90;

export function checkCount(raw) {
  if (typeof raw !== 'string' || raw.length > COUNT_MAX) return null;
  let d;
  try { d = JSON.parse(raw); } catch { return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d) || JSON.stringify(Object.keys(d)) !== COUNT_KEYS) return null;
  if (typeof d.id !== 'string' || !/^[0-9a-f]{8}$/.test(d.id)) return null;
  if (typeof d.version !== 'string' || !VERSION.test(d.version) || d.version.length > 40) return null;
  if (!SYSTEMS.includes(d.system) || !SIZES.includes(d.shelf)) return null;
  if (!d.used || typeof d.used !== 'object' || Array.isArray(d.used)) return null;
  const used = {};
  for (const [part, n] of Object.entries(d.used)) {
    if (!PARTS.includes(part) || !Number.isInteger(n) || n < 1 || n > 100000) return null;
    used[part] = n;
  }
  return { id: d.id, version: d.version, system: d.system, shelf: d.shelf, used };
}

let tableReady = false;
async function countsTable(db) {
  if (tableReady) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS counts (
    day TEXT NOT NULL, id TEXT NOT NULL, version TEXT NOT NULL, system TEXT NOT NULL,
    shelf TEXT NOT NULL, used TEXT NOT NULL, PRIMARY KEY (day, id))`).run();
  tableReady = true;
}

async function takeCount(request, env, now) {
  if (env.COUNTS_OFF === '1' || !env.COUNTS) return reply(503, { error: 'off' });
  if (Number(request.headers.get('content-length') || 0) > COUNT_MAX) return reply(413, { error: 'too-big' });
  let raw;
  try { raw = await request.text(); } catch { return reply(400, { error: 'bad' }); }
  const c = checkCount(raw);
  if (!c) return reply(400, { error: 'bad' });
  const day = new Date(now).toISOString().slice(0, 10);
  try {
    await countsTable(env.COUNTS);
    await env.COUNTS.prepare(`INSERT INTO counts (day, id, version, system, shelf, used) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (day, id) DO UPDATE SET version = excluded.version, system = excluded.system, shelf = excluded.shelf, used = excluded.used`)
      .bind(day, c.id, c.version, c.system, c.shelf, JSON.stringify(c.used)).run();
  } catch (err) {
    console.log('count failed:', String(err && err.message || err));
    return reply(502, { error: 'busy' });
  }
  return reply(200, { ok: true });
}

// Last week (Monday to Sunday) in plain numbers, as one issue in the inbox.
export async function summaryText(db, now = Date.now()) {
  const today = new Date(now);
  const daysSinceMonday = (today.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - daysSinceMonday - 7));
  const dayOf = (d) => d.toISOString().slice(0, 10);
  const from = dayOf(monday);
  const to = dayOf(new Date(monday.getTime() + 6 * 86400000));
  await countsTable(db);
  const rows = (await db.prepare('SELECT day, id, version, system, shelf, used FROM counts WHERE day >= ? AND day <= ?').bind(from, to).all()).results || [];
  const before = new Set(((await db.prepare('SELECT DISTINCT id FROM counts WHERE day < ?').bind(from).all()).results || []).map((r) => r.id));
  const people = new Set(rows.map((r) => r.id));
  const fresh = [...people].filter((id) => !before.has(id)).length;
  // Each device counted once per question, from its newest message that week.
  const newest = new Map();
  for (const r of rows) if (!newest.has(r.id) || newest.get(r.id).day < r.day) newest.set(r.id, r);
  const tally = (key) => {
    const m = new Map();
    for (const r of newest.values()) m.set(r[key], (m.get(r[key]) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const perDay = new Map();
  const parts = new Map();
  for (const r of rows) {
    perDay.set(r.day, (perDay.get(r.day) || 0) + 1);
    let used = {};
    try { used = JSON.parse(r.used); } catch { /* skipped */ }
    for (const [part, n] of Object.entries(used)) {
      const p = parts.get(part) || { opens: 0, ids: new Set() };
      p.opens += n;
      p.ids.add(r.id);
      parts.set(part, p);
    }
  }
  const table = (head, list) => [`| ${head.join(' | ')} |`, `|${head.map(() => ' --- ').join('|')}|`, ...list.map((row) => `| ${row.join(' | ')} |`)].join('\n');
  const lines = [
    `**${people.size}** ${people.size === 1 ? 'device' : 'devices'} used Shelfish with counting on (${fresh} new this week).`,
    '',
    '### Each day',
    table(['Day', 'Devices'], [...perDay].sort().map(([d, n]) => [d, n])),
    '',
    '### Which parts were opened',
    table(['Part', 'Opened', 'By devices'], [...parts].sort((a, b) => b[1].ids.size - a[1].ids.size || b[1].opens - a[1].opens).map(([p, v]) => [p, v.opens, v.ids.size])),
    '',
    '### Versions',
    table(['Version', 'Devices'], tally('version')),
    '',
    '### Systems',
    table(['System', 'Devices'], tally('system')),
    '',
    '### Shelf size',
    table(['Things saved', 'Devices'], tally('shelf')),
    '',
    `_Counts are kept ${KEEP_DAYS} days, then deleted. No names, addresses or shelf contents are ever received._`,
  ];
  return { title: `Counts: ${from} to ${to}`, body: lines.join('\n'), from, to, devices: people.size };
}

export async function weeklySummary(env, { fetch: send = globalThis.fetch, now = Date.now() } = {}) {
  if (!env.COUNTS) return null;
  const s = await summaryText(env.COUNTS, now);
  const token = await installationToken(env, send, now);
  const res = await postIssue(env, send, token, s.title, s.body, ['counts']);
  const oldest = new Date(now - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  await env.COUNTS.prepare('DELETE FROM counts WHERE day < ?').bind(oldest).run();
  return { ...s, number: res.number };
}

// --- GitHub ------------------------------------------------------------------------
const api = (env) => env.GITHUB_API || 'https://api.github.com';
const headers = (auth) => ({
  Authorization: auth,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'shelfish-reports',
});

// The App proves who it is with a short-lived signed note (a JWT), then gets a
// one-hour key for the repository it is installed on.
async function installationToken(env, send, now) {
  const jwt = await appJwt(env.GITHUB_APP_ID, env.GITHUB_APP_KEY, now);
  const where = await send(`${api(env)}/repos/${env.REPO}/installation`, { headers: headers(`Bearer ${jwt}`) });
  if (!where.ok) throw new Error(`installation ${where.status}`);
  const { id } = await where.json();
  const res = await send(`${api(env)}/app/installations/${id}/access_tokens`, { method: 'POST', headers: headers(`Bearer ${jwt}`) });
  if (!res.ok) throw new Error(`token ${res.status}`);
  return (await res.json()).token;
}

async function createIssue(env, send, token, report) {
  const { title, body } = issueText(report);
  return postIssue(env, send, token, title, body, [report.kind, 'from-app']);
}

async function postIssue(env, send, token, title, body, labels) {
  const post = (withLabels) => send(`${api(env)}/repos/${env.REPO}/issues`, {
    method: 'POST',
    headers: { ...headers(`token ${token}`), 'Content-Type': 'application/json' },
    body: JSON.stringify(withLabels ? { title, body, labels } : { title, body }),
  });
  let res = await post(true);
  if (res.status === 422) res = await post(false); // the label could not be used: post without it
  if (!res.ok) throw new Error(`issue ${res.status}`);
  const issue = await res.json();
  return { number: issue.number, html_url: issue.html_url };
}

export async function appJwt(appId, pem, now = Date.now()) {
  const enc = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));
  const iat = Math.floor(now / 1000) - 60;
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iat, exp: iat + 540, iss: String(appId) })}`;
  const key = await crypto.subtle.importKey('pkcs8', pkcs8(pem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64url(new Uint8Array(sig))}`;
}

// GitHub gives the key as "BEGIN RSA PRIVATE KEY" (PKCS#1); the Web Crypto
// API reads only PKCS#8, so the PKCS#1 key is wrapped in the PKCS#8 envelope.
function pkcs8(pem) {
  const der = Uint8Array.from(atob(String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  if (!/BEGIN RSA PRIVATE KEY/.test(pem)) return der;
  const len = (n) => (n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255]);
  const algorithm = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octet = [0x04, ...len(der.length), ...der];
  const inner = [0x02, 0x01, 0x00, ...algorithm, ...octet];
  return new Uint8Array([0x30, ...len(inner.length), ...inner]);
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function reply(status, data) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
