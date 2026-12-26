// The changes that make Windows and the phone work the same (December 2026),
// with real clicks and typing on a copy of the sample shelf:
// - a favourite chapter with only the chapter is saved;
// - Home's Read button names the chapter the link opens;
// - Later's choices: Tomorrow, This weekend, Next week, In a month;
// - Undo after Done puts everything back and leaves nothing in the Log;
// - Shelf search looks everywhere and gives the tab back when cleared;
// - a category with only finished things opens on Done;
// - "#tag word" searches per word;
// - the Library's Rate it opens the stars;
// - a finished book's page has your one line;
// - tags lose a leading #, ratings are whole stars.
const { start } = require('./lib/kit');

const old = new Date(Date.now() - 20 * 86_400_000).toISOString();
const base = { notes: [], characters: [], tags: [], time: 'quick', createdAt: old, updatedAt: old };

start('final', {
  prepare(data) {
    data.categories.push({ id: 'donecat', name: 'Old things', color: 'teal', icon: 'compass', home: true });
    data.items.unshift(
      { ...base, id: 'f-manga', title: 'Final Manga', kind: 'manga', unit: 'chapter', at: 216, total: 300, status: 'doing', category: 'read', url: 'https://read.test/series/chapter-216/', later: '' },
      { ...base, id: 'f-fin', title: 'Final Finished Book', kind: 'book', unit: 'page', at: 120, total: 120, status: 'done', rating: 0, doneAt: old, category: 'read', url: '' },
      { ...base, id: 'f-old-1', title: 'Old thing one', status: 'done', doneAt: old, category: 'donecat', url: 'https://example.test/old-1' },
      { ...base, id: 'f-old-2', title: 'Old thing two zebra', status: 'done', doneAt: old, category: 'donecat', url: 'https://example.test/old-2' },
      { ...base, id: 'f-map', title: 'Live train map', tags: ['maps'], status: 'want', category: 'explore', url: 'https://example.test/trains' },
      { ...base, id: 'f-map2', title: 'Old paper map', tags: ['maps'], status: 'want', category: 'explore', url: 'https://example.test/paper' },
    );
  },
}).then(async (t) => {
  const { js, click, key, type, retype, step, until, saved, savedSoon, pick, toasts, clearToasts, go, wait } = t;
  const item = (id) => saved().items.find((i) => i.id === id);
  const logFor = (id, type) => saved().log.filter((e) => e.itemId === id && e.type === type);
  const cards = () => js(`[...document.querySelectorAll('#shelf-body .card[data-id], #shelf-body .lrow[data-id]')].map((el) => el.dataset.id)`);
  try {
    // --- Book page: a favourite chapter with no words ------------------------------------
    await js(`openBook('f-manga'); 1`);
    await wait(300);
    await step(null, 'a favourite chapter with only the chapter number is saved', async () => {
      await click('[data-action="moment-kind"][data-kind="favorite"]');
      await retype('#moment-where', 'ch 200');
      await click('[data-action="moment-add"]');
      return savedSoon(() => item('f-manga').notes.some((n) => n.kind === 'favorite' && n.where === 'ch 200' && n.text === ''));
    });
    await step(null, 'it shows on the page as a favourite chapter', async () =>
      js(`[...document.querySelectorAll('.fav')].some((el) => el.textContent.trim().length > 0)`));

    // --- Home: the Read button and Later ----------------------------------------------------
    await go('home');
    await js(`setCurrent(findItem('f-manga')); render(); 1`);
    await wait(300);
    await step(null, 'Home\'s Read button names the chapter the link opens (216)', async () => {
      const text = await js(`document.querySelector('#draw-card [data-action="open"] span, .hero [data-action="open"] span')?.textContent || ''`);
      return [/\b216\b/.test(text) && !/217/.test(text), text];
    });
    await step(null, 'Later offers Tomorrow, This weekend, Next week, In a month and Pick a day', async () => {
      await js(`openLaterMenu(document.querySelector('[data-action="later"]') || document.body, 'f-manga'); 1`);
      await wait(250);
      const labels = await js(`[...document.querySelectorAll('.popover [data-i]')].map((b) => b.textContent.trim())`);
      await key('Escape');
      const want = ['Tomorrow', 'This weekend', 'Next week', 'In a month', 'Pick a day'];
      return [want.every((w) => labels.some((l) => l.startsWith(w))) && !labels.some((l) => l.startsWith('In 3 days')), labels.join(' / ')];
    });

    // --- Undo after Done -------------------------------------------------------------------
    await clearToasts();
    await step(null, 'Done offers Undo and Rate it', async () => {
      await js(`markDone('f-manga'); 1`);
      await until(`[...document.querySelectorAll('.toast button')].some((b) => b.textContent === 'Undo')`);
      const done = await savedSoon(() => item('f-manga').status === 'done' && item('f-manga').at === 300 && item('f-manga').url.includes('chapter-300'));
      const words = await toasts();
      return [done && words.includes('Undo') && words.includes('Rate it'), words];
    });
    await step(null, 'Undo puts back the status, the place and the link, and the Log forgets it', async () => {
      await click('.toast button', { text: 'Undo' });
      const back = await savedSoon(() => item('f-manga').status === 'doing' && item('f-manga').at === 216);
      const m = item('f-manga');
      const doneLog = logFor('f-manga', 'done').length;
      const progressLog = logFor('f-manga', 'progress').length;
      return [back && m.url.endsWith('chapter-216/') && !m.doneAt && doneLog === 0 && progressLog === 0,
        JSON.stringify({ status: m.status, at: m.at, url: m.url, doneAt: m.doneAt, doneLog, progressLog })];
    });
    await step(null, 'after Undo it is back on Home\'s big card', async () => until(`state.current === 'f-manga' && !!document.querySelector('#draw-card')`));

    // --- Shelf: search everywhere ---------------------------------------------------------------
    await go('shelf');
    await js(`showCategory('learn'); state.filter.query = ''; render(); 1`);
    await wait(300);
    await step(null, 'a search from the Learn tab finds a finished thing in another category', async () => {
      await click('#search');
      await type('zebra');
      const ids = await cards();
      const seg = await js(`document.querySelector('#status-seg').hidden`);
      return [ids.includes('f-old-2') && seg, `${ids.join()} seg hidden: ${seg}`];
    });
    await step(null, 'clearing the search brings back the Learn tab and its filter', async () => {
      await click('#search');
      await key('a', ['control']);
      await key('Backspace');
      return [await js(`state.filter.category === 'learn' && state.filter.status === 'active' && !document.querySelector('#status-seg').hidden`), await js(`state.filter.category + ' ' + state.filter.status`)];
    });
    await step(null, '"#maps live" finds only the tagged card with that word', async () => {
      await click('#search');
      await type('#maps live');
      const ids = await cards();
      await key('a', ['control']);
      await key('Backspace');
      return [ids.includes('f-map') && !ids.includes('f-map2'), ids.join()];
    });
    await step(null, 'a category with only finished things opens on Done and shows them', async () => {
      await click('#shelf-tabs .flag[data-tab="donecat"]');
      const ids = await cards();
      return [await js(`state.filter.status === 'done'`) && ids.includes('f-old-1') && ids.includes('f-old-2'), `${await js('state.filter.status')} ${ids.join()}`];
    });

    // --- Library: Rate it --------------------------------------------------------------------------
    await go('reading');
    await js(`state.readingTab = 'library'; state.readingKind = 'all'; state.readingQuery = ''; state.data.settings.libraryLook = 'years'; render(); 1`);
    await wait(400);
    await step(null, 'with a Rate it showing, every book is still in the Library\'s order once (dragging reads these)', async () => {
      const ids = await js(`[...document.querySelectorAll('[data-reorder="libraryOrder"] [data-id]')].map((el) => el.dataset.id)`);
      const shown = await js(`!!document.querySelector('.faceout[data-id="f-fin"] [data-action="lib-rate"]')`);
      return [shown && ids.length > 0 && new Set(ids).size === ids.length, `${ids.length} ids, ${new Set(ids).size} different`];
    });
    await step('action:lib-rate', 'the Library\'s Rate it opens the stars, and a pick is saved', async () => {
      await click('.faceout[data-id="f-fin"] [data-action="lib-rate"]');
      await until(`document.querySelectorAll('.popover [data-i]').length === 5`);
      await pick('4 out of 5');
      return savedSoon(() => item('f-fin').rating === 4);
    });
    await step(null, 'the book then shows its stars instead of Rate it', async () =>
      until(`!document.querySelector('.faceout[data-id="f-fin"] [data-action="lib-rate"]') && !!document.querySelector('.faceout[data-id="f-fin"] .stars')`));

    // --- Book page: your one line ---------------------------------------------------------------------
    await js(`openBook('f-fin'); 1`);
    await wait(300);
    await clearToasts();
    await step(null, 'a finished book\'s page saves your one line (Enter), with Undo', async () => {
      await retype('#bp-take', 'Short and sweet.');
      await key('Enter');
      const ok = await savedSoon(() => item('f-fin').takeaway === 'Short and sweet.');
      const words = await toasts();
      return [ok && words.includes('Undo'), words];
    });
    await step(null, 'its Undo takes the line away again', async () => {
      await click('.toast button', { text: 'Undo' });
      return savedSoon(() => item('f-fin').takeaway === '');
    });
    await step(null, 'a book not finished has no one-line box', async () => {
      await js(`openBook('f-manga'); 1`);
      await wait(250);
      return js(`!document.querySelector('#bp-take')`);
    });

    // --- Edit: a typed book title finds its cover by itself -------------------------------------------
    await go('reading');
    await step(null, 'typing a new book\'s title brings its cover and author about a second later', async () => {
      await js(`openEditor(null, { kind: 'book', category: 'read' }); 1`);
      await until(`$('#editor').open`);
      await click('#editor [name=title]');
      await type('Dune');
      const ok = await until(`!!editor.item.image && editor.item.author === 'Fake Author'`, 8000);
      return [ok, await js(`JSON.stringify({ image: editor.item.image, author: editor.item.author })`)];
    });
    await step(null, 'a title the cover no longer fits takes it back and finds the right one', async () => {
      await type(' Wind');
      const ok = await until(`editor.autoGave && /Dune Wind/.test(editor.autoGave.result.title) && !!editor.item.image`, 8000);
      return [ok, await js(`editor.autoGave ? editor.autoGave.result.title : 'none'`)];
    });
    // (AniList or an Open Library volume: the title match picks whichever fits best.)
    await step(null, 'Book changed to Manga: the cover and author come again, from the manga search', async () => {
      const bookImage = await js('editor.item.image');
      await click('#editor .seg[data-field="kind"] [data-value="manga"]');
      const ok = await until(`editor.item.kind === 'manga' && !!editor.item.image && editor.item.image !== ${JSON.stringify(bookImage)} && !!editor.item.author && editor.covers.some((c) => c.source === 'AniList')`, 8000);
      return [ok, await js(`JSON.stringify({ kind: editor.item.kind, image: editor.item.image, author: editor.item.author })`)];
    });
    await step(null, 'a cover you pick yourself replaces the author the automatic one filled in', async () => {
      await click('#editor .seg[data-field="kind"] [data-value="book"]');
      await until(`editor.item.author === 'Fake Author'`, 8000);
      await js(`useCover({ title: 'Mine', author: 'Someone Else', image: 'https://img.test/other.png' }); 1`);
      return [await until(`editor.item.author === 'Someone Else' && !editor.autoGave`), await js('editor.item.author')];
    });
    await t.closeDialogs();
    await step(null, 'a picture you gave is never replaced by the title search', async () => {
      await js(`openEditor(null, { kind: 'book', category: 'read' }); 1`);
      await until(`$('#editor').open`);
      await js(`setPicture('https://img.test/mine.png'); 1`);
      await click('#editor [name=title]');
      await type('Emma');
      await wait(2500);
      return [await js(`editor.item.image === 'https://img.test/mine.png' && !editor.autoGave`), await js('editor.item.image')];
    });
    await t.closeDialogs();

    // --- Saving: tags and stars -----------------------------------------------------------------------
    await step(null, 'tags lose a leading # and ratings are whole stars when saved', async () => {
      await js(`shelf.saveItem({ ...findItem('f-map'), tags: ['#Trains', 'maps', '#maps'], rating: 3.6 }).then((s) => upsertItem(s)); 1`);
      return savedSoon(() => JSON.stringify(item('f-map').tags) === JSON.stringify(['trains', 'maps']) && item('f-map').rating === 4);
    });
  } finally {
    await t.finish();
  }
});
