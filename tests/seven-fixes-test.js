// Seven sync and backup problems the phone app found in the Windows code
// (2026-12-24), each with the case that went wrong:
// 1. a shelf.json and .bak that can't be read started a new shelf, and the
//    clean-up then deleted the old shelf's pictures as "unused";
// 2. restoring a backup with Sync on: the next sync brought the newer things back;
// 3. an Undo after a delete for good didn't stick once the delete had synced;
// 4. the internet going while every file was locked: the recovery code was lost;
// 5. the phone's "Save a copy" imported here kept its pictures as text in shelf.json;
// 6. two devices on one Google account with Sync off wrote over each other's daily copy;
// 7. Sign out (here) is checked in google-test.js: Google isn't told any more.
// Every shelf is a throwaway one; Google and the internet are pretend.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fakeGoogle } = require('./lib/fake-google');

const google = fakeGoogle();
process.env.SHELF_GOOGLE_FAKE = google.url;
process.env.SHELF_SYNC_EVERY = '100000000';
const { start } = require('./lib/kit');

const T = '2026-12-01T10:00:00.000Z';
const CATS = [{ id: 'read', name: 'Read', color: 'teal', icon: 'book' }];
const item = (id, title, extra = {}) => ({ id, title, url: `https://example.com/${id}`, category: 'read', createdAt: T, updatedAt: T, notes: [], characters: [], ...extra });
const shelfOf = (items, extra = {}) => ({ version: 2, categories: CATS, items, log: [], trash: [], settings: { welcomeSeen: true, hints: ['*'] }, ...extra });
const DAY = 24 * 60 * 60 * 1000;

start('seven').then(async (t) => {
  const { js, check, until, wait, saved, answers, calls } = t;
  const { openStore } = require('../src/store');
  const { merge } = require('../src/sync/merge');
  const { createDrive } = require('../src/gdrive');
  const lock = require('../src/sync/lock');
  const made = [];
  const tempDir = (name) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `shelf-seven-${name}-`));
    made.push(dir);
    fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
    return dir;
  };
  const oldFile = (dir, name) => {
    const full = path.join(dir, 'files', name);
    fs.writeFileSync(full, t.png);
    const then = new Date(Date.now() - 3 * DAY);
    fs.utimesSync(full, then, then);
    return full;
  };

  try {
    // --- 1. An unreadable shelf never costs its pictures -----------------------------
    const b = tempDir('broken');
    fs.writeFileSync(path.join(b, 'shelf.json'), '{"items": [ broken');
    fs.writeFileSync(path.join(b, 'shelf.json.bak'), 'not json either');
    const pic = oldFile(b, 'old-cover.png');
    const broken = openStore(b);
    check('1. both files unreadable: they are kept aside', fs.readdirSync(b).filter((f) => f.includes('.broken-')).length === 2);
    check('1. ...and the old shelf\'s pictures are not deleted as unused', fs.existsSync(pic) && broken.getAll().settings.keepFiles === true);
    broken.reload();
    check('1. ...not on the next load either', fs.existsSync(pic));
    const fine = tempDir('fine');
    fs.writeFileSync(path.join(fine, 'shelf.json'), JSON.stringify(shelfOf([item('a', 'A')])));
    const orphan = oldFile(fine, 'nobody-uses-me.png');
    openStore(fine);
    check('1. a readable shelf still clears pictures nothing uses (the clean-up works)', !fs.existsSync(orphan));

    // --- 3. An Undo after a delete for good sticks on every device -------------------
    const NOW = Date.parse('2026-12-28T10:00:00.000Z');
    const at = (d, h) => `2026-12-${d}T${String(h).padStart(2, '0')}:00:00.000Z`;
    const run = (local, remote) => merge(local, remote, { now: NOW });
    const x = item('x', 'Kept after all');
    // The PC emptied the Trash at 10:00; the phone synced and dropped x; at 10:05 the PC's Undo.
    const pcUndone = shelfOf([x], { forgotten: [{ id: 'x', at: at(27, 10), back: at(27, 11) }] });
    const phoneDropped = shelfOf([], { forgotten: [{ id: 'x', at: at(27, 10) }] });
    const onPc = run(pcUndone, phoneDropped);
    check('3. the PC keeps what it put back, though the phone already deleted it', onPc.shelf.items.some((i) => i.id === 'x'));
    check('3. ...and tells the phone it\'s back', onPc.shelf.forgotten.some((f) => f.id === 'x' && f.back === at(27, 11)));
    const onPhone = run(phoneDropped, onPc.shelf);
    check('3. the phone gets it back on its next sync', onPhone.shelf.items.some((i) => i.id === 'x'));
    check('3. without an Undo, deleted for good stays deleted', !run(shelfOf([x]), phoneDropped).shelf.items.some((i) => i.id === 'x'));
    const againGone = run(shelfOf([x], { forgotten: [{ id: 'x', at: at(27, 10), back: at(27, 11) }] }), shelfOf([], { forgotten: [{ id: 'x', at: at(27, 12) }] }));
    check('3. deleted again after the Undo: the newest wins, it\'s gone', !againGone.shelf.items.some((i) => i.id === 'x'));
    const u = tempDir('undo');
    fs.writeFileSync(path.join(u, 'shelf.json'), JSON.stringify(shelfOf([item('e', 'Example', { example: true }), item('m', 'Mine')])));
    const us = openStore(u);
    const { removed } = us.removeExamples();
    us.putBack(removed);
    const rec = us.getAll().forgotten.find((f) => f.id === 'e');
    check('3. the store\'s Undo marks the delete as undone instead of erasing it', !!rec && !!rec.back && Date.parse(rec.back) >= Date.parse(rec.at));

    // --- 6. Two devices with Sync off keep their own daily copy ----------------------
    // The local day, as gdrive.js names copies (the UTC day differs around midnight).
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const dev = async (name, title) => {
      const dir = tempDir(name);
      fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify(shelfOf([item(name, title)])));
      const store = openStore(dir);
      const drive = createDrive(store);
      await drive.connect();
      return { dir, store, drive };
    };
    const one = await dev('one', 'Only on the first');
    const two = await dev('two', 'Only on the second');
    await one.drive.backup(true);
    await two.drive.backup(true);
    const copies = [...google.files.values()].filter((f) => new RegExp(`^shelf-${today}-[a-z0-9]{8}\\.json$`).test(f.name));
    check('6. each device writes its own copy of the day', copies.length === 2 && new Set(copies.map((f) => f.name)).size === 2);
    check('6. ...and neither is written over by the other', copies.some((f) => f.body.includes('Only on the first')) && copies.some((f) => f.body.includes('Only on the second')));
    await one.drive.backup(true);
    check('6. backing up again replaces only its own copy', [...google.files.values()].filter((f) => f.name.startsWith(`shelf-${today}-`)).length === 2);
    const newest = await two.drive.newest();
    check('6. restore finds the newest copy of all devices', !!newest && newest.parsed.items[0].id === 'one', newest && newest.parsed.items[0].id);

    // --- 4. The internet goes while locking: the recovery code is still shown --------
    google.set({ downAfter: 'shelf-lock.json' });
    let on = null, error = '';
    try { on = await one.drive.lockOn('a long secret phrase'); } catch (err) { error = err.message; }
    google.set({ down: false, downAfter: '' });
    check('4. the internet goes after the lock is made: the code is still given', !!on && /^[A-Z0-9]{4}(-[A-Z0-9]{4}){5}$/.test(on.recovery), error);
    check('4. ...and it says not every file is locked yet', !!on && on.notAll === true);
    const readable = () => [...google.files.values()].filter((f) => f.mimeType !== 'application/vnd.google-apps.folder' && f.name !== 'shelf-lock.json' && !lock.isSealed(f.body));
    check('4. (some files were left readable, as when the internet goes)', readable().length > 0);
    await one.drive.backup(true);
    check('4. the next backup locks the rest', readable().length === 0, readable().map((f) => f.name).join());
    const theKey = await lock.unlockWith(JSON.parse(google.byName('shelf-lock.json').body.toString()), on.recovery);
    check('4. the code that was shown really opens the lock', !!theKey);

    // --- 2. A restore turns Sync off, and says so first ------------------------------
    await js(`shelf.syncSetOn(true)`);
    const backupFile = path.join(tempDir('backup'), 'shelf.json');
    fs.writeFileSync(backupFile, JSON.stringify(shelfOf([item('r1', 'From the backup')])));
    answers.open = [backupFile];
    answers.message = 0;
    const restored = await js(`shelf.backupRestore()`);
    const asked = calls.message[calls.message.length - 1] || {};
    check('2. the restore question says Sync is turned off here', /Sync is turned off here\./.test(asked.detail || ''), asked.detail);
    check('2. the backup is restored', restored.restored === true && saved().items.some((i) => i.id === 'r1'));
    check('2. ...and Sync is off, so the other devices can\'t undo it', (await js(`shelf.syncStatus()`)).on === false);
    const again = await js(`shelf.backupRestore()`);
    check('2. with Sync off, the question doesn\'t mention it', again.restored === true && !/Sync/.test(calls.message[calls.message.length - 1].detail));

    // --- 5. The phone's copy: its pictures become files --------------------------------
    const b64 = `data:image/png;base64,${t.png.toString('base64')}`;
    const phoneCopy = path.join(tempDir('phonecopy'), 'shelfish-2026-12-24.json');
    fs.writeFileSync(phoneCopy, JSON.stringify(shelfOf([
      item('p1', 'Phone book', { kind: 'book', image: b64, notes: [{ id: 'n1', at: T, kind: 'panel', text: '', photo: b64 }] }),
      item('p2', 'Not a picture', { url: '', image: 'data:text/html;base64,PHNjcmlwdD4=' }),
    ])));
    answers.open = [phoneCopy];
    const imported = await js(`shelf.importData()`);
    const after = saved();
    const p1 = after.items.find((i) => i.id === 'p1');
    const fileOf = (v) => path.join(t.dir, 'files', decodeURIComponent(String(v).replace('shelf-file://files/', '')));
    check('5. the phone\'s copy comes in', imported && imported.added === 2);
    check('5. its cover becomes a picture file', !!p1 && p1.image.startsWith('shelf-file://files/') && fs.readFileSync(fileOf(p1.image)).equals(t.png), p1 && p1.image.slice(0, 40));
    check('5. ...and so does a picture in its notes', !!p1 && !!p1.notes[0].photo && fs.readFileSync(path.join(t.dir, 'files', p1.notes[0].photo)).equals(t.png));
    check('5. shelf.json holds no picture as text', !fs.readFileSync(t.file, 'utf8').includes('data:'));
    check('5. something that isn\'t a picture is dropped', after.items.find((i) => i.id === 'p2').image === '');
    await until(`true`);
    await wait(200);
  } catch (err) {
    check('the test ran to the end', false, err.stack);
  } finally {
    for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
    google.close();
    await t.finish();
  }
});
