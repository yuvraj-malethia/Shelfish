// Bookmarks from your browsers, to bring onto the shelf. Only ever read.
//   - Chrome, Edge, Brave, Vivaldi, Opera keep them in a "Bookmarks" file
//     (JSON) in each profile's folder: found and read directly.
//   - Firefox, Safari and the rest can export them as a bookmarks .html file
//     (the old Netscape format every browser shares): readHtml().
// Each bookmark becomes { title, url, folder, addedAt }. Only web links
// (http/https) are kept: no javascript:, chrome:// or Firefox place: links.
// SHELF_BROWSERS_DIR stands in for %LOCALAPPDATA% and %APPDATA% in tests.
const fs = require('fs');
const path = require('path');

// [name, folder holding the profiles, whether the folder is itself the profile]
// (worked out on each call, so a test can point it elsewhere first)
const browsers = () => {
  const LOCAL = process.env.SHELF_BROWSERS_DIR || process.env.LOCALAPPDATA || '';
  const ROAMING = process.env.SHELF_BROWSERS_DIR || process.env.APPDATA || '';
  return [
  ['Chrome', path.join(LOCAL, 'Google', 'Chrome', 'User Data')],
  ['Edge', path.join(LOCAL, 'Microsoft', 'Edge', 'User Data')],
  ['Brave', path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data')],
  ['Vivaldi', path.join(LOCAL, 'Vivaldi', 'User Data')],
  ['Chromium', path.join(LOCAL, 'Chromium', 'User Data')],
  ['Opera', path.join(ROAMING, 'Opera Software', 'Opera Stable'), true],
  ['Opera GX', path.join(ROAMING, 'Opera Software', 'Opera GX Stable'), true],
  ];
};

const webLink = (url) => /^https?:\/\/[^\s]+$/i.test(url || '');

// Every browser profile on this PC that has bookmarks, with how many.
function findBrowsers() {
  const found = [];
  for (const [name, root, single] of browsers()) {
    if (!root || !fs.existsSync(root)) continue;
    let names = {};
    try {
      // Chrome-like browsers name their profiles in "Local State".
      names = JSON.parse(fs.readFileSync(path.join(root, 'Local State'), 'utf8')).profile.info_cache || {};
    } catch { /* no names: the folder names will do */ }
    const profiles = single ? [''] : fs.readdirSync(root).filter((d) => d === 'Default' || /^Profile \d+$/.test(d));
    for (const profile of profiles) {
      const file = path.join(root, profile, 'Bookmarks');
      if (!fs.existsSync(file)) continue;
      const count = readChromium(file).length;
      if (!count) continue;
      const label = profiles.length > 1 ? (names[profile] && names[profile].name) || profile : '';
      found.push({ id: `${name}|${profile}`, name: label ? `${name}, ${label}` : name, count, file });
    }
  }
  return found;
}

// A Chrome-like "Bookmarks" file: folders inside folders under a few roots
// (bookmark bar, other bookmarks, mobile).
function readChromium(file) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  const out = [];
  // Chrome counts time in microseconds since 1601.
  const when = (t) => {
    const ms = Number(t) / 1000 - 11644473600000;
    return ms > 0 && ms < Date.now() + 86400000 ? new Date(ms).toISOString() : '';
  };
  const walk = (node, folder) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'url') {
      if (webLink(node.url)) out.push({ title: String(node.name || '').trim(), url: node.url, folder, addedAt: when(node.date_added) });
      return;
    }
    for (const child of node.children || []) walk(child, node.type === 'folder' && node.name ? node.name : folder);
  };
  for (const root of Object.values((data && data.roots) || {})) walk(root, root && root.name ? root.name : 'Bookmarks');
  return out;
}

// A bookmarks .html file: <H3> opens a folder, the <DL> after it holds its
// bookmarks, </DL> closes it; <A HREF=... ADD_DATE=...>title</A> is one bookmark.
function readHtml(text) {
  const out = [];
  const folders = [];
  let pending = null; // a folder name waiting for its <DL>
  const decode = (s) => s.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'" }[e])).trim();
  const re = /<h3[^>]*>([\s\S]*?)<\/h3>|<dl[^>]*>|<\/dl>|<a\s([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(text)))) {
    const tag = m[0].slice(0, 3).toLowerCase();
    if (m[1] !== undefined) pending = decode(m[1]);
    else if (tag === '<dl') {
      folders.push(pending || folders[folders.length - 1] || 'Bookmarks');
      pending = null;
    } else if (tag === '</d') folders.pop();
    else {
      const href = (/href\s*=\s*"([^"]*)"/i.exec(m[2]) || [])[1] || '';
      const added = Number((/add_date\s*=\s*"(\d+)"/i.exec(m[2]) || [])[1]);
      const url = decode(href);
      if (webLink(url)) {
        out.push({
          title: decode(m[3]), url, folder: folders[folders.length - 1] || 'Bookmarks',
          addedAt: added > 0 && added * 1000 < Date.now() + 86400000 ? new Date(added * 1000).toISOString() : '',
        });
      }
    }
  }
  return out;
}

module.exports = { findBrowsers, readChromium, readHtml };
