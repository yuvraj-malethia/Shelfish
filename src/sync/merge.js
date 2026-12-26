// Shelfish sync: how two copies of a shelf become one.
//
// merge(local, remote, opts) -> { shelf, report, ask, refused }
//   local  = this device's shelf (as store.js normalise() makes it)
//   remote = the copy found on Google Drive (may be missing, empty or broken)
//   opts.lastSync  when this device last synced (ISO), to spot real conflicts
//   opts.now       the time (ms), for the Trash's 30 days and forgetting
//   opts.follow    store.followChapter, so a reading link follows the place
//
// One file for every Shelfish app (Windows, Linux, phone). It only works on
// data: no files, no network. The caller copies the shelf aside first,
// uploads/saves the result, and moves pictures.
//
// The rules (agreed 2026-12-17, widened 2026-12-22 so everything syncs):
// 1. Nothing disappears because it is missing on the other side. Only an
//    explicit delete (a Trash entry, or an id in `forgotten`) moves an item.
// 2. Per item, the newer `updatedAt` wins. Notes and characters are combined
//    by id (the newer edit of the same one wins), so a quote added on the
//    phone and a character added on the PC both stay. A deleted
//    note/character (a Trash "part") stays deleted.
// 3. Where you are in a book (`at`) has its own time (`placeAt`): reading on
//    the phone isn't undone by an edit of the title on the PC.
// 4. Opened counts add up: each device counts its own opens (`opens`).
// 5. A delete puts the item in the Trash on the other side; sync never
//    deletes for good. An item restored after the delete comes back.
//    Emptied from a Trash, Undo of a new thing, deleted categories and taken
//    back Log lines are in `forgotten` (kept a year), so they never return.
// 6. Log entries (reading days, done, progress) are combined.
// 7. Shared settings (SHARED_SETTINGS, categories, hints, the welcome) are the
//    same everywhere: the newer change wins. Anonymous counts are the one
//    exception: turning them off spreads to every device, turning them on
//    stays on the device where it was done. Everything else stays per device
//    (theme, language, window, backup folder, Google sign-in, updates...).
// 8. Safety: a missing or broken remote changes nothing here; a newer file
//    format is refused; trashing more than ASK_OVER items asks first.

const FORMAT = 2; // newest shelf.json format this code understands
const ASK_OVER = 10; // trashing more items than this in one sync asks first
const TRASH_DAYS = 30;
const FORGET_DAYS = 365;
const LOG_LIMIT = 5000;
const DAY = 24 * 60 * 60 * 1000;
// Settings that are the same on every device. store.js stamps "<key>At" when
// one changes; the newer wins.
const SHARED_SETTINGS = ['weeklyGoal', 'shelfViews', 'libraryLook', 'librarySort', 'libraryShow', 'libraryPiles',
  'librarySpines', 'bookcaseSeed', 'feedback', 'counting', 'firstWeek'];
// Chosen before Shelfish stamped them, a setting has no date. Then a choice (not
// what every shelf starts with) wins over the start value, and of two choices the
// shared one, so every device ends up with the same.
const UNDATED = ['weeklyGoal', 'shelfViews', 'libraryLook', 'librarySort', 'libraryShow', 'libraryPiles', 'librarySpines', 'bookcaseSeed'];
const PLACE = ['at', 'progress', 'total', 'unit'];

const time = (iso) => { const t = Date.parse(iso || ''); return Number.isNaN(t) ? 0 : t; };
const stamp = (item) => time(item && (item.updatedAt || item.createdAt));
const entryTime = (e) => time(e && (e.editedAt || e.at));

// Is this a shelf at all? (A wrong file, a half-written one, an error page.)
function looksLikeShelf(s) {
  return !!s && typeof s === 'object' && Array.isArray(s.items) && Array.isArray(s.categories);
}

function byId(list) {
  const m = new Map();
  for (const x of list || []) if (x && x.id != null) m.set(String(x.id), x);
  return m;
}

// Notes or characters of one item, combined from both sides. The same one on
// both sides: the newer edit wins (the winner item's on a tie). `deleted` =
// id -> when it went to the Trash; one put back later (restoredAt) stays.
function combineEntries(winnerList, loserList, deleted, gone) {
  const out = byId(loserList);
  for (const [id, e] of byId(winnerList)) {
    const other = out.get(id);
    if (!other || entryTime(e) >= entryTime(other)) out.set(id, e);
  }
  return [...out.values()]
    .filter((e) => !gone(e.id))
    .filter((e) => !deleted.has(String(e.id)) || time(e.restoredAt) > deleted.get(String(e.id)))
    .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
}

// Opens per device ({ <device>: n }); an older shelf's count is "before".
const opensOf = (x) => (x.opens && typeof x.opens === 'object' ? x.opens : x.openCount ? { before: x.openCount } : {});

function logKey(e) {
  return [e.at, e.type, e.itemId, e.value ?? '', e.delta ?? ''].join('|');
}

function merge(local, remote, opts = {}) {
  const lastSync = time(opts.lastSync);
  const now = opts.now || Date.now();
  const defaults = opts.defaults || null; // what every shelf starts with
  const report = { added: [], updated: [], trashed: [], restored: [], conflicts: [], remoteBroken: false };

  if (!looksLikeShelf(local)) throw new Error('merge: this device\'s shelf is not a shelf');
  if (!looksLikeShelf(remote)) {
    // Missing, empty file, wrong file: use this device's shelf as it is.
    // The caller puts it back on Drive ("Put it back from this device").
    report.remoteBroken = true;
    return { shelf: local, report, ask: null, refused: null };
  }
  if ((remote.version || 1) > FORMAT) {
    return { shelf: local, report, ask: null, refused: 'newer' };
  }

  // Gone for good on either side (a year), plus Trash entries past 30 days.
  // An Undo keeps the entry with `back` (when it was undone): of two devices the
  // newest event wins, so an Undo after the delete reached the other device sticks.
  const forgotten = new Map();
  const latest = (f) => Math.max(time(f.at), time(f.back));
  const forget = (f) => {
    if (!f || f.id == null || now - latest(f) >= FORGET_DAYS * DAY) return;
    const had = forgotten.get(String(f.id));
    if (had && latest(had) > latest(f)) return;
    forgotten.set(String(f.id), f.back ? { id: String(f.id), at: f.at, back: f.back } : { id: String(f.id), at: f.at });
  };
  for (const f of [...(local.forgotten || []), ...(remote.forgotten || [])]) forget(f);
  const fresh = (t) => now - time(t.deletedAt) < TRASH_DAYS * DAY;
  const trashL = [], trashR = [];
  for (const [from, to] of [[local.trash || [], trashL], [remote.trash || [], trashR]]) {
    for (const t of from) {
      if (fresh(t)) to.push(t);
      else forget({ id: t.id, at: new Date(now).toISOString() });
    }
  }
  const gone = (id) => {
    const f = forgotten.get(String(id));
    return Boolean(f) && !(f.back && time(f.back) >= time(f.at));
  };

  const deletedParts = new Map(); // "note:<id>" -> trash part entry
  for (const t of [...trashL, ...trashR]) {
    if (!t.part || gone(t.id)) continue;
    const k = `${t.part}:${t.id}`;
    if (!deletedParts.has(k) || time(t.deletedAt) > time(deletedParts.get(k).deletedAt)) deletedParts.set(k, t);
  }
  const partsOf = (kind) => new Map([...deletedParts.values()].filter((t) => t.part === kind).map((t) => [String(t.id), time(t.deletedAt)]));
  const deletedNotes = partsOf('note');
  const deletedChars = partsOf('character');

  // Whole items: alive on a side, or in a side's Trash (with deletedAt).
  const aliveL = byId(local.items), aliveR = byId(remote.items);
  const binL = byId(trashL.filter((t) => !t.part)), binR = byId(trashR.filter((t) => !t.part));
  const ids = new Set([...aliveL.keys(), ...aliveR.keys(), ...binL.keys(), ...binR.keys()]);

  const items = [];
  const trash = [];
  for (const id of ids) {
    const a = aliveL.get(id), b = aliveR.get(id);
    const ta = binL.get(id), tb = binR.get(id);
    if (gone(id)) continue; // emptied from a Trash for good: stays gone

    // The newest delete of this item, if any, and the newest live copy.
    const del = [ta, tb].filter(Boolean).sort((x, y) => time(y.deletedAt) - time(x.deletedAt))[0];
    let live = null;
    if (a && b) {
      const aNew = stamp(a) >= stamp(b);
      const win = aNew ? a : b, lose = aNew ? b : a;
      live = {
        ...win,
        notes: combineEntries(win.notes, lose.notes, deletedNotes, gone),
        characters: combineEntries(win.characters, lose.characters, deletedChars, gone),
      };
      // Opened on each device adds up (only set when a side has them, so a
      // second merge of the same copies changes nothing).
      if (win.openCount || lose.openCount || win.opens || lose.opens) {
        const opens = { ...opensOf(lose) };
        for (const [k, n] of Object.entries(opensOf(win))) opens[k] = Math.max(opens[k] || 0, n);
        live.opens = opens;
        live.openCount = Object.values(opens).reduce((s, n) => s + n, 0);
      }
      const opened = [win.openedAt, lose.openedAt].filter(Boolean).sort().pop();
      if (opened) live.openedAt = opened;
      // Your place: the side that moved it last.
      if (time(lose.placeAt) > time(win.placeAt)) {
        for (const k of PLACE) live[k] = lose[k];
        live.placeAt = lose.placeAt;
        // The reading link followed that place on the other side: so here too.
        if (opts.follow && win.url && lose.url && win.url !== lose.url && opts.follow(win.url, win.at, lose.at) === lose.url) live.url = lose.url;
      }
      const differs = JSON.stringify({ ...a, notes: 0, characters: 0 }) !== JSON.stringify({ ...b, notes: 0, characters: 0 });
      if (differs) {
        if (!aNew) report.updated.push(id);
        // Both changed since the last sync: the newer wins.
        if (lastSync && stamp(a) > lastSync && stamp(b) > lastSync) report.conflicts.push({ id, kept: win, lost: lose });
      }
    } else if (a || b) {
      const one = a || b;
      live = { ...one, notes: combineEntries(one.notes, [], deletedNotes, gone), characters: combineEntries(one.characters, [], deletedChars, gone) };
      if (!a) report.added.push(id);
    }

    if (live && (!del || stamp(live) > time(del.deletedAt))) {
      // Alive (never deleted, or put back after the delete).
      items.push(live);
      if (del && !a && ta) report.restored.push(id);
      continue;
    }
    if (del) {
      // Deleted after the last change we know: into the Trash (with the
      // newest contents we have, so Restore gives everything back).
      const { deletedAt } = del;
      const content = live || del;
      trash.push({ ...content, deletedAt });
      if (a) report.trashed.push(id);
    }
  }

  // Order: this device's order first, then new ones in the other side's order.
  const posL = new Map((local.items || []).map((x, i) => [String(x.id), i]));
  const posR = new Map((remote.items || []).map((x, i) => [String(x.id), i]));
  items.sort((x, y) => {
    const lx = posL.has(x.id), ly = posL.has(y.id);
    if (lx && ly) return posL.get(x.id) - posL.get(y.id);
    if (lx !== ly) return lx ? 1 : -1; // new from the other device on top, like a new save
    return (posR.get(x.id) ?? 0) - (posR.get(y.id) ?? 0);
  });

  // Trash parts (deleted notes/characters), one each, newest first; not the
  // ones that were put back (they are alive in their item again).
  const aliveEntries = new Set();
  for (const item of items) {
    for (const n of item.notes || []) aliveEntries.add(`note:${n.id}`);
    for (const c of item.characters || []) aliveEntries.add(`character:${c.id}`);
  }
  for (const [k, t] of deletedParts) if (!aliveEntries.has(k)) trash.push(t);
  trash.sort((x, y) => time(y.deletedAt) - time(x.deletedAt));

  // Log: every entry from both sides once, oldest first; not the ones taken
  // back (an Undo, a Done un-done the same day) or of things gone for good.
  const seen = new Set();
  const log = [...(local.log || []), ...(remote.log || [])].filter((e) => {
    const k = logKey(e);
    if (seen.has(k) || gone(`log:${k}`) || (e.itemId && gone(e.itemId))) return false;
    seen.add(k);
    return true;
  }).sort((x, y) => String(x.at).localeCompare(String(y.at))).slice(-LOG_LIMIT);

  // Categories: the newer list wins as a whole (order, names, colours), then
  // a category only the other side has is added at the end, unless it was
  // deleted (forgotten "cat:<id>").
  const ls = local.settings || {}, rs = remote.settings || {};
  const remoteCatsNewer = time(rs.categoriesAt) > time(ls.categoriesAt);
  const [catsWin, catsOther] = remoteCatsNewer ? [remote.categories, local.categories] : [local.categories, remote.categories];
  const catIds = new Set(catsWin.map((c) => String(c.id)));
  const categories = [...catsWin, ...catsOther.filter((c) => !catIds.has(String(c.id)) && !gone(`cat:${c.id}`))].filter((c) => !gone(`cat:${c.id}`));

  const settings = { ...ls };
  if (remoteCatsNewer) settings.categoriesAt = rs.categoriesAt;
  for (const k of SHARED_SETTINGS) {
    // Counting: only an "off" newer than this device's own choice comes over.
    if (k === 'counting' && !(rs.counting && rs.counting.on === false)) continue;
    if (rs[k] !== undefined && time(rs[`${k}At`]) > time(ls[`${k}At`])) { settings[k] = rs[k]; settings[`${k}At`] = rs[`${k}At`]; }
    if (defaults && UNDATED.includes(k) && rs[k] !== undefined && !time(rs[`${k}At`]) && !time(ls[`${k}At`])
      && JSON.stringify(rs[k]) !== JSON.stringify(defaults[k])) settings[k] = rs[k];
  }
  // Hints seen anywhere are seen; the welcome answered anywhere is answered.
  const hints = [...new Set([...(ls.hints || []), ...(rs.hints || [])])];
  settings.hints = hints.includes('*') ? ['*'] : hints;
  if (rs.welcomeSeen) settings.welcomeSeen = true;

  const shelf = {
    ...local,
    version: Math.max(local.version || 1, remote.version || 1),
    categories,
    items,
    log,
    settings,
    trash,
    forgotten: [...forgotten.values()],
  };

  const ask = report.trashed.length > ASK_OVER ? { reason: 'many-deletes', count: report.trashed.length } : null;
  return { shelf, report, ask, refused: null };
}

// What goes to Google Drive: the whole shelf, but only the settings that are
// the same on every device (never this device's window, folders or sign-in).
function sharedPart(shelf) {
  const s = shelf.settings || {};
  const settings = {};
  for (const k of [...SHARED_SETTINGS, 'categories', 'hints', 'welcomeSeen']) {
    if (s[k] !== undefined && k !== 'categories') settings[k] = s[k];
    if (s[`${k}At`] !== undefined) settings[`${k}At`] = s[`${k}At`];
  }
  return { version: shelf.version, categories: shelf.categories, items: shelf.items, log: shelf.log, trash: shelf.trash || [], forgotten: shelf.forgotten || [], settings };
}

// Every picture or attachment a shelf uses (files/<name>), so the caller can
// upload the ones Drive lacks and download the ones this device lacks.
function filesOf(shelf) {
  const names = new Set();
  const add = (v) => {
    if (typeof v !== 'string' || !v) return;
    const m = v.match(/^shelf-file:\/\/files\/(.+)$/);
    if (m) names.add(decodeURIComponent(m[1]));
    else if (!v.includes('/') && !v.includes(':') && !v.includes('\\') && !v.startsWith('.')) names.add(v);
  };
  for (const item of [...(shelf.items || []), ...(shelf.trash || [])]) {
    const entry = item.part ? item.entry : item;
    if (!entry) continue;
    add(entry.file); add(entry.image); add(entry.photo);
    for (const n of entry.notes || []) add(n.photo);
    for (const c of entry.characters || []) add(c.photo);
  }
  return [...names].sort();
}

const api = { merge, sharedPart, filesOf, looksLikeShelf, logKey, FORMAT, ASK_OVER, SHARED_SETTINGS, TRASH_DAYS, FORGET_DAYS, LOG_LIMIT };
if (typeof module !== 'undefined') module.exports = api;
else window.shelfSync = api;
