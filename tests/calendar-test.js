// 3.4.0: the Log's day calendar (src/renderer/day.js). Click a day in the
// calendar, a flag of the week or a day in Go to a date, and what you did that
// day hangs on a washing line at its time. Real clicks on a copy of the shelf.
const { start } = require('./lib/kit');

const local = (daysAgo, h, m) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return d; };
const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAY_A = local(3, 0, 0);   // a busy day
const DAY_B = local(10, 0, 0);  // a burst of saved links
const base = { notes: [], characters: [], tags: [], time: 'quick', createdAt: local(40, 9, 0).toISOString(), updatedAt: local(40, 9, 0).toISOString() };

start('calendar', {
  prepare(data) {
    const hidden = { id: 'cal-hidden-cat', name: 'Secret', icon: 'lock', color: 'plum', hidden: true };
    data.categories.push(hidden);
    data.items.unshift(
      { ...base, id: 'cal-book', title: 'Calendar Book', kind: 'book', unit: 'page', at: 60, total: 300, status: 'doing', category: 'learn', url: '' },
      { ...base, id: 'cal-done', title: 'Calendar Finished', kind: 'book', unit: 'page', at: 200, total: 200, status: 'done', rating: 4, doneAt: local(3, 21, 30).toISOString(), category: 'learn', url: '' },
      { ...base, id: 'cal-link', title: 'Calendar Link', url: 'https://example.test/cal-link', category: 'explore', status: 'want' },
      { ...base, id: 'cal-secret', title: 'Calendar Secret', url: 'https://example.test/secret', category: 'cal-hidden-cat', status: 'want' },
      ...[1, 2, 3, 4, 5].map((n) => ({ ...base, id: `cal-burst-${n}`, title: `Burst link ${n}`, url: `https://example.test/burst-${n}`, category: 'explore', status: 'want' })),
    );
    data.items.find((i) => i.id === 'cal-book').notes = [{ id: 'cal-note', at: local(3, 22, 5).toISOString(), kind: 'quote', text: 'A line worth keeping.', where: 'p. 60', photo: '' }];
    const at = (d, h, m) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x.toISOString(); }; // the same calendar day, whatever the time now
    data.log.push(
      { at: at(DAY_A, 0, 40), type: 'progress', itemId: 'cal-book', value: 50, delta: 3, unit: 'page' },
      { at: at(DAY_A, 8, 10), type: 'progress', itemId: 'cal-book', value: 60, delta: 10, unit: 'page' },
      { at: at(DAY_A, 9, 0), type: 'add', itemId: 'cal-link' },
      { at: at(DAY_A, 13, 20), type: 'open', itemId: 'cal-link' },
      { at: at(DAY_A, 14, 0), type: 'open', itemId: 'cal-secret' },
      { at: at(DAY_A, 21, 30), type: 'done', itemId: 'cal-done' },
      { at: at(DAY_A, 22, 5), type: 'note', itemId: 'cal-book' },
      ...[1, 2, 3, 4, 5].map((n) => ({ at: at(DAY_B, 3, n * 2), type: 'add', itemId: `cal-burst-${n}` })),
    );
    data.log.sort((a, b) => a.at.localeCompare(b.at));
  },
}).then(async (t) => {
  const { js, click, key, step, until, go, wait } = t;
  const title = () => js(`document.querySelector('.day-head h2')?.textContent.trim()`);
  const dayName = (d) => js(`new Date(${d.getTime()}).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })`);
  const mine = () => js(`[...document.querySelectorAll('.dl-peg')].map((p) => { const b = p.querySelector('.dl-thing'); const r = p.getBoundingClientRect(); const l = p.querySelector('.dl-label').getBoundingClientRect(); return { id: b.dataset.id || '', pile: b.dataset.pile || '', words: p.querySelector('.dl-label').textContent.replace(/\\s+/g, ' ').trim(), left: r.left, right: r.right, labelLeft: l.left, labelRight: l.right }; })`);
  try {
    await go('log');
    await step(null, 'the Log opens on today\'s day', async () => {
      const ok = await until(`!!document.querySelector('#log-day .day-head h2')`);
      return [ok && (await title()) === (await dayName(local(0, 0, 0))), await title()];
    });

    await step('action:log-day', 'a day in the calendar opens that day on the line', async () => {
      await click(`.heat-grid i[data-day="${keyOf(DAY_A)}"]`);
      return [(await title()) === (await dayName(DAY_A)) && (await js(`document.querySelector('.heat-grid i.picked')?.dataset.day`)) === keyOf(DAY_A), await title()];
    });

    await step(null, 'what happened is there, in time order, with the right words', async () => {
      const pegs = (await mine()).filter((p) => p.id.startsWith('cal-'));
      const ids = pegs.map((p) => p.id);
      const words = pegs.map((p) => p.words);
      const inOrder = pegs.every((p, i) => i === 0 || p.left > pegs[i - 1].left);
      const ok = ids.join() === 'cal-book,cal-link,cal-link,cal-done'
        && /00:40.*\+13 pages/.test(words[0]) && /Saved/.test(words[1]) && /Opened/.test(words[2]) && /Finished/.test(words[3]) && inOrder;
      return [ok, JSON.stringify(words)];
    });

    await step(null, 'the keyboard picks days in the calendar too (up/down a day, left/right a week)', async () => {
      await js(`document.querySelector('.heat-grid').focus(); 1`);
      await key('Up');
      const dayBefore = new Date(DAY_A); dayBefore.setDate(dayBefore.getDate() - 1);
      const up = (await title()) === (await dayName(dayBefore));
      await key('Left');
      const weekBefore = new Date(dayBefore); weekBefore.setDate(weekBefore.getDate() - 7);
      const left = (await title()) === (await dayName(weekBefore));
      await key('Right'); await key('Down');
      const focused = await js(`document.activeElement.matches('.heat-grid')`);
      return [up && left && focused && (await title()) === (await dayName(DAY_A)), `${up} ${left} ${focused}`];
    });

    await step(null, 'a hidden category stays hidden on the line', async () => !(await mine()).some((p) => p.id === 'cal-secret'));

    await step(null, 'the moment rides on its book, and the finished book shows its stars', async () => {
      const slip = await js(`document.querySelector('.dl-thing[data-id="cal-book"] .dl-slip')?.textContent.trim()`);
      const starsOn = await js(`document.querySelectorAll('.dl-thing[data-id="cal-done"] .dl-stars .i.on').length`);
      return [slip === 'A line worth keeping.' && starsOn === 4, `${slip} / ${starsOn}`];
    });

    await step(null, 'nothing on the line overlaps, and it all fits inside the line', async () => {
      const pegs = await mine();
      const box = await js(`(() => { const r = document.querySelector('.day-line').getBoundingClientRect(); return { left: r.left, right: r.right }; })()`);
      const clear = pegs.every((p, i) => i === 0 || p.labelLeft >= pegs[i - 1].labelRight - 1);
      const inside = pegs.every((p) => p.left >= box.left - 1 && p.right <= box.right + 1);
      return [clear && inside, JSON.stringify(pegs.map((p) => [Math.round(p.labelLeft), Math.round(p.labelRight)]))];
    });

    await step(null, 'the week\'s flags show the day, with a count on busy days', async () => {
      const on = await js(`document.querySelector('.day-flag.on')?.dataset.day`);
      const n = await js(`document.querySelector('.day-flag.on .n')?.textContent`);
      return [on === keyOf(DAY_A) && Number(n) >= 4, `${on} ${n}`];
    });

    await step('action:log-day', 'a flag opens another day of the week', async () => {
      const other = await js(`[...document.querySelectorAll('.day-flag:not(.on):not(:disabled)')][0]?.dataset.day`);
      await click(`.day-flag[data-day="${other}"]`);
      const now = await js(`document.querySelector('.day-flag.on')?.dataset.day`);
      await click(`.day-flag[data-day="${keyOf(DAY_A)}"]`);
      return [now === other && (await js(`document.querySelector('.day-flag.on')?.dataset.day`)) === keyOf(DAY_A), `${other} -> ${now}`];
    });

    await step('action:log-week', '< and > move a week, and > stops at this week', async () => {
      await click('[data-action="log-week"][data-dir="-1"]');
      const back = await title();
      const weekBefore = new Date(DAY_A); weekBefore.setDate(weekBefore.getDate() - 7);
      await click('[data-action="log-week"][data-dir="1"]');
      const again = await title();
      await click('[data-action="log-today"]');
      const stops = await js(`document.querySelector('[data-action="log-week"][data-dir="1"]').disabled`);
      return [back === (await dayName(weekBefore)) && again === (await dayName(DAY_A)) && stops, `${back} / ${again} / ${stops}`];
    });

    await step('action:log-today', 'Today comes back to today, and is greyed out there', async () => {
      await click(`.heat-grid i[data-day="${keyOf(DAY_A)}"]`);
      await click('[data-action="log-today"]');
      return [(await title()) === (await dayName(local(0, 0, 0))) && (await js(`document.querySelector('.day-nav [data-action="log-today"]').disabled`)), await title()];
    });

    await step(['action:log-pick', 'action:log-month'], 'Go to a date opens a month you can page back through', async () => {
      await click('[data-action="log-pick"]');
      const open = await until(`!!document.querySelector('.month-pick')`);
      const before = await js(`document.querySelector('.mp-head b').textContent`);
      const nextOff = await js(`document.querySelector('[data-action="log-month"][data-dir="1"]').disabled`);
      await click('[data-action="log-month"][data-dir="-1"]');
      const after = await js(`document.querySelector('.mp-head b').textContent`);
      await click('[data-action="log-month"][data-dir="1"]');
      return [open && nextOff && before !== after && (await js(`document.querySelector('.mp-head b').textContent`)) === before, `${before} -> ${after}`];
    });

    await step('action:log-year', 'the year chips jump to that year', async () => {
      const years = await js(`[...document.querySelectorAll('[data-action="log-year"]')].map((b) => b.dataset.year)`);
      const year = years[0];
      await click(`[data-action="log-year"][data-year="${year}"]`);
      return [(await js(`document.querySelector('.mp-head b').textContent`)).includes(year), years.join()];
    });

    await step('action:log-day', 'a day in Go to a date opens it and closes the month', async () => {
      await key('Escape');
      await click('[data-action="log-pick"]');
      await until(`!!document.querySelector('.month-pick')`);
      const target = keyOf(DAY_A);
      if (!(await js(`!!document.querySelector('.mp-day[data-day="${target}"]')`))) await click('[data-action="log-month"][data-dir="-1"]');
      await click(`.mp-day[data-day="${target}"]`);
      return [(await title()) === (await dayName(DAY_A)) && !(await js(`!!document.querySelector('.month-pick')`)), await title()];
    });

    await step(null, 'Esc and a click outside close Go to a date', async () => {
      await click('[data-action="log-pick"]');
      await until(`!!document.querySelector('.month-pick')`);
      await key('Escape');
      const esc = !(await js(`!!document.querySelector('.month-pick')`));
      await click('[data-action="log-pick"]');
      await until(`!!document.querySelector('.month-pick')`);
      await click('.day-head h2');
      const outside = !(await js(`!!document.querySelector('.month-pick')`));
      return [esc && outside && (await js(`state.view`)) === 'log', `${esc} ${outside}`];
    });

    await step('action:log-pile', 'links saved in a burst are one pile, and open out into each', async () => {
      await click(`.heat-grid i[data-day="${keyOf(DAY_B)}"]`);
      const pile = (await mine()).find((p) => p.pile);
      await click('.dl-thing.pile');
      const out = (await mine()).filter((p) => p.id.startsWith('cal-burst-')).length;
      return [pile && /5 saved/.test(pile.words) && out === 5, `${pile && pile.words} / ${out}`];
    });

    await step(null, 'a link on the line opens it in Edit', async () => {
      await click('.dl-thing[data-id="cal-burst-1"]');
      const ok = await until(`$('#editor').open && $('#editor').querySelector('[name="title"]').value === 'Burst link 1'`);
      await t.closeDialogs();
      return ok;
    });

    await step(null, 'a book on the line opens its book page', async () => {
      await go('log');
      await click(`.heat-grid i[data-day="${keyOf(DAY_A)}"]`);
      await click('.dl-thing[data-id="cal-done"]');
      return [await until(`state.view === 'book' && state.bookId === 'cal-done'`), await js('state.view')];
    });

    await step(null, 'the day is the same in a narrow window (the line scrolls, nothing is cut off)', async () => {
      await go('log');
      t.win.setContentSize(900, 760);
      await wait(400);
      await click(`.heat-grid i[data-day="${keyOf(DAY_A)}"]`);
      const pegs = (await mine()).filter((p) => p.id.startsWith('cal-'));
      const lineW = await js(`document.querySelector('.day-line').scrollWidth`);
      const clear = pegs.every((p, i) => i === 0 || p.labelLeft >= pegs[i - 1].labelRight - 1);
      t.win.setContentSize(1280, 860);
      return [pegs.length === 4 && clear && lineW > 0, `${pegs.length} ${clear}`];
    });
  } catch (err) {
    t.check('calendar test ran to the end', false, err.stack);
  }
  await t.finish();
});
