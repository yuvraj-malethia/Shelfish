// The words: every sentence people read comes from src/locales/en.json.
// - every name the code asks for with t('...') exists in English;
// - every sentence in English is used somewhere (no leftovers);
// - no sentence for people is still written straight into the code
//   (tests/lib/text-scan.js; a line with `// text-ok`, or `// text-ok-next` on the line above, is allowed);
// - {placeholders} and one/other plural forms are well formed;
// - t() itself: fills {names}, picks plurals, falls back to English.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { scan } = require('./lib/text-scan');

const root = path.join(__dirname, '..');
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

// Every file with words for people: the screens, and the PC side that sends
// messages to them (dialogs, toasts, errors).
const RENDERER = path.join(root, 'src', 'renderer');
const SCREEN_FILES = fs.readdirSync(RENDERER).filter((f) => f.endsWith('.js') && !['icons.js', 'category-icons.js', 'i18n.js', 'legal.js'].includes(f)).map((f) => path.join(RENDERER, f));
const MAIN_FILES = ['main.js', 'updates.js', 'backup.js', 'gdrive.js', 'store.js', 'bookmarks.js', 'preview.js', 'covers.js'].map((f) => path.join(root, 'src', f));
const ALL = [...SCREEN_FILES, ...MAIN_FILES, path.join(RENDERER, 'index.html')];

const en = JSON.parse(fs.readFileSync(path.join(root, 'src', 'locales', 'en.json'), 'utf8'));

// A plural is an object holding only plural forms (a group may have a
// sentence called "other", like common.other).
const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];
const isPlural = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'other' in v && Object.keys(v).every((k) => FORMS.includes(k));

// Every name in the English file, with its sentence.
const names = new Map();
(function walk(node, prefix) {
  for (const [k, v] of Object.entries(node)) {
    const name = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && !isPlural(v)) walk(v, name);
    else names.set(name, v);
  }
})(en, '');

// Names the code asks for: t('a.b'), data-i18n="a.b", data-i18n-x="a.b",
// and names built from a list, marked in the code as  // i18n: a.b a.c
const used = new Set();
for (const file of ALL) {
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
  for (const m of src.matchAll(/data-i18n(?:-[a-z-]+)?="([a-zA-Z0-9_.]+)"/g)) used.add(m[1]);
  for (const m of src.matchAll(/\/\/ i18n: ([a-zA-Z0-9_.* ]+)/g)) m[1].trim().split(/\s+/).forEach((n) => used.add(n));
}

// "group.*" uses every sentence in that group.
const groups = [...used].filter((n) => n.endsWith('.*')).map((n) => n.slice(0, -1));
for (const g of groups) used.delete(g + '*');
const inGroup = (n) => groups.some((g) => n.startsWith(g));
const missing = [...used].filter((n) => !names.has(n));
for (const g of groups) if (![...names.keys()].some((n) => n.startsWith(g))) missing.push(g + '*');
check('every name the code asks for is in en.json', !missing.length, missing.slice(0, 20).join(', '));
const unused = [...names.keys()].filter((n) => !used.has(n) && !inGroup(n));
check('every sentence in en.json is used', !unused.length, unused.slice(0, 20).join(', '));

// Sentences are well formed.
const bad = [];
for (const [name, v] of names) {
  if (Array.isArray(v)) {
    if (!v.length || v.some((line) => typeof line !== 'string' || !line.trim())) bad.push(`${name}: a list needs lines`);
    continue;
  }
  if (isPlural(v)) {
    if (typeof v.one !== 'string' || typeof v.other !== 'string') bad.push(`${name}: a plural needs "one" and "other"`);
  } else if (typeof v !== 'string' || !v.trim()) bad.push(`${name}: empty`);
  const texts = typeof v === 'object' ? Object.values(v) : [v];
  for (const text of texts) if (/\{[^}]*\{|\}[^{]*\}/.test(String(text).replace(/\{\w+\}/g, ''))) bad.push(`${name}: broken {placeholder}`);
}
check('every sentence is well formed', !bad.length, bad.slice(0, 10).join('; '));

// Nothing for people is left in the code.
const left = scan(ALL.filter((f) => f.endsWith('.js')));
check('no sentence for people is written straight into the code', !left.length,
  left.slice(0, 25).map((h) => `${path.relative(root, h.file)}:${h.line} "${h.text.slice(0, 60)}"`).join('\n  '));
if (left.length > 25) console.log(`  ... and ${left.length - 25} more (node tests/lib/text-scan.js lists them all)`);

// t() itself.
const i18n = require(path.join(RENDERER, 'i18n.js'));
i18n.setWords({ lang: 'en', english: { a: { hi: 'Hello {name}', n: { one: '{count} page', other: '{count} pages' } } } });
check('t fills in {names}', i18n.t('a.hi', { name: 'Ana' }) === 'Hello Ana');
check('t picks one / other', i18n.t('a.n', { count: 1 }) === '1 page' && i18n.t('a.n', { count: 3 }) === '3 pages');
check('t shows the name when a sentence is missing', i18n.t('a.nothing') === 'a.nothing');
i18n.setWords({ lang: 'es', english: { a: { hi: 'Hello', only: 'Only English' } }, words: { a: { hi: 'Hola' } } });
check('t uses the chosen language', i18n.t('a.hi') === 'Hola');
check('t falls back to English for a sentence not translated yet', i18n.t('a.only') === 'Only English');

console.log(`\n${pass} passed, ${fail} failed`);
app.exit(fail ? 1 : 0);
