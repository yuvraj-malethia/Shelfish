// Tests for src/sync/merge.js with made-up shelves (never real data). The
// first part came with the phone's copy; the rest covers what 3.4.0 adds.
// "PC" = this device, "phone" = the copy on Google Drive.
const assert = require('assert');
const { merge, sharedPart, filesOf, FORMAT, ASK_OVER } = require('../src/sync/merge.js');
const { followChapter } = require('../src/store.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.split('\n')[0]}`); }
}

const T = (d) => `2026-12-${String(d).padStart(2, '0')}T10:00:00.000Z`;
const item = (id, d, extra = {}) => ({ id, title: `Item ${id}`, category: 'read', status: 'want', createdAt: T(1), updatedAt: T(d), notes: [], characters: [], ...extra });
const shelf = (items = [], extra = {}) => ({ version: 2, categories: [{ id: 'read', name: 'Read' }, { id: 'watch', name: 'Watch' }], items, log: [], settings: {}, trash: [], ...extra });
const ids = (list) => list.map((x) => x.id).sort();
// A fixed 'now' (28 December 2026), so the Trash's 30 days don't depend on today.
const NOW = Date.parse('2026-12-28T10:00:00.000Z');
const run = (pc, phone, opts) => merge(pc, phone, { now: NOW, follow: followChapter, ...opts });

// --- 1. Adding on either side -------------------------------------------------
test('item added on the phone arrives on the PC', () => {
  const r = run(shelf([item('a', 2)]), shelf([item('a', 2), item('b', 3)]));
  assert.deepStrictEqual(ids(r.shelf.items), ['a', 'b']);
  assert.deepStrictEqual(r.report.added, ['b']);
});
test('item added on the PC stays (missing on the phone deletes nothing)', () => {
  const r = run(shelf([item('a', 2), item('c', 3)]), shelf([item('a', 2)]));
  assert.deepStrictEqual(ids(r.shelf.items), ['a', 'c']);
  assert.deepStrictEqual(r.report.trashed, []);
});
test('new items from the other device go on top, PC order kept below', () => {
  const r = run(shelf([item('a', 2), item('c', 2)]), shelf([item('b', 3), item('a', 2)]));
  assert.deepStrictEqual(r.shelf.items.map((x) => x.id), ['b', 'a', 'c']);
});

// --- 2. Editing ---------------------------------------------------------------
test('newer edit wins (phone newer)', () => {
  const r = run(shelf([item('a', 2, { at: 100 })]), shelf([item('a', 5, { at: 120 })]));
  assert.strictEqual(r.shelf.items[0].at, 120);
  assert.deepStrictEqual(r.report.updated, ['a']);
});
test('newer edit wins (PC newer)', () => {
  const r = run(shelf([item('a', 6, { at: 130 })]), shelf([item('a', 5, { at: 120 })]));
  assert.strictEqual(r.shelf.items[0].at, 130);
  assert.deepStrictEqual(r.report.updated, []);
});
test('different items edited on each side: both edits stay', () => {
  const r = run(shelf([item('a', 6, { at: 5 }), item('b', 2)]), shelf([item('a', 2), item('b', 7, { at: 9 })]));
  const by = Object.fromEntries(r.shelf.items.map((x) => [x.id, x]));
  assert.strictEqual(by.a.at, 5); assert.strictEqual(by.b.at, 9);
});
test('same item edited on both since last sync: newer wins, other kept as conflict', () => {
  const r = run(shelf([item('a', 6, { at: 1185 })]), shelf([item('a', 5, { at: 1183 })]), { lastSync: T(4) });
  assert.strictEqual(r.shelf.items[0].at, 1185);
  assert.strictEqual(r.report.conflicts.length, 1);
  assert.strictEqual(r.report.conflicts[0].lost.at, 1183);
});
test('no conflict when only one side changed since last sync', () => {
  const r = run(shelf([item('a', 3, { at: 1 })]), shelf([item('a', 5, { at: 2 })]), { lastSync: T(4) });
  assert.strictEqual(r.report.conflicts.length, 0);
});
test('an old item with no updatedAt uses createdAt and does not crash', () => {
  const old = { ...item('a', 1), updatedAt: undefined };
  const r = run(shelf([old]), shelf([item('a', 3, { at: 7 })]));
  assert.strictEqual(r.shelf.items[0].at, 7);
});

// --- 3. Notes and characters ---------------------------------------------------
test('a quote added on the phone and a character added on the PC both stay', () => {
  const pc = shelf([item('a', 6, { characters: [{ id: 'c1', at: T(6), name: 'Saitama' }] })]);
  const phone = shelf([item('a', 5, { notes: [{ id: 'n1', at: T(5), kind: 'quote', text: 'OK.' }] })]);
  const r = run(pc, phone);
  assert.deepStrictEqual(r.shelf.items[0].notes.map((n) => n.id), ['n1']);
  assert.deepStrictEqual(r.shelf.items[0].characters.map((c) => c.id), ['c1']);
});
test('a note deleted on the PC stays deleted, and stays in the Trash', () => {
  const pc = shelf([item('a', 6)], { trash: [{ id: 'n1', part: 'note', itemId: 'a', label: 'q', entry: { id: 'n1' }, deletedAt: T(6) }] });
  const phone = shelf([item('a', 5, { notes: [{ id: 'n1', at: T(3), text: 'x' }] })]);
  const r = run(pc, phone);
  assert.deepStrictEqual(r.shelf.items[0].notes, []);
  assert.strictEqual(r.shelf.trash.filter((t) => t.part === 'note').length, 1);
});
test('a note put back from the Trash after the delete comes back', () => {
  const pc = shelf([item('a', 7, { notes: [{ id: 'n1', at: T(3), restoredAt: T(7) }] })]);
  const phone = shelf([item('a', 5)], { trash: [{ id: 'n1', part: 'note', itemId: 'a', entry: { id: 'n1' }, deletedAt: T(6) }] });
  const r = run(pc, phone);
  assert.deepStrictEqual(r.shelf.items[0].notes.map((n) => n.id), ['n1']);
  assert.strictEqual(r.shelf.trash.length, 0);
});

// --- 4. Deleting and the Trash -----------------------------------------------
test('deleted on the phone -> goes to the Trash on the PC, never gone for good', () => {
  const pc = shelf([item('a', 2), item('b', 2)]);
  const phone = shelf([item('b', 2)], { trash: [{ ...item('a', 2), deletedAt: T(5) }] });
  const r = run(pc, phone);
  assert.deepStrictEqual(ids(r.shelf.items), ['b']);
  assert.deepStrictEqual(ids(r.shelf.trash), ['a']);
  assert.deepStrictEqual(r.report.trashed, ['a']);
});
test('edited on the PC after the phone deleted it -> it stays alive', () => {
  const pc = shelf([item('a', 8, { at: 50 })]);
  const phone = shelf([], { trash: [{ ...item('a', 2), deletedAt: T(5) }] });
  const r = run(pc, phone);
  assert.deepStrictEqual(ids(r.shelf.items), ['a']);
  assert.strictEqual(r.shelf.trash.length, 0);
});
test('deleted on the PC, phone still has the old copy -> stays in the Trash', () => {
  const pc = shelf([], { trash: [{ ...item('a', 2), deletedAt: T(5) }] });
  const r = run(pc, shelf([item('a', 2)]));
  assert.deepStrictEqual(r.shelf.items, []);
  assert.deepStrictEqual(ids(r.shelf.trash), ['a']);
});
test('the Trash copy keeps the newest contents, so Restore gives everything back', () => {
  const pc = shelf([item('a', 4, { at: 77 })]);
  const phone = shelf([], { trash: [{ ...item('a', 2, { at: 10 }), deletedAt: T(5) }] });
  const r = run(pc, phone);
  assert.strictEqual(r.shelf.trash[0].at, 77);
});
test('restored on the phone after a delete on the PC -> back on the PC', () => {
  const pc = shelf([], { trash: [{ ...item('a', 2), deletedAt: T(5) }] });
  const phone = shelf([item('a', 6)]); // restore bumps updatedAt
  const r = run(pc, phone);
  assert.deepStrictEqual(ids(r.shelf.items), ['a']);
  assert.deepStrictEqual(r.report.restored, ['a']);
  assert.strictEqual(r.shelf.trash.length, 0);
});
test('emptied from the Trash for good (forgotten) is not brought back by an old device', () => {
  const pc = shelf([], { forgotten: [{ id: 'a', at: T(9) }] });
  const phone = shelf([item('a', 2)]); // a phone that was offline for weeks
  const r = run(pc, phone);
  assert.deepStrictEqual(r.shelf.items, []);
  assert.strictEqual(r.shelf.forgotten.length, 1);
});
test(`trashing more than ${ASK_OVER} items asks first`, () => {
  const many = Array.from({ length: ASK_OVER + 1 }, (_, i) => item(`x${i}`, 2));
  const phone = shelf([], { trash: many.map((x) => ({ ...x, deletedAt: T(5) })) });
  const r = run(shelf(many), phone);
  assert.ok(r.ask && r.ask.reason === 'many-deletes' && r.ask.count === ASK_OVER + 1);
});
test(`trashing ${ASK_OVER} items or fewer does not ask`, () => {
  const few = Array.from({ length: ASK_OVER }, (_, i) => item(`x${i}`, 2));
  const r = run(shelf(few), shelf([], { trash: few.map((x) => ({ ...x, deletedAt: T(5) })) }));
  assert.strictEqual(r.ask, null);
});

// --- 5. A missing, empty or broken Drive copy ----------------------------------
for (const [name, remote] of [['missing (deleted folder)', null], ['empty file', ''], ['a wrong file', { hello: 1 }], ['half-written (no items)', { version: 2, categories: [] }]]) {
  test(`Drive copy ${name}: the PC shelf is kept exactly`, () => {
    const pc = shelf([item('a', 2), item('b', 3)]);
    const r = run(pc, remote);
    assert.strictEqual(r.shelf, pc);
    assert.strictEqual(r.report.remoteBroken, true);
  });
}
test('a Drive copy with no items deletes nothing', () => {
  const r = run(shelf([item('a', 2), item('b', 3)]), shelf([]));
  assert.deepStrictEqual(ids(r.shelf.items), ['a', 'b']);
  assert.deepStrictEqual(r.report.trashed, []);
});
test('a Drive copy from a newer Shelfish is refused, PC shelf untouched', () => {
  const pc = shelf([item('a', 2)]);
  const r = run(pc, shelf([], { version: FORMAT + 1 }));
  assert.ok(r.refused);
  assert.strictEqual(r.shelf, pc);
});
test('merging never changes the two inputs', () => {
  const pc = shelf([item('a', 2, { notes: [{ id: 'n', at: T(2) }] })]);
  const phone = shelf([item('a', 5), item('b', 3)], { trash: [{ ...item('z', 1), deletedAt: T(4) }] });
  const before = JSON.stringify([pc, phone]);
  run(pc, phone);
  assert.strictEqual(JSON.stringify([pc, phone]), before);
});
test('merging twice gives the same shelf (nothing grows or flips)', () => {
  const pc = shelf([item('a', 2), item('c', 4)], { log: [{ at: T(2), type: 'add', itemId: 'a' }] });
  const phone = shelf([item('a', 5), item('b', 3)], { log: [{ at: T(3), type: 'add', itemId: 'b' }], trash: [{ ...item('z', 1), deletedAt: T(4) }] });
  const once = run(pc, phone).shelf;
  const twice = run(once, phone).shelf;
  assert.deepStrictEqual(twice, once);
});
test('PC then phone, or phone then PC: the same items and Trash', () => {
  const pc = shelf([item('a', 6, { at: 3 }), item('c', 4)], { trash: [{ ...item('d', 1), deletedAt: T(3) }] });
  const phone = shelf([item('a', 5, { at: 2 }), item('b', 3), item('d', 1)]);
  const x = run(pc, phone).shelf, y = run(phone, pc).shelf;
  const view = (s) => JSON.stringify([s.items.map((i) => [i.id, i.at]).sort(), ids(s.trash)]);
  assert.strictEqual(view(x), view(y));
});

// --- 6. Log, categories, settings ---------------------------------------------
test('log entries from both are combined once each, oldest first', () => {
  const pc = shelf([], { log: [{ at: T(2), type: 'progress', itemId: 'a', value: 5, delta: 1 }, { at: T(4), type: 'done', itemId: 'b' }] });
  const phone = shelf([], { log: [{ at: T(2), type: 'progress', itemId: 'a', value: 5, delta: 1 }, { at: T(3), type: 'note', itemId: 'a' }] });
  const r = run(pc, phone);
  assert.deepStrictEqual(r.shelf.log.map((e) => e.type), ['progress', 'note', 'done']);
});
test('categories: a new one made on the phone appears on the PC', () => {
  const phone = shelf([], { categories: [{ id: 'read', name: 'Read' }, { id: 'watch', name: 'Watch' }, { id: 'guitar', name: 'Guitar' }] });
  const r = run(shelf([]), phone);
  assert.deepStrictEqual(r.shelf.categories.map((c) => c.id), ['read', 'watch', 'guitar']);
});
test('categories: the newer list wins for order and names, nothing lost', () => {
  const pc = shelf([], { categories: [{ id: 'read', name: 'Read' }, { id: 'watch', name: 'Watch' }, { id: 'pc-only', name: 'P' }], settings: { categoriesAt: T(2) } });
  const phone = shelf([], { categories: [{ id: 'watch', name: 'Films' }, { id: 'read', name: 'Read' }], settings: { categoriesAt: T(5) } });
  const r = run(pc, phone);
  assert.deepStrictEqual(r.shelf.categories.map((c) => c.id), ['watch', 'read', 'pc-only']);
  assert.strictEqual(r.shelf.categories[0].name, 'Films');
});
test('weekly goal follows the newer change; per-device settings stay', () => {
  const pc = shelf([], { settings: { weeklyGoal: 3, weeklyGoalAt: T(2), libraryLook: 'spines', window: { w: 1 } } });
  const phone = shelf([], { settings: { weeklyGoal: 7, weeklyGoalAt: T(5), libraryLook: 'years', window: { w: 2 } } });
  const s = run(pc, phone).shelf.settings;
  assert.strictEqual(s.weeklyGoal, 7);
  assert.strictEqual(s.libraryLook, 'spines');
  assert.deepStrictEqual(s.window, { w: 1 });
});

// --- 7. Pictures ----------------------------------------------------------------
test('filesOf lists attachments, pictures, note and character photos, Trash too', () => {
  const s = shelf([item('a', 2, { file: 'doc.pdf', image: 'shelf-file://files/cover%20a.jpg', notes: [{ id: 'n', photo: 'p1.png' }], characters: [{ id: 'c', photo: 'c1.png' }] }),
    item('b', 2, { image: 'https://example.com/x.jpg' })],
  { trash: [{ ...item('z', 1, { file: 'old.pdf' }), deletedAt: T(3) }, { id: 'n2', part: 'note', itemId: 'a', entry: { id: 'n2', photo: 'p2.png' }, deletedAt: T(3) }] });
  assert.deepStrictEqual(filesOf(s), ['c1.png', 'cover a.jpg', 'doc.pdf', 'old.pdf', 'p1.png', 'p2.png']);
});

// --- 8. Added for 3.4.0: everything syncs ------------------------------------------
test('the same note edited on the phone keeps its new words when the PC edits the title later', () => {
  const pc = shelf([item('a', 6, { title: 'New title', notes: [{ id: 'n', at: T(1), text: 'old words' }] })]);
  const phone = shelf([item('a', 4, { notes: [{ id: 'n', at: T(1), editedAt: T(4), text: 'new words' }] })]);
  const a = run(pc, phone).shelf.items[0];
  assert.strictEqual(a.title, 'New title');
  assert.strictEqual(a.notes[0].text, 'new words');
});
test('opened counts add up across devices', () => {
  const pc = shelf([item('a', 5, { openCount: 5, opens: { before: 3, pc: 2 } })]);
  const phone = shelf([item('a', 4, { openCount: 4, opens: { before: 3, phone: 1 } })]);
  const a = run(pc, phone).shelf.items[0];
  assert.strictEqual(a.openCount, 6);
  assert.deepStrictEqual(a.opens, { before: 3, phone: 1, pc: 2 });
});
test('reading on the phone is not undone by a later title edit on the PC; the link follows', () => {
  const url = (n) => `https://read.example/series/chapter-${n}/`;
  const pc = shelf([item('a', 6, { title: 'Edited', kind: 'manga', unit: 'chapter', at: 110, progress: 'ch 110', placeAt: T(2), url: url(110) })]);
  const phone = shelf([item('a', 5, { kind: 'manga', unit: 'chapter', at: 120, progress: 'ch 120', placeAt: T(5), url: url(120) })]);
  const a = run(pc, phone).shelf.items[0];
  assert.strictEqual(a.title, 'Edited');
  assert.strictEqual(a.at, 120);
  assert.strictEqual(a.progress, 'ch 120');
  assert.strictEqual(a.url, url(120));
});
test('a link changed by hand is not replaced by the other side\'s place', () => {
  const pc = shelf([item('a', 6, { at: 110, placeAt: T(2), url: 'https://new-site.example/x' })]);
  const phone = shelf([item('a', 5, { at: 120, placeAt: T(5), url: 'https://old.example/chapter-120' })]);
  const a = run(pc, phone).shelf.items[0];
  assert.strictEqual(a.at, 120);
  assert.strictEqual(a.url, 'https://new-site.example/x');
});
test('a note taken back with Undo (forgotten) does not come back from the other side', () => {
  const pc = shelf([item('a', 5)], { forgotten: [{ id: 'n', at: T(5) }] });
  const phone = shelf([item('a', 4, { notes: [{ id: 'n', at: T(4), text: 'oops' }] })]);
  assert.deepStrictEqual(run(pc, phone).shelf.items[0].notes, []);
});
test('a Log line taken back does not come back; the Log of a thing gone for good goes too', () => {
  const done = { at: T(4), type: 'done', itemId: 'a' };
  const pc = shelf([item('a', 5)], { log: [], forgotten: [{ id: `log:${[done.at, done.type, done.itemId, '', ''].join('|')}`, at: T(5) }, { id: 'z', at: T(5) }] });
  const phone = shelf([item('a', 4)], { log: [done, { at: T(3), type: 'add', itemId: 'z' }, { at: T(3), type: 'add', itemId: 'a' }] });
  assert.deepStrictEqual(run(pc, phone).shelf.log.map((e) => `${e.type}:${e.itemId}`), ['add:a']);
});
test('a deleted category does not come back from the other side', () => {
  const pc = shelf([], { categories: [{ id: 'read', name: 'Read' }], settings: { categoriesAt: T(5) }, forgotten: [{ id: 'cat:watch', at: T(5) }] });
  const phone = shelf([], { categories: [{ id: 'read', name: 'Read' }, { id: 'watch', name: 'Watch' }], settings: { categoriesAt: T(2) } });
  assert.deepStrictEqual(run(pc, phone).shelf.categories.map((c) => c.id), ['read']);
});
test('a Trash entry past 30 days is dropped, and a device that was away can\'t bring it back', () => {
  const old = '2026-11-01T10:00:00.000Z';
  const pc = shelf([], { trash: [{ ...item('a', 1), deletedAt: old }] });
  const away = shelf([item('a', 1)]);
  const r = run(pc, away);
  assert.deepStrictEqual(r.shelf.items, []);
  assert.deepStrictEqual(r.shelf.trash, []);
  assert.ok(r.shelf.forgotten.some((f) => f.id === 'a'));
});
test('shared settings: the newer change wins; hints seen anywhere are seen; the welcome answered anywhere is answered', () => {
  const pc = shelf([], { settings: { libraryLook: 'spines', libraryLookAt: T(2), hints: ['a'], theme: 'dark', welcomeSeen: false } });
  const phone = shelf([], { settings: { libraryLook: 'years', libraryLookAt: T(5), hints: ['b'], theme: 'light', welcomeSeen: true } });
  const s = run(pc, phone).shelf.settings;
  assert.strictEqual(s.libraryLook, 'years');
  assert.deepStrictEqual(s.hints.sort(), ['a', 'b']);
  assert.strictEqual(s.welcomeSeen, true);
  assert.strictEqual(s.theme, 'dark'); // per device
});
test('anonymous counts: off spreads to every device, on stays where it was turned on', () => {
  const on = (at) => ({ counting: { on: true }, countingAt: T(at) });
  const off = (at) => ({ counting: { on: false }, countingAt: T(at) });
  assert.strictEqual(run(shelf([], { settings: on(2) }), shelf([], { settings: off(5) })).shelf.settings.counting.on, false); // a newer off comes over
  assert.strictEqual(run(shelf([], { settings: off(2) }), shelf([], { settings: on(5) })).shelf.settings.counting.on, false); // an on never does
  assert.strictEqual(run(shelf([], { settings: on(5) }), shelf([], { settings: off(2) })).shelf.settings.counting.on, true); // an older off doesn't undo a newer on here
  assert.strictEqual(run(shelf([], {}), shelf([], { settings: on(5) })).shelf.settings.counting, undefined); // a new device keeps its own default
});
test('what goes to Drive leaves out this device\'s window, folders, theme and sign-in', () => {
  const s = sharedPart(shelf([item('a', 1)], { settings: { weeklyGoal: 4, weeklyGoalAt: T(2), theme: 'dark', window: { w: 1 }, google: { refresh: 'sealed' }, backup: { folder: 'D:\\x' }, telegram: { token: 't' }, hints: ['x'] } }));
  assert.deepStrictEqual(Object.keys(s.settings).sort(), ['hints', 'weeklyGoal', 'weeklyGoalAt']);
  assert.strictEqual(s.items.length, 1);
});
test('merging the result again changes nothing', () => {
  const pc = shelf([item('a', 5, { openCount: 2, opens: { pc: 2 }, notes: [{ id: 'n', at: T(2) }] }), item('c', 3)], { trash: [{ ...item('z', 1), deletedAt: T(20) }] });
  const phone = shelf([item('a', 4, { openCount: 1, opens: { phone: 1 } }), item('b', 3)], { log: [{ at: T(3), type: 'add', itemId: 'b' }] });
  const once = run(pc, phone).shelf;
  const twice = run(once, sharedPart(once)).shelf;
  assert.deepStrictEqual(JSON.parse(JSON.stringify(twice.items)), JSON.parse(JSON.stringify(once.items)));
  assert.deepStrictEqual(twice.trash, once.trash);
  assert.deepStrictEqual(twice.log, once.log);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
require('electron').app.exit(failed ? 1 : 0);
