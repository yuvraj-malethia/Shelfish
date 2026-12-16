// Restore drill: the whole journey a user takes when a laptop dies.
//   1. The "old PC": a full shelf (covers, a screenshot item, an attached
//      file, Gallery pictures, a character with a photo, things in the Trash)
//      is backed up by the app's own backup code into a fake OneDrive folder.
//   2. The "new PC": Shelfish starts on empty folders, the welcome finds the
//      backup, Restore my shelf.
//   3. Everything is compared with the old PC: every item, note, character,
//      category, Log entry and Trash entry, every file byte for byte, and the
//      settings you chose.
//   4. Settings -> Restore (pick a backup yourself) on top of changes made
//      since: the shelf comes back as it was, the changed one is kept aside.
//   5. A file that isn't a backup is refused; a backup from a NEWER Shelfish
//      opens read-only instead of being damaged.
// Nothing here touches your real shelf, OneDrive or Google Drive.
const { app, dialog } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openStore } = require('../src/store');
const { createBackup } = require('../src/backup');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// --- 1. The old PC -------------------------------------------------------------------
const oldPc = fs.mkdtempSync(path.join(os.tmpdir(), 'drill-old-pc-'));
fs.cpSync(process.env.SHELF_TEST_DIR, oldPc, { recursive: true });
const oneDrive = fs.mkdtempSync(path.join(os.tmpdir(), 'drill-onedrive-'));
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'drill-files-'));
const make = (name, bytes) => { const p = path.join(scratch, name); fs.writeFileSync(p, bytes); return p; };
{
  const store = openStore(oldPc);
  const book = store.getAll().items.find((i) => i.kind === 'book');
  const manga = store.getAll().items.find((i) => i.kind === 'manga');
  const photo = (name) => store.addFile(make(name, Buffer.concat([png, Buffer.from(name)]))).file;
  // Gallery pictures, a moment with a photo, a character with a photo.
  store.addNote(manga.id, { kind: 'panel', text: 'The big fight', where: 'ch 162', photo: photo('panel-162.png') });
  store.addNote(manga.id, { kind: 'panel', text: 'Quiet page', where: 'ch 40', photo: photo('panel-40.png') });
  store.addNote(book.id, { kind: 'quote', text: 'A line worth keeping.', where: 'p. 12', photo: photo('quote-photo.png') });
  store.saveCharacter(book.id, { name: 'Elizabeth', about: 'Sharp and kind.', where: 'ch 1', photo: photo('elizabeth.png') });
  // A screenshot item and an item with an attached PDF.
  store.saveItem({ title: 'A screenshot I saved', category: 'learn', status: 'want', image: `shelf-file://files/${photo('screenshot.png')}` });
  const pdf = store.addFile(make('notes.pdf', Buffer.from('%PDF-1.4 drill test file')));
  store.saveItem({ title: 'Course notes', category: 'learn', status: 'want', file: pdf.file, fileName: pdf.fileName });
  // Things in the Trash: a whole item and one Gallery picture.
  const doomed = store.getAll().items.find((i) => !i.kind && i.url);
  store.deleteItems([doomed.id]);
  const panel = store.getAll().items.find((i) => i.id === manga.id).notes.find((n) => n.where === 'ch 40');
  store.deleteNote(manga.id, panel.id);
  // Settings the user chose.
  store.setSetting('weeklyGoal', 6);
  store.setSetting('libraryLook', 'spines');
  store.setSetting('theme', 'light');
  // The app's own daily backup, into "OneDrive".
  store.setSetting('backup', { ...store.getAll().settings.backup, folder: oneDrive, last: '' });
  createBackup(store).run(true);
}
const old = JSON.parse(fs.readFileSync(path.join(oldPc, 'shelf.json'), 'utf8'));
const backupRoot = path.join(oneDrive, 'Shelfish backups');
const day = fs.existsSync(backupRoot) ? fs.readdirSync(backupRoot).find((n) => /^\d{4}-\d{2}-\d{2}$/.test(n)) : '';
const backupFile = day ? path.join(backupRoot, day, 'shelf.json') : '';

// Every file the shelf uses: covers, screenshots, attachments, note and character photos (also in the Trash).
function usedFiles(data) {
  const names = new Set();
  const fromUrl = (u) => (String(u || '').startsWith('shelf-file://files/') ? decodeURIComponent(u.slice(19)) : '');
  const add = (n) => n && names.add(n);
  const ofItem = (item) => {
    add(fromUrl(item.image)); add(item.file);
    for (const n of item.notes || []) add(n.photo);
    for (const c of item.characters || []) add(c.photo);
  };
  for (const item of data.items) ofItem(item);
  for (const t of data.trash || []) (t.part ? add(t.entry.photo) : ofItem(t));
  return [...names];
}
const byId = (list) => [...list].sort((a, b) => String(a.id).localeCompare(String(b.id)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Which items differ, and in which fields (for a readable failure).
function diff(a, b) {
  const bm = new Map(b.map((x) => [x.id, x]));
  const out = [];
  for (const x of a) {
    const y = bm.get(x.id);
    if (!y) { out.push(`${x.id} missing`); continue; }
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    const bad = [...keys].filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
    if (bad.length) out.push(`${x.title || x.id}: ${bad.join(',')}`);
  }
  return out.slice(0, 5).join(' | ');
}

// --- 2. The new PC -------------------------------------------------------------------
process.env.OneDrive = oneDrive;
delete process.env.OneDriveConsumer;
delete process.env.OneDriveCommercial;
process.env.SHELF_GDRIVE_DIR = '';
delete process.env.SHELF_BACKUP_DIR;
const newPc = fs.mkdtempSync(path.join(os.tmpdir(), 'drill-new-pc-'));
app.setPath('appData', fs.mkdtempSync(path.join(os.tmpdir(), 'drill-appdata-')));
app.setPath('userData', newPc);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const saved = () => JSON.parse(fs.readFileSync(path.join(newPc, 'shelf.json'), 'utf8'));

// Settings -> Restore asks for a file and a yes: answered here.
let pickFile = '';
dialog.showOpenDialog = async () => ({ canceled: !pickFile, filePaths: pickFile ? [pickFile] : [] });
dialog.showMessageBox = async () => ({ response: 0 });

check('the old PC\'s backup was made by the app\'s own backup code', Boolean(backupFile && fs.existsSync(backupFile)), backupRoot);
check('...with its files folder', fs.existsSync(path.join(backupRoot, 'files')) && usedFiles(old).every((n) => fs.existsSync(path.join(backupRoot, 'files', n))));

require(path.join(__dirname, '..', 'src', 'main.js'));

let started = false;
app.on('browser-window-created', (_e, win) => {
  if (started) return;
  started = true;
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const until = (code) => js(`new Promise((r) => { const end = Date.now() + 10000; const t = () => ((${code}) || Date.now() > end ? r(!!(${code})) : setTimeout(t, 50)); t(); })`);
    try {
      await wait(2500);
      check('the new PC finds the backup: "Welcome back"', await until(`$('#welcome').open && $('#welcome').textContent.includes('Welcome back')`));
      await js(`document.querySelector('[data-wel="restore"]').click(); 1`);
      await until(`!$('#welcome').open`);
      await wait(800);

      // --- 3. Compare with the old PC ---------------------------------------------------
      let now = saved();
      check('every item came back, unchanged', same(byId(now.items), byId(old.items)), `${now.items.length} of ${old.items.length}; ${diff(old.items, now.items)}`);
      check('Gallery pictures, moments and characters came back', now.items.some((i) => (i.notes || []).some((n) => n.where === 'ch 162' && n.photo)) && now.items.some((i) => (i.characters || []).some((c) => c.name === 'Elizabeth' && c.photo)));
      check('categories came back', same(now.categories, old.categories));
      check('the Log came back (weekly goal, calendar)', same(now.log, old.log), `${now.log.length} of ${old.log.length}`);
      check('the Trash came back, picture included', same(now.trash, old.trash) && now.trash.some((t) => t.part === 'note'), `${(now.trash || []).length} of ${old.trash.length}`);
      const files = usedFiles(old);
      const missing = files.filter((n) => !fs.existsSync(path.join(newPc, 'files', n)));
      const changed = files.filter((n) => !missing.includes(n) && hash(path.join(newPc, 'files', n)) !== hash(path.join(oldPc, 'files', n)));
      check(`every file came back byte for byte (${files.length} files)`, files.length >= 8 && !missing.length && !changed.length, `missing: ${missing.join(',')} changed: ${changed.join(',')}`);
      const kept = ['weeklyGoal', 'libraryLook', 'theme', 'shelfViews', 'hints', 'librarySort'];
      check('your settings came back (goal, Library look, theme...)', kept.every((k) => same(now.settings[k], old.settings[k])), kept.filter((k) => !same(now.settings[k], old.settings[k])).join(','));
      check('backups keep going to the same OneDrive folder', now.settings.backup.folder === oneDrive);
      check('the page shows the restored shelf', (await js(`state.data.items.length`)) === old.items.length);
      // The pictures really load in the app (not just sit in the folder).
      await js(`state.readingKind = 'all'; state.readingTab = 'gallery'; go('reading')`);
      check('restored Gallery pictures show in the app', await until(`[...document.querySelectorAll('#view .pic img')].some((img) => img.complete && img.naturalWidth > 0)`));

      // --- 4. Settings -> Restore over changes made since ---------------------------------
      await js(`(async () => { const it = state.data.items[0]; await shelf.saveItem({ ...it, title: 'CHANGED AFTER RESTORE' }); })()`);
      await js(`(async () => { await shelf.deleteItems([state.data.items[1].id]); })()`);
      await wait(500);
      const beforeSecond = fs.readdirSync(newPc).filter((n) => n.startsWith('shelf.json.before-restore-')).length;
      pickFile = backupFile;
      const result = await js(`shelf.backupRestore()`);
      await wait(800);
      now = saved();
      check('Settings -> Restore says it worked', result && result.restored === true, JSON.stringify(result));
      check('...and the shelf is exactly the backup again', same(byId(now.items), byId(old.items)), diff(old.items, now.items));
      check('...the changed shelf was kept aside first', fs.readdirSync(newPc).filter((n) => n.startsWith('shelf.json.before-restore-')).length === beforeSecond + 1);
      const aside = fs.readdirSync(newPc).filter((n) => n.startsWith('shelf.json.before-restore-')).sort().pop();
      check('...and that copy really holds the changes', fs.readFileSync(path.join(newPc, aside), 'utf8').includes('CHANGED AFTER RESTORE'));

      // --- 5. Bad and future backups ----------------------------------------------------
      const junk = make('not-a-backup.json', '{"hello": "world"}');
      pickFile = junk;
      const refused = await js(`shelf.backupRestore()`);
      check('a file that isn\'t a backup is refused, nothing replaced', refused && refused.restored === false && /not a Shelf backup/.test(refused.error || '') && same(byId(saved().items), byId(old.items)));
      const future = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
      future.version = 99;
      future.items[0].title = 'From a newer Shelfish';
      const futureFile = make('future-shelf.json', JSON.stringify(future));
      pickFile = futureFile;
      await js(`shelf.backupRestore()`);
      await wait(600);
      check('a backup from a newer Shelfish opens read-only...', (await js(`shelf.aboutGet()`)).readOnly === true);
      await js(`(async () => { const it = state.data.items[0]; await shelf.saveItem({ ...it, title: 'must not be written' }); })()`);
      await wait(400);
      const onDisk = fs.readFileSync(path.join(newPc, 'shelf.json'), 'utf8');
      check('...so this version never writes over it', onDisk.includes('From a newer Shelfish') && !onDisk.includes('must not be written') && JSON.parse(onDisk).version === 99);
      check('no script errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    for (const d of [oldPc, oneDrive, scratch]) fs.rmSync(d, { recursive: true, force: true });
    win.close();
  });
});
