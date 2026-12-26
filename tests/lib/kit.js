// The kit for the full-app tests (tests/full-*-test.js): it starts the real
// app on the test's own copy of a shelf and drives it the way a person does.
//
//   click(selector)  a real mouse click (sendInputEvent) in the middle of the
//                    button, after checking nothing covers it there: a button
//                    hidden behind a toast, the dock or a dialog fails the test.
//   type(text), key(name, mods)  real key presses.
//   step(covers, label, fn)  one check; when it passes, the buttons it
//                    exercised (covers) are recorded for the coverage gate
//                    (zz-coverage-test.js), which fails if any button in the
//                    app was never pressed by a test.
//
// Nothing reaches the internet, your clipboard, your browser or your files:
// link previews and cover searches are answered by a fake internet below,
// dialogs, the clipboard and "open in the browser" are replaced, and the
// global Ctrl+Alt+S shortcut is caught instead of registered.
const { app, dialog, shell, clipboard, globalShortcut, session } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// --- The fake internet -------------------------------------------------------------
// Pages on *.test answer with a title, a picture (none on nopic.*) and a site name; AniList and
// Open Library answer cover searches (books: three of a title, the most-read in the middle, and
// its editions); pictures are a small PNG.
// Anything else is "offline".
const asked = [];
function page(url) {
  const u = new URL(url);
  const slug = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || 'home');
  const title = `Page ${slug.replace(/[-_]+/g, ' ')}`;
  return `<!doctype html><html><head><title>${title}</title>
    <meta property="og:title" content="${title}"><meta property="og:site_name" content="${u.hostname}">
    <meta property="og:description" content="A page from the fake internet.">
    ${u.hostname.startsWith('nopic.') ? '' : `<meta property="og:image" content="https://img.test/${slug}.png">`}</head><body>${title}</body></html>`;
}
function answer(url, init = {}) {
  const u = new URL(url);
  const json = (data) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.hostname === 'img.test' || u.hostname === 's4.anilist.co' || u.hostname === 'covers.openlibrary.org') {
    return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
  }
  if (u.hostname === 'graphql.anilist.co') {
    const search = (() => { try { return JSON.parse(init.body).variables.search; } catch { return 'manga'; } })();
    // Like the real "Haikyuu!!": one-shot stories answer before the finished series.
    // "... running" is a series still coming out (no chapter count yet).
    const one = (title, extra) => ({ title: { english: title, romaji: '' }, coverImage: { extraLarge: `https://img.test/${encodeURIComponent(title)}.png`, large: `https://img.test/${encodeURIComponent(title)}-l.png` }, startDate: { year: 2012 }, staff: { nodes: [{ name: { full: 'Fake Mangaka' } }] }, ...extra });
    if (/series/i.test(search)) {
      return json({ data: { Page: { media: [
        one(`${search} one-shot`, { chapters: 1, volumes: null, format: 'ONE_SHOT', status: 'FINISHED' }),
        one(`${search} novel`, { chapters: null, volumes: 13, format: 'NOVEL', status: 'FINISHED' }),
        one(search, { chapters: 404, volumes: 45, format: 'MANGA', status: 'FINISHED' }),
      ] } } });
    }
    if (/running/i.test(search)) return json({ data: { Page: { media: [one(search, { chapters: null, volumes: null, format: 'MANGA', status: 'RELEASING' })] } } });
    return json({ data: { Page: { media: [1, 2].map((n) => ({
      title: { english: `${search} ${n}`, romaji: '' }, coverImage: { extraLarge: `https://img.test/anilist-${n}.png`, large: `https://img.test/anilist-${n}-l.png` },
      chapters: 100 + n, volumes: null, startDate: { year: 2010 }, staff: { nodes: [{ name: { full: 'Fake Mangaka' } }] },
    })) } } });
  }
  if (u.hostname === 'openlibrary.org') {
    // A book's other editions: two English ones with covers, one French, one without a cover.
    const works = /^\/works\/(OL\d+W)\/editions\.json$/.exec(u.pathname);
    if (works) {
      const n = Number(works[1].slice(2, -1));
      return json({ entries: [
        { publish_date: '2015', covers: [n * 10 + 1], languages: [{ key: '/languages/eng' }], number_of_pages: 330 },
        { publish_date: '2021', covers: [n * 10 + 2], languages: [{ key: '/languages/eng' }] },
        { publish_date: '2019', covers: [n * 10 + 3], languages: [{ key: '/languages/fre' }] },
        { publish_date: '2023', languages: [{ key: '/languages/eng' }] },
      ] });
    }
    // Three books share the title; the one most people read (OL2W) is second here.
    const q = u.searchParams.get('q');
    const book = (n, reads) => ({ key: `/works/OL${n}W`, title: q, author_name: ['Fake Author'], first_publish_year: 1990 + n, cover_i: n, number_of_pages_median: 320 + n, readinglog_count: reads });
    return json({ docs: [book(1, 5), book(2, 900), book(3, 40)] });
  }
  if (/youtube\.com$|vimeo\.com$/.test(u.hostname) && u.pathname.includes('oembed')) return json({ title: 'A fake video', author_name: 'Fake Channel', thumbnail_url: 'https://img.test/video.png', provider_name: 'YouTube' });
  if (u.hostname.endsWith('.test') || u.hostname === 'example.com' || u.hostname === 'www.example.com') {
    return new Response(page(url), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  throw new TypeError(`offline in tests: ${u.hostname}`);
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  asked.push(url);
  // A fake server the test started itself on this PC (sync-test's fake Google)
  // is reached for real; everything else is the fake internet above.
  if (/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) return realFetch(input, init);
  // slow.*.test pages take 1.5 s, so a test can see what shows while a link loads.
  if (/^https?:\/\/slow\./.test(url)) await new Promise((r) => setTimeout(r, 1500));
  return answer(url, init);
};

// --- Replaced: dialogs, the clipboard, the browser, the global shortcut ---------------
const answers = { message: 0, open: [], save: '' };
const calls = { message: [], open: [], save: [], external: [], openPath: [], showItem: [], clipboardWrites: [] };
dialog.showMessageBox = async (_w, opts) => { calls.message.push(opts || _w); return { response: answers.message, checkboxChecked: false }; };
dialog.showOpenDialog = async (_w, opts) => { calls.open.push(opts || _w); const files = answers.open; return { canceled: !files.length, filePaths: files }; };
dialog.showSaveDialog = async (_w, opts) => { calls.save.push(opts || _w); return { canceled: !answers.save, filePath: answers.save }; };
shell.openExternal = async (url) => { calls.external.push(url); };
shell.openPath = async (p) => { calls.openPath.push(p); return ''; };
shell.showItemInFolder = (p) => { calls.showItem.push(p); };
const clip = { text: '', image: null };
clipboard.readText = async () => clip.text;
clipboard.writeText = async (text) => { calls.clipboardWrites.push(text); clip.text = text; };
clipboard.has = async (type) => Boolean(clip.image && type.startsWith('image/'));
clipboard.read = async () => (clip.image ? [{ types: ['image/png'], getType: async () => new Blob([clip.image], { type: 'image/png' }) }] : []);
let quickAdd = null;
globalShortcut.register = (_keys, fn) => { quickAdd = fn; return true; };

// A fake browser folder: the import must never read your own browsers'
// bookmarks. One fake Chrome with a small Bookmarks file.
const browsers = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-browsers-'));
process.env.SHELF_BROWSERS_DIR = browsers;
{
  const chrome = path.join(browsers, 'Google', 'Chrome', 'User Data', 'Default');
  fs.mkdirSync(chrome, { recursive: true });
  const link = (name, url) => ({ type: 'url', name, url, date_added: '13300000000000000' });
  fs.writeFileSync(path.join(chrome, 'Bookmarks'), JSON.stringify({ roots: { bookmark_bar: { type: 'folder', name: 'Bookmarks bar', children: [
    { type: 'folder', name: 'Recipes', children: [link('Bread', 'https://example.test/bread'), link('Soup', 'https://example.test/soup')] },
    link('A blog', 'https://example.test/blog'),
  ] } } }));
}
process.on('exit', () => fs.rmSync(browsers, { recursive: true, force: true }));

// The update check asks a local fake GitHub (no newer version).
const github = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(req.url.includes('?') ? [] : { tag_name: 'v0.0.1', html_url: 'https://github.com/yuvraj-malethia/Shelfish/releases/tag/v0.0.1' }));
}).listen(0, '127.0.0.1');
github.once('listening', () => { process.env.SHELF_UPDATE_API = `http://127.0.0.1:${github.address().port}`; });

// --- Start ---------------------------------------------------------------------------
// prepare(data): change the shelf before the app opens it.
function start(name, { prepare, size = [1280, 860] } = {}) {
  const dir = process.env.SHELF_TEST_DIR;
  const file = path.join(dir, 'shelf.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.settings.welcome = false;
  if (prepare) prepare(data, { dir, png: PNG });
  fs.writeFileSync(file, JSON.stringify(data));
  app.setPath('userData', dir); // never %APPDATA%\Electron
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.whenReady().then(() => {
    // Pictures the page or main.js fetch over https (covers on the web) come from the fake internet too.
    session.defaultSession.protocol.handle('https', async (req) => {
      try { return await answer(req.url); } catch { return new Response('offline', { status: 503 }); }
    });
  });
  require(path.join(__dirname, '..', '..', 'src', 'main.js'));

  return new Promise((resolve) => {
    app.once('browser-window-created', (_e, win) => {
      const errors = [];
      win.webContents.on('console-message', (e) => {
        if (e.level === 'error' && !/net::|Failed to load resource|offline in tests/.test(e.message)) errors.push(e.message);
      });
      win.webContents.once('did-finish-load', async () => {
        win.setContentSize(size[0], size[1]);
        await wait(1500);
        resolve(makeKit(name, win, { dir, file, errors }));
      });
    });
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function makeKit(name, win, { dir, file, errors }) {
  let pass = 0;
  let fail = 0;
  const covered = new Set();
  const js = (code) => win.webContents.executeJavaScript(code);
  const check = (label, ok, extra = '') => {
    ok ? pass++ : fail++;
    console.log(ok ? 'PASS' : 'FAIL', label, ok ? '' : String(extra).slice(0, 300));
    return ok;
  };
  const until = (code, ms = 8000) => js(`new Promise((r) => { const end = Date.now() + ${ms}; const t = () => { let v; try { v = (${code}); } catch { v = false; } if (v || Date.now() > end) r(!!v); else setTimeout(t, 40); }; t(); })`);
  const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const savedSoon = async (test, ms = 5000) => {
    const end = Date.now() + ms;
    for (;;) {
      let ok = false;
      try { ok = test(saved()); } catch { ok = false; }
      if (ok || Date.now() > end) return ok;
      await wait(60);
    }
  };

  // Finds the element (selector, optionally the one whose text includes `text`),
  // scrolls it into view and says where its middle is, and what is on top there.
  async function locate(selector, { text, index = 0 } = {}) {
    return js(`(() => {
      const all = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((el) => ${text ? `el.textContent.toLowerCase().includes(${JSON.stringify(String(text).toLowerCase())})` : 'true'});
      const visible = all.filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; });
      const el = visible[${index}];
      if (!el) return { missing: true, found: all.length };
      const sx = scrollX, sy = scrollY, before = el.getBoundingClientRect();
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      const scrolled = sx !== scrollX || sy !== scrollY || before.top !== r.top || before.left !== r.left;
      const x = Math.round(Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 2));
      const y = Math.round(Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 2));
      const top = document.elementFromPoint(x, y);
      const ok = top && (top === el || el.contains(top));
      const name = (n) => n ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\\s+/).join('.') : '') : 'nothing';
      return { x, y, ok, top: name(top), el: name(el), scrolled };
    })()`);
  }

  async function mouse(x, y, { mods = [], button = 'left', clicks = 1 } = {}) {
    win.webContents.sendInputEvent({ type: 'mouseMove', x, y, modifiers: mods });
    for (let c = 1; c <= clicks; c++) {
      win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: c, modifiers: mods });
      win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: c, modifiers: mods });
    }
    await wait(180);
  }

  // A real click. Throws (so the step fails) when the button isn't there or something covers it.
  async function click(selector, opts = {}) {
    let at = await locate(selector, opts);
    // Something scrolled into view: let the scroll settle first (its scroll
    // event closes open menus), then measure again, as a person would.
    if (at.scrolled) { await wait(150); at = await locate(selector, opts); }
    if (at.missing) throw new Error(`not found: ${selector}${opts.text ? ` "${opts.text}"` : ''} (${at.found} hidden)`);
    if (!at.ok && !opts.force) throw new Error(`${at.el} is covered by ${at.top} at ${at.x},${at.y}`);
    await mouse(at.x, at.y, opts);
    await wait(opts.wait ?? 220);
    return at;
  }
  async function hover(selector, opts = {}) {
    const at = await locate(selector, opts);
    if (at.missing) throw new Error(`not found: ${selector}`);
    win.webContents.sendInputEvent({ type: 'mouseMove', x: at.x, y: at.y });
    await wait(250);
    return at;
  }
  const NAMED = { enter: 'Return', esc: 'Escape', escape: 'Escape', tab: 'Tab', space: 'Space', del: 'Delete', delete: 'Delete', backspace: 'Backspace', up: 'Up', down: 'Down', left: 'Left', right: 'Right', home: 'Home', end: 'End' };
  async function key(name, mods = []) {
    const keyCode = NAMED[String(name).toLowerCase()] || name;
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers: mods });
    if (keyCode === 'Return' && !mods.length) win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
    else if (keyCode === 'Space' && !mods.length) win.webContents.sendInputEvent({ type: 'char', keyCode: ' ' });
    else if (String(keyCode).length === 1 && !mods.some((m) => /control|ctrl|alt|meta|cmd/i.test(m))) win.webContents.sendInputEvent({ type: 'char', keyCode });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers: mods });
    await wait(200);
  }
  async function type(text) {
    for (const ch of String(text)) {
      if (ch === '\n') { await key('Enter'); continue; } // a new line, as a person types it
      win.webContents.sendInputEvent({ type: 'char', keyCode: ch });
      await wait(25);
    }
    await wait(250);
  }
  // Clears a text box (it must have focus) and types into it.
  async function retype(selector, text) {
    await click(selector);
    await js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.select ? el.select() : null; return 1; })()`);
    await key('a', ['control']);
    await key('Backspace');
    await type(text);
  }

  // One check. fn returns true/false, or [ok, extra]. Throwing fails it with the reason.
  async function step(covers, label, fn) {
    let ok = false;
    let extra = '';
    try {
      const r = await fn();
      [ok, extra] = Array.isArray(r) ? r : [r, ''];
    } catch (err) {
      ok = false;
      extra = err.message;
    }
    if (check(label, Boolean(ok), extra)) for (const c of [].concat(covers || [])) covered.add(c);
    return Boolean(ok);
  }

  const toasts = () => js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent.replace(/\\s+/g, ' ').trim()).join(' | ')`);
  const clearToasts = () => js(`document.querySelectorAll('.toast').forEach((t) => t.remove()); 1`);
  // Picks a choice in the open popover menu by its words.
  const pick = (text, opts = {}) => click('.popover [data-i]', { text, ...opts });
  const go = async (view) => { await js(`go(${JSON.stringify(view)})`); await wait(400); };
  const item = (id) => saved().items.find((i) => i.id === id);
  const pageItem = (id) => js(`findItem(${JSON.stringify(id)})`);
  const closeDialogs = () => js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('.popover').forEach((p) => p.remove()); 1`);
  // Settings (3.4.0): the ... menu is short; set-once things are parts of
  // Settings. settingsPart('data') opens it there through real clicks;
  // viaMenu(entry) runs a row wherever it lives now (menu or a Settings part).
  const SETTINGS_ROWS = { bookmarks: 'data', import: 'data', export: 'data', folder: 'data', refresh: 'data', examples: 'data', welcome: 'help', keys: 'help', counts: 'counts' };
  const settingsPart = async (part) => {
    await closeDialogs();
    await click('.page-head [data-action="menu"]');
    await until(`!!document.querySelector('#menu [data-menu="settings"]')`);
    await click('#menu [data-menu="settings"]');
    await until(`$('#settings').open && !!document.querySelector('#settings [data-part]')`);
    if (!(await js(`!!document.querySelector('#settings [data-part="${part}"].on')`))) {
      await click(`#settings [data-part="${part}"]`);
      await until(`!!document.querySelector('#settings [data-part="${part}"].on')`);
    }
  };
  const viaMenu = async (entry) => {
    const part = SETTINGS_ROWS[entry];
    if (!part) {
      await closeDialogs();
      await click('.page-head [data-action="menu"]');
      await until(`!!document.querySelector('#menu [data-menu]')`);
      return click(`#menu [data-menu="${entry}"]`);
    }
    await settingsPart(part);
    await until(`!!document.querySelector('#settings [data-menu="${entry}"]')`);
    return click(`#settings [data-menu="${entry}"]`);
  };
  const shot = async (shotName) => {
    const shots = path.join(__dirname, '..', '..', 'shots');
    fs.mkdirSync(shots, { recursive: true });
    fs.writeFileSync(path.join(shots, `${shotName}.png`), (await win.webContents.capturePage()).toPNG());
  };

  async function finish() {
    check(`${name}: no script errors`, errors.length === 0, errors.slice(0, 4).join(' | '));
    if (process.env.SHELF_COVERAGE_DIR) {
      fs.mkdirSync(process.env.SHELF_COVERAGE_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.SHELF_COVERAGE_DIR, `${name}.json`), JSON.stringify([...covered].sort()));
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    github.close();
    win.close();
  }

  return {
    win, js, dir, file, check, step, until, wait, saved, savedSoon, click, hover, key, type, retype, mouse, locate,
    toasts, clearToasts, pick, go, item, pageItem, closeDialogs, settingsPart, viaMenu, shot, finish, covered,
    answers, calls, clip, asked, png: PNG,
    quickAdd: () => quickAdd && quickAdd(),
  };
}

module.exports = { start, wait, PNG };
