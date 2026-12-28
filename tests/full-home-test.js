// Full app test 1 of 5: Home, the dock, adding from anywhere, and the keys
// that work everywhere. Every button is pressed with a real mouse click.
const { start } = require('./lib/kit');

const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
const add = (data, item) => data.items.unshift({
  category: 'explore', status: 'want', time: 'quick', notes: [], characters: [], tags: [],
  createdAt: ago(3), updatedAt: ago(3), ...item,
});

start('full-home', {
  prepare(data) {
    add(data, { id: 'h-link', title: 'A quick read', url: 'https://example.test/quick-read' });
    add(data, { id: 'h-note', title: 'Call grandma', category: 'learn', url: '' });
    add(data, { id: 'h-inbox', title: 'Sent from my phone', url: 'https://example.test/from-phone', inbox: true });
    add(data, { id: 'h-sort', title: 'An old bookmark', url: 'https://example.test/bookmark', toSort: 'Bookmarks bar' });
  },
}).then(async (t) => {
  const { js, click, key, step, until, saved, savedSoon, pick, toasts, clearToasts, go, wait } = t;
  const current = () => js('state.current');
  const show = async (id) => { await go('home'); await js(`setCurrent(findItem(${JSON.stringify(id)})); render(); 1`); await wait(300); };
  try {
    // --- The dock --------------------------------------------------------------------
    for (const view of ['reading', 'shelf', 'log', 'home']) {
      await step(`nav:${view}`, `dock: ${view} opens`, async () => {
        await click(`.dock [data-nav="${view}"]`);
        return [await js(`state.view === '${view}' && document.querySelector('.dock [data-nav="${view}"]').classList.contains('on')`), await js('state.view')];
      });
    }

    // --- How long have you got? --------------------------------------------------------
    for (const time of ['quick', 'medium', 'long', 'any']) {
      await step('action:time', `time tile "${time}" deals a card that fits`, async () => {
        await click(`.time-tile[data-time="${time}"]`);
        const ok = await js(`state.time === '${time}' && document.querySelector('.time-tile[data-time="${time}"]').classList.contains('on') && (!state.current || fitsTime(findItem(state.current)))`);
        return ok;
      });
    }

    // --- The big card ------------------------------------------------------------------
    await step('action:draw', 'Another deals a different card', async () => {
      const before = await current();
      await click('.poster [data-action="draw"]');
      // The new card arrives after a short animation (200 ms): wait for it.
      return [await until(`state.current !== ${JSON.stringify(before)}`, 2000), `${before} -> ${await current()}`];
    });
    await step('key:space', 'Space deals another card', async () => {
      const before = await current();
      await key('Space');
      return [await until(`state.current !== ${JSON.stringify(before)}`, 2000), `${before} -> ${await current()}`];
    });

    await show('h-link');
    await step('action:open', 'Open opens the link in your browser and counts it', async () => {
      t.calls.external.length = 0;
      await click('.poster [data-action="open"]');
      const ok = await savedSoon((d) => d.items.find((i) => i.id === 'h-link').openCount >= 1);
      return [ok && t.calls.external.includes('https://example.test/quick-read'), t.calls.external.join()];
    });
    await show('h-link');
    await step('key:enter', 'Enter opens the card too', async () => {
      t.calls.external.length = 0;
      await js(`document.activeElement.blur(); 1`);
      await key('Enter');
      return t.calls.external.includes('https://example.test/quick-read');
    });

    await show('h-note');
    await step('action:start', 'Start (a thing with no link) moves it to In progress', async () => {
      await click('.poster [data-action="start"]');
      return [await savedSoon((d) => d.items.find((i) => i.id === 'h-note').status === 'doing'), await toasts()];
    });

    await show('h-link');
    await step('action:edit', 'the pencil opens Edit for this card', async () => {
      await click('.poster [data-action="edit"]');
      const ok = await until(`$('#editor').open && $('#editor [name=title]').value === 'A quick read'`);
      await key('Escape');
      return ok && !(await js(`$('#editor').open`));
    });
    await step('key:e', 'E opens Edit', async () => {
      await key('e');
      const ok = await until(`$('#editor').open`);
      await key('Escape');
      return ok;
    });

    await step('action:later-menu', 'Later: the hourglass offers days', async () => {
      await click('.poster [data-action="later-menu"]');
      return [await until(`document.querySelectorAll('.popover [data-i]').length >= 3`), await js(`[...document.querySelectorAll('.popover [data-i]')].map((b) => b.textContent).join(' / ')`)];
    });
    await step('pop:later-day', 'picking a day puts it off, with Undo', async () => {
      await click('.popover [data-i]', { index: 0 });
      const later = await savedSoon((d) => Boolean(d.items.find((i) => i.id === 'h-link').later));
      return [later && (await toasts()).includes('Comes back'), await toasts()];
    });
    await step('toast:undo', 'Undo brings it back today', async () => {
      await click('.toast button', { text: 'Undo' });
      return savedSoon((d) => !d.items.find((i) => i.id === 'h-link').later);
    });
    await show('h-link');
    await step('key:l', 'L opens the Later menu', async () => {
      await key('l');
      return until(`document.querySelectorAll('.popover [data-i]').length >= 3`);
    });
    await step('pop:later-pick', '"Pick a day..." opens the app\'s own calendar (3.4.0), and a day picked there puts it off', async () => {
      await pick('Pick a day');
      const opened = await until(`!!document.querySelector('.day-pick') && !$('#editor').open`);
      const day = await js(`(() => { const d = new Date(); d.setDate(d.getDate() + 2); return dayKey(d); })()`);
      if (!(await js(`!!document.querySelector('.day-pick [data-pick-day="${day}"]')`))) await click('.day-pick [data-pick-month="1"]');
      await click(`.day-pick [data-pick-day="${day}"]`);
      const ok = await savedSoon((d) => d.items.find((i) => i.id === 'h-link').later === day);
      await js(`(async () => { await updateItem('h-link', { later: '' }); refresh(); })()`);
      return [opened && ok, day];
    });
    // A card whose day has come is dealt first, and its hourglass offers "Remove the day".
    await js(`(async () => { await updateItem('h-link', { later: dayKey(new Date()) }); })()`);
    await show('h-link');
    await step('pop:later-remove', '"Remove the day" clears a day already set', async () => {
      await click('.poster [data-action="later-menu"]');
      await pick('Remove the day');
      return savedSoon((d) => !d.items.find((i) => i.id === 'h-link').later);
    });

    await show('h-link');
    await step('action:done', 'Done marks it done and offers Rate it', async () => {
      await clearToasts();
      await click('.poster [data-action="done"]');
      const ok = await savedSoon((d) => d.items.find((i) => i.id === 'h-link').status === 'done');
      return [ok && (await toasts()).includes('Rate it'), await toasts()];
    });
    await step('toast:rate', 'Rate it opens Edit', async () => {
      await click('.toast button', { text: 'Rate it' });
      const ok = await until(`$('#editor').open`);
      await t.closeDialogs();
      return ok;
    });
    await step('key:d', 'D marks the card done', async () => {
      await go('home');
      const id = await current();
      await key('d');
      return [await savedSoon((d) => d.items.find((i) => i.id === id).status === 'done'), id];
    });

    // --- Rows under the card -------------------------------------------------------------
    await go('home');
    await step('nav:log', 'the goal pill opens the Log', async () => {
      await click('.goal-pill');
      return js(`state.view === 'log'`);
    });
    await go('home');
    await step('action:scroll', 'a row\'s > button scrolls it', async () => {
      const row = await js(`(() => { const rows = [...document.querySelectorAll('.row')].filter((r) => r.querySelector('.row-track').scrollWidth > r.querySelector('.row-track').clientWidth + 10); return rows.length ? [...document.querySelectorAll('.row')].indexOf(rows[0]) : -1; })()`);
      if (row < 0) return [true, 'no row is wide enough to scroll here'];
      await click('.row [data-action="scroll"][data-dir="1"]', { index: row });
      await wait(700);
      const moved = await js(`document.querySelectorAll('.row')[${row}].querySelector('.row-track').scrollLeft > 0`);
      await click('.row [data-action="scroll"][data-dir="-1"]', { index: row });
      await wait(700);
      return moved && (await js(`document.querySelectorAll('.row')[${row}].querySelector('.row-track').scrollLeft === 0`));
    });
    await step('action:ribbon', 'Keep going: a ribbon tap is +1, with Undo', async () => {
      await go('home');
      const id = await js(`document.querySelector('.cover-card .ribbon').closest('[data-id]').dataset.id`);
      const before = saved().items.find((i) => i.id === id).at;
      await clearToasts();
      await click('.cover-card .ribbon');
      const up = await savedSoon((d) => d.items.find((i) => i.id === id).at === before + 1);
      await click('.toast button', { text: 'Undo' });
      const back = await savedSoon((d) => d.items.find((i) => i.id === id).at === before);
      return [up && back, `${before} -> ${saved().items.find((i) => i.id === id).at}`];
    });
    await step('action:book', 'a cover opens the book\'s page', async () => {
      await go('home');
      await click('.cover-card .cc-cover');
      return js(`state.view === 'book' && !!state.bookId`);
    });
    await step('action:open', 'a cover\'s play button opens its chapter link', async () => {
      await go('home');
      t.calls.external.length = 0;
      // Earlier steps (D, Done) may have finished the manga with a link: it's in progress again here.
      await js(`(async () => { const m = state.data.items.find((i) => i.title === 'Lantern Road'); await updateItem(m.id, { status: 'doing' }); render(); })()`);
      await wait(300);
      // The manga with a link may be the big card (then it isn't in the row): deal another.
      for (let i = 0; i < 12 && !(await js(`!!document.querySelector('.cover-card .read-btn')`)); i++) await click('.poster [data-action="draw"]');
      const has = await js(`!!document.querySelector('.cover-card .read-btn')`);
      if (!has) return [false, 'no cover with a link in Keep going'];
      await t.hover('.cover-card .read-btn');
      await click('.cover-card .read-btn');
      return [t.calls.external.length === 1 && /^https:\/\/example\.com\/manga\//.test(t.calls.external[0]), t.calls.external.join()];
    });

    await go('home');
    await step('no From your phone row', 'An old phone-inbox thing is a normal shelf thing (3.5.0)', async () => {
      const shown = await js(`Boolean(document.querySelector('[data-action="inbox-keep"]'))`);
      return savedSoon((d) => d.items.find((i) => i.id === 'h-inbox').inbox === false && !shown);
    });
    await step('action:sort-links', 'From your browser: Sort them opens the sorter', async () => {
      await go('home');
      await click('[data-action="sort-links"]');
      const ok = await until(`$('#import').open`);
      await t.closeDialogs();
      return ok;
    });

    // --- Adding, from anywhere ------------------------------------------------------------
    await go('home');
    t.clip.text = 'https://example.test/copied-article';
    await step('action:add', '+ opens Add with the copied link and its page title', async () => {
      await click('.page-head [data-action="add"]');
      const ok = await until(`$('#editor').open && $('#editor [name=url]').value === 'https://example.test/copied-article' && $('#editor [name=title]').value === 'Page copied article'`);
      const title = await js(`$('#editor [name=title]') && $('#editor [name=title]').value`);
      await t.closeDialogs();
      return [ok, title];
    });
    await step('key:n', 'N opens Add too', async () => {
      await key('n');
      const ok = await until(`$('#editor').open`);
      await t.closeDialogs();
      return ok;
    });
    await step('shortcut:quick-add', 'Ctrl+Alt+S (from another app) opens Add with the copied link', async () => {
      t.clip.text = 'https://example.test/from-another-app';
      t.quickAdd();
      const ok = await until(`$('#editor').open && $('#editor [name=url]').value === 'https://example.test/from-another-app'`);
      await t.closeDialogs();
      return ok;
    });
    await step('paste:link', 'Ctrl+V with a link (outside a text box) opens Add with it', async () => {
      await js(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'https://example.test/pasted-link'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); return 1; })()`);
      const ok = await until(`$('#editor').open && $('#editor [name=url]').value === 'https://example.test/pasted-link'`);
      await t.closeDialogs();
      return ok;
    });
    await step('paste:image', 'Ctrl+V with a screenshot saves it as a new thing', async () => {
      t.clip.image = t.png;
      const before = saved().items.length;
      await js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); return 1; })()`);
      await until(`$('#editor').open`, 4000);
      const editorOpen = await js(`$('#editor').open`);
      if (editorOpen) await click('#editor .sheet-foot button[type=submit], #editor button.accent', { index: 0 });
      t.clip.image = null;
      const ok = await savedSoon((d) => d.items.length === before + 1 && d.items.some((i) => /^shelf-file:/.test(i.image || '') && i.createdAt > ago(0.01)));
      await t.closeDialogs();
      return [ok, `${before} -> ${saved().items.length}, editor ${editorOpen}`];
    });
    await step('drop:link', 'dropping a link from a browser opens Add with it', async () => {
      await js(`(() => { const dt = new DataTransfer(); dt.setData('text/uri-list', 'https://example.test/dropped'); document.body.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true })); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return 1; })()`);
      const ok = await until(`$('#editor').open && $('#editor [name=url]').value === 'https://example.test/dropped'`);
      await t.closeDialogs();
      return ok;
    });

    // --- Keys that work everywhere -------------------------------------------------------
    await go('home');
    await js(`document.activeElement.blur(); 1`);
    for (const [k, view] of [['2', 'reading'], ['3', 'shelf'], ['4', 'log'], ['1', 'home']]) {
      await step(`key:${k}`, `${k} goes to ${view}`, async () => {
        await key(k);
        return js(`state.view === '${view}'`);
      });
    }
    await step('key:/', '/ jumps to the Shelf search', async () => {
      await key('/');
      return until(`state.view === 'shelf' && document.activeElement && document.activeElement.id === 'search'`);
    });
    await step('key:escape', 'Esc leaves the search box', async () => {
      await key('Escape');
      return js(`document.activeElement.id !== 'search'`);
    });
    await t.shot('full-home');
  } catch (err) {
    t.check('full-home crashed', false, err.stack);
  }
  await t.finish();
});
