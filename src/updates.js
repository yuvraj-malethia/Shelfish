// Is there a newer Shelfish? Asks GitHub for the newest release of the repo
// named in package.json (build.publish). Nothing is downloaded or installed by
// itself: Shelfish says a new version is out, and Download opens its page.
// SHELF_UPDATE_API stands in for GitHub in tests.
const { net } = require('electron');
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
    return { current, latest, url: safeUrl, newer: Boolean(latest && safeUrl && newer(latest, current)), test: Boolean(release.prerelease) };
  } catch (err) {
    return { current, error: 'Couldn\'t reach GitHub. Check your internet connection and try again.' };
  }
}

module.exports = { checkForUpdate, newer, repoOf };
