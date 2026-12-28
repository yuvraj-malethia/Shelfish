// Runs every *-test.js in this folder: npm test
//
// Each test gets its own throwaway folder holding a sample shelf
// (sample-shelf.js), so anyone can run the tests, GitHub included.
//   npm test -- week     only week-test.js
//   npm test -- --mine   on a copy of your own shelf instead (%APPDATA%\Shelfish,
//                        or Shelf Bookmark before the rename), with the phone bot
//                        removed from the copy
// Your real shelf is never touched: the runner checks that at the end. Tests
// that need a brand-new shelf make their own empty folder. Automatic backups
// go to the throwaway folder too.
//
// Every folder a test makes is inside <Temp>/shelfish-tests (lib/temp.js): each
// test gets a Temp of its own there (TEMP/TMP point at it, so os.tmpdir() and
// Electron use it), and it is deleted when the test ends, also when it fails.
// A test that still makes a folder in the real Temp fails.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const electron = require(path.join(root, 'node_modules', 'electron'));
const appData = process.env.APPDATA || '';
// Tests never see your real OneDrive or Google Drive (a backup there would
// show the Welcome back card); backup-test and restore-test bring fake ones.
const noClouds = { ...process.env, SHELF_GDRIVE_DIR: '' };
for (const key of Object.keys(noClouds)) if (/^onedrive/i.test(key)) delete noClouds[key];
const real = fs.existsSync(path.join(appData, 'Shelfish', 'shelf.json')) ? path.join(appData, 'Shelfish') : path.join(appData, 'Shelf Bookmark');
// Both folders are checked: a test must never write to either.
const watched = ['Shelfish', 'Shelf Bookmark'].map((name) => path.join(appData, name, 'shelf.json'));
const realFile = path.join(real, 'shelf.json');
const hash = () => watched.map((f) => (fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : '-')).join(' ');
const before = hash();

const args = process.argv.slice(2);
const mine = args.includes('--mine');
const only = args.find((a) => !a.startsWith('--'));
const { buildSampleShelf } = require('./sample-shelf');
const temp = require('./lib/temp');
const runDir = temp.newRun('windows-');
const version = require(path.join(root, 'package.json')).version;
// Sorted, so zz-coverage-test.js (the gate) runs last.
const tests = fs.readdirSync(__dirname).filter((f) => f.endsWith('-test.js') && (!only || f.includes(only))).sort();
// The full tests write down what they pressed here; the gate reads it.
const coverage = temp.folder(runDir, 'coverage-');
let failed = 0;
// Where Electron keeps data for a test that didn't set its own folder.
const appDataDir = process.env.APPDATA || path.join(os.homedir(), '.config');
const strayShelves = () => ['Electron', 'electron'].map((n) => path.join(appDataDir, n, 'shelf.json')).filter((f) => fs.existsSync(f));
let strayBefore = strayShelves();

for (const test of tests) {
  const dir = temp.folder(runDir, 'shelf-');
  const ownTemp = temp.folder(runDir, 'temp-');
  const looseBefore = new Set(temp.looseInTemp());
  if (mine && fs.existsSync(realFile)) {
    const copy = JSON.parse(fs.readFileSync(realFile, 'utf8'));
    // Nothing in a test may reach your phone bot.
    copy.settings.telegram = { token: '', bot: '', chatId: 0, offset: 0, paused: false };
    fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify(copy));
    fs.cpSync(path.join(real, 'files'), path.join(dir, 'files'), { recursive: true });
  } else {
    buildSampleShelf(dir);
  }
  // The shelf has already seen this version's What's new (or it would open over every test).
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'shelf.json'), 'utf8'));
  data.settings = { ...data.settings, seenVersion: version };
  fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify(data));
  console.log(`\n== ${test}`);
  try {
    const out = execFileSync(electron, [path.join(__dirname, test)], {
      // SHELF_QUIET_WINDOW: the app's window opens off screen and never takes focus.
      // SHELF_REPORT_URL off: no report service, so Report a problem uses GitHub's
      // form (report-test.js sets its own fake service).
      // SHELF_COUNT_API off: no test ever sends counts anywhere; SHELF_COUNTS_LETTER
      // off: the counting letter doesn't open over every test (counts-test.js turns
      // both on with its own fake service). SHELF_NEWS_URL off: the website's news
      // file is never read (v35-test.js gives its own).
      env: { ...noClouds, TEMP: ownTemp, TMP: ownTemp, TMPDIR: ownTemp, SHELF_TEST_DIR: dir, SHELF_BACKUP_DIR: dir, SHELF_QUIET_WINDOW: '1', SHELF_COVERAGE_DIR: coverage, SHELF_REPORT_URL: 'off', SHELF_COUNT_API: 'off', SHELF_COUNTS_LETTER: 'off', SHELF_NEWS_URL: 'off' },
      encoding: 'utf8',
      timeout: 300000,
    });
    const lines = out.split('\n').filter((l) => /^(PASS|FAIL)|passed,/.test(l));
    console.log(lines.join('\n'));
    // A FAIL line, or a count like "1 passed, 1 failed" (a crash may print its FAIL to stderr).
    if (lines.some((l) => l.startsWith('FAIL') || /\b[1-9]\d* failed/.test(l))) failed += 1;
  } catch (err) {
    failed += 1;
    // It exited with an error: show every check it printed (the FAIL lines
    // say what broke), then the end of its output.
    const out = String(err.stdout || '');
    const lines = out.split('\n').filter((l) => /^(PASS|FAIL)|passed,/.test(l));
    if (lines.length) console.log(lines.join('\n'));
    console.log('FAIL the test exited with an error:', (out.slice(-800) || String(err.message)).trim());
  }
  temp.remove(dir);
  temp.remove(ownTemp);
  const loose = temp.looseInTemp().filter((n) => !looseBefore.has(n));
  if (loose.length) {
    failed += 1;
    console.log(`FAIL ${test} made a folder in Temp outside shelfish-tests (${loose.join(', ')}): use os.tmpdir(), which points inside it`);
  }
  // A test that forgot app.setPath('userData', SHELF_TEST_DIR) runs as plain
  // "Electron" and copies your old shelf into %APPDATA%\Electron: fail loudly.
  if (strayShelves().some((f) => !strayBefore.includes(f))) {
    failed += 1;
    console.log(`FAIL ${test} wrote a shelf outside its test folder (${strayShelves().join(', ')}): add app.setPath('userData', process.env.SHELF_TEST_DIR)`);
    strayBefore = strayShelves();
  }
}
temp.remove(runDir); // what is still locked goes at the next run, once a day old
const untouched = hash() === before;
if (strayBefore.length) console.log(`Note: ${strayBefore.join(', ')} was there before the tests.`);
console.log(`\n${mine ? '(on a copy of your shelf) ' : '(on the sample shelf) '}${untouched ? 'Your real shelf was not touched.' : 'WARNING: your real shelf.json changed during the tests!'}`);
console.log(failed ? `${failed} test file(s) had failures.` : 'All test files passed.');
process.exit(failed || !untouched ? 1 : 0);
