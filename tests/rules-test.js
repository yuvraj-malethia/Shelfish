// The rules every app shares (src/renderer/rules.js), with made-up items and
// a fixed day, so the answers never depend on today. The phone app runs the
// same file, so these answers are the phone's too.
const assert = require('assert');
const R = require('../src/renderer/rules.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.split('\n')[0]}`); }
}

// Wednesday 23 December 2026, noon (local time).
const NOW = new Date(2026, 11, 23, 12).getTime();
const item = (extra = {}) => ({ id: 'x', title: 'X', category: 'read', status: 'want', time: 'quick', tags: [], notes: [], createdAt: '2026-12-01T10:00:00.000Z', ...extra });

test('chapter order: the number after ch, else the first number, none last', () => {
  assert.strictEqual(R.chapterOf('ch 120.5'), 120.5);
  assert.strictEqual(R.chapterOf('vol 12 ch 85'), 85);
  assert.strictEqual(R.chapterOf('Chapter 3'), 3);
  assert.strictEqual(R.chapterOf('chap. 7'), 7);
  assert.strictEqual(R.chapterOf('ch12'), 12);
  assert.strictEqual(R.chapterOf('p. 45'), 45);
  assert.strictEqual(R.chapterOf('12'), 12);
  assert.strictEqual(R.chapterOf('vol 2'), 2);
  assert.strictEqual(R.chapterOf(''), Infinity);
  assert.strictEqual(R.chapterOf('the fight'), Infinity);
  assert.strictEqual(R.chapterOf(undefined), Infinity);
});

test('pictures: chapter order, same chapter in the order saved, no chapter last', () => {
  const pics = R.panelsOf({ notes: [
    { id: 'a', photo: 'a.png', where: '', at: '2026-12-01' },
    { id: 'b', photo: 'b.png', where: 'vol 2 ch 15', at: '2026-12-02' },
    { id: 'c', photo: 'c.png', where: 'ch 3', at: '2026-12-03' },
    { id: 'd', photo: 'd.png', where: 'ch 3', at: '2026-12-01' },
    { id: 'e', photo: '', where: 'ch 1', at: '2026-12-01' },
  ] });
  assert.deepStrictEqual(pics.map((p) => p.id), ['d', 'c', 'b', 'a']);
});

test('the Read button opens your place (the link holds it)', () => {
  const manga = item({ kind: 'manga', unit: 'chapter', status: 'doing', at: 216, url: 'https://read.test/series/chapter-216/' });
  assert.ok(R.linkFollows(manga));
  assert.strictEqual(R.readPlace(manga), 216);
  assert.ok(!R.linkFollows({ ...manga, url: 'https://read.test/series/' }));
  assert.strictEqual(R.followChapter('https://w76.read.test/ch-76/', 76, 77), 'https://w76.read.test/ch-77/');
});

test('Later: Tomorrow, This weekend, Next week, In a month', () => {
  const days = Object.fromEntries(R.laterChoices(NOW));
  assert.deepStrictEqual(R.LATER_CHOICES, ['tomorrow', 'weekend', 'nextWeek', 'month']);
  assert.deepStrictEqual(days, { tomorrow: '2026-12-24', weekend: '2026-12-26', nextWeek: '2026-12-28', month: '2027-01-22' });
  const saturday = Object.fromEntries(R.laterChoices(new Date(2026, 11, 26, 12).getTime()));
  assert.strictEqual(saturday.weekend, '2026-12-27');
  assert.strictEqual(saturday.nextWeek, '2026-12-28');
});

test('Later: parked before its day, due from it, never for done or references', () => {
  assert.ok(R.isParked(item({ later: '2026-12-24' }), NOW));
  assert.ok(!R.isDue(item({ later: '2026-12-24' }), NOW));
  assert.ok(R.isDue(item({ later: '2026-12-23' }), NOW));
  assert.ok(!R.isDue(item({ later: '2026-12-20', status: 'done' }), NOW));
  assert.ok(!R.canWait(item({ status: 'owned' })) && !R.canWait(item({ status: 'ref' })) && R.canWait(item({ status: 'doing' })));
});

test('Home: no done, references, Not now, links to sort or parked things; Up next books wait while reading', () => {
  const onHome = (i) => i.category !== 'off' && i.category !== 'hidden';
  const visible = (i) => i.category !== 'hidden';
  const items = [
    item({ id: 'want' }),
    item({ id: 'done', status: 'done' }),
    item({ id: 'ref', status: 'ref' }),
    item({ id: 'owned', kind: 'book', status: 'owned' }),
    item({ id: 'sort', toSort: 'Bookmarks bar' }),
    item({ id: 'parked', later: '2026-12-30' }),
    item({ id: 'due-off', category: 'off', later: '2026-12-22' }),
    item({ id: 'due-hidden', category: 'hidden', later: '2026-12-22' }),
    item({ id: 'off', category: 'off' }),
    item({ id: 'next-book', kind: 'book', status: 'want' }),
  ];
  assert.deepStrictEqual(R.homeItems(items, { onHome, visible, now: NOW }).map((i) => i.id), ['want', 'due-off', 'next-book']);
  const reading = [...items, item({ id: 'reading', kind: 'book', status: 'doing' })];
  assert.deepStrictEqual(R.homeItems(reading, { onHome, visible, now: NOW }).map((i) => i.id), ['want', 'due-off', 'reading']);
});

test('Home: what is due comes first, oldest day first; the last ones shown wait', () => {
  const a = item({ id: 'a' }), b = item({ id: 'b', later: '2026-12-22' }), c = item({ id: 'c', later: '2026-12-20' });
  assert.strictEqual(R.pickNext([a, b, c], { now: NOW }).id, 'c');
  assert.strictEqual(R.pickNext([a, item({ id: 'z' })], { recent: ['a'], now: NOW, random: () => 0 }).id, 'z');
  assert.strictEqual(R.pickNext([], {}), null);
});

test('a category opens on what is there: Not done, else References, Done, All', () => {
  assert.strictEqual(R.defaultStatus([item({ status: 'done' }), item({ status: 'want' })]), 'active');
  assert.strictEqual(R.defaultStatus([item({ status: 'done' }), item({ status: 'ref' })]), 'ref');
  assert.strictEqual(R.defaultStatus([item({ status: 'done' }), item({ status: 'done' })]), 'done');
  assert.strictEqual(R.defaultStatus([item({ status: 'owned' })]), 'all');
  assert.strictEqual(R.defaultStatus([]), 'active');
});

test('search: every word must match; #word looks only at tags', () => {
  const it = item({ tags: ['maps', 'travel'] });
  const text = 'live train maps of europe';
  assert.ok(R.matchesWords(it, '#maps live', text));
  assert.ok(R.matchesWords(it, '#ma', text));
  assert.ok(!R.matchesWords(it, '#food', text));
  assert.ok(!R.matchesWords(it, 'live bus', text));
  assert.ok(R.matchesWords(it, 'LIVE Europe', text));
  assert.ok(R.matchesWords(it, '', text));
});

test('tags lose a leading #, stars are whole', () => {
  assert.deepStrictEqual(R.cleanTags('#Maps, travel,  ,#maps, ##x'), ['maps', 'travel', 'x']);
  assert.deepStrictEqual(R.cleanTags(['A', '#a']), ['a']);
  assert.strictEqual(R.cleanRating(3.6), 4);
  assert.strictEqual(R.cleanRating(9), 5);
  assert.strictEqual(R.cleanRating('x'), 0);
});

test('Library orders and the finished year', () => {
  const books = [
    item({ id: 'h', title: 'The Housemaid', author: 'Freida McFadden', status: 'done', doneAt: '2026-05-01T10:00:00Z', rating: 4 }),
    item({ id: 'a', title: 'Atomic Habits', author: '', status: 'done', doneYear: -1, rating: 5 }),
    item({ id: 'd', title: 'Dune', author: 'Frank Herbert', status: 'doing' }),
  ];
  assert.deepStrictEqual(R.sortLibrary(books, 'title').map((b) => b.id), ['a', 'd', 'h']);
  assert.deepStrictEqual(R.sortLibrary(books, 'author').map((b) => b.id), ['d', 'h', 'a']);
  assert.deepStrictEqual(R.sortLibrary(books, 'rating').map((b) => b.id), ['a', 'h', 'd']);
  assert.deepStrictEqual(R.sortLibrary(books, 'finished').map((b) => b.id), ['h', 'a', 'd']);
  assert.strictEqual(R.finishedYear(books[0]), 2026);
  assert.strictEqual(R.finishedYear(books[1]), -1);
});

test('Paste your list reads the same lines as before', () => {
  assert.deepStrictEqual(R.parseReadingLine('Berserk - 120'), { title: 'Berserk', author: '', at: 120, total: 0, unit: '' });
  assert.deepStrictEqual(R.parseReadingLine('Vagabond ch 180 / 327'), { title: 'Vagabond', author: '', at: 180, total: 327, unit: 'chapter' });
  assert.deepStrictEqual(R.parseReadingLine('Atomic Habits p. 45'), { title: 'Atomic Habits', author: '', at: 45, total: 0, unit: 'page' });
  assert.deepStrictEqual(R.parseReadingLine('Animal Farm — George Orwell'), { title: 'Animal Farm', author: 'George Orwell', at: 0, total: 0, unit: '' });
  assert.deepStrictEqual(R.parseReadingLine('1. Dune'), { title: 'Dune', author: '', at: 0, total: 0, unit: '' });
  assert.strictEqual(R.parseReadingLine('   '), null);
});

test('the file has no words, screen or saved state (it must run anywhere)', () => {
  const src = require('fs').readFileSync(require.resolve('../src/renderer/rules.js'), 'utf8');
  const code = src.replace(/\/\/.*$/gm, ''); // comments may talk about anything
  for (const banned of [/\bdocument\./, /\bwindow\./, /localStorage/, /\bstate\./, /\bt\(/, /\brequire\(/]) assert.ok(!banned.test(code), String(banned));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
// Under the test runner this runs inside Electron, which keeps going until told to stop.
const electron = require('electron');
if (electron && electron.app) electron.app.exit(failed ? 1 : 0);
