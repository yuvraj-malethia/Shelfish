// 3.4.0: covers without Apple. Books come from Open Library (the most-read book
// of that title first, then its other English editions), manga from AniList;
// no search asks itunes.apple.com or mzstatic.com. A pasted list asks the quick
// search (no editions). Under the results, a tip says how to paste your own
// cover; its steps open when asked, or when Paste finds nothing copied, and
// opening them redraws nothing (no animation plays again, nothing moves).
const path = require('path');
const { start } = require('./lib/kit');

const book = { notes: [], characters: [], tags: [], time: 'long', status: 'want', category: 'read', kind: 'book', unit: 'page', at: 0, total: 0, url: '', image: '', createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' };

start('covers', {
  prepare(data) {
    data.items.unshift({ ...book, id: 'cv-book', title: 'Money book' });
  },
}).then(async (t) => {
  const { js, click, step, until, wait, asked, clip } = t;
  const covers = require(path.join(__dirname, '..', 'src', 'covers.js'));
  const ol = (n) => `https://covers.openlibrary.org/b/id/${n}-L.jpg`;
  const apple = () => asked.filter((u) => /itunes\.apple\.com|mzstatic\.com/i.test(u));
  try {
    await step(null, 'books: the most-read book of the title first, then its English editions newest first, then the others by readers', async () => {
      const list = (await covers.searchCovers('Money book', 'book')).map((r) => r.image);
      const want = [ol(2), ol(22), ol(21), ol(3), ol(1)]; // same title: most read first (900, 40, 5)
      return [JSON.stringify(list) === JSON.stringify(want), list.join(' ')];
    });

    await step(null, 'quick (a pasted list): no editions are asked for', async () => {
      const before = asked.length;
      const list = await covers.searchCovers('Quick book', 'book', true);
      const editions = asked.slice(before).filter((u) => u.includes('/editions.json'));
      return [list[0]?.image === ol(2) && editions.length === 0 && list.length === 3, `${list.length} ${editions.length}`];
    });

    await step(null, 'manga: AniList, then Open Library volumes without a length', async () => {
      const list = await covers.searchCovers('Some manga', 'manga');
      const fromOl = list.filter((r) => r.source === 'Open Library');
      return [list[0]?.source === 'AniList' && fromOl.length > 0 && fromOl.every((r) => r.total === 0), list.map((r) => `${r.source}:${r.total}`).join(' ')];
    });

    await step(['ed:find-cover'], 'Edit\'s cover search shows the full list once, and asks no Apple site', async () => {
      await js(`openEditor(findItem('cv-book')); 1`);
      await until(`$('#editor').open && !!$('#ed-cover-q')`);
      // Count how often the result row is drawn: once, not a quick set and then the full one.
      await js(`window.__draws = 0; new MutationObserver(() => window.__draws++).observe($('#ed-cover-results'), { childList: true }); 1`);
      await click('[data-ed="find-cover"]');
      await until(`document.querySelectorAll('#ed-cover-results [data-pick]').length >= 5`);
      await wait(300);
      const draws = await js('window.__draws');
      // 2 = "Looking..." and then the results.
      return [draws === 2 && apple().length === 0, `draws ${draws}, apple ${apple().length}`];
    });

    await step(['ed:tip-how'], 'the tip sits under the results; How to copy one opens and closes the steps in place', async () => {
      const before = await js(`({ text: $('#ed-tip-text').textContent, hidden: $('#ed-tip-steps').hidden })`);
      const top = await js(`$('#editor .sheet').getBoundingClientRect().top`);
      await click('#ed-cover-tip [data-ed="tip-how"]');
      const open = await js(`({ hidden: $('#ed-tip-steps').hidden, exp: $('#ed-cover-tip [data-ed="tip-how"]').getAttribute('aria-expanded'), anims: $('#editor').getAnimations({ subtree: false }).length + $('#editor .sheet').getAnimations().length, top: $('#editor .sheet').getBoundingClientRect().top, steps: [...document.querySelectorAll('#ed-tip-steps li')].map((li) => li.textContent) })`);
      await click('#ed-cover-tip [data-ed="tip-how"]');
      const closed = await js(`$('#ed-tip-steps').hidden`);
      const words = before.text === 'Want a sharper cover, or your own edition? Copy a picture and paste it here.'
        && open.steps.join('|') === 'Find your edition in your browser|Right-click the picture and choose Copy image|Come back and click Paste.';
      return [words && before.hidden && !open.hidden && open.exp === 'true' && open.anims === 0 && open.top === top && closed, JSON.stringify({ before, open, top, closed })];
    });

    await step(['ed:paste-image'], 'Paste with nothing copied opens the steps by itself', async () => {
      clip.image = null;
      await click('#ed-cover-tip [data-ed="paste-image"]');
      const ok = await until(`!$('#ed-tip-steps').hidden && !editor.item.image`, 3000);
      return [ok, await js(`$('#ed-tip-steps').hidden`)];
    });

    await step(null, 'Paste with a copied picture makes it the cover', async () => {
      clip.image = t.png;
      await click('#ed-cover-tip [data-ed="paste-image"]');
      const ok = await until(`String(editor.item.image).startsWith('shelf-file://')`, 4000);
      clip.image = null;
      return [ok, await js('editor.item.image')];
    });

    await step(null, 'no covers found: the line says how to paste one', async () => {
      const text = await js(`tipFound('ed', false); $('#ed-tip-text').textContent`);
      await js(`tipFound('ed', true); 1`);
      return [text === 'Copy a picture of your cover, then paste it here.', text];
    });

    await step(null, 'the Book page\'s look card has the same tip', async () => {
      await js(`$('#editor').close(); openBook('cv-book'); 1`);
      await until(`state.view === 'book' && !!$('.bp-look-btn')`);
      await click('.bp-look-btn');
      const ok = await until(`!!$('.look-card #bp-cover-tip') && $('#bp-tip-steps').hidden`, 3000);
      return [ok, await js(`!!$('.look-card')`)];
    });

    await step(['action:bp-tip-how'], 'Book page: How to copy one opens the steps', async () => {
      await click('.look-card [data-action="bp-tip-how"]');
      const ok = await until(`!$('#bp-tip-steps').hidden`, 2000);
      await click('.look-card [data-action="bp-tip-how"]');
      return [ok && (await js(`$('#bp-tip-steps').hidden`)), ok];
    });

    await step(['action:bp-paste-cover'], 'Book page: Paste with nothing copied opens the steps; with a picture it becomes the cover', async () => {
      clip.image = null;
      await click('.look-card [data-action="bp-paste-cover"]');
      const opened = await until(`!$('#bp-tip-steps').hidden`, 3000);
      clip.image = t.png;
      await click('.look-card [data-action="bp-paste-cover"]');
      const set = await t.savedSoon((d) => String(d.items.find((i) => i.id === 'cv-book').image).startsWith('shelf-file://'));
      clip.image = null;
      return [opened && set, `${opened} ${set}`];
    });

    await step(null, 'after all of this, not one address of Apple was asked', async () => [apple().length === 0, apple().join(' ')]);
  } catch (err) {
    t.check('covers test ran to the end', false, err.stack);
  }
  await t.finish();
});
