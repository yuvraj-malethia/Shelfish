// All of Shelf's data lives in one JSON file: shelf.json in the app's data
// folder (%APPDATA%\Shelf). Files you attach (PDFs, screenshots) are copied
// into the files\ folder next to it. This module is the only code that reads
// or writes either.
//
// Saves write a temp file and then rename it over the real one, so a crash
// mid-write can't leave half a file. The previous version is kept as shelf.json.bak.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { makeSeed, makeItem, upgrade, defaultSettings, isStarter, isUntouched, CATEGORIES, VERSION: FORMAT } = require('./seed');
const { t } = require('./renderer/i18n.js');
const rules = require('./renderer/rules.js'); // the rules every app shares
const { SHARED_SETTINGS, logKey } = require('./sync/merge.js');

// Fields the UI is allowed to set on an item. Everything else (dates, counts)
// is managed here.
const EDITABLE = ['title', 'url', 'note', 'category', 'status', 'time', 'tags', 'progress', 'rating',
  'takeaway', 'image', 'icon', 'siteName', 'description', 'file', 'fileName', 'kind', 'unit', 'at', 'total', 'inbox',
  'author', 'doneYear', 'later', 'size', 'color', 'toSort', 'ongoing'];
const NOTE_KINDS = ['quote', 'favorite', 'note', 'panel'];
// ref = Reference: a bookmark you keep, nothing to do; owned = On my shelf:
// a book you have and haven't read (it only shows in the Library)
const STATUSES = ['want', 'doing', 'done', 'ref', 'owned'];
const KINDS = ['book', 'manga'];
const UNITS = { page: 'p.', chapter: 'ch', volume: 'vol' };
const COLOR_NAMES = ['teal', 'plum', 'amber', 'red', 'blue', 'olive', 'rose', 'slate'];
const LOG_LIMIT = 5000;
const SPINE_VERSION = '|3'; // bumped when the spine colour recipe changes, so colours are worked out again

const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;
// Deleted things wait in the Trash this long, then go for good.
const TRASH_DAYS = 30;
const TRASH_MS = TRASH_DAYS * 24 * 60 * 60 * 1000;
// Sync (sync/merge.js): things deleted for good are remembered a year, so a
// device that was away can't bring them back.
const FORGET_MS = 365 * 24 * 60 * 60 * 1000;
// Copies kept from before each new version of the app first opened the shelf.
const VERSION_COPIES = 3;

// appVersion (main.js passes the app's version): the first time a new version
// opens the shelf, a copy of shelf.json is kept first (shelf.json.before-<version>),
// so a bug in a new version can never cost the shelf as it was.
function openStore(dir, { appVersion = '' } = {}) {
  const file = path.join(dir, 'shelf.json');
  const backup = file + '.bak';
  const filesDir = path.join(dir, 'files');
  let lastWrite = 0; // mtime of our own last save, to tell it apart from someone else's
  let afterWrite = null; // sync.js: told after every save, to sync a few seconds later
  // A shelf saved by a newer Shelfish (a higher format number) is opened but
  // never written: this version doesn't know its new fields and would drop them.
  let readOnly = false;
  let data = load();

  function load() {
    fs.mkdirSync(filesDir, { recursive: true });
    let loaded = null;
    let source = '';
    let broken = false;
    for (const candidate of [file, backup]) {
      try {
        loaded = normalise(JSON.parse(fs.readFileSync(candidate, 'utf8')));
        source = candidate;
        break;
      } catch (err) {
        if (err.code === 'ENOENT') continue;
        // Unreadable file: keep it aside instead of overwriting it, then try the backup.
        fs.copyFileSync(candidate, `${candidate}.broken-${Date.now()}`);
        broken = true;
      }
    }
    readOnly = Boolean(loaded) && loaded.version > FORMAT;
    if (readOnly) return loaded; // no upgrade, no clean-up, no writes
    const next = loaded || makeSeed();
    // Started over because the shelf couldn't be read: the pictures in files\ are
    // the old shelf's, not unused. They stay until a restore brings that shelf back.
    if (broken && !loaded) next.settings.keepFiles = true;
    // First start of a new app version: keep the shelf as it was, before
    // anything below (an upgrade) or later (a bug) changes it.
    let newVersion = false;
    if (appVersion && next.settings.lastRun !== appVersion) {
      if (loaded) keepCopy(source, appVersion);
      next.settings.lastRun = appVersion;
      newVersion = true;
    }
    const upgraded = loaded ? upgrade(next) : false;
    // A shelf made earlier (an older version, a first start that was closed)
    // but never used still gets the welcome. An answered welcome never returns.
    const welcome = loaded && !next.settings.welcomeSeen && !next.settings.welcome && isUntouched(next);
    if (welcome) {
      next.settings.welcome = true;
      for (const item of next.items) item.example = true; // older starters weren't marked
    }
    if (!Array.isArray(next.trash)) next.trash = []; // a brand-new shelf (makeSeed) has none yet
    if (!Array.isArray(next.forgotten)) next.forgotten = [];
    const before = next.trash.length;
    const purgedAt = new Date().toISOString();
    next.trash = next.trash.filter((item) => {
      if (Date.now() - Date.parse(item.deletedAt) < TRASH_MS) return true;
      next.forgotten.push({ id: String(item.id), at: purgedAt }); // gone for good, on every device
      return false;
    });
    if (!loaded || upgraded || welcome || newVersion || next.trash.length !== before) write(next);
    removeOrphanFiles(next);
    return next;
  }

  // shelf.json.before-3.2.0 etc.: the newest VERSION_COPIES are kept.
  function keepCopy(source, version) {
    const name = `shelf.json.before-${String(version).replace(/[^0-9a-z.-]/gi, '')}`;
    fs.copyFileSync(source, path.join(dir, name));
    const copies = fs.readdirSync(dir)
      .filter((f) => f.startsWith('shelf.json.before-') && !f.startsWith('shelf.json.before-restore-'))
      .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    for (const old of copies.slice(VERSION_COPIES)) fs.rmSync(path.join(dir, old.f), { force: true });
  }

  function write(next) {
    if (readOnly) return; // see readOnly above
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    if (fs.existsSync(file)) fs.copyFileSync(file, backup);
    fs.renameSync(tmp, file);
    lastWrite = fs.statSync(file).mtimeMs;
    if (afterWrite) afterWrite();
  }

  // A part of a book in the Trash: { id (the part's own), part: 'note' |
  // 'character', itemId, label, entry (the note or character as it was),
  // deletedAt }. No title/url/file on purpose: an older Shelfish skips such
  // entries instead of turning them into odd items.
  function trashPart(item, part, entry) {
    const what = part === 'character' ? entry.name || t('trashPart.character')
      : entry.kind === 'panel' ? t('trashPart.picture') : entry.kind === 'quote' ? t('trashPart.quote') : entry.kind === 'favorite' ? t('trashPart.favorite') : t('trashPart.note');
    const where = entry.where ? `, ${entry.where}` : '';
    const label = t('trashPart.label', { what, title: item.title || t('trashPart.aBook'), where });
    data.trash.unshift({ id: entry.id, part, itemId: item.id, label, entry, deletedAt: new Date().toISOString() });
  }

  let batching = false; // updateItems: one write at the end, not one per item
  function save() {
    if (!batching) write(data);
  }

  // Files no item uses any more (deleted item, replaced picture). Only ones
  // older than a day, so Undo and half-finished adds never lose a file.
  function removeOrphanFiles(next) {
    if (next.settings.keepFiles) return; // see load(): an unreadable shelf's pictures
    const used = new Set();
    for (const item of [...next.items, ...next.trash]) { // the Trash keeps its files until it's emptied
      if (item.part) { // a deleted picture, moment or character
        if (item.entry.photo) used.add(item.entry.photo);
        continue;
      }
      if (item.file) used.add(item.file);
      if (item.image.startsWith('shelf-file://files/')) used.add(decodeURIComponent(item.image.slice(19)));
      for (const entry of [...item.notes, ...item.characters]) if (entry.photo) used.add(entry.photo);
    }
    for (const name of fs.readdirSync(filesDir)) {
      const full = path.join(filesDir, name);
      if (!used.has(name) && Date.now() - fs.statSync(full).mtimeMs > ORPHAN_AGE_MS) fs.rmSync(full, { force: true });
    }
  }

  function addLog(type, itemId, extra = {}) {
    data.log.push({ at: new Date().toISOString(), type, itemId, ...extra });
    if (data.log.length > LOG_LIMIT) data.log.splice(0, data.log.length - LOG_LIMIT);
  }

  function find(id) {
    return data.items.find((item) => item.id === id);
  }

  // Sync: every change to an item moves its time on (the newer copy wins), and
  // what is deleted for good is remembered (data.forgotten).
  let device = 'here'; // this device's own name for its open counts (sync.js sets it)
  const now = () => new Date().toISOString();
  function touch(item) {
    item.updatedAt = now();
  }
  function forget(id) {
    const at = now();
    data.forgotten = (data.forgotten || []).filter((f) => f.id !== String(id) && Date.now() - Math.max(Date.parse(f.at) || 0, Date.parse(f.back) || 0) < FORGET_MS);
    data.forgotten.push({ id: String(id), at });
  }
  // Undo: the entry stays, marked `back`, so a device that already deleted it
  // learns it's back (merge.js: the newer of `at` and `back` wins).
  function unforget(ids) {
    const back = new Set(ids.map(String));
    const at = now();
    data.forgotten = (data.forgotten || []).map((f) => (back.has(f.id) ? { id: f.id, at: f.at, back: at } : f));
  }

  // "Frankenstein.pdf" -> "m3k9x2-frankenstein.pdf": unique, safe to use in a URL.
  function storedName(originalName) {
    const ext = path.extname(originalName).toLowerCase().replace(/[^.a-z0-9]/g, '');
    const base = path.basename(originalName, path.extname(originalName))
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'file';
    return `${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}-${base}${ext}`;
  }

  return {
    file,
    filesDir,
    // True when the shelf was saved by a newer Shelfish: nothing is written.
    get readOnly() {
      return readOnly;
    },
    format: FORMAT,

    getAll() {
      return data;
    },

    // Reads the file again (another program can change it, so it
    // never saves over something the app wrote in the meantime).
    reload() {
      data = load();
    },

    // Remove the examples: every starter item goes, anything you added stays.
    // Returns what was taken, so Undo can put it back (putBack).
    removeExamples() {
      const removed = data.items.filter(isStarter);
      data.items = data.items.filter((item) => !isStarter(item));
      for (const item of removed) forget(item.id); // never back from another device
      const ids = new Set(data.items.map((item) => item.id));
      const removedLog = data.log.filter((entry) => entry.itemId && !ids.has(entry.itemId));
      data.log = data.log.filter((entry) => !entry.itemId || ids.has(entry.itemId));
      save();
      return { data, removed: { items: removed, log: removedLog } };
    },

    putBack(removed) {
      const have = new Set(data.items.map((item) => item.id));
      const items = (removed && Array.isArray(removed.items) ? removed.items : []).filter((item) => item && item.id && !have.has(item.id));
      unforget(items.map((item) => item.id));
      data.items.push(...normalise({ items }).items.map((item) => ({ ...item, updatedAt: now() }))); // normalise keeps each item's own id
      if (removed && Array.isArray(removed.log)) data.log.push(...removed.log);
      save();
      return data;
    },

    // Calls onChange after something other than this store saved shelf.json.
    watch(onChange) {
      let timer = null;
      fs.watch(dir, (_event, name) => {
        if (name !== 'shelf.json') return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          const stat = fs.statSync(file, { throwIfNoEntry: false });
          if (!stat || stat.mtimeMs === lastWrite) return;
          data = load();
          onChange();
        }, 250);
      });
    },

    setSetting(key, value) {
      data.settings[key] = value;
      if (SHARED_SETTINGS.includes(key)) data.settings[`${key}At`] = now(); // text-ok: a field name. The same on every device: the newer wins
      save();
    },

    // Sync: this device's name for its open counts, and the merged shelf.
    setDevice(id) {
      device = String(id || 'here');
    },
    onWrite(fn) {
      afterWrite = fn;
    },
    replaceAll(next) {
      if (readOnly) return data;
      data = normalise(next);
      write(data);
      return data;
    },

    filePath(name) {
      return path.join(filesDir, path.basename(String(name)));
    },

    // Copies a file the user picked or dropped into the files folder.
    addFile(sourcePath) {
      const name = storedName(path.basename(sourcePath));
      fs.copyFileSync(sourcePath, path.join(filesDir, name));
      return { file: name, fileName: path.basename(sourcePath) };
    },

    // Saves a downloaded book or manga cover into the files folder.
    addCover(bytes, ext) {
      const name = storedName(`cover${ext}`);
      fs.writeFileSync(path.join(filesDir, name), bytes);
      return { file: name, fileName: `cover${ext}` };
    },

    // Saves a photo sent from the phone (Telegram) into the files folder.
    addPhoto(bytes, ext) {
      const d = new Date();
      const two = (n) => String(n).padStart(2, '0');
      const fileName = `Phone photo ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}${ext}`; // text-ok: a file name / a header
      const name = storedName(fileName);
      fs.writeFileSync(path.join(filesDir, name), bytes);
      return { file: name, fileName };
    },

    // Journal entries are saved straight away (not with the editor's Save).
    addNote(itemId, input) {
      const item = find(itemId);
      const text = String(input.text || '').trim().slice(0, 5000);
      const kind = NOTE_KINDS.includes(input.kind) ? input.kind : 'note';
      const where = String(input.where || '').trim().slice(0, 60);
      // A favourite chapter can be just the chapter ("ch 120"), like on the phone.
      if (!item || (!text && !input.photo && !(kind === 'favorite' && where))) return null;
      item.notes.push({
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        kind,
        text,
        where,
        photo: input.photo ? path.basename(String(input.photo)) : '',
      });
      touch(item);
      addLog('note', itemId);
      save();
      return item;
    },

    // Changes where a note or picture is from and its words (the picture stays).
    updateNote(itemId, noteId, input) {
      const item = find(itemId);
      const note = item && item.notes.find((n) => n.id === noteId);
      if (!note) return null;
      if ('where' in input) note.where = String(input.where || '').trim().slice(0, 60);
      if ('text' in input) note.text = String(input.text || '').trim().slice(0, 5000);
      note.editedAt = now();
      touch(item);
      save();
      return item;
    },

    // Deleted pictures, moments and characters go to the Trash too, as a
    // "part" of their book (see trashPart), so they can be put back.
    // { undo: true } = Undo right after adding it: it goes away without a Trash
    // entry, and its line in the Log goes too, so a mis-tap doesn't count.
    deleteNote(itemId, noteId, { undo = false } = {}) {
      const item = find(itemId);
      if (!item) return null;
      const note = item.notes.find((n) => n.id === noteId);
      item.notes = item.notes.filter((n) => n.id !== noteId);
      if (note) touch(item);
      if (note && undo) {
        forget(note.id);
        const i = data.log.findLastIndex((e) => e.type === 'note' && e.itemId === itemId);
        if (i >= 0 && Date.parse(data.log[i].at) >= Date.parse(note.at) - 1000) forget(`log:${logKey(data.log.splice(i, 1)[0])}`);
      } else if (note) trashPart(item, 'note', note);
      save();
      return item;
    },

    // Who's who in a book: adds a character, or updates one when input.id matches.
    saveCharacter(itemId, input) {
      const item = find(itemId);
      const name = String(input.name || '').trim().slice(0, 80);
      if (!item || !name) return null;
      const fields = {
        name,
        about: String(input.about || '').trim().slice(0, 2000),
        where: String(input.where || '').trim().slice(0, 60),
        photo: input.photo ? path.basename(String(input.photo)) : '',
      };
      const existing = input.id && item.characters.find((c) => c.id === input.id);
      if (existing) Object.assign(existing, fields, { editedAt: now() });
      else item.characters.push({ id: crypto.randomUUID(), at: new Date().toISOString(), ...fields });
      touch(item);
      save();
      return item;
    },

    deleteCharacter(itemId, characterId) {
      const item = find(itemId);
      if (!item) return null;
      const character = item.characters.find((c) => c.id === characterId);
      item.characters = item.characters.filter((c) => c.id !== characterId);
      if (character) {
        touch(item);
        trashPart(item, 'character', character);
      }
      save();
      return item;
    },

    // Saves a pasted screenshot (PNG bytes) into the files folder.
    addImage(pngBuffer) {
      const d = new Date();
      const two = (n) => String(n).padStart(2, '0');
      const fileName = `Screenshot ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.png`; // text-ok: a file name / a header
      const name = storedName(fileName);
      fs.writeFileSync(path.join(filesDir, name), pngBuffer);
      return { file: name, fileName };
    },

    // Creates the item if the id is new (this is also how "Undo delete" restores one).
    saveItem(input) {
      let item = input.id && find(input.id);
      const isNew = !item;
      if (isNew) {
        item = makeItem(pick(input, ['id', 'createdAt', 'openedAt', 'openCount', 'doneAt', 'fetchedAt']));
        data.items.unshift(item);
      }
      // A restored item (Undo delete) arrives with its old doneAt: keep it, don't log it twice.
      const wasDone = item.status === 'done' || Boolean(isNew && input.doneAt);
      const oldUrl = isNew ? null : item.url;
      const oldAt = item.at;
      const oldStatus = item.status;
      Object.assign(item, clean(pick(input, EDITABLE)));
      if (!isNew) item.example = false; // you changed it: it's yours now, not an example
      item.updatedAt = new Date().toISOString();

      // Books and manga: the progress text ("ch 120") follows the numbers, and
      // each change is logged so the Reading screen can count pages/chapters read.
      // Done means read to the end: the place moves to the last page/chapter.
      if (item.kind && item.status === 'done' && !wasDone && item.total) item.at = item.total;
      if (item.kind) {
        if (!UNITS[item.unit]) item.unit = item.kind === 'book' ? 'page' : 'chapter';
        if (item.total && item.at > item.total) item.at = item.total; // can't be past the last page
        item.progress = item.at ? `${UNITS[item.unit]} ${item.at}` : '';
        // Moving your place forward starts a book, but a status you just chose
        // yourself (Want to, Not now with pages read) is never overruled.
        const statusChosen = input.status !== undefined && input.status !== oldStatus;
        if (item.at > oldAt && ['want', 'owned'].includes(item.status) && !statusChosen) item.status = 'doing';
        // A book already finished whose place fills in later (its page count
        // arrived from the cover search after Paste your list) wasn't read
        // today: only a change while you read it, or finishing it, is logged.
        const stillDone = wasDone && item.status === 'done';
        if (!isNew && item.at !== oldAt && !stillDone) addLog('progress', item.id, { value: item.at, delta: item.at - oldAt, unit: item.unit });
        if (item.at !== oldAt) item.placeAt = item.updatedAt; // your place has its own time (sync)
      }

      // The reading link follows your place: going from ch 216 to 217 turns
      // ".../one-punch-man-chapter-216/" into ".../one-punch-man-chapter-217/".
      // Only when the link wasn't changed in the same save, and only if the old
      // number is in it.
      let followed = false;
      if (item.kind && item.url && item.url === oldUrl && item.at !== oldAt && oldAt > 0) {
        const moved = followChapter(item.url, oldAt, item.at);
        if (moved) {
          item.url = moved;
          followed = true;
        }
      }

      // A new link needs a new preview, unless the window already fetched one.
      if (item.url !== oldUrl && !followed) item.fetchedAt = item.siteName || !item.url ? item.updatedAt : null;

      if (['done', 'ref', 'owned'].includes(item.status)) item.later = ''; // nothing to come back to
      if (item.status === 'done' && !wasDone) {
        item.doneAt = item.updatedAt;
        addLog('done', item.id);
      } else if (item.status !== 'done') {
        // Un-done the same day (a mis-click): that finish no longer counts in the Log.
        const today = new Date().toDateString();
        const i = wasDone ? data.log.findLastIndex((e) => e.type === 'done' && e.itemId === item.id) : -1;
        if (i >= 0 && new Date(data.log[i].at).toDateString() === today) forget(`log:${logKey(data.log.splice(i, 1)[0])}`);
        item.doneAt = null;
      }
      if (isNew && !input.createdAt) addLog('add', item.id);
      save();
      return item;
    },

    // Undo right after Done: everything Done changed goes back (status, your
    // place and the link that followed it, the Later day) and the Log forgets
    // it, so a mis-click leaves no trace: no finish, no pages read.
    // `before` = { status, at, later } as they were just before Done.
    undoDone(itemId, before = {}) {
      const item = find(itemId);
      if (!item || item.status !== 'done') return null;
      const status = STATUSES.includes(before.status) && before.status !== 'done' ? before.status : 'want';
      const at = Number.isFinite(Number(before.at)) ? Number(before.at) : item.at;
      const atDone = item.at;
      batching = true;
      try {
        this.saveItem({ id: item.id, status, ...(item.kind ? { at } : {}), later: String(before.later || '') });
      } finally {
        batching = false;
      }
      // The place filled to the end by Done (+) and moved back now (-) cancel
      // out: both Log lines go (saveItem has just written the second one last).
      const back = data.log.length - 1;
      if (item.kind && item.at !== atDone && back >= 0 && data.log[back].type === 'progress' && data.log[back].itemId === item.id) {
        const fill = data.log.findLastIndex((e, i) => i < back && e.type === 'progress' && e.itemId === item.id);
        if (fill >= 0 && data.log[fill].delta === -data.log[back].delta) {
          for (const i of [back, fill]) forget(`log:${logKey(data.log.splice(i, 1)[0])}`);
        }
      }
      save();
      return item;
    },

    // Many new links at once (bookmarks from a browser), saved in one write.
    // They keep the date you bookmarked them, so they don't count as this
    // week's activity in the Log.
    addItems(inputs) {
      const added = [];
      for (const input of inputs) {
        const item = makeItem(pick(input, ['createdAt']));
        Object.assign(item, clean(pick(input, EDITABLE)));
        data.items.unshift(item);
        added.push(item);
      }
      if (added.length) save();
      return added;
    },

    // Sorted links: their category, and no longer waiting to be sorted.
    sortItems(ids, category) {
      const now = new Date().toISOString();
      const changed = [];
      for (const id of ids) {
        const item = find(id);
        if (!item) continue;
        Object.assign(item, { category: String(category), toSort: '', updatedAt: now });
        changed.push(item);
      }
      if (changed.length) save();
      return changed;
    },

    // Saves the order you dragged cards into (ids first to last). field:
    // 'order' for the Reading screen, 'shelfOrder' for a Shelf category,
    // 'libraryOrder' for the Library.
    reorder(ids, field = 'order') {
      const key = ['shelfOrder', 'libraryOrder'].includes(field) ? field : 'order';
      ids.forEach((id, i) => {
        const item = find(id);
        if (item && item[key] !== i + 1) {
          item[key] = i + 1;
          touch(item);
        }
      });
      save();
    },

    // Deleting moves things to the Trash (newest first); restoreItems brings
    // them back as they were, emptyTrash removes them for good.
    deleteItems(ids) {
      const gone = new Set(ids.map(String));
      const now = new Date().toISOString();
      const moved = data.items.filter((item) => gone.has(item.id));
      if (!moved.length) return data.trash;
      data.items = data.items.filter((item) => !gone.has(item.id));
      data.trash.unshift(...moved.map((item) => ({ ...item, deletedAt: now })));
      save();
      return data.trash;
    },

    // Whole things first, then parts (a picture goes back into its book, so
    // the book must be back already). A part whose book is gone stays.
    // items = the things put back plus the books that got a part back.
    restoreItems(ids) {
      const back = new Set(ids.map(String));
      const have = new Set(data.items.map((item) => item.id));
      const restored = [];
      data.trash = data.trash.filter((entry) => {
        if (!back.has(entry.id) || entry.part) return true;
        const { deletedAt, ...item } = entry;
        if (!have.has(item.id)) restored.push({ ...item, updatedAt: now() }); // newer than the delete, so it stays back on every device
        return false;
      });
      data.items.unshift(...restored);
      const touched = [];
      data.trash = data.trash.filter((entry) => {
        if (!back.has(entry.id) || !entry.part) return true;
        const item = find(entry.itemId);
        if (!item) return true; // its book is in the Trash or gone: stays here
        const list = entry.part === 'note' ? item.notes : item.characters;
        if (!list.some((x) => x.id === entry.entry.id)) {
          list.push({ ...entry.entry, restoredAt: now() });
          touch(item);
          list.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
        }
        if (!restored.includes(item) && !touched.includes(item)) touched.push(item);
        return false;
      });
      save();
      return { items: [...restored, ...touched], trash: data.trash };
    },

    // ids: those to delete for good; none = the whole Trash.
    emptyTrash(ids) {
      const which = Array.isArray(ids) ? new Set(ids.map(String)) : null;
      for (const entry of data.trash) if (!which || which.has(entry.id)) forget(entry.id);
      data.trash = which ? data.trash.filter((entry) => !which.has(entry.id)) : [];
      save();
      return data.trash;
    },

    // Many items changed at once (Shelf's Select, the import sorter's Save):
    // [{ id, category?, status?, toSort? }]. Each goes through saveItem's
    // rules (Done logs and fills the place, Not done takes back today's
    // finish), written once at the end.
    updateItems(list) {
      const changed = [];
      batching = true;
      try {
        for (const change of list) {
          if (!change || !find(String(change.id))) continue;
          const fields = pick(change, ['category', 'status', 'toSort', 'later']);
          if ('category' in fields) fields.category = String(fields.category);
          changed.push(this.saveItem({ id: String(change.id), ...fields }));
        }
      } finally {
        batching = false;
      }
      if (changed.length) save();
      return changed;
    },

    markOpened(id) {
      const item = find(id);
      if (!item) return null;
      item.openedAt = new Date().toISOString();
      // Each device counts its own opens; the total adds them up (sync).
      const opens = item.opens && typeof item.opens === 'object' ? { ...item.opens } : (item.openCount ? { before: item.openCount } : {});
      opens[device] = (opens[device] || 0) + 1;
      item.opens = opens;
      item.openCount = Object.values(opens).reduce((sum, n) => sum + n, 0);
      touch(item);
      item.later = ''; // you came back to it
      addLog('open', id);
      save();
      return item;
    },

    // Fills in what the link preview found, without overwriting what the user typed.
    // Colours worked out from covers ({ id: { spine, glow } }, or an old-style
    // { id: '#rrggbb' } spine colour); spineFor is the cover they came from, so
    // a new cover gets new colours. glow = the book page's glow (cover-tools.js).
    setSpines(colors) {
      const hex = (c) => (/^#[0-9a-f]{6}$/.test(c) ? c : '');
      for (const [id, color] of Object.entries(colors)) {
        const item = find(id);
        if (!item) continue;
        const both = color && typeof color === 'object' ? color : { spine: color, glow: '' };
        item.spineColor = hex(both.spine);
        item.glowColor = hex(both.glow);
        item.spineFor = `${item.image}${SPINE_VERSION}`;
      }
      save();
    },

    setPreview(id, preview) {
      const item = find(id);
      if (!item) return null;
      if (!item.title || item.title === item.url) item.title = preview.title || item.title;
      for (const key of ['icon', 'siteName', 'description']) {
        if (preview[key]) item[key] = preview[key];
      }
      // A book's cover is never swapped for the reading site's picture.
      if (preview.image && !item.image.startsWith('shelf-file:') && !(item.kind && item.image)) item.image = preview.image;
      item.fetchedAt = new Date().toISOString();
      touch(item);
      save();
      return item;
    },

    saveCategories(categories) {
      const before = data.categories.map((c) => c.id);
      data.categories = categories
        .filter((c) => c && c.id && String(c.name || '').trim())
        .map((c) => ({
          id: String(c.id), name: String(c.name).trim().slice(0, 40), color: cleanColor(c.color), icon: c.icon,
          home: c.home !== false, hidden: Boolean(c.hidden),
        }));
      const kept = new Set(data.categories.map((c) => c.id));
      for (const id of before) if (!kept.has(id)) forget(`cat:${id}`); // deleted: not back from another device
      data.settings.categoriesAt = now();
      save();
      return data.categories;
    },

    // Adds items from an exported file. Items already on the shelf (same id or
    // same link) are skipped, so importing the same file twice is harmless.
    // Attached files are not part of an export, so imported items lose them.
    importData(incoming) {
      const parsed = normalise(Array.isArray(incoming) ? { items: incoming } : incoming);
      const ids = new Set(data.items.map((item) => item.id));
      const urls = new Set(data.items.map((item) => item.url).filter(Boolean));
      const files = new Set(data.items.map((item) => item.file).filter(Boolean));
      let added = 0;
      for (const item of parsed.items) {
        if (ids.has(item.id) || (item.url && urls.has(item.url)) || (item.file && files.has(item.file))) continue;
        if (item.file && !fs.existsSync(path.join(filesDir, item.file))) Object.assign(item, { file: '', fileName: '' });
        data.items.push(item);
        added += 1;
      }
      let newCategory = false;
      for (const category of parsed.categories) {
        if (!data.categories.some((c) => c.id === category.id)) {
          data.categories.push(category);
          newCategory = true;
        }
      }
      if (newCategory) data.settings.categoriesAt = now();
      save();
      return added;
    },
  };
}

// Makes sure data read from disk (or an import) has every field the app expects.
function normalise(raw) {
  const categories = (Array.isArray(raw && raw.categories) && raw.categories.length
    ? raw.categories : CATEGORIES).map((c) => ({ home: true, ...c }));
  const items = (Array.isArray(raw && raw.items) ? raw.items : [])
    .filter((item) => item && (item.title || item.url || item.file))
    .map((item) => makeItem({
      ...item,
      ...clean(pick(item, EDITABLE)),
      notes: Array.isArray(item.notes) ? item.notes : [],
      characters: Array.isArray(item.characters) ? item.characters : [],
    }));
  const log = Array.isArray(raw && raw.log) ? raw.log : [];
  // The Trash: whole items as they were, plus when they were deleted.
  const trash = (Array.isArray(raw && raw.trash) ? raw.trash : [])
    .filter((item) => item && !Number.isNaN(Date.parse(item.deletedAt)) && (item.part
      ? ['note', 'character'].includes(item.part) && item.itemId && item.entry && item.entry.id === item.id
      : item.title || item.url || item.file))
    .map((item) => (item.part
      ? { id: String(item.id), part: item.part, itemId: String(item.itemId), label: String(item.label || ''), entry: item.entry, deletedAt: item.deletedAt }
      : { ...normalise({ items: [item], categories: [{ id: 'x' }] }).items[0], deletedAt: item.deletedAt }));
  const saved = (raw && raw.settings) || {};
  const defaults = defaultSettings();
  const settings = {
    ...defaults,
    ...saved,
    telegram: { ...defaults.telegram, ...saved.telegram },
    backup: { ...defaults.backup, ...saved.backup },
    google: { ...defaults.google, ...saved.google },
  };
  // A shelf in use before the hints existed has seen enough: no hints for it.
  settings.hints = Array.isArray(saved.hints) ? saved.hints.filter((h) => typeof h === 'string').slice(0, 50)
    : items.every(isStarter) ? [] : ['*'];
  delete settings.gdrive; // the old Google Drive sign-in (removed in 2.5.0): its sealed key goes too
  // Deleted for good (sync): [{ id, at }], a year.
  const forgotten = (Array.isArray(raw && raw.forgotten) ? raw.forgotten : [])
    .filter((f) => f && f.id != null && Date.now() - Math.max(Date.parse(f.at) || 0, Date.parse(f.back) || 0) < FORGET_MS)
    .map((f) => (typeof f.back === 'string' ? { id: String(f.id), at: f.at, back: f.back } : { id: String(f.id), at: f.at }));
  return { version: (raw && raw.version) || 1, categories, items, log, settings, trash, forgotten };
}

// Swaps the last `from` in a link's path for `to` ("chapter-216" -> "chapter-217").
// The site's name is left alone (w76.onepiece-... must not become w77). Returns
// '' when the number isn't in the link, so the link stays as it was.
function followChapter(url, from, to) {
  return rules.followChapter(url, from, to);
}

// A category colour: one of the named colours, or any #rrggbb from the picker.
function cleanColor(color) {
  const value = String(color || '').trim().toLowerCase();
  return COLOR_NAMES.includes(value) || /^#[0-9a-f]{6}$/.test(value) ? value : 'slate';
}

// A book's real size in cm: { h, w, d } (height, width, thickness; d 0 =
// not known), or null. One decimal, within what a book can be.
function cleanSize(size) {
  const n = (value, lo, hi) => {
    const x = Math.round(Number(value) * 10) / 10;
    return x >= lo && x <= hi ? x : 0;
  };
  const s = size && typeof size === 'object' ? size : {};
  const h = n(s.h, 5, 60);
  const w = n(s.w, 3, 50);
  return h && w ? { h, w, d: n(s.d, 0.1, 20) } : null;
}

function pick(obj, keys) {
  const out = {};
  for (const key of keys) if (obj[key] !== undefined) out[key] = obj[key];
  return out;
}

// Trims strings and fixes types so bad input can't break the file.
function clean(fields) {
  const out = { ...fields };
  if ('size' in out) out.size = cleanSize(out.size);
  if ('color' in out) out.color = /^#[0-9a-f]{6}$/i.test(String(out.color)) ? String(out.color).toLowerCase() : '';
  if ('later' in out) out.later = /^\d{4}-\d{2}-\d{2}$/.test(String(out.later)) ? String(out.later) : '';
  if ('doneYear' in out) out.doneYear = Math.max(-1, Math.min(3000, Math.trunc(Number(out.doneYear) || 0)));
  for (const key of ['title', 'url', 'note', 'progress', 'takeaway', 'siteName', 'description', 'image', 'icon', 'fileName', 'author', 'toSort']) {
    if (key in out) out[key] = String(out[key] ?? '').trim();
  }
  if ('file' in out) out.file = out.file ? path.basename(String(out.file)) : '';
  if ('tags' in out) {
    out.tags = rules.cleanTags(out.tags); // lower case, no leading #, no repeats
  }
  if ('status' in out && !STATUSES.includes(out.status)) out.status = 'want';
  if ('time' in out && !['quick', 'medium', 'long'].includes(out.time)) out.time = 'quick';
  if ('rating' in out) out.rating = rules.cleanRating(out.rating); // whole stars, 0-5
  // The phone inbox (Telegram, removed in 3.1.4) is gone for good in 3.5.0: what
  // still waited there becomes a normal thing on the shelf, like "Keep all" did.
  if ('inbox' in out) out.inbox = false;
  if ('ongoing' in out) out.ongoing = out.ongoing === true; // the cover search knows the series is still coming out
  if ('kind' in out && !KINDS.includes(out.kind)) out.kind = '';
  if ('unit' in out && !UNITS[out.unit]) out.unit = '';
  // Manga has half chapters (120.5), so one decimal place is kept.
  for (const key of ['at', 'total']) {
    if (key in out) out[key] = Math.max(0, Math.min(100000, Math.round((Number(out[key]) || 0) * 10) / 10));
  }
  return out;
}

module.exports = { openStore, followChapter, SPINE_VERSION, TRASH_DAYS };
