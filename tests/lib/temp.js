// Where the tests keep their throwaway files: everything inside
// <Temp>/shelfish-tests, one folder per test run, so nothing is left lying
// around in Temp (the tests once left about 3,000 folders, 16 GB).
//
//   const temp = require('./lib/temp');
//   const run = temp.newRun('windows-');   this run's own folder (day-old leftovers go first)
//   temp.folder(run, 'test-')              a new empty folder inside it
//   temp.remove(place)                     deletes it, trying again while Windows still locks it
//
// Only something directly inside a real folder called shelfish-tests is ever
// deleted, and a link is removed, never followed. The phone app's tests have
// the same rules (design/android/tests/temp.js).
const fs = require('fs');
const os = require('os');
const path = require('path');

const NAME = 'shelfish-tests';
const DAY = 24 * 60 * 60 * 1000;
// The real Temp. Inside a test, TEMP already points into shelfish-tests: the
// real one is the part before it.
const parts = path.resolve(os.tmpdir()).split(path.sep);
const at = parts.indexOf(NAME);
const realTemp = at > 0 ? parts.slice(0, at).join(path.sep) : path.resolve(os.tmpdir());
const base = path.join(realTemp, NAME);

// Is `place` something inside shelfish-tests (any depth), and is shelfish-tests a real folder?
function mayDelete(place) {
  const full = path.resolve(place);
  const rel = path.relative(base, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return false;
  try { return fs.lstatSync(base).isDirectory(); } catch { return false; } // a link isn't a folder here
}

function removeOnce(place) {
  const st = fs.lstatSync(place);
  if (st.isSymbolicLink()) fs.unlinkSync(place); // the link goes, never what it points to
  else fs.rmSync(place, { recursive: true, force: true });
}

// Windows keeps files locked for a moment after a program ends: try for up to `ms`.
function remove(place, ms = 15000) {
  if (!mayDelete(place)) return false;
  const until = Date.now() + ms;
  for (;;) {
    try {
      if (!fs.existsSync(place) && !isLink(place)) return true;
      removeOnce(place);
    } catch { /* still locked */ }
    if (!fs.existsSync(place) && !isLink(place)) return true;
    if (Date.now() > until) return false;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
  }
}
function isLink(place) {
  try { return fs.lstatSync(place).isSymbolicLink(); } catch { return false; }
}

// What a crash or a switched-off PC left: gone once it is a day old.
function sweep(now = Date.now()) {
  if (!mayDelete(path.join(base, 'x'))) return 0;
  let gone = 0;
  for (const name of fs.readdirSync(base)) {
    const place = path.join(base, name);
    try {
      if (now - fs.lstatSync(place).mtimeMs > DAY) { removeOnce(place); gone += 1; }
    } catch { /* in use by a test running right now: next time */ }
  }
  return gone;
}

function newRun(prefix) {
  fs.mkdirSync(base, { recursive: true });
  sweep();
  return fs.mkdtempSync(path.join(base, prefix));
}
const folder = (run, prefix) => fs.mkdtempSync(path.join(run, prefix));

// The tests' folders in the real Temp, by name: a test that makes one there
// (not inside shelfish-tests) is caught by comparing before and after.
const OURS = /^(shelf|shelfish)[-_]/i;
const looseInTemp = () => fs.readdirSync(realTemp).filter((n) => OURS.test(n) && n !== NAME);

module.exports = { NAME, base, realTemp, newRun, folder, remove, sweep, mayDelete, looseInTemp };
