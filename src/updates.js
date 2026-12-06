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

// "2.10.0" > "2.9.1"; a leading "v" is ignored.
function newer(a, b) {
  const parts = (v) => String(v).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

// { current, latest, url, newer } or { current, error }.
async function checkForUpdate() {
  const current = pkg.version;
  if (!publish.owner || !publish.repo) return { current, error: 'No release page is set up.' };
  try {
    const api = process.env.SHELF_UPDATE_API || 'https://api.github.com';
    const res = await net.fetch(`${api}/repos/${publish.owner}/${publish.repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Shelfish' },
    });
    if (res.status === 404) return { current, error: 'No releases to check against yet.' };
    // GitHub answers 403 / 429 when it has been asked too often from this
    // internet connection: nothing is wrong with the app, so say so plainly.
    if (res.status === 403 || res.status === 429) return { current, error: 'GitHub is busy right now, so the check couldn\'t finish. Try again in an hour.' };
    if (!res.ok) return { current, error: `GitHub couldn't answer right now (error ${res.status}). Try again later.` };
    const release = await res.json();
    const latest = String(release.tag_name || '').replace(/^v/i, '');
    // Only ever open the project's own release pages.
    const url = String(release.html_url || '');
    const safeUrl = url.startsWith(`https://github.com/${publish.owner}/${publish.repo}/`) ? url : '';
    return { current, latest, url: safeUrl, newer: Boolean(latest && safeUrl && newer(latest, current)) };
  } catch (err) {
    return { current, error: 'Couldn\'t reach GitHub. Check your internet connection and try again.' };
  }
}

module.exports = { checkForUpdate, newer, repoOf };
