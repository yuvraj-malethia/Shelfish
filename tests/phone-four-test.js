// Four things the phone had first (2026-12-24), now on Windows too:
// 1. sync looks every 10 s while the window is in front, sends 1.5 s after a
//    change, and "Syncing..." shows only while something really moves;
// 2. a setting chosen before sync stamped it (no date) comes over instead of
//    the start value (his weekly goal 7 stayed 3 on the phone);
// 3. pictures go five at a time, and Settings shows "3.2 of 12 MB";
// 4. Edit's Link box: no "Found it.", "Looking..." beside the word Link.
// Nothing reaches the real Google: a fake one, throwaway shelves.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeGoogle } = require('./lib/fake-google');

const google = fakeGoogle();
process.env.SHELF_GOOGLE_FAKE = google.url;
process.env.SHELF_SYNC_SOON = '300';
process.env.SHELF_SYNC_EVERY = '100000000';
const { start } = require('./lib/kit');

const T = '2026-12-01T10:00:00.000Z';
const item = (id, title, extra = {}) => ({ id, title, url: `https://example.com/${id}`, category: 'read', createdAt: T, updatedAt: T, ...extra });
const CATS = [{ id: 'read', name: 'Read', color: 'teal', icon: 'book' }];

start('phone-four').then(async (t) => {
  const { js, click, type, step, check, until, wait } = t;
  const { openStore } = require('../src/store');
  const { createDrive } = require('../src/gdrive');
  const { createSync } = require('../src/sync/sync');
  const { merge } = require('../src/sync/merge');
  const { defaultSettings } = require('../src/seed');
  const made = [];
  const mainUntil = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(50); } return Boolean(await fn()); };

  async function device(name, items, { settings = {}, files = {}, front = true, everyMs = 100000000 } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `shelf-four-${name}-`));
    made.push(dir);
    fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
    for (const [file, bytes] of Object.entries(files)) fs.writeFileSync(path.join(dir, 'files', file), bytes);
    fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify({ version: 2, categories: CATS, items, log: [], trash: [], settings: { welcomeSeen: true, hints: ['*'], ...settings } }));
    const store = openStore(dir);
    const drive = createDrive(store);
    await drive.connect();
    const d = { name, store, drive, statuses: [], loads: [], front };
    drive.onLoad((load) => d.loads.push(load));
    d.sync = createSync({ dir, store, drive, soonMs: 1500, everyMs, inFront: () => d.front, onStatus: (s) => d.statuses.push(s.busy) });
    d.sync.start();
    d.get = (id) => store.getAll().items.find((x) => x.id === id);
    return d;
  }

  try {
    // --- 2. Undated settings --------------------------------------------------------
    const base = (settings) => ({ version: 2, categories: CATS, items: [], log: [], trash: [], settings: { ...defaultSettings(), ...settings } });
    const goal = (local, remote) => merge(base(local), base(remote), { now: Date.now(), defaults: defaultSettings() }).shelf.settings.weeklyGoal;
    check('a goal chosen long ago (7, no date) beats a new device\'s start value (3)', goal({ weeklyGoal: 3 }, { weeklyGoal: 7 }) === 7, goal({ weeklyGoal: 3 }, { weeklyGoal: 7 }));
    check('this device\'s own choice isn\'t replaced by the other\'s start value', goal({ weeklyGoal: 5 }, { weeklyGoal: 3 }) === 5, goal({ weeklyGoal: 5 }, { weeklyGoal: 3 }));
    check('a dated change still wins over an undated one', goal({ weeklyGoal: 4, weeklyGoalAt: '2026-12-20T10:00:00.000Z' }, { weeklyGoal: 7 }) === 4);

    // --- 1. When it syncs -----------------------------------------------------------
    const pc = await device('pc', [item('a', 'Alpha')], { settings: { weeklyGoal: 7 } });
    await pc.sync.setOn(true);
    const phone = await device('phone', [item('b', 'Beta')], { everyMs: 300 });
    await phone.sync.setOn(true);
    check('the goal of 7 from before sync reaches the other device', phone.store.getAll().settings.weeklyGoal === 7, phone.store.getAll().settings.weeklyGoal);

    phone.statuses.length = 0;
    await wait(1200); // a few quiet looks
    check('quiet looks every few seconds never show "Syncing..."', !phone.statuses.includes(true), JSON.stringify(phone.statuses));

    pc.store.saveItem(item('c', 'Changed on the PC'));
    const sentAt = Date.now();
    await mainUntil(() => google.byName('shelf-sync.json') && JSON.parse(google.byName('shelf-sync.json').body.toString()).items.some((x) => x.id === 'c'), 6000);
    const sentIn = Date.now() - sentAt;
    check('a change goes to Drive about 1.5 s after it was made', sentIn >= 1200 && sentIn < 4500, `${sentIn} ms`);
    check('the device in front sees it at its next look, without any change of its own', await mainUntil(() => phone.get('c'), 3000));

    phone.front = false;
    pc.store.saveItem(item('d', 'While the phone is away'));
    await mainUntil(() => JSON.parse(google.byName('shelf-sync.json').body.toString()).items.some((x) => x.id === 'd'), 6000);
    await wait(1500);
    check('a device not in front doesn\'t ask Drive every few seconds (two minutes instead)', !phone.get('d'));
    phone.front = true;
    check('back in front, it looks again at once', await mainUntil(() => phone.get('d'), 3000));

    // --- 3. Pictures five at a time, by size ---------------------------------------------
    const files = {};
    for (let i = 1; i <= 7; i += 1) files[`pic${i}.png`] = Buffer.alloc(1000 * i, i);
    const total = Object.values(files).reduce((n, b) => n + b.length, 0);
    const pics = Object.keys(files).map((f, i) => item(`p${i}`, `Picture ${i}`, { image: `shelf-file://files/${f}` }));
    const pc2 = await device('pc2', pics, { files });
    await pc2.sync.setOn(true);
    // (The daily Drive backup already sends a new device's pictures, so the bar is
    // measured where sync itself moves them: a new device bringing them down.)
    check('Drive has all 7 pictures', Object.keys(files).every((f) => google.byName(f)));
    const pc3 = await device('pc3', []);
    await pc3.sync.setOn(true);
    const downs = pc3.loads.filter(Boolean);
    check('a new device downloads all 7', Object.keys(files).every((f) => fs.existsSync(path.join(pc3.store.filesDir, f))));
    check('the bar starts at 0 and ends at the full size, read from Drive', downs.length >= 2 && downs[0].done === 0 && downs[downs.length - 1].done === total && downs.every((l) => l.total === total), JSON.stringify(downs.slice(-1)));
    check('the bar goes away when the pictures are there', pc3.loads[pc3.loads.length - 1] === null);

    // --- In the app: the bar in Settings, the Link box, the words ---------------------------
    await step(null, 'Settings > Sync shows "of MB" and a bar while pictures move', async () => {
      await js(`state.syncOn = true; 1`);
      await t.settingsPart('sync');
      const shown = await until(`!!document.querySelector('#set-sync')`, 5000);
      t.win.webContents.send('sync:load', { done: 3355443, total: 12582912 });
      const bar = await until(`/3\\.2 of 12 MB/.test(document.querySelector('#set-sync .sync-load')?.textContent || '')`, 3000);
      const width = await js(`document.querySelector('#set-sync .sync-load .lock-bar span')?.style.width`);
      t.win.webContents.send('sync:load', null);
      const gone = await until(`!document.querySelector('#set-sync .sync-load').textContent`, 3000);
      await js(`document.querySelector('#settings').close(); 1`);
      return [shown && bar && width === '27%' && gone, `${bar} ${width} ${gone}`];
    });
    await step(null, 'Edit: "Looking..." stands beside the word Link while a link loads', async () => {
      await click('.page-head [data-action="add"]');
      await until(`$('#editor').open`);
      await click('#editor [name=url]');
      await type('https://slow.example.test/a-slow-page');
      const looking = await until(`/Looking/.test($('#ed-looking').textContent) && $('#ed-looking').closest('.field > span') && !$('#ed-status').textContent`, 3000);
      return [looking, await js(`[$('#ed-looking').textContent, $('#ed-status').textContent].join(' | ')`)];
    });
    await step(null, 'when it worked, nothing says "Found it.": the title shows it', async () => {
      const done = await until(`/Page a slow page/.test($('#editor [name=title]').value)`, 6000);
      const words = await js(`[$('#ed-looking').textContent, $('#ed-status').textContent].join(' | ')`);
      await js(`$('#editor').close(); 1`);
      return [done && !/Found it|Looking/.test(words), words];
    });
    const en = require('../src/locales/en.json');
    check('no "Found it" words left', !JSON.stringify(en.editor).includes('Found it'));
    check('the counts say the IP address isn\'t saved, in the phone\'s words', en.counts.never.you === "Who you are: your name, email or Google account. Your IP address isn't saved either.");
  } finally {
    for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
    await t.finish();
  }
});
