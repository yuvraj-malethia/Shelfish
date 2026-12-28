// News from Shelfish's own website (docs/news.json), read together with the
// update check: for now only whether Shelfish for Android is out, and where.
// Nothing is sent with it. Until the phone app is out the file has no "android",
// and the app says "coming soon"; on launch day the file gets its Google Play
// address and QR code, and every Shelfish shows them without a new version.
//
// Everything in the file is checked here: only a Google Play address for
// Shelfish, a date, and a QR code made of 0s and 1s get through.
// SHELF_NEWS_URL replaces the address in tests ("off" = never ask).
const { net } = require('electron');

const NEWS_URL = 'https://yuvraj-malethia.github.io/Shelfish/news.json'; // text-ok: an address
const PLAY = /^https:\/\/play\.google\.com\/store\/apps\/details\?id=[A-Za-z0-9._]{3,100}$/;

// The QR code as rows of "0" and "1": a square, as QR codes are (21 to 177 wide).
function cleanQr(rows) {
  if (!Array.isArray(rows)) return null;
  const n = rows.length;
  if (n < 21 || n > 177 || (n - 17) % 4) return null;
  return rows.every((row) => typeof row === 'string' && row.length === n && /^[01]+$/.test(row)) ? rows.slice() : null;
}

function cleanNews(raw) {
  const a = raw && typeof raw === 'object' ? raw.android : null;
  if (!a || typeof a !== 'object' || !PLAY.test(String(a.url || ''))) return { android: null };
  const freeUntil = typeof a.freeUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.freeUntil) ? a.freeUntil : '';
  return { android: { url: a.url, freeUntil, qr: cleanQr(a.qr) } };
}

// The news, cleaned, or null when it couldn't be read (offline: keep what we had).
async function fetchNews() {
  const where = process.env.SHELF_NEWS_URL || NEWS_URL;
  if (where === 'off') return null;
  try {
    const res = await net.fetch(where, { headers: { 'User-Agent': 'Shelfish' }, cache: 'no-store' }); // text-ok: a header
    if (!res.ok) return null;
    const text = await res.text();
    if (text.length > 100000) return null;
    return cleanNews(JSON.parse(text));
  } catch {
    return null;
  }
}

module.exports = { fetchNews, cleanNews, NEWS_URL };
