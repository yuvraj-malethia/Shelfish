// 3.4.0: four things the phone had and Windows didn't (same results on both).
// - Undo after a page step, a typed page, a rating and a new moment.
// - Later for many cards at once from the Shelf's Select bar.
// - Its own calendar for "Pick a day" (Home's Later, the Select bar, Edit),
//   instead of the browser's date box.
// - The Log's day view moves a day back or on (buttons, and the arrow keys).
// Real clicks and keys on a copy of the sample shelf.
const { start } = require('./lib/kit');

const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return keyOf(d); };

start('batch34', {
  prepare(data) {
    const base = { notes: [], characters: [], tags: [], time: 'quick', createdAt: new Date(Date.now() - 9e8).toISOString(), updatedAt: new Date(Date.now() - 9e8).toISOString() };
    data.items.unshift(
      { ...base, id: 'b-book', title: 'Batch Book', kind: 'book', unit: 'page', at: 40, total: 300, status: 'doing', category: 'read', url: '' },
      { ...base, id: 'b-done', title: 'Batch Finished', kind: 'book', unit: 'page', at: 200, total: 200, status: 'done', rating: 3, doneAt: new Date().toISOString(), category: 'read', url: '' },
      ...[1, 2, 3].map((n) => ({ ...base, id: `b-link-${n}`, title: `Batch link ${n}`, url: `https://example.test/batch-${n}`, category: 'learn', status: 'want' })),
    );
  },
}).then(async (t) => {
  const { js, click, key, type, step, until, saved, savedSoon, pick, toasts, clearToasts, go, wait } = t;
  const item = (id) => saved().items.find((i) => i.id === id);
  try {
    // --- Undo ------------------------------------------------------------------------------------
    await go('reading');
    const card = '.book[data-id="b-book"]';
    await step(null, 'a + step offers Undo, and Undo puts the page back', async () => {
      await clearToasts();
      await click(`${card} [data-action="step"][data-dir="1"]`);
      const moved = await savedSoon(() => item('b-book').at === 41);
      const said = await toasts();
      await click('.toast button', { text: 'Undo' });
      return [moved && said.includes('p. 41') && (await savedSoon(() => item('b-book').at === 40)), said];
    });
    await step(null, 'a typed page offers Undo too', async () => {
      await clearToasts();
      await click(`${card} [data-action="set-at"]`);
      await key('a', ['control']);
      await type('120');
      await key('Enter');
      const moved = await savedSoon(() => item('b-book').at === 120);
      await click('.toast button', { text: 'Undo' });
      return [moved && (await savedSoon(() => item('b-book').at === 40)), String(item('b-book').at)];
    });
    await step(null, 'a rating offers Undo, and Undo brings the old stars back', async () => {
      await js(`openBook('b-done'); 1`);
      await wait(300);
      await clearToasts();
      await click('[data-action="rate"][data-rating="5"]');
      const five = await savedSoon(() => item('b-done').rating === 5);
      const said = await toasts();
      await click('.toast button', { text: 'Undo' });
      return [five && said.includes('5 stars') && (await savedSoon(() => item('b-done').rating === 3)), said];
    });
    await step(null, 'a new moment offers Undo: Undo takes it away with no Trash entry and no Log line', async () => {
      await js(`openBook('b-book'); 1`);
      await wait(300);
      const logBefore = saved().log.filter((e) => e.type === 'note' && e.itemId === 'b-book').length;
      await clearToasts();
      await click('#moment-text');
      await type('A line to take back');
      await click('[data-action="moment-add"]');
      const added = await savedSoon(() => item('b-book').notes.length === 1);
      await click('.toast button', { text: 'Undo' });
      const gone = await savedSoon((d) => d.items.find((i) => i.id === 'b-book').notes.length === 0);
      const d = saved();
      const noTrash = !d.trash.some((x) => x.part === 'note' && x.itemId === 'b-book');
      const noLog = d.log.filter((e) => e.type === 'note' && e.itemId === 'b-book').length === logBefore;
      return [added && gone && noTrash && noLog, JSON.stringify({ added, gone, noTrash, noLog })];
    });
    await step(null, 'deleting an older moment still goes to the Trash (Undo of a new one is only for new ones)', async () => {
      const id = await js(`(state.data.items.find((i) => i.title === 'Frankenstein') || {}).id`);
      await js(`openBook('${id}'); 1`);
      await wait(300);
      await clearToasts();
      await click('[data-action="moment-delete"]');
      const trashed = await savedSoon((d) => d.trash.some((x) => x.part === 'note' && x.itemId === id));
      await click('.toast button', { text: 'Undo' });
      return trashed && (await savedSoon((d) => !d.trash.some((x) => x.part === 'note' && x.itemId === id)));
    });

    // --- Later for many, from the Select bar -------------------------------------------------------
    await js(`state.filter.statusBy = {}; 1`);
    await go('shelf');
    await js(`showCategory('learn'); 1`);
    await wait(300);
    const scard = (id) => `#shelf-body [data-id="${id}"]`;
    await click('#pick-start');
    await click(`${scard('b-link-1')} h3`);
    await click(`${scard('b-link-2')} h3`);
    await step('action:pick-later', 'Later on the Select bar puts every picked card off, with Undo', async () => {
      await clearToasts();
      await click('[data-action="pick-later"]');
      await pick('Tomorrow');
      const day = inDays(1);
      const ok = await savedSoon(() => item('b-link-1').later === day && item('b-link-2').later === day);
      const said = await toasts();
      const emptied = await js(`!!state.picking && state.picking.size === 0`);
      await click('.toast button', { text: 'Undo' });
      const back = await savedSoon(() => !item('b-link-1').later && !item('b-link-2').later);
      return [ok && said.includes('2 things come back tomorrow') && emptied && back, JSON.stringify({ ok, said, emptied, back })];
    });
    await step(null, 'Later on the Select bar: "Pick a day..." opens the calendar, and a day picked there is saved for every card', async () => {
      await click(`${scard('b-link-1')} h3`);
      await click(`${scard('b-link-3')} h3`);
      await click('[data-action="pick-later"]');
      await pick('Pick a day');
      const opened = await until(`!!document.querySelector('.day-pick')`);
      const target = inDays(9);
      // Next month when day 9 is there.
      if (!(await js(`!!document.querySelector('.day-pick [data-pick-day="${target}"]')`))) await click('.day-pick [data-pick-month="1"]');
      await click(`.day-pick [data-pick-day="${target}"]`);
      const ok = await savedSoon(() => item('b-link-1').later === target && item('b-link-3').later === target);
      const closed = !(await js(`!!document.querySelector('.day-pick')`));
      return [opened && ok && closed, JSON.stringify({ opened, ok, closed, target })];
    });
    await step(null, 'the calendar never offers a day already gone, and its month-before stops at this month', async () => {
      await click(`${scard('b-link-2')} h3`);
      await click('[data-action="pick-later"]');
      await pick('Pick a day');
      await until(`!!document.querySelector('.day-pick')`);
      const r = await js(`({ today: document.querySelector('.day-pick [data-pick-day="${inDays(0)}"]')?.disabled, yesterday: document.querySelector('.day-pick [data-pick-day="${inDays(-1)}"]')?.disabled ?? true, back: document.querySelector('.day-pick [data-pick-month="-1"]').disabled })`);
      return [r.today === true && r.yesterday === true && r.back === true, JSON.stringify(r)];
    });
    await step(null, 'the calendar by keyboard: an arrow moves a day, Enter picks it', async () => {
      const first = await js(`document.activeElement?.dataset?.pickDay || ''`);
      await key('Right');
      const next = await js(`document.activeElement?.dataset?.pickDay || ''`);
      await key('Enter');
      const ok = await savedSoon(() => item('b-link-2').later === next);
      return [first === inDays(1) && next === inDays(2) && ok, JSON.stringify({ first, next })];
    });
    await step(null, 'Esc closes the calendar and nothing changes', async () => {
      await click(`${scard('b-link-2')} h3`);
      await click('[data-action="pick-later"]');
      await pick('Pick a day');
      await until(`!!document.querySelector('.day-pick')`);
      await key('Escape');
      await wait(200);
      return [!(await js(`!!document.querySelector('.day-pick')`)) && item('b-link-2').later === inDays(2), String(item('b-link-2').later)];
    });
    await key('Escape');
    await js(`stopPicking && stopPicking(); 1`);

    // --- Edit: "Come back to it" picks any day in the same calendar ---------------------------------
    await step('ed:later-day', 'Edit\'s Pick a day opens the calendar; the day shows on the button', async () => {
      await js(`openEditor(findItem('b-link-3')); 1`);
      await until(`$('#editor').open`);
      await click('#editor [data-ed="later-day"]');
      const opened = await until(`!!document.querySelector('#editor .day-pick')`);
      const target = inDays(20);
      for (let i = 0; i < 2 && !(await js(`!!document.querySelector('.day-pick [data-pick-day="${target}"]')`)); i++) await click('.day-pick [data-pick-month="1"]');
      await click(`.day-pick [data-pick-day="${target}"]`);
      const r = await js(`({ draft: editor.item.later, hidden: $('#editor [name=later]').value, on: $('#editor [data-ed="later-day"]').classList.contains('on'), label: $('#editor [data-ed="later-day"]').textContent.trim(), still: $('#editor').open })`);
      return [opened && r.draft === target && r.hidden === target && r.on && r.label !== 'Pick a day...' && r.still, JSON.stringify(r)];
    });
    await step(null, 'Edit: picking a chip after a day clears the button back to "Pick a day..."', async () => {
      await click('#editor .seg[data-field="later"] [data-value=""]');
      const r = await js(`({ draft: editor.item.later, on: $('#editor [data-ed="later-day"]').classList.contains('on'), label: $('#editor [data-ed="later-day"]').textContent.trim() })`);
      return [r.draft === '' && !r.on && r.label === 'Pick a day...', JSON.stringify(r)];
    });
    await step(null, 'Edit: Esc in the calendar closes only the calendar, not Edit', async () => {
      await click('#editor [data-ed="later-day"]');
      await until(`!!document.querySelector('.day-pick')`);
      await key('Escape');
      await wait(200);
      return [!(await js(`!!document.querySelector('.day-pick')`)) && (await js(`$('#editor').open`)), 'calendar closed, Edit open'];
    });
    await step(null, 'Edit: a day picked in the calendar is saved with Save', async () => {
      await click('#editor [data-ed="later-day"]');
      await until(`!!document.querySelector('.day-pick')`);
      const target = inDays(5);
      if (!(await js(`!!document.querySelector('.day-pick [data-pick-day="${target}"]')`))) await click('.day-pick [data-pick-month="1"]');
      await click(`.day-pick [data-pick-day="${target}"]`);
      await click('#editor-form button[type=submit]');
      return [await savedSoon(() => item('b-link-3').later === target), String(item('b-link-3').later)];
    });
    await t.closeDialogs();

    // --- Log: a day back or on ------------------------------------------------------------------------
    await go('log');
    await js(`setLogDay(dayKey(new Date())); 1`);
    const shown = () => js(`dayKey(shownDay())`);
    await step('action:log-step', 'the < by the date goes a day back, > a day on, and > stops at today', async () => {
      await click('#log-day [data-action="log-step"][data-dir="-1"]');
      const back = await shown();
      await click('#log-day [data-action="log-step"][data-dir="1"]');
      const on = await shown();
      const stops = await js(`document.querySelector('#log-day [data-action="log-step"][data-dir="1"]').disabled`);
      return [back === inDays(-1) && on === inDays(0) && stops, JSON.stringify({ back, on, stops })];
    });
    await step(null, 'the left and right arrow keys move a day on the Log', async () => {
      await js(`document.activeElement.blur(); 1`);
      await key('Left');
      await key('Left');
      const two = await shown();
      await key('Right');
      const one = await shown();
      await key('Right');
      await key('Right');
      const today = await shown();
      return [two === inDays(-2) && one === inDays(-1) && today === inDays(0), JSON.stringify({ two, one, today })];
    });
    await step(null, 'arrow keys inside the calendar squares still move by the calendar\'s own rule (up/down a day)', async () => {
      await js(`document.querySelector('.heat-grid').focus(); 1`);
      await key('Up');
      const r = await shown();
      return [r === inDays(-1), r];
    });
  } finally {
    await t.finish();
  }
});
