// Is there a newer Shelfish? Asks GitHub for the newest release of the repo
// named in package.json (build.publish). Nothing is downloaded or installed by
// itself: Shelfish says a new version is out. On Windows, Update now
// (downloadUpdate) fetches the release's installer, checks it against the
// sha512 in the release's latest.yml, and main.js runs it; elsewhere Download
// opens the release page. SHELF_UPDATE_API stands in for GitHub in tests.
const { net } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const pkg = require('../package.json');

// The GitHub repo to ask. electron-builder leaves "build" out of the
// package.json inside the installed app, so the installed app reads the
// "repository" address (kept); "build.publish" is only a fallback when run
// from source. (3.0.0 to 3.1.2 read only build.publish, so their update check
// always said "No release page is set up".)
function repoOf(p) {
  const url = String((p.repository && p.repository.url) || p.repository || '');
  const m = url.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  if (m) return { owner: m[1], repo: m[2] };
  const pub = (p.build && p.build.publish && p.build.publish[0]) || {};
  if (pub.owner && pub.repo) return { owner: pub.owner, repo: pub.repo };
  // Last resort, so a packaging change can never leave it with nowhere to look:
  // an update check that can't run can't tell anyone about its own fix.
  return HOME_REPO;
}

const HOME_REPO = { owner: 'yuvraj-malethia', repo: 'Shelfish' };

const publish = repoOf(pkg);

// Is version a newer than b? "2.10.0" > "2.9.1"; a leading "v" is ignored.
// Test versions: "3.2.0-beta.2" > "3.2.0-beta.1", and the real "3.2.0" is
// newer than any of its test versions (so testers move on to it by themselves).
function newer(a, b) {
  const parse = (v) => {
    const m = String(v).trim().replace(/^v/i, '').match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/);
    return m ? { nums: [m[1], m[2], m[3]].map((n) => parseInt(n, 10) || 0), pre: m[4] ? m[4].split('.') : [] } : null;
  };
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) {
    if (x.nums[i] !== y.nums[i]) return x.nums[i] > y.nums[i];
  }
  if (!x.pre.length || !y.pre.length) return !x.pre.length && y.pre.length > 0;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return false;
    if (q === undefined) return true;
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) > Number(q);
    if (pn !== qn) return !pn; // words come after numbers
    return p > q;
  }
  return false;
}

// { current, latest, url, newer } or { current, error }.
// beta: also look at test versions (pre-releases on GitHub), for people who
// turned on "Get test versions early" in About. Everyone else only ever sees
// releases/latest, which GitHub never points at a pre-release.
async function checkForUpdate({ beta = false } = {}) {
  const current = pkg.version;
  if (!publish.owner || !publish.repo) return { current, error: 'No release page is set up.' };
  try {
    const api = process.env.SHELF_UPDATE_API || 'https://api.github.com';
    const res = await net.fetch(`${api}/repos/${publish.owner}/${publish.repo}/releases${beta ? '?per_page=20' : '/latest'}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Shelfish' },
    });
    if (res.status === 404) return { current, error: 'No releases to check against yet.' };
    // GitHub answers 403 / 429 when it has been asked too often from this
    // internet connection: nothing is wrong with the app, so say so plainly.
    if (res.status === 403 || res.status === 429) return { current, error: 'GitHub is busy right now, so the check couldn\'t finish. Try again in an hour.' };
    if (!res.ok) return { current, error: `GitHub couldn't answer right now (error ${res.status}). Try again later.` };
    let release = await res.json();
    if (beta) {
      // The newest published one, test version or not.
      const tagged = (Array.isArray(release) ? release : []).filter((r) => r && !r.draft && r.tag_name);
      release = tagged.reduce((best, r) => (!best || newer(r.tag_name, best.tag_name) ? r : best), null);
      if (!release) return { current, error: 'No releases to check against yet.' };
    }
    const latest = String(release.tag_name || '').replace(/^v/i, '');
    // Only ever open the project's own release pages.
    const url = String(release.html_url || '');
    const safeUrl = url.startsWith(`https://github.com/${publish.owner}/${publish.repo}/`) ? url : '';
    return { current, latest, url: safeUrl, newer: Boolean(latest && safeUrl && newer(latest, current)), test: Boolean(release.prerelease), installer: installerOf(release) };
  } catch (err) {
    return { current, error: 'Couldn\'t reach GitHub. Check your internet connection and try again.' };
  }
}

// The Windows installer and its latest.yml in a release, when both are there
// and both come from the project's own release downloads. null otherwise.
function installerOf(release) {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const own = (name) => {
    const asset = assets.find((a) => a && a.name === name);
    const url = String((asset && asset.browser_download_url) || '');
    return safeDownload(url) ? url : '';
  };
  const exe = own(INSTALLER);
  const yml = own('latest.yml');
  return exe && yml ? { exe, yml } : null;
}

const INSTALLER = 'Shelfish-Setup.exe';

// Only the project's own release files (a test's fake GitHub in tests).
function safeDownload(url) {
  if (url.startsWith(`https://github.com/${publish.owner}/${publish.repo}/releases/download/`)) return true;
  const fake = process.env.SHELF_UPDATE_API;
  return Boolean(fake && url.startsWith(`${fake}/`));
}

// The installer's sha512 (base64) from latest.yml, as electron-builder writes it:
//   path: Shelfish-Setup.exe
//   sha512: <base64>
function sha512Of(yml) {
  const lines = String(yml).split(/\r?\n/);
  // The top-level "sha512:" belongs to "path:"; the files list repeats it indented.
  const top = lines.find((l) => /^sha512:\s*\S/.test(l));
  const any = top || lines.find((l) => /^\s*sha512:\s*\S/.test(l));
  return any ? any.replace(/^\s*sha512:\s*/, '').trim().replace(/^['"]|['"]$/g, '') : '';
}

// Downloads the new installer into a folder of its own in the temp folder and
// checks it. Resolves { file } or { error }. onProgress(done, total) in bytes.
// A file that doesn't match the fingerprint is deleted, never run.
async function downloadUpdate(info, onProgress = () => {}) {
  const inst = info && info.installer;
  if (!inst || !safeDownload(inst.exe) || !safeDownload(inst.yml)) return { error: 'This version can\'t be installed from here. Use Download instead.' };
  const dir = path.join(os.tmpdir(), 'shelfish-update');
  try {
    const ymlRes = await net.fetch(inst.yml, { headers: { 'User-Agent': 'Shelfish' } });
    if (!ymlRes.ok) return { error: `GitHub couldn't send the update (error ${ymlRes.status}). Try again later.` };
    const want = sha512Of(await ymlRes.text());
    if (!want) return { error: 'The update has no fingerprint to check it with, so it wasn\'t installed. Use Download instead.' };
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `Shelfish-Setup-${String(info.latest).replace(/[^\w.-]/g, '')}.exe`);
    const res = await net.fetch(inst.exe, { headers: { 'User-Agent': 'Shelfish' } });
    if (!res.ok || !res.body) return { error: `GitHub couldn't send the update (error ${res.status}). Try again later.` };
    const total = Number(res.headers.get('content-length')) || 0;
    const hash = crypto.createHash('sha512');
    const out = fs.createWriteStream(file);
    let done = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      hash.update(value);
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      done += value.length;
      onProgress(done, total);
    }
    await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
    if (hash.digest('base64') !== want) {
      fs.rmSync(dir, { recursive: true, force: true });
      return { error: 'The download didn\'t match its fingerprint, so it was deleted and not installed. Try again, or use Download.' };
    }
    return { file };
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    return { error: 'The download stopped. Check your internet connection and try again.' };
  }
}

module.exports = { checkForUpdate, newer, repoOf, downloadUpdate, sha512Of, INSTALLER };
