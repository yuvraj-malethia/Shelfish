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
//   REPORTS_OFF     "1" turns messages off at once (Shelfish then offers GitHub)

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
};

export async function handle(request, env, { fetch: send = globalThis.fetch, now = Date.now() } = {}) {
  const url = new URL(request.url);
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
  const post = (labels) => send(`${api(env)}/repos/${env.REPO}/issues`, {
    method: 'POST',
    headers: { ...headers(`token ${token}`), 'Content-Type': 'application/json' },
    body: JSON.stringify(labels ? { title, body, labels } : { title, body }),
  });
  let res = await post([report.kind, 'from-app']);
  if (res.status === 422) res = await post(null); // the label could not be used: post without it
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
