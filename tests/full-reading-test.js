// Full app test 4 of 5: Reading, the Library, a book's page and the Gallery.
// Steppers, typing your place, Start, stars, covers, Paste your list, every
// Library look and View choice, moments, characters, pictures and the viewer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { start } = require('./lib/kit');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'full-reading-'));

start('full-reading').then(async (t) => {
  const { js, click, key, type, step, until, saved, savedSoon, pick, toasts, clearToasts, go, wait } = t;
  const book = (title) => saved().items.find((i) => i.title === title);
  const sel = (title) => js(`(state.data.items.find((i) => i.title === ${JSON.stringify(title)}) || {}).id`);
  const pngA = path.join(scratch, 'panel-a.png');
  const pngB = path.join(scratch, 'panel-b.png');
  fs.writeFileSync(pngA, t.png);
  fs.writeFileSync(pngB, t.png);
  const reading = async (tab = 'reading', kind = 'all') => {
    await go('reading');
    await js(`state.readingTab = '${tab}'; state.readingKind = '${kind}'; state.readingQuery = ''; render(); 1`);
    await wait(250);
  };
  try {
    // --- Reading: tabs, kinds, search ---------------------------------------------------
    await reading();
    for (const tab of ['library', 'gallery', 'reading']) {
      await step('action:reading-tab', `the ${tab} tab opens`, async () => {
        await click(`.flags [data-action="reading-tab"][data-tab="${tab}"]`);
        return js(`state.readingTab === '${tab}'`);
      });
    }
    for (const kind of ['book', 'manga', 'all']) {
      await step('action:reading-kind', `"${kind}" shows only those`, async () => {
        await click(`[data-action="reading-kind"][data-kind="${kind}"]`);
        return js(`state.readingKind === '${kind}' && [...document.querySelectorAll('.book[data-id]')].every((el) => '${kind}' === 'all' || findItem(el.dataset.id).kind === '${kind}')`);
      });
    }
    await step('search:reading', 'search on Reading finds a book by its author', async () => {
      await click('#reading-search');
      await type('Shelley');
      const ids = await js(`[...document.querySelectorAll('.book[data-id]')].map((el) => findItem(el.dataset.id).title)`);
      return [ids.length === 1 && ids[0] === 'Frankenstein', ids.join()];
    });
    await step('action:clear-reading-search', 'no match: Clear search', async () => {
      await type('zzqq');
      await click('[data-action="clear-reading-search"]');
      return js(`state.readingQuery === '' && document.querySelectorAll('.book[data-id]').length > 3`);
    });
    await step('key:/', '/ on Reading jumps into its search', async () => {
      await js(`document.activeElement.blur(); 1`);
      await key('/');
      return js(`document.activeElement && document.activeElement.id === 'reading-search'`);
    });
    await key('Escape');

    // --- A book card ------------------------------------------------------------------------
    const frank = await sel('Frankenstein');
    const card = `.book[data-id="${frank}"]`;
    await step('action:step', '+ moves your place forward one page', async () => {
      const before = book('Frankenstein').at;
      await click(`${card} [data-action="step"][data-dir="1"]`);
      return [await savedSoon(() => book('Frankenstein').at === before + 1), `${before} -> ${book('Frankenstein').at}`];
    });
    await step('action:step', '- moves it back one', async () => {
      const before = book('Frankenstein').at;
      await click(`${card} [data-action="step"][data-dir="-1"]`);
      return savedSoon(() => book('Frankenstein').at === before - 1);
    });
    await step('action:set-at', 'clicking the number lets you type it (Enter saves)', async () => {
      await click(`${card} [data-action="set-at"]`);
      await key('a', ['control']);
      await type('200');
      await key('Enter');
      return [await savedSoon(() => book('Frankenstein').at === 200), String(book('Frankenstein').at)];
    });
    await step('action:set-at', 'typing past the end stops at the last page', async () => {
      await click(`${card} [data-action="set-at"]`);
      await key('a', ['control']);
      await type('9999');
      await key('Enter');
      return [await savedSoon(() => book('Frankenstein').at === book('Frankenstein').total), String(book('Frankenstein').at)];
    });
    await step('toast:finished', 'reaching the end offers to mark it done', async () => {
      const ok = await until(`[...document.querySelectorAll('.toast')].some((x) => /finished|done/i.test(x.textContent))`, 3000);
      return [ok, await toasts()];
    });
    await clearToasts();
    await step('action:edit', 'a cover\'s pencil opens Edit', async () => {
      await t.hover(`${card} .book-cover`);
      await click(`${card} .qa[data-action="edit"]`);
      const ok = await until(`$('#editor').open && editor.item.title === 'Frankenstein'`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:change-cover', 'a cover\'s picture button opens Edit at the cover search', async () => {
      await t.hover(`${card} .book-cover`);
      await click(`${card} .qa[data-action="change-cover"]`);
      const ok = await until(`$('#editor').open && document.querySelectorAll('#ed-cover-results [data-pick]').length > 0`, 6000);
      await t.closeDialogs();
      return ok;
    });
    const lantern = await sel('Lantern Road');
    await step('action:open', 'a manga cover\'s play button opens its chapter', async () => {
      t.calls.external.length = 0;
      await t.hover(`.book[data-id="${lantern}"] .book-cover`);
      await click(`.book[data-id="${lantern}"] .read-btn`);
      return [t.calls.external.some((u) => u.includes('chapter-42')), t.calls.external.join()];
    });
    await step('action:open', 'the book page\'s "Read ch 42" opens the chapter link', async () => {
      t.calls.external.length = 0;
      await js(`openBook('${lantern}'); 1`);
      await wait(300);
      await click('.read-pill[data-action="open"]');
      const ok = t.calls.external.some((u) => u.includes('chapter-42'));
      await reading();
      return [ok, t.calls.external.join()];
    });
    await step('action:add-link', 'a book page with no link offers Add reading link', async () => {
      await js(`openBook('${frank}'); 1`);
      await wait(300);
      await click('.read-pill[data-action="add-link"]');
      const ok = await until(`$('#editor').open && document.activeElement.name === 'url'`);
      await t.closeDialogs();
      await reading();
      return ok;
    });
    await step('action:start', 'Start reading moves an Up next book to Reading now', async () => {
      const id = await js(`(document.querySelector('.book [data-action="start"]') || {}).dataset?.id`);
      if (!id) return [false, 'no Start button'];
      await click(`.book[data-id="${id}"] [data-action="start"]`);
      return savedSoon((d) => d.items.find((i) => i.id === id).status === 'doing');
    });
    await step('action:book', 'a cover opens the book\'s page', async () => {
      await reading();
      await click(`.book[data-id="${frank}"] .book-cover`);
      return js(`state.view === 'book' && state.bookId === '${frank}'`);
    });

    // --- Paste your list ----------------------------------------------------------------------
    await reading();
    await step('action:bulk', 'Paste your list opens', async () => {
      await click('[data-action="bulk"]');
      return until(`$('#bulk').open`);
    });
    await step('bulk:add', 'three lines as finished books, last year: all three added', async () => {
      await click('#bulk-kind [data-kind="book"]');
      await click('#bulk-status [data-status="done"]');
      await click('#bulk-year [data-year]', { index: 1 });
      await click('#bulk-text');
      await type('Emma — Jane Austen\nThe Hobbit p. 310\nUlysses');
      const preview = await js(`$('#bulk-preview').children.length`);
      await click('#bulk-save');
      const year = new Date().getFullYear() - 1;
      const ok = await savedSoon((d) => ['Emma', 'The Hobbit', 'Ulysses'].every((title) => {
        const b = d.items.find((i) => i.title === title);
        return b && b.kind === 'book' && b.status === 'done' && b.doneYear === year;
      }));
      return [ok && preview === 3 && book('Emma').author === 'Jane Austen', `preview ${preview}`];
    });
    await step('bulk:manga', 'manga with chapters, Reading now', async () => {
      await click('[data-action="bulk"]');
      await until(`$('#bulk').open`);
      await click('#bulk-kind [data-kind="manga"]');
      await click('#bulk-status [data-status="now"]');
      await click('#bulk-text');
      await type('Cloud Valley - 120');
      await click('#bulk-save');
      return savedSoon((d) => { const b = d.items.find((i) => i.title === 'Cloud Valley'); return b && b.kind === 'manga' && b.status === 'doing' && b.unit === 'chapter'; });
    });
    await step('bug:cover-lowers-place', 'the cover search never moves your place back (you said ch 120; the series found lists 101)', async () => {
      await wait(1500); // covers are looked up after adding
      const b = book('Cloud Valley');
      return [b.at === 120, JSON.stringify({ at: b.at, total: b.total })];
    });
    for (const status of ['want', 'owned']) {
      await step('bulk:status', `"${status}" from the list`, async () => {
        await click('[data-action="bulk"]');
        await until(`$('#bulk').open`);
        await click('#bulk-kind [data-kind="book"]');
        await click(`#bulk-status [data-status="${status}"]`);
        await click('#bulk-text');
        await type(`List book ${status}`);
        await click('#bulk-save');
        return savedSoon((d) => (d.items.find((i) => i.title === `List book ${status}`) || {}).status === status);
      });
    }
    await step('bulk:close', 'Cancel closes it without adding', async () => {
      const n = saved().items.length;
      await click('[data-action="bulk"]');
      await until(`$('#bulk').open`);
      await click('#bulk-text');
      await type('Never added');
      await click('#bulk [data-bulk="close"]', { text: 'Cancel' });
      return !(await js(`$('#bulk').open`)) && saved().items.length === n;
    });

    // --- Library ----------------------------------------------------------------------------
    await reading('library');
    for (const [look] of [['shelf'], ['spines'], ['years']]) {
      await step('action:library-look', `Library look "${look}"`, async () => {
        await click(`[data-action="library-look"][data-look="${look}"]`);
        // Spines places its books a moment later (the physics runs in a worker).
        await until(`document.querySelectorAll('[data-action="book"][data-id]').length > 5`, 8000);
        const shown = await js(`document.querySelectorAll('[data-action="book"][data-id]').length`);
        return [(await savedSoon((d) => d.settings.libraryLook === look)) && shown > 5, `${shown} books shown`];
      });
    }
    await step('action:library-view', 'View: each Show choice', async () => {
      const out = [];
      for (const label of ['Read', 'Reading now', 'Up next & Not now', 'All books']) {
        await click('[data-action="library-view"]');
        await pick(label);
        out.push(`${label}=${await js(`document.querySelectorAll('[data-action="book"][data-id]').length`)}`);
      }
      return [saved().settings.libraryShow === 'all', out.join(' ')];
    });
    await click('[data-action="library-look"][data-look="spines"]');
    await step('action:library-view', 'View: each order, then Make this my order', async () => {
      for (const label of ['Size', 'Title', 'Author', 'Rating', 'Date finished']) {
        await click('[data-action="library-view"]');
        await pick(label);
      }
      const titles = await js(`[...document.querySelectorAll('[data-action="book"][data-id]')].map((el) => el.dataset.id)`);
      await click('[data-action="library-view"]');
      await pick('Make this my order');
      const ok = await savedSoon((d) => d.settings.librarySort === 'mine');
      const after = await js(`[...document.querySelectorAll('[data-action="book"][data-id]')].map((el) => el.dataset.id)`);
      return [ok && titles.join() === after.join(), 'the order on screen must stay as it was'];
    });
    await step('action:library-view', 'View: how the books stand on the shelves', async () => {
      await click('[data-action="library-view"]');
      await pick('All standing');
      const off = await savedSoon((d) => d.settings.librarySpines === 'stand' && d.settings.libraryPiles === false);
      await click('[data-action="library-view"]');
      await pick('Stacked');
      const flat = await savedSoon((d) => d.settings.librarySpines === 'flat');
      await click('[data-action="library-view"]');
      await pick('Let books fall');
      return off && flat && (await savedSoon((d) => d.settings.librarySpines === 'fall' && d.settings.libraryPiles === true));
    });
    await step('action:book', 'a spine opens its book', async () => {
      await until(`document.querySelector('.bookcase') && 'ready' in document.querySelector('.bookcase').dataset`, 20000);
      await click('.bookcase .bk[data-id]', { index: 0 });
      const ok = await js(`state.view === 'book'`);
      return ok;
    });
    await reading('library');
    await click('[data-action="library-look"][data-look="years"]');

    // --- Book page -----------------------------------------------------------------------------
    await js(`openBook('${frank}'); 1`);
    await wait(300);
    const notes = () => book('Frankenstein').notes;
    for (const tab of ['characters', 'gallery', 'moments']) {
      await step('action:book-tab', `book page tab "${tab}"`, async () => {
        await click(`[data-action="book-tab"][data-tab="${tab}"]`);
        return js(`state.bookTab === '${tab}'`);
      });
    }
    for (const kind of ['favorite', 'note', 'quote']) {
      await step('action:moment-kind', `moment kind "${kind}"`, async () => {
        await click(`[data-action="moment-kind"][data-kind="${kind}"]`);
        return js(`bookDraft.kind === '${kind}'`);
      });
    }
    t.answers.open = [pngA];
    await step('action:draft-photo-pick', 'a moment\'s Picture button adds one', async () => {
      await click('[data-action="draft-photo-pick"]');
      return until(`!!bookDraft.photo`);
    });
    await step('action:draft-photo-clear', 'its x removes it', async () => {
      await click('[data-action="draft-photo-clear"]');
      return until(`!bookDraft.photo`);
    });
    await step('action:draft-photo-paste', 'Paste picture adds the copied one', async () => {
      t.clip.image = t.png;
      await click('[data-action="draft-photo-paste"]');
      t.clip.image = null;
      return until(`!!bookDraft.photo`);
    });
    await step('action:moment-add', 'a quote with its picture is saved', async () => {
      const n = notes().length;
      await click('#moment-text');
      await type('It was on a dreary night of November.');
      await click('[data-action="moment-add"]');
      return savedSoon(() => notes().length === n + 1 && notes().some((x) => x.text.startsWith('It was on a dreary') && x.photo));
    });
    await step('key:ctrl+enter', 'Ctrl+Enter saves a moment too', async () => {
      const n = notes().length;
      await click('#moment-text');
      await type('Second thought');
      await key('Enter', ['control']);
      return savedSoon(() => notes().length === n + 1);
    });
    await step('action:lightbox', 'a moment\'s picture opens the viewer', async () => {
      await click('.moment-photo[data-action="lightbox"]');
      const ok = await until(`$('#lightbox').open`);
      await key('Escape');
      return ok && !(await js(`$('#lightbox').open`));
    });
    await step('action:moment-delete', 'deleting a moment: to the Trash, Undo puts it back', async () => {
      const n = notes().length;
      await clearToasts();
      await click('[data-action="moment-delete"]');
      const gone = await savedSoon((d) => d.items.find((i) => i.id === frank).notes.length === n - 1 && d.trash.some((x) => x.part === 'note'));
      await click('.toast button', { text: 'Undo' });
      return gone && (await savedSoon((d) => d.items.find((i) => i.id === frank).notes.length === n));
    });

    await click('[data-action="book-tab"][data-tab="characters"]');
    const chars = () => book('Frankenstein').characters;
    await step('action:char-save', 'adding a character', async () => {
      const n = chars().length;
      await click('#char-name');
      await type('Elizabeth');
      await click('#char-about');
      await type('Victor\'s cousin');
      await click('[data-action="char-save"]');
      return savedSoon(() => chars().length === n + 1 && chars().some((c) => c.name === 'Elizabeth'));
    });
    const eliz = () => chars().find((c) => c.name.startsWith('Elizabeth'));
    await step('action:char-edit', 'editing a character', async () => {
      await click(`[data-action="char-edit"][data-char="${eliz().id}"]`);
      await t.retype('#char-name', 'Elizabeth Lavenza');
      await click('[data-action="char-save"]');
      return savedSoon(() => eliz() && eliz().name === 'Elizabeth Lavenza');
    });
    await step('action:char-cancel', 'Cancel leaves editing without changes', async () => {
      await click(`[data-action="char-edit"][data-char="${eliz().id}"]`);
      await t.retype('#char-name', 'Changed my mind');
      await click('[data-action="char-cancel"]');
      await wait(300);
      return eliz().name === 'Elizabeth Lavenza' && (await js(`!bookDraft.editing`));
    });
    await step('action:lightbox-char', 'a character\'s picture opens the viewer', async () => {
      t.answers.open = [pngB];
      await click(`[data-action="char-edit"][data-char="${eliz().id}"]`);
      await click('[data-action="draft-photo-pick"]');
      await until(`!!bookDraft.photo`);
      await click('[data-action="char-save"]');
      await savedSoon(() => Boolean(eliz().photo));
      await click(`[data-action="lightbox-char"][data-char="${eliz().id}"]`);
      const ok = await until(`$('#lightbox').open`);
      await key('Escape');
      return ok;
    });
    await step('action:char-delete', 'deleting a character: to the Trash, with Undo', async () => {
      const id = eliz().id;
      await clearToasts();
      await click(`[data-action="char-delete"][data-char="${id}"]`);
      const gone = await savedSoon(() => !chars().some((c) => c.id === id));
      await click('.toast button', { text: 'Undo' });
      return gone && (await savedSoon(() => chars().some((c) => c.id === id)));
    });

    await click('[data-action="book-tab"][data-tab="gallery"]');
    const panels = () => notes().filter((n) => n.kind === 'panel');
    await step('action:panel-pick', 'Add pictures: two at once, with their chapter', async () => {
      t.answers.open = [pngA, pngB];
      await t.retype('#panel-where', 'ch 12');
      await click('#panel-caption');
      await type('The storm');
      const n = panels().length;
      await click('[data-action="panel-pick"]');
      return [await savedSoon(() => panels().length === n + 2 && panels().every((p) => p.where === 'ch 12' || p.where !== '')), `${n} -> ${panels().length}`];
    });
    await step('action:panel-paste', 'Paste adds the copied picture', async () => {
      t.clip.image = t.png;
      const n = panels().length;
      await click('[data-action="panel-paste"]');
      t.clip.image = null;
      return savedSoon(() => panels().length === n + 1);
    });
    await step('bug:viewer-arrows', 'in the viewer, Right then Left pages forward and back (every press works)', async () => {
      await click('.pic[data-action="lightbox"]', { index: 0 });
      await until(`$('#lightbox').open`);
      const first = await js(`$('#lightbox img').src`);
      const focus = await js(`(() => { const a = document.activeElement; return a ? a.tagName + '#' + a.id + '.' + a.className : 'none'; })()`);
      await key('Right');
      const second = await js(`$('#lightbox img').src`);
      await key('Left');
      const back = await js(`$('#lightbox img').src`);
      const focus2 = await js(`(() => { const a = document.activeElement; return a ? a.tagName + '#' + a.id + '.' + a.className : 'none'; })()`);
      return [first !== second && back === first, `first->second ${first !== second}, back ${back === first}; focus before ${focus}, after ${focus2}`];
    });
    await step('viewer:next', 'the > and < buttons page too', async () => {
      const a = await js(`$('#lightbox img').src`);
      await click('#lightbox [data-view="1"]');
      const b = await js(`$('#lightbox img').src`);
      await click('#lightbox [data-view="-1"]');
      return a !== b && (await js(`$('#lightbox img').src`)) === a;
    });
    await step(['viewer:edit', 'viewer:save'], 'the viewer\'s pencil edits chapter and caption', async () => {
      await click('#lightbox [data-view="edit"]');
      await until(`!!document.querySelector('#lightbox input')`);
      const key0 = await js(`document.querySelector('#lightbox input') && document.querySelector('#lightbox input').value`);
      await t.retype('#lightbox input', 'ch 99');
      await click('#lightbox [data-view="save"]');
      return [await savedSoon(() => panels().some((p) => p.where === 'ch 99')), `was ${key0}`];
    });
    await step('viewer:close', 'the viewer\'s x closes it', async () => {
      await click('#lightbox [data-view="close"]');
      return !(await js(`$('#lightbox').open`));
    });
    await step(['action:pic-edit', 'viewer:cancel'], 'a tile\'s pencil opens the viewer to edit', async () => {
      await t.hover('.pic', { index: 0 });
      await click('.pic [data-action="pic-edit"]', { index: 0 });
      const ok = await until(`$('#lightbox').open && !!document.querySelector('#lightbox input')`);
      await click('#lightbox [data-view="cancel"]');
      await key('Escape');
      return ok;
    });
    await step('viewer:delete', 'the viewer\'s Delete moves the picture to the Trash', async () => {
      const n = panels().length;
      await click('.pic[data-action="lightbox"]', { index: 0 });
      await until(`$('#lightbox').open`);
      await click('#lightbox [data-view="delete"]');
      const ok = await savedSoon((d) => d.items.find((i) => i.id === frank).notes.filter((x) => x.kind === 'panel').length === n - 1);
      await t.closeDialogs();
      return ok;
    });
    await step('action:pic-delete', 'a tile\'s trash button, then Undo', async () => {
      const n = panels().length;
      await clearToasts();
      await t.hover('.pic', { index: 0 });
      await click('.pic [data-action="pic-delete"]', { index: 0 });
      const gone = await savedSoon(() => panels().length === n - 1);
      await click('.toast button', { text: 'Undo' });
      return gone && (await savedSoon(() => panels().length === n));
    });

    // --- The book page's own buttons -------------------------------------------------------------
    await step('action:rate', 'stars on a finished book', async () => {
      const id = await sel('Dracula');
      await js(`openBook('${id}'); 1`);
      await wait(300);
      await click('[data-action="rate"][data-rating="2"]');
      const two = await savedSoon((d) => d.items.find((i) => i.id === id).rating === 2);
      await click('[data-action="rate"][data-rating="5"]');
      return [two && (await savedSoon((d) => d.items.find((i) => i.id === id).rating === 5)), String(book('Dracula').rating)];
    });
    await js(`openBook('${frank}'); 1`);
    await wait(300);
    await step('action:bp-look', 'Cover, size and colour opens the card', async () => {
      await click('[data-action="bp-look"]');
      return until(`!!document.querySelector('.look-card')`);
    });
    await step('action:bp-size', 'a size preset on the card', async () => {
      await click('.look-card [data-action="bp-size"]', { index: 1 });
      return savedSoon(() => Boolean(book('Frankenstein').size));
    });
    await step(['bp:color', 'action:bp-color-auto'], 'a colour on the card, then Automatic', async () => {
      await js(`(() => { const c = $('#bp-color'); c.value = '#224466'; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      const set = await savedSoon(() => book('Frankenstein').color === '#224466');
      await clearToasts();
      await click('.look-card [data-action="bp-color-auto"]');
      return set && (await savedSoon(() => book('Frankenstein').color === ''));
    });
    await step(['action:bp-find-cover', 'action:bp-use-cover'], 'cover search on the card, then use one', async () => {
      await t.retype('#bp-cover-q', 'frankenstein');
      await click('.look-card [data-action="bp-find-cover"]');
      await until(`document.querySelectorAll('.look-card [data-action="bp-use-cover"]').length >= 2`);
      const before = book('Frankenstein').image;
      await click('.look-card [data-action="bp-use-cover"]', { index: 0 });
      return savedSoon(() => book('Frankenstein').image && book('Frankenstein').image !== before);
    });
    await step('bug:cover-lowers-place', 'choosing a cover on a book page never moves your place back either', async () => {
      const id = await sel('Cloud Valley');
      await js(`(async () => { await updateItem('${id}', { total: 0, at: 120 }); openBook('${id}'); })()`);
      await wait(400);
      if (!(await js(`!!document.querySelector('#bp-cover-q')`))) await click('[data-action="bp-look"]');
      await t.retype('#bp-cover-q', 'cloud valley');
      await click('.look-card [data-action="bp-find-cover"]');
      await until(`document.querySelectorAll('.look-card [data-action="bp-use-cover"]').length >= 1`);
      await click('.look-card [data-action="bp-use-cover"]', { index: 0 });
      await wait(800);
      const b = book('Cloud Valley');
      await click('.look-card [data-action="bp-look-close"]');
      await js(`openBook('${frank}'); 1`);
      await wait(300);
      if (!(await js(`!!document.querySelector('#bp-cover-q')`))) await click('[data-action="bp-look"]');
      return [b.at === 120 && Boolean(b.image), JSON.stringify({ at: b.at, total: b.total })];
    });
    await step('action:bp-look-close', 'the card\'s x closes it', async () => {
      await click('.look-card [data-action="bp-look-close"]');
      return !(await js(`!!document.querySelector('.look-card:not([hidden])')`));
    });
    await step('action:change-cover', 'clicking the big cover opens Edit at the cover search', async () => {
      await click('.bp-cover');
      const ok = await until(`$('#editor').open`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:edit', 'Edit details', async () => {
      await click('.page-head [data-action="edit"], [data-action="edit"]', { text: 'Edit details' });
      const ok = await until(`$('#editor').open`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:back', 'Back to Reading', async () => {
      await click('[data-action="back"]');
      return js(`state.view === 'reading'`);
    });
    await step('key:escape', 'Esc on a book page goes back too', async () => {
      await js(`openBook('${frank}'); document.activeElement.blur(); 1`);
      await wait(200);
      await key('Escape');
      return js(`state.view === 'reading'`);
    });

    // --- Reading's Gallery ------------------------------------------------------------------------
    await reading('gallery');
    await step('gallery:search', 'Gallery search by chapter finds that picture', async () => {
      await click('#reading-search');
      await type('ch 99');
      const n = await js(`document.querySelectorAll('#view [data-action="lightbox"]').length`);
      return [n >= 1, `${n} pictures; places: ${JSON.stringify(book('Frankenstein').notes.filter((x) => x.kind === 'panel').map((x) => x.where))}; query "${await js('state.readingQuery')}"`];
    });
    await step('action:book', 'a book\'s name in the Gallery opens its gallery tab', async () => {
      await click('[data-action="reading-tab"][data-tab="gallery"]');
      await click('.title-link[data-action="book"]', { index: 0 });
      return js(`state.view === 'book' && state.bookTab === 'gallery'`);
    });
    await t.shot('full-reading');
  } catch (err) {
    t.check('full-reading crashed', false, err.stack);
  }
  fs.rmSync(scratch, { recursive: true, force: true });
  await t.finish();
});
