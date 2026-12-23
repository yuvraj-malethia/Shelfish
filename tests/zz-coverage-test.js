// The gate: runs last (zz). Reads the app's own code for every button, menu
// entry and window control, and fails if no test pressed it.
//
// The five full-*-test.js files record what they pressed (SHELF_COVERAGE_DIR,
// set by run.js). A few rare controls are pressed by older, focused tests
// instead (a fake Google sign-in, a fake OneDrive...): ELSEWHERE names that
// test and a piece of its code, and the gate checks the test still has it.
//
// A new button with no test makes this fail. Then: press it in a full test,
// or (if an older test covers it) add it to ELSEWHERE.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'src', 'renderer');
const code = fs.readdirSync(src).filter((f) => f.endsWith('.js') && f !== 'icons.js' && f !== 'category-icons.js')
  .map((f) => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');

let pass = 0;
let fail = 0;
const check = (label, ok, extra = '') => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? ` ${extra}` : ''}`);
};

// --- Everything the app offers ----------------------------------------------------------
const wanted = new Set();
const all = (re, make) => { for (const m of code.matchAll(re)) wanted.add(make(m[1])); };
all(/data-action="([a-z0-9-]+)"/g, (v) => `action:${v}`);
all(/flags\([^,]+,[^,]+,\s*'([a-z-]+)'\)/g, (v) => `action:${v}`); // Reading and book page tabs
all(/act\('([a-z-]+)'\)/g, (v) => `action:bp-${v}`); // the Book page's cover/size/colour card...
all(/act\('([a-z-]+)'\)/g, (v) => `ed:${v}`); // ...and the same fields in Edit
const PREFIX = { ed: 'ed', about: 'about', trash: 'trash', wel: 'wel', imp: 'imp', set: 'set', keys: 'keys', 'cat-ed': 'cats', view: 'viewer', bulk: 'bulk', menu: 'menu', report: 'report', counts: 'counts' };
for (const [attr, prefix] of Object.entries(PREFIX)) {
  all(new RegExp(`data-${attr}="([a-z0-9-]+)"`, 'g'), (v) => `${prefix}:${v}`);
}
// Settings' rows (settings.js settingsRow('key', ...)) run the menu's actions.
all(/settingsRow\('([a-z]+)'/g, (v) => `menu:${v}`);
// The menu's own list.
const menuList = code.match(/const MENU = \[([\s\S]*?)\];/)[1];
for (const m of menuList.matchAll(/\['([a-z]+)',/g)) wanted.add(`menu:${m[1]}`);
// The viewer's < and > are one thing. grid / list are the Shelf drawer's own
// data-view (pressed as action:shelf-view), not the viewer's.
for (const k of ['viewer:-1', 'viewer:1', 'viewer:grid', 'viewer:list']) wanted.delete(k);
wanted.add('viewer:next');
// Keys (the list in Keyboard shortcuts, plus Select's keys) and the ways in.
for (const k of ['1', '2', '3', '4', 'n', '/', 'space', 'enter', 'd', 'e', 'l', 'escape', 'delete', 'ctrl+a', 'ctrl+enter']) wanted.add(`key:${k}`);
for (const k of ['shortcut:quick-add', 'paste:link', 'paste:image', 'drop:link', 'drag:card', 'drag:tab', 'search']) wanted.add(k);

// --- Pressed by older, focused tests --------------------------------------------------------
const ELSEWHERE = {
  'about:download': ['phase3-test.js', 'data-about="download"'],
  'about:install': ['self-update-test.js', 'data-about="install"'],
  'set:bk-cloud': ['backup-test.js', 'bk-cloud'],
  'keys:qk-toggle': ['hints-once-test.js', 'qk-toggle'],
  'set:gg-connect': ['google-test.js', 'gg-connect'],
  'set:gg-disconnect': ['google-test.js', 'gg-disconnect'],
  'set:gg-now': ['google-test.js', 'gg-now'],
  'set:gg-restore': ['google-test.js', 'gg-restore'],
  'wel:drive': ['google-test.js', 'data-wel="drive"'],
  'wel:restore': ['restore-test.js', 'data-wel="restore"'],
  'wel:empty': ['first-run-test.js', 'data-wel="empty"'],
  'wel:keep': ['first-run-test.js', 'data-wel="keep"'],
  'imp:file': ['import-test.js', 'data-imp="file"'],
  'imp:place': ['import-test.js', 'data-imp="place"'],
  'imp:row': ['import-test.js', 'data-imp="row"'],
  'imp:tick-all': ['import-test.js', 'data-imp="tick-all"'],
  'imp:new-cat': ['import-test.js', 'data-imp="new-cat"'],
  'imp:remove': ['import-test.js', 'data-imp="remove"'],
  'imp:skip': ['import-test.js', "dataset.imp === 'skip'"],
};

// --- What the full tests pressed ----------------------------------------------------------------
const dir = process.env.SHELF_COVERAGE_DIR;
const FULL = ['full-home', 'full-shelf', 'full-editor', 'full-reading', 'full-menu'];
const have = dir && fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => f.replace(/\.json$/, '')) : [];
const missingRuns = FULL.filter((n) => !have.includes(n));
check('every full test ran in this run (npm test, not one file alone)', !missingRuns.length, missingRuns.length ? `missing: ${missingRuns.join(', ')}` : '');
const covered = new Set();
for (const n of have) for (const k of JSON.parse(fs.readFileSync(path.join(dir, `${n}.json`), 'utf8'))) covered.add(k);

for (const want of [...wanted].sort()) {
  if (covered.has(want)) { check(`pressed: ${want}`, true); continue; }
  const other = ELSEWHERE[want];
  if (other) {
    const file = path.join(__dirname, other[0]);
    const ok = fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(other[1]);
    check(`pressed in ${other[0]}: ${want}`, ok, ok ? '' : `(${other[0]} no longer has ${other[1]})`);
    continue;
  }
  check(`pressed: ${want}`, false, '(no test presses it)');
}
for (const name of Object.keys(ELSEWHERE)) if (!wanted.has(name)) check(`ELSEWHERE lists only real controls: ${name}`, false, '(not in the app any more: remove it)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(0);
