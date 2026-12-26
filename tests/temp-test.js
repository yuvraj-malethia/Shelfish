// The tests' own files (lib/temp.js, run.js): everything is inside
// <Temp>/shelfish-tests, a test's Temp points there, day-old leftovers go,
// and nothing outside shelfish-tests is ever deleted, not even through a link.
const fs = require('fs');
const os = require('os');
const path = require('path');
const temp = require('./lib/temp');

let passed = 0, failed = 0;
function check(name, ok, seen) {
  if (ok) passed += 1; else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  -> ${JSON.stringify(seen)}`}`);
}
const DAY = 24 * 60 * 60 * 1000;
const age = (place, ms) => { const then = new Date(Date.now() - ms); fs.utimesSync(place, then, then); };

const mine = os.tmpdir();
check('this test\'s Temp is inside shelfish-tests (run.js points TEMP there)', temp.mayDelete(mine), mine);
check('nothing outside shelfish-tests may be deleted', !temp.mayDelete(temp.realTemp) && !temp.mayDelete(temp.base)
  && !temp.mayDelete(path.join(temp.realTemp, 'shelf-test-x')) && !temp.mayDelete(path.join(temp.base, '..', 'other')) && !temp.mayDelete('C:\\Windows'));
check('remove() refuses a place outside, and leaves it', temp.remove(temp.realTemp, 100) === false && fs.existsSync(temp.realTemp));

// Day-old leftovers go, newer ones and what a link points to stay.
const tag = `t${process.pid}`;
const old = path.join(temp.base, `old-${tag}`);
const fresh = path.join(temp.base, `fresh-${tag}`);
fs.mkdirSync(path.join(old, 'inside'), { recursive: true });
fs.mkdirSync(fresh, { recursive: true });
const keep = fs.mkdtempSync(path.join(mine, 'keep-'));
fs.writeFileSync(path.join(keep, 'precious.txt'), 'must survive');
const link = path.join(temp.base, `link-${tag}`);
let linked = true;
try { fs.symlinkSync(keep, link, 'junction'); } catch { linked = false; }
age(old, 2 * DAY);
if (linked) fs.lutimesSync(link, new Date(Date.now() - 2 * DAY), new Date(Date.now() - 2 * DAY));
temp.sweep();
check('a leftover more than a day old is deleted', !fs.existsSync(old));
check('one from today stays (a test may be using it)', fs.existsSync(fresh));
check('an old link is removed, what it points to is untouched', !linked || (!fs.existsSync(link) && fs.readFileSync(path.join(keep, 'precious.txt'), 'utf8') === 'must survive'), linked);
temp.remove(fresh);
check('remove() deletes a folder inside shelfish-tests', !fs.existsSync(fresh));

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
const electron = require('electron');
if (electron && electron.app) electron.app.exit(failed ? 1 : 0);
