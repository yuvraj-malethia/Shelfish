// 3.4.0: the manga cover search puts the series itself first (AniList answers
// one-shot stories before it, as with "Haikyuu!!"), and "still running" is only
// written when the search said the series is still coming out.
const path = require('path');
const { start } = require('./lib/kit');

const base = { notes: [], characters: [], tags: [], time: 'long', status: 'doing', category: 'read', kind: 'manga', unit: 'chapter', url: '', createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' };

start('series-search', {
  prepare(data) {
    data.items.unshift(
      { ...base, id: 'ss-done', title: 'Volley series', at: 293, total: 0 },
      { ...base, id: 'ss-run', title: 'Punch running', at: 216, total: 0 },
    );
  },
}).then(async (t) => {
  const { js, click, key, step, until, wait, saved } = t;
  const covers = require(path.join(__dirname, '..', 'src', 'covers.js'));
  const place = (id) => js(`placeText(findItem('${id}'))`);
  try {
    await step(null, 'the series comes before one-shots and novels', async () => {
      const list = await covers.searchCovers('Volley series', 'manga');
      const first = list[0] || {};
      const at = (title) => list.findIndex((r) => r.title === title);
      return [first.title === 'Volley series' && first.total === 404 && first.ongoing === false && at('Volley series one-shot') < at('Volley series novel'), list.map((r) => r.title).join(' / ')];
    });

    await step(null, 'a series still coming out is marked as such', async () => {
      const [first] = await covers.searchCovers('Punch running', 'manga');
      return [first && first.ongoing === true && !first.total, JSON.stringify(first)];
    });

    await step(null, 'with no length and no word on it, only the place is shown (no "still running")', async () => {
      return [(await place('ss-done')) === 'ch 293' && (await place('ss-run')) === 'ch 216', `${await place('ss-done')} / ${await place('ss-run')}`];
    });

    await step(null, 'Edit\'s cover search: the first pick is the series, with its 404 chapters', async () => {
      await js(`openEditor(findItem('ss-done')); 1`);
      await until(`$('#editor').open && !!$('#ed-cover-q')`);
      await click('[data-ed="find-cover"]');
      await until(`document.querySelectorAll('#ed-cover-results [data-pick]').length >= 3`);
      await click('#ed-cover-results [data-pick]');
      await until(`Number(editor.item.total) === 404`);
      await key('Enter', ['control']);
      const ok = await t.savedSoon((d) => { const i = d.items.find((x) => x.id === 'ss-done'); return i.total === 404 && i.at === 293 && i.ongoing === false; });
      return [ok && (await place('ss-done')) === 'ch 293 of 404', await place('ss-done')];
    });

    await step(null, 'a series still coming out says "still running" after its cover is found', async () => {
      await js(`openEditor(findItem('ss-run')); 1`);
      await until(`$('#editor').open && !!$('#ed-cover-q')`);
      await click('[data-ed="find-cover"]');
      await until(`document.querySelectorAll('#ed-cover-results [data-pick]').length >= 1`);
      await click('#ed-cover-results [data-pick]');
      await wait(300);
      await key('Enter', ['control']);
      const ok = await t.savedSoon((d) => d.items.find((x) => x.id === 'ss-run').ongoing === true);
      return [ok && (await place('ss-run')) === 'ch 216, still running', await place('ss-run')];
    });

    await step(null, 'nothing but true is kept as "still coming out"', async () => {
      const it = saved().items.find((x) => x.id === 'ss-done');
      await js(`shelf.saveItem({ ...findItem('ss-done'), ongoing: 'yes' }).then((i) => upsertItem(i))`);
      await wait(300);
      return [saved().items.find((x) => x.id === 'ss-done').ongoing === false && it.at === 293, String(saved().items.find((x) => x.id === 'ss-done').ongoing)];
    });
  } catch (err) {
    t.check('series-search test ran to the end', false, err.stack);
  }
  await t.finish();
});
