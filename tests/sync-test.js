// Sync (src/sync/sync.js + merge.js + gdrive.js) with pretend devices sharing
// one fake Google Drive: every rule we agreed on, then the real app's Sync
// switch and Sync now. Nothing reaches the real Google; every shelf here is a
// throwaway one in a temp folder.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeGoogle } = require('./lib/fake-google');

const google = fakeGoogle();
process.env.SHELF_GOOGLE_FAKE = google.url; // gdrive.js reads it when it loads
process.env.SHELF_SYNC_SOON = '300';
process.env.SHELF_SYNC_EVERY = '100000000';
const { start } = require('./lib/kit');

const T = '2026-12-01T10:00:00.000Z';
const item = (id, title, extra = {}) => ({ id, title, url: `https://example.com/${id}`, category: 'read', createdAt: T, updatedAt: T, ...extra });
const CATS = [{ id: 'read', name: 'Read', color: 'teal', icon: 'book' }, { id: 'watch', name: 'Watch', color: 'plum', icon: 'play' }];

start('sync').then(async (t) => {
  const { js, click, step, check, until, wait, toasts } = t;
  const { openStore } = require('../src/store');
  const { createDrive } = require('../src/gdrive');
  const { createSync } = require('../src/sync/sync');
  const made = [];
  const mainUntil = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(100); } return Boolean(await fn()); };

  // A pretend device: its own folder, shelf, Google sign-in and sync.
  async function device(name, items, { settings = {}, raw = null } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `shelf-sync-${name}-`));
    made.push(dir);
    fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
    // items null = a brand-new PC: no shelf.json, so it starts with the examples.
    if (items) fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify(raw || { version: 2, categories: CATS, items, log: [], trash: [], settings: { welcomeSeen: true, hints: ['*'], ...settings } }));
    const store = openStore(dir);
    const drive = createDrive(store);
    await drive.connect();
    const d = { name, dir, store, drive, asks: [], answer: true };
    d.sync = createSync({ dir, store, drive, soonMs: 200, everyMs: 100000000, ask: async (a) => { d.asks.push(a); return d.answer; } });
    d.sync.start();
    d.items = () => store.getAll().items;
    d.get = (id) => store.getAll().items.find((x) => x.id === id);
    return d;
  }
  const driveCopy = () => {
    const f = google.byName('shelf-sync.json');
    return f ? JSON.parse(f.body.toString()) : null;
  };
  const ids = (list) => list.map((x) => x.id).sort().join(',');

  try {
    // --- Two PCs join ---------------------------------------------------------------
    const pc1 = await device('pc1', [item('a', 'Alpha'), item('b', 'Beta')], { settings: { theme: 'dark', window: { x: 1 } } });
    await pc1.sync.setOn(true);
    const first = driveCopy();
    check('the first device puts its shelf in Drive (shelf-sync.json)', first && ids(first.items) === 'a,b');
    check('what goes to Drive has no window, theme, folders or Google sign-in', first && !['theme', 'window', 'backup', 'google', 'telegram'].some((k) => k in first.settings), JSON.stringify(first && first.settings));

    const pc2 = await device('pc2', [item('c', 'Gamma')], { settings: { theme: 'light' } });
    await pc2.sync.setOn(true);
    check('the second device gets the first one\'s things and keeps its own', ids(pc2.items()) === 'a,b,c');
    await pc1.sync.run();
    check('...and the first device gets the second one\'s', ids(pc1.items()) === 'a,b,c');
    check('each device keeps its own theme', pc1.store.getAll().settings.theme === 'dark' && pc2.store.getAll().settings.theme === 'light');
    check('a copy of the shelf was kept before the change (shelf.json.before-sync)', fs.existsSync(path.join(pc2.dir, 'shelf.json.before-sync')));

    // --- Edits, deletes, restores -------------------------------------------------------
    pc2.store.saveItem({ id: 'a', title: 'Alpha (edited on PC 2)' });
    await mainUntil(() => driveCopy().items.find((x) => x.id === 'a').title === 'Alpha (edited on PC 2)', 5000);
    check('a change syncs by itself a few seconds later', driveCopy().items.find((x) => x.id === 'a').title === 'Alpha (edited on PC 2)');
    await pc1.sync.run();
    check('the edit arrives on the other device', pc1.get('a').title === 'Alpha (edited on PC 2)');

    pc1.store.deleteItems(['b']);
    await pc1.sync.run();
    await pc2.sync.run();
    check('a delete puts it in the other device\'s Trash', !pc2.get('b') && pc2.store.getAll().trash.some((x) => x.id === 'b'));
    pc2.store.restoreItems(['b']);
    await pc2.sync.run();
    await pc1.sync.run();
    check('restored on one device, it is back on the other', Boolean(pc1.get('b')) && !pc1.store.getAll().trash.some((x) => x.id === 'b'));

    pc1.store.deleteItems(['c']);
    pc1.store.emptyTrash(['c']);
    await pc1.sync.run();
    await pc2.sync.run();
    check('emptied from the Trash for good: gone on the other device too, and not back', !pc2.get('c') && !pc2.store.getAll().trash.some((x) => x.id === 'c'));
    await pc1.sync.run();
    check('...and an old copy can\'t bring it back', !pc1.get('c'));

    // --- Book page, reading place, opens -------------------------------------------------
    pc1.store.saveItem({ id: 'a', kind: 'manga', unit: 'chapter', at: 10, total: 100 });
    await pc1.sync.run();
    await pc2.sync.run();
    pc2.store.addNote('a', { kind: 'quote', text: 'From PC 2' });
    pc1.store.saveCharacter('a', { name: 'Someone from PC 1' });
    await pc1.sync.run();
    await pc2.sync.run();
    await pc1.sync.run();
    check('a note added on one device and a character on the other: both everywhere',
      pc1.get('a').notes.some((n) => n.text === 'From PC 2') && pc2.get('a').characters.some((c) => c.name === 'Someone from PC 1') && pc1.get('a').characters.length === 1);

    pc2.store.saveItem({ id: 'a', at: 42 });
    await wait(20);
    pc1.store.saveItem({ id: 'a', title: 'Alpha, renamed on PC 1' }); // later, before PC 1 saw the reading
    await pc2.sync.run();
    await pc1.sync.run();
    await pc2.sync.run();
    check('reading on one device isn\'t undone by a later edit on the other', pc1.get('a').at === 42 && pc1.get('a').title === 'Alpha, renamed on PC 1' && pc2.get('a').at === 42 && pc2.get('a').title === 'Alpha, renamed on PC 1', `${pc1.get('a').at} ${pc1.get('a').title}`);

    pc1.store.markOpened('b');
    pc1.store.markOpened('b');
    pc2.store.markOpened('b');
    await pc1.sync.run();
    await pc2.sync.run();
    await pc1.sync.run();
    check('opened counts add up across devices', pc1.get('b').openCount === 3 && pc2.get('b').openCount === 3, `${pc1.get('b').openCount} ${pc2.get('b').openCount}`);

    // --- Pictures -------------------------------------------------------------------
    const png = t.png;
    const cover = pc1.store.addCover(png, '.png');
    pc1.store.saveItem({ id: 'b', image: `shelf-file://files/${encodeURIComponent(cover.file)}` });
    await pc1.sync.run();
    await pc2.sync.run();
    const there = path.join(pc2.dir, 'files', cover.file);
    check('a picture added on one device is downloaded on the other', fs.existsSync(there) && fs.readFileSync(there).equals(png));

    // --- Settings, categories, the Log ------------------------------------------------------
    pc1.store.setSetting('weeklyGoal', 6);
    pc2.store.setSetting('theme', 'system');
    pc2.store.saveCategories([...pc2.store.getAll().categories, { id: 'learn', name: 'Learn', color: 'amber', icon: 'lightbulb' }]);
    await pc1.sync.run();
    await pc2.sync.run();
    await pc1.sync.run();
    check('the weekly goal is the same everywhere', pc2.store.getAll().settings.weeklyGoal === 6);
    check('a new category arrives on the other device', pc1.store.getAll().categories.some((c) => c.id === 'learn'));
    pc1.store.saveCategories(pc1.store.getAll().categories.filter((c) => c.id !== 'watch'));
    await pc1.sync.run();
    await pc2.sync.run();
    check('a deleted category goes on the other device too', !pc2.store.getAll().categories.some((c) => c.id === 'watch'), pc2.store.getAll().categories.map((c) => c.id).join());

    pc1.store.saveItem({ id: 'b', status: 'done' });
    await pc1.sync.run();
    await pc2.sync.run();
    const doneLines = (d) => d.store.getAll().log.filter((e) => e.type === 'done' && e.itemId === 'b').length;
    check('Done on one device is in the other\'s Log', doneLines(pc2) === 1);
    pc1.store.saveItem({ id: 'b', status: 'want' }); // a mis-click, taken back the same day
    await pc1.sync.run();
    await pc2.sync.run();
    check('taken back the same day: gone from both Logs', doneLines(pc1) === 0 && doneLines(pc2) === 0, `${doneLines(pc1)} ${doneLines(pc2)}`);

    // --- Safety ----------------------------------------------------------------------
    const calm = google.calls.media;
    await pc2.sync.run();
    check('nothing new: it only asks Drive for the version, nothing is downloaded', google.calls.media === calm);

    const fresh = await device('newpc', null);
    check('a new PC starts with the examples', fresh.items().length > 0 && fresh.items().every((x) => x.example));
    await fresh.sync.setOn(true);
    check('a new PC with only the examples takes the shared shelf, without the examples', ids(fresh.items()) === ids(pc1.items()) && !fresh.items().some((x) => x.example));
    check('...and the examples never reach the other devices', !driveCopy().items.some((x) => x.example));

    for (let i = 0; i < 12; i++) pc1.store.saveItem({ id: `m${i}`, title: `Many ${i}` });
    await pc1.sync.run();
    await pc2.sync.run();
    pc1.store.deleteItems(Array.from({ length: 12 }, (_, i) => `m${i}`));
    await pc1.sync.run();
    pc2.answer = false;
    await pc2.sync.run();
    check('moving many things to the Trash asks first; No stops sync and changes nothing', pc2.asks.length === 1 && pc2.asks[0].count === 12
      && pc2.items().filter((x) => x.id.startsWith('m')).length === 12 && pc2.sync.status().on === false && pc2.sync.status().error === 'stopped');
    pc2.answer = true;
    await pc2.sync.setOn(true);
    check('Yes the next time: they go to the Trash', pc2.items().filter((x) => x.id.startsWith('m')).length === 0 && pc2.store.getAll().trash.filter((x) => String(x.id).startsWith('m')).length === 12);

    google.set({ down: true });
    pc1.store.saveItem({ id: 'a', note: 'offline change' });
    await pc1.sync.run();
    check('offline: it says so and keeps the change', pc1.sync.status().error === 'offline' && pc1.get('a').note === 'offline change');
    google.set({ down: false });
    await pc1.sync.run();
    check('back online: it syncs', pc1.sync.status().error === '' && driveCopy().items.find((x) => x.id === 'a').note === 'offline change');

    // Another device writes the shared copy while this one is merging: this one
    // starts over with it instead of writing over it.
    pc1.store.saveItem({ id: 'a', note: 'changed here while the other wrote' });
    const realFiles = pc1.drive.syncFiles;
    pc1.drive.syncFiles = async (...args) => {
      pc1.drive.syncFiles = realFiles;
      const shared = google.byName('shelf-sync.json');
      const theirs = JSON.parse(shared.body.toString());
      theirs.items.push(item('m', 'Written meanwhile by another device', { updatedAt: new Date().toISOString() }));
      shared.body = Buffer.from(JSON.stringify(theirs));
      shared.version += 1;
      return realFiles(...args);
    };
    await pc1.sync.run();
    const both = driveCopy();
    check('another device writing while this one merges: both changes end up in Drive, nothing written over',
      both.items.some((x) => x.id === 'm') && both.items.find((x) => x.id === 'a').note === 'changed here while the other wrote' && Boolean(pc1.get('m')));
    await pc2.sync.run();

    // The shared copy is replaced by another device between the list and the
    // download (Drive answers 404): this sync looks again instead of failing.
    pc2.store.saveItem({ id: 'a', note: 'after a vanished file' });
    const realGet = pc2.drive.syncGet;
    pc2.drive.syncGet = async () => {
      pc2.drive.syncGet = realGet;
      const gone = new Error('File not found');
      gone.status = 404;
      throw gone;
    };
    await pc2.sync.run();
    check('a Drive file replaced mid-sync (404): it looks again and syncs, no error',
      pc2.sync.status().error === '' && driveCopy().items.find((x) => x.id === 'a').note === 'after a vanished file');

    const before = JSON.stringify(pc2.store.getAll().items);
    const f = google.byName('shelf-sync.json');
    const newer = JSON.parse(f.body.toString());
    newer.version = 99;
    f.body = Buffer.from(JSON.stringify(newer));
    f.version += 1;
    await pc2.sync.run();
    check('a shared copy from a newer Shelfish is refused: nothing changes here or there', pc2.sync.status().error === 'newer' && JSON.stringify(pc2.store.getAll().items) === before && JSON.parse(google.byName('shelf-sync.json').body.toString()).version === 99);

    f.body = Buffer.from('<html>not a shelf</html>');
    f.version += 1;
    await pc2.sync.run();
    check('a broken shared copy is put back from this device', pc2.sync.status().error === '' && ids(driveCopy().items) === ids(pc2.items()));

    // --- The app: the Sync switch and Sync now --------------------------------------------
    await js(`openSync(); 1`);
    await until(`!!document.querySelector('#set-sync')`);
    check('Sync asks for Google first: the switch waits', await js(`document.querySelector('#set-sync [data-set="sync-switch"]').disabled`));
    await js(`document.querySelector('[data-set="gg-connect"]').click(); 1`);
    await until(`!!document.querySelector('#set-sync [data-set="sync-switch"]:not(:disabled)')`, 15000);
    await step('set:sync-switch', 'signed in: the switch turns sync on, and this PC gets the shared shelf', async () => {
      await click('#set-sync [data-set="sync-switch"]');
      const on = await until(`document.querySelector('#set-sync .switch.on') && /Last synced/.test(document.querySelector('#set-sync').textContent)`, 15000);
      const has = await until(`state.data.items.some((x) => x.id === 'a') && state.data.items.some((x) => x.id === 'b')`, 8000);
      return [on && has, await js(`document.querySelector('#set-sync').textContent.slice(0, 160)`)];
    });
    await wait(400);
    await t.shot('sync-on');
    const appIds = await js('state.data.items.map((x) => x.id)');
    const inDrive = new Set(driveCopy().items.map((x) => x.id));
    check('the app\'s own things reached Drive', appIds.length > 2 && appIds.every((id) => inDrive.has(id)), `${appIds.filter((id) => !inDrive.has(id)).length} missing`);
    pc1.store.saveItem({ id: 'z1', title: 'Added on PC 1 just now' });
    await pc1.sync.run();
    await step('set:sync-now', 'Sync now brings what another device just added', async () => {
      await click('#set-sync [data-set="sync-now"]');
      const got = await until(`state.data.items.some((x) => x.id === 'z1')`, 10000);
      return [got && (await toasts()).includes('Synced'), await toasts()];
    });
    await step(null, 'switched off: nothing is sent any more', async () => {
      await click('#set-sync [data-set="sync-switch"]');
      await until(`!document.querySelector('#set-sync .switch.on')`);
      const v = google.byName('shelf-sync.json').version;
      await js(`shelf.saveItem({ title: 'Only here' }).then(() => 1)`);
      await wait(1500);
      return [google.byName('shelf-sync.json').version === v, ''];
    });
  } finally {
    for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
    await t.finish();
  }
});
