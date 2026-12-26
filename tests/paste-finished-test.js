// 3.4.0 fixes found while building the phone app:
// - a book pasted as "Already finished" got its page count from the cover search
//   afterwards; its place moved to the last page and that counted as pages read
//   TODAY (store.js: a finished book's place filling in is no longer logged);
// - Edit opened before that cover arrived, then saved, wiped the cover
//   (editor.js saveEditor keeps what arrived for fields you didn't change).
const { start } = require('./lib/kit');

const today = () => new Date().toDateString();

start('paste-finished').then(async (t) => {
  const { js, click, type, step, until, wait, saved, key } = t;
  try {
    await t.go('reading');
    await step(null, 'a book pasted as Already finished gets its cover and length, and nothing counts as read today', async () => {
      const logBefore = saved().log.length;
      await click('[data-action="bulk"]');
      await until(`$('#bulk').open`);
      await click('#bulk-kind [data-kind="book"]');
      await click('#bulk-status [data-status="done"]');
      await click('#bulk-text');
      await type('Finished Long Book');
      await click('#bulk-save');
      const got = await t.savedSoon((d) => { const i = d.items.find((x) => x.title === 'Finished Long Book'); return i && i.image && i.total === 322; }, 15000); // the most-read of the fake's three books
      const d = saved();
      const it = d.items.find((x) => x.title === 'Finished Long Book');
      const counted = d.log.slice(logBefore).filter((e) => e.itemId === it.id && (e.type === 'progress' || e.type === 'done') && new Date(e.at).toDateString() === today());
      return [got && it.status === 'done' && it.at === 322 && counted.length === 0, JSON.stringify({ at: it && it.at, total: it && it.total, counted })];
    });

    await step(null, 'finishing a book you are reading still counts its pages', async () => {
      const id = await js(`(async () => { const i = await shelf.saveItem({ title: 'Being read', kind: 'book', unit: 'page', at: 10, total: 50, status: 'doing', category: 'read', time: 'long' }); upsertItem(i); return i.id; })()`);
      await js(`markDone('${id}')`);
      const ok = await t.savedSoon((d) => d.log.some((e) => e.itemId === id && e.type === 'progress' && e.delta === 40));
      return ok;
    });

    await step(null, 'Edit opened before a cover arrives keeps that cover on Save', async () => {
      const id = await js(`(async () => { const i = await shelf.saveItem({ title: 'Cover on the way', kind: 'book', unit: 'page', at: 0, total: 0, status: 'want', category: 'read', time: 'long' }); upsertItem(i); return i.id; })()`);
      await js(`openEditor(findItem('${id}')); 1`);
      await until(`$('#editor').open`);
      // What findCoversFor does when the cover search answers, while Edit is open.
      await js(`shelf.saveItem({ ...findItem('${id}'), image: 'https://img.test/arrived.png', author: 'Arrived Author', total: 222 }).then((i) => { upsertItem(i); return 1; })`);
      await wait(300);
      await click('#editor-form [name=title]');
      await key('End');
      await type(' (edited)');
      await key('Enter', ['control']);
      const ok = await t.savedSoon((d) => { const i = d.items.find((x) => x.id === id); return i.title === 'Cover on the way (edited)' && i.image === 'https://img.test/arrived.png' && i.author === 'Arrived Author' && i.total === 222; });
      const i = saved().items.find((x) => x.id === id);
      return [ok, JSON.stringify({ title: i.title, image: i.image, author: i.author, total: i.total })];
    });

    await step(null, 'a picture you change in Edit still wins over the one that arrived', async () => {
      const id = await js(`(async () => { const i = await shelf.saveItem({ title: 'Mine wins', kind: 'book', unit: 'page', status: 'want', category: 'read', time: 'long' }); upsertItem(i); return i.id; })()`);
      await js(`openEditor(findItem('${id}')); 1`);
      await until(`$('#editor').open`);
      await js(`shelf.saveItem({ ...findItem('${id}'), image: 'https://img.test/arrived.png' }).then((i) => { upsertItem(i); return 1; })`);
      await js(`editor.item.image = 'https://img.test/mine.png'; 1`);
      await key('Enter', ['control']);
      return t.savedSoon((d) => d.items.find((x) => x.id === id).image === 'https://img.test/mine.png');
    });
  } catch (err) {
    t.check('paste-finished test ran to the end', false, err.stack);
  }
  await t.finish();
});
