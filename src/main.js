// Electron's main process: opens the window, owns the data file, fetches link
// previews and answers the requests the window sends through preload.js.
const { app, BrowserWindow, Menu, ipcMain, session, shell, dialog, globalShortcut, clipboard, nativeTheme, nativeImage, protocol, net, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { openStore, SPINE_VERSION } = require('./store');
const { fetchPreview } = require('./preview');
const { searchCovers, downloadCover } = require('./covers');
const { createBackup } = require('./backup');
const { createDrive } = require('./gdrive');
const { createSync } = require('./sync/sync');
const { trimEdges, spineColor, glowColor } = require('./cover-tools');
const { createLog } = require('./log');
const { checkForUpdate, downloadUpdate } = require('./updates');
const edition = require('./edition');
const { fetchNews } = require('./news');
const { findBrowsers, readBrowser, readHtml } = require('./bookmarks');
const { createCounts, ADDRESS: COUNT_ADDRESS } = require('./counts');
const pkg = require('../package.json');

// Report a problem, Suggest an idea and Tell us what you think, from inside the
// app: messages go to Shelfish's own small service (server/report/worker.mjs on
// Cloudflare), which files them in a private inbox. Empty = no service: problems
// and ideas then open GitHub's forms, and feedback isn't offered.
// SHELF_REPORT_URL replaces it in tests ("off" = none).
const REPORT_URL = 'https://shelfish-reports.shelfish-contact.workers.dev';
const i18n = require('./renderer/i18n.js');

// Words in the user's language (src/locales/<language>.json): the one chosen
// in the ... menu (settings.language), or else the system's own language when
// Shelfish has it, or else English. SHELF_LOCALES_DIR / SHELF_SYSTEM_LANG are for tests.
const LOCALES = process.env.SHELF_LOCALES_DIR || path.join(__dirname, 'locales');
const readWords = (lang) => { try { return JSON.parse(fs.readFileSync(path.join(LOCALES, lang + '.json'), 'utf8')); } catch { return null; } };
const WORDS = { lang: 'en', english: readWords('en') || {} };
WORDS.words = WORDS.english;
// Tests only: a made-up language file (longer words) to see where text gets cut off.
if (process.env.SHELF_WORDS_FILE) WORDS.words = JSON.parse(fs.readFileSync(process.env.SHELF_WORDS_FILE, 'utf8'));
i18n.setWords(WORDS);

// The languages Shelfish has: [{ id: 'en', name: 'English' }, ...], each named in itself.
// i18n: language.name
function languages() {
  let files = [];
  try { files = fs.readdirSync(LOCALES).filter((f) => /^[a-z]{2,3}(-[A-Z]{2})?\.json$/.test(f)); } catch { /* none: English only */ }
  const list = files.map((f) => f.slice(0, -5)).map((id) => ({ id, name: ((readWords(id) || {}).language || {}).name || id }));
  if (!list.some((l) => l.id === 'en')) list.push({ id: 'en', name: 'English' }); // text-ok: its own name
  return list.sort((a, b) => (a.id === 'en' ? -1 : b.id === 'en' ? 1 : a.name.localeCompare(b.name)));
}
// The system's language, if Shelfish has it ('es-ES' -> 'es'), else English.
function systemLanguage(have = languages().map((l) => l.id)) {
  const tags = process.env.SHELF_SYSTEM_LANG ? [process.env.SHELF_SYSTEM_LANG]
    : (app.getPreferredSystemLanguages ? app.getPreferredSystemLanguages() : []).concat(app.getLocale());
  for (const tag of tags) {
    const full = String(tag || '').replace('_', '-');
    if (have.includes(full)) return full;
    const base = full.split('-')[0].toLowerCase();
    if (have.includes(base)) return base;
  }
  return 'en';
}
// Loads the words for a choice ('auto' or a language id). The window asks for
// them again when it loads, so a change shows after a reload.
function useLanguage(choice) {
  const have = languages().map((l) => l.id);
  const lang = have.includes(choice) ? choice : systemLanguage(have);
  WORDS.lang = lang;
  WORDS.words = lang === 'en' ? WORDS.english : (readWords(lang) || WORDS.english);
  if (process.env.SHELF_WORDS_FILE) WORDS.words = JSON.parse(fs.readFileSync(process.env.SHELF_WORDS_FILE, 'utf8'));
  i18n.setWords(WORDS);
}
const { t } = i18n;
// The window asks for them once, before its scripts run (preload.js).
ipcMain.on('i18n:words', (event) => { event.returnValue = WORDS; });

const QUICK_ADD_KEYS = 'Control+Alt+S'; // text-ok: an accelerator
const PREVIEWS_AT_ONCE = 3;
const THEMES = ['system', 'light', 'dark'];
const BACKGROUND = { light: '#f4f5f7', dark: '#0d0e11' };
const LIBRARY_LOOKS = ['years', 'shelf', 'spines'];
const LIBRARY_SORTS = ['mine', 'size', 'title', 'author', 'rating', 'finished'];

let win = null;
let store = null;
let backup = null;
let drive = null; // Google Drive backups (gdrive.js)
let sync = null; // one shelf on every device, through Google Drive (sync/sync.js)
let counts = null; // anonymous counts (counts.js + counting/counting.js)
let rendererErrors = 0;
const UPDATE_CHECK_MS = 6 * 60 * 60 * 1000; // four times a day while open
const CONTACT_EMAIL = 'shelfish.contact@gmail.com'; // About's Email (the project's own address)
// Opening these runs a program, so an attachment like this is only shown in
// its folder (a file from the phone or a drop could be anything).
const RUNS_PROGRAMS = /\.(exe|com|bat|cmd|msi|msix|msp|appx|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|scr|pif|cpl|lnk|url|reg|jar|appref-ms|application|gadget|inf|scf|dll|sys|chm|iso|img|vhd|vhdx)$/i;
// Linux adds its own runnable files (scripts, AppImages, packages).
const RUNS_ON_LINUX = /\.(sh|bash|zsh|fish|run|bin|appimage|desktop|deb|rpm|py|pl|rb)$/i;

// Shelfish used to be called Shelf Bookmark. Done before anything else (the
// key in "Local State" must be in place before Electron reads it).
if (!edition.TEST) moveOldShelf(app.getPath('userData')); // Shelfish Test starts as a brand-new user
const log = createLog(app.getPath('userData'));
log.info('start', `${log.about(pkg.version).replace(/\n/g, ', ')}`);
// Errors nobody caught go into the error log, and the window offers to
// report them (once per start, app.js).
function mainError(err) {
  log.error('main', err);
  if (win && !win.isDestroyed()) win.webContents.send('app:error');
}
process.on('uncaughtException', mainError);
process.on('unhandledRejection', mainError);

// The UI is simple enough to draw without the GPU, and skipping the GPU
// process roughly halves memory use (measured: ~290 MB -> ~135 MB).
app.disableHardwareAcceleration();

// Attached files are shown in the window as shelf-file://files/<name>. The
// handler below only serves files from the shelf's own files folder.
protocol.registerSchemesAsPrivileged([{ scheme: 'shelf-file', privileges: { standard: true, secure: true } }]);

// Linux desktops match a window to its menu entry by this name (on Wayland the
// app id), so the taskbar shows Shelfish's icon instead of a blank one.
// (Electron sets its own name here first, so this always replaces it.)
if (process.platform === 'linux') process.env.CHROME_DESKTOP = 'shelfish.desktop';

// Only one Shelf at a time: opening it again just brings the window forward.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => globalShortcut.unregisterAll());
}

// The first time Shelfish starts on a PC that has a Shelf Bookmark shelf, it
// copies it over: shelf.json (+ its .bak), the files folder, and "Local State"
// (Electron's key for its own encrypted data, such as cookies).
// The old folder is only read and stays as it was, so nothing can be lost.
// shelf.json is written last: a copy cut short is simply done again next time.
function moveOldShelf(dir) {
  const target = path.join(dir, 'shelf.json');
  if (fs.existsSync(target)) return;
  const from = path.join(app.getPath('appData'), 'Shelf Bookmark'); // text-ok: a folder name
  if (path.resolve(from).toLowerCase() === path.resolve(dir).toLowerCase() || !fs.existsSync(path.join(from, 'shelf.json'))) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(path.join(from, 'files'))) fs.cpSync(path.join(from, 'files'), path.join(dir, 'files'), { recursive: true, force: false });
    for (const name of ['shelf.json.bak', 'Local State']) { // text-ok: file names
      if (fs.existsSync(path.join(from, name)) && !fs.existsSync(path.join(dir, name))) fs.copyFileSync(path.join(from, name), path.join(dir, name));
    }
    const text = fs.readFileSync(path.join(from, 'shelf.json'), 'utf8');
    let out = text;
    try {
      const data = JSON.parse(text);
      // Backups go to "Shelfish backups" from today (the old copies stay where they are).
      data.settings = { ...(data.settings || {}), movedFrom: 'Shelf Bookmark', movedAt: new Date().toISOString() }; // text-ok: a value
      if (data.settings.backup) Object.assign(data.settings.backup, { last: '', lastAt: '', error: '' });
      out = JSON.stringify(data, null, 2);
    } catch {
      // Unreadable: copied as it is; the store falls back to the .bak copy.
    }
    fs.writeFileSync(`${target}.moving`, out);
    fs.renameSync(`${target}.moving`, target);
  } catch (err) {
    // Shelfish then starts as a new shelf; the old one is untouched.
    process.stderr.write(`Couldn't copy the Shelf Bookmark shelf: ${err.message}\n`); // text-ok: the log
  }
}

function start() {
  store = openStore(app.getPath('userData'), { appVersion: pkg.version });
  useLanguage(store.getAll().settings.language || 'auto');
  nativeTheme.themeSource = store.getAll().settings.theme;
  protocol.handle('shelf-file', (request) => {
    const name = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '');
    // A missing file (e.g. after restoring an old backup) is a plain 404; the
    // page then falls back to the illustration.
    return net.fetch(pathToFileURL(store.filePath(name)).toString())
      .catch(() => new Response('Not found', { status: 404 })); // text-ok: an HTTP answer
  });
  Menu.setApplicationMenu(null);
  // The page never needs the camera, microphone, location, notifications...
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  registerHandlers();
  createWindow();
  if (process.platform === 'linux') keepAppMenu();
  // Copy a link or take a screenshot (Win+Shift+S), then press this anywhere.
  // It can be turned off in Keyboard shortcuts, since it works inside other programs too.
  setQuickAddKey(store.getAll().settings.quickAddKey !== false);
  // Another program changed shelf.json while the app was open: show it.
  store.watch(() => {
    queueMissingPreviews();
    send('data:changed');
  });
  backup = createBackup(store);
  // A copy every day with no setup: into OneDrive when this PC has it (so it
  // reaches the cloud), else Documents, unless you chose another folder.
  // SHELF_BACKUP_DIR is for tests.
  if (!store.getAll().settings.backup.folder) backup.setFolder(process.env.SHELF_BACKUP_DIR || backup.defaultFolder(app.getPath('documents')));
  backup.schedule();
  drive = createDrive(store);
  drive.onWork((work) => { if (win && !win.isDestroyed()) win.webContents.send('google:work', work); });
  drive.onLoad((load) => { if (win && !win.isDestroyed()) win.webContents.send('sync:load', load); });
  drive.schedule();
  // Sync: this shelf and the shared copy in Google Drive become one (merge.js).
  sync = createSync({
    dir: app.getPath('userData'),
    store,
    drive,
    onApplied: () => {
      // Counting turned off on another device: off here too, number erased (as the switch does).
      const counting = store.getAll().settings.counting;
      if (counting && counting.on === false) counts.turnedOff();
      queueMissingPreviews();
      send('data:changed');
    },
    onStatus: (status) => send('sync:status', status),
    ask: async ({ count }) => (await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: [t('sync.goAhead'), t('sync.stopHere')],
      defaultId: 1,
      cancelId: 1,
      message: t('sync.manyAsk', { count }),
      detail: t('sync.manyDetail'),
    })).response === 0,
    log: (message) => log.error('sync', message),
    // In front = the window is open and not minimised: then sync looks every 10 s, else every 2 min.
    inFront: () => Boolean(win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()),
    ...(process.env.SHELF_SYNC_SOON ? { soonMs: Number(process.env.SHELF_SYNC_SOON), everyMs: Number(process.env.SHELF_SYNC_EVERY) || 120000 } : {}),
  });
  sync.start();
  app.on('before-quit', (event) => {
    // Send the last changes first (a few seconds at most), then close.
    if (sync.flushed) return;
    event.preventDefault();
    sync.flushed = true;
    sync.flush().finally(() => app.quit());
  });
  // Anonymous counts: at most one small message a day (counts.js). Never in
  // Shelfish Test. SHELF_COUNT_API replaces the address in tests ("off" = none),
  // SHELF_COUNT_DELAY (ms) makes it look that often instead (tests).
  counts = createCounts({
    dir: app.getPath('userData'),
    version: pkg.version,
    isOn: () => !(store.getAll().settings.counting && store.getAll().settings.counting.on === false),
    shelfSize: () => store.getAll().items.length,
    send: sendCount,
    test: edition.TEST,
    letter: process.env.SHELF_COUNTS_LETTER !== 'off',
    log: (message) => log.error('counts', message),
  });
  counts.setup();
  const countEvery = Number(process.env.SHELF_COUNT_DELAY) || 0;
  setTimeout(() => counts.tick().catch(() => {}), countEvery || 90000);
  setInterval(() => counts.tick().catch(() => {}), countEvery || 3600000);
  app.on('before-quit', () => counts.flush());
  // A new version on the release page: say so once a day (a minute after start).
  setTimeout(announceUpdate, 60000);
  setInterval(announceUpdate, UPDATE_CHECK_MS);
  // The website's news file (news.js), at the same times. SHELF_NEWS_DELAY (ms) for tests.
  const newsEvery = Number(process.env.SHELF_NEWS_DELAY) || 0;
  setTimeout(readNews, newsEvery || 60000);
  setInterval(readNews, newsEvery || UPDATE_CHECK_MS);
}

// The one message counting.js may send (counts.js checked it is exactly the numbers).
async function sendCount(body) {
  const env = process.env.SHELF_COUNT_API;
  const url = env === undefined ? COUNT_ADDRESS : env;
  if (!url || url === 'off') return false;
  try {
    const res = await net.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Shelfish' }, // text-ok: a header
      body,
      signal: AbortSignal.timeout(20000),
    });
    return res.ok;
  } catch {
    return false; // offline: the same numbers go next time
  }
}

// Ctrl+Alt+S from any app, on or off. Returns whether Windows gave it to us
// (another program may already use the same keys).
let quickAddOn = false;
function setQuickAddKey(on) {
  if (globalShortcut.isRegistered(QUICK_ADD_KEYS)) globalShortcut.unregister(QUICK_ADD_KEYS);
  quickAddOn = false;
  if (!on) return false;
  quickAddOn = globalShortcut.register(QUICK_ADD_KEYS, async () => {
    showWindow();
    win.webContents.send('quick-add', { url: await clipboardUrl(), hasImage: await clipboard.has('image/png') });
  });
  return quickAddOn;
}

const updateCheck = () => (edition.TEST
  ? Promise.resolve({ error: t('main.testNoUpdate') })
  : checkForUpdate({ beta: store.getAll().settings.betaUpdates === true }));

async function announceUpdate() {
  const result = await updateCheck();
  if (result.error) return log.info('update', result.error);
  if (result.newer && store.getAll().settings.updateSkipped !== result.latest) send('update', result);
}

// News from the website (news.js): kept in settings.news, so it is there
// offline too, and the window hears when it changed. Offline: nothing changes.
async function readNews() {
  const news = await fetchNews();
  if (!news) return;
  if (JSON.stringify(news) === JSON.stringify(store.getAll().settings.news || null)) return;
  store.setSetting('news', news);
  send('news', news);
}

// A cover's two colours: the spine (main colour) and the book page's glow.
function coverColors(bytes) {
  if (!bytes) return { spine: '', glow: '' };
  const spine = spineColor(bytes);
  return { spine, glow: glowColor(bytes, spine) };
}

// A book got a new cover: work out its spine colour now (not the next time
// Spines is opened) and tell the window.
async function refreshSpine(id) {
  const item = store.getAll().items.find((it) => it.id === id);
  if (!item || !item.image) return;
  const bytes = await coverBytes(item.image);
  store.setSpines({ [id]: coverColors(bytes) });
  send('item:updated', store.getAll().items.find((it) => it.id === id));
}

// A cover's bytes: a file in the shelf (shelf-file://files/x.jpg) or a web address.
async function coverBytes(image) {
  if (image.startsWith('shelf-file:')) {
    const name = decodeURIComponent(new URL(image).pathname).replace(/^\/+/, '');
    return fs.promises.readFile(store.filePath(name)).catch(() => null);
  }
  if (!/^https?:\/\//i.test(image)) return null;
  const res = await net.fetch(image, { signal: AbortSignal.timeout(10000) }).catch(() => null);
  return res && res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

// The window opens the way you left it: same size and place, maximized if it
// was. A place on a screen that's no longer connected is forgotten.
// The very first time (nothing saved yet) it fills the screen the mouse is on:
// a fixed 1180x800 looked like a small box on a big external monitor.
function lastWindow() {
  const saved = store.getAll().settings.window;
  const b = saved && saved.bounds;
  const valid = b && [b.x, b.y, b.width, b.height].every(Number.isFinite);
  const onScreen = valid && screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width - 100 && b.x + b.width > a.x + 100 && b.y >= a.y - 10 && b.y < a.y + a.height - 100);
  if (onScreen) return { bounds: b, maximized: Boolean(saved.maximized) };
  // Un-maximized size: 1180x800, or smaller on a small screen, centred on that screen.
  const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const width = Math.min(1180, a.width);
  const height = Math.min(800, a.height);
  const bounds = { x: a.x + Math.round((a.width - width) / 2), y: a.y + Math.round((a.height - height) / 2), width, height };
  return { bounds, maximized: saved ? Boolean(saved.maximized) : true };
}

// Tests (SHELF_QUIET_WINDOW=1, set by tests/run.js) open the window far off
// screen, without taking focus or a taskbar button, so they don't get in the
// way of whatever you're doing. It still draws as usual. Not on Linux: there
// a window that far off stops drawing, and tests run on an unseen screen anyway.
const QUIET = process.env.SHELF_QUIET_WINDOW === '1';

// Linux: the picture for the window and the app menu. Running from the code it's
// build/icon.png; inside an AppImage or an installed package it's next to the app.
function linuxIcon() {
  const dir = process.env.APPDIR || '';
  return [
    path.join(__dirname, '..', 'build', 'icon.png'),
    dir && path.join(dir, 'usr', 'share', 'icons', 'hicolor', '512x512', 'apps', 'shelfish.png'),
    dir && path.join(dir, 'shelfish.png'),
    '/usr/share/icons/hicolor/512x512/apps/shelfish.png',
  ].find((f) => f && fs.existsSync(f)) || '';
}

// Linux AppImage: 3.1.1-3.3.0 offered to add Shelfish to the app menu
// (~/.local/share/applications/shelfish.desktop and its icon). 3.4.0 no longer
// asks: the AppImage catalog recommends leaving that to tools made for it
// (Gear Lever, AppImageLauncher). An entry someone already added keeps
// pointing at this AppImage at each start, in case it was moved.
function appMenu() {
  const image = process.env.APPIMAGE;
  const home = process.env.HOME;
  if (process.platform !== 'linux' || !image || !home) return null;
  const share = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const entry = path.join(share, 'applications', 'shelfish.desktop');
  const iconFile = path.join(share, 'icons', 'hicolor', '512x512', 'apps', 'shelfish.png');
  const add = () => {
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    fs.mkdirSync(path.dirname(iconFile), { recursive: true });
    const src = linuxIcon();
    if (src) fs.copyFileSync(src, iconFile);
    fs.writeFileSync(entry, [
      '[Desktop Entry]',
      'Type=Application', // text-ok-next: a .desktop file for Linux, not shown in the app
      'Name=Shelfish', // text-ok
      'Comment=Save the things worth your free time, then do them one at a time.', // text-ok
      `Exec="${image.replace(/(["`$\\])/g, '\\$1')}" %U`,
      `Icon=${src ? iconFile : 'shelfish'}`, // text-ok
      'Terminal=false', // text-ok
      'Categories=Office;',
      '',
    ].join('\n'));
  };
  const added = () => fs.existsSync(entry);
  const current = () => fs.readFileSync(entry, 'utf8').includes(`"${image.replace(/(["`$\\])/g, '\\$1')}"`);
  return { add, added, current };
}

// At start: an entry already added follows this AppImage if it was moved.
function keepAppMenu() {
  const menu = appMenu();
  try {
    if (menu && menu.added() && !menu.current()) menu.add();
  } catch (err) {
    log.error('app menu', err); // text-ok: the log
  }
}

function createWindow() {
  const icon = process.platform === 'linux' ? linuxIcon() : path.join(__dirname, '..', 'build', 'icon.png');
  const last = lastWindow();
  win = new BrowserWindow({
    ...last.bounds,
    ...(QUIET ? { ...(process.platform === 'linux' ? {} : { x: -10000, y: -10000 }), skipTaskbar: true } : {}),
    minWidth: 760,
    minHeight: 560,
    title: 'Shelfish', // text-ok: the name
    show: false,
    icon: fs.existsSync(icon) ? icon : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? BACKGROUND.dark : BACKGROUND.light,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.opensMaximized = last.maximized; // read by tests (a quiet test window never maximizes)
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    if (QUIET) win.showInactive();
    else {
      if (last.maximized) win.maximize();
      win.show();
    }
    queueMissingPreviews();
  });

  // Errors in the window go to the log; a crashed window is loaded again.
  win.webContents.on('console-message', (event) => {
    if (event.level !== 'error' || /net::|Failed to load resource/.test(event.message) || rendererErrors >= 50) return;
    rendererErrors += 1;
    log.error('window', `${event.message} (${path.basename(String(event.sourceId || ''))}:${event.lineNumber})`);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    log.error('window', `The window stopped (${details.reason}, exit ${details.exitCode}); loading it again.`); // text-ok: the log
    if (details.reason !== 'clean-exit' && !win.isDestroyed()) win.reload();
  });
  win.on('unresponsive', () => log.error('window', 'The window stopped responding.')); // text-ok: the log

  win.on('close', () => {
    store.setSetting('window', { bounds: win.getNormalBounds(), maximized: win.isMaximized() });
  });

  // Links never open inside the app; they go to the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:')) {
      event.preventDefault();
      openExternal(url);
    }
  });
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  if (QUIET) return;
  win.show();
  win.focus();
}

// Requests are answered only for the app's own page (src/renderer), never for
// anything else that might end up in the window.
const PAGE = pathToFileURL(path.join(__dirname, 'renderer')).toString();
function fromOurPage(event) {
  const url = (event.senderFrame && event.senderFrame.url) || '';
  return url.startsWith(PAGE);
}
const handle = (channel, fn) => ipcMain.handle(channel, (event, ...args) => {
  if (!fromOurPage(event)) {
    log.error('ipc', `Refused ${channel} from ${String(event.senderFrame && event.senderFrame.url).slice(0, 80)}`); // text-ok: the log
    throw new Error('Not allowed'); // text-ok: never reaches a person (only another page)
  }
  return fn(event, ...args);
});

// What the page gets: everything except the secrets it never needs (the
// phone bot's key, the sealed Google sign-in).
function forPage(data) {
  const s = data.settings || {};
  return {
    ...data,
    settings: {
      ...s,
      telegram: { ...(s.telegram || {}), token: s.telegram && s.telegram.token ? 'set' : '' },
      google: { ...(s.google || {}), refresh: '' },
    },
  };
}

function registerHandlers() {
  handle('data:get', () => forPage(store.getAll()));
  handle('categories:save', (_e, list) => store.saveCategories(list));
  // The Trash: delete moves things there, Restore brings them back.
  const idList = (ids) => (Array.isArray(ids) ? ids.map(String) : []);
  handle('items:delete', (_e, ids) => store.deleteItems(idList(ids)));
  handle('items:restore', (_e, ids) => store.restoreItems(idList(ids)));
  handle('trash:get', () => store.getAll().trash);
  handle('items:update', (_e, list) => {
    const cats = new Set(store.getAll().categories.map((c) => c.id));
    return store.updateItems((Array.isArray(list) ? list : []).filter((c) => c && (!('category' in c) || cats.has(c.category))));
  });
  // Deleting for good asks first: there is no Undo after this.
  handle('trash:empty', async (_e, ids) => {
    const trash = store.getAll().trash;
    const count = Array.isArray(ids) ? trash.filter((item) => ids.includes(item.id)).length : trash.length;
    if (!count) return trash;
    const one = count === 1 && Array.isArray(ids) ? trash.find((item) => ids.includes(item.id)) : null;
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      title: t('main.deleteTitle'),
      message: one ? t('main.deleteOne', { title: one.label || one.title || one.url }) : t('main.deleteN', { count }),
      detail: t('main.cantUndo'),
      buttons: [t('main.deleteButton'), t('main.cancel')],
      defaultId: 1,
      cancelId: 1,
    });
    if (response !== 0) return null;
    return store.emptyTrash(Array.isArray(ids) ? idList(ids) : undefined);
  });
  handle('items:reorder', (_e, ids, field) => store.reorder(Array.isArray(ids) ? ids.map(String) : [], field));
  // Settings shows whether Ctrl+Alt+S is on and whether it really works.
  handle('shortcut:status', () => ({ keys: 'Ctrl+Alt+S', on: store.getAll().settings.quickAddKey !== false, working: quickAddOn }));
  // The ... menu's Language row: what there is and what is chosen.
  handle('language:list', () => ({ choice: store.getAll().settings.language || 'auto', current: WORDS.lang, system: systemLanguage(), languages: languages() }));
  handle('setting:set', (_e, key, value) => {
    // Only the small view preferences the page may change on its own.
    if (key === 'shelfViews' && value && typeof value === 'object') store.setSetting('shelfViews', value);
    if (key === 'weeklyGoal' && Number.isInteger(value) && value >= 1 && value <= 7) store.setSetting('weeklyGoal', value);
    if (key === 'libraryLook' && LIBRARY_LOOKS.includes(value)) store.setSetting('libraryLook', value);
    if (key === 'librarySort' && LIBRARY_SORTS.includes(value)) store.setSetting('librarySort', value);
    if (key === 'libraryShow' && ['all', 'read', 'reading', 'unread'].includes(value)) store.setSetting('libraryShow', value);
    if (key === 'libraryPiles' && typeof value === 'boolean') store.setSetting('libraryPiles', value);
    if (key === 'librarySpines' && ['fall', 'stand', 'flat'].includes(value)) store.setSetting('librarySpines', value);
    if (key === 'bookcaseSeed' && typeof value === 'string' && /^[a-z0-9]{1,16}$/.test(value)) store.setSetting('bookcaseSeed', value);
    if (key === 'hintSeen' && typeof value === 'string' && /^[a-z-]{1,24}$/.test(value)) {
      const seen = store.getAll().settings.hints || [];
      if (!seen.includes(value) && seen.length < 50) store.setSetting('hints', [...seen, value]);
    }
    if (key === 'hintsReset' && value === true) store.setSetting('hints', []);
    if (key === 'betaUpdates' && typeof value === 'boolean') store.setSetting('betaUpdates', value);
    if (key === 'feedback' && value && typeof value === 'object') {
      // The Home card's answers (report.js): days, a count and a switch, nothing else.
      const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
      store.setSetting('feedback', {
        since: day(value.since), closedAt: day(value.closedAt), answered: day(value.answered),
        closes: Number.isInteger(value.closes) && value.closes >= 0 && value.closes < 1000 ? value.closes : 0,
        never: value.never === true,
      });
    }
    if (key === 'androidCard' && value && typeof value === 'object') {
      // The Home card about Shelfish for Android (phone.js): closed before or after launch.
      store.setSetting('androidCard', { soon: value.soon === true, launch: value.launch === true });
    }
    if (key === 'firstWeek' && value && typeof value === 'object') {
      // The first week's cards on Home (report.js): a day and three switches, nothing else.
      store.setSetting('firstWeek', {
        off: value.off === true, helloDone: value.helloDone === true, wrote: value.wrote === true,
        hello: typeof value.hello === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.hello) ? value.hello : '',
      });
    }
    if (key === 'language' && (value === 'auto' || languages().some((l) => l.id === value))) {
      store.setSetting('language', value);
      useLanguage(value);
      // The page has its words from when it loaded: load it again (after this answer).
      setTimeout(() => win && !win.isDestroyed() && win.webContents.reload(), 50);
    }
    if (key === 'quickAddKey' && typeof value === 'boolean') {
      store.setSetting('quickAddKey', value);
      setQuickAddKey(value);
    }
    if (key === 'welcome' && value === false) {
      store.setSetting('welcome', false);
      store.setSetting('welcomeSeen', true);
    }
  });
  handle('note:add', (_e, itemId, note) => store.addNote(itemId, note || {}));
  handle('note:update', (_e, itemId, noteId, input) => store.updateNote(itemId, noteId, input || {}));
  handle('note:delete', (_e, itemId, noteId, opts) => store.deleteNote(itemId, noteId, { undo: Boolean(opts && opts.undo) }));
  handle('character:save', (_e, itemId, character) => store.saveCharacter(itemId, character || {}));
  handle('character:delete', (_e, itemId, characterId) => store.deleteCharacter(itemId, characterId));
  // Several pictures at once (Gallery: manga panels, page photos).
  handle('images:pick', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: t('main.addPictures'),
      filters: [{ name: t('main.pictures'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp'] }],
      properties: ['openFile', 'multiSelections'],
    });
    return canceled ? [] : filePaths.map((p) => store.addFile(p));
  });

  // Daily backup.
  handle('backup:status', () => backup.status());
  handle('backup:now', () => backup.run(true));
  // The welcome on a new PC: a backup from your other PC in OneDrive or Google
  // Drive? The page only learns the day, the count and the cloud's name.
  handle('backup:found', () => {
    if (!store.getAll().settings.welcome) return null;
    const found = backup.findInClouds();
    return found ? { day: found.day, count: found.count, cloud: found.cloud.name } : null;
  });
  handle('backup:restore-found', async () => {
    if (!store.getAll().settings.welcome) return { restored: false };
    const found = backup.findInClouds();
    if (!found) return { restored: false, error: t('main.backupGone') };
    const parsed = JSON.parse(fs.readFileSync(found.file, 'utf8'));
    const s = parsed.settings || {};
    // Made safe for this PC: the phone bot waits until you press Use it here
    // (two PCs can't both listen to it), the window place belongs to the other screen, and
    // backups keep going to the cloud folder the shelf came from.
    if (s.telegram && s.telegram.token) s.telegram.paused = true;
    delete s.gdrive; // the old Google sign-in, gone since 2.5.0
    s.window = null;
    s.backup = { ...(s.backup || {}), folder: found.cloud.path, last: '', lastAt: '', error: '' };
    Object.assign(s, { welcome: false, welcomeSeen: true });
    parsed.settings = s;
    await restoreAlone(found.file, parsed);
    return { restored: true, count: parsed.items.length, day: found.day, cloud: found.cloud.name };
  });
  // Puts a backup in place of the shelf: the current shelf is kept aside first,
  // and pictures the backup has that are missing here are copied back.
  function restoreShelf(from, parsed) {
    fs.copyFileSync(store.file, `${store.file}.before-restore-${Date.now()}`);
    const filesBackup = from && path.join(path.dirname(path.dirname(from)), 'files');
    if (filesBackup && fs.existsSync(filesBackup)) {
      for (const name of fs.readdirSync(filesBackup)) {
        const target = path.join(store.filesDir, name);
        if (!fs.existsSync(target)) fs.copyFileSync(path.join(filesBackup, name), target);
      }
    }
    fs.writeFileSync(store.file, JSON.stringify(parsed, null, 2));
    store.reload();
  }
  // With no sync going on, and Sync turned off after: syncing now would bring back
  // everything newer that the backup doesn't have, and the restore would be undone.
  function restoreAlone(from, parsed) {
    return sync.alone(async () => {
      restoreShelf(from, parsed);
      sync.reset();
    });
  }
  // The restore question says so when Sync is on here.
  const syncOffWords = () => (sync.status().on ? ` ${t('main.syncOffHere')}` : '');
  // Restore: pick a backup's shelf.json yourself (Settings).
  handle('backup:restore', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: t('main.restoreTitle'),
      defaultPath: backup.root() || app.getPath('documents'),
      filters: [{ name: t('main.backupFile'), extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (canceled || !filePaths.length) return { restored: false };
    const from = filePaths[0];
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(from, 'utf8'));
      if (!Array.isArray(parsed.items)) throw new Error('no items'); // text-ok: caught just below
    } catch {
      return { restored: false, error: t('main.notBackup') };
    }
    const day = path.basename(path.dirname(from));
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: [t('main.restore'), t('main.cancel')],
      defaultId: 1,
      cancelId: 1,
      message: t('main.replaceAsk'),
      detail: t('main.replaceDetail', { count: parsed.items.length, day }) + syncOffWords(),
    });
    if (response !== 0) return { restored: false };
    await restoreAlone(from, parsed);
    return { restored: true, count: parsed.items.length, day };
  });
  // The welcome's "Start empty" and the menu's "Remove the examples".
  handle('shelf:start-empty', () => {
    const result = store.removeExamples();
    return { ...result, data: forPage(result.data) };
  });
  handle('shelf:put-back', (_e, removed) => forPage(store.putBack(removed)));
  handle('backup:open', () => backup.root() && shell.openPath(backup.root()));

  // Google Drive (gdrive.js): sign in with Google, a copy every day.
  handle('google:status', () => drive.status());
  handle('google:now', () => drive.backup(true));
  handle('google:disconnect', async () => {
    sync.reset(); // no sign-in, no sync
    return drive.disconnect();
  });
  // The password lock on what's in Drive (sync/lock.js, gdrive.js). Answers
  // carry the Google status, plus { recovery } once, or { error }.
  const lockWords = (value) => typeof value === 'string' && value.length >= 1 && value.length <= 1024;
  const lockStep = async (fn) => {
    try {
      return await sync.alone(fn);
    } catch (err) {
      return { ...drive.status(), error: err.message };
    }
  };
  handle('google:lock-check', () => drive.checkLock());
  // Copy the recovery code (only something shaped like one).
  handle('google:copy-code', async (_e, code) => {
    if (typeof code !== 'string' || !/^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/.test(code)) return false;
    await clipboard.writeText(code);
    return true;
  });
  handle('google:lock-on', (_e, password) => (lockWords(password) ? lockStep(() => drive.lockOn(password)) : drive.status()));
  // While every file is being locked or unlocked, nothing else may start: say so at once.
  const busyNow = () => (drive.busy() ? { ...drive.status(), error: t('backups.lockBusy') } : null);
  handle('google:lock-change', (_e, password) => busyNow() || (lockWords(password) ? lockStep(() => drive.changePassword(password)) : drive.status()));
  handle('google:unlock', async (_e, secret) => {
    if (!lockWords(secret)) return { ok: false, ...drive.status() };
    const result = await drive.unlock(secret).catch((err) => ({ ok: false, ...drive.status(), error: err.message }));
    if (result.ok) sync.unlocked(); // "locked" goes away at once, and what waited is sent
    return result;
  });
  handle('google:lock-off', async () => {
    if (busyNow()) return busyNow();
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: [t('backups.lockRemove'), t('main.cancel')],
      defaultId: 1,
      cancelId: 1,
      message: t('backups.lockRemoveAsk'),
      detail: t('backups.lockRemoveDetail'),
    });
    if (response !== 0) return drive.status();
    return lockStep(() => drive.lockOff());
  });
  // Sync (sync/sync.js): the switch in Backups, and Sync now.
  handle('sync:status', () => sync.status());
  handle('sync:set-on', (_e, on) => sync.setOn(on === true));
  handle('sync:now', async () => {
    await sync.run();
    return sync.status();
  });
  handle('google:connect', async () => {
    try {
      return await drive.connect();
    } catch (err) {
      return { ...drive.status(), error: err.message };
    }
  });
  // Restore the newest copy in Drive: from the welcome on a new PC (signs in
  // first), or from Settings (asks first). The shelf as it is now is kept aside.
  handle('google:restore', async (_e, fromWelcome) => {
    const now = store.getAll().settings;
    if (fromWelcome && !now.welcome) return { restored: false };
    let found;
    try {
      found = await drive.newest({ signInFirst: Boolean(fromWelcome) });
    } catch (err) {
      // locked: the copy needs its password first (the welcome asks for it).
      return { restored: false, error: err.message, locked: err.code === 'locked' };
    }
    if (!found) return { restored: false, error: t('main.noDriveBackup') };
    const { parsed, day } = found;
    if (!fromWelcome) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        buttons: [t('main.restore'), t('main.cancel')],
        defaultId: 1,
        cancelId: 1,
        message: t('main.replaceDriveAsk'),
        detail: t('main.replaceDetail', { count: parsed.items.length, day }) + syncOffWords(),
      });
      if (response !== 0) return { restored: false };
    }
    try {
      await drive.fetchFiles();
    } catch (err) {
      return { restored: false, error: t('main.picturesFailed', { error: err.message }) };
    }
    // Made safe for this PC: the phone bot waits until you press Use it here,
    // the window place and backup folder are this PC's, and the Google sign-in
    // is the one just made here (the copy's is sealed to the PC it came from).
    const s = parsed.settings || {};
    const mine = now.google || {};
    if (s.telegram && s.telegram.token && fromWelcome) s.telegram.paused = true;
    delete s.gdrive;
    s.window = fromWelcome ? null : now.window;
    s.backup = now.backup;
    const sameAccount = s.google && s.google.email && s.google.email === mine.email;
    s.google = { ...mine, uploaded: sameAccount ? (s.google.uploaded || []) : (mine.uploaded || []), last: '', lastAt: mine.lastAt || '', error: '' };
    Object.assign(s, { welcome: false, welcomeSeen: true, seenVersion: now.seenVersion });
    parsed.settings = s;
    await restoreAlone(null, parsed);
    return { restored: true, count: parsed.items.length, day };
  });
  handle('backup:cloud', (_e, id) => backup.useCloud(String(id)));
  handle('backup:choose', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: t('main.chooseFolder'),
      properties: ['openDirectory', 'createDirectory'],
    });
    return canceled || !filePaths.length ? backup.status() : backup.setFolder(filePaths[0]);
  });

  // Bookmarks from the browsers on this PC, or from an exported .html file.
  handle('bookmarks:browsers', () => findBrowsers().map(({ id, name, count }) => ({ id, name, count })));
  handle('bookmarks:read', (_e, id) => {
    const browser = findBrowsers().find((b) => b.id === String(id));
    return browser ? readBrowser(browser) : [];
  });
  handle('bookmarks:file', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: t('main.chooseBookmarks'),
      filters: [{ name: t('main.bookmarksFilter'), extensions: ['html', 'htm'] }],
      properties: ['openFile'],
    });
    if (canceled || !filePaths.length) return null;
    return readHtml(fs.readFileSync(filePaths[0], 'utf8'));
  });
  handle('bookmarks:add', (_e, list) => {
    const added = store.addItems((Array.isArray(list) ? list : []).filter((b) => /^https?:\/\//i.test(String(b && b.url))).map((b) => ({
      title: b.title, url: b.url, category: b.category, toSort: b.folder || t('main.bookmarksFilter'), status: 'want', time: 'quick',
      ...(b.addedAt ? { createdAt: b.addedAt } : {}),
    })));
    for (const item of added) queuePreview(item.id);
    return added;
  });
  handle('items:sort', (_e, ids, category) => {
    if (!store.getAll().categories.some((c) => c.id === category)) return [];
    return store.sortItems(Array.isArray(ids) ? ids.map(String) : [], category);
  });

  handle('item:save', (_e, input) => {
    const item = store.saveItem(input);
    if (item.url && !item.fetchedAt) queuePreview(item.id);
    if (item.kind && item.image && item.spineFor !== `${item.image}${SPINE_VERSION}`) refreshSpine(item.id);
    return item;
  });

  // Undo right after Done (before = { status, at, later } from just before it).
  handle('item:undo-done', (_e, id, before) => store.undoDone(String(id), before && typeof before === 'object' ? before : {}));

  // A cover's colour without saving anything (Edit shows it as soon as you pick a cover).
  handle('covers:color', async (_e, image) => {
    const bytes = await coverBytes(String(image || ''));
    return bytes ? spineColor(bytes) : '';
  });

  // Opens the link in the browser, or the attached file in its usual app.
  handle('item:open', (_e, id) => {
    const item = store.markOpened(id);
    if (item && item.url) openExternal(item.url);
    else if (item && item.file) openAttachment(item.file);
    return item;
  });

  handle('link:open', (_e, url) => openExternal(url));
  handle('file:open', (_e, name) => openAttachment(String(name || '')));

  // About: version, What's new, updates, the error log, Report a problem.
  handle('about:get', () => ({ version: pkg.version, seen: store.getAll().settings.seenVersion || '', readOnly: store.readOnly, email: CONTACT_EMAIL }));
  // About's Email: the one contact address, copied (it can't copy anything else).
  handle('contact:copy', async () => {
    await clipboard.writeText(CONTACT_EMAIL);
    return CONTACT_EMAIL;
  });
  // About's licences: Chromium's (and its parts') are one big file Electron puts
  // next to Shelfish.exe. Shown in its folder; nothing opens from here.
  handle('legal:chromium', () => {
    const file = path.join(path.dirname(process.execPath), 'LICENSES.chromium.html');
    if (fs.existsSync(file)) shell.showItemInFolder(file);
    return fs.existsSync(file);
  });
  handle('about:seen', () => {
    store.setSetting('seenVersion', pkg.version);
    return true;
  });
  handle('update:check', () => updateCheck());
  // Update now (Windows): download the installer, check its fingerprint, run it
  // quietly (it keeps the install folder, shortcuts and the shelf, which lives
  // in AppData and is never touched by an installer) and close, so it can
  // replace the program; it starts Shelfish again when it's done. The version
  // is looked up again here, never taken from the page.
  let installing = false;
  handle('update:install', async () => {
    if (process.platform !== 'win32') return { error: t('main.updateOtherSystem') };
    if (installing) return { error: t('main.updateBusy') };
    installing = true;
    try {
      const info = await updateCheck();
      if (info.error) return { error: info.error };
      if (!info.newer) return { error: t('main.newest') };
      let last = 0;
      const got = await downloadUpdate(info, (done, total) => {
        const now = Date.now();
        if (now - last < 150 && done !== total) return;
        last = now;
        send('update:progress', { done, total });
      });
      if (got.error) return { error: got.error };
      log.info('update', `installing ${info.latest}`);
      const args = ['/S', '--updated', '--force-run'];
      if (process.env.SHELF_UPDATE_RUN_LOG) { // tests: say what would run, run nothing
        fs.writeFileSync(process.env.SHELF_UPDATE_RUN_LOG, JSON.stringify({ file: got.file, args }));
        return { ok: true };
      }
      require('child_process').spawn(got.file, args, { detached: true, stdio: 'ignore' }).unref();
      setTimeout(() => app.quit(), 400);
      return { ok: true };
    } finally {
      installing = false;
    }
  });
  handle('update:skip', (_e, version) => {
    store.setSetting('updateSkipped', String(version || ''));
    return true;
  });
  handle('log:open', () => {
    fs.mkdirSync(log.dir, { recursive: true });
    return shell.openPath(log.dir);
  });
  // The report is copied for you to paste into a message: you see all of it,
  // nothing is sent by Shelfish itself.
  handle('problem:report', async () => {
    const report = `${log.about(pkg.version)}\n\nRecent log:\n${log.recent(60) || '(empty)'}`; // text-ok: the report is read by the developer
    await clipboard.writeText(report); // async in Electron 45
    return { report, url: (pkg.bugs && pkg.bugs.url) || '' };
  });
  // The in-app report window. The log it shows is the exact text that is sent
  // when the tick box is on (the user's home folder is replaced by ~).
  let reportLog = '';
  let reportSending = false;
  const reportUrl = () => {
    const env = process.env.SHELF_REPORT_URL;
    const url = env === undefined ? REPORT_URL : env;
    return url && url !== 'off' ? url : '';
  };
  handle('report:get', () => {
    const home = require('os').homedir();
    reportLog = `${log.about(pkg.version)}\n\n${log.recent(40) || '(empty)'}`.split(home).join('~'); // text-ok: the report is read by the developer
    return { available: Boolean(reportUrl()), log: reportLog };
  });
  handle('report:send', async (_e, input) => {
    const url = reportUrl();
    if (!url) return { ok: false, why: 'off' };
    if (reportSending) return { ok: false, why: 'busy' };
    const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const report = {
      app: 'shelfish',
      kind: ['problem', 'idea', 'feedback'].includes(input && input.kind) ? input.kind : 'problem',
      version: pkg.version,
      system: log.about(pkg.version).split('\n')[1] || '',
      title: text(input && input.title, 120),
      body: text(input && input.body, 4000),
      email: text(input && input.email, 200),
      log: input && input.withLog && input.kind === 'problem' ? reportLog.slice(-8000) : '',
    };
    if (!report.title || !report.body) return { ok: false, why: 'bad' };
    reportSending = true;
    try {
      const res = await net.fetch(`${url.replace(/\/+$/, '')}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Shelfish' }, // text-ok: a header
        body: JSON.stringify(report),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Number.isInteger(data.number) && /^https:\/\/github\.com\//.test(String(data.url))) return { ok: true, number: data.number, url: data.url };
      const why = { 429: 'limit', 503: 'off', 400: 'bad', 413: 'bad' }[res.status] || 'busy';
      log.error('report', `Report not sent: ${res.status} ${data.error || ''}`); // text-ok: the log
      return { ok: false, why };
    } catch (err) {
      log.error('report', `Report not sent: ${err.message}`); // text-ok: the log
      return { ok: false, why: 'offline' };
    } finally {
      reportSending = false;
    }
  });
  handle('idea:url', () => `${pkg.homepage}/issues/new?template=idea.yml`);

  // Anonymous counts (counts.js): the window in the ... menu and the letter.
  handle('counts:status', () => counts.status());
  handle('counts:use', (_e, part) => counts.use(String(part)));
  handle('counts:set-on', (_e, on) => {
    store.setSetting('counting', { ...(store.getAll().settings.counting || {}), on: on === true });
    if (on !== true) counts.turnedOff();
    return counts.status();
  });
  handle('counts:intro-seen', () => counts.introShown());
  handle('counts:restore', () => {
    counts.restore();
    store.setSetting('counting', { ...(store.getAll().settings.counting || {}), on: true });
    return counts.status();
  });
  handle('counts:code', () => counts.code());
  handle('counts:copy', async () => {
    await clipboard.writeText(counts.code().text);
    return true;
  });
  handle('counts:show', () => {
    if (fs.existsSync(counts.file)) shell.showItemInFolder(counts.file);
    else shell.openPath(path.dirname(counts.file));
  });
  handle('counts:github', () => `${pkg.homepage}/blob/v${pkg.version}/src/counting/counting.js`);

  handle('clipboard:url', () => clipboardUrl());

  // Attaching files: picked in a dialog, dropped on the window, or pasted screenshots.
  handle('file:pick', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { title: t('main.attach'), properties: ['openFile'] });
    return canceled || !filePaths.length ? null : store.addFile(filePaths[0]);
  });
  handle('file:add', (_e, sourcePath) => {
    const stat = fs.statSync(String(sourcePath), { throwIfNoEntry: false });
    return stat && stat.isFile() ? store.addFile(sourcePath) : null;
  });
  handle('clipboard:image', async () => {
    const png = await clipboardPng();
    return png ? store.addImage(png) : null;
  });
  // A picture for an item's card, picked from disk.
  handle('image:pick', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: t('main.choosePicture'),
      filters: [{ name: t('main.pictures'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp'] }],
      properties: ['openFile'],
    });
    return canceled || !filePaths.length ? null : store.addFile(filePaths[0]);
  });

  // 'system' follows Windows; the page's CSS follows whatever this is set to.
  handle('theme:set', (_e, theme) => {
    if (!THEMES.includes(theme)) return;
    nativeTheme.themeSource = theme;
    store.setSetting('theme', theme);
    win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? BACKGROUND.dark : BACKGROUND.light);
  });

  handle('preview:fetch', async (_e, url) => {
    if (!/^https?:\/\//i.test(String(url))) return null;
    try {
      return await fetchPreview(url, userAgent());
    } catch {
      return null;
    }
  });

  // Book and manga covers by title; [] when offline or nothing found.
  handle('covers:search', async (_e, query, kind, quick) => {
    try {
      return await searchCovers(query, kind, Boolean(quick));
    } catch {
      return [];
    }
  });
  // Keeps a copy of a chosen cover in the files folder; null if it can't be fetched.
  handle('covers:save', async (_e, url) => {
    try {
      const cover = await downloadCover(url);
      return cover ? store.addCover(cover.bytes, cover.ext) : null;
    } catch {
      return null;
    }
  });

  // A cover without its plain light border (a screenshot's white margin),
  // saved as a new file; null when there was nothing to cut.
  handle('covers:trim', async (_e, image) => {
    const bytes = await coverBytes(String(image || ''));
    const trimmed = bytes && trimEdges(bytes);
    return trimmed ? store.addCover(trimmed, '.jpg') : null;
  });

  // Spine colours for the Library's Spines look, worked out once per cover.
  handle('covers:spines', async (_e, ids) => {
    const colors = {};
    for (const id of Array.isArray(ids) ? ids.map(String) : []) {
      const item = store.getAll().items.find((it) => it.id === id);
      if (!item || !item.image) continue;
      const bytes = await coverBytes(item.image);
      colors[id] = coverColors(bytes);
    }
    store.setSpines(colors);
    return colors;
  });

  // Refresh all: the screen is redrawn once at the end, not after every link
  // (redrawing for each one made the app stutter for a few seconds).
  handle('previews:refresh', () => {
    bulk = true;
    for (const item of store.getAll().items) if (item.url) queuePreview(item.id);
    if (!running && !queue.length) bulk = false;
  });

  handle('data:folder', () => shell.showItemInFolder(store.file));

  handle('data:export', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: t('main.export'),
      defaultPath: path.join(app.getPath('documents'), `shelf-${day}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return null;
    // Your bot's key and Google sign-in stay out of exports.
    const all = store.getAll();
    const settings = {
      ...all.settings,
      telegram: { ...all.settings.telegram, token: '' },
      google: { ...(all.settings.google || {}), refresh: '' },
    };
    const { trash, forgotten, ...rest } = all; // the Trash and sync's list of deletes stay behind
    fs.writeFileSync(filePath, JSON.stringify({ ...rest, settings }, null, 2));
    return filePath;
  });

  handle('data:import', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: t('main.import'),
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (canceled || !filePaths.length) return null;
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
    } catch {
      throw new Error(t('main.notJson'));
    }
    picturesToFiles(parsed);
    const added = store.importData(parsed);
    queueMissingPreviews();
    return { added };
  });
}

// The phone's "Save a copy" carries its pictures inside, as data: text. Here a
// picture is a file in files\, so each one becomes a file before the import
// (else shelf.json would hold every picture as text). Anything that isn't a
// picture is dropped.
const PICTURE_TEXT = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/;
const PICTURE_EXT = { png: '.png', jpeg: '.jpg', webp: '.webp', gif: '.gif' };
function pictureFile(value) {
  const m = PICTURE_TEXT.exec(String(value || ''));
  if (!m) return '';
  return store.addCover(Buffer.from(m[2], 'base64'), PICTURE_EXT[m[1]]).file;
}
function picturesToFiles(parsed) {
  const isText = (v) => String(v || '').startsWith('data:');
  for (const item of Array.isArray(parsed && parsed.items) ? parsed.items : []) {
    if (!item || typeof item !== 'object') continue;
    if (isText(item.image)) {
      const name = pictureFile(item.image);
      item.image = name ? `shelf-file://files/${encodeURIComponent(name)}` : '';
    }
    for (const entry of [...(Array.isArray(item.notes) ? item.notes : []), ...(Array.isArray(item.characters) ? item.characters : [])]) {
      if (entry && isText(entry.photo)) entry.photo = pictureFile(entry.photo);
    }
  }
  return parsed;
}

// --- Link previews -------------------------------------------------------
// Items saved without a preview (the starter list, or anything added offline)
// are fetched in the background, a few at a time, and the window is told
// about each one as it arrives.
const queue = [];
let running = 0;
let bulk = false; // a Refresh link previews is running

function queueMissingPreviews() {
  for (const item of store.getAll().items) {
    if (item.url && !item.fetchedAt) queuePreview(item.id);
  }
}

function queuePreview(id) {
  if (!queue.includes(id)) queue.push(id);
  pump();
}

function pump() {
  while (running < PREVIEWS_AT_ONCE && queue.length) {
    const id = queue.shift();
    const item = store.getAll().items.find((it) => it.id === id);
    if (!item || !item.url) continue;
    running += 1;
    fetchPreview(item.url, userAgent())
      .then((preview) => {
        const updated = store.setPreview(id, preview);
        if (updated && !bulk) send('item:updated', updated);
      })
      .catch(() => {}) // offline or timed out: left unfetched, tried again next launch
      .finally(() => {
        running -= 1;
        pump();
        if (bulk && !running && !queue.length) {
          bulk = false;
          send('previews:done');
        }
      });
  }
}

// --- Helpers ---------------------------------------------------------------
// An attached file opens in its usual app, unless opening it would run a
// program: that kind is shown in its folder, with a note saying why.
function openAttachment(name) {
  const file = store.filePath(name);
  if (!fs.existsSync(file)) {
    send('notice', t('main.fileMissing'));
    return 'missing';
  }
  if (RUNS_PROGRAMS.test(file) || (process.platform === 'linux' && RUNS_ON_LINUX.test(file))) {
    shell.showItemInFolder(file);
    send('notice', t('main.runsPrograms'));
    return 'shown';
  }
  shell.openPath(file).then((error) => error && log.error('open', error));
  return 'opened';
}

function openExternal(url) {
  if (/^https?:\/\//i.test(String(url))) shell.openExternal(url);
}

// Electron 45's clipboard is async (like the browser's navigator.clipboard).
async function clipboardUrl() {
  const text = String((await clipboard.readText()) || '').trim();
  return /^https?:\/\/\S+$/i.test(text) ? text : '';
}

// The picture on the clipboard (e.g. a Win+Shift+S screenshot) as PNG bytes, or null.
async function clipboardPng() {
  for (const item of await clipboard.read()) {
    const type = item.types.find((t) => t === 'image/png') || item.types.find((t) => t.startsWith('image/'));
    if (!type) continue;
    const bytes = Buffer.from(await (await item.getType(type)).arrayBuffer());
    if (type === 'image/png') return bytes;
    const image = nativeImage.createFromBuffer(bytes);
    return image.isEmpty() ? null : image.toPNG();
  }
  return null;
}

// A normal Chrome user agent (Electron's own adds "Electron/.." which some sites refuse).
function userAgent() {
  return app.userAgentFallback.replace(/\s(shelf|Electron)\/\S+/gi, '');
}
