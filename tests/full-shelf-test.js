// Full app test 2 of 5: the Shelf. Tabs, status filters, drawers, views,
// search, every quick action on a card, the status and move menus, Select
// (mouse and keys), dragging cards and tabs, and empty shelves.
const { start } = require('./lib/kit');

const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
const add = (data, item) => data.items.unshift({
  category: 'learn', status: 'want', time: 'quick', notes: [], characters: [], tags: [],
  createdAt: ago(3), updatedAt: ago(3), ...item,
});

start('full-shelf', {
  prepare(data) {
    add(data, { id: 's-ep', title: 'Language course', status: 'doing', progress: 'lesson 3', url: '' });
    add(data, { id: 's-link', title: 'Guitar chords', url: 'https://example.test/chords' });
    add(data, { id: 's-done', title: 'Finished video', status: 'done', doneAt: ago(1), url: 'https://example.test/video' });
    for (let i = 1; i <= 8; i++) add(data, { id: `s-many-${i}`, title: `Lesson card ${i}`, url: `https://example.test/lesson-${i}`, createdAt: ago(10 + i) });
    add(data, { id: 's-sort', title: 'A bookmark to sort', url: 'https://example.test/to-sort', toSort: 'Imported' });
    data.categories.push({ id: 'empty', name: 'Empty one', color: 'teal', icon: 'puzzle', home: true });
  },
}).then(async (t) => {
  const { js, click, hover, key, step, until, saved, savedSoon, pick, toasts, clearToasts, go, wait } = t;
  const CARDS = '#shelf-body .card[data-id], #shelf-body .lrow[data-id]';
  const shown = () => js(`[...document.querySelectorAll('${CARDS}')].map((el) => el.dataset.id)`);
  const cat = (id) => saved().items.find((i) => i.id === id);
  const card = (id) => `#shelf-body [data-id="${id}"]`;
  try {
    await go('shelf');

    // --- Tabs and drawers ---------------------------------------------------------------
    await step('action:cat-filter', 'a category tab shows only that category', async () => {
      await click('#shelf-tabs .flag[data-tab="learn"]');
      const ids = await shown();
      return [await js(`state.filter.category === 'learn'`) && ids.length > 0, ids.length];
    });
    await step('action:cat-filter', 'every item shown is from that category', async () => js(`[...document.querySelectorAll('${CARDS}')].every((el) => findItem(el.dataset.id).category === 'learn')`));
    await step('action:cat-filter', 'All shows drawers', async () => {
      await click('#shelf-tabs .flag[data-tab="all"]');
      return js(`state.filter.category === 'all' && document.querySelectorAll('#shelf-body .drawer-label').length >= 3`);
    });
    await step('action:cat-filter', 'a drawer\'s name opens its category', async () => {
      await click('#shelf-body .drawer-label[data-tab="explore"]');
      return js(`state.filter.category === 'explore'`);
    });
    await step('action:cat-filter', '"See all N" opens the whole category', async () => {
      await click('#shelf-tabs .flag[data-tab="all"]');
      await click('#shelf-body .see-all');
      return js(`state.filter.category !== 'all' && document.querySelectorAll('${CARDS}').length > 6`);
    });

    // --- Status filters -------------------------------------------------------------------
    await click('#shelf-tabs .flag[data-tab="learn"]');
    const statuses = await js(`[...document.querySelectorAll('#status-seg [data-status]')].map((b) => b.dataset.status)`);
    for (const status of statuses) {
      await step('action:status-filter', `status "${status}" shows only those`, async () => {
        await click(`#status-seg [data-status="${status}"]`);
        const ok = await js(`(() => { const want = { active: ['want', 'doing'], all: null }['${status}']; return [...document.querySelectorAll('${CARDS}')].every((el) => { const s = findItem(el.dataset.id).status; return want === null || (want ? want.includes(s) : s === '${status}'); }); })()`);
        return [ok && (await js(`state.filter.status === '${status}'`)), status];
      });
    }
    await click('#status-seg [data-status="all"]');

    // --- Card or list ---------------------------------------------------------------------
    await click('#shelf-tabs .flag[data-tab="all"]');
    await step('action:shelf-view', 'a drawer switches to a list, and it is remembered', async () => {
      await click('#shelf-body [data-action="shelf-view"][data-cat="learn"][data-view="list"]');
      const list = await js(`!!document.querySelector('#shelf-body .lrow')`);
      return [list && (await t.savedSoon((d) => d.settings.shelfViews.learn === 'list')), JSON.stringify(saved().settings.shelfViews)];
    });
    await step('action:edit', 'clicking a row in the list opens Edit', async () => {
      await click(`#shelf-body .lrow[data-id="s-link"]`);
      const ok = await until(`$('#editor').open && $('#editor [name=title]').value === 'Guitar chords'`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:shelf-view', 'and back to cards', async () => {
      await click('#shelf-body [data-action="shelf-view"][data-cat="learn"][data-view="grid"]');
      return t.savedSoon((d) => d.settings.shelfViews.learn === 'grid');
    });

    // --- + Add in a drawer --------------------------------------------------------------------
    await step('action:add-in', 'a drawer\'s + Add opens Add in that category', async () => {
      t.clip.text = '';
      await click('#shelf-body [data-action="add-in"][data-cat="learn"]');
      const ok = await until(`$('#editor').open && document.querySelector('#editor .seg [data-cat="learn"].on, #editor [data-value="learn"].on, #editor .on[data-cat="learn"]')`, 4000)
        || await js(`$('#editor').open && editor.item.category === 'learn'`);
      await t.closeDialogs();
      return ok;
    });

    // --- Search ---------------------------------------------------------------------------------
    await step('search', 'typing in the search finds as you type, with highlights', async () => {
      await click('#search');
      await t.type('chords');
      const ids = await shown();
      return [ids.includes('s-link') && ids.length <= 3 && (await js(`!!document.querySelector('#shelf-body mark')`)), ids.join()];
    });
    await step('action:clear-search', 'no match: Clear search brings everything back', async () => {
      await t.type('zzqqxx');
      await click('[data-action="clear-search"]');
      return js(`state.filter.query === '' && document.querySelectorAll('${CARDS}').length > 6`);
    });

    // --- A card's quick actions ------------------------------------------------------------------
    await click('#shelf-tabs .flag[data-tab="learn"]');
    await step('action:open', 'hover a card, Open: the link opens', async () => {
      t.calls.external.length = 0;
      await hover(card('s-link'));
      await click(`${card('s-link')} .qa[data-action="open"]`);
      return t.calls.external.includes('https://example.test/chords');
    });
    await step('action:done', 'hover, Done: marked done', async () => {
      await hover(card('s-link'));
      await click(`${card('s-link')} .qa[data-action="done"]`);
      return savedSoon((d) => d.items.find((i) => i.id === 's-link').status === 'done');
    });
    await click('#status-seg [data-status="all"]');
    await step('action:undone', 'hover, Not done: back to Want to', async () => {
      await hover(card('s-link'));
      await click(`${card('s-link')} .qa[data-action="undone"]`);
      return savedSoon((d) => d.items.find((i) => i.id === 's-link').status === 'want');
    });
    await step('action:move-menu', 'hover, Move: lists the categories', async () => {
      await hover(card('s-link'));
      await click(`${card('s-link')} .qa[data-action="move-menu"]`);
      return until(`document.querySelectorAll('.popover [data-i]').length >= 5`);
    });
    await step('pop:move', 'picking one moves it, with Undo', async () => {
      await clearToasts();
      await pick('Explore');
      const moved = await savedSoon((d) => d.items.find((i) => i.id === 's-link').category === 'explore');
      await click('.toast button', { text: 'Undo' });
      return moved && (await savedSoon((d) => d.items.find((i) => i.id === 's-link').category === 'learn'));
    });
    await step('action:edit', 'hover, Edit: opens Edit', async () => {
      await hover(card('s-link'));
      await click(`${card('s-link')} .qa[data-action="edit"]`);
      const ok = await until(`$('#editor').open`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:edit', 'clicking a card opens Edit', async () => {
      await click(`${card('s-link')} h3`);
      const ok = await until(`$('#editor').open`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:status-menu', 'the status chip lists the statuses', async () => {
      await click(`${card('s-link')} [data-action="status-menu"]`);
      return until(`[...document.querySelectorAll('.popover [data-i]')].some((b) => b.textContent.includes('Reference'))`);
    });
    await step('pop:status', 'picking Reference changes it, with Undo', async () => {
      await clearToasts();
      await pick('Reference');
      const ref = await savedSoon((d) => d.items.find((i) => i.id === 's-link').status === 'ref');
      await click('.toast button', { text: 'Undo' });
      return ref && (await savedSoon((d) => d.items.find((i) => i.id === 's-link').status === 'want'));
    });
    await step('pop:status-done', 'picking Done from the chip marks it done', async () => {
      await click(`${card('s-link')} [data-action="status-menu"]`);
      await pick('Done');
      const ok = await savedSoon((d) => d.items.find((i) => i.id === 's-link').status === 'done');
      await js(`(async () => { await updateItem('s-link', { status: 'want' }); refresh(); })()`);
      return ok;
    });
    await step('action:bump', '+1 on a card with progress: "lesson 3" -> "lesson 4"', async () => {
      await click(`${card('s-ep')} [data-action="bump"]`);
      return [await savedSoon((d) => d.items.find((i) => i.id === 's-ep').progress === 'lesson 4'), cat('s-ep').progress];
    });
    await step('action:book', 'a book\'s card opens its page', async () => {
      await click('#shelf-tabs .flag[data-tab="read"]');
      await click('#shelf-body .card[data-action="book"] h3');
      const ok = await js(`state.view === 'book'`);
      await go('shelf');
      return ok;
    });

    // --- Select ----------------------------------------------------------------------------------
    await click('#shelf-tabs .flag[data-tab="learn"]');
    await click('#status-seg [data-status="all"]');
    await step('action:pick-start', 'Select starts picking', async () => {
      await click('#pick-start');
      return js(`!!state.picking && !!document.querySelector('.pick-bar')`);
    });
    await step('pick:click', 'clicking cards picks them', async () => {
      await click(`${card('s-many-1')} h3`);
      await click(`${card('s-many-2')} h3`);
      return [await js(`state.picking.size === 2 && state.picking.has('s-many-1')`), await js(`[...state.picking].join()`)];
    });
    await step('pick:shift', 'Shift+click picks the run in between', async () => {
      await click(`${card('s-many-5')} h3`, { mods: ['shift'] });
      return [await js(`state.picking.size >= 4`), await js(`[...state.picking].join()`)];
    });
    await step('bug:toast-over-pick-bar', 'a message (toast) never covers the Select bar\'s buttons', async () => {
      await js(`toast('A message with Undo', { label: 'Undo', run: () => {} }); 1`);
      const at = await t.locate('[data-action="pick-move"]');
      await clearToasts();
      return [at.ok, `covered by ${at.top}`];
    });
    await step('action:pick-move', 'Move to: every picked one moves', async () => {
      const picked = await js(`[...state.picking]`);
      await clearToasts();
      await click('[data-action="pick-move"]');
      await pick('Watch');
      const ok = await savedSoon((d) => picked.every((id) => d.items.find((i) => i.id === id).category === 'watch'));
      await js(`(async () => { for (const id of ${JSON.stringify(picked)}) await updateItem(id, { category: 'learn' }); refresh(); })()`);
      return ok;
    });
    await step('action:pick-all', 'Select all picks every card shown', async () => {
      await click('[data-action="pick-all"]');
      return js(`state.picking.size === document.querySelectorAll('${CARDS}').length`);
    });
    await step('action:pick-all', '...and Select none clears it', async () => {
      await click('[data-action="pick-all"]');
      return js(`state.picking.size === 0`);
    });
    await step('action:pick-status', 'Status: every picked one changes', async () => {
      await click(`${card('s-many-3')} h3`);
      await click(`${card('s-many-4')} h3`);
      await clearToasts();
      await click('[data-action="pick-status"]');
      await pick('In progress');
      return savedSoon((d) => ['s-many-3', 's-many-4'].every((id) => d.items.find((i) => i.id === id).status === 'doing'));
    });
    await step('action:pick-delete', 'Delete moves the picked ones to the Trash, with Undo', async () => {
      await js(`state.picking = new Set(); refresh(); 1`);
      await clearToasts();
      await click(`${card('s-many-6')} h3`);
      await click('[data-action="pick-delete"]');
      const gone = await savedSoon((d) => !d.items.some((i) => i.id === 's-many-6') && d.trash.some((i) => i.id === 's-many-6'));
      await click('.toast button', { text: 'Undo' });
      return gone && (await savedSoon((d) => d.items.some((i) => i.id === 's-many-6')));
    });
    await step('action:pick-stop', 'the x stops picking', async () => {
      await clearToasts();
      if (!(await js('!!state.picking'))) await click('#pick-start');
      await click('[data-action="pick-stop"]');
      return js(`!state.picking && !document.querySelector('.pick-bar')`);
    });
    await step('pick:ctrl', 'Ctrl+click on a card starts picking with it', async () => {
      await click(`${card('s-many-7')} h3`, { mods: ['control'] });
      return js(`!!state.picking && state.picking.has('s-many-7')`);
    });
    await step('key:ctrl+a', 'Ctrl+A picks all', async () => {
      await js(`document.activeElement.blur(); 1`);
      await key('a', ['control']);
      return js(`state.picking.size === document.querySelectorAll('${CARDS}').length`);
    });
    await step('key:delete', 'Delete key deletes the picked ones (Undo brings them back)', async () => {
      await click('[data-action="pick-all"]'); // none
      await click(`${card('s-many-8')} h3`);
      await clearToasts();
      await key('Delete');
      const gone = await savedSoon((d) => !d.items.some((i) => i.id === 's-many-8'));
      await click('.toast button', { text: 'Undo' });
      return gone && (await savedSoon((d) => d.items.some((i) => i.id === 's-many-8')));
    });
    await step('key:escape', 'Esc stops picking', async () => {
      if (!(await js('!!state.picking'))) await click(`${card('s-many-7')} h3`, { mods: ['control'] });
      await key('Escape');
      return js(`!state.picking`);
    });

    // --- Drag to arrange ------------------------------------------------------------------------
    const drag = (sel, beforeSel) => js(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      el.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }));
      const target = document.querySelector(${JSON.stringify(beforeSel)});
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: target.getBoundingClientRect().left + 2, clientY: target.getBoundingClientRect().top + 2, dataTransfer: new DataTransfer() }));
      el.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
      return 1;
    })()`);
    await step('drag:card', 'dragging a card saves the new order', async () => {
      await click('#status-seg [data-status="all"]');
      const order = await shown();
      const last = order[order.length - 1];
      await drag(card(last), card(order[0]));
      await wait(500);
      const after = await shown();
      return [after[0] === last && (await savedSoon((d) => d.items.find((i) => i.id === last).shelfOrder === 1)), `${order.slice(0, 3)} -> ${after.slice(0, 3)}`];
    });
    await step('drag:tab', 'dragging a category tab moves the category', async () => {
      const before = saved().categories.map((c) => c.id);
      await drag('#shelf-tabs .flag[data-tab="learn"]', '#shelf-tabs .flag[data-tab="explore"]');
      const after = await savedSoon((d) => d.categories.map((c) => c.id).indexOf('learn') < d.categories.map((c) => c.id).indexOf('explore'));
      return [after, `${before.join()} -> ${saved().categories.map((c) => c.id).join()}`];
    });

    // --- New category, Edit categories, links to sort, an empty category ------------------------------
    await step('action:new-category', '+ New (after the tabs) opens Edit categories with a new row', async () => {
      await click('#shelf-tabs .flag.new');
      const ok = await until(`[...document.querySelectorAll('dialog[open]')].some((d) => d.querySelector('#cats-form')) && document.activeElement && document.activeElement.tagName === 'INPUT'`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:categories', 'Edit categories opens', async () => {
      await click('.shelf-tools [data-action="categories"], [data-action="categories"]');
      const ok = await until(`!!document.querySelector('dialog[open] #cats-form')`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:sort-links', 'the Shelf\'s "N to sort" button opens the sorter', async () => {
      await click('#sort-links');
      const ok = await until(`$('#import').open`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:add-in', 'an empty category offers Add something', async () => {
      await click('#shelf-tabs .flag[data-tab="empty"]');
      await click('#shelf-body [data-action="add-in"][data-cat="empty"], .empty-shelf [data-action="add-in"]', { text: 'Add' });
      const ok = await until(`$('#editor').open && editor.item.category === 'empty'`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:status-filter', 'nothing to do: "Show N references" switches the filter', async () => {
      await js(`(async () => { upsertItem(await shelf.saveItem({ title: 'A reference', category: 'empty', status: 'ref', url: 'https://example.test/ref' })); refresh(); })()`);
      await wait(400);
      await click('#status-seg [data-status="active"]');
      const offered = await js(`!!document.querySelector('#shelf-body [data-action="status-filter"], .empty-shelf [data-action="status-filter"]')`);
      if (!offered) return [false, 'no offer shown'];
      await click('[data-action="status-filter"]', { text: 'Show' });
      return js(`state.filter.status === 'ref' && document.querySelectorAll('${CARDS}').length === 1`);
    });
    await t.shot('full-shelf');
  } catch (err) {
    t.check('full-shelf crashed', false, err.stack);
  }
  await t.finish();
});
