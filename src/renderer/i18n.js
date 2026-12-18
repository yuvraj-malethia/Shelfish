// Words in the user's language. Every sentence Shelfish shows lives in
// src/locales/<language>.json, grouped by screen; the code asks for it by name:
//
//   t('about.checkForUpdates')                  -> "Check for updates"
//   t('home.pagesLeft', { count: 3 })           -> "3 pages left"
//
// {name} in a sentence is filled in from the values given. A sentence that
// changes with a number is written as { "one": "...", "other": "..." } and
// picked by that language's plural rules (vars.count). A name missing from the
// language falls back to English, and one missing from English shows the name
// itself, which tests/i18n-test.js catches.
//
// This one file serves the window (loaded as a script; the words come from
// the preload as window.shelf.words) and main.js (require()).
(function (root) {
  let words = {};      // the chosen language
  let english = {};    // always loaded, used when a sentence isn't translated yet
  let lang = 'en';
  let plurals = new Intl.PluralRules('en');

  function lookup(table, key) {
    let node = table;
    for (const part of key.split('.')) {
      if (node == null || typeof node !== 'object') return undefined;
      node = node[part];
    }
    return node;
  }

  function fill(text, vars) {
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (whole, name) => (name in vars ? String(vars[name]) : whole));
  }

  function t(key, vars) {
    let entry = lookup(words, key);
    if (entry === undefined) entry = lookup(english, key);
    if (entry === undefined) {
      if (typeof console !== 'undefined') console.warn('Missing text:', key); // text-ok: for developers
      return key;
    }
    if (typeof entry === 'object') {
      const count = vars && typeof vars.count === 'number' ? vars.count : 0;
      entry = entry[plurals.select(count)] ?? entry.other ?? '';
    }
    return fill(String(entry), vars);
  }

  // Load the words: the chosen language, plus English for anything missing.
  function setWords(pack) {
    english = pack.english || {};
    words = pack.words || english;
    lang = pack.lang || 'en';
    try { plurals = new Intl.PluralRules(lang); } catch { plurals = new Intl.PluralRules('en'); }
  }

  // The static page (index.html): data-i18n="key" sets the text, and
  // data-i18n-<attr>="key" sets that attribute (aria-label, title, placeholder).
  function translatePage(doc) {
    for (const el of doc.querySelectorAll('*')) {
      for (const { name, value } of [...el.attributes]) {
        if (name === 'data-i18n') el.textContent = t(value);
        else if (name.startsWith('data-i18n-')) el.setAttribute(name.slice('data-i18n-'.length), t(value));
      }
    }
    doc.documentElement.lang = lang;
  }

  // A whole group of sentences as it is (e.g. What's new: version -> lines),
  // English for any entry the chosen language doesn't have yet.
  function textGroup(key) {
    return Object.assign({}, lookup(english, key), lookup(words, key));
  }

  // The locale for dates and numbers. In English the code keeps the exact
  // format it always used (mostly British: "Thu 17 Dec"); other languages use their own.
  function dateLocale(englishTag = 'en-GB') {
    return lang === 'en' ? englishTag : lang;
  }

  const api = { t, textGroup, setWords, translatePage, dateLocale, language: () => lang };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    // On the PC side English is ready from the start (updates.js, backup.js...
    // can be used before main.js picks the language, e.g. in tests).
    try { setWords({ lang: 'en', english: require('../locales/en.json') }); } catch { /* no words file: names are shown */ }
  }
  else {
    Object.assign(root, api);
    if (root.shelf && root.shelf.words) setWords(root.shelf.words);
  }
})(typeof window !== 'undefined' ? window : globalThis);
