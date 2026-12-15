// Takes the welcome tour's pictures. Each one is one whole part of the real
// app (never a slice cut out of the screen), taken at twice the size, then
// set on a soft background in the card's colour with a shadow and an orange
// ring round the thing to press. Dark and light. Saves
// src/renderer/welcome/<card>-<dark|light>.jpg at 1280x800.
// The app runs on a made-up shelf in a temp folder (no covers or site
// pictures, so nothing in them belongs to anyone); your own shelf is never
// read. Run with: npm run welcome-shots
const { app, nativeTheme, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeItem, defaultSettings, CATEGORIES, VERSION } = require('../src/seed');

const out = path.join(__dirname, '..', 'src', 'renderer', 'welcome');
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-welcome-'));
const parts = path.join(dir, 'parts');
fs.mkdirSync(parts);
app.setPath('appData', fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-appdata-'))); // nothing to move in
app.setPath('userData', dir);
process.env.SHELF_BACKUP_DIR = path.join(dir, 'backups');
for (const key of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) delete process.env[key];
process.env.SHELF_GDRIVE_DIR = path.join(dir, 'no-drive');
process.env.SHELF_BROWSERS_DIR = path.join(dir, 'no-browsers');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('force-device-scale-factor', '2'); // sharp: every CSS pixel is 2 real ones

// --- The made-up shelf ---------------------------------------------------------
const DAY = 864e5;
const ago = (d) => new Date(Date.now() - d * DAY).toISOString();
const seen = { fetchedAt: ago(1) }; // no preview fetch: these links are made up
const link = (title, category, time, more = {}) => makeItem({ title, url: `https://example.com/${title.toLowerCase().replace(/\W+/g, '-')}`, category, time, ...seen, ...more });
const book = (title, author, color, h, w, d, more = {}) => makeItem({ title, author, category: 'read', time: 'long', kind: 'book', unit: 'page', color, size: { h, w, d }, ...seen, ...more });
const items = [
  link('How suspension bridges stay up', 'learn', 'quick'),
  link('Night walk through Kyoto', 'watch', 'long'),
  link('A history of maps in ten objects', 'listen', 'medium'),
  book('Pride and Prejudice', 'Jane Austen', '#3b5a8a', 19.8, 12.9, 2.6, { status: 'doing', at: 65, total: 432 }),
  makeItem({ title: 'Cloud Valley', category: 'read', time: 'medium', kind: 'manga', unit: 'chapter', at: 12, status: 'doing',
    url: 'https://example.com/cloud-valley/chapter-12/', color: '#1fa88f', size: { h: 17.6, w: 11.3, d: 1.6 }, ...seen }),
  ...[
    ['Moby-Dick', '#ef5a47', 21, 13.5, 4], ['Frankenstein', '#efad22', 19.6, 12.9, 1.8], ['Jane Eyre', '#7b52e0', 19.8, 12.9, 3],
    ['Dracula', '#5d6577', 19.8, 12.9, 3.2], ['Little Women', '#f2669e', 20, 13, 3.4], ['The Time Machine', '#74a83a', 17.8, 11, 1.2],
    ['Emma', '#3a9bea', 19.8, 12.9, 2.9], ['Treasure Island', '#ff6436', 19.6, 12.9, 1.9], ['Middlemarch', '#1fa88f', 21.6, 13.8, 5],
    ['Dubliners', '#efad22', 17.8, 11, 1.5], ['Persuasion', '#7b52e0', 19.8, 12.9, 2.2], ['Walden', '#74a83a', 20.3, 13.3, 2.4],
    ['Great Expectations', '#ef5a47', 19.8, 12.9, 3.6], ['Wuthering Heights', '#5d6577', 19.8, 12.9, 2.8], ['The Odyssey', '#3a9bea', 21, 13.5, 3.8],
  ].map(([t, c, h, w, d], i) => book(t, '', c, h, w, d, { status: 'done', doneAt: ago(20 + i * 9), rating: 3 + (i % 3), at: 300, total: 300 })),
];
fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify({
  version: VERSION,
  categories: CATEGORIES.filter((c) => c.id !== 'design').map((c) => ({ ...c })),
  items,
  log: [{ id: 'l1', at: ago(0), type: 'add', itemId: items[0].id }],
  settings: { ...defaultSettings(), welcomeSeen: true, hints: ['*'], seenVersion: require('../package.json').version, libraryLook: 'spines', libraryPiles: false, theme: 'dark' },
}));

require('../src/main.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Each card: what to set up, the part to show (selectors whose boxes are joined),
// what to ring, its colour and an optional label beside the ring.
const idOf = (t) => items.find((i) => i.title === t).id;
const byTitle = (t) => `findItem(${JSON.stringify(idOf(t))})`;
const CARDS = [
  { id: 'save', color: '--teal',
    setup: `go('shelf').then(() => openEditor(null)).then(() => { const f = $('#editor'); f.querySelector('[name=url]').value = 'https://example.com/night-walk-kyoto'; f.querySelector('[name=title]').value = 'Night walk through Kyoto'; })`,
    part: ['#editor label:has([name=url])', '#editor label:has([name=title])'], ring: '#editor [name=url]' },
  { id: 'home', color: '--amber', setup: `go('home')`, part: ['.hero-side'], ring: '.time-tile[data-time="medium"]' },
  { id: 'ribbon', color: '--rose', setup: `go('home').then(() => { setCurrent(${byTitle('Night walk through Kyoto')}); render(); })`, part: [`.cover-card:has([data-id="${idOf('Pride and Prejudice')}"])`], ring: '.ribbon', label: '+1' },
  { id: 'manga', color: '--plum', setup: `go('home').then(() => { setCurrent(${byTitle('Cloud Valley')}); render(); })`, part: ['.poster'], ring: '.poster [data-action="open"]', hide: '.poster-pic', width: 900 },
  { id: 'later', color: '--blue',
    setup: `go('home').then(() => { setCurrent(${byTitle('How suspension bridges stay up')}); render(); })`, after: `$('.poster [data-action="later-menu"]').click()`, width: 900,
    part: ['.poster', '.popover'], ring: '.poster [data-action="later-menu"]', hide: '.poster-pic, section.row, .hero-side' },
  { id: 'library', color: '--teal', setup: `go('reading').then(() => { state.readingTab = 'library'; render(); })`, part: ['.spines'], ring: null, width: 760 },
  { id: 'backup', color: '--blue', setup: `openSettings()`, part: ['#set-google'], ring: '[data-set="gg-connect"]' },
];

let started = false;
app.on('browser-window-created', (_e, win) => {
  if (started) return; // the first window is the app; the later one is the stage
  started = true;
  win.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('[page]', e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2500);
      // No animations: a card caught halfway through fading in came out blank.
      await js(`document.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { animation: none !important; transition: none !important; }</style>'); 1`);
      for (const theme of ['dark', 'light']) {
        nativeTheme.themeSource = theme;
        await wait(500);
        for (const card of CARDS) try {
          win.setContentSize(card.width || 1280, 800);
          await wait(300);
          await js(`document.querySelectorAll('.popover').forEach((p) => p.remove()); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('.toast').forEach((t) => t.remove()); window.scrollTo(0, 0); 1`);
          await js(`Promise.resolve(${card.setup}).then(() => 1)`);
          await wait(900);
          await js(`document.querySelectorAll('.toast').forEach((t) => t.remove()); document.getElementById('wel-hide')?.remove(); 1`);
          // A neighbour that would show as a cut strip at the edge is hidden.
          if (card.hide) await js(`document.head.insertAdjacentHTML('beforeend', '<style id="wel-hide">${card.hide} { display: none !important; }</style>'); 1`);
          // Bring the part into view first, and let any smooth scrolling finish before measuring.
          await js(`document.querySelector(${JSON.stringify(card.part[0])})?.scrollIntoView({ block: 'center', behavior: 'instant' }); 1`);
          await wait(1800); // cards slide and fade in after a render
          if (card.after) { await js(`Promise.resolve(${card.after}).then(() => 1)`); await wait(500); }
          // The joined box of the part, and where the ring goes inside it (CSS pixels).
          const box = await js(`(() => {
            const els = ${JSON.stringify(card.part)}.map((s) => document.querySelector(s)).filter(Boolean);
            if (els.length !== ${card.part.length}) return null;
            const rs = els.map((e) => e.getBoundingClientRect());
            const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
            const b = { x, y, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y };
            const ringEl = ${card.ring ? `els[0].querySelector(${JSON.stringify(card.ring)}) || document.querySelector(${JSON.stringify(card.ring)})` : 'null'};
            if (ringEl) { const r = ringEl.getBoundingClientRect(); b.ring = { x: r.left - x, y: r.top - y, w: r.width, h: r.height }; }
            return b;
          })()`);
          if (!box) { console.log('NOT FOUND', card.id, theme); continue; }
          const pad = 14; // a little of the surface around it, so nothing is cut at the edge
          const rect = { x: Math.max(0, Math.floor(box.x - pad)), y: Math.max(0, Math.floor(box.y - pad)) };
          rect.width = Math.ceil(Math.min(box.w + pad * 2, (card.width || 1280) - rect.x));
          rect.height = Math.ceil(Math.min(box.h + pad * 2, 800 - rect.y));
          // The whole window, then the part cut out of it (a capture of just a
          // part sometimes came back as an old, blank frame).
          const grab = async () => {
            const full = await win.webContents.capturePage();
            const k = full.getSize().width / (card.width || 1280);
            return full.crop({ x: Math.round(rect.x * k), y: Math.round(rect.y * k), width: Math.round(rect.width * k), height: Math.round(rect.height * k) });
          };
          let img = await grab();
          for (let n = 0; n < 8 && isBlank(img); n++) { win.webContents.invalidate(); await wait(400); img = await grab(); }
          if (isBlank(img)) { console.log('BLANK', card.id, theme); continue; }
          const file = path.join(parts, `${card.id}-${theme}.png`);
          fs.writeFileSync(file, img.toPNG());
          const ring = box.ring && { x: box.ring.x + (box.x - rect.x), y: box.ring.y + (box.y - rect.y), w: box.ring.w, h: box.ring.h };
          await stage({ file, theme, color: card.color, ring, label: card.label, w: rect.width, h: rect.height, out: path.join(out, `${card.id}-${theme}.jpg`) });
          console.log('saved', card.id, theme);
        } catch (err) { console.log('FAILED', card.id, theme, err.message); }
      }
    } catch (err) {
      console.error(err);
    }
    app.exit(0);
  });
});

// True when a picture is (nearly) all one colour.
function isBlank(img) {
  const px = img.toBitmap();
  let lo = 255, hi = 0;
  for (let i = 0; i < px.length; i += 4 * 97) {
    const v = (px[i] + px[i + 1] + px[i + 2]) / 3;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi - lo < 60;
}

// Sets a part on its background: 640x400 CSS = 1280x800 at the 2x scale.
let stageWin = null;
async function stage({ file, theme, color, ring, label, w, h, out: target }) {
  if (!stageWin) {
    stageWin = new BrowserWindow({ show: false, width: 640, height: 400, useContentSize: true, webPreferences: { offscreen: true } });
  }
  const dark = theme === 'dark';
  const scale = Math.min(560 / w, 330 / h, 1.25);
  const W = w * scale, H = h * scale;
  const html = `<!doctype html><html><body style="margin:0;width:640px;height:400px;overflow:hidden;
    background: radial-gradient(120% 90% at 50% 110%, color-mix(in srgb, var(--c) ${dark ? 38 : 30}%, transparent), transparent 70%), ${dark ? '#141414' : '#f2f1ec'};
    --c: ${{ '--teal': '#1fa88f', '--amber': '#efad22', '--rose': '#f2669e', '--plum': '#7b52e0', '--blue': '#3a9bea' }[color]};
    display:grid;place-items:center;font-family:Segoe UI,sans-serif">
    <div style="position:relative;width:${W}px;height:${H}px">
      <img src="file:///${file.replace(/\\/g, '/')}" style="display:block;width:100%;height:100%;border-radius:10px;
        border:1.5px solid ${dark ? '#3a3a37' : '#d9d9d3'};box-shadow:0 18px 50px rgb(0 0 0 / ${dark ? 0.55 : 0.18}), 0 2px 6px rgb(0 0 0 / .15)">
      ${ring ? `<div style="position:absolute;left:${ring.x * scale - 5}px;top:${ring.y * scale - 5}px;width:${ring.w * scale + 10}px;height:${ring.h * scale + 10}px;
        border:2.5px solid #ff6436;border-radius:9px;box-shadow:0 0 0 5px rgb(255 100 54 / .25), 0 0 24px rgb(255 100 54 / .45)"></div>` : ''}
      ${ring && label ? `<div style="position:absolute;left:${(ring.x + ring.w) * scale + 12}px;top:${ring.y * scale - 4}px;background:#ff6436;color:#121212;
        font-weight:800;font-size:15px;padding:4px 10px;border-radius:8px;box-shadow:0 6px 16px rgb(0 0 0 / .3)">${label}</div>` : ''}
    </div></body></html>`;
  const page = path.join(parts, 'stage.html');
  fs.writeFileSync(page, html);
  await stageWin.loadFile(page);
  await stageWin.webContents.executeJavaScript('document.images[0].decode().then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))');
  const img = await stageWin.webContents.capturePage();
  const size = img.getSize();
  fs.writeFileSync(target, (size.width === 1280 ? img : img.resize({ width: 1280, height: 800, quality: 'best' })).toJPEG(88));
}
