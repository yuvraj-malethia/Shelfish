// Takes the welcome tour's pictures: the real app on a made-up shelf (no
// covers or site pictures, so nothing in them belongs to anyone), each with
// an orange ring around the thing to press, in dark and light. Saves
// src/renderer/welcome/<card>-<dark|light>.jpg. Run with: npm run welcome-shots
// Your own shelf is never read or touched: it all happens in a temp folder.
const { app, nativeTheme } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeItem, defaultSettings, CATEGORIES, VERSION } = require('../src/seed');

const out = path.join(__dirname, '..', 'src', 'renderer', 'welcome');
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-welcome-'));
app.setPath('userData', dir);
process.env.SHELF_BACKUP_DIR = path.join(dir, 'backups');
for (const key of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) delete process.env[key];
process.env.OneDrive = path.join(dir, 'OneDrive'); // a fake one, so the "Back up to OneDrive" button shows
fs.mkdirSync(process.env.OneDrive);
process.env.SHELF_GDRIVE_DIR = path.join(dir, 'no-drive');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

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
  link('Every bird in your city', 'explore', 'quick'),
  link('Learn to draw hands', 'learn', 'medium'),
  book('Pride and Prejudice', 'Jane Austen', '#3b5a8a', 19.8, 12.9, 2.6, { status: 'doing', at: 65, total: 432 }),
  makeItem({ title: 'Cloud Valley', category: 'read', time: 'medium', kind: 'manga', unit: 'chapter', at: 12, status: 'doing',
    url: 'https://example.com/cloud-valley/chapter-12/', color: '#1fa88f', size: { h: 17.6, w: 11.3, d: 1.6 }, ...seen }),
  ...[
    ['Moby-Dick', 'Herman Melville', '#ef5a47', 21, 13.5, 4],
    ['Frankenstein', 'Mary Shelley', '#efad22', 19.6, 12.9, 1.8],
    ['Jane Eyre', 'Charlotte Bronte', '#7b52e0', 19.8, 12.9, 3],
    ['Dracula', 'Bram Stoker', '#5d6577', 19.8, 12.9, 3.2],
    ['Little Women', 'Louisa May Alcott', '#f2669e', 20, 13, 3.4],
    ['The Time Machine', 'H. G. Wells', '#74a83a', 17.8, 11, 1.2],
    ['Emma', 'Jane Austen', '#3a9bea', 19.8, 12.9, 2.9],
    ['Treasure Island', 'R. L. Stevenson', '#ff6436', 19.6, 12.9, 1.9],
    ['Middlemarch', 'George Eliot', '#1fa88f', 21.6, 13.8, 5],
    ['Dubliners', 'James Joyce', '#efad22', 17.8, 11, 1.5],
  ].map(([t, a, c, h, w, d], i) => book(t, a, c, h, w, d, { status: 'done', doneAt: ago(20 + i * 9), rating: 3 + (i % 3), at: 300, total: 300 })),
];
fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify({
  version: VERSION,
  categories: CATEGORIES.filter((c) => c.id !== 'design').map((c) => ({ ...c })),
  items,
  log: [{ id: 'l1', at: ago(0), type: 'add', itemId: items[0].id }],
  settings: { ...defaultSettings(), welcomeSeen: true, hints: ['*'], seenVersion: require('../package.json').version, libraryLook: 'spines', theme: 'dark' },
}));

require('../src/main.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Each card: what to set up, the area to show and the thing to ring.
const CARDS = [
  { id: 'save', setup: `go('shelf').then(() => openEditor(null)).then(() => { const f = $('#editor form') || $('#editor'); f.querySelector('[name=url]').value = 'https://example.com/night-walk-kyoto'; })`,
    frame: '#editor label:has([name=url])', ring: '#editor [name=url]', zoom: 1.25 },
  { id: 'home', setup: `go('home')`, frame: '.hero', ring: '.time-grid' },
  { id: 'ribbon', setup: `go('home')`, frame: '.cover-card:has(.ribbon)', ring: '.cover-card .ribbon', zoom: 1.9 },
  { id: 'manga', setup: `go('home')`, frame: '.cover-card:has(.read-btn)', ring: '.cover-card .read-btn', zoom: 1.9, pick: 'Cloud Valley' },
  { id: 'later', setup: `go('home')`, frame: '.poster', ring: '.poster [data-action="later-menu"]' },
  { id: 'library', setup: `go('reading').then(() => { state.readingTab = 'library'; render(); })`, frame: '.spines', ring: null },
  { id: 'backup', setup: `openSettings()`, frame: '#set-backup', ring: '[data-set="bk-cloud"]',
    after: `document.querySelectorAll('#set-backup .path').forEach((p) => { p.textContent = 'Documents\\\\Shelfish backups'; })` },
];

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      win.setContentSize(1280, 800);
      await wait(2500);
      for (const theme of ['dark', 'light']) {
        nativeTheme.themeSource = theme;
        await wait(500);
        for (const card of CARDS) {
          await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('.toast, .wel-ring').forEach((t) => t.remove()); 1`);
          // Keep going shows a few books at random places: deal until the wanted one is there.
          await js(`Promise.resolve(${card.setup}).then(() => 1)`);
          await wait(900);
          if (card.after) await js(`${card.after}; 1`);
          const rect = await js(`(() => {
            const pick = ${JSON.stringify(card.pick || '')};
            let frame = [...document.querySelectorAll(${JSON.stringify(card.frame)})].find((e) => !pick || e.textContent.includes(pick));
            if (!frame) return null;
            const ringEl = ${card.ring ? `frame.querySelector(${JSON.stringify(card.ring)}) || document.querySelector(${JSON.stringify(card.ring)})` : 'null'};
            frame.scrollIntoView({ block: 'center' });
            const f = frame.getBoundingClientRect();
            if (ringEl) {
              const r = ringEl.getBoundingClientRect(), pad = 6;
              // Inside an open dialog the ring must be in the dialog, or the dialog covers it.
              const host = document.querySelector('dialog[open]') || document.body;
              const o = host === document.body ? { left: 0, top: 0 } : host.getBoundingClientRect();
              const ring = document.createElement('div');
              ring.className = 'wel-ring';
              Object.assign(ring.style, { position: host === document.body ? 'fixed' : 'absolute', left: r.left - o.left - pad + 'px', top: r.top - o.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px',
                border: '3px solid #ff6436', borderRadius: '10px', boxShadow: '0 0 0 5px rgb(255 100 54 / .28)', zIndex: 2147483647, pointerEvents: 'none' });
              host.append(ring);
            }
            return { x: f.left, y: f.top, w: f.width, h: f.height };
          })()`);
          if (!rect) { console.log('NOT FOUND', card.id, theme); continue; }
          await wait(250);
          // A 16:10 area around the frame (zoom > 1 shows more around a small frame), inside the window.
          const ratio = 16 / 10;
          let w = Math.max(rect.w, rect.h * ratio) * (card.zoom || 1.08);
          let h = w / ratio;
          w = Math.min(w, 1280); h = Math.min(h, 800);
          const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
          const x = Math.round(Math.min(Math.max(cx - w / 2, 0), 1280 - w));
          const y = Math.round(Math.min(Math.max(cy - h / 2, 0), 800 - h));
          const img = await win.webContents.capturePage({ x, y, width: Math.round(w), height: Math.round(h) });
          const file = path.join(out, `${card.id}-${theme}.jpg`);
          fs.writeFileSync(file, img.resize({ width: 640, height: 400, quality: 'best' }).toJPEG(84));
          console.log('saved', path.basename(file), Math.round(fs.statSync(file).size / 1024) + ' KB');
        }
      }
    } catch (err) {
      console.error(err);
    }
    app.exit(0);
  });
});
