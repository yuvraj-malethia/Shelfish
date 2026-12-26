// The Library's bookcase (View > Spines), brought over from the phone app in
// 3.4.0: books lean and fall over at a shelf's end, all stand, or lie in
// stacks, placed by a small physics engine in the background (a Worker). The
// places are kept, so the books don't move by themselves.
const { start } = require('./lib/kit');

// A tiny picture, so a book has a cover to show beside it.
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

start('bookcase').then(async (t) => {
  const { js, click, hover, step, until, wait, saved, savedSoon, pick } = t;
  try {
    // Forty finished books of different sizes, so shelves fill up.
    await js(`(async () => {
      for (let i = 0; i < 40; i++) {
        const it = await shelf.saveItem({ title: 'Case book ' + (i + 1), kind: 'book', unit: 'page', status: 'done', category: 'read', time: 'long',
          doneAt: '2025-03-01T10:00:00.000Z', size: { h: 17 + (i % 7), w: 12, d: 1 + (i % 5) * 0.8 }, image: i === 0 ? '${PIC}' : '' });
        upsertItem(it);
      }
      state.data.settings.librarySort = 'mine'; state.data.settings.libraryShow = 'all'; state.readingKind = 'all';
      return 1;
    })()`);
    const books = await js(`state.data.items.filter((i) => i.kind).length`);
    const tilts = `[...document.querySelectorAll('.bookcase .bk')].map((el) => Math.abs(parseFloat((el.style.transform.match(/-?[\\d.]+/) || [0])[0])))`;
    const ready = `document.querySelector('.bookcase') && 'ready' in document.querySelector('.bookcase').dataset`;

    await step('action:library-look', 'Spines shows the bookcase, every book once, on more than one shelf', async () => {
      await js(`state.readingTab = 'library'; go('reading'); 1`);
      await click('[data-action="library-look"][data-look="spines"]');
      const ok = await until(ready, 20000);
      const got = await js(`({ bk: document.querySelectorAll('.bookcase .bk').length, ids: new Set([...document.querySelectorAll('.bookcase .bk')].map((e) => e.dataset.id)).size, shelves: document.querySelectorAll('.case-shelf').length })`);
      return [ok && got.bk === books && got.ids === books && got.shelves > 1, JSON.stringify({ books, ...got })];
    });

    await step(null, 'Let books fall: books settle by themselves, some lean or lie down', async () => {
      await js(`setSpineLook('fall'); 1`);
      await until(ready, 20000);
      const tilt = await js(tilts);
      return [tilt.some((a) => a > 5), tilt.filter((a) => a > 5).length + ' tilted'];
    });

    await step(null, 'every book stays inside its shelf', async () => {
      const out = await js(`[...document.querySelectorAll('.case-shelf')].flatMap((s) => { const r = s.getBoundingClientRect(); return [...s.querySelectorAll('.bk')].filter((b) => { const x = b.getBoundingClientRect(); return x.left < r.left - 2 || x.right > r.right + 2 || x.top < r.top - 2 || x.bottom > r.bottom + 2; }).map((b) => b.textContent.trim()); })`);
      return [out.length === 0, out.join(', ')];
    });

    await step(null, 'the places are kept: drawn again, every book is where it was', async () => {
      const before = await js(`[...document.querySelectorAll('.bookcase .bk')].map((e) => e.style.cssText).join('|')`);
      await js(`go('home'); 1`);
      await js(`state.readingTab = 'library'; go('reading'); 1`);
      await until(ready, 20000);
      const after = await js(`[...document.querySelectorAll('.bookcase .bk')].map((e) => e.style.cssText).join('|')`);
      return before === after;
    });

    await step('action:library-view', 'View: All standing, Stacked and Let books fall are saved', async () => {
      await click('[data-action="library-view"]');
      await pick('All standing');
      const stand = await savedSoon((d) => d.settings.librarySpines === 'stand' && d.settings.libraryPiles === false);
      await until(ready, 20000);
      const upright = (await js(tilts)).every((a) => a === 0);
      await click('[data-action="library-view"]');
      await pick('Stacked');
      const flat = await savedSoon((d) => d.settings.librarySpines === 'flat' && d.settings.libraryPiles === true);
      await until(ready, 20000);
      const st = await js(tilts);
      const noTilt = st.every((a) => a < 3 || (a > 87 && a < 93));
      const lying = st.filter((a) => a > 87).length;
      await click('[data-action="library-view"]');
      await pick('Let books fall');
      const fall = await savedSoon((d) => d.settings.librarySpines === 'fall');
      return [stand && upright && flat && noTilt && lying > 0 && fall, JSON.stringify({ stand, upright, flat, noTilt, lying, fall, odd: st.filter((a) => !(a < 3 || (a > 87 && a < 93))) })];
    });

    await step(null, 'pointing at a book shows its cover beside it, on the shelf', async () => {
      await until(ready, 20000);
      const id = await js(`state.data.items.find((i) => i.title === 'Case book 1').id`);
      await hover(`.bookcase .bk[data-id="${id}"]`);
      const ok = await until(`!!document.querySelector('.case-peek.on')`);
      const placed = await js(`(() => { const p = document.querySelector('.case-peek').getBoundingClientRect(); const c = document.querySelector('.bookcase').getBoundingClientRect(); return p.left >= c.left && p.right <= c.right && p.width > 20; })()`);
      return ok && placed;
    });

    await step(null, 'while you drag, the books on that shelf stand up and slide aside to make room', async () => {
      const got = await js(`(() => {
        const books = [...document.querySelectorAll('.bookcase .bk')];
        const el = books[0]; const target = books[5]; const shelfEl = target.parentElement;
        const before = target.style.left;
        el.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }));
        const r = target.getBoundingClientRect();
        target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: r.right - 1, clientY: r.top + r.height / 2, dataTransfer: new DataTransfer() }));
        const onShelf = [...shelfEl.querySelectorAll(':scope > .bk')];
        const upright = onShelf.every((b) => b.style.transform === 'rotate(0deg)' && b.style.bottom === '0px');
        const lefts = onShelf.map((b) => parseFloat(b.style.left));
        const sideBySide = lefts.every((x, i) => i === 0 || x > lefts[i - 1]);
        const gapAfterTarget = onShelf.indexOf(el) === onShelf.indexOf(target) + 1 && parseFloat(el.style.left) > parseFloat(target.style.left);
        const moved = target.style.left !== before;
        const noLine = !document.querySelector('.case-mark');
        window.__drag = { el: el.dataset.id };
        return { upright, sideBySide, gapAfterTarget, moved, noLine };
      })()`);
      return [Object.values(got).every(Boolean), JSON.stringify(got)];
    });

    await step(null, 'let go: the book stays in its new place and the shelf settles again', async () => {
      const first = await js(`window.__drag.el`);
      await js(`document.querySelector('.bookcase .bk[data-id="' + window.__drag.el + '"]').dispatchEvent(new DragEvent('dragend', { bubbles: true })); 1`);
      const moved = await savedSoon((d) => { const ids = d.items.filter((i) => i.kind).sort((a, b) => a.libraryOrder - b.libraryOrder).map((i) => i.id); return ids.indexOf(first) === 5; });
      await until(ready, 20000);
      const after = await js(`({ at: [...document.querySelectorAll('.bookcase .bk')].map((e) => e.dataset.id).indexOf(${JSON.stringify(first)}), dragging: !!document.querySelector('.case-dragging'), tilted: [...document.querySelectorAll('.bookcase .bk')].some((e) => e.style.transform !== 'rotate(0deg)') })`);
      return [moved && after.at === 5 && !after.dragging && after.tilted, JSON.stringify({ moved, ...after })];
    });

    await step(null, 'sorted (not Your order), books can\'t be dragged', async () => {
      await js(`setLibrary('librarySort', 'title'); 1`);
      await until(ready, 20000);
      return js(`!document.querySelector('.bookcase .bk[draggable]') && !document.querySelector('.case-shelf[data-reorder]')`);
    });

    await step(null, 'a narrower window makes other shelves, still every book once', async () => {
      t.win.setSize(900, 800);
      await wait(600);
      await until(ready, 20000);
      const n = await js(`document.querySelectorAll('.bookcase .bk').length`);
      return [n === books, `${n} of ${books}`];
    });

    await step('action:book', 'a book opens its page', async () => {
      await click('.bookcase .bk[data-id]', { index: 2 });
      return until(`state.view === 'book'`);
    });

    await step(null, 'a shelf from before 3.4.0 with "all standing" stays all standing', async () => {
      await js(`delete state.data.settings.librarySpines; state.data.settings.libraryPiles = false; 1`);
      return js(`spineLook() === 'stand'`);
    });
    void saved;
  } catch (err) {
    t.check('bookcase test ran to the end', false, err.stack);
  }
  await t.finish();
});
