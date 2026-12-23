// Sync: this device's shelf and the shared copy in your Google Drive become one
// ("Shelfish backups/shelf-sync.json"). It runs a few seconds after each
// change, every two minutes while Shelfish is open, and before it closes.
// The rules are in merge.js; this file only decides when, and moves things.
//
// Before a merge changes this shelf, shelf.json is copied aside as
// shelf.json.before-sync. A shared copy from a newer Shelfish is refused, and
// a sync that would move many things to the Trash asks first.
//
// Per device, in sync.json next to shelf.json (never in backups or exports):
//   on        this device syncs
//   device    a random name, for this device's own open counts
//   lastSync  when it last synced (to spot real conflicts)
//   version   the shared copy's version last seen (Drive counts up on each change)
//   sent      a fingerprint of what this device last sent
//   lastAt, error
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { merge, sharedPart, filesOf, looksLikeShelf } = require('./merge');
const { followChapter } = require('../store');
const { isUntouched } = require('../seed');

const SOON_MS = 4000;
const EVERY_MS = 2 * 60 * 1000;
const DEFAULTS = { on: false, device: '', lastSync: '', version: '', sent: '', lastAt: '', error: '' };

function createSync({ dir, store, drive, onApplied = () => {}, onStatus = () => {}, ask = async () => true, log = () => {}, soonMs = SOON_MS, everyMs = EVERY_MS }) {
  const file = path.join(dir, 'sync.json');
  let st = read();
  let running = null;
  let again = false;
  let paused = false; // while the password lock changes every file in Drive
  let soonTimer = null;
  let every = null;

  function read() {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      return { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
    } catch {
      return { ...DEFAULTS };
    }
  }
  function save() {
    fs.writeFileSync(file, JSON.stringify(st, null, 2));
  }
  if (!st.device) {
    st.device = crypto.randomBytes(4).toString('hex');
    save();
  }
  store.setDevice(st.device);

  const iso = () => new Date().toISOString();
  const fingerprint = (shelf) => crypto.createHash('sha256').update(JSON.stringify(sharedPart(shelf))).digest('hex');

  function status() {
    return { on: st.on, signedIn: drive.signedIn(), lastAt: st.lastAt, error: st.error, busy: Boolean(running) };
  }
  function setError(error) {
    st.error = error;
    save();
    onStatus(status());
  }

  // This shelf merged with the shared copy, done in one go (no waiting in
  // between), so nothing saved meanwhile can be lost.
  function mergeNow(remote) {
    const local = store.getAll();
    let base = local;
    // A new device's untouched examples never join a real shelf: it takes the
    // shared copy as it is (the examples are forgotten, the welcome is done).
    if (remote && isUntouched(local)) {
      const at = iso();
      base = {
        ...local,
        items: [],
        log: [],
        trash: [],
        forgotten: [...(local.forgotten || []), ...local.items.map((item) => ({ id: item.id, at }))],
        settings: { ...local.settings, welcome: false, welcomeSeen: true },
      };
    }
    const result = merge(base, remote || null, { lastSync: st.lastSync, now: Date.now(), follow: followChapter });
    return { local, base, result };
  }

  async function once() {
    if (!st.on || !drive.signedIn() || store.readOnly) return;
    // Nothing changed here and nobody else synced: nothing to do (one small question to Drive).
    if (fingerprint(store.getAll()) === st.sent && st.version) {
      const version = await drive.syncVersion();
      if (version === st.version) {
        st.lastAt = iso();
        if (st.error) st.error = '';
        save();
        return;
      }
    }
    const remoteFile = await drive.syncGet();
    let remote = null;
    if (remoteFile) {
      try {
        remote = JSON.parse(remoteFile.text);
      } catch {
        remote = null; // broken: this device's shelf puts it back
      }
      if (!looksLikeShelf(remote)) remote = null;
    }

    let { local, base, result } = mergeNow(remote);
    if (result.refused) return setError('newer');
    if (result.ask) {
      if (!(await ask(result.ask))) {
        st.on = false;
        return setError('stopped');
      }
      ({ local, base, result } = mergeNow(remote)); // again: something may have changed while it asked
    }
    const changedHere = base !== local || JSON.stringify(sharedPart(result.shelf)) !== JSON.stringify(sharedPart(local));
    if (changedHere) {
      if (fs.existsSync(store.file)) fs.copyFileSync(store.file, `${store.file}.before-sync`);
      store.replaceAll(result.shelf);
      if (result.report.conflicts.length) log(`sync: ${result.report.conflicts.length} changed on two devices, the newer kept`);
      onApplied(result.report);
    }
    // What is sent is the shelf as this device saved it (so the next look
    // sees nothing new), taken right away.
    const after = store.getAll();
    const text = JSON.stringify(sharedPart(after));
    const sent = fingerprint(after);

    await drive.syncFiles(filesOf(after));
    // Another device wrote the shared copy while this one was merging: start
    // over with theirs, so nobody's copy is written over (a newer Shelfish's
    // least of all). This device's own shelf is kept either way.
    if ((await drive.syncVersion()) !== (remoteFile ? remoteFile.version : '')) return 'again';
    let version = remoteFile ? remoteFile.version : '';
    if (!remoteFile || text !== remoteFile.text) version = (await drive.syncPut(text, remoteFile && remoteFile.id)).version;

    st = { ...st, lastSync: iso(), lastAt: iso(), version, sent, error: '' };
    save();
  }

  // One sync: again when Drive changed under it (up to 3 times; after that
  // the next regular sync, 2 minutes later, picks it up).
  async function round() {
    for (let i = 0; i < 3; i += 1) {
      try {
        if ((await once()) !== 'again') return;
      } catch (err) {
        // A file in Drive went while this sync used it (another device just
        // replaced it): start over; the third time it counts as an error.
        if (!(err && err.status === 404) || i === 2) throw err;
      }
    }
  }

  function run() {
    if (paused) {
      again = true;
      return Promise.resolve();
    }
    if (running) {
      // A sync is going on: another follows it with this latest change, and
      // the caller (Sync now, closing Shelfish) waits for that one too. When
      // the first ends, `running` is already the follow-up (or null).
      again = true;
      return running.then(() => running);
    }
    running = round()
      .catch((err) => {
        const msg = String(err && err.message || err);
        // 'locked': Drive is locked with a password this device hasn't been given yet.
        setError(err && err.code === 'locked' ? 'locked' : drive.offline(err) ? 'offline' : msg);
        if (!(err && err.code === 'locked')) log(`sync: ${msg}`);
      })
      .finally(() => {
        running = null;
        onStatus(status());
        if (again) {
          again = false;
          run();
        }
      });
    onStatus(status());
    return running;
  }

  return {
    status,
    run,

    start() {
      store.onWrite(() => this.soon());
      if (st.on) setTimeout(() => run(), 3000);
      every = setInterval(() => { if (st.on) run(); }, everyMs);
    },

    // A few seconds after a change (many quick changes = one sync).
    soon() {
      if (!st.on) return;
      clearTimeout(soonTimer);
      soonTimer = setTimeout(() => run(), soonMs);
    },

    async setOn(on) {
      st.on = Boolean(on);
      st.error = '';
      if (!st.on) st.sent = ''; // turned on again later: look at everything once
      save();
      onStatus(status());
      if (st.on) await run();
      return status();
    },

    // Before Shelfish closes: send what changed, but never hold it up long.
    async flush(ms = 8000) {
      clearTimeout(soonTimer);
      clearInterval(every);
      if (!st.on || !drive.signedIn() || fingerprint(store.getAll()) === st.sent) return;
      await Promise.race([run(), new Promise((resolve) => setTimeout(resolve, ms))]);
    },

    // Runs fn with no sync going on (the password lock turning on or off), then syncs.
    async alone(fn) {
      paused = true;
      try {
        if (running) await running;
        return await fn();
      } finally {
        paused = false;
        again = false;
        if (st.on) run();
      }
    },

    // Signed out of Google, or a shelf restored from a backup: start over.
    reset() {
      st = { ...st, on: false, lastSync: '', version: '', sent: '', error: '' };
      save();
      onStatus(status());
    },
  };
}

module.exports = { createSync };
