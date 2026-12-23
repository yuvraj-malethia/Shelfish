// Shelfish's rules, shared by every app (Windows/Linux and the phone).
//
// The same file runs in three places: the window (a <script>, as
// `ShelfRules`), the main process (store.js require()s it) and the phone app
// (an exact copy; its tests check the copy is unchanged). Change a rule here
// and every app changes with it, so the apps can't drift apart again.
//
// Only rules live here: pure functions, no words on screen, no screen, no
// saved state. Anything that depends on "now" takes it as an argument (with
// today as the default), so tests can pin the day.
(function (root, make) {
  const rules = make();
  if (typeof module === 'object' && module.exports) module.exports = rules;
  else root.ShelfRules = rules;
})(typeof self !== 'undefined' ? self : this, () => {
  const DAY = 86_400_000;

  // 'YYYY-MM-DD' of a date, in this device's own time zone.
  function dayKey(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function daysSince(iso, now = Date.now()) {
    return iso ? Math.max(0, (now - new Date(iso).getTime()) / DAY) : 0;
  }

  // --- Later --------------------------------------------------------------------------
  // Something put off until a day: before it, it's parked (Home leaves it
  // alone); from that day on it's due (Home deals it first).
  function isParked(item, now = Date.now()) {
    return Boolean(item.later) && item.later > dayKey(now);
  }

  function isDue(item, now = Date.now()) {
    return Boolean(item.later) && item.later <= dayKey(now) && item.status !== 'done' && item.status !== 'ref';
  }

  // The quick choices, in order: [id, 'YYYY-MM-DD']. The weekend is the coming
  // Saturday (Sunday if it's Saturday today); next week is next Monday; a
  // month is 30 days. "Pick a day" and "Remove" are the apps' own buttons.
  const LATER_CHOICES = ['tomorrow', 'weekend', 'nextWeek', 'month'];
  function laterChoices(now = Date.now()) {
    const from = (days) => dayKey(now + days * DAY);
    const weekday = new Date(now).getDay(); // 0 = Sunday
    const toSaturday = weekday === 6 ? 1 : 6 - weekday;
    const toMonday = ((8 - weekday) % 7) || 7;
    return [['tomorrow', from(1)], ['weekend', from(toSaturday)], ['nextWeek', from(toMonday)], ['month', from(30)]];
  }

  // Things that can wait: Done, Reference and Not now never get a Later day.
  function canWait(item) {
    return !['done', 'ref', 'owned'].includes(item.status);
  }

  // --- Home ---------------------------------------------------------------------------
  // What Home may deal. `onHome(item)`: its category is on Home and not hidden;
  // `visible(item)`: its category isn't hidden. Up next books wait while a
  // book or manga is in progress; things due come back even from a category
  // that's off Home (you asked for them), never from a hidden one.
  function homeItems(items, { onHome, visible, now = Date.now() }) {
    const reading = items.some((item) => item.kind && item.status === 'doing' && visible(item));
    return items.filter((item) => canWait(item) && !item.toSort && (onHome(item) || (isDue(item, now) && visible(item)))
      && !(reading && item.kind && item.status === 'want') && !isParked(item, now));
  }

  // The time tiles: quick / medium / long / any.
  function fitsTime(item, time) {
    if (time === 'any' || time === 'long') return true;
    if (time === 'medium') return item.time !== 'long';
    return item.time === 'quick';
  }

  // Older and never-opened things weigh more, so they surface instead of sinking.
  function weight(item, time, now = Date.now()) {
    let w = 1 + Math.min(daysSince(item.openedAt || item.createdAt, now) / 7, 4);
    if (!item.openedAt) w += 2;
    if (item.status === 'doing') w += 1.5;
    if (time !== 'any' && item.time === time) w *= 2;
    return w;
  }

  // The next card from `pool` (homeItems that fit the time): never one of the
  // last few shown if there's another; what's due comes first, oldest day
  // first; otherwise a draw weighted by weight().
  function pickNext(pool, { recent = [], current = null, time = 'any', now = Date.now(), random = Math.random } = {}) {
    if (!pool.length) return null;
    const fresh = pool.filter((item) => !recent.includes(item.id));
    const choices = fresh.length ? fresh : pool.filter((item) => item.id !== current);
    const list = choices.length ? choices : pool;
    const due = list.filter((item) => isDue(item, now)).sort((a, b) => a.later.localeCompare(b.later));
    if (due.length) return due[0];
    let roll = random() * list.reduce((sum, item) => sum + weight(item, time, now), 0);
    for (const item of list) {
      roll -= weight(item, time, now);
      if (roll <= 0) return item;
    }
    return list[list.length - 1];
  }

  // --- Shelf ----------------------------------------------------------------------------
  // Which filter a category opens with: Not done while anything is to do;
  // otherwise what is there (References first, then Done, then All).
  function defaultStatus(items) {
    if (!items.length || items.some((item) => item.status === 'want' || item.status === 'doing')) return 'active';
    if (items.some((item) => item.status === 'ref')) return 'ref';
    if (items.some((item) => item.status === 'done')) return 'done';
    return 'all';
  }

  function matchesStatus(item, status) {
    if (status === 'all') return true;
    if (status === 'active') return item.status === 'want' || item.status === 'doing'; // References are kept, not to do
    return item.status === status;
  }

  // Cards you dragged keep their place; new ones (0) come first. Otherwise
  // things in progress first, then newest first.
  function byShelfOrder(a, b) {
    const order = (a.shelfOrder || 0) - (b.shelfOrder || 0);
    if (order) return order;
    if ((a.status === 'doing') !== (b.status === 'doing')) return a.status === 'doing' ? -1 : 1;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  }

  function byDoneDate(a, b) {
    return (b.doneAt || '').localeCompare(a.doneAt || '');
  }

  // Search words: "#maps" looks only at tags, a plain word at everything
  // (`text` = the item's searchable words, lower case). Every word must match.
  function matchesWords(item, query, text) {
    const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const tags = (item.tags || []).map((tag) => String(tag).toLowerCase());
    return words.every((word) => word.startsWith('#')
      ? word.length === 1 || tags.some((tag) => tag.startsWith(word.slice(1)))
      : text.includes(word));
  }

  // --- Books and manga --------------------------------------------------------------------
  // A link with your chapter in it ("...chapter-216/") follows you as you read.
  function linkFollows(item) {
    try {
      const u = new URL(item.url);
      return item.at > 0 && [...(u.pathname + u.search + u.hash).matchAll(/\d+(?:\.\d+)?/g)].some((m) => Number(m[0]) === item.at);
    } catch {
      return false;
    }
  }

  // The chapter the Read button opens: the link holds your place, so that one.
  function readPlace(item) {
    return item.at;
  }

  // Swaps your old place for the new one in a reading link: the last match in
  // the path, query or hash, never the host ("w76.onepiece-..." keeps its 76).
  function followChapter(url, from, to) {
    let u;
    try {
      u = new URL(url);
    } catch {
      return '';
    }
    const tail = u.pathname + u.search + u.hash;
    let last = null;
    for (const m of tail.matchAll(/\d+(?:\.\d+)?/g)) if (Number(m[0]) === from) last = m;
    if (!last) return '';
    const start = u.href.length - tail.length;
    return u.href.slice(0, start) + tail.slice(0, last.index) + String(to) + tail.slice(last.index + last[0].length);
  }

  // Is `url` this book's link at another chapter? Only the number that is your
  // place may differ; the site and the rest of the address must be the same.
  function sameSeriesLink(item, url) {
    if (!item.kind || !item.url || !url || !linkFollows(item)) return false;
    try {
      const u = new URL(item.url);
      const tail = u.pathname + u.search + u.hash;
      let last = null;
      for (const m of tail.matchAll(/\d+(?:\.\d+)?/g)) if (Number(m[0]) === item.at) last = m;
      if (!last) return false;
      const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const head = u.href.slice(0, u.href.length - tail.length);
      const pattern = new RegExp(`^${escape(head + tail.slice(0, last.index))}\\d+(?:\\.\\d+)?${escape(tail.slice(last.index + last[0].length))}$`, 'i');
      return pattern.test(new URL(url).href);
    } catch {
      return false;
    }
  }

  // The chapter a picture or moment is from, for putting them in order:
  // the number after "ch" / "chap" / "chapter", else the first number
  // ("p. 45"), and no number at all goes last.
  function chapterOf(where) {
    const text = String(where || '');
    const ch = text.match(/\bch(?:ap(?:ter)?)?\.?\s*(\d+(?:\.\d+)?)/i);
    if (ch) return Number(ch[1]);
    const any = text.match(/\d+(?:\.\d+)?/);
    return any ? Number(any[0]) : Infinity;
  }

  // A book's pictures in chapter order (same chapter: the order you saved them).
  function panelsOf(item) {
    return (item.notes || []).filter((n) => n.photo).sort((a, b) => chapterOf(a.where) - chapterOf(b.where) || String(a.at).localeCompare(String(b.at)));
  }

  // The year a book was finished: its own year, -1 for "Earlier" (before
  // Shelfish), else the year of doneAt (-1 when there's none).
  function finishedYear(item) {
    if (item.doneYear > 0) return item.doneYear;
    if (item.doneYear === -1 || !item.doneAt) return -1;
    return new Date(item.doneAt).getFullYear();
  }

  function byLibraryOrder(a, b) {
    return (a.libraryOrder || 0) - (b.libraryOrder || 0) || byDoneDate(a, b);
  }

  // "The Housemaid" sorts under H.
  function sortTitle(item) {
    return String(item.title || '').replace(/^(the|a|an)\s+/i, '');
  }

  // The Library's orders. `boxOf(item)` = { h, w } the book stands at (each
  // app knows its own sizes).
  const LIBRARY_SORTS = ['mine', 'size', 'title', 'author', 'rating', 'finished'];
  function sortLibrary(list, sort, { boxOf } = {}) {
    const byTitle = (a, b) => sortTitle(a).localeCompare(sortTitle(b));
    const year = (item) => { if (item.status !== 'done') return -1; const y = finishedYear(item); return y === -1 ? 0 : y; }; // unfinished last
    const box = boxOf || (() => ({ h: 0, w: 0 }));
    const compare = {
      mine: byLibraryOrder,
      size: (a, b) => box(b).h - box(a).h || box(b).w - box(a).w || byTitle(a, b),
      title: byTitle,
      author: (a, b) => (a.author ? 0 : 1) - (b.author ? 0 : 1) || (a.author || '').localeCompare(b.author || '') || byTitle(a, b),
      rating: (a, b) => (b.rating || 0) - (a.rating || 0) || byTitle(a, b),
      finished: (a, b) => year(b) - year(a) || byDoneDate(a, b),
    }[LIBRARY_SORTS.includes(sort) ? sort : 'mine'];
    return [...list].sort(compare);
  }

  // Paste your list: one line, e.g. "Berserk - 120", "Vagabond ch 180 / 327",
  // "Atomic Habits p. 45", "Animal Farm — George Orwell". The last number is
  // where you are; "/ 327" or "of 327" is the total.
  function parseReadingLine(line) {
    let text = String(line || '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
    if (!text) return null;
    let at = 0;
    let total = 0;
    let unit = '';
    const withTotal = text.match(/(\d+(?:\.\d+)?)\s*(?:\/|of)\s*(\d+)\s*$/i);
    const last = text.match(/(\d+(?:\.\d+)?)\s*$/);
    if (withTotal) {
      at = Number(withTotal[1]);
      total = Number(withTotal[2]);
      text = text.slice(0, withTotal.index);
    } else if (last && last.index > 0) {
      at = Number(last[1]);
      text = text.slice(0, last.index);
    }
    const unitWord = text.match(/\b(pages?|p\.?|chapters?|chap\.?|ch\.?|volumes?|vol\.?)\s*$/i);
    if (unitWord) {
      const word = unitWord[1].toLowerCase();
      unit = word.startsWith('p') ? 'page' : word.startsWith('v') ? 'volume' : 'chapter';
      text = text.slice(0, unitWord.index);
    }
    text = text.replace(/\s*(?:vol\.?|volume)\s*\d+\s*$/i, ''); // "Vagabond vol 20 ch 180" -> "Vagabond"
    const full = text.replace(/[\s\-–—:|,.]+$/, '').trim();
    const byline = full.match(/^(.+?)\s+[—–-]\s+(\D+)$/);
    const title = byline ? byline[1].trim() : full;
    return title ? { title, author: byline ? byline[2].trim() : '', at, total, unit } : null;
  }

  // --- Book titles ------------------------------------------------------------------------------
  // "Haikyuu!! Chapter 293 - Read Online" -> "Haikyuu!!": a page title without
  // the chapter and the site's words, for the title and the cover search.
  function seriesName(title) {
    const text = String(title || '').trim();
    const name = text
      .split(/\s+[-\u2013\u2014|]\s+|\s+:\s+/)[0]
      .replace(/^\s*read\s+/i, '')
      .replace(/[\s,(]*\b(?:chapter|chap|ch\.?|vol(?:ume)?\.?)\s*\d.*$/i, '')
      .replace(/\s*\b(?:manga|manhwa|manhua|comic|webtoon)?\s*\b(?:online|english|raw|scans?)\b.*$/i, '')
      .replace(/\s+(?:manga|manhwa|manhua)$/i, '')
      .trim();
    return name || text;
  }

  // The same name, whatever the spacing, signs or doubled letters ("Haikyuu!!" = "Haikyu").
  function sameName(a, b) {
    const plain = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/(\p{L})\1+/gu, '$1');
    return Boolean(plain(a)) && plain(a) === plain(b);
  }

  // Is this found book the one whose title you typed? Every word you typed has
  // to be in its title or author, or its whole title in your words ("Dune" is
  // not "Dune Messiah", and a half-typed word fits nothing).
  function titleFits(typed, result) {
    const words = (text) => (String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w !== 'by');
    const want = words(seriesName(typed));
    const has = words(`${result.title} ${result.author || ''}`);
    const main = words(String(result.title).split(/[:(]/)[0]);
    return sameName(seriesName(typed), result.title) || (want.length > 0 && want.every((w) => has.includes(w))) || (main.length > 1 && main.every((w) => want.includes(w)));
  }

  // The best cover for a typed title: the same name first, else the first that fits.
  function bestForTitle(typed, list) {
    return list.find((r) => sameName(seriesName(typed), r.title)) || list.find((r) => titleFits(typed, r)) || null;
  }

  // --- Saving -------------------------------------------------------------------------------
  // Tags: lower case, no leading #, no blanks, no repeats.
  function cleanTags(value) {
    const list = Array.isArray(value) ? value : String(value || '').split(',');
    return [...new Set(list.map((tag) => String(tag).trim().replace(/^#+/, '').trim().toLowerCase()).filter(Boolean))];
  }

  // Stars: whole stars from 0 (none) to 5.
  function cleanRating(value) {
    return Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  }

  return {
    DAY, dayKey, daysSince,
    isParked, isDue, LATER_CHOICES, laterChoices, canWait,
    homeItems, fitsTime, weight, pickNext,
    defaultStatus, matchesStatus, byShelfOrder, byDoneDate, matchesWords,
    linkFollows, readPlace, followChapter, sameSeriesLink, chapterOf, panelsOf,
    finishedYear, byLibraryOrder, sortTitle, LIBRARY_SORTS, sortLibrary, parseReadingLine,
    seriesName, sameName, titleFits, bestForTitle,
    cleanTags, cleanRating,
  };
});
