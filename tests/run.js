// Runs every *-test.js in this folder: npm test
//
// Each test gets its own throwaway copy of your shelf (%APPDATA%\Shelfish, or
// Shelf Bookmark before the rename:
// shelf.json and files), so your real shelf is never touched. The runner
// checks that at the end. Tests that need a brand-new shelf make their own
// empty folder instead. Automatic backups go to the throwaway folder too.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const electron = require(path.join(root, 'node_modules', 'electron'));
const appData = process.env.APPDATA || '';
const real = fs.existsSync(path.join(appData, 'Shelfish', 'shelf.json')) ? path.join(appData, 'Shelfish') : path.join(appData, 'Shelf Bookmark');
// Both folders are checked: a test must never write to either.
const watched = ['Shelfish', 'Shelf Bookmark'].map((name) => path.join(appData, name, 'shelf.json'));
const realFile = path.join(real, 'shelf.json');
const hash = () => watched.map((f) => (fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : '-')).join(' ');
const before = hash();

const only = process.argv[2]; // npm test -- week  runs week-test.js only
const tests = fs.readdirSync(__dirname).filter((f) => f.endsWith('-test.js') && (!only || f.includes(only)));
let failed = 0;
for (const test of tests) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-test-'));
  if (fs.existsSync(realFile)) {
    // The copy has already seen this version's What's new (or it would open over every test).
    const copy = JSON.parse(fs.readFileSync(realFile, 'utf8'));
    copy.settings = { ...copy.settings, seenVersion: require(path.join(root, 'package.json')).version };
    fs.writeFileSync(path.join(dir, 'shelf.json'), JSON.stringify(copy));
    fs.cpSync(path.join(real, 'files'), path.join(dir, 'files'), { recursive: true });
  }
  console.log(`\n== ${test}`);
  try {
    const out = execFileSync(electron, [path.join(__dirname, test)], {
      env: { ...process.env, SHELF_TEST_DIR: dir, SHELF_BACKUP_DIR: dir },
      encoding: 'utf8',
      timeout: 300000,
    });
    const lines = out.split('\n').filter((l) => /^(PASS|FAIL)|passed,/.test(l));
    console.log(lines.join('\n'));
    if (lines.some((l) => l.startsWith('FAIL'))) failed += 1;
  } catch (err) {
    failed += 1;
    console.log('FAIL the test crashed:', String(err.stdout || err.message).slice(-800));
  }
  fs.rmSync(dir, { recursive: true, force: true });
}
const untouched = hash() === before;
console.log(`\n${untouched ? 'Your real shelf was not touched.' : 'WARNING: your real shelf.json changed during the tests!'}`);
console.log(failed ? `${failed} test file(s) had failures.` : 'All test files passed.');
process.exit(failed || !untouched ? 1 : 0);
