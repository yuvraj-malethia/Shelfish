// The password lock on what Shelfish puts in Google Drive (src/sync/lock.js,
// gdrive.js): pretend devices sharing one fake Google Drive, then the real
// Backups window. Checks that Drive never holds a readable copy while locked,
// that a device without the password uploads nothing, and that the password,
// the recovery code, "forgot password" and removing the lock all work.
// Nothing reaches the real Google; every shelf is a throwaway one.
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
const PW = 'a long secret phrase';
const PW2 = 'another secret phrase';

start('lock').then(async (t) => {
  const { js, click, step, check, until, wait, toasts, type, retype, calls, key } = t;
  const lock = require('../src/sync/lock');
  const { openStore } = require('../src/store');
  const { createDrive } = require('../src/gdrive');
  const { createSync } = require('../src/sync/sync');
  const made = [];

  async function device(name, items) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `shelf-lock-${name}-`));
    made.push(dir);
    fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
    if (items) fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify({ version: 2, categories: CATS, items, log: [], trash: [], settings: { welcomeSeen: true, hints: ['*'] } }));
    const store = openStore(dir);
    const drive = createDrive(store);
    await drive.connect();
    const sync = createSync({ dir, store, drive, soonMs: 200, everyMs: 100000000 });
    sync.start();
    await sync.setOn(true);
    return { dir, store, drive, sync, items: () => store.getAll().items, get: (id) => store.getAll().items.find((x) => x.id === id) };
  }
  // What Drive holds, apart from folders and the lock file itself.
  const driveFiles = () => [...google.files.values()].filter((f) => f.mimeType !== 'application/vnd.google-apps.folder' && f.name !== 'shelf-lock.json');
  const readableInDrive = () => driveFiles().filter((f) => !lock.isSealed(f.body)).map((f) => f.name);
  const titleInDrive = (title) => [...google.files.values()].some((f) => f.body.includes(Buffer.from(title)));

  try {
    // --- lock.js on its own -----------------------------------------------------------
    const k0 = lock.newKey();
    const code = lock.newRecoveryCode();
    const doc = await lock.makeLock(k0, PW, code);
    check('a recovery code is 24 easy letters and digits in groups of four', /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){5}$/.test(code), code);
    check('the password opens the key, a wrong one doesn\'t', (await lock.unlockWith(doc, PW)).equals(k0) && (await lock.unlockWith(doc, 'a wrong phrase')) === null);
    check('the recovery code works in small letters, with spaces', (await lock.unlockWith(doc, code.toLowerCase().replace(/-/g, ' '))).equals(k0));
    const sealed = lock.sealBytes(Buffer.from('Pride and Prejudice'), k0);
    sealed[sealed.length - 1] ^= 1;
    let refused = false;
    try { lock.openBytes(sealed, k0); } catch { refused = true; }
    check('a locked file that was changed is refused', refused && !sealed.includes(Buffer.from('Pride')));
    check('the lock file holds no password and no recovery code', !JSON.stringify(doc).includes(PW) && !JSON.stringify(doc).includes(lock.cleanCode(code)));

    // --- Two PCs, then the lock -------------------------------------------------------
    const pc1 = await device('pc1', [item('a', 'Alpha Secret Title'), item('b', 'Beta Book')]);
    const cover = pc1.store.addCover(t.png, '.png');
    pc1.store.saveItem({ id: 'b', image: `shelf-file://files/${encodeURIComponent(cover.file)}` });
    await pc1.sync.run();
    await pc1.drive.backup(true);
    const pc2 = await device('pc2', [item('c', 'Gamma Book')]);
    await pc1.sync.run();
    check('before the lock, Drive holds readable copies (the starting point)', titleInDrive('Alpha Secret Title') && readableInDrive().length >= 3, readableInDrive().join());

    let short = '';
    try { await pc1.drive.lockOn('short'); } catch (err) { short = err.message; }
    check('a password under 8 characters is refused', /8 characters/.test(short), short);

    const on = await pc1.sync.alone(() => pc1.drive.lockOn(PW));
    check('locking gives a recovery code, once', /^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/.test(on.recovery) && on.lock === 'here');
    check('after locking, every copy and picture in Drive is locked', readableInDrive().length === 0 && driveFiles().length >= 3, readableInDrive().join());
    check('...and no title or picture can be found in Drive any more (old versions deleted, not overwritten)', !titleInDrive('Alpha Secret Title') && !titleInDrive('Beta Book') && ![...google.files.values()].some((f) => f.body.includes(t.png.subarray(0, 16))));
    // The real key, opened from Drive's lock file with the password, must not be readable on disk.
    const realKey = await lock.unlockWith(JSON.parse(google.byName('shelf-lock.json').body.toString()), PW);
    const kept = JSON.parse(fs.readFileSync(path.join(pc1.dir, 'drive-lock.json'), 'utf8'));
    check('the key on this PC is sealed in drive-lock.json, never in shelf.json',
      Boolean(realKey) && kept.keyId === lock.keyId(realKey) && !fs.readFileSync(pc1.store.file, 'utf8').includes(realKey.toString('base64'))
      && (kept.key.startsWith('plain:') || !kept.key.includes(realKey.toString('base64'))), kept.key.startsWith('plain:') ? 'no safe storage on this system' : '');

    pc1.store.saveItem({ id: 'a', note: 'changed after locking' });
    await pc1.sync.run();
    check('the PC with the key keeps syncing, locked', pc1.sync.status().error === '' && readableInDrive().length === 0 && !titleInDrive('changed after locking'));

    // --- A PC without the password ------------------------------------------------------
    pc2.store.saveItem({ id: 'c', title: 'Gamma Changed Before Unlock' });
    await pc2.sync.run();
    check('a PC without the password stops syncing and says why', pc2.sync.status().error === 'locked' && (await pc2.drive.checkLock()).lock === 'needed');
    const backupBefore = driveFiles().length;
    const b2 = await pc2.drive.backup(true);
    check('...uploads nothing: no backup, no readable copy', /locked/i.test(b2.error) && readableInDrive().length === 0 && driveFiles().length === backupBefore && !titleInDrive('Gamma Changed Before Unlock'));
    check('a wrong password doesn\'t unlock it', (await pc2.drive.unlock('not the password')).ok === false && pc2.drive.status().lock === 'needed');
    const u2 = await pc2.drive.unlock(PW);
    await pc2.sync.run();
    await pc1.sync.run();
    check('the password unlocks it: the PC syncs again, both ways', u2.ok && u2.lock === 'here' && pc2.sync.status().error === '' && Boolean(pc2.get('a')) && pc1.get('c') && pc1.get('c').title === 'Gamma Changed Before Unlock');
    check('...and Drive stays locked', readableInDrive().length === 0 && !titleInDrive('Gamma Changed Before Unlock'));

    const pc3 = await device('pc3', null); // a new PC: only the examples
    check('a new PC sees the lock', pc3.sync.status().error === 'locked');
    check('the recovery code unlocks a new PC (typed in small letters, with spaces)', (await pc3.drive.unlock(on.recovery.toLowerCase().replace(/-/g, ' '))).ok);
    await pc3.sync.run();
    const pic3 = path.join(pc3.dir, 'files', cover.file);
    check('the new PC gets the shelf, and the picture unlocked', Boolean(pc3.get('a')) && fs.existsSync(pic3) && fs.readFileSync(pic3).equals(t.png));

    // --- Forgot the password ------------------------------------------------------------
    const changed = await pc2.sync.alone(() => pc2.drive.changePassword(PW2));
    check('a PC that is in sets a new password without the old one, with a new recovery code', /^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/.test(changed.recovery) && changed.recovery !== on.recovery);
    const pc4dir = await device('pc4', [item('d', 'Delta')]);
    check('after the change, the old password and the old code no longer work', !(await pc4dir.drive.unlock(PW)).ok && !(await pc4dir.drive.unlock(on.recovery)).ok);
    check('...the new password and the new code do', (await pc4dir.drive.unlock(PW2)).ok);
    check('the PCs already in keep working after the change', (await pc1.sync.run(), pc1.sync.status().error === '') && pc1.drive.status().lock === 'here');

    // --- Backups and restore while locked ---------------------------------------------
    const today = new Date().toISOString().slice(0, 10);
    await pc2.drive.backup(true);
    const todays = driveFiles().filter((f) => /^shelf-\d{4}-\d{2}-\d{2}(-[a-z0-9]{8})?\.json$/.test(f.name));
    check('the daily copy in Drive is locked, one per day and device', todays.length >= 1 && todays.every((f) => lock.isSealed(f.body)) && new Set(todays.map((f) => f.name)).size === todays.length, today);
    const found = await pc2.drive.newest();
    check('Restore from Drive opens a locked copy on a PC with the key', found && found.parsed.items.some((x) => x.id === 'a'));
    let restoreErr = '';
    const pc5 = await device('pc5', [item('e', 'Echo')]);
    try { await pc5.drive.newest(); } catch (err) { restoreErr = err.message; }
    check('...and says it\'s locked on a PC without it', /locked/i.test(restoreErr), restoreErr);

    // --- Removing the lock ------------------------------------------------------------
    const off = await pc1.sync.alone(() => pc1.drive.lockOff());
    check('removing the lock makes every copy readable again and deletes the lock file', off.lock === 'off' && readableInDrive().length === driveFiles().length && !google.byName('shelf-lock.json'));
    check('...and forgets the key on that PC', !fs.existsSync(path.join(pc1.dir, 'drive-lock.json')));
    await pc5.sync.run();
    check('a PC that never had the password syncs again once the lock is gone', pc5.sync.status().error === '' && Boolean(pc5.get('a')));

    // --- The Backups window -------------------------------------------------------------
    await js(`openSettings(); 1`);
    await until(`!!document.querySelector('#set-google')`);
    await js(`document.querySelector('[data-set="gg-connect"]').click(); 1`);
    await until(`!!document.querySelector('[data-set="lock-start"]')`, 15000);
    await step('set:lock-start', 'Backups offers "Lock with a password" under Google Drive', async () => {
      await click('[data-set="lock-start"]');
      return [await until(`document.activeElement && document.activeElement.name === 'pw1'`), ''];
    });
    await type('short');
    await key('Enter');
    check('too short: it says so', /8 characters/.test(await js(`document.querySelector('.lock-msg').textContent`)));
    await retype('.lock-form [name="pw1"]', PW);
    await retype('.lock-form [name="pw2"]', `${PW}x`);
    await key('Enter');
    check('two different passwords: it says so', /different/.test(await js(`document.querySelector('.lock-msg').textContent`)));
    await step('set:lock-cancel', 'Cancel closes the form', async () => {
      await click('[data-set="lock-cancel"]');
      return [await until(`!document.querySelector('.lock-form') && !!document.querySelector('[data-set="lock-start"]')`), ''];
    });
    await click('[data-set="lock-start"]');
    await retype('.lock-form [name="pw1"]', PW);
    await retype('.lock-form [name="pw2"]', PW);
    await key('Enter');
    const shown = await until(`!!document.querySelector('.lock-code .recovery')`, 20000);
    const appCode = await js(`document.querySelector('.recovery') && document.querySelector('.recovery').textContent`);
    check('locking shows the recovery code once', shown && /^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/.test(appCode || ''), appCode);
    await wait(300);
    await t.shot('lock-code');
    await step('set:lock-copy', 'Copy puts the code on the clipboard and says Copied on the button', async () => {
      await click('[data-set="lock-copy"]');
      await wait(300);
      return [calls.clipboardWrites.includes(appCode) && /Copied/.test(await js(`document.querySelector('[data-set="lock-copy"]').textContent`)), ''];
    });
    check('everything in Drive is locked again', readableInDrive().length === 0);
    await step('set:lock-saved', 'I saved it: the code goes away, the lock shows as on', async () => {
      await click('[data-set="lock-saved"]');
      return [await until(`!document.querySelector('.recovery') && !!document.querySelector('[data-set="lock-change"]')`), ''];
    });
    await step('set:lock-change', 'Change password: a new one, and a new code', async () => {
      await click('[data-set="lock-change"]');
      await retype('.lock-form [name="pw1"]', PW2);
      await retype('.lock-form [name="pw2"]', PW2);
      await key('Enter');
      const ok = await until(`!!document.querySelector('.recovery')`, 15000);
      const next = await js(`document.querySelector('.recovery').textContent`);
      const said = (await toasts()).includes('Password changed');
      await until(`!document.querySelector('#settings .toast')`, 5000); // it fades before the button under it is pressed
      await click('[data-set="lock-saved"]');
      return [ok && next !== appCode && said, next];
    });
    // Another device removes the lock and locks again with its own password:
    // the app no longer has the key and must ask.
    const other = await device('other', [item('o', 'Other')]);
    await other.drive.unlock(PW2);
    await other.sync.alone(() => other.drive.lockOff());
    const again = await other.sync.alone(() => other.drive.lockOn('third secret phrase'));
    await js(`document.querySelector('#settings').close(); openSettings(); 1`);
    await until(`!!document.querySelector('.lock-form[data-lock="unlock"]')`, 15000);
    await wait(600);
    await t.shot('lock-needed');
    await step(null, 'locked from another device: Backups asks for the password; a wrong one says so', async () => {
      await until(`!document.querySelector('.toast')`, 6000);
      await retype('.lock-form [name="pw1"]', 'not it at all');
      await key('Enter');
      return [await until(`/didn't unlock/.test(document.querySelector('.lock-msg').textContent)`, 10000), ''];
    });
    await step('set:lock-by-code', 'Use the recovery code unlocks it, and the sync starts again', async () => {
      await click('[data-set="lock-by-code"]');
      await retype('.lock-form [name="pw1"]', again.recovery.toLowerCase());
      await key('Enter');
      const ok = await until(`!!document.querySelector('[data-set="lock-change"]')`, 15000);
      return [ok && (await toasts()).includes('Unlocked'), ''];
    });
    await step('set:lock-off', 'Remove the lock asks first, then Drive is readable again', async () => {
      await click('[data-set="lock-off"]');
      const ok = await until(`!!document.querySelector('[data-set="lock-start"]')`, 20000);
      return [ok && /Remove the password lock/.test(JSON.stringify(calls.message.slice(-1))) && readableInDrive().length === driveFiles().length && !google.byName('shelf-lock.json'), ''];
    });

    // --- A slow lock (his first real one took minutes): Backups shows how far it
    // has got, Remove waits with a message instead of silently, and the recovery
    // code isn't lost when Backups was closed meanwhile.
    google.set({ slow: 700 });
    await until(`!document.querySelector('.toast')`, 6000); // "The lock is removed" fades first
    await click('[data-set="lock-start"]');
    await retype('.lock-form [name="pw1"]', PW);
    await retype('.lock-form [name="pw2"]', PW);
    await key('Enter');
    const progress = await until(`/of \\d+ done/.test(document.querySelector('#set-google .lock-box').textContent) && !!document.querySelector('.lock-bar')`, 15000);
    check('a slow lock shows how far it has got ("3 of 9 done") and a bar', progress, await js(`document.querySelector('#set-google .lock-box').textContent.slice(0, 120)`));
    await wait(1500);
    await t.shot('lock-progress');
    check('while it works there is no Lock/Remove button to press', await js(`!document.querySelector('#set-google .lock-box button')`));
    await js(`document.querySelector('#settings').close(); 1`);
    const before = calls.message.length;
    const busy = await js(`shelf.googleLockOff()`);
    check('Remove the lock while it is still locking says "wait" at once, asks nothing', /still locking/.test(busy.error || '') && calls.message.length === before, busy.error);
    await js(`openSettings(); 1`);
    check('reopened while it works: the progress is shown again', await until(`/of \\d+ done/.test(document.querySelector('#set-google .lock-box')?.textContent || '')`, 5000));
    await js(`document.querySelector('#settings').close(); 1`);
    const waited = await until(`[...document.querySelectorAll('.toast')].some((el) => /recovery code/.test(el.textContent))`, 60000);
    check('finished with Backups closed: a toast stays until you save the recovery code', waited);
    google.set({ slow: 0 });
    await step(null, 'Show the code opens Backups with the code', async () => {
      await js(`[...document.querySelectorAll('.toast button')].find((b) => /Show the code/.test(b.textContent)).click(); 1`);
      return [await until(`!!document.querySelector('#settings .recovery')`, 8000), ''];
    });
    await click('[data-set="lock-saved"]');
    await until(`!!document.querySelector('[data-set="lock-off"]')`, 8000);
    await click('[data-set="lock-off"]');
    await until(`!!document.querySelector('[data-set="lock-start"]')`, 30000);

    // --- Sync has its own window, from the menu --------------------------------------
    await js(`document.querySelector('#settings').close(); 1`);
    await step('menu:sync', 'the menu has "Sync between devices" with On/Off; it opens Settings at Sync, Sync first', async () => {
      await click('[data-action="menu"]');
      const row = await until(`!!document.querySelector('[data-menu="sync"] .count-chip')`, 5000);
      await click('[data-menu="sync"]');
      const first = await until(`document.querySelector('#settings .prefs-main .set-section')?.id === 'set-sync' && !!document.querySelector('#settings [data-part="sync"].on')`, 8000);
      await wait(500);
      await t.shot('sync-window');
      return [row && first, ''];
    });
    await js(`document.querySelector('#settings').close(); 1`);

    // --- The welcome on a new PC, with a locked copy in Drive ---------------------------
    // Another device locks again: the app has no key, and its shelf waits on the
    // welcome (written outside the app, which notices and reloads it).
    const third = await device('third', [item('w', 'Welcome Secret Book')]);
    await third.sync.run();
    const welLock = await third.sync.alone(() => third.drive.lockOn('welcome secret phrase'));
    await third.drive.backup(true);
    await js(`document.querySelector('#settings').close(); 1`);
    const waiting = t.saved();
    waiting.settings.welcome = true;
    fs.writeFileSync(t.file, JSON.stringify(waiting));
    await until(`state.data.settings.welcome === true`, 8000);
    await js(`openWelcome(true); 1`);
    await until(`!!document.querySelector('[data-wel="drive"]')`);
    await step(null, 'welcome: Restore from Google Drive on a locked copy asks for the password right there', async () => {
      await click('[data-wel="drive"]');
      const ok = await until(`!!document.querySelector('#welcome form.lock-form [name="pw1"]') && document.activeElement && document.activeElement.name === 'pw1'`, 15000);
      return [ok && (await js(`$('#welcome').open && /locked/i.test($('#welcome').textContent)`)), ''];
    });
    await t.shot('welcome-locked');
    await step('wel:unlock', 'welcome: a wrong password says so and keeps the card', async () => {
      await type('not the right one');
      await click('[data-wel="unlock"]');
      return [await until(`/didn't unlock/.test(document.querySelector('#welcome .lock-msg').textContent)`, 10000) && (await js(`$('#welcome').open`)), ''];
    });
    await step('wel:by-code', 'welcome: the recovery code unlocks it and the shelf comes back', async () => {
      await click('[data-wel="by-code"]');
      await click('#welcome [name="pw1"]');
      await type(welLock.recovery);
      await key('Enter');
      const ok = await until(`!$('#welcome').open && state.data.items.some((i) => i.id === 'w')`, 20000);
      const after = t.saved();
      return [ok && after.settings.welcome === false && (await toasts()).includes('Welcome back'), `${after.items.length} items`];
    });
  } catch (err) {
    check('the test ran to the end', false, String(err && err.stack || err).slice(0, 600));
  } finally {
    for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
    google.close();
    await t.finish();
  }

});
